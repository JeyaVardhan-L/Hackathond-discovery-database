import { NextRequest, NextResponse } from "next/server";
import {
  updateHackathon,
  deleteHackathon,
  deleteScreenshotFiles,
  saveMultipleScreenshotsFromDataUrls,
  InvalidImageError,
} from "@/lib/db";
import { cleanEvents } from "@/lib/hackathons";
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
    const parsed = HackathonUpdateSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const updates = parsed.data;

    // Save new screenshots before the atomic update (slow work).
    const newlySaved = updates.screenshotDataUrls?.length
      ? await saveMultipleScreenshotsFromDataUrls(
          `${id.replace(/[^a-zA-Z0-9_-]/g, "")}-${Date.now()}`,
          updates.screenshotDataUrls,
          0
        )
      : [];

    let removed: string[] = [];
    let updated: Hackathon | null;
    try {
      updated = await updateHackathon(id, (current) => {
        if (!current) throw new NotFoundError();

        const existingUrls = screenshotsOf(current);
        let nextScreenshotUrls = existingUrls;
        if (updates.retainedScreenshotUrls !== undefined || newlySaved.length > 0) {
          // Only keep URLs that belong to this hackathon, so a client can
          // never point at (and delete) another record's files.
          const retained = (updates.retainedScreenshotUrls ?? existingUrls).filter((u) =>
            existingUrls.includes(u)
          );
          removed = existingUrls.filter((u) => !retained.includes(u));
          nextScreenshotUrls = [...retained, ...newlySaved];
        }

        const {
          retainedScreenshotUrls: _r,
          screenshotDataUrls: _s,
          pendingChangeAction,
          events,
          ...rest
        } = updates;
        void _r;
        void _s;

        const next: Hackathon = {
          ...current,
          ...rest,
          events: events ? cleanEvents(events) : current.events,
          screenshotUrls: nextScreenshotUrls.length > 0 ? nextScreenshotUrls : undefined,
          screenshotUrl: nextScreenshotUrls[0],
          updatedAt: new Date().toISOString(),
        };

        if (pendingChangeAction === "accept" && current.pendingChange) {
          next.events = current.pendingChange.events;
          next.pendingChange = undefined;
        } else if (pendingChangeAction === "dismiss") {
          next.pendingChange = undefined;
        }
        return next;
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
    const target = await deleteHackathon(id);
    if (!target) {
      return NextResponse.json({ error: "Hackathon not found" }, { status: 404 });
    }
    await deleteScreenshotFiles([...(target.screenshotUrls ?? []), target.screenshotUrl]);
    return NextResponse.json({ deletedId: id });
  } catch (error) {
    console.error("DELETE /api/hackathons/[id] error:", error);
    return NextResponse.json({ error: "Failed to delete hackathon." }, { status: 500 });
  }
}
