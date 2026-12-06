import { test } from "node:test";
import assert from "node:assert/strict";
import { useTempCwd, fakeServer, clearProviderEnv } from "./helpers";
import { canonicalizeUrl, findUrls, hostTier } from "../lib/research/urls";
import { assertPublicUrl, BlockedUrlError } from "../lib/research/fetch";
import { parseHtml, parseJsonLd, parseAppJson, relevantSections } from "../lib/research/page";
import { webSearch } from "../lib/research/search";
import { scoreResult, titleSimilarity } from "../lib/research/resolve";

test("canonicalizeUrl removes tracking and folds Devpost subpages", () => {
  assert.equal(
    canonicalizeUrl("https://www.Example.com/hack/?utm_source=ig&b=2&a=1#top"),
    "https://example.com/hack?a=1&b=2"
  );
  assert.equal(canonicalizeUrl("https://codegeist2026.devpost.com/details/dates"), "https://codegeist2026.devpost.com/");
  assert.equal(canonicalizeUrl("lu.ma/abc"), "https://luma.com/abc");
  assert.equal(canonicalizeUrl("javascript:alert(1)"), null);
});

test("findUrls pulls links out of pasted post text", () => {
  const urls = findUrls("Register now 👉 https://devfolio.co/hackx?utm_source=li. Also see unstop.com/hackathons/abc, thanks!");
  assert.deepEqual(urls, ["https://devfolio.co/hackx?utm_source=li", "https://unstop.com/hackathons/abc"]);
});

test("hostTier prefers platforms over social posts", () => {
  assert.equal(hostTier("https://x.devpost.com/"), 3);
  assert.equal(hostTier("https://www.instagram.com/p/abc"), 0);
  assert.equal(hostTier("https://hackthenorth.com"), 2);
});

test("SSRF guard blocks local and private addresses", async () => {
  delete process.env.HV_ALLOW_PRIVATE_FETCH;
  for (const u of ["http://localhost:3000", "http://127.0.0.1/", "http://10.0.0.5/", "http://192.168.1.1/", "http://[::1]/", "http://169.254.169.254/latest", "file:///etc/passwd", "http://user:pw@example.com"]) {
    await assert.rejects(() => assertPublicUrl(u), BlockedUrlError, u);
  }
});

test("JSON-LD and embedded app JSON events are extracted", () => {
  const html = `<html><head><title>X</title>
  <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Event","name":"Hack X","startDate":"2027-01-10T09:00:00+05:30","endDate":"2027-01-11T18:00:00+05:30","location":{"@type":"Place","name":"IIT Madras"},"eventAttendanceMode":"https://schema.org/OfflineEventAttendanceMode"}]}</script>
  <script data-page="app" type="application/json">{"props":{"upcomingEvents":[{"name":"Hack Cats","startsAt":"2026-12-04T22:00:00Z","endsAt":"2026-12-06T17:00:00Z","formatLabel":"In Person","websiteUrl":"https://hackkstate.tech/"}]}}</script>
  </head><body></body></html>`;
  const ld = parseJsonLd(html);
  assert.equal(ld.length, 1);
  assert.equal(ld[0].name, "Hack X");
  assert.equal(ld[0].location, "IIT Madras");
  assert.equal(ld[0].mode, "OfflineEventAttendanceMode");
  const app = parseAppJson(html);
  assert.equal(app[0].name, "Hack Cats");
  assert.equal(app[0].endDate, "2026-12-06T17:00:00Z");
  assert.equal(app[0].url, "https://hackkstate.tech/");
});

test("relevantSections keeps dates buried deep in long pages", () => {
  const filler = Array.from({ length: 400 }, (_, i) => `Sponsor paragraph number ${i} about cloud credits and swag.`).join("\n");
  const text = `Welcome to Hack X\n${filler}\nRegistration closes on 12 January 2027, 11:59 PM IST\n${filler}`;
  const rel = relevantSections(text, 4000);
  assert.match(rel, /Registration closes on 12 January 2027/);
  assert.ok(rel.length <= 4000);
});

test("parseHtml finds title, description and useful links", () => {
  const page = parseHtml(
    `<html><head><meta property="og:title" content="Hack &amp; Build"><meta name="description" content="48h"></head>
     <body><a href="/register">Register now</a><a href="https://discord.gg/x">Discord</a><a href="/about">About</a></body></html>`,
    "https://hb.dev/",
    "https://hb.dev/"
  );
  assert.equal(page.title, "Hack & Build");
  assert.equal(page.description, "48h");
  assert.deepEqual(page.links.map((l) => l.url), ["https://hb.dev/register", "https://discord.gg/x"]);
});

test("search waterfall skips a failing engine and uses the next", async () => {
  useTempCwd();
  clearProviderEnv();
  const tavily = await fakeServer(() => ({ status: 432, body: { detail: "usage limit exceeded" } }));
  const serper = await fakeServer(() => ({
    status: 200,
    body: { organic: [{ link: "https://hackx.devpost.com/", title: "Hack X", snippet: "Jan 2027" }] },
  }));
  try {
    process.env.TAVILY_API_KEY = "t";
    process.env.TAVILY_BASE_URL = tavily.url;
    process.env.SERPER_API_KEY = "s";
    process.env.SERPER_BASE_URL = serper.url;
    const out = await webSearch("hack x");
    assert.equal(out.provider, "serper");
    assert.equal(out.results[0].url, "https://hackx.devpost.com/");
    assert.match(out.attempts[0], /search:tavily#0: server/);
  } finally {
    await tavily.close();
    await serper.close();
  }
});

test("scoring prefers this year's official page over old pages and posts", () => {
  const wanted = { title: "Hack the Mountains 6.0", year: 2027 };
  const official = scoreResult({ url: "https://hackthemountains-6.devfolio.co/", title: "Hack the Mountains 6.0 | Devfolio", snippet: "Jan 2027" }, wanted);
  const old = scoreResult({ url: "https://hackthemountains-5.devfolio.co/", title: "Hack the Mountains 5.0", snippet: "Hackathon 2025" }, wanted);
  const post = scoreResult({ url: "https://www.instagram.com/p/xyz", title: "Hack the Mountains 6.0 is here!", snippet: "2027" }, wanted);
  assert.ok(official > old, `${official} > ${old}`);
  assert.ok(official > post, `${official} > ${post}`);
  assert.ok(titleSimilarity("Hack the North", "https://hackthenorth.com") > 0.9);
});

test("Devpost submission periods parse, including year wrap", async () => {
  const { parseDevpostPeriod } = await import("../lib/research/devpost");
  assert.deepEqual(parseDevpostPeriod("Oct 27 - Dec 22, 2026"), { start: "2026-10-27", end: "2026-12-22" });
  assert.deepEqual(parseDevpostPeriod("Dec 01 - Jan 15, 2027"), { start: "2026-12-01", end: "2027-01-15" });
  assert.deepEqual(parseDevpostPeriod("Nov 01 - 03, 2026"), { start: "2026-11-01", end: "2026-11-03" });
  assert.deepEqual(parseDevpostPeriod("Dec 30, 2026 - Jan 02, 2027"), { start: "2026-12-30", end: "2027-01-02" });
  assert.equal(parseDevpostPeriod("TBD"), null);
});
