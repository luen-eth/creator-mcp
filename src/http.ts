import { timingSafeEqual, createHash } from "node:crypto";
import { createServer as createHttpServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Deps } from "./server.js";
import { createServer } from "./server.js";

const MAX_BODY = 1_000_000;

/** Constant-time comparison of the presented bearer token against the configured one. */
export function bearerOk(header: string | undefined, token: string): boolean {
  const match = /^Bearer (.+)$/.exec(header ?? "");
  if (!match) return false;
  const a = createHash("sha256").update(match[1]!).digest(), b = createHash("sha256").update(token).digest();
  return timingSafeEqual(a, b);
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []; let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw Object.assign(new Error("Request too large"), { status: 413 });
    chunks.push(chunk as Buffer);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : undefined;
}

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
};

export function startHttp(deps: Deps, options: { port: number; authToken: string; host?: string }): Promise<Server> {
  const http = createHttpServer(async (req, res) => {
    try {
      if (req.url === "/healthz") return send(res, 200, { ok: true });
      if (req.url !== "/mcp") return send(res, 404, { error: "Not found" });
      if (!bearerOk(req.headers.authorization, options.authToken)) {
        res.setHeader("www-authenticate", "Bearer");
        return send(res, 401, { error: "Unauthorized" });
      }
      if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
      // Stateless: a fresh server and transport per request, so no session state to leak between clients.
      const server = createServer(deps);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on("close", () => { void transport.close(); void server.close(); });
      await server.connect(transport);
      await transport.handleRequest(req, res, await readBody(req));
    } catch (error) {
      const status = (error as { status?: number }).status ?? (error instanceof SyntaxError ? 400 : 500);
      if (!res.headersSent) send(res, status, { error: status === 500 ? "Internal error" : (error as Error).message });
    }
  });
  return new Promise(resolve => http.listen(options.port, options.host ?? "0.0.0.0", () => resolve(http)));
}
