import { NextRequest, NextResponse } from "next/server";
import { InvalidImageError } from "@/lib/db";
import { listInboxCaptures } from "@/lib/pipeline/captures";
import { intake } from "@/lib/pipeline/intake";
import type { CaptureSource } from "@/lib/types";

/** Background processing happens after the response; give it room. */
export const maxDuration = 60;

const SOURCES: CaptureSource[] = ["web", "share", "telegram", "shortcut", "discover"];

export async function GET() {
  return NextResponse.json({ captures: await listInboxCaptures() });
}

/**
 * Add something to the Inbox. JSON: { text?, url?, images?: dataURL[], ocrText?, source? }
 * or multipart form fields text/url/title/ocrText + files (images/files/screenshots).
 */
export async function POST(req: NextRequest) {
  try {
    const ct = req.headers.get("content-type") || "";
    let capture;
    if (ct.includes("multipart/form-data")) {
      const form = await req.formData();
      const files = ["images", "files", "screenshots", "image", "file"]
        .flatMap((k) => form.getAll(k))
        .filter((f): f is File => f instanceof File && f.size > 0);
      const str = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : undefined);
      const source = SOURCES.includes(str("source") as CaptureSource) ? (str("source") as CaptureSource) : "shortcut";
      capture = await intake({
        text: [str("title"), str("text")].filter(Boolean).join("\n") || undefined,
        url: str("url"),
        ocrText: str("ocrText"),
        images: await Promise.all(files.map(async (f) => Buffer.from(await f.arrayBuffer()))),
        source,
      });
    } else {
      const body = await req.json();
      capture = await intake({
        text: typeof body?.text === "string" ? body.text : undefined,
        url: typeof body?.url === "string" ? body.url : undefined,
        ocrText: typeof body?.ocrText === "string" ? body.ocrText : undefined,
        imageDataUrls: Array.isArray(body?.images) ? body.images.filter((i: unknown) => typeof i === "string") : [],
        source: SOURCES.includes(body?.source) ? body.source : "web",
      });
    }
    return NextResponse.json({ capture }, { status: 201 });
  } catch (error) {
    if (error instanceof InvalidImageError) return NextResponse.json({ error: error.message }, { status: 400 });
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Request body is not valid JSON." }, { status: 400 });
    console.error("POST /api/capture error:", error);
    return NextResponse.json({ error: "Failed to add to inbox." }, { status: 500 });
  }
}
