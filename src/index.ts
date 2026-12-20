import express, { type Request, type Response } from "express";
import helmet from "helmet";
import crypto from "node:crypto";
import { config, assertEnv, assertLlmEnv } from "./config.js";
import { respondTo } from "./agent.js";
import { sendText, sendList, markAsRead } from "./whatsapp.js";
import { isDuplicate, hasBeenGreeted, markGreeted, checkRateLimit, isRepeatedMessage } from "./memory.js";
import { MENU_SECTIONS, greetingText, CATALOGO_TEXT, KITS_TEXT, PREGUNTA_PROMPT } from "./menu.js";

// El servidor webhook necesita las credenciales de Meta + las del proveedor de IA
assertEnv({
  WHATSAPP_TOKEN: config.whatsappToken,
  WHATSAPP_PHONE_NUMBER_ID: config.phoneNumberId,
  WHATSAPP_VERIFY_TOKEN: config.verifyToken,
  META_APP_SECRET: config.appSecret,
});
assertLlmEnv();

interface RequestWithRawBody extends Request {
  rawBody?: Buffer;
}

const app = express();
app.use(helmet());

// Guardamos el body crudo para poder verificar la firma HMAC de Meta
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as RequestWithRawBody).rawBody = buf;
    },
  }),
);

/**
 * Verificacion de firma: Meta firma cada webhook con HMAC-SHA256 usando el
 * App Secret. Rechazamos cualquier request que no venga firmado por Meta.
 */
function hasValidSignature(req: RequestWithRawBody): boolean {
  const signature = req.get("x-hub-signature-256");
  if (!signature || !req.rawBody) return false;
  const expected =
    "sha256=" +
    crypto.createHmac("sha256", config.appSecret).update(req.rawBody).digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false;
  }
}

/** Compara dos strings en tiempo constante, sin filtrar cuanto coinciden por timing. */
function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// --- Endpoint de verificacion (lo llama Meta una sola vez al configurar el webhook)
app.get("/webhook", (req: Request, res: Response) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (
    mode === "subscribe" &&
    typeof token === "string" &&
    timingSafeStringEqual(token, config.verifyToken) &&
    typeof challenge === "string"
  ) {
    console.log("[webhook] Verificacion de Meta exitosa");
    res.status(200).send(challenge);
    return;
  }
  res.sendStatus(403);
});

// --- Endpoint de mensajes entrantes
app.post("/webhook", (req: Request, res: Response) => {
  if (!hasValidSignature(req as RequestWithRawBody)) {
    console.warn("[webhook] Firma invalida — request rechazado");
    res.sendStatus(401);
    return;
  }
  // Responder 200 de inmediato: Meta reintenta si tardamos, y la IA puede demorar segundos
  res.sendStatus(200);
  handleWebhookEvent(req.body).catch((err) => {
    console.error("[webhook] Error procesando evento:", err);
  });
});

interface IncomingMessage {
  id: string;
  from: string;
  type: string;
  text?: { body: string };
  interactive?: {
    type: string;
    list_reply?: { id: string; title: string };
  };
}

const MENU_TRIGGERS = ["menu", "menú", "opciones", "inicio", "hola", "buenas"];

async function sendMenu(to: string): Promise<void> {
  await sendText(to, greetingText());
  await sendList(to, "Elige una opción para continuar:", "Ver opciones", MENU_SECTIONS);
  markGreeted(to);
}

async function handleWebhookEvent(body: unknown): Promise<void> {
  const event = body as {
    object?: string;
    entry?: Array<{ changes?: Array<{ value?: { messages?: IncomingMessage[] } }> }>;
  };
  if (event.object !== "whatsapp_business_account") return;

  for (const entry of event.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const message of change.value?.messages ?? []) {
        await handleMessage(message);
      }
    }
  }
}

async function handleMessage(message: IncomingMessage): Promise<void> {
  if (isDuplicate(message.id)) return;

  if (!checkRateLimit(message.from)) {
    console.warn(`[rate-limit] ${message.from} supero el limite de mensajes por minuto`);
    return;
  }

  try {
    await markAsRead(message.id);
  } catch (err) {
    // No es critico: seguimos aunque falle el doble check
    console.warn("[whatsapp] No se pudo marcar como leido:", err);
  }

  // Seleccion de una opcion del menu: respuesta instantanea, sin pasar por la IA
  if (message.type === "interactive" && message.interactive?.type === "list_reply") {
    const optionId = message.interactive.list_reply?.id;
    console.log(`[bot] ${message.from}: [menu] "${message.interactive.list_reply?.title}"`);
    if (optionId === "menu_catalogo") {
      await sendText(message.from, CATALOGO_TEXT);
    } else if (optionId === "menu_kits") {
      await sendText(message.from, KITS_TEXT);
    } else if (optionId === "menu_pregunta") {
      await sendText(message.from, PREGUNTA_PROMPT);
    }
    return;
  }

  if (message.type !== "text" || !message.text?.body) {
    await sendText(
      message.from,
      "Por ahora solo puedo responder mensajes de texto. Cuentame en que te puedo ayudar.",
    );
    return;
  }

  const text = message.text.body.trim().toLowerCase();

  // Primer contacto, o el cliente pide el menu explicitamente: mandamos la lista de opciones
  if (!hasBeenGreeted(message.from) || MENU_TRIGGERS.includes(text)) {
    await sendMenu(message.from);
    return;
  }

  // Mismo texto identico al ultimo mensaje de este numero: no vale la pena
  // pagarle a la IA otra vez por la misma pregunta (tipico de spam/copy-paste).
  if (isRepeatedMessage(message.from, message.text.body)) {
    console.warn(`[repetido] ${message.from} mando el mismo mensaje de nuevo, se ignora`);
    return;
  }

  try {
    const reply = await respondTo(message.from, message.text.body);
    await sendText(message.from, reply);
    console.log(`[bot] ${message.from}: "${message.text.body}" -> "${reply.slice(0, 80)}..."`);
  } catch (err) {
    console.error("[bot] Error generando respuesta:", err);
    await sendText(
      message.from,
      "Tuvimos un inconveniente tecnico. Un miembro del equipo te respondera a la brevedad.",
    ).catch(() => {});
  }
}

// Healthcheck para la plataforma de hosting
app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});

app.listen(config.port, () => {
  console.log(`Chatbot IA escuchando en el puerto ${config.port}`);
  console.log(`Webhook: POST /webhook | Verificacion: GET /webhook | Health: GET /health`);
});
