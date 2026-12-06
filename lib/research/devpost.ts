import { canUse, recordFailure, recordUse } from "../quota";
import { USER_AGENT } from "./fetch";
import type { StructuredEvent } from "./page";
import { canonicalizeUrl } from "./urls";

/** One hackathon from Devpost's public listing API (fields we use). */
export interface DevpostHackathon {
  id: number;
  title: string;
  url: string;
  submission_period_dates?: string;
  displayed_location?: { location?: string };
  themes?: { name: string }[];
  prize_amount?: string;
  organization_name?: string | null;
  open_state?: string;
  thumbnail_url?: string;
  time_left_to_submission?: string;
  invite_only?: boolean;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Parse Devpost's "Oct 27 - Dec 22, 2026" / "Dec 01, 2026 - Jan 15, 2027" /
 * "Nov 01 - 03, 2026" into ISO dates.
 */
export function parseDevpostPeriod(s: string): { start: string; end: string } | null {
  const m = s
    .trim()
    .match(/^([A-Za-z]{3})[a-z]*\s+(\d{1,2})(?:,\s*(\d{4}))?\s*[-–]\s*(?:([A-Za-z]{3})[a-z]*\s+)?(\d{1,2}),\s*(\d{4})$/);
  if (!m) return null;
  const [, m1, d1, y1, m2, d2, y2] = m;
  const startMonth = MONTHS[m1.toLowerCase()];
  const endMonth = m2 ? MONTHS[m2.toLowerCase()] : startMonth;
  if (!startMonth || !endMonth) return null;
  const endYear = Number(y2);
  // If no start year: same year, unless the period wraps past New Year.
  const startYear = y1 ? Number(y1) : startMonth > endMonth ? endYear - 1 : endYear;
  return {
    start: `${startYear}-${pad(startMonth)}-${pad(Number(d1))}`,
    end: `${endYear}-${pad(endMonth)}-${pad(Number(d2))}`,
  };
}

/** Prize text without Devpost's HTML wrapper, e.g. "$120,000". */
export const devpostPrize = (h: DevpostHackathon) => (h.prize_amount ?? "").replace(/<[^>]+>/g, "").trim() || undefined;

async function api(params: string): Promise<DevpostHackathon[]> {
  const slot = "devpost-api#0";
  if (!(await canUse(slot, Number(process.env.DEVPOST_DAILY_LIMIT) || 300)).ok) return [];
  await recordUse(slot);
  const base = process.env.DEVPOST_API_BASE?.trim() || "https://devpost.com";
  try {
    const res = await fetch(`${base}/api/hackathons?${params}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      await recordFailure(slot, res.status === 429 ? "rate_minute" : "server", `HTTP ${res.status}`);
      return [];
    }
    const data = (await res.json()) as { hackathons?: DevpostHackathon[] };
    return data.hackathons ?? [];
  } catch (err) {
    await recordFailure(slot, "server", (err as Error).message);
    return [];
  }
}

/** Search Devpost hackathons by name (keyless). */
export const devpostSearch = (query: string, perPage = 8) =>
  api(`search=${encodeURIComponent(query)}&per_page=${perPage}`);

/** Open and upcoming Devpost hackathons, soonest deadline first (for Discover). */
export async function devpostListing(pages = 2): Promise<DevpostHackathon[]> {
  const out: DevpostHackathon[] = [];
  for (let page = 1; page <= pages; page++) {
    const batch = await api(`status[]=upcoming&status[]=open&order_by=deadline&per_page=24&page=${page}`);
    out.push(...batch);
    if (batch.length < 24) break;
  }
  return out;
}

/** Find the listing entry for a <slug>.devpost.com URL. */
export async function devpostLookup(url: string): Promise<DevpostHackathon | null> {
  const canon = canonicalizeUrl(url);
  const slug = canon?.match(/^https:\/\/([a-z0-9-]+)\.devpost\.com\/$/)?.[1];
  if (!slug) return null;
  const results = await devpostSearch(slug.replace(/-/g, " "), 10);
  return results.find((h) => canonicalizeUrl(h.url) === canon) ?? null;
}

export function devpostStructured(h: DevpostHackathon): StructuredEvent {
  const period = h.submission_period_dates ? parseDevpostPeriod(h.submission_period_dates) : null;
  return {
    from: "app-json",
    name: `${h.title} — submission period`,
    startDate: period?.start,
    endDate: period?.end,
    location: h.displayed_location?.location,
    mode: /online/i.test(h.displayed_location?.location ?? "") ? "Online" : undefined,
    url: h.url,
    organizer: h.organization_name ?? undefined,
  };
}

export function devpostSummary(h: DevpostHackathon): string {
  return [
    `DEVPOST LISTING (official API):`,
    `Title: ${h.title}`,
    h.organization_name && `Organizer: ${h.organization_name}`,
    h.submission_period_dates && `Submission period: ${h.submission_period_dates}`,
    h.time_left_to_submission && `Time left: ${h.time_left_to_submission}`,
    h.displayed_location?.location && `Location: ${h.displayed_location.location}`,
    devpostPrize(h) && `Prizes: ${devpostPrize(h)}`,
    h.themes?.length && `Themes: ${h.themes.map((t) => t.name).join(", ")}`,
    h.invite_only && `Invite only`,
  ]
    .filter(Boolean)
    .join("\n");
}
