// Devpost: the JSON its own listing page reads. Undocumented, so it can change.

const BASE = "https://devpost.com/api/hackathons";
const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };

const pad = (n) => String(n).padStart(2, "0");

/**
 * Devpost writes ranges three ways:
 * "Dec 20 - 27, 2026", "Oct 27 - Dec 22, 2026", "Nov 18, 2026 - Feb 01, 2027".
 */
export function parseRange(text) {
  const t = String(text || "").trim();
  let m = t.match(/^([A-Z][a-z]{2}) (\d{1,2}), (\d{4}) - ([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/);
  if (m) return [`${m[3]}-${pad(MONTHS[m[1]])}-${pad(m[2])}`, `${m[6]}-${pad(MONTHS[m[4]])}-${pad(m[5])}`];
  m = t.match(/^([A-Z][a-z]{2}) (\d{1,2}) - ([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/);
  if (m) {
    const endYear = Number(m[5]);
    const startYear = MONTHS[m[1]] > MONTHS[m[3]] ? endYear - 1 : endYear;
    return [`${startYear}-${pad(MONTHS[m[1]])}-${pad(m[2])}`, `${endYear}-${pad(MONTHS[m[3]])}-${pad(m[4])}`];
  }
  m = t.match(/^([A-Z][a-z]{2}) (\d{1,2}) - (\d{1,2}), (\d{4})$/);
  if (m) return [`${m[4]}-${pad(MONTHS[m[1]])}-${pad(m[2])}`, `${m[4]}-${pad(MONTHS[m[1]])}-${pad(m[3])}`];
  m = t.match(/^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/);
  if (m) {
    const d = `${m[3]}-${pad(MONTHS[m[1]])}-${pad(m[2])}`;
    return [d, d];
  }
  return [null, null];
}

/** "$<span ...>120,000</span>" or "₹ <span>5,00,000</span>" to { amount, currency, text }. */
export function parsePrize(html) {
  const text = String(html || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const amount = Number(text.replace(/[^\d.]/g, ""));
  if (!amount) return null;
  let currency = "USD";
  if (text.includes("₹")) currency = "INR";
  else if (text.includes("€")) currency = "EUR";
  else if (text.includes("£")) currency = "GBP";
  else if (/\$CAD|CA\$/.test(text)) currency = "CAD";
  else if (/\$AUD|A\$/.test(text)) currency = "AUD";
  return { amount, currency, text: `${text} in prizes` };
}

export async function fetchDevpost({ fetchJson, maxPages = 8 }) {
  const out = [];
  for (let page = 1; page <= maxPages; page++) {
    const url = `${BASE}?status[]=upcoming&status[]=open&order_by=deadline&per_page=40&page=${page}`;
    const data = await fetchJson(url);
    const list = data.hackathons || [];
    for (const h of list) {
      const [start, end] = parseRange(h.submission_period_dates);
      const location = h.displayed_location?.location || null;
      out.push({
        title: h.title,
        url: h.url,
        organizer: h.organization_name,
        platform: "Devpost",
        mode: !location || /online/i.test(location) ? "online" : "in-person",
        location: location || "Online",
        // Devpost keeps registration open until submissions close.
        registration_deadline: end,
        start_date: start,
        end_date: end,
        prize: parsePrize(h.prize_amount),
        themes: (h.themes || []).map((t) => t.name),
        eligibility: h.invite_only ? "Invite only" : null,
        team_size: null,
        summary: null,
        sources: [h.url],
        _registrations: h.registrations_count,
      });
    }
    if (list.length < 40) break;
  }
  return out;
}
