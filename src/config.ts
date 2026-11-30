import { z } from "zod";

const schema = z.object({
  CREATOR_MCP_AUTH_TOKEN: z.string().min(32, "CREATOR_MCP_AUTH_TOKEN must be at least 32 characters"),
  CREATOR_MCP_ENC_KEY: z.string().refine(v => Buffer.from(v, "base64").length === 32, "CREATOR_MCP_ENC_KEY must be 32 bytes, base64"),
  CREATOR_MCP_DATA_DIR: z.string().default("./data"),
  CREATOR_MCP_PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  CREATOR_MCP_PUBLIC_URL: z.string().url().default("http://localhost:8080"),
});

export type Config = {
  authToken: string;
  encKey: Buffer;
  dataDir: string;
  port: number;
  publicUrl: string;
};

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    // Names the failing variables only; values are never echoed.
    const names = parsed.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid configuration: ${names}`);
  }
  const v = parsed.data;
  return {
    authToken: v.CREATOR_MCP_AUTH_TOKEN,
    encKey: Buffer.from(v.CREATOR_MCP_ENC_KEY, "base64"),
    dataDir: v.CREATOR_MCP_DATA_DIR,
    port: v.CREATOR_MCP_PORT,
    publicUrl: v.CREATOR_MCP_PUBLIC_URL.replace(/\/$/, ""),
  };
}
