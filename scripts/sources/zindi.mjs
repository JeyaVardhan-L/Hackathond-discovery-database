// Zindi: its public competitions API. Machine learning challenges, often sponsored by a company.
// The sponsor is usually named only in the title, so the brand filter needs the prize too.

const LIST = "https://api.zindi.world/v1/competitions";
const day = (s) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);

/** "$10 000 USD" or "€25 000 EUR" to { amount, currency, text }. */
export function prize(reward) {
  const m = /^[$€£]?\s*([\d\s,]+?)\s*(USD|EUR|GBP)$/.exec(String(reward || "").trim());
  const amount = m ? Number(m[1].replace(/[\s,]/g, "")) : 0;
  return amount ? { amount, currency: m[2], text: `${m[2]} ${amount.toLocaleString("en-US")} in prizes` } : null;
}

export async function fetchZindi({ fetchJson }) {
  const data = await fetchJson(LIST);
  if (!Array.isArray(data?.data)) throw new Error("the competitions API changed shape");
  return data.data
    .filter((c) => c.kind === "competition" && c.open && !c.secret_code_required && !c.is_access_restricted)
    .map((c) => {
      const url = `https://zindi.world/competitions/${c.id}`;
      return {
        title: String(c.title || "").trim(),
        url,
        organizer: c.organization?.name || "Zindi",
        platform: "Zindi",
        mode: "online",
        location: "Online",
        registration_deadline: day(c.entries_close_at) || day(c.end_time),
        start_date: day(c.start_time),
        end_date: day(c.end_time),
        prize: prize(c.reward),
        themes: [],
        eligibility: null,
        team_size: null,
        summary: null,
        sources: [url],
      };
    });
}
