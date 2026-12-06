import { test } from "node:test";
import assert from "node:assert/strict";
import { useTempCwd, fakeServer, chatReply, clearProviderEnv } from "./helpers";
import { runPipeline } from "../lib/pipeline/run";
import { quoteFound, parsePrizeValue, findDuplicate } from "../lib/pipeline/verify";
import type { Hackathon } from "../lib/types";

const PAGE = `<html><head><title>Hack Nova 2027</title>
<meta name="description" content="A 36-hour student hackathon in Bengaluru.">
<script type="application/ld+json">{"@type":"Event","name":"Hack Nova 2027","startDate":"2027-02-20","endDate":"2027-02-21","location":{"name":"Bengaluru"}}</script>
</head><body><h1>Hack Nova 2027</h1>
<p>Registrations close on 10 February 2027, 11:59 PM IST.</p>
<p>Hacking: 20-21 February 2027 at Bengaluru.</p>
<p>Prize pool: ₹5,00,000</p>
<a href="https://discord.gg/hacknova">Join Discord</a>
</body></html>`;

async function setup(llm: (body: string) => string) {
  useTempCwd();
  clearProviderEnv();
  process.env.HV_ALLOW_PRIVATE_FETCH = "1";
  const site = await fakeServer((req) =>
    req.url === "/hack-nova"
      ? { status: 200, body: PAGE, type: "text/html" }
      : { status: 404, body: "nope", type: "text/plain" }
  );
  const devpost = await fakeServer((req) =>
    /search=hack(%20|\+)nova/i.test(req.url ?? "")
      ? { status: 200, body: { hackathons: [{ id: 1, title: "Hack Nova 2027", url: `${site.url}/hack-nova`, submission_period_dates: "Feb 20 - 21, 2027" }] } }
      : { status: 200, body: { hackathons: [] } }
  );
  const ai = await fakeServer((_req, body) => ({ status: 200, body: chatReply(llm(body)) }));
  process.env.DEVPOST_API_BASE = devpost.url;
  process.env.GROQ_API_KEY = "test";
  process.env.GROQ_BASE_URL = ai.url;
  return { site, devpost, ai, close: async () => { await site.close(); await devpost.close(); await ai.close(); } };
}

const SYNTH = JSON.stringify({
  title: "Hack Nova 2027",
  organizer: "Nova Club",
  summary: "36-hour student hackathon.",
  mode: "Offline",
  prizePool: "₹5,00,000",
  location: "Bengaluru",
  eligibility: "Students",
  links: [
    { label: "Discord", url: "https://discord.gg/hacknova" },
    { label: "Made up", url: "https://totally-invented-site.com/register" },
  ],
  events: [
    { label: "Registration closes", type: "registration_deadline", startDate: "2027-02-10", time: "23:59", timezone: "IST", evidence: "Registrations close on 10 February 2027, 11:59 PM IST", source: "page" },
    { label: "Hacking", type: "hackathon_date", startDate: "2027-02-20", endDate: "2027-02-21", evidence: "Hacking: 20-21 February 2027", source: "page" },
    { label: "Results", type: "other", startDate: "2027-03-01", evidence: "Winners announced March 1", source: "inferred" },
    { label: "Bad", type: "other", startDate: "2027-02-31", evidence: "x", source: "inferred" },
  ],
});

test("a hackathon name becomes a verified draft (Devpost lookup + page + AI)", async () => {
  const env = await setup(() => SYNTH);
  try {
    const r = await runPipeline({ text: "Hack Nova" });
    assert.equal(r.kind, "ready");
    if (r.kind !== "ready") return;
    const d = r.draft;
    assert.equal(d.title, "Hack Nova 2027");
    assert.equal(d.webResearched, true);
    assert.equal(d.prizeValue, 500000);
    const byLabel = Object.fromEntries(d.events.map((e) => [e.label, e]));
    assert.equal(byLabel["Registration closes"].confidence, "high");
    assert.equal(byLabel["Registration closes"].time, "23:59");
    assert.equal(byLabel["Results"].confidence, "low"); // not in any source
    assert.equal(byLabel["Bad"], undefined); // Feb 31 dropped
    const urls = d.links.map((l) => l.url);
    assert.ok(urls.includes("https://discord.gg/hacknova"));
    assert.ok(!urls.some((u) => u.includes("totally-invented")), "invented link must be dropped");
    assert.ok(d.warnings!.some((w) => /Could not verify "Results"/.test(w)));
    assert.ok(d.warnings!.some((w) => /not a real date/.test(w)));
  } finally {
    await env.close();
  }
});

test("a pasted link skips search; no AI quota falls back to structured data", async () => {
  const env = await setup(() => SYNTH);
  try {
    delete process.env.GROQ_API_KEY; // no AI at all
    const r = await runPipeline({ text: `check this out ${env.site.url}/hack-nova` });
    assert.equal(r.kind, "ready");
    if (r.kind !== "ready") return;
    assert.equal(r.draft.provider, "structured-data");
    assert.equal(r.draft.events[0].startDate, "2027-02-20");
    assert.equal(r.draft.events[0].endDate, "2027-02-21");
    assert.equal(r.draft.events[0].confidence, "high");
    assert.equal(env.devpost.hits.length, 0, "no search needed for a link");
  } finally {
    await env.close();
  }
});

test("an ambiguous name asks the user to choose", async () => {
  const env = await setup(() => SYNTH);
  const dp = await fakeServer(() => ({
    status: 200,
    body: {
      hackathons: [
        { id: 1, title: "Hack Orion", url: "https://orion-a.devpost.com/" },
        { id: 2, title: "Hack Orion", url: "https://orion-b.devpost.com/" },
      ],
    },
  }));
  try {
    process.env.DEVPOST_API_BASE = dp.url;
    const r = await runPipeline({ text: "Hack Orion" });
    assert.equal(r.kind, "needs_choice");
    if (r.kind === "needs_choice") assert.equal(r.candidates.length, 2);
  } finally {
    await dp.close();
    await env.close();
  }
});

test("quoteFound tolerates OCR noise but not different numbers", () => {
  const hay = "REGISTRATIONS  CLOSE: 10th Feb, 2027 | 11:59 PM (IST)";
  assert.ok(quoteFound("Registrations close 10th Feb 2027 11:59 PM IST", hay));
  assert.ok(!quoteFound("Registrations close 12th Feb 2027", hay));
});

test("prize parsing and duplicate detection", () => {
  assert.equal(parsePrizeValue("$120,000 in prizes"), 120000);
  assert.equal(parsePrizeValue("₹5 lakh"), 500000);
  assert.equal(parsePrizeValue("Swag"), undefined);
  const saved = [
    { id: "a", title: "Hack Nova 2027", canonicalUrl: "https://hacknova.dev", links: [], events: [{ startDate: "2027-02-20" }] },
  ] as unknown as Hackathon[];
  assert.equal(findDuplicate({ title: "Something else", canonicalUrl: "https://www.hacknova.dev/?utm_source=x", events: [] }, saved)?.id, "a");
  assert.equal(findDuplicate({ title: "HACK NOVA", events: [{ startDate: "2027-02-10" }] }, saved)?.id, "a");
  assert.equal(findDuplicate({ title: "Hack Nova", events: [{ startDate: "2026-02-10" }] }, saved), null, "last year's edition is not a duplicate");
});
