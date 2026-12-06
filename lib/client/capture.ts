"use client";

import type { Capture } from "../types";

const MAX_SIDE = 1600;

/** Shrink a screenshot to ~1600px JPEG so uploads stay small and fast. */
export async function downscaleImage(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function ocrEnabled(): boolean {
  try {
    return localStorage.getItem("hv-ocr") !== "off";
  } catch {
    return true;
  }
}

export function setOcrEnabled(on: boolean) {
  try {
    localStorage.setItem("hv-ocr", on ? "on" : "off");
  } catch {
    /* private mode */
  }
}

/**
 * Read text from screenshots in the browser (free, no AI quota). When it
 * finds enough text the server can use a cheap text model instead of vision.
 * Best-effort: returns "" on any failure or after the time limit.
 */
export async function ocrImages(dataUrls: string[], timeoutMs = 25_000): Promise<string> {
  if (!ocrEnabled() || dataUrls.length === 0) return "";
  const work = (async () => {
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng");
    try {
      const parts: string[] = [];
      for (const d of dataUrls) parts.push((await worker.recognize(d)).data.text);
      return parts.join("\n\n").replace(/[ \t]+/g, " ").trim();
    } finally {
      await worker.terminate();
    }
  })();
  const timeout = new Promise<string>((resolve) => setTimeout(() => resolve(""), timeoutMs));
  return Promise.race([work.catch(() => ""), timeout]);
}

export interface CapturePayload {
  text?: string;
  url?: string;
  images?: Blob[];
}

/** Downscale, OCR and send to the Inbox. */
export async function sendCapture(payload: CapturePayload): Promise<Capture> {
  const images = await Promise.all((payload.images ?? []).map(downscaleImage));
  const ocrText = await ocrImages(images);
  const res = await fetch("/api/capture", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: payload.text, url: payload.url, images, ocrText, source: "web" }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Failed (${res.status})`);
  return data.capture as Capture;
}

/** Split typed/pasted text into a URL and the rest. */
export function splitTextAndUrl(raw: string): { text?: string; url?: string } {
  const trimmed = raw.trim();
  const m = trimmed.match(/https?:\/\/[^\s<>"']+/);
  if (!m) return { text: trimmed || undefined };
  const rest = trimmed.replace(m[0], "").trim();
  return { url: m[0], text: rest || undefined };
}
