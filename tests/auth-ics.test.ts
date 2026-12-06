import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import {
  createSessionValue,
  icsToken,
  isPublicPath,
  safeNextPath,
  verifyBearer,
  verifyCron,
  verifyIcsToken,
  verifySessionValue,
} from "../lib/auth";
import { proxy } from "../proxy";
import { buildCalendar, escapeText, foldLine } from "../lib/ics";
import type { Hackathon } from "../lib/types";

function withEnv(env: Record<string, string | undefined>, fn: () => void) {
  const keys = ["APP_PASSWORD", "APP_TOKEN", "AUTH_SECRET", "ICS_TOKEN", "CRON_SECRET"];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) delete process.env[k];
  Object.assign(process.env, env);
  try {
    fn();
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

test("sessions: valid, expired and tampered cookies", () =>
  withEnv({ APP_PASSWORD: "hunter2" }, () => {
    const v = createSessionValue();
    assert.equal(verifySessionValue(v), true);
    assert.equal(verifySessionValue(v, Date.now() + 61 * 86_400_000), false, "expired");
    const [exp, sig] = v.split(".");
    assert.equal(verifySessionValue(`${Number(exp) + 1}.${sig}`), false, "tampered expiry");
    assert.equal(verifySessionValue("garbage"), false);
    assert.equal(verifySessionValue(undefined), false);
  }));

test("bearer, cron and ics tokens", () =>
  withEnv({ APP_PASSWORD: "pw", APP_TOKEN: "tok", CRON_SECRET: "cron" }, () => {
    assert.equal(verifyBearer("Bearer tok"), true);
    assert.equal(verifyBearer("Bearer nope"), false);
    assert.equal(verifyBearer(null), false);
    assert.equal(verifyCron("Bearer cron"), true);
    assert.equal(verifyCron("Bearer tok"), false);
    const t = icsToken()!;
    assert.ok(t.length >= 16);
    assert.equal(verifyIcsToken(t), true);
    assert.equal(verifyIcsToken("x"), false);
    assert.equal(verifyIcsToken(null), false);
  }));

test("open mode when nothing is configured", () =>
  withEnv({}, () => {
    assert.equal(verifyIcsToken(null), true);
    assert.equal(verifyCron(null), true);
    const res = proxy(new NextRequest("http://localhost/api/hackathons"));
    assert.equal(res.headers.get("x-middleware-next"), "1");
  }));

test("proxy: redirects pages, 401s APIs, lets public paths and sessions through", () =>
  withEnv({ APP_PASSWORD: "pw", APP_TOKEN: "tok" }, () => {
    let res = proxy(new NextRequest("http://localhost/?view=inbox"));
    assert.equal(res.status, 307);
    assert.equal(res.headers.get("location"), "http://localhost/login?next=%2F%3Fview%3Dinbox");

    res = proxy(new NextRequest("http://localhost/api/hackathons"));
    assert.equal(res.status, 401);
    res = proxy(new NextRequest("http://localhost/share", { method: "POST" }));
    assert.equal(res.status, 401);

    for (const p of ["/login", "/api/telegram", "/api/calendar.ics", "/manifest.webmanifest", "/icon-192.png"]) {
      assert.ok(isPublicPath(p), p);
    }
    assert.equal(isPublicPath("/api/capture"), false);

    res = proxy(
      new NextRequest("http://localhost/api/capture", { headers: { cookie: `hv_session=${createSessionValue()}` } })
    );
    assert.equal(res.headers.get("x-middleware-next"), "1");
    res = proxy(new NextRequest("http://localhost/api/capture", { headers: { authorization: "Bearer tok" } }));
    assert.equal(res.headers.get("x-middleware-next"), "1");
  }));

test("login redirects stay inside the app", () => {
  assert.equal(safeNextPath("/?view=inbox"), "/?view=inbox");
  assert.equal(safeNextPath("//evil.com"), "/");
  assert.equal(safeNextPath("https://evil.com"), "/");
  assert.equal(safeNextPath("/\\evil.com"), "/");
  assert.equal(safeNextPath(undefined), "/");
});

test("ics: escaping, folding, all-day events and deadline alarms", () => {
  assert.equal(escapeText("a,b;c\\d\ne"), "a\\,b\\;c\\\\d\\ne");
  const long = "DESCRIPTION:" + "é".repeat(80);
  for (const line of foldLine(long).split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75);
  assert.equal(foldLine(long).split("\r\n").map((l, i) => (i ? l.slice(1) : l)).join(""), long);

  const h: Hackathon = {
    id: "h1",
    title: "Hack, Nova",
    organizer: "x",
    summary: "",
    mode: "Online",
    color: "#fff",
    links: [{ label: "site", url: "https://nova.dev" }],
    createdAt: "2026-01-01T00:00:00Z",
    events: [
      { id: "r", label: "Registration closes", type: "registration_deadline", startDate: "2027-02-10", time: "23:59", timezone: "IST" },
      { id: "d", label: "Hacking", type: "hackathon_date", startDate: "2027-02-20", endDate: "2027-02-21" },
    ],
  };
  const archived = { ...h, id: "h2", status: "archived" as const };
  const ics = buildCalendar([h, archived], { now: new Date("2026-12-06T00:00:00Z") });
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 2, "archived hackathons are left out");
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20270220"));
  assert.ok(ics.includes("DTEND;VALUE=DATE:20270222"), "DTEND is exclusive");
  assert.ok(ics.includes("SUMMARY:Reg: Hack\\, Nova – Registration closes 23:59 IST"));
  assert.equal(ics.match(/BEGIN:VALARM/g)?.length, 2, "two reminders, only for the deadline");
  assert.ok(ics.includes("URL:https://nova.dev"));
});
