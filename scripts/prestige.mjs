// Decides whether an organiser is a name worth keeping, using data/brands.json.

import { readFileSync } from "node:fs";

const brands = JSON.parse(readFileSync(new URL("../data/brands.json", import.meta.url), "utf8"));

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordRe = (name) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(name)}($|[^\\p{L}\\p{N}])`, "iu");

const lists = {
  flagship: brands.flagship.map((n) => [n, wordRe(n)]),
  major: brands.major.map((n) => [n, wordRe(n)]),
  institutions: brands.institutions.map((n) => [n, wordRe(n)]),
};
const notTheBrand = brands.not_the_brand.map(wordRe);
// Well-known hackathons by name (HackMIT, ETHIndia): the event itself is the name people know.
const events = (brands.events || []).map((n) => [n, wordRe(n)]);

function find(list, text) {
  return list.filter(([, re]) => re.test(text)).map(([n]) => n);
}

// Rough rates, only to compare a prize with the thresholds in brands.json.
const TO_USD = { USD: 1, INR: 1 / 85, EUR: 1.08, GBP: 1.27, CAD: 0.73, AUD: 0.66 };
const prizeUsd = (prize) => (prize?.amount ? prize.amount * (TO_USD[prize.currency] ?? 1) : 0);

/**
 * Judge a hackathon from its organiser, title and prize.
 * Returns null to drop it, or { tier, backers, matched }.
 */
export function judge({ organizer, title, prize }) {
  const org = String(organizer || "");
  const name = String(title || "");
  const usd = prizeUsd(prize);

  // "AWS Student Builder Group" or "IBM User Group" is a club, not the company.
  if (notTheBrand.some((re) => re.test(org))) return null;

  const byOrg = (list) => find(list, org);
  // A brand named only in the title ("Cloud9 x JetBrains") needs real prize money behind it.
  const byTitle = (list) => (usd >= brands.rules.title_only_min_prize_usd ? find(list, name) : []);

  const flagship = [...new Set([...byOrg(lists.flagship), ...byTitle(lists.flagship)])];
  if (flagship.length) return { tier: "flagship", backers: [org, ...flagship], matched: flagship };

  const major = [...new Set([...byOrg(lists.major), ...byTitle(lists.major)])];
  if (major.length) return { tier: "major", backers: [org, ...major], matched: major };

  const known = find(events, name);
  if (known.length) return { tier: "major", backers: [org], matched: known };

  // A top institution's own contests only count with a real cash prize.
  const institutions = byOrg(lists.institutions);
  if (institutions.length && usd >= brands.rules.institution_min_prize_usd) {
    return { tier: "major", backers: [org], matched: institutions };
  }
  return null;
}
