import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import {
  readHackathons,
  mutateHackathons,
  saveMultipleScreenshotsFromDataUrls,
  saveScreenshotBuffer,
  deleteScreenshotFiles,
  InvalidImageError,
  MAX_IMAGES_PER_REQUEST,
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
  const id = randomUUID();
  const savedUrls: string[] = [];
  try {
    const contentType = req.headers.get("content-type") || "";
    let payload: unknown;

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
      ].filter((f): f is File => f instanceof File && f.size > 0);
      if (files.length > MAX_IMAGES_PER_REQUEST) {
        return NextResponse.json(
          { error: `Too many images (max ${MAX_IMAGES_PER_REQUEST}).` },
          { status: 400 }
        );
      }
      for (let i = 0; i < files.length; i++) {
        const buf = Buffer.from(await files[i].arrayBuffer());
        savedUrls.push(await saveScreenshotBuffer(`${id}-${i}`, buf));
      }
    } else {
      payload = await req.json();
    }

    const parsed = HackathonCreateSchema.safeParse(payload);
    if (!parsed.success) {
      await deleteScreenshotFiles(savedUrls);
      return NextResponse.json(
        { error: "Invalid hackathon payload", details: parsed.error.flatten() },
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

    await mutateHackathons((existing) => ({
      next: [newHackathon, ...existing],
      result: undefined,
    }));

    return NextResponse.json({ hackathon: newHackathon }, { status: 201 });
  } catch (error) {
    await deleteScreenshotFiles(savedUrls);
    if (error instanceof InvalidImageError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Request body is not valid JSON." }, { status: 400 });
    }
    console.error("POST /api/hackathons error:", error);
    return NextResponse.json({ error: "Failed to save hackathon." }, { status: 500 });
  }
}
