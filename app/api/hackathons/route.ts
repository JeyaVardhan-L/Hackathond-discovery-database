import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import {
  readHackathons,
  writeHackathons,
  saveMultipleScreenshotsFromDataUrls,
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
    const savedUrls: string[] = [];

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
      const files = [
        ...formData.getAll("screenshots"),
        ...formData.getAll("screenshot"),
      ];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file instanceof File && file.size > 0) {
          const arrayBuf = await file.arrayBuffer();
          const url = await saveScreenshotBuffer(
            `${id}-${i}`,
            Buffer.from(arrayBuf),
            file.type || "image/png"
          );
          savedUrls.push(url);
        }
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
    const dataUrlsToSave: string[] = [];
    if (data.screenshotDataUrls && data.screenshotDataUrls.length > 0) {
      dataUrlsToSave.push(...data.screenshotDataUrls);
    } else if (data.screenshotDataUrl) {
      dataUrlsToSave.push(data.screenshotDataUrl);
    }

    if (dataUrlsToSave.length > 0) {
      const extraSaved = await saveMultipleScreenshotsFromDataUrls(
        id,
        dataUrlsToSave,
        savedUrls.length
      );
      savedUrls.push(...extraSaved);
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
      screenshotUrl: savedUrls[0],
      screenshotUrls: savedUrls.length > 0 ? savedUrls : undefined,
      webResearched: data.webResearched || undefined,
      sources: data.sources && data.sources.length > 0 ? data.sources : undefined,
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
