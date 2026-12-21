// Where the hackathons come from: data/hackathons.json in the repo, plus anything
// imported in this browser. Imported items win over the repo copy when ids match.

import { FORMAT, validateHackathon } from "./schema.js";

const KEY_IMPORTED = "hackhub.imported.v1";

let siteItems = [];
let siteGeneratedAt = null;
let loadError = null;

function readLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export async function load() {
  loadError = null;
  try {
    const res = await fetch("data/hackathons.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(`The server answered ${res.status}`);
    const data = await res.json();
    siteGeneratedAt = data.generated_at || null;
    siteItems = (data.hackathons || [])
      .map((raw) => validateHackathon(raw).item)
      .filter(Boolean);
  } catch (err) {
    loadError = err;
    siteItems = [];
  }
}

export function getLoadError() {
  return loadError;
}

export function getSiteGeneratedAt() {
  return siteGeneratedAt;
}

export function getImported() {
  return readLocal(KEY_IMPORTED, []);
}

/** Every hackathon, imported ones replacing repo ones with the same id. */
export function all() {
  const byId = new Map();
  for (const h of siteItems) byId.set(h.id, { ...h, origin: "site" });
  for (const h of getImported()) byId.set(h.id, { ...h, origin: "local" });
  return [...byId.values()];
}

export function byId(id) {
  return all().find((h) => h.id === id) || null;
}

/** Sort an import into new, changed and unchanged, without saving anything. */
export function previewImport(items) {
  const existing = new Map(all().map((h) => [h.id, h]));
  return items.map((item) => {
    const before = existing.get(item.id);
    if (!before) return { item, change: "new" };
    const { origin, ...rest } = before;
    const same = JSON.stringify({ ...rest, added_by: null, checked_at: null }) === JSON.stringify({ ...item, added_by: null, checked_at: null });
    return { item, change: same ? "same" : "updated" };
  });
}

export function saveImported(items) {
  const byIdMap = new Map(getImported().map((h) => [h.id, h]));
  for (const item of items) byIdMap.set(item.id, item);
  writeLocal(KEY_IMPORTED, [...byIdMap.values()]);
}

export function removeImported(id) {
  writeLocal(KEY_IMPORTED, getImported().filter((h) => h.id !== id));
}

export function clearImported() {
  localStorage.removeItem(KEY_IMPORTED);
}

/** The whole database as a file to commit back to data/hackathons.json. */
export function exportDatabase() {
  const hackathons = all()
    .map(({ origin, ...h }) => h)
    .sort((a, b) => (a.end_date || a.registration_deadline || "").localeCompare(b.end_date || b.registration_deadline || ""));
  return {
    format: FORMAT,
    generated_at: new Date().toISOString(),
    hackathons,
  };
}

export function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- dates ----

/** Today as YYYY-MM-DD in the visitor's own time zone. */
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** A stored timestamp as YYYY-MM-DD in the visitor's own time zone. */
export function localDay(isoTime) {
  const d = new Date(isoTime);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatDate(iso, withYear = true) {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  // Non-breaking spaces keep a date on one line in narrow table cells.
  return withYear ? `${d}\u00a0${MONTHS.at(m - 1)}\u00a0${y}` : `${d}\u00a0${MONTHS.at(m - 1)}`;
}

export function formatRange(start, end) {
  if (start && end) {
    if (start === end) return formatDate(start);
    const sameYear = start.slice(0, 4) === end.slice(0, 4);
    return `${formatDate(start, !sameYear)} to ${formatDate(end)}`;
  }
  return formatDate(start || end) || "Dates not published";
}

/**
 * Where a hackathon stands today:
 * open (can still register), running (registration closed, event on), upcoming, ended.
 */
export function status(h, now = today()) {
  const end = h.end_date || h.registration_deadline || h.start_date;
  if (end && end < now) return "ended";
  if (h.registration_deadline && h.registration_deadline < now) return "running";
  if (h.start_date && h.start_date > now && !h.registration_deadline) return "upcoming";
  return "open";
}

export function formatPrize(prize) {
  if (!prize) return null;
  if (prize.amount && prize.currency) {
    const locale = prize.currency === "INR" ? "en-IN" : "en-US";
    try {
      return new Intl.NumberFormat(locale, { style: "currency", currency: prize.currency, maximumFractionDigits: 0 }).format(prize.amount);
    } catch {
      return `${prize.currency} ${prize.amount}`;
    }
  }
  return prize.text;
}
