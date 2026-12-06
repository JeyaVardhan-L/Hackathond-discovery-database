import { createHash } from "crypto";
import { fetchPublic, fetchViaJinaReader, SiteRefusedError } from "./fetch";
import { hostOf } from "./urls";

/** An event-like record found in structured page data (JSON-LD, app JSON). */
export interface StructuredEvent {
  name?: string;
  startDate?: string;
  endDate?: string;
  location?: string;
  mode?: string;
  url?: string;
  organizer?: string;
  from: "json-ld" | "app-json";
}

export interface PageData {
  url: string;
  finalUrl: string;
  title: string;
  description: string;
  /** Visible text of the page (whitespace collapsed). */
  text: string;
  /** Date/deadline-heavy parts of `text`, for the LLM. */
  relevant: string;
  structured: StructuredEvent[];
  /** Outgoing links that look useful (register, discord, rules...). */
  links: { label: string; url: string }[];
  contentHash: string;
  via: "fetch" | "jina";
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

const meta = (html: string, name: string) => {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`,
    "i"
  );
  const m = html.match(re);
  return m ? decodeEntities(m[1] ?? m[2] ?? "").trim() : "";
};

const asString = (v: unknown): string | undefined => {
  if (typeof v === "string") return v;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.name === "string") return o.name;
    if (o.address) return asString(o.address);
    const parts = [o.streetAddress, o.addressLocality, o.addressRegion, o.addressCountry].filter(
      (x) => typeof x === "string"
    );
    if (parts.length) return parts.join(", ");
  }
  return undefined;
};

/** Schema.org Event objects from <script type="application/ld+json">. */
export function parseJsonLd(html: string): StructuredEvent[] {
  const out: StructuredEvent[] = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue;
    }
    const stack: unknown[] = [data];
    while (stack.length) {
      const item = stack.pop();
      if (Array.isArray(item)) {
        stack.push(...item);
        continue;
      }
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      if (o["@graph"]) stack.push(o["@graph"]);
      const type = ([] as unknown[]).concat(o["@type"] ?? []).map(String);
      if (type.some((t) => /Event$/i.test(t)) && (o.startDate || o.endDate)) {
        out.push({
          from: "json-ld",
          name: asString(o.name),
          startDate: asString(o.startDate),
          endDate: asString(o.endDate),
          location: asString(o.location),
          mode: asString(o.eventAttendanceMode)?.replace(/^.*\//, ""),
          url: asString(o.url),
          organizer: asString(o.organizer),
        });
      }
    }
  }
  return out;
}

const START_KEYS = ["startsAt", "startDate", "starts_at", "start_date", "start_at", "startTime", "start_time"];
const END_KEYS = ["endsAt", "endDate", "ends_at", "end_date", "end_at", "endTime", "end_time"];

/**
 * Event-like objects inside embedded app JSON (Next.js __NEXT_DATA__,
 * Inertia data-page, etc.). Many hackathon sites ship their data this way.
 */
export function parseAppJson(html: string, limit = 25): StructuredEvent[] {
  const blobs: string[] = [];
  for (const m of html.matchAll(/<script[^>]+(?:id=["']__NEXT_DATA__["']|type=["']application\/json["'])[^>]*>([\s\S]*?)<\/script>/gi)) {
    blobs.push(m[1]);
  }
  const out: StructuredEvent[] = [];
  for (const blob of blobs) {
    let data: unknown;
    try {
      data = JSON.parse(blob);
    } catch {
      continue;
    }
    const stack: unknown[] = [data];
    let visited = 0;
    while (stack.length && out.length < limit && visited++ < 50_000) {
      const item = stack.pop();
      if (Array.isArray(item)) {
        stack.push(...item);
        continue;
      }
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const start = START_KEYS.map((k) => o[k]).find((v) => typeof v === "string") as string | undefined;
      const name = (o.name ?? o.title) as unknown;
      if (start && typeof name === "string") {
        out.push({
          from: "app-json",
          name,
          startDate: start,
          endDate: END_KEYS.map((k) => o[k]).find((v) => typeof v === "string") as string | undefined,
          location: asString(o.location) ?? asString(o.venueAddress) ?? asString(o.city),
          mode: asString(o.formatLabel) ?? asString(o.mode) ?? asString(o.type),
          url: typeof o.websiteUrl === "string" ? o.websiteUrl : typeof o.url === "string" ? o.url : undefined,
        });
      }
      for (const v of Object.values(o)) if (v && typeof v === "object") stack.push(v);
    }
  }
  return out;
}

const KEYWORDS =
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b|\b\d{1,2}(st|nd|rd|th)\b|\d{4}-\d{2}-\d{2}|\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}|deadline|register|registration|apply|application|submission|submit|timeline|schedule|round|phase|begins|ends|closes|opens|kick.?off|results?|winners?|prize|reward|eligib|students?|team size|members|venue|online|offline|in.person|hybrid|theme|track|IST|PST|PDT|UTC|GMT|EST/i;

/**
 * Keep the beginning of the page plus every line that mentions dates,
 * deadlines, prizes or eligibility (with a little context), so the important
 * parts survive even on very long pages.
 */
export function relevantSections(text: string, maxChars = 9000): string {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const keep = new Set<number>();
  let head = 0;
  for (let i = 0; i < lines.length && head < 1200; i++) {
    keep.add(i);
    head += lines[i].length;
  }
  lines.forEach((l, i) => {
    if (KEYWORDS.test(l)) for (let j = i - 1; j <= i + 2; j++) if (j >= 0 && j < lines.length) keep.add(j);
  });
  let out = "";
  let prev = -2;
  for (const i of [...keep].sort((a, b) => a - b)) {
    const piece = (i === prev + 1 ? "\n" : "\n…\n") + lines[i];
    if (out.length + piece.length > maxChars) break;
    out += piece;
    prev = i;
  }
  return out.trim();
}

const LINK_HINT = /regist|apply|sign.?up|join|discord|slack|telegram|whatsapp|rules|faq|schedule|timeline|devpost|devfolio|unstop|submit|guide/i;

function usefulLinks(html: string, base: string): { label: string; url: string }[] {
  const out: { label: string; url: string }[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = htmlToText(m[2]).replace(/\s+/g, " ").slice(0, 60);
    let url: string;
    try {
      url = new URL(decodeEntities(m[1]), base).toString();
    } catch {
      continue;
    }
    if (!/^https?:/.test(url) || seen.has(url)) continue;
    if (LINK_HINT.test(label) || LINK_HINT.test(url)) {
      seen.add(url);
      out.push({ label: label || hostOf(url), url });
    }
    if (out.length >= 15) break;
  }
  return out;
}

/** Turn fetched HTML into PageData (exported for tests). */
export function parseHtml(html: string, url: string, finalUrl: string, via: PageData["via"] = "fetch"): PageData {
  const text = htmlToText(html);
  const title =
    meta(html, "og:title") || decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim();
  return {
    url,
    finalUrl,
    title,
    description: meta(html, "og:description") || meta(html, "description"),
    text,
    relevant: relevantSections(text),
    structured: [...parseJsonLd(html), ...parseAppJson(html)],
    links: usefulLinks(html, finalUrl),
    contentHash: createHash("sha256").update(text).digest("hex").slice(0, 16),
    via,
  };
}

/**
 * Fetch and parse a page. Falls back to Jina Reader when the HTML is an
 * empty JavaScript shell (common on Devfolio/Unstop-style apps).
 */
export async function readPage(url: string): Promise<PageData> {
  const page = await fetchPublic(url);
  if ([401, 403, 429, 503].includes(page.status)) {
    throw new SiteRefusedError(`${hostOf(url)} refused automated access (HTTP ${page.status})`);
  }
  if (page.status >= 400) throw new Error(`HTTP ${page.status} from ${hostOf(url)}`);
  const parsed = parseHtml(page.body, url, page.finalUrl);
  if (parsed.text.length < 500 && parsed.structured.length === 0) {
    const md = await fetchViaJinaReader(page.finalUrl);
    if (md) {
      return {
        ...parsed,
        text: md,
        relevant: relevantSections(md),
        contentHash: createHash("sha256").update(md).digest("hex").slice(0, 16),
        via: "jina",
      };
    }
  }
  return parsed;
}
