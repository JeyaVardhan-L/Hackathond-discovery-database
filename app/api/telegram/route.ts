import { after, NextRequest, NextResponse } from "next/server";
import { safeEqual } from "@/lib/auth";
import { handleUpdate, telegramConfigured, type TgUpdate } from "@/lib/telegram";

export const maxDuration = 60;

/** Telegram webhook. Telegram signs each call with the secret we registered. */
export async function POST(req: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!telegramConfigured() || !secret) return NextResponse.json({ error: "Telegram webhook not configured" }, { status: 503 });
  const got = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!safeEqual(got, secret)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const later = await handleUpdate((await req.json()) as TgUpdate);
    if (later) after(() => later().catch((err) => console.error("telegram follow-up failed:", err)));
  } catch (err) {
    // Always 200 so Telegram does not retry the same message forever.
    console.error("telegram webhook error:", err);
  }
  return NextResponse.json({ ok: true });
}
