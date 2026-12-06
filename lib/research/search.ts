import { canUse, classifyHttpFailure, recordFailure, recordUse } from "../quota";
import { canonicalizeUrl } from "./urls";

export interface SearchResult {
  url: string;
  title: string;
  snippet: string;
}

interface SearchProvider {
  id: string;
  keys: string[];
  dailyLimit: number;
  run: (query: string, key: string) => Promise<SearchResult[]>;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: string
  ) {
    super(`HTTP ${status}`);
  }
}

const env = (n: string) => process.env[n]?.trim() || undefined;
const keys = (...names: string[]) => {
  for (const n of names) {
    const v = env(n);
    if (v) return v.split(",").map((s) => s.trim()).filter(Boolean);
  }
  return [];
};
const base = (id: string, fallback: string) => env(`${id.toUpperCase()}_BASE_URL`) ?? fallback;
const limit = (id: string, fallback: number) => Number(env(`${id.toUpperCase()}_SEARCH_DAILY_LIMIT`)) || fallback;

async function getJson(url: string, init: RequestInit): Promise<unknown> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  const body = await res.text();
  if (!res.ok) throw new HttpError(res.status, body.slice(0, 300));
  return JSON.parse(body);
}

type Rec = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Free search APIs in waterfall order. Each is enabled by its key. */
export function searchProviders(): SearchProvider[] {
  const list: SearchProvider[] = [
    {
      id: "tavily",
      keys: keys("TAVILY_API_KEYS", "TAVILY_API_KEY"),
      dailyLimit: limit("tavily", 30), // ~1,000 free credits / month
      run: async (q, key) => {
        const d = (await getJson(`${base("tavily", "https://api.tavily.com")}/search`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
          body: JSON.stringify({ api_key: key, query: q, max_results: 8, search_depth: "basic" }),
        })) as Rec;
        return ((d.results as Rec[]) ?? []).map((r) => ({ url: str(r.url), title: str(r.title), snippet: str(r.content) }));
      },
    },
    {
      id: "exa",
      keys: keys("EXA_API_KEYS", "EXA_API_KEY"),
      dailyLimit: limit("exa", 30),
      run: async (q, key) => {
        const d = (await getJson(`${base("exa", "https://api.exa.ai")}/search`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": key },
          body: JSON.stringify({ query: q, numResults: 8, contents: { text: { maxCharacters: 300 } } }),
        })) as Rec;
        return ((d.results as Rec[]) ?? []).map((r) => ({ url: str(r.url), title: str(r.title), snippet: str(r.text) }));
      },
    },
    {
      id: "jina",
      keys: keys("JINA_API_KEYS", "JINA_API_KEY"),
      dailyLimit: limit("jina", 30),
      run: async (q, key) => {
        const d = (await getJson(`${base("jina_search", "https://s.jina.ai")}/?q=${encodeURIComponent(q)}`, {
          headers: { Authorization: `Bearer ${key}`, Accept: "application/json", "X-Respond-With": "no-content" },
        })) as Rec;
        return ((d.data as Rec[]) ?? []).map((r) => ({ url: str(r.url), title: str(r.title), snippet: str(r.description) }));
      },
    },
    {
      id: "serper",
      keys: keys("SERPER_API_KEYS", "SERPER_API_KEY"),
      dailyLimit: limit("serper", 80),
      run: async (q, key) => {
        const d = (await getJson(`${base("serper", "https://google.serper.dev")}/search`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-API-KEY": key },
          body: JSON.stringify({ q, num: 8 }),
        })) as Rec;
        return ((d.organic as Rec[]) ?? []).map((r) => ({ url: str(r.link), title: str(r.title), snippet: str(r.snippet) }));
      },
    },
    {
      id: "brave",
      keys: keys("BRAVE_API_KEYS", "BRAVE_API_KEY"),
      dailyLimit: limit("brave", 60),
      run: async (q, key) => {
        const d = (await getJson(
          `${base("brave", "https://api.search.brave.com")}/res/v1/web/search?count=8&q=${encodeURIComponent(q)}`,
          { headers: { Accept: "application/json", "X-Subscription-Token": key } }
        )) as Rec;
        return (((d.web as Rec)?.results as Rec[]) ?? []).map((r) => ({
          url: str(r.url),
          title: str(r.title),
          snippet: str(r.description),
        }));
      },
    },
    {
      // Self-hosted SearXNG (free, unlimited): set SEARXNG_URL.
      id: "searxng",
      keys: env("SEARXNG_URL") ? ["self"] : [],
      dailyLimit: limit("searxng", 2000),
      run: async (q) => {
        const d = (await getJson(`${env("SEARXNG_URL")!.replace(/\/$/, "")}/search?format=json&q=${encodeURIComponent(q)}`, {
          headers: { Accept: "application/json" },
        })) as Rec;
        return ((d.results as Rec[]) ?? []).map((r) => ({ url: str(r.url), title: str(r.title), snippet: str(r.content) }));
      },
    },
  ];
  const order = env("SEARCH_ORDER")?.split(",").map((s) => s.trim()) ?? [];
  return [...order.map((id) => list.find((p) => p.id === id)).filter((p): p is SearchProvider => !!p), ...list.filter((p) => !order.includes(p.id))];
}

export interface SearchOutcome {
  results: SearchResult[];
  provider: string | null;
  attempts: string[];
}

/** Run `query` on the first search provider that still has free quota. */
export async function webSearch(query: string): Promise<SearchOutcome> {
  const attempts: string[] = [];
  for (const p of searchProviders()) {
    for (let k = 0; k < p.keys.length; k++) {
      const slot = `search:${p.id}#${k}`;
      const gate = await canUse(slot, p.dailyLimit);
      if (!gate.ok) {
        attempts.push(`${slot}: skipped (${gate.reason})`);
        continue;
      }
      try {
        await recordUse(slot);
        const raw = await p.run(query, p.keys[k]);
        const seen = new Set<string>();
        const results = raw.filter((r) => {
          const c = canonicalizeUrl(r.url);
          if (!c || seen.has(c)) return false;
          seen.add(c);
          return true;
        });
        if (results.length === 0) {
          attempts.push(`${slot}: no results`);
          continue; // try another engine
        }
        attempts.push(`${slot}: ${results.length} results`);
        return { results, provider: p.id, attempts };
      } catch (err) {
        const kind = err instanceof HttpError ? classifyHttpFailure(err.status, err.body) : "server";
        attempts.push(`${slot}: ${kind} - ${(err as Error).message.slice(0, 100)}`);
        await recordFailure(slot, kind, (err as Error).message);
      }
    }
  }
  return { results: [], provider: null, attempts };
}
