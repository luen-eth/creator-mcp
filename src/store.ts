import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { decrypt, encrypt } from "./crypto.js";

export type Platform = "youtube" | "instagram";
export type AccountRow = {
  alias: string;
  platform: Platform;
  externalId: string | null;
  displayName: string | null;
  connected: boolean;
  tokenExpiresAt: number | null;
  updatedAt: number;
};

const ALIAS = /^[a-z][a-z0-9-]{1,31}$/;

export class Store {
  readonly db: DatabaseSync;
  constructor(dataDir: string, private readonly key: Buffer, file = "creator-mcp.sqlite") {
    if (file !== ":memory:") mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file === ":memory:" ? file : join(dataDir, file));
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS accounts (
        alias TEXT PRIMARY KEY,
        platform TEXT NOT NULL CHECK (platform IN ('youtube','instagram')),
        external_id TEXT,
        display_name TEXT,
        token_blob BLOB,
        token_expires_at INTEGER,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS quota_usage (
        scope TEXT NOT NULL,
        day TEXT NOT NULL,
        used INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (scope, day)
      );
    `);
  }

  /** Creates the account slot (3 per platform are expected) without credentials. */
  declareAccount(alias: string, platform: Platform) {
    if (!ALIAS.test(alias)) throw new Error("Account alias must be 2-32 chars: a-z, 0-9, dash, starting with a letter");
    this.db.prepare(`INSERT OR IGNORE INTO accounts (alias, platform, updated_at) VALUES (?, ?, ?)`).run(alias, platform, Date.now());
    const row = this.db.prepare(`SELECT platform FROM accounts WHERE alias = ?`).get(alias) as { platform: Platform };
    if (row.platform !== platform) throw new Error(`Alias ${alias} already belongs to ${row.platform}`);
  }

  saveTokens(alias: string, tokens: unknown, meta: { externalId?: string; displayName?: string; expiresAt?: number | null }) {
    const blob = encrypt(this.key, JSON.stringify(tokens));
    const result = this.db.prepare(
      `UPDATE accounts SET token_blob = ?, external_id = COALESCE(?, external_id), display_name = COALESCE(?, display_name),
       token_expires_at = ?, updated_at = ? WHERE alias = ?`,
    ).run(blob, meta.externalId ?? null, meta.displayName ?? null, meta.expiresAt ?? null, Date.now(), alias);
    if (result.changes === 0) throw new Error(`Unknown account ${alias}`);
  }

  loadTokens<T>(alias: string): T | null {
    const row = this.db.prepare(`SELECT token_blob FROM accounts WHERE alias = ?`).get(alias) as { token_blob: Uint8Array | null } | undefined;
    if (!row?.token_blob) return null;
    return JSON.parse(decrypt(this.key, Buffer.from(row.token_blob))) as T;
  }

  listAccounts(): AccountRow[] {
    const rows = this.db.prepare(
      `SELECT alias, platform, external_id, display_name, token_blob IS NOT NULL AS connected, token_expires_at, updated_at
       FROM accounts ORDER BY platform, alias`,
    ).all() as Array<Record<string, unknown>>;
    return rows.map(r => ({
      alias: r.alias as string,
      platform: r.platform as Platform,
      externalId: (r.external_id as string | null) ?? null,
      displayName: (r.display_name as string | null) ?? null,
      connected: Boolean(r.connected),
      tokenExpiresAt: (r.token_expires_at as number | null) ?? null,
      updatedAt: r.updated_at as number,
    }));
  }

  close() { this.db.close(); }
}
