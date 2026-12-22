#!/usr/bin/env node
// Pulls open hackathons from the platforms, keeps only brand-backed ones,
// and merges them into data/hackathons.json.
//
//   node scripts/scrape.mjs            update data/hackathons.json
//   node scripts/scrape.mjs --dry-run  print what would change, write nothing
//
// Entries that came from an import file are never overwritten by a scraper.

import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { FORMAT, validateHackathon } from "../assets/js/schema.js";
import { judge } from "./prestige.mjs";
import { fetchDevpost } from "./sources/devpost.mjs";
import { fetchUnstop } from "./sources/unstop.mjs";
import { fetchDevfolio } from "./sources/devfolio.mjs";
import { fetchMlh } from "./sources/mlh.mjs";
import { fetchKaggle } from "./sources/kaggle.mjs";
import { fetchZindi } from "./sources/zindi.mjs";
import { fetchEthglobal } from "./sources/ethglobal.mjs";

const DATA = new URL("../data/hackathons.json", import.meta.url);
const DRY = process.argv.includes("--dry-run");
const KEEP_ENDED_DAYS = 30;

const SOURCES = [
  ["devpost", fetchDevpost],
  ["unstop", fetchUnstop],
  ["devfolio", fetchDevfolio],
  ["mlh", fetchMlh],
  ["kaggle", fetchKaggle],
  ["zindi", fetchZindi],
  ["ethglobal", fetchEthglobal],
];

const UA = "HackHub/1.0 (personal hackathon list)";

async function request(url, { method = "GET", headers = {}, body, as = "json" } = {}, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, {
        method,
        headers: { "user-agent": UA, accept: as === "json" ? "application/json" : "text/html", ...headers },
        body,
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return as === "json" ? await res.json() : await res.text();
    } catch (err) {
      if (i >= tries) throw new Error(`${url}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
}
const fetchJson = (url, headers) => request(url, { headers });
const fetchText = (url) => request(url, { as: "text" });
const postJson = (url, data) => request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });

/** "nebius" or "ACME LABS" read better as "Nebius" and "Acme Labs". */
function tidyName(name) {
  const s = String(name || "").trim();
  if (!s || !/[a-z]/i.test(s)) return s;
  if (s !== s.toLowerCase() && s !== s.toUpperCase()) return s;
  if (s === s.toUpperCase() && s.length <= 5) return s; // IBM, AWS, ISRO
  return s.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
}

const today = new Date().toISOString().slice(0, 10);

function prizeLine(p) {
  if (!p?.amount) return "no cash prize listed";
  return `${p.currency} ${p.amount.toLocaleString("en-US")} in prizes`;
}

async function main() {
  const existing = JSON.parse(readFileSync(DATA, "utf8"));
  const kept = new Map();
  for (const raw of existing.hackathons || []) {
    const { ok, item } = validateHackathon(raw);
    if (ok) kept.set(item.id, item);
  }

  const report = [];
  let anySucceeded = false;
  const failed = [];

  for (const [name, fetchSource] of SOURCES) {
    let raw;
    try {
      raw = await fetchSource({ fetchJson, fetchText, postJson });
      if (raw === null) {
        report.push(`${name}: skipped, not set up`);
        continue;
      }
      // These always have something open, so an empty answer means the page changed.
      // ETHGlobal can honestly have no event coming up.
      if (!raw.length && name !== "ethglobal") throw new Error("it returned nothing");
      anySucceeded = true;
    } catch (err) {
      failed.push(name);
      report.push(`${name}: failed, ${err.message}`);
      continue;
    }

    let added = 0;
    let updated = 0;
    let dropped = 0;
    for (const listed of raw) {
      const h = { ...listed, organizer: tidyName(listed.organizer) };
      const verdict = judge(h);
      if (!verdict) {
        dropped++;
        continue;
      }
      const { ok, item, errors } = validateHackathon({
        ...h,
        tier: verdict.tier,
        backers: verdict.backers,
        tier_reason: `${h.organizer} on ${h.platform}, matched ${verdict.matched.join(", ")}; ${prizeLine(h.prize)}`,
        checked_at: today,
        added_by: `scraper:${name}`,
      });
      if (!ok) {
        report.push(`${name}: skipped "${h.title}": ${errors.join("; ")}`);
        continue;
      }
      const before = kept.get(item.id);
      // A hand-checked import knows more than a listing page: leave it alone.
      if (before && !String(before.added_by || "").startsWith("scraper:")) continue;
      if (before) updated++;
      else added++;
      kept.set(item.id, item);
    }
    report.push(`${name}: ${raw.length} listed, ${added} new, ${updated} refreshed, ${dropped} dropped as not brand-backed`);
  }

  // Scraped entries that ended a while ago are just noise now.
  const cutoff = new Date(Date.now() - KEEP_ENDED_DAYS * 86400000).toISOString().slice(0, 10);
  let pruned = 0;
  for (const [id, h] of kept) {
    const last = h.end_date || h.registration_deadline || h.start_date;
    if (String(h.added_by || "").startsWith("scraper:") && last && last < cutoff) {
      kept.delete(id);
      pruned++;
    }
  }
  if (pruned) report.push(`pruned ${pruned} scraped hackathons that ended before ${cutoff}`);

  const hackathons = [...kept.values()].sort((a, b) =>
    (a.registration_deadline || a.end_date || "").localeCompare(b.registration_deadline || b.end_date || "") || a.id.localeCompare(b.id),
  );
  const next = { format: FORMAT, generated_at: new Date().toISOString(), hackathons };

  console.log(report.join("\n"));
  // The workflow saves what did work, then fails the run so a broken source gets noticed.
  if (failed.length && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `failed=${failed.join(", ")}\n`);
  console.log(`total: ${hackathons.length}`);

  if (!anySucceeded) {
    console.error("Every source failed; leaving the data file as it was.");
    process.exit(1);
  }
  if (DRY) return;

  // Only rewrite the file when the list itself changed, so the timestamp alone never makes a commit.
  const strip = (d) => JSON.stringify(d.hackathons.map(({ checked_at, ...h }) => h));
  if (strip(next) === strip({ hackathons: [...(existing.hackathons || [])].map((r) => validateHackathon(r).item).filter(Boolean) })) {
    console.log("No changes.");
    return;
  }
  writeFileSync(DATA, JSON.stringify(next, null, 2) + "\n");
  console.log("Wrote data/hackathons.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
