import "dotenv/config";

export const config = {
  port: Number(process.env.PORT ?? 3000),

  // Proveedor de IA: "anthropic" (produccion) u "ollama" (pruebas locales gratis)
  llmProvider: (process.env.LLM_PROVIDER ?? "anthropic").toLowerCase(),

  // Anthropic (Claude)
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
  model: process.env.ANTHROPIC_MODEL ?? "claude-haiku-4-5",

  // Ollama (modelo local gratuito para desarrollo)
  ollamaUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
  ollamaModel: process.env.OLLAMA_MODEL ?? "llama3.2",

  // WhatsApp Cloud API (Meta) — solo requerido para el servidor webhook
  whatsappToken: process.env.WHATSAPP_TOKEN ?? "",
  phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
  verifyToken: process.env.WHATSAPP_VERIFY_TOKEN ?? "",
  appSecret: process.env.META_APP_SECRET ?? "",
  graphApiVersion: process.env.GRAPH_API_VERSION ?? "v23.0",

  // Negocio
  businessName: process.env.BUSINESS_NAME ?? "el negocio",
};

/** Corta el arranque con un mensaje claro si falta alguna variable del modo elegido. */
export function assertEnv(vars: Record<string, string>): void {
  const missing = Object.entries(vars)
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length > 0) {
    console.error(
      `[config] Faltan variables de entorno: ${missing.join(", ")}. Revisa tu .env (guia en .env.example).`,
    );
    process.exit(1);
  }
}

/** Valida solo lo que el proveedor de IA elegido necesita. */
export function assertLlmEnv(): void {
  if (config.llmProvider === "anthropic") {
    assertEnv({ ANTHROPIC_API_KEY: config.anthropicApiKey });
  } else if (config.llmProvider !== "ollama") {
    console.error(`[config] LLM_PROVIDER invalido: "${config.llmProvider}". Usa "anthropic" u "ollama".`);
    process.exit(1);
  }
}
