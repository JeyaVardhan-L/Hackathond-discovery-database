const PRIORITY_HOSTS = [
  "devpost.com",
  "unstop.com",
  "devfolio.co",
  "mlh.io",
  "dorahacks.io",
  "hackerearth.com",
  "lu.ma",
  "eventbrite.com",
];

function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function scoreUrlPriority(url: string): number {
  const lower = url.toLowerCase();
  for (let i = 0; i < PRIORITY_HOSTS.length; i++) {
    if (lower.includes(PRIORITY_HOSTS[i])) {
      return PRIORITY_HOSTS.length - i + 10;
    }
  }
  if (lower.includes("hackathon")) return 5;
  return 1;
}

async function searchWithTavily(query: string, apiKey: string): Promise<string[]> {
  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        max_results: 5,
        search_depth: "basic",
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const results = Array.isArray(data?.results) ? data.results : [];
    return results
      .map((r: { url?: string }) => (typeof r.url === "string" ? r.url : null))
      .filter((u: string | null): u is string => Boolean(u));
  } catch {
    return [];
  }
}

async function searchWithDuckDuckGo(query: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "text/html",
        },
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!res.ok) return [];
    const html = await res.text();

    const urls: string[] = [];
    const linkRegex = /href="([^"]+)"/g;
    let match: RegExpExecArray | null;
    while ((match = linkRegex.exec(html)) !== null) {
      const href = match[1];
      if (href.includes("uddg=")) {
        try {
          const full = href.startsWith("//") ? `https:${href}` : href;
          const u = new URL(full, "https://html.duckduckgo.com");
          const target = u.searchParams.get("uddg");
          if (target) {
            const norm = normalizeUrl(target);
            if (norm && !norm.includes("duckduckgo.com")) {
              urls.push(norm);
            }
          }
        } catch {
          // ignore malformed href
        }
      } else if (
        href.startsWith("http") &&
        !href.includes("duckduckgo.com")
      ) {
        const norm = normalizeUrl(href);
        if (norm) urls.push(norm);
      }
    }
    return urls;
  } catch {
    return [];
  }
}

export async function fetchMarkdownViaJina(url: string): Promise<string | null> {
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, {
      headers: {
        Accept: "text/plain",
        "X-No-Cache": "true",
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const text = await res.text();
    const cleaned = text.trim();
    if (cleaned.length < 100) return null;
    return cleaned.slice(0, 4500);
  } catch {
    return null;
  }
}

export async function researchHackathon(
  title: string,
  organizer: string,
  visibleUrls: string[] = []
): Promise<{ researchText: string; sources: string[] }> {
  const normalizedVisible = visibleUrls
    .map(normalizeUrl)
    .filter((u): u is string => Boolean(u));

  const queryParts = [title, organizer !== "Unknown" ? organizer : "", "hackathon dates registration prizes"]
    .filter(Boolean)
    .join(" ");

  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  const discovered =
    queryParts.trim().length > 0
      ? tavilyKey
        ? await searchWithTavily(queryParts, tavilyKey)
        : await searchWithDuckDuckGo(queryParts)
      : [];

  const dedupedDiscovered = Array.from(new Set(discovered)).sort(
    (a, b) => scoreUrlPriority(b) - scoreUrlPriority(a)
  );

  // Combine visible URLs first, then top discovered search URLs (max 3 fetches)
  const targetUrls = Array.from(
    new Set([...normalizedVisible, ...dedupedDiscovered])
  ).slice(0, 3);

  if (targetUrls.length === 0) {
    return { researchText: "", sources: [] };
  }

  const fetched = await Promise.allSettled(
    targetUrls.map(async (url) => {
      const md = await fetchMarkdownViaJina(url);
      return md ? { url, md } : null;
    })
  );

  const sections: string[] = [];
  const usedSources: string[] = [];

  for (const item of fetched) {
    if (item.status === "fulfilled" && item.value) {
      usedSources.push(item.value.url);
      sections.push(
        `--- SOURCE: ${item.value.url} ---\n${item.value.md}`
      );
    }
  }

  return {
    researchText: sections.join("\n\n"),
    sources: usedSources,
  };
}
