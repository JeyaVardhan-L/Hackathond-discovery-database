import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import type { Hackathon } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "hackathons.json");
const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");

/** Max size of one uploaded screenshot, in bytes. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
/** Max number of screenshots per request. */
export const MAX_IMAGES_PER_REQUEST = 10;

async function ensureDirs(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

// ---------------------------------------------------------------------------
// Write lock: serialises every read-modify-write so concurrent requests
// (e.g. batch saves) cannot overwrite each other's changes.
// ---------------------------------------------------------------------------
let lockChain: Promise<unknown> = Promise.resolve();

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = lockChain.then(fn, fn);
  lockChain = run.catch(() => undefined);
  return run;
}

async function readFileUnlocked(): Promise<Hackathon[]> {
  await ensureDirs();
  try {
    const raw = await fs.readFile(DATA_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Hackathon[]) : [];
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return [];
    throw err;
  }
}

/** Write to a temp file, then rename over the real one (atomic on the same disk). */
async function writeFileUnlocked(hackathons: Hackathon[]): Promise<void> {
  await ensureDirs();
  const tmp = `${DATA_FILE}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(hackathons, null, 2), "utf-8");
  try {
    await fs.rename(tmp, DATA_FILE);
  } catch (err) {
    await fs.unlink(tmp).catch(() => undefined);
    throw err;
  }
}

export async function readHackathons(): Promise<Hackathon[]> {
  // Wait for any in-flight write so readers never see a half-applied update.
  return withLock(readFileUnlocked);
}

/**
 * Atomically read, modify and write the hackathon list.
 * `fn` gets the current list and returns the new list plus any result value.
 */
export async function mutateHackathons<T>(
  fn: (current: Hackathon[]) => Promise<{ next: Hackathon[]; result: T }> | { next: Hackathon[]; result: T }
): Promise<T> {
  return withLock(async () => {
    const current = await readFileUnlocked();
    const { next, result } = await fn(current);
    if (next !== current) await writeFileUnlocked(next);
    return result;
  });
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

export async function saveScreenshotBuffer(
  filenameBase: string,
  buffer: Buffer
): Promise<string> {
  if (!SAFE_NAME.test(filenameBase)) {
    throw new Error("Unsafe screenshot filename.");
  }
  const kind = assertValidImage(buffer);
  await ensureDirs();
  const filename = `${filenameBase}.${kind.ext}`;
  await fs.writeFile(path.join(UPLOADS_DIR, filename), buffer);
  return `/uploads/${filename}`;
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

export async function deleteScreenshotFile(screenshotUrl?: string): Promise<void> {
  if (!screenshotUrl || !screenshotUrl.startsWith("/uploads/")) return;
  const filename = path.basename(screenshotUrl);
  try {
    await fs.unlink(path.join(UPLOADS_DIR, filename));
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      console.error("Failed to delete screenshot:", err);
    }
  }
}

export async function deleteScreenshotFiles(urls: (string | undefined)[]): Promise<void> {
  const unique = Array.from(new Set(urls.filter((u): u is string => Boolean(u))));
  await Promise.all(unique.map((u) => deleteScreenshotFile(u)));
}
