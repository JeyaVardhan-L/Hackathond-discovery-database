import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import {
  readHackathons,
  saveScreenshotBuffer,
  deleteScreenshotFiles,
  InvalidImageError,
  MAX_IMAGES_PER_REQUEST,
} from "@/lib/db";
import { createHackathon } from "@/lib/hackathons";
import { HackathonCreateSchema } from "@/lib/types";

export async function GET() {
  try {
    return NextResponse.json({ hackathons: await readHackathons() });
  } catch (error) {
    console.error("GET /api/hackathons error:", error);
    return NextResponse.json({ error: "Failed to read hackathons." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const uploaded: string[] = [];
  try {
    const contentType = req.headers.get("content-type") || "";
    let payload: unknown;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const rawData = formData.get("data");
      if (typeof rawData !== "string") {
        return NextResponse.json({ error: "Missing 'data' JSON field in multipart form." }, { status: 400 });
      }
      payload = JSON.parse(rawData);
      const files = [...formData.getAll("screenshots"), ...formData.getAll("screenshot")].filter(
        (f): f is File => f instanceof File && f.size > 0
      );
      if (files.length > MAX_IMAGES_PER_REQUEST) {
        return NextResponse.json({ error: `Too many images (max ${MAX_IMAGES_PER_REQUEST}).` }, { status: 400 });
      }
      const base = randomUUID();
      for (let i = 0; i < files.length; i++) {
        uploaded.push(await saveScreenshotBuffer(`${base}-${i}`, Buffer.from(await files[i].arrayBuffer())));
      }
    } else {
      payload = await req.json();
    }

    const parsed = HackathonCreateSchema.safeParse(payload);
    if (!parsed.success) {
      await deleteScreenshotFiles(uploaded);
      return NextResponse.json(
        { error: "Invalid hackathon payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const hackathon = await createHackathon(parsed.data, uploaded);
    return NextResponse.json({ hackathon }, { status: 201 });
  } catch (error) {
    await deleteScreenshotFiles(uploaded);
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
