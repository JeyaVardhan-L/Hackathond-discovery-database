import { randomUUID } from "crypto";
import type { z } from "zod";
import {
  saveHackathon,
  saveMultipleScreenshotsFromDataUrls,
  deleteScreenshotFiles,
  blobNameFromUrl,
} from "./db";
import type { Hackathon, HackathonCreateSchema, HackathonEvent } from "./types";

type CreateInput = z.infer<typeof HackathonCreateSchema>;
type EventInput = CreateInput["events"][number];

/** Strip empty optional strings so stored events stay tidy. */
export function cleanEvents(events: EventInput[]): HackathonEvent[] {
  return events.map((ev) => ({
    id: ev.id,
    label: ev.label,
    type: ev.type,
    startDate: ev.startDate,
    endDate: ev.endDate ? ev.endDate : undefined,
    time: ev.time ? ev.time : undefined,
    timezone: ev.timezone || undefined,
    evidence: ev.evidence || undefined,
    confidence: ev.confidence,
    sourceUrl: ev.sourceUrl || undefined,
  }));
}

/**
 * Create and store a hackathon from validated input. New screenshots
 * (data URLs) are saved; existing "/uploads/..." URLs are attached as-is.
 */
export async function createHackathon(
  data: CreateInput,
  extraScreenshotUrls: string[] = []
): Promise<Hackathon> {
  const id = randomUUID();
  const savedUrls = [...extraScreenshotUrls];
  for (const u of data.existingScreenshotUrls ?? []) {
    if (blobNameFromUrl(u) && !savedUrls.includes(u)) savedUrls.push(u);
  }
  const dataUrls =
    data.screenshotDataUrls && data.screenshotDataUrls.length > 0
      ? data.screenshotDataUrls
      : data.screenshotDataUrl
        ? [data.screenshotDataUrl]
        : [];
  const newlySaved = dataUrls.length
    ? await saveMultipleScreenshotsFromDataUrls(id, dataUrls, savedUrls.length)
    : [];
  savedUrls.push(...newlySaved);

  const now = new Date().toISOString();
  const hackathon: Hackathon = {
    id,
    title: data.title,
    organizer: data.organizer,
    summary: data.summary,
    mode: data.mode,
    prizePool: data.prizePool || undefined,
    prizeValue: data.prizeValue,
    teamSize: data.teamSize || undefined,
    color: data.color,
    links: data.links,
    events: cleanEvents(data.events),
    screenshotUrl: savedUrls[0],
    screenshotUrls: savedUrls.length > 0 ? savedUrls : undefined,
    webResearched: data.webResearched || undefined,
    sources: data.sources?.length ? data.sources : undefined,
    createdAt: now,
    updatedAt: now,
    status: data.status ?? "interested",
    notes: data.notes || undefined,
    team: data.team,
    location: data.location || undefined,
    country: data.country || undefined,
    themes: data.themes?.length ? data.themes : undefined,
    eligibility: data.eligibility || undefined,
    canonicalUrl: data.canonicalUrl || undefined,
    sourcePostUrl: data.sourcePostUrl || undefined,
    warnings: data.warnings?.length ? data.warnings : undefined,
  };

  try {
    await saveHackathon(hackathon);
  } catch (err) {
    await deleteScreenshotFiles(newlySaved);
    throw err;
  }
  return hackathon;
}
