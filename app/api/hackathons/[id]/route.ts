import { NextRequest, NextResponse } from "next/server";
import {
  mutateHackathons,
  deleteScreenshotFiles,
  saveMultipleScreenshotsFromDataUrls,
  InvalidImageError,
} from "@/lib/db";
import { HackathonUpdateSchema, type Hackathon } from "@/lib/types";

class NotFoundError extends Error {}

function screenshotsOf(h: Hackathon): string[] {
  if (h.screenshotUrls && h.screenshotUrls.length > 0) return h.screenshotUrls;
  return h.screenshotUrl ? [h.screenshotUrl] : [];
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = HackathonUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const updates = parsed.data;

    // Save new screenshots before taking the lock (slow disk work).
    const newlySaved =
      updates.screenshotDataUrls && updates.screenshotDataUrls.length > 0
        ? await saveMultipleScreenshotsFromDataUrls(
            `${id.replace(/[^a-zA-Z0-9_-]/g, "")}-${Date.now()}`,
            updates.screenshotDataUrls,
            0
          )
        : [];

    let removed: string[] = [];
    let updated: Hackathon;
    try {
      updated = await mutateHackathons((hackathons) => {
        const index = hackathons.findIndex((h) => h.id === id);
        if (index === -1) throw new NotFoundError();

        const current = hackathons[index];
        const existingUrls = screenshotsOf(current);
        let nextScreenshotUrls = existingUrls;

        if (updates.retainedScreenshotUrls !== undefined || newlySaved.length > 0) {
          // Only keep URLs that really belong to this hackathon, so a client
          // can never point at (and delete) another record's files.
          const retained = (updates.retainedScreenshotUrls ?? existingUrls).filter((u) =>
            existingUrls.includes(u)
          );
          removed = existingUrls.filter((u) => !retained.includes(u));
          nextScreenshotUrls = [...retained, ...newlySaved];
        }

        const {
          retainedScreenshotUrls: _retained,
          screenshotDataUrls: _newDataUrls,
          ...restUpdates
        } = updates;
        void _retained;
        void _newDataUrls;

        const next: Hackathon = {
          ...current,
          ...restUpdates,
          events: updates.events
            ? updates.events.map((ev) => ({
                ...ev,
                endDate: ev.endDate ? ev.endDate : undefined,
              }))
            : current.events,
          screenshotUrls: nextScreenshotUrls.length > 0 ? nextScreenshotUrls : undefined,
          screenshotUrl: nextScreenshotUrls[0],
        };

        const list = [...hackathons];
        list[index] = next;
        return { next: list, result: next };
      });
    } catch (err) {
      await deleteScreenshotFiles(newlySaved);
      throw err;
    }

    if (removed.length > 0) await deleteScreenshotFiles(removed);
    return NextResponse.json({ hackathon: updated });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: "Hackathon not found" }, { status: 404 });
    }
    if (error instanceof InvalidImageError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Request body is not valid JSON." }, { status: 400 });
    }
    console.error("PATCH /api/hackathons/[id] error:", error);
    return NextResponse.json({ error: "Failed to update hackathon." }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const target = await mutateHackathons((hackathons) => {
      const found = hackathons.find((h) => h.id === id);
      if (!found) throw new NotFoundError();
      return { next: hackathons.filter((h) => h.id !== id), result: found };
    });

    await deleteScreenshotFiles([...(target.screenshotUrls ?? []), target.screenshotUrl]);
    return NextResponse.json({ deletedId: id });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: "Hackathon not found" }, { status: 404 });
    }
    console.error("DELETE /api/hackathons/[id] error:", error);
    return NextResponse.json({ error: "Failed to delete hackathon." }, { status: 500 });
  }
}
