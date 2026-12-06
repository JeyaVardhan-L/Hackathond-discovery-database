import { format, parseISO } from "date-fns";
import { readHackathons } from "./db";
import { agendaItems } from "./agenda";
import { kvGet, kvSet } from "./store";
import { intake } from "./pipeline/intake";
import { processCapture } from "./pipeline/captures";
import { EVENT_TYPE_META } from "./utils";

/**
 * Free Telegram bot: forward a post, a link or a screenshot to your bot and it
 * lands in the Inbox. Reminders come back through the same chat.
 *
 * TELEGRAM_BOT_TOKEN  from @BotFather
 * TELEGRAM_CHAT_ID    your chat id (send /start to the bot to see it)
 * TELEGRAM_WEBHOOK_SECRET  set this to use a webhook (Vercel); without it the
 *                     app polls Telegram from the background scheduler/cron.
 */

export interface TgMessage {
  message_id: number;
  chat: { id: number };
  text?: string;
  caption?: string;
  photo?: { file_id: string; file_size?: number; width: number; height: number }[];
  document?: { file_id: string; mime_type?: string; file_size?: number };
  entities?: { type: string; offset: number; length: number; url?: string }[];
  caption_entities?: { type: string; offset: number; length: number; url?: string }[];
}

export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  channel_post?: TgMessage;
}

export const telegramConfigured = () => Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
export const telegramMode = (): "webhook" | "poll" =>
  process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ? "webhook" : "poll";

const base = () => process.env.TELEGRAM_API_BASE?.trim() || "https://api.telegram.org";
const token = () => process.env.TELEGRAM_BOT_TOKEN!.trim();

