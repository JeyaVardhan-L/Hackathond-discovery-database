import { after } from "next/server";
import { randomUUID } from "crypto";
import { decodeDataUrl, deleteScreenshotFiles, InvalidImageError, MAX_IMAGES_PER_REQUEST, saveScreenshotBuffer } from "../db";
import type { Capture, CaptureSource } from "../types";
import { createCapture, processCapture } from "./captures";

export interface IntakeInput {
  text?: string | null;
  url?: string | null;
  ocrText?: string | null;
  /** Raw image bytes (uploads, share target, Telegram). */
  images?: Buffer[];
  /** data: URLs (browser paste). */
  imageDataUrls?: string[];
  source: CaptureSource;
}

/**
 * Save a capture right away (so the phone/browser gets an instant answer)
 * and process it after the response. Images are validated and stored first.
 */
export async function intake(
  input: IntakeInput,
  opts: { processNow?: boolean; schedule?: boolean } = {}
): Promise<Capture> {
  const buffers = [...(input.images ?? [])];
  for (const d of input.imageDataUrls ?? []) {
    const buf = decodeDataUrl(d);
    if (!buf) throw new InvalidImageError("Malformed image data.");
    buffers.push(buf);
  }
  if (buffers.length > MAX_IMAGES_PER_REQUEST) throw new InvalidImageError(`Too many images (max ${MAX_IMAGES_PER_REQUEST}).`);
  const text = input.text?.trim().slice(0, 8000) || undefined;
  const url = input.url?.trim().slice(0, 2000) || undefined;
  if (buffers.length === 0 && !text && !url) throw new InvalidImageError("Send a screenshot, a link or a hackathon name.");

  const base = `cap-${randomUUID()}`;
  const imageUrls: string[] = [];
  try {
    for (let i = 0; i < buffers.length; i++) imageUrls.push(await saveScreenshotBuffer(`${base}-${i}`, buffers[i]));
    const capture = await createCapture(
      {
        text,
        url,
        ocrText: input.ocrText?.trim().slice(0, 8000) || undefined,
        imageUrls: imageUrls.length ? imageUrls : undefined,
      },
      input.source
    );
    if (opts.processNow) await processCapture(capture.id);
    else if (opts.schedule !== false) scheduleProcessing(capture.id);
    return capture;
  } catch (err) {
    await deleteScreenshotFiles(imageUrls);
    throw err;
  }
}

/**
 * Process after the HTTP response when inside a request; otherwise (e.g.
 * the background scheduler) start immediately without awaiting.
 */
export function scheduleProcessing(id: string): void {
  const run = () =>
    processCapture(id).catch((err) => console.error(`processing capture ${id} failed:`, err));
  try {
    after(run);
  } catch {
    void run();
  }
}
