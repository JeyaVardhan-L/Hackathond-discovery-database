import { z } from "zod";
import { format } from "date-fns";
import { aiJson } from "../ai/router";
import type { SourceBundle } from "../research/sources";
import type { StructuredEvent } from "../research/page";
import { EventTypeSchema, type ExtractedHackathon } from "../types";
import type { PosterFacts } from "./poster";

const EventOut = z.object({
  label: z.string().min(1),
  type: EventTypeSchema.catch("other"),
  startDate: z.string(),
  endDate: z.string().nullable().optional(),
  time: z.string().nullable().optional(),
  timezone: z.string().nullable().optional(),
  evidence: z.string().nullable().optional(),
  source: z.enum(["page", "poster", "inferred"]).catch("inferred").optional(),
});

const SynthSchema = z.object({
  title: z.string().min(1),
  organizer: z.string().catch("Unknown"),
  summary: z.string().catch(""),
  mode: z.enum(["Online", "Offline", "Hybrid", "Unknown"]).catch("Unknown"),
  prizePool: z.string().nullable().optional(),
  teamSize: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  themes: z.array(z.string()).nullable().optional(),
  eligibility: z.string().nullable().optional(),
  links: z.array(z.object({ label: z.string(), url: z.string() })).catch([]),
  events: z.array(EventOut).catch([]),
});
export type Synthesis = z.infer<typeof SynthSchema>;

function prompt(poster: PosterFacts | null, bundle: SourceBundle | null, hint: string | undefined): string {
  const today = format(new Date(), "yyyy-MM-dd");
  return `You turn hackathon information into one accurate JSON record. Today is ${today}.

${bundle ? `=== OFFICIAL PAGE (${bundle.canonicalUrl}) — most trustworthy ===\n${bundle.text}\n=== END OFFICIAL PAGE ===\n` : "(No official page could be read.)\n"}
${poster ? `=== POSTER / POST TEXT — less trustworthy ===\n${poster.text.slice(0, 4000)}\nDate phrases: ${poster.dateMentions.join(" | ")}\n=== END POSTER ===\n` : ""}
${hint ? `User's note: ${hint}\n` : ""}
Return ONLY this JSON:
{
  "title": string, "organizer": string,
  "summary": "2-4 sentences: what it is, themes/tracks, who it is for",
  "mode": "Online" | "Offline" | "Hybrid" | "Unknown",
  "prizePool": string | null, "teamSize": string | null,
  "location": "city/venue or null", "country": string | null,
  "themes": [string], "eligibility": "who can join, e.g. 'Students only, India' or null",
  "links": [{ "label": string, "url": string }],
  "events": [{
    "label": "e.g. Registration closes",
    "type": "registration_deadline" | "hackathon_date" | "submission" | "other",
    "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD" | null,
    "time": "HH:mm (24h) or null", "timezone": "e.g. IST, PST, Asia/Kolkata or null",
    "evidence": "the exact words from the text above that state this date, copied verbatim",
    "source": "page" | "poster" | "inferred"
  }]
}
Rules:
1. Every event MUST come from the text above, with "evidence" copied VERBATIM. Do not invent dates.
2. When the official page and poster disagree, use the official page.
3. If a date has no year, use the year stated nearby; otherwise the next occurrence on or after ${today} (source "inferred").
4. Multi-day ranges: startDate = first day, endDate = last day. Single day: endDate null.
5. Types: registration_deadline = registration/application closes; hackathon_date = the hacking/event period;
   submission = project submission deadline; other = kickoff, workshops, results, demo day.
6. Links: only URLs that appear in the text above (register, official site, discord, rules). Never make up URLs.`;
}

/** Ask a text model to merge poster + official page into one record. */
export async function synthesize(
  poster: PosterFacts | null,
  bundle: SourceBundle | null,
  hint?: string
): Promise<{ value: Synthesis; provider: string }> {
  const res = await aiJson({
    task: "text",
    prompt: prompt(poster, bundle, hint),
    validate: (v) => SynthSchema.safeParse(v).data ?? null,
    maxTokens: 3500,
  });
  return { value: res.value, provider: res.provider };
}

const isoDay = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : undefined);

/**
 * No AI available? Build a draft from structured data only (JSON-LD, Devpost
 * API, app JSON). Keyless, so a Devpost/Luma link still works with zero quota.
 */
export function synthesizeFromStructured(bundle: SourceBundle, poster: PosterFacts | null): Synthesis | null {
  const main: StructuredEvent | undefined = bundle.structured.find((e) => e.startDate);
  const page = bundle.pages[0];
  const title = poster?.title || main?.name?.replace(/ — submission period$/, "") || page?.title;
  if (!title) return null;
  const events = bundle.structured
    .filter((e) => isoDay(e.startDate))
    .slice(0, 6)
    .map((e) => {
      const start = isoDay(e.startDate)!;
      const end = isoDay(e.endDate);
      const submission = /submission/i.test(e.name ?? "");
      return {
        label: submission ? "Submission period" : e.name && e.name !== title ? e.name : "Hackathon",
        type: (submission ? "submission" : "hackathon_date") as Synthesis["events"][number]["type"],
        startDate: start,
        endDate: end && end !== start ? end : null,
        evidence: `${e.startDate}${e.endDate ? ` – ${e.endDate}` : ""}`,
        source: "page" as const,
      };
    });
  const modeRaw = `${main?.mode ?? ""} ${main?.location ?? ""}`;
  return {
    title,
    organizer: main?.organizer ?? poster?.organizer ?? "Unknown",
    summary: page?.description ?? "",
    mode: /online/i.test(modeRaw) ? "Online" : /offline|in.person/i.test(modeRaw) ? "Offline" : /mixed|hybrid/i.test(modeRaw) ? "Hybrid" : "Unknown",
    location: main?.location ?? null,
    links: [{ label: "Official page", url: bundle.canonicalUrl }, ...bundle.links.slice(0, 4)],
    events,
  };
}
