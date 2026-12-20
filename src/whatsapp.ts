import { config } from "./config.js";

const GRAPH_BASE = `https://graph.facebook.com/${config.graphApiVersion}`;

// WhatsApp corta mensajes de texto en 4096 caracteres
const MAX_TEXT_LENGTH = 4000;

async function graphPost(payload: Record<string, unknown>): Promise<void> {
  const res = await fetch(`${GRAPH_BASE}/${config.phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.whatsappToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`WhatsApp API ${res.status}: ${body}`);
  }
}

/** Envia un mensaje de texto, partiendolo en trozos si excede el limite. */
export async function sendText(to: string, text: string): Promise<void> {
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > 0) {
    chunks.push(remaining.slice(0, MAX_TEXT_LENGTH));
    remaining = remaining.slice(MAX_TEXT_LENGTH);
  }
  for (const chunk of chunks) {
    await graphPost({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body: chunk },
    });
  }
}

interface ListSection {
  title: string;
  rows: { id: string; title: string; description?: string }[];
}

/** Envia un menu de lista interactiva (como los bots de operadoras). */
export async function sendList(
  to: string,
  bodyText: string,
  buttonLabel: string,
  sections: ListSection[],
): Promise<void> {
  await graphPost({
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: bodyText },
      action: { button: buttonLabel, sections },
    },
  });
}

/** Marca el mensaje entrante como leido (doble check azul) y muestra "escribiendo...". */
export async function markAsRead(messageId: string): Promise<void> {
  await graphPost({
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId,
    typing_indicator: { type: "text" },
  });
}
