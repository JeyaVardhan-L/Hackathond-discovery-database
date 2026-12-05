import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import {
  readHackathons,
  writeHackathons,
  saveScreenshotFromDataUrl,
  saveScreenshotBuffer,
} from "@/lib/db";
import { HackathonCreateSchema, type Hackathon } from "@/lib/types";

export async function GET() {
  try {
    const hackathons = await readHackathons();
    return NextResponse.json({ hackathons });
  } catch (error) {
    console.error("GET /api/hackathons error:", error);
    return NextResponse.json(
      { error: "Failed to read hackathons from local storage." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    const id = randomUUID();
    let payload: unknown;
    let screenshotUrl: string | undefined;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const rawData = formData.get("data");
      if (typeof rawData !== "string") {
        return NextResponse.json(
          { error: "Missing 'data' JSON field in multipart form." },
          { status: 400 }
        );
      }
      payload = JSON.parse(rawData);
      const file = formData.get("screenshot");
      if (file instanceof File && file.size > 0) {
        const arrayBuf = await file.arrayBuffer();
        screenshotUrl = await saveScreenshotBuffer(
          id,
          Buffer.from(arrayBuf),
          file.type || "image/png"
        );
      }
    } else {
      payload = await req.json();
    }

    const parsed = HackathonCreateSchema.safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid hackathon payload",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    if (!screenshotUrl && data.screenshotDataUrl) {
      screenshotUrl = await saveScreenshotFromDataUrl(
        id,
        data.screenshotDataUrl
      );
    }

    const newHackathon: Hackathon = {
      id,
      title: data.title,
      organizer: data.organizer,
      summary: data.summary,
      mode: data.mode,
      prizePool: data.prizePool || undefined,
      teamSize: data.teamSize || undefined,
      color: data.color,
      links: data.links,
      events: data.events.map((ev) => ({
        ...ev,
        endDate: ev.endDate ? ev.endDate : undefined,
      })),
      screenshotUrl,
      createdAt: new Date().toISOString(),
    };

    const existing = await readHackathons();
    const updated = [newHackathon, ...existing];
    await writeHackathons(updated);

    return NextResponse.json({ hackathon: newHackathon }, { status: 201 });
  } catch (error) {
    console.error("POST /api/hackathons error:", error);
    return NextResponse.json(
      { error: "Failed to save hackathon." },
      { status: 500 }
    );
  }
}
