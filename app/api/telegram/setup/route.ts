import { NextRequest, NextResponse } from "next/server";
import { setWebhook, telegramConfigured } from "@/lib/telegram";

/** Signed-in only (proxy): register this deployment as the bot's webhook. */
export async function POST(req: NextRequest) {
  if (!telegramConfigured()) return NextResponse.json({ error: "Set TELEGRAM_BOT_TOKEN first" }, { status: 400 });
  try {
    const appUrl = process.env.APP_URL?.trim() || req.nextUrl.origin;
    if (!appUrl.startsWith("https://")) {
      return NextResponse.json({ error: "Telegram webhooks need an https URL; locally the app polls instead." }, { status: 400 });
    }
    await setWebhook(appUrl);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
