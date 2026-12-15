#!/usr/bin/env node
/**
 * OpenVan.camp MCP Server — stdio entry point.
 *
 * Used by Claude Desktop / Cursor / Windsurf / Continue when configured as
 *   { "command": "npx", "args": ["-y", "@openvancamp/mcp-server"] }
 *
 * For remote HTTP/SSE (ChatGPT Apps SDK, web-hosted clients) see dist/sse.js
 * which serves the same createServer() over Streamable HTTP.
 *
 * Homepage: https://openvan.camp/ai
 * License:  MIT (server); data is CC BY 4.0 (attribute OpenVan.camp).
 */
import { serveStdio, StdioServerTransport } from "@modelcontextprotocol/server/stdio";

import { VERSION } from "./config.js";
import { normalizeToolCallBody } from "./normalize.js";
import { createServer } from "./server.js";

/**
 * Синонимы аргументов и страны словами (normalize.ts) применялись только на HTTP (sse.ts): у
 * пользователей npx {"country_code":"ES"} в list_events молча терялся (прогон MCP, 15.12.2026).
 * Стандартного перехватчика у stdio нет — оборачиваем обработчик входящих сообщений транспорта.
 */
class NormalizingStdioTransport extends StdioServerTransport {
  constructor() {
    super();
    let handler: StdioServerTransport["onmessage"];
    Object.defineProperty(this, "onmessage", {
      configurable: true,
      enumerable: true,
      get: () => handler,
      set: (next: StdioServerTransport["onmessage"]) => {
        handler = next ? (message) => { normalizeToolCallBody(message); return next(message); } : next;
      },
    });
  }
}

async function main() {
  serveStdio(() => createServer(), { transport: new NormalizingStdioTransport() });
  // stderr so stdio stays clean for JSON-RPC traffic
  process.stderr.write(`openvan-mcp/${VERSION} ready (stdio).\n`);
}

main().catch((err) => {
  process.stderr.write(`[openvan-mcp] fatal: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
  process.exit(1);
});
