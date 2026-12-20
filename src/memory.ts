import type { SimpleMessage } from "./llm.js";

/**
 * Memoria de conversacion por usuario (numero de WhatsApp).
 *
 * Implementacion en memoria del proceso: suficiente para arrancar y para un
 * solo servidor. Cuando haya que escalar (varios workers, reinicios sin perder
 * contexto), cambiar este modulo por Redis o SQLite manteniendo la misma API.
 */

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24h, alineado con la ventana de servicio de WhatsApp
const MAX_MESSAGES = 40; // ~20 intercambios; evita que el historial crezca sin limite

interface Session {
  messages: SimpleMessage[];
  updatedAt: number;
  greeted: boolean;
}

const sessions = new Map<string, Session>();

function getSession(userId: string): Session {
  const existing = sessions.get(userId);
  if (existing && Date.now() - existing.updatedAt < SESSION_TTL_MS) {
    return existing;
  }
  const fresh: Session = { messages: [], updatedAt: Date.now(), greeted: false };
  sessions.set(userId, fresh);
  return fresh;
}

export function getHistory(userId: string): SimpleMessage[] {
  return getSession(userId).messages;
}

/** True si ya le mandamos el menu principal a este usuario en la sesion actual. */
export function hasBeenGreeted(userId: string): boolean {
  return getSession(userId).greeted;
}

export function markGreeted(userId: string): void {
  getSession(userId).greeted = true;
}

export function appendMessage(userId: string, message: SimpleMessage): void {
  const session = getSession(userId);
  session.messages.push(message);
  if (session.messages.length > MAX_MESSAGES) {
    // Recorta desde el inicio, cuidando que el historial siga empezando con "user"
    session.messages.splice(0, session.messages.length - MAX_MESSAGES);
    while (session.messages.length > 0 && session.messages[0].role !== "user") {
      session.messages.shift();
    }
  }
  session.updatedAt = Date.now();
}

// Limpieza periodica de sesiones vencidas
setInterval(() => {
  const now = Date.now();
  for (const [userId, session] of sessions) {
    if (now - session.updatedAt >= SESSION_TTL_MS) sessions.delete(userId);
  }
}, 60 * 60 * 1000).unref();

/**
 * Deduplicacion de webhooks: Meta reintenta entregas, asi que el mismo
 * message.id puede llegar mas de una vez.
 */
const seenMessageIds = new Map<string, number>();
const DEDUP_TTL_MS = 10 * 60 * 1000;

export function isDuplicate(messageId: string): boolean {
  const now = Date.now();
  for (const [id, ts] of seenMessageIds) {
    if (now - ts >= DEDUP_TTL_MS) seenMessageIds.delete(id);
  }
  if (seenMessageIds.has(messageId)) return true;
  seenMessageIds.set(messageId, now);
  return false;
}

/**
 * Limite de tasa por numero: protege el saldo de la API de IA ante un
 * numero que manda muchos mensajes seguidos (por error o a proposito).
 * Dos ventanas: una corta (ráfagas) y una larga (goteo sostenido todo el dia).
 */
const RATE_LIMIT_MAX = 15; // mensajes por minuto
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const rateLimits = new Map<string, { count: number; windowStart: number }>();

const DAILY_LIMIT_MAX = 150; // mensajes por dia (de sobra para un cliente real, corta el goteo sostenido)
const DAILY_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000;
const dailyLimits = new Map<string, { count: number; windowStart: number }>();

function withinLimit(
  map: Map<string, { count: number; windowStart: number }>,
  userId: string,
  max: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  const entry = map.get(userId);
  if (!entry || now - entry.windowStart >= windowMs) {
    map.set(userId, { count: 1, windowStart: now });
    return true;
  }
  entry.count++;
  return entry.count <= max;
}

/** true si el mensaje se puede procesar, false si supero algun limite y hay que descartarlo. */
export function checkRateLimit(userId: string): boolean {
  // Siempre se evaluan ambas (para que el contador del dia avance aunque el de minuto ya haya fallado).
  const withinMinute = withinLimit(rateLimits, userId, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
  const withinDay = withinLimit(dailyLimits, userId, DAILY_LIMIT_MAX, DAILY_LIMIT_WINDOW_MS);
  return withinMinute && withinDay;
}

/**
 * Deteccion de mensajes repetidos: si el mismo texto llega identico varias
 * veces seguidas del mismo numero, no tiene sentido volver a pagarle a la
 * IA por la misma pregunta — se responde una vez y las repeticiones se ignoran.
 */
const lastMessageByUser = new Map<string, string>();

/** true si este texto es identico al ultimo mensaje procesado de este mismo usuario. */
export function isRepeatedMessage(userId: string, text: string): boolean {
  const normalized = text.trim().toLowerCase();
  const last = lastMessageByUser.get(userId);
  lastMessageByUser.set(userId, normalized);
  return normalized.length > 0 && normalized === last;
}
