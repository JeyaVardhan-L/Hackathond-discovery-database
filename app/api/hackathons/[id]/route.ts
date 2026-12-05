import { NextRequest, NextResponse } from "next/server";
import {
  readHackathons,
  writeHackathons,
  deleteScreenshotFiles,
  saveMultipleScreenshotsFromDataUrls,
} from "@/lib/db";
import { HackathonUpdateSchema } from "@/lib/types";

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
        {
          error: "Invalid update payload",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const hackathons = await readHackathons();
    const index = hackathons.findIndex((h) => h.id === id);
    if (index === -1) {
      return NextResponse.json(
        { error: "Hackathon not found" },
        { status: 404 }
      );
    }

    const current = hackathons[index];
    const updates = parsed.data;

    const existingUrls =
      current.screenshotUrls && current.screenshotUrls.length > 0
        ? current.screenshotUrls
        : current.screenshotUrl
        ? [current.screenshotUrl]
        : [];

    let nextScreenshotUrls = existingUrls;
    const hasScreenshotChanges =
      updates.retainedScreenshotUrls !== undefined ||
      (updates.screenshotDataUrls && updates.screenshotDataUrls.length > 0);

    if (hasScreenshotChanges) {
      const retained = updates.retainedScreenshotUrls ?? existingUrls;
      const removed = existingUrls.filter((u) => !retained.includes(u));
      if (removed.length > 0) {
        await deleteScreenshotFiles(removed);
      }

      const newlySaved =
        updates.screenshotDataUrls && updates.screenshotDataUrls.length > 0
          ? await saveMultipleScreenshotsFromDataUrls(
              `${id}-${Date.now()}`,
              updates.screenshotDataUrls,
              0
            )
          : [];

      nextScreenshotUrls = [...retained, ...newlySaved];
    }

    const {
      retainedScreenshotUrls: _retained,
      screenshotDataUrls: _newDataUrls,
      ...restUpdates
    } = updates;
    void _retained;
    void _newDataUrls;

    const updated = {
      ...current,
      ...restUpdates,
      events: updates.events
        ? updates.events.map((ev) => ({
            ...ev,
            endDate: ev.endDate ? ev.endDate : undefined,
          }))
        : current.events,
      screenshotUrls:
        nextScreenshotUrls.length > 0 ? nextScreenshotUrls : undefined,
      screenshotUrl: nextScreenshotUrls[0],
    };

    hackathons[index] = updated;
    await writeHackathons(hackathons);

    return NextResponse.json({ hackathon: updated });
  } catch (error) {
    console.error("PATCH /api/hackathons/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to update hackathon." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const hackathons = await readHackathons();
    const target = hackathons.find((h) => h.id === id);

    if (!target) {
      return NextResponse.json(
        { error: "Hackathon not found" },
        { status: 404 }
      );
    }

    const remaining = hackathons.filter((h) => h.id !== id);
    await writeHackathons(remaining);

    await deleteScreenshotFiles([
      ...(target.screenshotUrls ?? []),
      target.screenshotUrl,
    ]);

    return NextResponse.json({ deletedId: id });
  } catch (error) {
    console.error("DELETE /api/hackathons/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete hackathon." },
      { status: 500 }
    );
  }
}
