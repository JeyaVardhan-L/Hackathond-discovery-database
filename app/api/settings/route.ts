import { NextRequest, NextResponse } from "next/server";
import { appStatus } from "@/lib/status";

/** What is configured and how much free quota is left today (no secrets except your own feed URL). */
export async function GET(req: NextRequest) {
  const origin = process.env.APP_URL?.trim().replace(/\/$/, "") || req.nextUrl.origin;
  return NextResponse.json(await appStatus(origin), { headers: { "Cache-Control": "no-store" } });
}
