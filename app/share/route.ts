import { NextRequest, NextResponse } from "next/server";
import { InvalidImageError } from "@/lib/db";
import { intake } from "@/lib/pipeline/intake";

export const maxDuration = 60;

/** Web Share Target: Android "Share → HackVault" lands here. */
export async function POST(req: NextRequest) {
  const done = (q: string) => NextResponse.redirect(new URL(`/?view=inbox&${q}`, req.url), 303);
  try {
    const form = await req.formData();
    const str = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string).trim() : "");
    const files = form.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
    // Apps put the link in "url" or inside "text"; keep the title as context.
    await intake({
      text: [str("title"), str("text")].filter(Boolean).join("\n") || undefined,
      url: str("url") || undefined,
      images: await Promise.all(files.slice(0, 10).map(async (f) => Buffer.from(await f.arrayBuffer()))),
      source: "share",
    });
    return done("shared=1");
  } catch (error) {
    if (!(error instanceof InvalidImageError)) console.error("share target error:", error);
    return done("shared=0");
  }
}
