import { test } from "node:test";
import assert from "node:assert/strict";
import { useTempCwd, fakeServer, chatReply, clearProviderEnv } from "./helpers";
import { aiJson, extractJson, NoProviderError } from "../lib/ai/router";
import { providersFor } from "../lib/ai/providers";
import { quotaSnapshot } from "../lib/quota";

const validate = (v: unknown) =>
  v && typeof v === "object" && typeof (v as { title?: unknown }).title === "string" ? (v as { title: string }) : null;

test("extractJson handles fences and chatter", () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('Sure! Here it is: {"a":{"b":"}"}} hope that helps'), { a: { b: "}" } });
  assert.throws(() => extractJson("no json here"));
});

test("router fails over from a rate-limited provider and remembers the cooldown", async () => {
  useTempCwd();
  clearProviderEnv();
  const groq = await fakeServer(() => ({
    status: 429,
    body: { error: { message: "Rate limit reached: requests per day (RPD) limit" } },
  }));
  const mistral = await fakeServer(() => ({ status: 200, body: chatReply('```json\n{"title":"Hack X"}\n```') }));
  try {
    process.env.GROQ_API_KEY = "k1";
    process.env.GROQ_BASE_URL = groq.url;
    process.env.MISTRAL_API_KEY = "k2";
    process.env.MISTRAL_BASE_URL = mistral.url;

    assert.deepEqual(
      providersFor("text").map((p) => p.id),
      ["groq", "mistral"]
    );

    const r1 = await aiJson({ task: "text", prompt: "x", validate });
    assert.equal(r1.value.title, "Hack X");
    assert.equal(r1.provider, "mistral");
    assert.equal(groq.hits.length, 1);

    // Groq is now on a daily cooldown, so it is skipped without a request.
    const r2 = await aiJson({ task: "text", prompt: "x", validate });
    assert.equal(r2.provider, "mistral");
    assert.equal(groq.hits.length, 1);
    assert.match(r2.attempts[0], /groq#0: skipped/);

    const snap = await quotaSnapshot();
    assert.equal(snap.used["mistral#0"], 2);
    assert.ok(snap.cooldownUntil["groq#0"] > Date.now() + 60_000);
  } finally {
    await groq.close();
    await mistral.close();
  }
});

test("router rotates keys of the same provider", async () => {
  useTempCwd();
  clearProviderEnv();
  const srv = await fakeServer((req) =>
    req.headers.authorization === "Bearer bad"
      ? { status: 401, body: { error: "invalid key" } }
      : { status: 200, body: chatReply('{"title":"ok"}') }
  );
  try {
    process.env.GROQ_API_KEYS = "bad,good";
    process.env.GROQ_BASE_URL = srv.url;
    const r = await aiJson({ task: "text", prompt: "x", validate });
    assert.equal(r.value.title, "ok");
    assert.match(r.attempts[0], /groq#0: auth/);
    assert.match(r.attempts[1], /groq#1: ok/);
  } finally {
    await srv.close();
  }
});

test("bad output moves to the next provider; no providers gives a clear error", async () => {
  useTempCwd();
  clearProviderEnv();
  await assert.rejects(() => aiJson({ task: "text", prompt: "x", validate }), NoProviderError);

  const junk = await fakeServer(() => ({ status: 200, body: chatReply("I cannot help with that.") }));
  const good = await fakeServer(() => ({ status: 200, body: chatReply('{"title":"y"}') }));
  try {
    process.env.GROQ_API_KEY = "a";
    process.env.GROQ_BASE_URL = junk.url;
    process.env.CEREBRAS_API_KEY = "b";
    process.env.CEREBRAS_BASE_URL = good.url;
    const r = await aiJson({ task: "text", prompt: "x", validate });
    assert.equal(r.provider, "cerebras");
    // vision: neither groq (no vision model set) nor cerebras can see images
    await assert.rejects(() => aiJson({ task: "vision", prompt: "x", validate }), NoProviderError);
  } finally {
    await junk.close();
    await good.close();
  }
});
