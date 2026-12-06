/** URL helpers: canonical form for dedup, platform detection, trust tiers. */

const TRACKING_PARAMS = /^(utm_|fbclid$|gclid$|igshid$|si$|ref$|ref_src$|mc_[a-z]+$|_hs|trk$|li_fat_id$)/i;

/** Hackathon platforms whose pages are the official source of truth. */
export const PLATFORM_HOSTS = [
  "devpost.com",
  "devfolio.co",
  "unstop.com",
  "mlh.io",
  "mlh.com",
  "dorahacks.io",
  "lu.ma",
  "luma.com",
  "hackerearth.com",
  "hack2skill.com",
  "eventbrite.com",
  "taikai.network",
  "hackclub.com",
];

/** Social sites: posts *about* a hackathon, never the official page. */
export const SOCIAL_HOSTS = [
  "instagram.com",
  "linkedin.com",
  "x.com",
  "twitter.com",
  "facebook.com",
  "threads.net",
  "reddit.com",
  "youtube.com",
  "youtu.be",
  "t.me",
  "whatsapp.com",
  "pinterest.com",
  "medium.com",
];

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

const matchesHost = (host: string, list: string[]) => list.some((h) => host === h || host.endsWith(`.${h}`));

export const isPlatformUrl = (url: string) => matchesHost(hostOf(url), PLATFORM_HOSTS);
export const isSocialUrl = (url: string) => matchesHost(hostOf(url), SOCIAL_HOSTS);

/**
 * Canonical form used to recognise the same hackathon page:
 * lowercase host without www, no tracking params/fragment/trailing slash.
 * Devpost hackathons live at <slug>.devpost.com, so any subpage maps to the root.
 */
export function canonicalizeUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (!host.includes(".")) return null;

  if (host.endsWith(".devpost.com") && host !== "secure.devpost.com") {
    return `https://${host}/`;
  }
  const params = [...u.searchParams.entries()].filter(([k]) => !TRACKING_PARAMS.test(k));
  params.sort(([a], [b]) => a.localeCompare(b));
  const qs = params.length ? `?${new URLSearchParams(params).toString()}` : "";
  const path = u.pathname.replace(/\/+$/, "") || "";
  return `https://${host === "lu.ma" ? "luma.com" : host}${path}${qs}`;
}

/** Pull http(s) URLs (and bare devpost/devfolio/unstop style links) out of free text. */
export function findUrls(text: string): string[] {
  const out = new Set<string>();
  const re = /\bhttps?:\/\/[^\s<>"'()]+|\b(?:[a-z0-9-]+\.)+(?:com|co|io|ai|dev|org|net|in|me|app|tech|xyz|network)\/[^\s<>"'()]*/gi;
  for (const m of text.matchAll(re)) {
    const cleaned = m[0].replace(/[.,;:!?)\]]+$/, "");
    const canon = canonicalizeUrl(cleaned);
    if (canon) out.add(cleaned.startsWith("http") ? cleaned : `https://${cleaned}`);
  }
  return [...out];
}

/** Trust tier: 3 = hackathon platform, 2 = likely official site, 1 = blog/aggregator, 0 = social. */
export function hostTier(url: string): number {
  if (isPlatformUrl(url)) return 3;
  if (isSocialUrl(url)) return 0;
  const host = hostOf(url);
  if (/hackathon|hack[a-z]*\.|\.hack|devfest|buildathon|ideathon/.test(host)) return 2;
  if (/(blog|news|medium|substack|wordpress|blogspot|list|aggregat|calendar|allevents|eventshigh|knowafest)/.test(host)) return 1;
  return 2;
}
