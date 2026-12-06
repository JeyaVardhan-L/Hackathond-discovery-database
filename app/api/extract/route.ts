import { NextRequest, NextResponse } from "next/server";
import { assertValidImage, InvalidImageError, MAX_IMAGES_PER_REQUEST } from "@/lib/db";
import type { AiImage } from "@/lib/ai/router";
import { PipelineError, runPipeline } from "@/lib/pipeline/run";

/** Screenshot reading + web research can be slow; allow up to 60s. */
export const maxDuration = 60;

function toAiImage(raw: string, fallbackMime = "image/png"): AiImage {
  const m = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  const data = m ? m[2] : raw;
  const kind = assertValidImage(Buffer.from(data, "base64"));
  return { mimeType: kind.mime ?? fallbackMime, data };
}

/**
 * Synchronous extraction used by the "Scan" button in the add dialog.
 * Accepts { images?: string[] (data URLs), image?: string, text?, url?, ocrText? }
 * or multipart with files. The Inbox uses the same pipeline in the background.
 */
export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    const images: AiImage[] = [];
    let text: string | undefined;
    let url: string | undefined;
    let ocrText: string | undefined;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      for (const entry of [...form.getAll("files"), ...form.getAll("images"), ...form.getAll("file"), ...form.getAll("image")]) {
        if (entry instanceof File && entry.size > 0) {
          const buf = Buffer.from(await entry.arrayBuffer());
          const kind = assertValidImage(buf);
          images.push({ mimeType: kind.mime, data: buf.toString("base64") });
        }
      }
      text = (form.get("text") as string | null) ?? undefined;
      url = (form.get("url") as string | null) ?? undefined;
      ocrText = (form.get("ocrText") as string | null) ?? undefined;
    } else {
      const body = await req.json();
      const list: unknown[] = Array.isArray(body?.images) ? body.images : typeof body?.image === "string" ? [body.image] : [];
      for (const item of list) if (typeof item === "string" && item.trim()) images.push(toAiImage(item, body?.mimeType));
      text = typeof body?.text === "string" ? body.text : undefined;
      url = typeof body?.url === "string" ? body.url : undefined;
      ocrText = typeof body?.ocrText === "string" ? body.ocrText : undefined;
    }

    if (images.length > MAX_IMAGES_PER_REQUEST) {
      return NextResponse.json({ error: `Too many images (max ${MAX_IMAGES_PER_REQUEST}).` }, { status: 400 });
    }
    if (images.length === 0 && !text?.trim() && !url?.trim() && !ocrText?.trim()) {
      return NextResponse.json({ error: "Send a screenshot, a link or a hackathon name." }, { status: 400 });
    }

    let result = await runPipeline({ images, text, url, ocrText });
    if (result.kind === "needs_choice") {
      // The dialog has no picker: continue without a web page and say so.
      const candidates = result.candidates;
      result = await runPipeline({ images, text, url, ocrText, chosenUrl: "none" });
      if (result.kind === "ready") {
        result.draft.warnings = [
          `Several possible official pages were found (${candidates.map((c) => c.host).join(", ")}). Add it from the Inbox to pick the right one.`,
          ...(result.draft.warnings ?? []),
        ];
      }
    }
    if (result.kind !== "ready") {
      return NextResponse.json({ error: "Could not decide which hackathon this is." }, { status: 422 });
    }
    return NextResponse.json({ extracted: result.draft, provider: result.draft.provider, log: result.log });
  } catch (error) {
    if (error instanceof InvalidImageError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof PipelineError) {
      return NextResponse.json({ error: error.message, log: error.log }, { status: error.retryable ? 503 : 422 });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Request body is not valid JSON." }, { status: 400 });
    }
    console.error("POST /api/extract error:", error);
    return NextResponse.json({ error: (error as Error).message || "Extraction failed." }, { status: 500 });
  }
}
