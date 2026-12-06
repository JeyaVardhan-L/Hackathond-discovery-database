import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { inTempCwd, fakeServer, clearProviderEnv } from "./helpers";
import { dueReminders, reminderText, sendDueReminders } from "../lib/reminders";
import { diffEvents, refreshCandidates } from "../lib/refresh";
import { parseMlhPage, refreshDiscover, listDiscovered } from "../lib/discover";
import { handleUpdate, pollTelegram } from "../lib/telegram";
import { listCaptures, saveHackathon } from "../lib/db";
import { GET as cronGET } from "../app/api/cron/route";
import { POST as telegramPOST } from "../app/api/telegram/route";
import type { Hackathon, HackathonEvent } from "../lib/types";

const ev = (id: string, type: HackathonEvent["type"], startDate: string, endDate?: string): HackathonEvent => ({
  id,
  label: `${type} ${id}`,
  type,
  startDate,
  endDate,
});
const hack = (id: string, events: HackathonEvent[], extra: Partial<Hackathon> = {}): Hackathon => ({
  id,
  title: `Hack ${id}`,
  organizer: "x",
  summary: "",
  mode: "Online",
  color: "#fff",
  links: [],
  events,
  createdAt: "2026-01-01T00:00:00Z",
  ...extra,
});

test("reminders: 3 days, 1 day, on the day; skip what you already did", () => {
  const list = [
    hack("a", [ev("r", "registration_deadline", "2026-12-09")]),
    hack("b", [ev("r", "registration_deadline", "2026-12-07")], { status: "registered" }),
    hack("c", [ev("s", "submission", "2026-12-07")], { status: "building" }),
    hack("d", [ev("h", "hackathon_date", "2026-12-06")]), // only interested → no nudge
    hack("e", [ev("h", "hackathon_date", "2026-12-06")], { status: "team_formed" }),
    hack("f", [ev("r", "registration_deadline", "2026-12-08")]), // 2 days: not a reminder day
  ];
  const due = dueReminders(list, "2026-12-06");
  assert.deepEqual(
    due.map((r) => `${r.hackathon.id}:${r.daysLeft}`),
    ["e:0", "c:1", "a:3"]
  );
  assert.match(reminderText(due), /Hack e.*TODAY/);
});

test("refresh: candidates and date diffs", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  const list = [
    hack("fresh", [ev("1", "other", "2027-01-01")], { canonicalUrl: "https://a.dev", lastFetchedAt: "2026-12-06T08:00:00Z" }),
    hack("stale", [ev("1", "other", "2027-01-01")], { canonicalUrl: "https://b.dev", lastFetchedAt: "2026-12-01T00:00:00Z" }),
    hack("never", [ev("1", "other", "2027-01-01")], { canonicalUrl: "https://c.dev" }),
    hack("ended", [ev("1", "other", "2026-11-01")], { canonicalUrl: "https://d.dev" }),
    hack("nourl", [ev("1", "other", "2027-01-01")]),
  ];
  assert.deepEqual(
    refreshCandidates(list, "2026-12-06", now).map((h) => h.id),
    ["never", "stale"]
  );
  const before = [ev("1", "registration_deadline", "2027-01-10"), ev("2", "hackathon_date", "2027-01-20", "2027-01-21")];
  assert.equal(diffEvents(before, [ev("x", "registration_deadline", "2027-01-10"), ev("y", "hackathon_date", "2027-01-20", "2027-01-21")]), null);
  const changed = diffEvents(before, [ev("x", "registration_deadline", "2027-01-15"), before[1]]);
  assert.match(changed!, /New\/changed: .*2027-01-15/);
  assert.match(changed!, /No longer listed: .*2027-01-10/);
});

test("MLH page parser finds upcomingEvents in embedded page data", () => {
  const data = {
    component: "Events",
    props: {
      upcomingEvents: [{ name: "HackX", startsAt: "2027-01-10T00:00:00Z", endsAt: "2027-01-12T00:00:00Z", formatLabel: "In-Person", websiteUrl: "https://hackx.dev" }],
      pastEvents: [],
    },
  };
  const html = `<html><script data-page="app" type="application/json">${JSON.stringify(data)}</script></html>`;
  assert.equal(parseMlhPage(html)[0].name, "HackX");
  const attr = `<div id="app" data-page="${JSON.stringify(data).replace(/"/g, "&quot;")}"></div>`;
  assert.equal(parseMlhPage(attr).length, 1);
  assert.deepEqual(parseMlhPage("<html></html>"), []);
});

