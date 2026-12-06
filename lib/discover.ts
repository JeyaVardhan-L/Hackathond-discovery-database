import { createHash } from "crypto";
import { fetchPublic } from "./research/fetch";
import { decodeEntities } from "./research/page";
import { devpostListing, devpostPrize, parseDevpostPeriod } from "./research/devpost";
import { canonicalizeUrl } from "./research/urls";
import { getStore, kvGet, kvSet } from "./store";
import { toSafeHttpUrl, type DiscoveredHackathon, type Mode } from "./types";

const idFor = (url: string) => createHash("sha1").update(canonicalizeUrl(url) ?? url).digest("hex").slice(0, 16);
const isoDay = (s?: string | null) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : undefined);

function modeOf(s?: string | null): Mode | undefined {
  if (!s) return undefined;
  if (/hybrid/i.test(s)) return "Hybrid";
  if (/online|digital|virtual/i.test(s)) return "Online";
  if (/person|offline|physical/i.test(s)) return "Offline";
  return undefined;
}

export async function fromDevpost(now: string): Promise<DiscoveredHackathon[]> {
  const list = await devpostListing(2);
  return list
    .filter((h) => !h.invite_only && toSafeHttpUrl(h.url))
    .map((h) => {
      const period = h.submission_period_dates ? parseDevpostPeriod(h.submission_period_dates) : null;
      const loc = h.displayed_location?.location;
      return {
        id: idFor(h.url),
        source: "devpost" as const,
        title: h.title,
        url: h.url,
        organizer: h.organization_name ?? undefined,
        startsAt: period?.start,
        endsAt: period?.end,
        dateText: h.submission_period_dates,
        location: loc,
        mode: /online/i.test(loc ?? "") ? "Online" : loc ? "Offline" : undefined,
        prize: devpostPrize(h),
        themes: h.themes?.map((t) => t.name).slice(0, 6),
        imageUrl: h.thumbnail_url?.startsWith("//") ? `https:${h.thumbnail_url}` : h.thumbnail_url,
        fetchedAt: now,
      };
    });
}

interface MlhEvent {
  name?: string;
  startsAt?: string;
  endsAt?: string;
  formatLabel?: string;
  websiteUrl?: string;
  venueAddress?: string | { city?: string; state?: string; country?: string };
  url?: string;
  dateRange?: string;
}

/** Find the "upcomingEvents" array in MLH's embedded page data. */
export function parseMlhPage(html: string): MlhEvent[] {
  for (const m of html.matchAll(/<script[^>]*data-page=[^>]*>([\s\S]*?)<\/script>|<div[^>]*data-page="([^"]+)"/gi)) {
    const raw = m[1] ?? decodeEntities(m[2] ?? "");
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      continue;
    }
    const stack: unknown[] = [data];
    let guard = 0;
    while (stack.length && guard++ < 20_000) {
      const o = stack.pop();
      if (!o || typeof o !== "object") continue;
      const rec = o as Record<string, unknown>;
      if (Array.isArray(rec.upcomingEvents)) return rec.upcomingEvents as MlhEvent[];
      stack.push(...Object.values(rec).filter((v) => v && typeof v === "object"));
    }
  }
  return [];
}

export async function fromMlh(now: string): Promise<DiscoveredHackathon[]> {
  const year = new Date().getUTCMonth() >= 6 ? new Date().getUTCFullYear() + 1 : new Date().getUTCFullYear();
  const url = process.env.MLH_EVENTS_URL?.trim() || `https://www.mlh.com/seasons/${year}/events`;
  const page = await fetchPublic(url, { timeoutMs: 15_000 });
  if (page.status !== 200) return [];
  return parseMlhPage(page.body)
    .map((e): DiscoveredHackathon | null => {
      const url = toSafeHttpUrl(e.websiteUrl ?? "") ?? toSafeHttpUrl(e.url ? new URL(e.url, "https://www.mlh.com").href : "");
      if (!e.name || !url) return null;
      const venue =
        typeof e.venueAddress === "string"
          ? e.venueAddress
          : [e.venueAddress?.city, e.venueAddress?.state, e.venueAddress?.country].filter(Boolean).join(", ") || undefined;
      return {
        id: idFor(url),
        source: "mlh",
        title: e.name,
        url,
        organizer: "MLH member event",
        startsAt: isoDay(e.startsAt),
        endsAt: isoDay(e.endsAt),
        dateText: e.dateRange,
        location: venue,
        mode: modeOf(e.formatLabel),
        fetchedAt: now,
      };
    })
    .filter((x): x is DiscoveredHackathon => x !== null);
}

const FETCHED_KEY = "discover:fetchedAt";

/**
 * Refresh the Discover feed (at most every `minHours`). Items you already
 * sent to the Inbox keep their link to that capture.
 */
export async function refreshDiscover(opts: { minHours?: number; force?: boolean } = {}) {
  const last = await kvGet<string>(FETCHED_KEY);
  if (!opts.force && last && Date.now() - Date.parse(last) < (opts.minHours ?? 12) * 3_600_000) {
    return { skipped: true, count: 0, errors: [] as string[] };
  }
  const now = new Date().toISOString();
  const errors: string[] = [];
  const results = await Promise.all(
    [
      ["devpost", fromDevpost],
      ["mlh", fromMlh],
    ].map(async ([name, fn]) => {
      try {
        return await (fn as (n: string) => Promise<DiscoveredHackathon[]>)(now);
      } catch (err) {
        errors.push(`${name}: ${(err as Error).message}`);
        return [];
      }
    })
  );
  const fresh = results.flat();
  const store = await getStore();
  const old = new Map((await store.list<DiscoveredHackathon>("discovered")).map((d) => [d.id, d]));
  if (fresh.length) {
    const seen = new Set<string>();
    for (const d of fresh) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      await store.put("discovered", { ...d, captureId: old.get(d.id)?.captureId });
    }
    // Drop items that are no longer listed (unless you already acted on them).
    for (const [id, d] of old) if (!seen.has(id) && !d.captureId) await store.remove("discovered", id);
  }
  await kvSet(FETCHED_KEY, now);
  return { skipped: false, count: fresh.length, errors };
}

export async function listDiscovered(): Promise<DiscoveredHackathon[]> {
  const list = await (await getStore()).list<DiscoveredHackathon>("discovered");
  const today = new Date().toISOString().slice(0, 10);
  return list
    .filter((d) => !d.endsAt || d.endsAt >= today)
    .sort((a, b) => (a.startsAt ?? "9999").localeCompare(b.startsAt ?? "9999"));
}
