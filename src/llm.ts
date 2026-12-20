import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config.js";

/**
 * Capa de proveedor de IA. El resto del codigo no sabe que modelo hay detras:
 * - "anthropic": Claude via API (produccion)
 * - "ollama":    modelo local gratuito (desarrollo/pruebas sin costo)
 */

export interface SimpleMessage {
  role: "user" | "assistant";
  content: string;
}

let anthropicClient: Anthropic | null = null;

async function generateWithAnthropic(
  instructions: string,
  knowledge: string,
  messages: SimpleMessage[],
): Promise<string> {
  anthropicClient ??= new Anthropic({ apiKey: config.anthropicApiKey });
  const response = await anthropicClient.messages.create({
    model: config.model,
    max_tokens: 1024,
    system: [
      { type: "text", text: instructions },
      // Prefijo estable (conocimiento) cacheado entre requests para abaratar
      { type: "text", text: knowledge, cache_control: { type: "ephemeral" } },
    ],
    messages,
  });
  return response.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
}

async function generateWithOllama(
  instructions: string,
  knowledge: string,
  messages: SimpleMessage[],
): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${config.ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.ollamaModel,
        stream: false,
        options: { num_predict: 500 }, // suficiente para una respuesta conversacional sin cortarse, pero acotado
        messages: [
          { role: "system", content: `${instructions}\n\n${knowledge}` },
          ...messages,
        ],
      }),
    });
  } catch (err) {
    throw new Error(
      `No se pudo conectar con Ollama en ${config.ollamaUrl}. ` +
        `¿Esta instalado y corriendo? (descarga: https://ollama.com, luego: ollama pull ${config.ollamaModel})`,
      { cause: err },
    );
  }
  if (!res.ok) {
    throw new Error(`Ollama respondio ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as { message?: { content?: string } };
  return (data.message?.content ?? "").trim();
}

export async function generate(
  instructions: string,
  knowledge: string,
  messages: SimpleMessage[],
): Promise<string> {
  if (config.llmProvider === "ollama") {
    return generateWithOllama(instructions, knowledge, messages);
  }
  return generateWithAnthropic(instructions, knowledge, messages);
}
