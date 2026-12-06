import { differenceInCalendarDays, parseISO } from "date-fns";
import { readHackathons } from "./db";
import { kvGet, kvUpdate } from "./store";
import { escapeHtml, sendMessage, telegramConfigured } from "./telegram";
import type { Hackathon, HackathonEvent, HackathonStatus } from "./types";

/** Remind this many days before (0 = on the day). */
export const REMIND_DAYS = [3, 1, 0];

export interface Reminder {
  key: string;
  hackathon: Hackathon;
  event: HackathonEvent;
  daysLeft: number;
}

const DONE_BEFORE: Partial<Record<HackathonEvent["type"], HackathonStatus[]>> = {
  // No need to remind about registration once you registered.
  registration_deadline: ["registered", "team_formed", "building", "submitted", "result", "archived"],
  submission: ["submitted", "result", "archived"],
};

/** Deadlines and start days that need a nudge today. */
export function dueReminders(hackathons: Hackathon[], todayStr: string): Reminder[] {
  const today = parseISO(todayStr);
  const out: Reminder[] = [];
  for (const h of hackathons) {
    const status = h.status ?? "interested";
    if (status === "archived") continue;
    for (const e of h.events) {
      if (e.type === "other") continue;
      if (DONE_BEFORE[e.type]?.includes(status)) continue;
      // Hacking days: only remind people who are actually taking part.
      if (e.type === "hackathon_date" && status === "interested") continue;
      const daysLeft = differenceInCalendarDays(parseISO(e.startDate), today);
      if (!REMIND_DAYS.includes(daysLeft)) continue;
      out.push({ key: `${h.id}:${e.id}:${e.startDate}:${daysLeft}`, hackathon: h, event: e, daysLeft });
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

export function reminderText(rs: Reminder[]): string {
  const when = (d: number) => (d === 0 ? "TODAY" : d === 1 ? "tomorrow" : `in ${d} days`);
  return [
    "⏰ <b>HackVault reminders</b>",
    ...rs.map(
      (r) =>
        `• <b>${escapeHtml(r.hackathon.title)}</b>: ${escapeHtml(r.event.label)} ${when(r.daysLeft)}` +
        (r.event.time ? ` at ${r.event.time}${r.event.timezone ? ` ${escapeHtml(r.event.timezone)}` : ""}` : "")
    ),
  ].join("\n");
}

const SENT_KEY = "reminders:sent";

/** Send today's reminders once (via Telegram). */
export async function sendDueReminders(todayStr: string): Promise<number> {
  if (!telegramConfigured() || !process.env.TELEGRAM_CHAT_ID) return 0;
  const sent = new Set((await kvGet<string[]>(SENT_KEY)) ?? []);
  const due = dueReminders(await readHackathons(), todayStr).filter((r) => !sent.has(r.key));
  if (!due.length) return 0;
  await sendMessage(reminderText(due));
  await kvUpdate<string[]>(SENT_KEY, (cur) => [...(cur ?? []), ...due.map((r) => r.key)].slice(-500));
  return due.length;
}
