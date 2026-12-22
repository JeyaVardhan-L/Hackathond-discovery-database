// Kaggle: its public API, which needs a free account token.
// Set KAGGLE_API_TOKEN (the KGAT_ token from Settings, API Tokens) as a repo secret.
// The older KAGGLE_USERNAME and KAGGLE_KEY pair from kaggle.json also works. With neither, this source is skipped.

const LIST = "https://www.kaggle.com/api/v1/competitions/list";
const KEEP = new Set(["featured", "research", "analytics"]);
const day = (s) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);

// Rewards arrive as "50,000 Usd" or "$50,000"; "Knowledge", "Swag" and "Kudos" are not cash.
export function prize(reward) {
  const text = String(reward || "").trim();
  const m = /^([$€£])\s?([\d,]+)$/.exec(text) || /^([\d,]+)\s?(usd|eur|gbp)$/i.exec(text);
  if (!m) return null;
  const symbol = /^[$€£]$/.test(m[1]);
  const amount = Number((symbol ? m[2] : m[1]).replace(/,/g, ""));
  if (!amount) return null;
  const currency = symbol ? { $: "USD", "€": "EUR", "£": "GBP" }[m[1]] : m[2].toUpperCase();
  return { amount, currency, text: `${currency} ${amount.toLocaleString("en-US")} in prizes` };
}

export async function fetchKaggle({ fetchJson, env = process.env, maxPages = 3 }) {
  let auth;
  if (env.KAGGLE_API_TOKEN) auth = `Bearer ${env.KAGGLE_API_TOKEN.trim()}`;
  else if (env.KAGGLE_USERNAME && env.KAGGLE_KEY) auth = `Basic ${Buffer.from(`${env.KAGGLE_USERNAME}:${env.KAGGLE_KEY}`).toString("base64")}`;
  else return null; // not set up: skip quietly
  const out = [];
  for (let page = 1; page <= maxPages; page++) {
    const list = await fetchJson(`${LIST}?sortBy=latestDeadline&page=${page}`, { authorization: auth });
    if (!Array.isArray(list) || !list.length) break;
    for (const c of list) {
      if (!KEEP.has(String(c.category || "").toLowerCase())) continue;
      if (/\bcourse\b/i.test(c.title)) continue; // Kaggle also lists its courses here.
      const url = c.url?.startsWith("http") ? c.url : `https://www.kaggle.com/competitions/${c.ref}`;
      out.push({
        title: c.title,
        url,
        organizer: c.organizationName || "Kaggle",
        platform: "Kaggle",
        mode: "online",
        location: "Online",
        registration_deadline: day(c.newEntrantDeadline) || day(c.deadline),
        start_date: day(c.enabledDate),
        end_date: day(c.deadline),
        prize: prize(c.reward),
        themes: (c.tags || []).map((t) => t.name || t).filter((t) => typeof t === "string"),
        eligibility: null,
        team_size: null,
        summary: c.description || null,
        sources: [url],
      });
    }
  }
  return out;
}
