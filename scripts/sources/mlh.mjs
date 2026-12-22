// MLH: the event data embedded in its season page. Undocumented, so it can change.
// These are student hackathons that MLH vets; only the well-known ones in brands.json "events" are kept.

const day = (s) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);
const MODES = { physical: "in-person", digital: "online", hybrid: "hybrid" };

/** The season runs from the summer before, so December 2026 is in the 2027 season. */
export function season(now = new Date()) {
  return now.getUTCMonth() >= 6 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
}

export async function fetchMlh({ fetchText }) {
  const html = await fetchText(`https://www.mlh.com/seasons/${season()}/events`);
  const m = html.match(/data-page="app" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("the season page no longer carries its event data");
  const events = JSON.parse(m[1])?.props?.upcomingEvents || [];
  return events.map((e) => {
    const page = `https://www.mlh.com/events/${e.slug}`;
    const mode = MODES[e.formatType] || "in-person";
    return {
      title: e.name,
      url: e.websiteUrl || page,
      organizer: e.organizationName || e.name,
      platform: "MLH",
      mode,
      location: mode === "online" ? "Online" : e.location?.trim() || null,
      registration_deadline: null,
      start_date: day(e.startsAt),
      end_date: day(e.endsAt),
      prize: null,
      themes: e.customFields?.hackathon_focus || [],
      eligibility: null,
      team_size: null,
      summary: null,
      sources: [page],
    };
  });
}
