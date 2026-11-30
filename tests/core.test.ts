import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { decrypt, encrypt } from "../src/crypto.js";
import { loadConfig } from "../src/config.js";
import { redact } from "../src/errors.js";
import { bearerOk } from "../src/http.js";
import { QuotaTracker, quotaDay } from "../src/quota.js";
import { Store } from "../src/store.js";

const key = randomBytes(32);
const store = () => new Store("", key, ":memory:");

describe("crypto", () => {
  it("round-trips and rejects the wrong key or tampering", () => {
    const blob = encrypt(key, "secret-value");
    expect(decrypt(key, blob)).toBe("secret-value");
    expect(() => decrypt(randomBytes(32), blob)).toThrow();
    blob[blob.length - 1]! ^= 1;
    expect(() => decrypt(key, blob)).toThrow();
  });
});

describe("store", () => {
  it("keeps tokens encrypted and never lists them", () => {
    const s = store();
    s.declareAccount("yt-1", "youtube");
    s.saveTokens("yt-1", { refresh_token: "rt-123" }, { displayName: "Main" });
    expect(s.loadTokens<{ refresh_token: string }>("yt-1")?.refresh_token).toBe("rt-123");
    const raw = s.db.prepare("SELECT token_blob FROM accounts").get() as { token_blob: Uint8Array };
    expect(Buffer.from(raw.token_blob).includes("rt-123")).toBe(false);
    expect(JSON.stringify(s.listAccounts())).not.toContain("rt-123");
    expect(s.listAccounts()[0]).toMatchObject({ alias: "yt-1", connected: true, displayName: "Main" });
  });
  it("rejects bad aliases and platform clashes", () => {
    const s = store();
    expect(() => s.declareAccount("Bad Alias", "youtube")).toThrow();
    s.declareAccount("yt-1", "youtube");
    expect(() => s.declareAccount("yt-1", "instagram")).toThrow();
  });
});

describe("quota", () => {
  it("counts a shared daily budget and blocks overspend", () => {
    const q = new QuotaTracker(store(), 10_000);
    for (let i = 0; i < 6; i++) q.spend("videos.insert");
    expect(q.status()).toMatchObject({ used: 9600, remaining: 400, uploadsLeft: 0 });
    expect(() => q.spend("videos.insert")).toThrow(/quota/);
    expect(q.used()).toBe(9600);
  });
  it("resets on the next Pacific day", () => {
    let now = new Date("2026-12-01T10:00:00Z");
    const q = new QuotaTracker(store(), 10_000, () => now);
    q.spend("videos.insert");
    now = new Date("2026-12-02T10:00:00Z");
    expect(q.used()).toBe(0);
    expect(quotaDay(new Date("2026-12-01T07:30:00Z"))).toBe("2026-11-30");
  });
});

describe("security helpers", () => {
  it("checks bearer tokens", () => {
    expect(bearerOk("Bearer abc", "abc")).toBe(true);
    expect(bearerOk("Bearer abd", "abc")).toBe(false);
    expect(bearerOk(undefined, "abc")).toBe(false);
    expect(bearerOk("abc", "abc")).toBe(false);
  });
  it("redacts credentials from messages", () => {
    const text = redact("fail https://x/y?access_token=EAAB1234567890abcdefghij&a=1 Bearer ya29.abcDEF-123 AIzaSyA-1234567890abcdefghij");
    expect(text).not.toMatch(/EAAB|ya29|AIzaSy/);
  });
  it("rejects weak configuration without echoing values", () => {
    expect(() => loadConfig({ CREATOR_MCP_AUTH_TOKEN: "short", CREATOR_MCP_ENC_KEY: "x" })).toThrow(/AUTH_TOKEN/);
    try { loadConfig({ CREATOR_MCP_AUTH_TOKEN: "short-secret", CREATOR_MCP_ENC_KEY: "x" }); } catch (e) { expect(String(e)).not.toContain("short-secret"); }
  });
});
