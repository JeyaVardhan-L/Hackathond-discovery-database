// The hackathon file format ("hackhub/1"), shared by the site and the scrapers.
// instruction.md describes the same rules for the LLM that writes import files.

export const FORMAT = "hackhub/1";
export const TIERS = ["flagship", "major"];
export const MODES = ["online", "in-person", "hybrid"];

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function slugify(text) {
  return String(text)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** A stable id: the title plus the year the event ends, so two editions never collide. */
export function idFor(h) {
  const year = (h.end_date || h.start_date || h.registration_deadline || "").slice(0, 4);
  const title = String(h.title || "");
  return slugify(title.includes(year) || !year ? title : `${title} ${year}`);
}

function isValidDate(s) {
  if (!DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function isUrl(s) {
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

const text = (v) => (typeof v === "string" ? v.trim() : "");
const textOrNull = (v) => text(v) || null;

/**
 * Check one hackathon and return a clean copy.
 * Returns { ok, errors, item } where item is only set when ok is true.
 */
export function validateHackathon(raw) {
  const errors = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, errors: ["Not an object"], item: null };
  }

  const title = text(raw.title);
  if (!title) errors.push("Missing title");

  const url = text(raw.url);
  if (!url) errors.push("Missing url");
  else if (!isUrl(url)) errors.push(`url is not a web address: ${url}`);

  const organizer = text(raw.organizer);
  if (!organizer) errors.push("Missing organizer");

  const backers = Array.isArray(raw.backers) ? raw.backers.map(text).filter(Boolean) : [];
  if (!backers.length) errors.push("backers needs at least one name");

  const tier = text(raw.tier).toLowerCase();
  if (!TIERS.includes(tier)) errors.push(`tier must be "flagship" or "major", got "${raw.tier ?? ""}"`);

  const tierReason = text(raw.tier_reason);
  if (!tierReason) errors.push("Missing tier_reason");

  const mode = text(raw.mode).toLowerCase().replace(/\s+/g, "-");
  if (!MODES.includes(mode)) errors.push(`mode must be online, in-person or hybrid, got "${raw.mode ?? ""}"`);

  const dates = {};
  for (const key of ["registration_deadline", "start_date", "end_date"]) {
    const v = raw[key];
    if (v === null || v === undefined || v === "") dates[key] = null;
    else if (typeof v === "string" && isValidDate(v.trim())) dates[key] = v.trim();
    else errors.push(`${key} must be YYYY-MM-DD or null, got "${v}"`);
  }
  if (!dates.registration_deadline && !dates.start_date && !dates.end_date) {
    errors.push("Needs at least one of registration_deadline, start_date, end_date");
  }
  if (dates.start_date && dates.end_date && dates.start_date > dates.end_date) {
    errors.push("start_date is after end_date");
  }

  let prize = null;
  if (raw.prize && typeof raw.prize === "object") {
    const amount = typeof raw.prize.amount === "number" ? raw.prize.amount : Number(String(raw.prize.amount ?? "").replace(/[^\d.]/g, ""));
    const currency = text(raw.prize.currency).toUpperCase();
    if (raw.prize.amount !== null && raw.prize.amount !== undefined && !Number.isFinite(amount)) {
      errors.push("prize.amount must be a number");
    }
    if (currency && !/^[A-Z]{3}$/.test(currency)) errors.push(`prize.currency must be a 3-letter code, got "${currency}"`);
    prize = {
      amount: Number.isFinite(amount) && amount > 0 ? amount : null,
      currency: currency || null,
      text: textOrNull(raw.prize.text),
    };
    if (!prize.amount && !prize.text) prize = null;
  }

  let teamSize = null;
  if (raw.team_size && typeof raw.team_size === "object") {
    const min = Number(raw.team_size.min);
    const max = Number(raw.team_size.max);
    teamSize = {
      min: Number.isInteger(min) && min > 0 ? min : null,
      max: Number.isInteger(max) && max > 0 ? max : null,
    };
    if (!teamSize.min && !teamSize.max) teamSize = null;
  }

  const sources = Array.isArray(raw.sources) ? raw.sources.map(text).filter(isUrl) : [];
  if (!sources.length) errors.push("sources needs at least one web address");

  const checkedAt = text(raw.checked_at);
  if (checkedAt && !isValidDate(checkedAt)) errors.push(`checked_at must be YYYY-MM-DD, got "${checkedAt}"`);

  if (errors.length) return { ok: false, errors, item: null };

  const item = {
    title,
    url,
    organizer,
    backers: [...new Set(backers)],
    tier,
    tier_reason: tierReason,
    platform: textOrNull(raw.platform),
    mode,
    location: textOrNull(raw.location) || (mode === "online" ? "Online" : null),
    ...dates,
    prize,
    themes: Array.isArray(raw.themes) ? [...new Set(raw.themes.map(text).filter(Boolean))].slice(0, 6) : [],
    eligibility: textOrNull(raw.eligibility),
    team_size: teamSize,
    summary: textOrNull(raw.summary),
    sources: [...new Set(sources)],
    checked_at: checkedAt || null,
    added_by: textOrNull(raw.added_by),
  };
  item.id = idFor(item);
  return { ok: true, errors: [], item };
}

/** Pull the JSON out of whatever the LLM gave back: a bare object, an array, or text wrapped in a code fence. */
export function parseImportText(input) {
  let body = String(input).replace(/^\uFEFF/, "").trim();
  const fence = body.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) body = fence[1].trim();
  if (!body.startsWith("{") && !body.startsWith("[")) {
    const start = body.search(/[[{]/);
    if (start > -1) body = body.slice(start);
  }

  let data;
  try {
    data = JSON.parse(body);
  } catch (err) {
    return { ok: false, error: `This is not valid JSON (${err.message}).`, results: [], rejected: [] };
  }

  const list = Array.isArray(data) ? data : data && Array.isArray(data.hackathons) ? data.hackathons : null;
  if (!list) {
    return { ok: false, error: 'Expected an object with a "hackathons" list, as instruction.md describes.', results: [], rejected: [] };
  }

  const warnings = [];
  if (!Array.isArray(data) && data.format && data.format !== FORMAT) {
    warnings.push(`The file says format "${data.format}"; this site reads "${FORMAT}". Checked it anyway.`);
  }

  return {
    ok: true,
    error: null,
    warnings,
    generatedBy: Array.isArray(data) ? null : textOrNull(data.generated_by),
    results: list.map((raw) => ({ raw, ...validateHackathon(raw) })),
    rejected: !Array.isArray(data) && Array.isArray(data.rejected) ? data.rejected : [],
  };
}
