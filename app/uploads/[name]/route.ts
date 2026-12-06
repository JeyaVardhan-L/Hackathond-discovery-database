import { NextRequest, NextResponse } from "next/server";
import { loadScreenshot } from "@/lib/db";

/**
 * Serves stored screenshots from the active store (local files or Postgres).
 * `next start` only serves files that were in public/ at build time, so this
 * route is what makes runtime uploads visible.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ name: string }> }
) {
  const { name } = await context.params;
  const blob = await loadScreenshot(`/uploads/${name}`);
  if (!blob) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(blob.data), {
    headers: {
      "Content-Type": blob.mime,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
