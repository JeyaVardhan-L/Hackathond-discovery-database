import { createHash } from "crypto";
import { devpostLookup, devpostStructured, devpostSummary } from "./devpost";
import { SiteRefusedError } from "./fetch";
import { readPage, type PageData, type StructuredEvent } from "./page";
import { canonicalizeUrl, hostOf } from "./urls";

/** Everything we learned from a hackathon's official page(s). */
export interface SourceBundle {
  canonicalUrl: string;
  pages: PageData[];
  structured: StructuredEvent[];
  links: { label: string; url: string }[];
  /** Combined text for the LLM and for verifying evidence quotes. */
  text: string;
  /** Short combined hash, for refresh change detection. */
  contentHash: string;
  /** Problems reading pages (shown to the user, not fatal). */
  notes: string[];
}

/** Extra pages worth reading for a given platform (e.g. Devpost's dates table). */
function companionUrls(canonical: string): string[] {
  const host = hostOf(canonical);
  if (host.endsWith(".devpost.com")) return [`https://${host}/details/dates`];
  return [];
}

function describeStructured(events: StructuredEvent[]): string {
  if (events.length === 0) return "";
  const lines = events.slice(0, 12).map((e) =>
    [
      `- ${e.name ?? "Event"}`,
      e.startDate && `starts ${e.startDate}`,
      e.endDate && `ends ${e.endDate}`,
      e.location && `at ${e.location}`,
      e.mode && `(${e.mode})`,
      e.url && `url ${e.url}`,
    ]
      .filter(Boolean)
      .join(", ")
  );
  return `STRUCTURED DATA (machine-readable, most reliable):\n${lines.join("\n")}`;
}

/**
 * Read the official page plus platform companion pages and APIs, and combine
 * the date-relevant parts. If a site refuses automated access we respect
 * that and work with whatever else is available.
 */
export async function gatherSource(url: string): Promise<SourceBundle> {
  const canonicalUrl = canonicalizeUrl(url) ?? url;
  const notes: string[] = [];
  const structured: StructuredEvent[] = [];
  const textParts: string[] = [];

  if (hostOf(canonicalUrl).endsWith(".devpost.com")) {
    const listing = await devpostLookup(canonicalUrl);
    if (listing) {
      structured.push(devpostStructured(listing));
      textParts.push(devpostSummary(listing));
    }
  }

  const results = await Promise.allSettled([url, ...companionUrls(canonicalUrl)].map((u) => readPage(u)));
  const pages: PageData[] = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") pages.push(r.value);
    else if (i === 0 || !(r.reason instanceof SiteRefusedError)) {
      notes.push((r.reason as Error).message);
    }
  });
  if (pages.length === 0 && textParts.length === 0) {
    throw new Error(notes[0] ?? `Could not read ${hostOf(url)}`);
  }

  structured.push(...pages.flatMap((p) => p.structured));
  for (const p of pages) {
    textParts.push(
      `=== PAGE ${p.finalUrl} ===\nTITLE: ${p.title}\n${p.description ? `DESCRIPTION: ${p.description}\n` : ""}${p.relevant}`
    );
  }
  const text = [describeStructured(structured), ...textParts].filter(Boolean).join("\n\n").slice(0, 14_000);

  const seen = new Set<string>();
  const links = pages
    .flatMap((p) => p.links)
    .filter((l) => (seen.has(l.url) ? false : (seen.add(l.url), true)))
    .slice(0, 12);

  return {
    canonicalUrl,
    pages,
    structured,
    links,
    text,
    contentHash: createHash("sha256")
      .update(JSON.stringify([pages.map((p) => p.contentHash), structured.map((e) => [e.name, e.startDate, e.endDate])]))
      .digest("hex")
      .slice(0, 16),
    notes,
  };
}
