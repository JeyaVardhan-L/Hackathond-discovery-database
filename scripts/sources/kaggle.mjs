// Kaggle: its public API, which needs a free account key.
// Set KAGGLE_USERNAME and KAGGLE_KEY (repo secrets in the Action); without them this source is skipped.

const LIST = "https://www.kaggle.com/api/v1/competitions/list";
const KEEP = new Set(["featured", "research", "analytics"]);
const day = (s) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);

function prize(reward) {
  const text = String(reward || "");
  const amount = Number(text.replace(/[^\d.]/g, ""));
  if (!amount || !/[$€£]/.test(text)) return null;
  const currency = text.includes("€") ? "EUR" : text.includes("£") ? "GBP" : "USD";
  return { amount, currency, text: `${text} in prizes` };
}

export async function fetchKaggle({ fetchJson, env = process.env, maxPages = 3 }) {
  if (!env.KAGGLE_USERNAME || !env.KAGGLE_KEY) return null; // not set up: skip quietly
  const auth = `Basic ${Buffer.from(`${env.KAGGLE_USERNAME}:${env.KAGGLE_KEY}`).toString("base64")}`;
  const out = [];
  for (let page = 1; page <= maxPages; page++) {
    const list = await fetchJson(`${LIST}?sortBy=latestDeadline&page=${page}`, { authorization: auth });
    if (!Array.isArray(list) || !list.length) break;
    for (const c of list) {
      if (!KEEP.has(String(c.category || "").toLowerCase())) continue;
      const url = c.url?.startsWith("http") ? c.url : `https://www.kaggle.com/competitions/${c.ref}`;
      out.push({
        title: c.title,
        url,
        organizer: c.organizationName || "Kaggle",
        platform: "Kaggle",
        mode: "online",
        location: "Online",
        registration_deadline: day(c.deadline),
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
