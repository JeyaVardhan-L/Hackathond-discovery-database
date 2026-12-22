// The parts of the scrapers that break quietly: dates, prizes and who gets listed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseRange, parsePrize } from "../scripts/sources/devpost.mjs";
import { prize as kagglePrize } from "../scripts/sources/kaggle.mjs";
import { prize as zindiPrize } from "../scripts/sources/zindi.mjs";
import { parseEvents } from "../scripts/sources/ethglobal.mjs";
import { season } from "../scripts/sources/mlh.mjs";
import { judge } from "../scripts/prestige.mjs";
import { validateHackathon, parseImportText } from "../assets/js/schema.js";

test("Devpost date ranges, including one that crosses a year", () => {
  assert.deepEqual(parseRange("Dec 20 - 27, 2026"), ["2026-12-20", "2026-12-27"]);
  assert.deepEqual(parseRange("Dec 20 - Jan 05, 2027"), ["2026-12-20", "2027-01-05"]);
  assert.deepEqual(parseRange("soon"), [null, null]);
});

test("prizes from each way they are written", () => {
  assert.equal(parsePrize("₹ <span>5,00,000</span>").amount, 500000);
  assert.equal(kagglePrize("50,000 Usd").amount, 50000);
  assert.equal(kagglePrize("Knowledge"), null);
  assert.deepEqual([zindiPrize("€25 000 EUR").amount, zindiPrize("€25 000 EUR").currency], [25000, "EUR"]);
});

test("ETHGlobal events come out of the streamed page data", () => {
  const chunk = JSON.stringify('1a:{"events":[{"name":"A ] tricky \\" name","type":"hackathon"}]}');
  assert.equal(parseEvents(`self.__next_f.push([1,${chunk}])`)[0].type, "hackathon");
});

test("the MLH season starts in July", () => {
  assert.equal(season(new Date("2026-12-22")), 2027);
  assert.equal(season(new Date("2027-03-01")), 2027);
});

test("big names get in, clubs borrowing them do not", () => {
  assert.equal(judge({ organizer: "Google", title: "x" }).tier, "flagship");
  assert.equal(judge({ organizer: "Some College Coding Club", title: "Hack Night" }), null);
  assert.equal(judge({ organizer: "AWS Student Builder Group", title: "x" }), null);
});

test("every entry in the database is valid", () => {
  const data = JSON.parse(readFileSync(new URL("../data/hackathons.json", import.meta.url), "utf8"));
  for (const h of data.hackathons) assert.deepEqual(validateHackathon(h).errors, [], h.title);
});

test("an import file wrapped in a code fence still reads, and a script link is refused", () => {
  const out = parseImportText('```json\n{"hackathons":[{"title":"t","url":"javascript:alert(1)"}]}\n```');
  assert.equal(out.ok, true);
  assert.equal(out.results[0].ok, false);
});
