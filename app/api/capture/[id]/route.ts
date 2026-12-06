import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteScreenshotFiles,
  getCapture,
  InvalidImageError,
  saveMultipleScreenshotsFromDataUrls,
  updateCapture,
  updateHackathon,
} from "@/lib/db";
import { cleanEvents, createHackathon } from "@/lib/hackathons";
import { scheduleProcessing } from "@/lib/pipeline/intake";
import { canonicalizeUrl } from "@/lib/research/urls";
import { getStore } from "@/lib/store";
import { HackathonCreateSchema, toSafeHttpUrl, type Hackathon } from "@/lib/types";

export const maxDuration = 60;

const ActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("choose"), url: z.string() }),
  z.object({ action: z.literal("retry") }),
  z.object({ action: z.literal("dismiss") }),
  z.object({ action: z.literal("accept"), hackathon: HackathonCreateSchema, mergeIntoId: z.string().optional() }),
]);

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

/** Merge a fresh draft into an existing hackathon, keeping your own notes/status/team. */
function mergeInto(existing: Hackathon, incoming: Hackathon): Hackathon {
  const seen = new Set(existing.links.map((l) => canonicalizeUrl(l.url)));
  const links = [...existing.links, ...incoming.links.filter((l) => !seen.has(canonicalizeUrl(l.url)))];
  const shots = [...(existing.screenshotUrls ?? (existing.screenshotUrl ? [existing.screenshotUrl] : [])), ...(incoming.screenshotUrls ?? [])];
  return {
    ...existing,
    title: incoming.title || existing.title,
    organizer: incoming.organizer || existing.organizer,
    summary: incoming.summary || existing.summary,
    mode: incoming.mode !== "Unknown" ? incoming.mode : existing.mode,
    prizePool: incoming.prizePool ?? existing.prizePool,
    prizeValue: incoming.prizeValue ?? existing.prizeValue,
    teamSize: incoming.teamSize ?? existing.teamSize,
    location: incoming.location ?? existing.location,
    eligibility: incoming.eligibility ?? existing.eligibility,
    themes: incoming.themes ?? existing.themes,
    canonicalUrl: existing.canonicalUrl ?? incoming.canonicalUrl,
    events: incoming.events.length ? incoming.events : existing.events,
    links,
    screenshotUrls: shots.length ? shots : undefined,
    screenshotUrl: shots[0],
    sources: [...new Set([...(existing.sources ?? []), ...(incoming.sources ?? [])])],
    warnings: incoming.warnings,
    updatedAt: new Date().toISOString(),
  };
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const parsed = ActionSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid action", details: parsed.error.flatten() }, { status: 400 });
    }
    const body = parsed.data;
    const capture = await getCapture(id);
    if (!capture) throw new HttpError(404, "Capture not found");

    if (body.action === "choose" || body.action === "retry") {
      const chosen = body.action === "choose" ? (body.url === "none" ? "none" : toSafeHttpUrl(body.url)) : capture.chosenUrl;
      if (body.action === "choose" && !chosen) throw new HttpError(400, "Not a valid URL");
      const updated = await updateCapture(id, (c) =>
        c ? { ...c, status: "pending", chosenUrl: chosen ?? undefined, attempts: 0, error: undefined, updatedAt: new Date().toISOString() } : null
      );
      scheduleProcessing(id);
      return NextResponse.json({ capture: updated });
    }

    if (body.action === "dismiss") {
      const updated = await updateCapture(id, (c) => (c ? { ...c, status: "dismissed", updatedAt: new Date().toISOString() } : null));
      await deleteScreenshotFiles(capture.input.imageUrls ?? []);
      return NextResponse.json({ capture: updated });
    }

    // accept
    if (capture.status === "done" && capture.hackathonId) throw new HttpError(409, "Already saved");
    const data = {
      ...body.hackathon,
      sourcePostUrl: body.hackathon.sourcePostUrl ?? capture.draft?.links.find((l) => l.label === "Original post")?.url,
      // Only screenshots that belong to this capture may be attached.
      existingScreenshotUrls: (body.hackathon.existingScreenshotUrls ?? []).filter((u) => capture.input.imageUrls?.includes(u)),
    };

    let saved: Hackathon;
    let merged = false;
    if (body.mergeIntoId) {
      const fresh = await saveMultipleScreenshotsFromDataUrls(`${id}-${Date.now()}`, data.screenshotDataUrls ?? []);
      const incoming = {
        ...data,
        events: cleanEvents(data.events),
        screenshotUrls: [...data.existingScreenshotUrls, ...fresh],
      } as unknown as Hackathon;
      const result = await updateHackathon(body.mergeIntoId, (h) => (h ? mergeInto(h, incoming) : null));
      if (!result) throw new HttpError(404, "The hackathon to update no longer exists");
      saved = result;
      merged = true;
    } else {
      saved = await createHackathon(data);
    }

    // Screenshots the user removed during review are deleted.
    const kept = new Set(saved.screenshotUrls ?? []);
    await deleteScreenshotFiles((capture.input.imageUrls ?? []).filter((u) => !kept.has(u)));
    await updateCapture(id, (c) => (c ? { ...c, status: "done", hackathonId: saved.id, updatedAt: new Date().toISOString() } : null));
    return NextResponse.json({ hackathon: saved, merged });
  } catch (error) {
    if (error instanceof HttpError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof InvalidImageError) return NextResponse.json({ error: error.message }, { status: 400 });
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Request body is not valid JSON." }, { status: 400 });
    console.error("PATCH /api/capture/[id] error:", error);
    return NextResponse.json({ error: "Failed to update capture." }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const capture = await getCapture(id);
  if (!capture) return NextResponse.json({ error: "Capture not found" }, { status: 404 });
  if (capture.status !== "done") await deleteScreenshotFiles(capture.input.imageUrls ?? []);
  await (await getStore()).remove("captures", id);
  return NextResponse.json({ deletedId: id });
}
