import type { Candidate } from "../types";
import { devpostPrize, devpostSearch } from "./devpost";
import { webSearch, type SearchResult } from "./search";
import { canonicalizeUrl, hostOf, hostTier } from "./urls";

const STOP = new Set([
  "hackathon", "hack", "the", "a", "an", "of", "and", "for", "by", "in", "on", "at", "to", "with",
  "edition", "season", "presents", "powered", "official", "event", "online", "global",
]);

export function titleTokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t) && !/^(19|20)\d{2}$/.test(t));
}

/** Share of the wanted title's words that appear in `text` (0..1). */
export function titleSimilarity(wanted: string, text: string): number {
  const want = titleTokens(wanted);
  if (want.length === 0) return 0;
  const have = new Set(titleTokens(text));
  // also match words glued together in slugs, e.g. "hackthenorth"
  const glued = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  const hits = want.filter((t) => have.has(t) || (t.length >= 4 && glued.includes(t))).length;
  return hits / want.length;
}

/** Score how likely a search result is the official page for this hackathon. */
export function scoreResult(r: SearchResult, wanted: { title: string; year?: number }): number {
  const sim = titleSimilarity(wanted.title, `${r.title} ${r.url}`);
  const simSnippet = titleSimilarity(wanted.title, r.snippet);
  let score = Math.max(sim, simSnippet * 0.8) * 0.6;
  const tier = hostTier(r.url);
  score += tier === 3 ? 0.35 : tier === 2 ? 0.15 : tier === 1 ? 0 : -0.5;
  const url = r.url.toLowerCase();
  if (/devpost\.com\/software\/|\/project-gallery|\/blog\/|\/news\/|\/tag\/|\/search/.test(url)) score -= 0.5;
  if (wanted.year) {
    const blob = `${r.title} ${r.snippet} ${r.url}`;
    const years = [...blob.matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1]));
    if (years.includes(wanted.year)) score += 0.1;
    else if (years.length && years.every((y) => y < wanted.year!)) score -= 0.3;
  }
  return Math.round(score * 100) / 100;
}

export interface Resolution {
  /** Set when one result is clearly the official page. */
  best?: Candidate;
  /** Set when it is unclear; ask the user to pick. */
  candidates: Candidate[];
  attempts: string[];
  searched: boolean;
}

const ACCEPT = 0.55;
const MARGIN = 0.12;

/** Find the official page for a hackathon by name using the search waterfall. */
export async function resolveOfficialPage(wanted: {
  title: string;
  organizer?: string;
  year?: number;
}): Promise<Resolution> {
  const attempts: string[] = [];
  const year = wanted.year ?? new Date().getFullYear();
  const org = wanted.organizer && !/^unknown/i.test(wanted.organizer) ? ` ${wanted.organizer}` : "";
  const queries = [
    `${wanted.title}${org} hackathon ${year}`,
    `${wanted.title} hackathon site:devpost.com OR site:devfolio.co OR site:unstop.com OR site:lu.ma OR site:mlh.io OR site:dorahacks.io`,
  ];

  const byUrl = new Map<string, Candidate>();
  let searched = false;
  const addResults = (results: SearchResult[]) => {
    for (const r of results) {
      const canon = canonicalizeUrl(r.url);
      if (!canon) continue;
      const score = scoreResult(r, { title: wanted.title, year });
      const prev = byUrl.get(canon);
      if (!prev || prev.score < score) {
        byUrl.set(canon, { url: r.url, title: r.title || hostOf(r.url), snippet: r.snippet.slice(0, 240), host: hostOf(r.url), score });
      }
    }
  };

  // Keyless first: Devpost's public API knows most online hackathons.
  const dp = await devpostSearch(wanted.title, 8);
  attempts.push(`devpost api: ${dp.length} results`);
  if (dp.length) searched = true;
  addResults(
    dp.map((h) => ({
      url: h.url,
      title: h.title,
      snippet: [h.submission_period_dates, h.displayed_location?.location, devpostPrize(h), h.organization_name]
        .filter(Boolean)
        .join(" · "),
    }))
  );

  for (const q of queries) {
    const top0 = [...byUrl.values()].sort((a, b) => b.score - a.score);
    if (top0[0] && top0[0].score >= ACCEPT && (!top0[1] || top0[0].score - top0[1].score >= MARGIN)) break;
    const out = await webSearch(q);
    attempts.push(...out.attempts.map((a) => `search "${q.slice(0, 40)}": ${a}`));
    if (out.provider) searched = true;
    addResults(out.results);
    const top = [...byUrl.values()].sort((a, b) => b.score - a.score);
    if (top[0] && top[0].score >= ACCEPT && (!top[1] || top[0].score - top[1].score >= MARGIN)) break;
  }

  const ranked = [...byUrl.values()].sort((a, b) => b.score - a.score);
  const [first, second] = ranked;
  if (first && first.score >= ACCEPT && (!second || first.score - second.score >= MARGIN)) {
    return { best: first, candidates: ranked.slice(0, 4), attempts, searched };
  }
  return { candidates: ranked.filter((c) => c.score >= 0.2).slice(0, 4), attempts, searched };
}
