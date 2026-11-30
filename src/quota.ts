import type { Store } from "./store.js";

/** Official unit costs of YouTube Data API v3 methods. */
export const YOUTUBE_COSTS = {
  "videos.insert": 1600,
  "videos.update": 50,
  "videos.delete": 50,
  "thumbnails.set": 50,
  "captions.insert": 400,
  "playlists.insert": 50,
  "playlistItems.insert": 50,
  "commentThreads.list": 1,
  "comments.insert": 50,
  "comments.setModerationStatus": 50,
  "list": 1,
} as const;
export type YoutubeMethod = keyof typeof YOUTUBE_COSTS;

export const YOUTUBE_DAILY_LIMIT = 10_000;

/** The YouTube quota resets at midnight Pacific time. */
export function quotaDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** All three YouTube channels share one Google Cloud project, so the counter is global. */
export class QuotaTracker {
  constructor(private readonly store: Store, private readonly limit = YOUTUBE_DAILY_LIMIT, private readonly clock: () => Date = () => new Date()) {}

  used(): number {
    const row = this.store.db.prepare(`SELECT used FROM quota_usage WHERE scope = 'youtube' AND day = ?`).get(quotaDay(this.clock())) as { used: number } | undefined;
    return row?.used ?? 0;
  }

  remaining(): number { return Math.max(0, this.limit - this.used()); }

  canSpend(method: YoutubeMethod, times = 1): boolean { return YOUTUBE_COSTS[method] * times <= this.remaining(); }

  /** Reserves the cost before the call so concurrent jobs cannot overspend. Throws when it would exceed the limit. */
  spend(method: YoutubeMethod, times = 1): void {
    const cost = YOUTUBE_COSTS[method] * times, day = quotaDay(this.clock());
    this.store.db.exec("BEGIN IMMEDIATE");
    try {
      const row = this.store.db.prepare(`SELECT used FROM quota_usage WHERE scope = 'youtube' AND day = ?`).get(day) as { used: number } | undefined;
      const used = row?.used ?? 0;
      if (used + cost > this.limit) throw new Error(`YouTube quota would be exceeded (${used}/${this.limit} used, ${method} costs ${cost})`);
      this.store.db.prepare(`INSERT INTO quota_usage (scope, day, used) VALUES ('youtube', ?, ?) ON CONFLICT(scope, day) DO UPDATE SET used = excluded.used`).run(day, used + cost);
      this.store.db.exec("COMMIT");
    } catch (error) { this.store.db.exec("ROLLBACK"); throw error; }
  }

  status() {
    const used = this.used();
    return { day: quotaDay(this.clock()), limit: this.limit, used, remaining: this.limit - used, uploadsLeft: Math.floor((this.limit - used) / YOUTUBE_COSTS["videos.insert"]) };
  }
}
