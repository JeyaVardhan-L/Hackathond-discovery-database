// Devfolio: the search API its own listing page calls. Undocumented, so it can change.
// Nearly everything here is a college hackathon, so the brand filter keeps very little.

const SEARCH = "https://api.devfolio.co/api/search/hackathons";
const day = (s) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);

export async function fetchDevfolio({ postJson, pageSize = 50, maxPages = 4 }) {
  const out = [];
  const seen = new Set();
  for (const type of ["application_open", "upcoming"]) {
    for (let page = 0; page < maxPages; page++) {
      const data = await postJson(SEARCH, { type, from: page * pageSize, size: pageSize });
      const hits = data?.hits?.hits || [];
      for (const { _source: h } of hits) {
        if (!h?.slug || seen.has(h.slug) || h.private) continue;
        seen.add(h.slug);
        const url = `https://${h.slug}.devfolio.co/`;
        const host = typeof h.hosted_by === "string" ? h.hosted_by : h.hosted_by?.name;
        const place = [h.city, h.country].filter(Boolean).join(", ");
        out.push({
          title: h.name,
          url,
          organizer: h.devfolio_official ? "Devfolio" : host || h.name,
          platform: "Devfolio",
          mode: h.is_online ? "online" : "in-person",
          location: h.is_online ? "Online" : place || null,
          registration_deadline: day(h.hackathon_setting?.reg_ends_at),
          start_date: day(h.starts_at),
          end_date: day(h.ends_at),
          prize: null, // Devfolio lists prize names, not amounts.
          themes: (h.themes || []).map((t) => t.name).filter(Boolean),
          eligibility: h.hackathon_setting?.women_only ? "Women only" : null,
          team_size: h.team_size ? { min: Number(h.team_min) || null, max: Number(h.team_size) || null } : null,
          summary: h.tagline || null,
          sources: [url],
        });
      }
      if (hits.length < pageSize) break;
    }
  }
  return out;
}
