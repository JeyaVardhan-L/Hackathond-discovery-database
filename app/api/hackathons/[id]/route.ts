import { NextRequest, NextResponse } from "next/server";
import {
  readHackathons,
  writeHackathons,
  deleteScreenshotFile,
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
    const updated = {
      ...current,
      ...updates,
      events: updates.events
        ? updates.events.map((ev) => ({
            ...ev,
            endDate: ev.endDate ? ev.endDate : undefined,
          }))
        : current.events,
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
    await deleteScreenshotFile(target.screenshotUrl);

    return NextResponse.json({ deletedId: id });
  } catch (error) {
    console.error("DELETE /api/hackathons/[id] error:", error);
    return NextResponse.json(
      { error: "Failed to delete hackathon." },
      { status: 500 }
    );
  }
}
