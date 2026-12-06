import { test } from "node:test";
import assert from "node:assert/strict";
import { inTempCwd, clearProviderEnv } from "./helpers";
import { appStatus } from "../lib/status";
import { recordFailure, recordUse } from "../lib/quota";

test("settings status shows usage and cooldowns but never keys", async () => {
  inTempCwd();
  clearProviderEnv();
  process.env.GROQ_API_KEYS = "gsk_secret_one,gsk_secret_two";
  process.env.TAVILY_API_KEY = "tvly-secret";
  try {
    await recordUse("groq#0");
    await recordUse("groq#1");
    await recordFailure("groq#0", "rate_daily", "limit reached");
    await recordFailure("groq#1", "rate_daily", "limit reached");
    const s = await appStatus("http://localhost:3000");
    const json = JSON.stringify(s);
    assert.ok(!json.includes("secret"), "no key material in the response");
    const groq = s.ai.find((a) => a.id === "groq")!;
    assert.equal(groq.keys, 2);
    assert.equal(groq.usedToday, 2);
    assert.equal(groq.limitToday, 1800);
    assert.ok(groq.coolingUntil! > Date.now(), "both keys resting → provider resting");
    assert.equal(s.ai.find((a) => a.id === "gemini")!.configured, false);
    assert.equal(s.search.find((x) => x.id === "tavily")!.configured, true);
    assert.equal(s.storage, "files");
    assert.equal(s.calendarUrl, "http://localhost:3000/api/calendar.ics");
  } finally {
    delete process.env.GROQ_API_KEYS;
    delete process.env.TAVILY_API_KEY;
  }
});
