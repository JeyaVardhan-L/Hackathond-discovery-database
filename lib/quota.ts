import { kvGet, kvUpdate } from "./store";

/**
 * Tracks free-tier usage per provider slot ("groq#0", "tavily#1", ...):
 * requests today and cooldowns after rate limits or errors. Lets the
 * routers skip a provider *before* it starts failing.
 */
interface QuotaState {
  day: string; // UTC YYYY-MM-DD the counters belong to
  used: Record<string, number>;
  failures: Record<string, number>;
  cooldownUntil: Record<string, number>; // epoch ms
  lastError: Record<string, string>;
}

const KEY = "quota";
const today = () => new Date().toISOString().slice(0, 10);
const empty = (): QuotaState => ({ day: today(), used: {}, failures: {}, cooldownUntil: {}, lastError: {} });

function roll(s: QuotaState | null): QuotaState {
  if (!s) return empty();
  if (s.day !== today()) return { ...empty(), cooldownUntil: s.cooldownUntil, lastError: s.lastError };
  return s;
}

let cache: { state: QuotaState; at: number } | null = null;

/** Forget the in-memory copy (tests switch stores between runs). */
export function resetQuotaCache(): void {
  cache = null;
}

async function read(): Promise<QuotaState> {
  if (cache && Date.now() - cache.at < 2000) return cache.state;
  const state = roll(await kvGet<QuotaState>(KEY));
  cache = { state, at: Date.now() };
  return state;
}

async function write(fn: (s: QuotaState) => void): Promise<void> {
  const next = await kvUpdate<QuotaState>(KEY, (cur) => {
    const s = roll(cur);
    fn(s);
    return s;
  });
  cache = { state: next, at: Date.now() };
}

/** Milliseconds until the next UTC midnight (when most daily quotas reset). */
export function msUntilUtcMidnight(): number {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime();
}

export async function canUse(slot: string, dailyLimit: number): Promise<{ ok: boolean; reason?: string }> {
  const s = await read();
  const until = s.cooldownUntil[slot] ?? 0;
  if (until > Date.now()) {
    return { ok: false, reason: `cooling down for ${Math.ceil((until - Date.now()) / 1000)}s` };
  }
  if ((s.used[slot] ?? 0) >= dailyLimit) return { ok: false, reason: `daily limit ${dailyLimit} reached` };
  return { ok: true };
}

export async function recordUse(slot: string): Promise<void> {
  await write((s) => {
    s.used[slot] = (s.used[slot] ?? 0) + 1;
  });
}

export type FailureKind = "rate_minute" | "rate_daily" | "auth" | "server" | "bad_output";

/** Record a failure and put the slot on cooldown for an appropriate time. */
export async function recordFailure(slot: string, kind: FailureKind, message: string): Promise<void> {
  const cooldownMs: Record<FailureKind, number> = {
    rate_minute: 65_000,
    rate_daily: msUntilUtcMidnight(),
    auth: 6 * 3600_000,
    server: 30_000,
    bad_output: 0,
  };
  await write((s) => {
    s.failures[slot] = (s.failures[slot] ?? 0) + 1;
    s.lastError[slot] = `${kind}: ${message}`.slice(0, 300);
    if (cooldownMs[kind] > 0) s.cooldownUntil[slot] = Date.now() + cooldownMs[kind];
  });
}

/** Classify an HTTP failure from any provider. */
export function classifyHttpFailure(status: number, body: string): FailureKind {
  if (status === 429) {
    return /per.?day|daily|quota|RESOURCE_EXHAUSTED|exceeded your current|limit: ?\d+ ?\/ ?day/i.test(body)
      ? "rate_daily"
      : "rate_minute";
  }
  if (status === 401 || status === 403) return "auth";
  if (status === 402) return "rate_daily"; // out of free credits
  return "server";
}

export interface QuotaSnapshot {
  day: string;
  used: Record<string, number>;
  failures: Record<string, number>;
  cooldownUntil: Record<string, number>;
  lastError: Record<string, string>;
}

export async function quotaSnapshot(): Promise<QuotaSnapshot> {
  cache = null;
  return read();
}
