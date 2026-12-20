import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { config, assertLlmEnv } from "./config.js";
import { respondTo } from "./agent.js";

/**
 * Chat local de terminal: prueba el agente y la base de conocimiento sin
 * WhatsApp, sin Meta y (con LLM_PROVIDER=ollama) sin gastar un centavo.
 *
 *   npm run chat                        -> usa el proveedor del .env
 *   LLM_PROVIDER=ollama npm run chat    -> fuerza modo local gratuito
 */

assertLlmEnv();

const providerLabel =
  config.llmProvider === "ollama"
    ? `ollama (${config.ollamaModel} en ${config.ollamaUrl})`
    : `anthropic (${config.model})`;

console.log(`\nChat local con el agente de ${config.businessName}`);
console.log(`Proveedor de IA: ${providerLabel}`);
console.log('Escribe tu mensaje y presiona Enter. Escribe "salir" para terminar.\n');

const rl = readline.createInterface({ input: stdin, output: stdout });

while (true) {
  let line: string;
  try {
    line = (await rl.question("Tu:  ")).trim();
  } catch {
    break; // stdin cerrado (Ctrl+C o fin de la entrada)
  }
  if (!line) continue;
  if (line.toLowerCase() === "salir") break;
  try {
    const reply = await respondTo("chat-local", line);
    console.log(`\nBot: ${reply}\n`);
  } catch (err) {
    console.error(`\n[error] ${err instanceof Error ? err.message : String(err)}\n`);
  }
}

rl.close();
console.log("Hasta luego.");
