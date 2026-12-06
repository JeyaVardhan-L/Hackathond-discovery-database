import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

/**
 * Serves screenshots saved at runtime. `next start` only serves files that were
 * in public/ at build time, so uploads made later would otherwise 404.
 */
const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");
const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ name: string }> }
) {
  const { name } = await context.params;
  const match = /^[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/.exec(name);
  if (!match) return new NextResponse("Not found", { status: 404 });

  try {
    const buf = await fs.readFile(path.join(UPLOADS_DIR, name));
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": TYPES[match[1].toLowerCase()],
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
