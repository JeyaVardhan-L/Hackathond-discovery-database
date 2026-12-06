import { getProviders } from "./ai/providers";
import { searchProviders } from "./research/search";
import { quotaSnapshot, type QuotaSnapshot } from "./quota";
import { authConfigured, icsToken } from "./auth";
import { telegramConfigured, telegramMode } from "./telegram";
import { lastJobRun } from "./jobs";

export interface ServiceStatus {
  id: string;
  label: string;
  configured: boolean;
  keys: number;
  usedToday: number;
  limitToday: number;
  /** Epoch ms until which every key is resting, if all are. */
  coolingUntil?: number;
  lastError?: string;
  signupUrl?: string;
  roles?: string[];
}

function summarise(prefix: string, keys: number, limit: number, q: QuotaSnapshot) {
  const slots = Array.from({ length: keys }, (_, k) => `${prefix}#${k}`);
  const now = Date.now();
  const cooling = slots.map((s) => q.cooldownUntil[s] ?? 0);
  const allCooling = keys > 0 && cooling.every((c) => c > now);
  const errors = slots.map((s) => q.lastError[s]).filter(Boolean);
  return {
    usedToday: slots.reduce((n, s) => n + (q.used[s] ?? 0), 0),
    limitToday: limit * keys,
    coolingUntil: allCooling ? Math.min(...cooling) : undefined,
    // Error text comes from the provider; trim it and never include keys.
    lastError: errors.length ? errors[errors.length - 1].slice(0, 160) : undefined,
  };
}

export async function appStatus(origin: string) {
  const q = await quotaSnapshot();
  const ai: ServiceStatus[] = getProviders().map((p) => ({
    id: p.id,
    label: p.label,
    configured: p.keys.length > 0,
    keys: p.keys.length,
    signupUrl: p.signupUrl,
    roles: [p.textModel ? "text" : "", p.visionModel ? "screenshots" : ""].filter(Boolean),
    ...summarise(p.id, p.keys.length, p.dailyLimit, q),
  }));
  const search: ServiceStatus[] = searchProviders().map((p) => ({
    id: p.id,
    label: p.id,
    configured: p.keys.length > 0,
    keys: p.keys.length,
    ...summarise(`search:${p.id}`, p.keys.length, p.dailyLimit, q),
  }));
  const token = icsToken();
  return {
    day: q.day,
    ai,
    search,
    auth: { enabled: authConfigured() },
    calendarUrl: token || !authConfigured() ? `${origin}/api/calendar.ics${token ? `?token=${token}` : ""}` : null,
    telegram: {
      configured: telegramConfigured(),
      chatSet: Boolean(process.env.TELEGRAM_CHAT_ID?.trim()),
      mode: telegramMode(),
    },
    storage: process.env.DATABASE_URL ? "postgres" : "files",
    jobs: await lastJobRun(),
  };
}

export type AppStatus = Awaited<ReturnType<typeof appStatus>>;
