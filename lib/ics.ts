import { addDays, format, parseISO } from "date-fns";
import { STATUS_LABELS, toSafeHttpUrl, type Hackathon, type HackathonEvent } from "./types";
import { EVENT_TYPE_META } from "./utils";

/** RFC 5545 text escaping. */
export function escapeText(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Fold lines at 75 octets (UTF-8 safe). */
export function foldLine(line: string): string {
  const bytes = Buffer.from(line, "utf-8");
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let cur = "";
  let curLen = 0;
  for (const ch of line) {
    const len = Buffer.byteLength(ch, "utf-8");
    const limit = parts.length === 0 ? 75 : 74; // continuation lines start with a space
    if (curLen + len > limit) {
      parts.push(cur);
      cur = "";
      curLen = 0;
    }
    cur += ch;
    curLen += len;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

const day = (iso: string) => iso.replace(/-/g, "");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

const isDeadline = (e: HackathonEvent) => e.type === "registration_deadline" || e.type === "submission";

function vevent(h: Hackathon, e: HackathonEvent, now: Date, baseUrl?: string): string[] {
  const end = e.endDate && e.endDate > e.startDate ? e.endDate : e.startDate;
  const meta = EVENT_TYPE_META[e.type];
  const time = e.time ? ` ${e.time}${e.timezone ? ` ${e.timezone}` : ""}` : "";
  const url = toSafeHttpUrl(h.canonicalUrl ?? h.links[0]?.url ?? "");
  const desc = [
    `${e.label}${time}`,
    `Status: ${STATUS_LABELS[h.status ?? "interested"]}`,
    e.confidence === "low" ? "Date not verified on the official page." : "",
    e.evidence ? `Source: "${e.evidence}"` : "",
    url ?? "",
    baseUrl ? `HackVault: ${baseUrl}` : "",
  ].filter(Boolean);
  const lines = [
    "BEGIN:VEVENT",
    `UID:${h.id}-${e.id}@hackvault`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART;VALUE=DATE:${day(e.startDate)}`,
    `DTEND;VALUE=DATE:${format(addDays(parseISO(end), 1), "yyyyMMdd")}`,
    `SUMMARY:${escapeText(`${meta.shortLabel}: ${h.title}${isDeadline(e) ? ` – ${e.label}${time}` : ""}`)}`,
    `DESCRIPTION:${escapeText(desc.join("\n"))}`,
    "TRANSP:TRANSPARENT",
    `CATEGORIES:${escapeText(meta.label)}`,
  ];
  if (url) lines.push(`URL:${url}`);
  if (h.location) lines.push(`LOCATION:${escapeText(h.location)}`);
  if (isDeadline(e)) {
    // 9:00 three days before and the day before (all-day events start at 00:00).
    for (const trigger of ["-P2DT15H", "-PT15H"]) {
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeText(`${h.title}: ${e.label}`)}`,
        `TRIGGER:${trigger}`,
        "END:VALARM"
      );
    }
  }
  lines.push("END:VEVENT");
  return lines;
}

export function buildCalendar(hackathons: Hackathon[], opts: { now?: Date; baseUrl?: string } = {}): string {
  const now = opts.now ?? new Date();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//HackVault//Hackathon tracker//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:HackVault",
    "X-PUBLISHED-TTL:PT6H",
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
  ];
  for (const h of hackathons) {
    if (h.status === "archived") continue;
    for (const e of h.events) lines.push(...vevent(h, e, now, opts.baseUrl));
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
