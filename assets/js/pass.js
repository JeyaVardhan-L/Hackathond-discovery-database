// The pass: the hackathons I plan to enter. It lives in this browser for now.
// When logins arrive, the same shape moves to an account and the code stays.

const KEY = "hackhub.pass.v1";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
  return `HH-${chars.slice(0, 4)}-${chars.slice(4)}`;
}

function read() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || "null");
    if (p && typeof p.code === "string" && Array.isArray(p.items)) return p;
  } catch {
    /* fall through to a fresh pass */
  }
  return null;
}

function write(p) {
  localStorage.setItem(KEY, JSON.stringify(p));
}

/** The pass, created the first time it is needed. */
export function getPass() {
  let p = read();
  if (!p) {
    p = { code: newCode(), created_at: new Date().toISOString(), items: [] };
    write(p);
  }
  return p;
}

export function hasPass() {
  return read() !== null;
}

export function ids() {
  return read()?.items.map((i) => i.id) ?? [];
}

export function has(id) {
  return ids().includes(id);
}

export function add(id) {
  const p = getPass();
  if (!p.items.some((i) => i.id === id)) p.items.push({ id, added_at: new Date().toISOString() });
  write(p);
}

export function remove(id) {
  const p = getPass();
  p.items = p.items.filter((i) => i.id !== id);
  write(p);
}

/** Add if missing, remove if present. Returns true when it is now on the pass. */
export function toggle(id) {
  if (has(id)) {
    remove(id);
    return false;
  }
  add(id);
  return true;
}

export function exportPass() {
  return { format: "hackhub-pass/1", ...getPass() };
}

/** Merge a pass file from another browser into this one. Returns how many were new. */
export function importPass(data) {
  if (!data || data.format !== "hackhub-pass/1" || !Array.isArray(data.items)) {
    throw new Error("That is not a HackHub pass file.");
  }
  const p = getPass();
  let added = 0;
  for (const item of data.items) {
    if (item && typeof item.id === "string" && !p.items.some((i) => i.id === item.id)) {
      p.items.push({ id: item.id, added_at: item.added_at || new Date().toISOString() });
      added++;
    }
  }
  write(p);
  return added;
}
