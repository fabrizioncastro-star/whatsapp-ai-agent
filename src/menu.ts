import { config } from "./config.js";

/**
 * Opciones del menu principal (lista interactiva de WhatsApp). Se responden
 * al instante, sin pasar por la IA, para que sean rapidas y siempre exactas.
 */
export const MENU_SECTIONS = [
  {
    title: "Menu principal",
    rows: [
      {
        id: "menu_catalogo",
        title: "Catalogo completo",
        description: "Todos nuestros productos y precios",
      },
      {
        id: "menu_kits",
        title: "Kits y combos",
        description: "Combos con descuento especial",
      },
      {
        id: "menu_pregunta",
        title: "Preguntar algo puntual",
        description: "Cuentame que necesitas",
      },
    ],
  },
];

export function greetingText(): string {
  return `¡Hola! Bienvenido/a a *${config.businessName}* 🌿 ¿En qué te ayudo hoy?`;
}

export const CATALOGO_TEXT = `📋 *Catálogo de demostración*

🧴 *Limpiador Facial Demo*
💰 S/ 10

✨ *Sérum Demo*
💰 S/ 20

¿Quieres que te cuente más sobre alguno? Escríbeme el nombre 😊`;

export const KITS_TEXT = `🎁 *Kits de demostración*

🎀 *Kit Básico Demo*
💰 S/ 25

¿Quieres el detalle? Escríbeme el nombre 😊`;

export const PREGUNTA_PROMPT = "Cuéntame qué necesitas y te ayudo 😊";
