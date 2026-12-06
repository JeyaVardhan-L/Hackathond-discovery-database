import { randomUUID } from "crypto";
import { getCapture, listCaptures, loadScreenshot, saveCapture, updateCapture } from "../db";
import type { AiImage } from "../ai/router";
import type { Capture, CaptureSource } from "../types";
import { PipelineError, runPipeline } from "./run";

export const MAX_ATTEMPTS = 5;

export async function createCapture(
  input: Capture["input"],
  source: CaptureSource
): Promise<Capture> {
  const now = new Date().toISOString();
  const capture: Capture = {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    status: "pending",
    source,
    input,
    attempts: 0,
  };
  await saveCapture(capture);
  return capture;
}

async function loadImages(urls: string[] = []): Promise<AiImage[]> {
  const out: AiImage[] = [];
  for (const u of urls) {
    const blob = await loadScreenshot(u);
    if (blob) out.push({ mimeType: blob.mime, data: blob.data.toString("base64") });
  }
  return out;
}

/**
 * Run the pipeline for one capture and store the outcome. Safe to call
 * repeatedly: a capture already being processed (in the last 3 minutes) is
 * skipped, and finished ones are left alone.
 */
export async function processCapture(id: string): Promise<Capture | null> {
  const STALE_MS = 3 * 60_000;
  let won = false;
  const claimed = await updateCapture(id, (c) => {
    won = false;
    if (!c) return null;
    const busy = c.status === "processing" && Date.now() - Date.parse(c.updatedAt) < STALE_MS;
    if (busy || !["pending", "processing", "failed"].includes(c.status)) return c;
    won = true;
    return { ...c, status: "processing", attempts: c.attempts + 1, updatedAt: new Date().toISOString() };
  });
  if (!claimed || !won) return claimed;

  let patch: Partial<Capture>;
  try {
    const result = await runPipeline({
      text: claimed.input.text,
      url: claimed.input.url,
      ocrText: claimed.input.ocrText,
      images: await loadImages(claimed.input.imageUrls),
      chosenUrl: claimed.chosenUrl,
    });
    patch =
      result.kind === "ready"
        ? { status: "ready", draft: result.draft, candidates: undefined, error: undefined, log: result.log }
        : {
            status: "needs_choice",
            candidates: result.candidates,
            draft: undefined,
            error: undefined,
            log: result.log,
          };
  } catch (err) {
    const retryable = err instanceof PipelineError ? err.retryable : true;
    patch = {
      status: "failed",
      error: (err as Error).message,
      log: err instanceof PipelineError ? err.log : [(err as Error).stack?.slice(0, 500) ?? String(err)],
      // Non-retryable failures stop the cron from trying again.
      attempts: retryable ? claimed.attempts : MAX_ATTEMPTS,
    };
    console.error(`capture ${id} failed:`, (err as Error).message);
  }
  return updateCapture(id, (c) => (c ? { ...c, ...patch, updatedAt: new Date().toISOString() } : null));
}

/** Captures the scheduler should (re)try now. */
export function needsWork(c: Capture): boolean {
  if (c.status === "pending") return true;
  if (c.status === "processing") return Date.now() - Date.parse(c.updatedAt) > 3 * 60_000;
  if (c.status === "failed") {
    // back off: 10 min, 40 min, 90 min, ... between attempts
    const wait = 10 * 60_000 * c.attempts * c.attempts;
    return c.attempts < MAX_ATTEMPTS && Date.now() - Date.parse(c.updatedAt) > wait;
  }
  return false;
}

/** What the Inbox shows: everything open, plus items saved in the last 3 days. */
export async function listInboxCaptures(): Promise<Capture[]> {
  const cutoff = Date.now() - 3 * 86_400_000;
  return (await listCaptures()).filter(
    (c) => c.status !== "dismissed" && (c.status !== "done" || Date.parse(c.updatedAt) > cutoff)
  );
}

export { getCapture };
