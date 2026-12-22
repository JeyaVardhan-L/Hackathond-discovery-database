// ETHGlobal: the event data embedded in its events page. Undocumented, so it can change.

const PAGE = "https://ethglobal.com/events";
const day = (s) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);

/** Pull the "events" array out of the data Next.js streams into the page. */
export function parseEvents(html) {
  let flight = "";
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) flight += JSON.parse(m[1]);
  const start = flight.indexOf('"events":[');
  if (start < 0) throw new Error("the events page no longer carries its event data");
  const open = start + '"events":'.length;
  let depth = 0;
  let inText = false;
  for (let i = open; i < flight.length; i++) {
    const c = flight[i];
    if (inText) {
      if (c === "\\") i++;
      else if (c === '"') inText = false;
    } else if (c === '"') inText = true;
    else if (c === "[" || c === "{") depth++;
    else if ((c === "]" || c === "}") && --depth === 0) return JSON.parse(flight.slice(open, i + 1));
  }
  throw new Error("the event data is cut off");
}

export async function fetchEthglobal({ fetchText, now = new Date() }) {
  const today = now.toISOString().slice(0, 10);
  return parseEvents(await fetchText(PAGE))
    .filter((e) => e.type === "hackathon" && day(e.endTime) >= today)
    .map((e) => {
      const url = `${PAGE}/${e.slug}`;
      const online = e.medium === "virtual" || e.medium === "online";
      return {
        title: e.name,
        url,
        organizer: "ETHGlobal",
        platform: "ETHGlobal",
        mode: online ? "online" : "in-person",
        location: online ? "Online" : e.city?.name || null,
        registration_deadline: day(e.signupDeadline),
        start_date: day(e.startTime),
        end_date: day(e.endTime),
        prize: null,
        themes: ["Blockchain"],
        eligibility: null,
        team_size: null,
        summary: e.tagline || null,
        sources: [url],
      };
    });
}
