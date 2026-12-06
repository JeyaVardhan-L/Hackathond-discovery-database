import { differenceInCalendarDays, parseISO } from "date-fns";
import type { Hackathon, HackathonEvent, HackathonStatus, Mode } from "./types";

export type Bucket = "overdue" | "today" | "week" | "later";

export interface AgendaItem {
  hackathon: Hackathon;
  event: HackathonEvent;
  /** The day that matters: the start, or the end for something already running. */
  date: string;
  daysUntil: number;
  /** True while a multi-day event is under way. */
  ongoing: boolean;
  bucket: Bucket;
}

const STATUS_ORDER: HackathonStatus[] = [
  "interested",
  "registered",
  "team_formed",
  "building",
  "submitted",
  "result",
  "archived",
];
const stage = (h: Hackathon) => STATUS_ORDER.indexOf(h.status ?? "interested");

/**
 * A deadline you probably missed: it passed in the last 7 days and your status
 * says you had not done the thing yet.
 */
function isOverdue(h: Hackathon, ev: HackathonEvent, daysAgo: number): boolean {
  if (daysAgo < 1 || daysAgo > 7) return false;
  if (ev.type === "registration_deadline") return stage(h) < STATUS_ORDER.indexOf("registered");
  if (ev.type === "submission") return stage(h) < STATUS_ORDER.indexOf("submitted");
  return false;
}

/** Everything coming up (plus recent misses), soonest first. */
export function agendaItems(hackathons: Hackathon[], todayStr: string): AgendaItem[] {
  const today = parseISO(todayStr);
  const items: AgendaItem[] = [];
  for (const h of hackathons) {
    if (h.status === "archived") continue;
    for (const ev of h.events) {
      const start = parseISO(ev.startDate);
      const end = ev.endDate ? parseISO(ev.endDate) : start;
      const toStart = differenceInCalendarDays(start, today);
      const toEnd = differenceInCalendarDays(end, today);
      if (toEnd < 0) {
        if (isOverdue(h, ev, -toEnd)) {
          items.push({ hackathon: h, event: ev, date: ev.endDate ?? ev.startDate, daysUntil: toEnd, ongoing: false, bucket: "overdue" });
        }
        continue;
      }
      const ongoing = toStart < 0;
      const daysUntil = ongoing ? 0 : toStart;
      items.push({
        hackathon: h,
        event: ev,
        date: ongoing ? ev.endDate! : ev.startDate,
        daysUntil,
        ongoing,
        bucket: daysUntil === 0 ? "today" : daysUntil <= 7 ? "week" : "later",
      });
    }
  }
  const order: Record<Bucket, number> = { overdue: 0, today: 1, week: 2, later: 3 };
  return items.sort(
    (a, b) =>
      order[a.bucket] - order[b.bucket] ||
      a.daysUntil - b.daysUntil ||
      (a.event.time ?? "99").localeCompare(b.event.time ?? "99") ||
      a.hackathon.title.localeCompare(b.hackathon.title)
  );
}

export interface Conflict {
  a: Hackathon;
  b: Hackathon;
  from: string;
  to: string;
}

const COMMITTED: HackathonStatus[] = ["registered", "team_formed", "building"];

/** Hackathons you are committed to whose hacking days overlap. */
export function findConflicts(hackathons: Hackathon[]): Conflict[] {
  const ranges = hackathons
    .filter((h) => COMMITTED.includes(h.status ?? "interested"))
    .flatMap((h) =>
      h.events
        .filter((e) => e.type === "hackathon_date")
        .map((e) => ({ h, from: e.startDate, to: e.endDate || e.startDate }))
    );
  const out: Conflict[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < ranges.length; i++) {
    for (let j = i + 1; j < ranges.length; j++) {
      const x = ranges[i];
      const y = ranges[j];
      if (x.h.id === y.h.id) continue;
      const from = x.from > y.from ? x.from : y.from;
      const to = x.to < y.to ? x.to : y.to;
      if (from > to) continue;
      const key = [x.h.id, y.h.id].sort().join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ a: x.h, b: y.h, from, to });
    }
  }
  return out;
}

export interface Filters {
  query: string;
  statuses: HackathonStatus[]; // empty = all except archived
  modes: Mode[]; // empty = all
  hideEnded: boolean;
}

export const DEFAULT_FILTERS: Filters = { query: "", statuses: [], modes: [], hideEnded: false };

/** The last day anything happens for this hackathon. */
export function lastDay(h: Hackathon): string | null {
  let max: string | null = null;
  for (const e of h.events) {
    const d = e.endDate || e.startDate;
    if (!max || d > max) max = d;
  }
  return max;
}

export function applyFilters(hackathons: Hackathon[], f: Filters, todayStr: string | null): Hackathon[] {
  const q = f.query.trim().toLowerCase();
  return hackathons.filter((h) => {
    const status = h.status ?? "interested";
    if (f.statuses.length ? !f.statuses.includes(status) : status === "archived") return false;
    if (f.modes.length && !f.modes.includes(h.mode)) return false;
    if (f.hideEnded && todayStr) {
      const last = lastDay(h);
      if (last && last < todayStr) return false;
    }
    if (q) {
      const hay = [h.title, h.organizer, h.location, h.eligibility, ...(h.themes ?? []), h.notes]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filtersActive(f: Filters): boolean {
  return Boolean(f.query.trim() || f.statuses.length || f.modes.length || f.hideEnded);
}
