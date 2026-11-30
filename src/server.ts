import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { safeMessage } from "./errors.js";
import type { QuotaTracker } from "./quota.js";
import type { Store } from "./store.js";

export type Deps = { store: Store; quota: QuotaTracker };

const json = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });
const failure = (error: unknown) => ({ isError: true, content: [{ type: "text" as const, text: safeMessage(error) }] });

/** Wraps a handler so thrown errors become redacted tool errors, never stack traces or tokens. */
export function guard<A>(fn: (args: A) => unknown | Promise<unknown>) {
  return async (args: A) => { try { return json(await fn(args)); } catch (error) { return failure(error); } };
}

export function createServer(deps: Deps): McpServer {
  const server = new McpServer({ name: "creator-mcp", version: "0.1.0" });

  server.registerTool("accounts_list", {
    description: "List the configured YouTube and Instagram accounts (aliases) and whether each one is connected. Tokens are never returned.",
  }, guard(() => ({ accounts: deps.store.listAccounts() })));

  server.registerTool("quota_status", {
    description: "Show today's shared YouTube Data API quota (10,000 units/day, resets midnight Pacific; an upload costs 1,600).",
  }, guard(() => deps.quota.status()));

  return server;
}