export async function tg<T = unknown>(method: string, body: object = {}, timeoutMs = 15_000): Promise<T> {
  const res = await fetch(`${base()}/bot${token()}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description ?? res.status}`);
  return data.result as T;
}

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function sendMessage(text: string, chatId: string | number | undefined = process.env.TELEGRAM_CHAT_ID) {
  if (!telegramConfigured() || !chatId) return false;
  await tg("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true });
  return true;
}

async function downloadFile(fileId: string): Promise<Buffer | null> {
  const file = await tg<{ file_path?: string; file_size?: number }>("getFile", { file_id: fileId });
  if (!file.file_path || (file.file_size ?? 0) > 8 * 1024 * 1024) return null;
  const res = await fetch(`${base()}/file/bot${token()}/${file.file_path}`, { signal: AbortSignal.timeout(20_000) });
  return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
}

/** Links hidden behind text ("Register here") count too. */
function hiddenLinks(m: TgMessage): string[] {
  return [...(m.entities ?? []), ...(m.caption_entities ?? [])]
    .filter((e) => e.type === "text_link" && e.url)
    .map((e) => e.url!);
}

function isAllowed(chatId: number): boolean {
  const allowed = process.env.TELEGRAM_CHAT_ID?.trim();
  return Boolean(allowed) && allowed!.split(",").map((s) => s.trim()).includes(String(chatId));
}

async function upcomingText(): Promise<string> {
  const today = format(new Date(), "yyyy-MM-dd");
  const items = agendaItems(await readHackathons(), today).filter((i) => i.bucket !== "later").slice(0, 15);
  if (!items.length) return "Nothing in the next 7 days. 🎉";
  return items
    .map((i) => {
      const when = i.bucket === "overdue" ? "⚠️ missed" : i.daysUntil === 0 ? "today" : format(parseISO(i.date), "EEE d MMM");
      return `• <b>${escapeHtml(i.hackathon.title)}</b> — ${escapeHtml(i.event.label)} (${EVENT_TYPE_META[i.event.type].shortLabel}, ${when})`;
    })
    .join("\n");
}

/** Research a capture and report back in the chat. */
async function processAndReport(captureId: string, chatId: number) {
  const c = await processCapture(captureId);
  if (!c) return;
  const app = process.env.APP_URL?.replace(/\/$/, "");
  const link = app ? `\n${app}/?view=inbox` : "";
  if (c.status === "ready") {
    const n = c.draft?.events.length ?? 0;
    await sendMessage(`✅ <b>${escapeHtml(c.draft?.title ?? "Hackathon")}</b>: ${n} date${n === 1 ? "" : "s"} found. Review it in your Inbox.${link}`, chatId);
  } else if (c.status === "needs_choice") {
    await sendMessage(`🤔 Several pages match. Pick the official one in your Inbox.${link}`, chatId);
  } else if (c.status === "failed") {
    await sendMessage(`❌ Could not read that: ${escapeHtml(c.error ?? "unknown error")}`, chatId);
  }
}

/**
 * Handle one update. Returns work to finish later (research), so the webhook
 * can answer Telegram quickly.
 */
export async function handleUpdate(update: TgUpdate): Promise<(() => Promise<void>) | null> {
  const m = update.message ?? update.channel_post;
  if (!m) return null;
  const text = (m.text ?? m.caption ?? "").trim();

  if (/^\/start\b/.test(text) || /^\/id\b/.test(text)) {
    const allowed = isAllowed(m.chat.id);
    await sendMessage(
      allowed
        ? "HackVault is connected. Send me a hackathon post, link, name or screenshot.\n/upcoming — next 7 days"
        : `Your chat id is <code>${m.chat.id}</code>.\nSet TELEGRAM_CHAT_ID=${m.chat.id} in HackVault, then send /start again.`,
      m.chat.id
    );
    return null;
  }
  if (!isAllowed(m.chat.id)) return null; // ignore strangers silently

  if (/^\/(upcoming|week|agenda)\b/.test(text)) {
    await sendMessage(await upcomingText(), m.chat.id);
    return null;
  }
  if (/^\/help\b/.test(text)) {
    await sendMessage("Send a post, link, hackathon name or screenshot and I'll research it.\n/upcoming — next 7 days", m.chat.id);
    return null;
  }

  const images: Buffer[] = [];
  if (m.photo?.length) {
    const biggest = [...m.photo].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    const buf = await downloadFile(biggest.file_id);
    if (buf) images.push(buf);
  } else if (m.document?.mime_type?.startsWith("image/")) {
    const buf = await downloadFile(m.document.file_id);
    if (buf) images.push(buf);
  }
  const extra = hiddenLinks(m).filter((u) => !text.includes(u));
  const fullText = [text, ...extra].filter(Boolean).join("\n");
  if (!fullText && images.length === 0) return null;

  try {
    const capture = await intake({ text: fullText || undefined, images, source: "telegram" }, { schedule: false });
    await sendMessage("📥 Got it, researching…", m.chat.id);
    return () => processAndReport(capture.id, m.chat.id);
  } catch (err) {
    await sendMessage(`❌ ${escapeHtml((err as Error).message)}`, m.chat.id);
    return null;
  }
}

const OFFSET_KEY = "telegram:offset";

/** Poll mode: fetch new messages (used by the scheduler / cron). */
export async function pollTelegram(): Promise<number> {
  if (!telegramConfigured() || telegramMode() !== "poll") return 0;
  const offset = (await kvGet<number>(OFFSET_KEY)) ?? 0;
  const updates = await tg<TgUpdate[]>("getUpdates", { offset, timeout: 0, allowed_updates: ["message", "channel_post"] });
  let handled = 0;
  for (const u of updates) {
    // Advance first so a message that crashes us is not retried forever.
    await kvSet(OFFSET_KEY, u.update_id + 1);
    try {
      const later = await handleUpdate(u);
      if (later) await later();
      handled++;
    } catch (err) {
      console.error("telegram update failed:", err);
    }
  }
  return handled;
}

/** Point Telegram at this deployment (webhook mode). */
export async function setWebhook(appUrl: string) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!secret) throw new Error("Set TELEGRAM_WEBHOOK_SECRET first");
  await tg("setWebhook", {
    url: `${appUrl.replace(/\/$/, "")}/api/telegram`,
    secret_token: secret,
    allowed_updates: ["message", "channel_post"],
  });
}
