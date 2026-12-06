import { isRealDate, toSafeHttpUrl, type Confidence, type ExtractedEvent, type Hackathon } from "../types";
import { canonicalizeUrl } from "../research/urls";
import { titleSimilarity } from "../research/resolve";
import type { Synthesis } from "./synthesize";

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Is `quote` (roughly) present in `haystack`? Tolerates punctuation/spacing and minor OCR noise. */
export function quoteFound(quote: string, haystack: string): boolean {
  const q = norm(quote);
  if (q.length < 4) return false;
  const h = norm(haystack);
  if (h.includes(q)) return true;
  // Fallback: most of the quote's words (incl. all numbers) appear in one window.
  const words = q.split(" ");
  const numbers = words.filter((w) => /\d/.test(w));
  if (!numbers.every((n) => h.includes(n))) return false;
  const hw = h.split(" ");
  const win = Math.max(words.length + 6, 12);
  const want = new Set(words);
  for (let i = 0; i < hw.length; i += 3) {
    const slice = new Set(hw.slice(i, i + win));
    const hits = [...want].filter((w) => slice.has(w)).length;
    if (hits / want.size >= 0.8) return true;
  }
  return false;
}

/** Parse "$120,000", "₹1,00,000", "USD 5k", "10 lakh" into a number. */
export function parsePrizeValue(s?: string | null): number | undefined {
  if (!s) return undefined;
  const m = s.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(k|m|lakh|lac|lakhs|crore|cr)?\b/i);
  if (!m) return undefined;
  const mult: Record<string, number> = { k: 1e3, m: 1e6, lakh: 1e5, lac: 1e5, lakhs: 1e5, crore: 1e7, cr: 1e7 };
  return Math.round(Number(m[1]) * (m[2] ? mult[m[2].toLowerCase()] : 1));
}

export interface VerifyContext {
  pageText: string;
  posterText: string;
  /** URLs we actually saw (search results, page links, input). */
  knownUrls: string[];
  canonicalUrl?: string;
  today?: string;
}

export interface Verified {
  events: ExtractedEvent[];
  links: { label: string; url: string }[];
  warnings: string[];
}

/**
 * Code-side checks the model cannot be trusted with: every date must be quoted
 * from a source we actually read, be a real date and be in a sensible order;
 * links must be ones we saw.
 */
export function verify(s: Synthesis, ctx: VerifyContext): Verified {
  const warnings: string[] = [];
  const today = ctx.today ?? new Date().toISOString().slice(0, 10);
  const events: ExtractedEvent[] = [];

  for (const ev of s.events) {
    if (!isRealDate(ev.startDate)) {
      warnings.push(`Dropped "${ev.label}": "${ev.startDate}" is not a real date.`);
      continue;
    }
    let end = ev.endDate && isRealDate(ev.endDate) ? ev.endDate : null;
    if (end && end < ev.startDate) {
      warnings.push(`"${ev.label}": end date was before start date, so it was removed.`);
      end = null;
    }
    let confidence: Confidence = "low";
    let sourceUrl: string | undefined;
    if (ev.evidence && quoteFound(ev.evidence, ctx.pageText)) {
      confidence = "high";
      sourceUrl = ctx.canonicalUrl;
    } else if (ev.evidence && quoteFound(ev.evidence, ctx.posterText)) {
      confidence = "medium";
    }
    if (confidence === "low") warnings.push(`Could not verify "${ev.label}" (${ev.startDate}) in any source — please check it.`);
    if (ev.source === "inferred" && confidence !== "high") warnings.push(`The year for "${ev.label}" was inferred.`);
    events.push({
      label: ev.label,
      type: ev.type,
      startDate: ev.startDate,
      endDate: end,
      time: ev.time && /^\d{1,2}:\d{2}$/.test(ev.time) ? ev.time.padStart(5, "0") : null,
      timezone: ev.timezone ?? null,
      evidence: ev.evidence ?? null,
      confidence,
      sourceUrl: sourceUrl ?? null,
    });
  }

  events.sort((a, b) => a.startDate.localeCompare(b.startDate));
  const reg = events.filter((e) => e.type === "registration_deadline").map((e) => e.startDate);
  const sub = events.filter((e) => e.type === "submission").map((e) => e.endDate ?? e.startDate);
  if (reg.length && sub.length && Math.max(...reg.map(Date.parse)) > Math.max(...sub.map(Date.parse))) {
    warnings.push("Registration closes after the submission deadline — double-check the dates.");
  }
  if (events.length === 0) warnings.push("No dates found yet — add them manually or retry later.");
  else if (events.every((e) => (e.endDate ?? e.startDate) < today)) {
    warnings.push("All dates are in the past — this may be an older edition.");
  }

  const known = new Set(ctx.knownUrls.map((u) => canonicalizeUrl(u)).filter(Boolean));
  const haystack = `${ctx.pageText}\n${ctx.posterText}`.toLowerCase();
  const links: { label: string; url: string }[] = [];
  const seen = new Set<string>();
  const addLink = (label: string, raw: string) => {
    const url = toSafeHttpUrl(raw);
    const canon = url && canonicalizeUrl(url);
    if (!url || !canon || seen.has(canon)) return;
    const host = new URL(url).hostname.replace(/^www\./, "");
    if (!known.has(canon) && !haystack.includes(host.toLowerCase())) return; // never seen: likely made up
    seen.add(canon);
    links.push({ label: label.trim() || "Link", url });
  };
  if (ctx.canonicalUrl) addLink("Official page", ctx.canonicalUrl);
  for (const l of s.links) addLink(l.label, l.url);

  return { events, links, warnings };
}

/** Find an already-saved hackathon that is the same event. */
export function findDuplicate(
  draft: { title: string; canonicalUrl?: string | null; events: { startDate: string }[] },
  existing: Hackathon[]
): Hackathon | null {
  const canon = draft.canonicalUrl ? canonicalizeUrl(draft.canonicalUrl) : null;
  if (canon) {
    const byUrl = existing.find(
      (h) =>
        (h.canonicalUrl && canonicalizeUrl(h.canonicalUrl) === canon) ||
        h.links.some((l) => canonicalizeUrl(l.url) === canon && !/discord|whatsapp|telegram/i.test(l.url))
    );
    if (byUrl) return byUrl;
  }
  const firstDate = draft.events[0]?.startDate;
  return (
    existing.find((h) => {
      const sim = Math.min(titleSimilarity(draft.title, h.title), titleSimilarity(h.title, draft.title));
      if (sim < 0.85) return false;
      if (!firstDate || h.events.length === 0) return true;
      // same edition if dates are within ~4 months
      return h.events.some((e) => Math.abs(Date.parse(e.startDate) - Date.parse(firstDate)) < 120 * 86_400_000);
    }) ?? null
  );
}
