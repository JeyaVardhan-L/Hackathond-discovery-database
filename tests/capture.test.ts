import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { inTempCwd, fakeServer, chatReply, clearProviderEnv } from "./helpers";
import { intake } from "../lib/pipeline/intake";
import { processCapture, listInboxCaptures, needsWork } from "../lib/pipeline/captures";
import { getCapture, readHackathons, saveHackathon } from "../lib/db";
import { PATCH } from "../app/api/capture/[id]/route";
import type { Hackathon } from "../lib/types";

const PAGE = `<html><head><title>Orbit Hacks</title></head><body>
<h1>Orbit Hacks 2027</h1><p>Applications close 5 March 2027.</p><p>Hack days: 12-13 March 2027, online.</p>
</body></html>`;

const SYNTH = JSON.stringify({
  title: "Orbit Hacks 2027",
  organizer: "Orbit",
  summary: "Online hackathon.",
  mode: "Online",
  links: [],
  events: [
    { label: "Applications close", type: "registration_deadline", startDate: "2027-03-05", evidence: "Applications close 5 March 2027", source: "page" },
    { label: "Hack days", type: "hackathon_date", startDate: "2027-03-12", endDate: "2027-03-13", evidence: "Hack days: 12-13 March 2027", source: "page" },
  ],
});

async function setup() {
  inTempCwd();
  clearProviderEnv();
  process.env.HV_ALLOW_PRIVATE_FETCH = "1";
  const site = await fakeServer(() => ({ status: 200, body: PAGE, type: "text/html" }));
  let aiCalls = 0;
  const ai = await fakeServer(() => {
    aiCalls++;
    return { status: 200, body: chatReply(SYNTH) };
  });
  process.env.GROQ_API_KEY = "test";
  process.env.GROQ_BASE_URL = ai.url;
  return {
    pageUrl: `${site.url}/orbit`,
    aiCalls: () => aiCalls,
    close: async () => {
      await site.close();
      await ai.close();
    },
  };
}

const patch = (id: string, body: object) =>
  PATCH(new NextRequest(`http://localhost/api/capture/${id}`, { method: "PATCH", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id }),
  });

test("a link becomes a ready capture; concurrent workers process it once", async () => {
  const env = await setup();
  try {
    const cap = await intake({ url: env.pageUrl, source: "web" }, { schedule: false });
    // Two workers race (e.g. after() and the cron); only one may run the pipeline.
    const [a, b] = await Promise.all([processCapture(cap.id), processCapture(cap.id)]);
    const final = await getCapture(cap.id);
    assert.equal(final?.status, "ready");
    assert.equal(final?.attempts, 1);
    assert.equal(final?.draft?.title, "Orbit Hacks 2027");
    assert.ok([a?.status, b?.status].includes("ready"));
    assert.equal(env.aiCalls(), 1);
    assert.equal(needsWork(final!), false);
    assert.equal((await listInboxCaptures()).length, 1);
  } finally {
    await env.close();
  }
});

test("accept saves a hackathon; accept again is refused; merge keeps your notes", async () => {
  const env = await setup();
  try {
    const cap = await intake({ url: env.pageUrl, source: "web" }, { processNow: true });
    const draft = (await getCapture(cap.id))!.draft!;
    const hackathon = {
      title: draft.title,
      organizer: draft.organizer,
      summary: draft.summary,
      mode: draft.mode,
      color: "#FFDE00",
      links: draft.links,
      // Shaped like the review dialog sends them: ids, no nulls.
      events: draft.events.map((e, i) => ({
        id: `e${i}`,
        label: e.label,
        type: e.type,
        startDate: e.startDate,
        endDate: e.endDate ?? "",
        evidence: e.evidence ?? undefined,
        confidence: e.confidence ?? undefined,
      })),
    };

    let res = await patch(cap.id, { action: "accept", hackathon });
    assert.equal(res.status, 200);
    const saved = (await res.json()).hackathon as Hackathon;
    assert.equal(saved.status, "interested");
    assert.equal((await getCapture(cap.id))?.status, "done");
    assert.equal((await readHackathons()).length, 1);

    res = await patch(cap.id, { action: "accept", hackathon });
    assert.equal(res.status, 409);

    // A second capture of the same event merges into the existing record.
    await saveHackathon({ ...saved, notes: "team: me + Ana", status: "registered" });
    const cap2 = await intake({ url: env.pageUrl, source: "web" }, { processNow: true });
    res = await patch(cap2.id, {
      action: "accept",
      mergeIntoId: saved.id,
      hackathon: { ...hackathon, summary: "Updated summary" },
    });
    const body = await res.json();
    assert.equal(body.merged, true);
    const all = await readHackathons();
    assert.equal(all.length, 1);
    assert.equal(all[0].summary, "Updated summary");
    assert.equal(all[0].notes, "team: me + Ana");
    assert.equal(all[0].status, "registered");
  } finally {
    await env.close();
  }
});

test("choose re-runs with the picked page; bad actions are rejected", async () => {
  const env = await setup();
  try {
    const cap = await intake({ text: "some hackathon", source: "web" }, { schedule: false });
    let res = await patch(cap.id, { action: "choose", url: "javascript:alert(1)" });
    assert.equal(res.status, 400);
    res = await patch(cap.id, { action: "nope" });
    assert.equal(res.status, 400);
    res = await patch(cap.id, { action: "choose", url: env.pageUrl });
    assert.equal(res.status, 200);
    assert.equal((await getCapture(cap.id))?.chosenUrl, env.pageUrl);
    await processCapture(cap.id); // no-op if the scheduled run already claimed it
    for (let i = 0; i < 50 && (await getCapture(cap.id))?.status !== "ready"; i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal((await getCapture(cap.id))?.status, "ready");
  } finally {
    await env.close();
  }
});

test("intake rejects empty input and non-images", async () => {
  inTempCwd();
  await assert.rejects(() => intake({ source: "web" }), /screenshot, a link or a hackathon name/);
  await assert.rejects(() => intake({ images: [Buffer.from("<svg></svg>")], source: "web" }));
});