test("discover: Devpost listing is stored, refreshed at most every 12h", async () => {
  inTempCwd();
  clearProviderEnv();
  const devpost = await fakeServer(() => ({
    status: 200,
    body: {
      hackathons: [
        { id: 1, title: "Open One", url: "https://open-one.devpost.com/", submission_period_dates: "Jan 05 - 20, 2099", displayed_location: { location: "Online" }, themes: [{ name: "AI" }], prize_amount: "$<span>5,000</span>" },
        { id: 2, title: "Secret", url: "https://secret.devpost.com/", invite_only: true },
      ],
    },
  }));
  process.env.DEVPOST_API_BASE = devpost.url;
  process.env.MLH_EVENTS_URL = `${devpost.url}/mlh`; // not an MLH page → no events
  process.env.HV_ALLOW_PRIVATE_FETCH = "1";
  try {
    const r = await refreshDiscover({ force: true });
    const items = await listDiscovered();
    const one = items.find((d) => d.title === "Open One");
    assert.ok(one, JSON.stringify(r));
    assert.equal(one!.startsAt, "2099-01-05");
    assert.equal(one!.mode, "Online");
    assert.equal(one!.prize, "$5,000");
    assert.ok(!items.some((d) => d.title === "Secret"), "invite-only hidden");
    assert.equal((await refreshDiscover()).skipped, true);
  } finally {
    delete process.env.DEVPOST_API_BASE;
    delete process.env.MLH_EVENTS_URL;
    await devpost.close();
  }
});

async function telegramEnv() {
  inTempCwd();
  clearProviderEnv();
  const sent: { chat_id: number | string; text: string }[] = [];
  let updates: unknown[] = [];
  const api = await fakeServer((req, body) => {
    const method = req.url!.split("/").pop();
    if (method === "sendMessage") {
      sent.push(JSON.parse(body));
      return { status: 200, body: { ok: true, result: {} } };
    }
    if (method === "getUpdates") {
      const offset = JSON.parse(body).offset ?? 0;
      return { status: 200, body: { ok: true, result: (updates as { update_id: number }[]).filter((u) => u.update_id >= offset) } };
    }
    return { status: 200, body: { ok: true, result: true } };
  });
  process.env.TELEGRAM_API_BASE = api.url;
  process.env.TELEGRAM_BOT_TOKEN = "123:abc";
  process.env.TELEGRAM_CHAT_ID = "42";
  return {
    sent,
    setUpdates: (u: unknown[]) => (updates = u),
    close: async () => {
      for (const k of ["TELEGRAM_API_BASE", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "TELEGRAM_WEBHOOK_SECRET"]) delete process.env[k];
      await api.close();
    },
  };
}

const msg = (chatId: number, text: string, id = 1) => ({ update_id: id, message: { message_id: id, chat: { id: chatId }, text } });

test("telegram: strangers are ignored, /start shows the chat id, posts become captures", async () => {
  const env = await telegramEnv();
  try {
    await handleUpdate(msg(7, "/start"));
    assert.match(env.sent[0].text, /chat id is <code>7<\/code>/);
    assert.equal(await handleUpdate(msg(7, "Some hackathon https://x.dev")), null);
    assert.equal((await listCaptures()).length, 0, "a stranger cannot add captures");

    const later = await handleUpdate(msg(42, "Check out Nova Hack https://nova.dev/hack"));
    assert.ok(later, "research is deferred so the webhook can answer quickly");
    const caps = await listCaptures();
    assert.equal(caps.length, 1);
    assert.equal(caps[0].source, "telegram");
    assert.match(env.sent.at(-1)!.text, /Got it/);
  } finally {
    await env.close();
  }
});

test("telegram polling advances the offset and replies to /upcoming", async () => {
  const env = await telegramEnv();
  try {
    await saveHackathon(hack("z", [{ ...ev("r", "registration_deadline", new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)) }]));
    env.setUpdates([msg(42, "/upcoming", 10)]);
    assert.equal(await pollTelegram(), 1);
    assert.match(env.sent.at(-1)!.text, /Hack z/);
    assert.equal(await pollTelegram(), 0, "same update is not handled twice");
  } finally {
    await env.close();
  }
});

test("reminders are sent once per day per deadline", async () => {
  const env = await telegramEnv();
  try {
    await saveHackathon(hack("r1", [ev("r", "registration_deadline", "2026-12-07")]));
    assert.equal(await sendDueReminders("2026-12-06"), 1);
    assert.equal(await sendDueReminders("2026-12-06"), 0);
    assert.match(env.sent[0].text, /tomorrow/);
  } finally {
    await env.close();
  }
});

test("webhook needs the secret; cron needs CRON_SECRET once auth is on", async () => {
  const env = await telegramEnv();
  process.env.TELEGRAM_WEBHOOK_SECRET = "hook-secret";
  process.env.APP_PASSWORD = "pw";
  process.env.CRON_SECRET = "cron-secret";
  try {
    const post = (secret: string) =>
      telegramPOST(
        new NextRequest("http://localhost/api/telegram", {
          method: "POST",
          headers: { "x-telegram-bot-api-secret-token": secret },
          body: JSON.stringify(msg(42, "/help")),
        })
      );
    assert.equal((await post("wrong")).status, 403);
    assert.equal((await post("hook-secret")).status, 200);

    assert.equal((await cronGET(new NextRequest("http://localhost/api/cron"))).status, 401);
    const res = await cronGET(
      new NextRequest("http://localhost/api/cron?jobs=reminders,captures", { headers: { authorization: "Bearer cron-secret" } })
    );
    assert.equal(res.status, 200);
    const { report } = await res.json();
    assert.deepEqual(Object.keys(report).sort(), ["captures", "reminders"]);
    assert.ok(report.reminders.ok);
  } finally {
    delete process.env.APP_PASSWORD;
    delete process.env.CRON_SECRET;
    await env.close();
  }
});
