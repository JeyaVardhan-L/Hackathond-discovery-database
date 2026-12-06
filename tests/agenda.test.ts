import { test } from "node:test";
import assert from "node:assert/strict";
import { agendaItems, applyFilters, DEFAULT_FILTERS, findConflicts } from "../lib/agenda";
import type { Hackathon, HackathonEvent } from "../lib/types";

let n = 0;
const ev = (type: HackathonEvent["type"], startDate: string, endDate?: string): HackathonEvent => ({
  id: `e${n++}`,
  label: type,
  type,
  startDate,
  endDate,
});
const hack = (id: string, events: HackathonEvent[], extra: Partial<Hackathon> = {}): Hackathon => ({
  id,
  title: id,
  organizer: "x",
  summary: "",
  mode: "Online",
  color: "#fff",
  links: [],
  events,
  createdAt: "2026-01-01T00:00:00Z",
  ...extra,
});

const TODAY = "2026-12-06";

test("agenda buckets: missed, today, ongoing, this week, later", () => {
  const items = agendaItems(
    [
      hack("missed-reg", [ev("registration_deadline", "2026-12-03")]),
      hack("registered-ok", [ev("registration_deadline", "2026-12-03")], { status: "registered" }),
      hack("old", [ev("registration_deadline", "2026-11-01")]),
      hack("today", [ev("submission", "2026-12-06")]),
      hack("ongoing", [ev("hackathon_date", "2026-12-05", "2026-12-07")]),
      hack("week", [ev("hackathon_date", "2026-12-10")]),
      hack("later", [ev("other", "2027-01-20")]),
      hack("archived", [ev("other", "2026-12-08")], { status: "archived" }),
    ],
    TODAY
  );
  const by = Object.fromEntries(items.map((i) => [i.hackathon.id, i]));
  assert.equal(by["missed-reg"].bucket, "overdue");
  assert.equal(by["registered-ok"], undefined, "you registered, so the past deadline is not a miss");
  assert.equal(by["old"], undefined);
  assert.equal(by["today"].bucket, "today");
  assert.equal(by["ongoing"].bucket, "today");
  assert.equal(by["ongoing"].ongoing, true);
  assert.equal(by["ongoing"].date, "2026-12-07");
  assert.equal(by["week"].bucket, "week");
  assert.equal(by["week"].daysUntil, 4);
  assert.equal(by["later"].bucket, "later");
  assert.equal(by["archived"], undefined);
  assert.deepEqual(
    items.map((i) => i.bucket),
    ["overdue", "today", "today", "week", "later"]
  );
});

test("conflicts only between hackathons you are committed to", () => {
  const a = hack("a", [ev("hackathon_date", "2027-01-10", "2027-01-12")], { status: "registered" });
  const b = hack("b", [ev("hackathon_date", "2027-01-12", "2027-01-14")], { status: "building" });
  const c = hack("c", [ev("hackathon_date", "2027-01-11")]); // only interested
  const d = hack("d", [ev("hackathon_date", "2027-01-13")], { status: "team_formed" });
  const out = findConflicts([a, b, c, d]);
  const pairs = out.map((x) => [x.a.id, x.b.id].sort().join("+")).sort();
  assert.deepEqual(pairs, ["a+b", "b+d"]);
  assert.equal(out.find((x) => x.a.id === "a")!.from, "2027-01-12");
});

test("filters: archived hidden by default, search, mode, hide ended", () => {
  const list = [
    hack("AI Sprint", [ev("hackathon_date", "2027-02-01")], { themes: ["ai"] }),
    hack("Old Jam", [ev("hackathon_date", "2026-10-01")], { mode: "Offline" }),
    hack("Gone", [ev("hackathon_date", "2027-02-01")], { status: "archived" }),
  ];
  const ids = (f = DEFAULT_FILTERS) => applyFilters(list, f, TODAY).map((h) => h.id);
  assert.deepEqual(ids(), ["AI Sprint", "Old Jam"]);
  assert.deepEqual(ids({ ...DEFAULT_FILTERS, statuses: ["archived"] }), ["Gone"]);
  assert.deepEqual(ids({ ...DEFAULT_FILTERS, query: "AI" }), ["AI Sprint"]);
  assert.deepEqual(ids({ ...DEFAULT_FILTERS, modes: ["Offline"] }), ["Old Jam"]);
  assert.deepEqual(ids({ ...DEFAULT_FILTERS, hideEnded: true }), ["AI Sprint"]);
});
