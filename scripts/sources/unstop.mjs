// Unstop: the JSON its own listing page reads. Undocumented, so it can change.
// Most of Unstop is college events, so the brand filter drops most of what comes back.

const BASE = "https://unstop.com/api/public/opportunity/search-result";

/** "2027-01-21T12:00:00+05:30" to "2027-01-21", keeping the event's own date. */
const day = (s) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);

function prize(list) {
  const cash = (list || []).filter((p) => Number(p.cash) > 0);
  if (!cash.length) return null;
  const currency = cash[0].currencyCode || (cash[0].currency === "fa-rupee" ? "INR" : "USD");
  const amount = cash.reduce((sum, p) => sum + Number(p.cash), 0);
  return { amount, currency, text: `${currency} ${amount.toLocaleString("en-IN")} in cash prizes` };
}

export async function fetchUnstop({ fetchJson, maxPages = 6 }) {
  const out = [];
  for (let page = 1; page <= maxPages; page++) {
    const url = `${BASE}?opportunity=hackathons&per_page=100&oppstatus=open&page=${page}`;
    const data = await fetchJson(url);
    const list = data?.data?.data || [];
    for (const h of list) {
      const city = h.address_with_country_logo?.city || null;
      const online = h.region === "online";
      const pageUrl = `https://unstop.com/${String(h.public_url || "").replace(/^\/+/, "")}`;
      out.push({
        title: h.title,
        url: pageUrl,
        organizer: h.organisation?.name || null,
        platform: "Unstop",
        mode: online ? "online" : "in-person",
        location: online ? "Online" : city ? `${city}, India` : null,
        registration_deadline: day(h.regnRequirements?.end_regn_dt),
        start_date: null,
        end_date: day(h.end_date),
        prize: prize(h.prizes),
        themes: [],
        eligibility: null,
        team_size: h.regnRequirements
          ? { min: Number(h.regnRequirements.min_team_size) || null, max: Number(h.regnRequirements.max_team_size) || null }
          : null,
        summary: null,
        sources: [pageUrl],
      });
    }
    if (page >= (data?.data?.last_page || 1)) break;
  }
  return out;
}
