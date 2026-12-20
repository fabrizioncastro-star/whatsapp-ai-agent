# Chatbot IA para WhatsApp

Agente de IA conversacional para atencion de clientes por WhatsApp, construido sobre la **WhatsApp Cloud API** (Meta) y **Claude** (Anthropic). Mantiene conversaciones 1 a 1 con memoria por usuario y responde a partir de una base de conocimiento en archivos markdown.

## Arquitectura

```
Cliente (WhatsApp) --> Meta Cloud API --> POST /webhook (este servidor)
                                              |
                                   verifica firma HMAC de Meta
                                              |
                                   agente Claude + base de conocimiento
                                   (memoria de conversacion por usuario)
                                              |
Cliente (WhatsApp) <-- Meta Cloud API <-- respuesta del agente
```

- `src/index.ts` — servidor Express: verificacion del webhook, firma HMAC, ruteo de mensajes.
- `src/agent.ts` — el agente: instrucciones (system prompt), base de conocimiento y llamada a Claude con prompt caching.
- `src/memory.ts` — historial de conversacion por numero (TTL 24h) y deduplicacion de webhooks.
- `src/whatsapp.ts` — envio de mensajes y confirmacion de lectura via Graph API.
- `knowledge/` — la base de conocimiento: **un archivo .md por tema/evento**. Para un evento nuevo, se agrega un archivo y se reinicia el servidor.

## Probar GRATIS sin API key (modo local)

No hace falta pagar nada para desarrollar y probar. Dos piezas:

**1. IA local con [Ollama](https://ollama.com)** (reemplaza a Claude durante las pruebas):

```sh
# Instalar Ollama para Windows desde https://ollama.com/download
ollama pull llama3.2        # modelo liviano (~2 GB). Mejor calidad en espanol: ollama pull qwen2.5:7b
```

**2. Chat de terminal** (no necesita WhatsApp, Meta, ni .env):

```sh
set LLM_PROVIDER=ollama && npm run chat
```

Conversas con el agente en la consola usando la base de conocimiento de `knowledge/` — perfecto para probar el caso de los eventos y afinar las respuestas antes de tocar WhatsApp.

Para probar **con WhatsApp de verdad y seguir sin pagar**: el numero de prueba de Meta es gratis, ngrok es gratis, y con `LLM_PROVIDER=ollama` en el `.env` el servidor completo (`npm run dev`) corre sin API key. El costo cero cubre todo el desarrollo; la API de Claude se contrata recien al pasar a produccion (mejor calidad de respuestas y sin depender de tu PC encendida).

## Puesta en marcha

### 1. Requisitos previos (lado Meta — se hace una vez)

1. Cuenta en [Meta for Developers](https://developers.facebook.com) y crear una **App** de tipo Business.
2. Agregar el producto **WhatsApp** a la app. Meta te da un **numero de prueba gratis** para desarrollar.
3. Anotar del panel de WhatsApp: el **Phone number ID** y un **token de acceso** (para produccion, crear un System User en Business Manager con token permanente).
4. Copiar el **App Secret** (Configuracion -> Basico de la app).
5. Para produccion: verificar el negocio en Business Manager y registrar el numero real del cliente.

### 2. Configuracion local

```sh
npm install
copy .env.example .env
# completar .env con las credenciales
npm run dev
```

### 3. Exponer el webhook y registrarlo en Meta

En desarrollo, usar un tunel (el webhook debe ser HTTPS publico). El proyecto ya integra el arranque conjunto del servidor + ngrok en un solo comando:

```sh
npm run dev:public
```

(Esto corre `npm run dev` y `ngrok http 3000` juntos, con logs etiquetados por color. Alternativamente se pueden correr por separado con `npm run dev` + `ngrok http 3000` en dos terminales.)

En el panel de Meta -> WhatsApp -> Configuration -> Webhook:
- **Callback URL**: `https://<tu-tunel>.ngrok.app/webhook`
- **Verify token**: el mismo valor que pusiste en `WHATSAPP_VERIFY_TOKEN`
- Suscribirse al campo **messages**.

### 4. Probar

Enviar un WhatsApp al numero de prueba desde un telefono registrado como tester. El bot responde usando la base de conocimiento de `knowledge/`.

## Despliegue en produccion

Cualquier hosting Node con HTTPS sirve (Railway, Render, Fly.io, VPS). Pasos:
1. Deploy del repo (`npm run build` + `npm start`).
2. Variables de entorno de `.env` cargadas en el hosting.
3. Actualizar la Callback URL del webhook en Meta a la URL de produccion.
4. Cambiar el token temporal por un token permanente de System User.

## Base de conocimiento (el caso "eventos")

- Cada `.md` en `knowledge/` se inyecta al agente como contexto (con prompt caching para abaratar).
- Flujo para un evento: crear un archivo `.md` con los datos, hacer deploy/reiniciar. Listo: la gente le pregunta al bot por el evento.
- El agente tiene instruccion estricta de **no inventar** datos y derivar a un humano cuando no sabe.

## Mejoras siguientes (roadmap sugerido)

- [ ] Persistencia de memoria en Redis/SQLite (hoy es en memoria del proceso)
- [ ] Recarga de la base de conocimiento sin reiniciar
- [ ] Soporte de audios (transcripcion) e imagenes
- [ ] Herramientas del agente: consultar stock, agendar reservas, escalar a humano con notificacion
- [ ] Canal Instagram (Messaging API) reutilizando el mismo agente
- [ ] Panel simple para ver conversaciones

## Sobre este repositorio

Versión de portafolio. El negocio, los productos y los precios de `knowledge/` son ficticios.

**Autor:** Fabrizio Castro · [GitHub](https://github.com/fabrizioncastro-star) · [LinkedIn](https://www.linkedin.com/in/fabrizio-castro-roca)
