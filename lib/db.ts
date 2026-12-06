import { getStore, COLLECTIONS } from "./store";
import type { Capture, Hackathon } from "./types";

/** Max size of one uploaded screenshot, in bytes. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
/** Max number of screenshots per request. */
export const MAX_IMAGES_PER_REQUEST = 10;

const byNewest = <T extends { createdAt: string }>(a: T, b: T) =>
  b.createdAt.localeCompare(a.createdAt);

// ---------------------------------------------------------------------------
// Hackathons
// ---------------------------------------------------------------------------
export async function readHackathons(): Promise<Hackathon[]> {
  const store = await getStore();
  return (await store.list<Hackathon>(COLLECTIONS.hackathons)).sort(byNewest);
}

export async function getHackathon(id: string): Promise<Hackathon | null> {
  return (await getStore()).get<Hackathon>(COLLECTIONS.hackathons, id);
}

export async function saveHackathon(h: Hackathon): Promise<void> {
  await (await getStore()).put(COLLECTIONS.hackathons, h);
}

/** Atomic update. `fn` returns the new hackathon, or null to delete it. */
export async function updateHackathon(
  id: string,
  fn: (current: Hackathon | null) => Hackathon | null | Promise<Hackathon | null>
): Promise<Hackathon | null> {
  return (await getStore()).update<Hackathon>(COLLECTIONS.hackathons, id, fn);
}

export async function deleteHackathon(id: string): Promise<Hackathon | null> {
  let removed: Hackathon | null = null;
  await updateHackathon(id, (cur) => {
    removed = cur;
    return null;
  });
  return removed;
}

// ---------------------------------------------------------------------------
// Inbox captures
// ---------------------------------------------------------------------------
export async function listCaptures(): Promise<Capture[]> {
  const store = await getStore();
  return (await store.list<Capture>(COLLECTIONS.captures)).sort(byNewest);
}

export async function getCapture(id: string): Promise<Capture | null> {
  return (await getStore()).get<Capture>(COLLECTIONS.captures, id);
}

export async function saveCapture(c: Capture): Promise<void> {
  await (await getStore()).put(COLLECTIONS.captures, c);
}

export async function updateCapture(
  id: string,
  fn: (current: Capture | null) => Capture | null | Promise<Capture | null>
): Promise<Capture | null> {
  return (await getStore()).update<Capture>(COLLECTIONS.captures, id, fn);
}

// ---------------------------------------------------------------------------
// Screenshots
// ---------------------------------------------------------------------------
type ImageKind = { mime: string; ext: string };

/** Detect the real image type from its first bytes (ignores the claimed MIME). */
export function sniffImage(buf: Buffer): ImageKind | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: "image/png", ext: "png" };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

export class InvalidImageError extends Error {}

/** Validate size and type. Throws InvalidImageError when the image is rejected. */
export function assertValidImage(buf: Buffer): ImageKind {
  if (buf.length === 0) throw new InvalidImageError("Empty image.");
  if (buf.length > MAX_IMAGE_BYTES) {
    throw new InvalidImageError(
      `Image is too large (${(buf.length / 1024 / 1024).toFixed(1)} MB, max ${MAX_IMAGE_BYTES / 1024 / 1024} MB).`
    );
  }
  const kind = sniffImage(buf);
  if (!kind) throw new InvalidImageError("Only PNG, JPEG and WebP images are allowed.");
  return kind;
}

/** Decode a `data:image/...;base64,` URL into a buffer, or null if malformed. */
export function decodeDataUrl(dataUrl: string): Buffer | null {
  const match = dataUrl.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
  if (!match) return null;
  return Buffer.from(match[1], "base64");
}

const SAFE_NAME = /^[a-zA-Z0-9_-]+$/;

/** Store a validated image; returns its public "/uploads/<name>" URL. */
export async function saveScreenshotBuffer(filenameBase: string, buffer: Buffer): Promise<string> {
  if (!SAFE_NAME.test(filenameBase)) throw new Error("Unsafe screenshot filename.");
  const kind = assertValidImage(buffer);
  const name = `${filenameBase}.${kind.ext}`;
  await (await getStore()).putBlob(name, buffer, kind.mime);
  return `/uploads/${name}`;
}

export async function saveScreenshotFromDataUrl(
  filenameBase: string,
  dataUrl: string
): Promise<string | undefined> {
  const buffer = decodeDataUrl(dataUrl);
  if (!buffer) return undefined;
  return saveScreenshotBuffer(filenameBase, buffer);
}

export async function saveMultipleScreenshotsFromDataUrls(
  id: string,
  dataUrls: string[],
  startIndex = 0
): Promise<string[]> {
  if (dataUrls.length > MAX_IMAGES_PER_REQUEST) {
    throw new InvalidImageError(`Too many images (max ${MAX_IMAGES_PER_REQUEST}).`);
  }
  const saved: string[] = [];
  for (let i = 0; i < dataUrls.length; i++) {
    const url = await saveScreenshotFromDataUrl(`${id}-${startIndex + i}`, dataUrls[i]);
    if (url) saved.push(url);
  }
  return saved;
}

/** Load a stored screenshot by its "/uploads/<name>" URL. */
export async function loadScreenshot(url: string) {
  const name = blobNameFromUrl(url);
  return name ? (await getStore()).getBlob(name) : null;
}

export function blobNameFromUrl(url?: string): string | null {
  if (!url || !url.startsWith("/uploads/")) return null;
  const name = url.slice("/uploads/".length);
  return /^[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/.test(name) ? name : null;
}

export async function deleteScreenshotFile(screenshotUrl?: string): Promise<void> {
  const name = blobNameFromUrl(screenshotUrl);
  if (!name) return;
  try {
    await (await getStore()).removeBlob(name);
  } catch (err) {
    console.error("Failed to delete screenshot:", err);
  }
}

export async function deleteScreenshotFiles(urls: (string | undefined)[]): Promise<void> {
  const unique = Array.from(new Set(urls.filter((u): u is string => Boolean(u))));
  await Promise.all(unique.map((u) => deleteScreenshotFile(u)));
}
