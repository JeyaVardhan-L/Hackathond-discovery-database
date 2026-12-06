import { randomUUID } from "crypto";
import { readHackathons, updateHackathon } from "./db";
import { lastDay } from "./agenda";
import { gatherSource } from "./research/sources";
import { runPipeline } from "./pipeline/run";
import { escapeHtml, sendMessage } from "./telegram";
import type { Hackathon, HackathonEvent } from "./types";

const DAY = 86_400_000;

/** Hackathons worth re-checking: have an official page, not over, not checked today. */
export function refreshCandidates(hackathons: Hackathon[], todayStr: string, now = Date.now()): Hackathon[] {
  return hackathons
    .filter((h) => {
      if (!h.canonicalUrl || h.status === "archived" || h.status === "result") return false;
      const last = lastDay(h);
      if (last && last < todayStr) return false;
      return !h.lastFetchedAt || now - Date.parse(h.lastFetchedAt) > DAY;
    })
    .sort((a, b) => (a.lastFetchedAt ?? "").localeCompare(b.lastFetchedAt ?? ""));
}

const key = (e: Pick<HackathonEvent, "type" | "startDate" | "endDate">) => `${e.type}|${e.startDate}|${e.endDate ?? ""}`;

/** Human summary of what changed between two event lists, or null if nothing did. */
export function diffEvents(before: HackathonEvent[], after: HackathonEvent[]): string | null {
  const a = new Set(before.map(key));
  const b = new Set(after.map(key));
  const added = after.filter((e) => !a.has(key(e)));
  const removed = before.filter((e) => !b.has(key(e)));
  if (!added.length && !removed.length) return null;
  const fmt = (e: HackathonEvent) => `${e.label} ${e.startDate}${e.endDate ? `→${e.endDate}` : ""}`;
  return [
    added.length ? `New/changed: ${added.map(fmt).join("; ")}` : "",
    removed.length ? `No longer listed: ${removed.map(fmt).join("; ")}` : "",
  ]
    .filter(Boolean)
    .join(". ");
}

/**
 * Re-read one hackathon's official page. Cheap when nothing changed (content
 * hash); otherwise re-extract the dates and store them as a pending change
 * for you to accept, never overwriting your data silently.
 */
export async function refreshOne(h: Hackathon): Promise<"unchanged" | "changed" | "same-dates"> {
  const bundle = await gatherSource(h.canonicalUrl!);
  const now = new Date().toISOString();
  if (h.contentHash && bundle.contentHash === h.contentHash) {
    await updateHackathon(h.id, (cur) => (cur ? { ...cur, lastFetchedAt: now } : null));
    return "unchanged";
  }
  const result = await runPipeline({ url: h.canonicalUrl, chosenUrl: h.canonicalUrl });
  if (result.kind !== "ready") throw new Error("Could not re-read the page");
  const events: HackathonEvent[] = result.draft.events.map((e) => ({
    id: randomUUID(),
    label: e.label,
    type: e.type,
    startDate: e.startDate,
    endDate: e.endDate ?? undefined,
    time: e.time ?? undefined,
    timezone: e.timezone ?? undefined,
    evidence: e.evidence ?? undefined,
    confidence: e.confidence ?? undefined,
    sourceUrl: e.sourceUrl ?? undefined,
  }));
  const summary = events.length ? diffEvents(h.events, events) : null;
  await updateHackathon(h.id, (cur) =>
    cur
      ? {
          ...cur,
          lastFetchedAt: now,
          contentHash: bundle.contentHash,
          pendingChange: summary ? { detectedAt: now, summary, events } : cur.pendingChange,
        }
      : null
  );
  if (!summary) return "same-dates";
  await sendMessage(`📅 <b>${escapeHtml(h.title)}</b> changed its dates.\n${escapeHtml(summary)}\nOpen HackVault to accept or ignore.`).catch(
    () => {}
  );
  return "changed";
}

export async function refreshSome(todayStr: string, limit = 3) {
  const out: Record<string, string> = {};
  for (const h of refreshCandidates(await readHackathons(), todayStr).slice(0, limit)) {
    try {
      out[h.title] = await refreshOne(h);
    } catch (err) {
      out[h.title] = `error: ${(err as Error).message}`;
      // Do not hammer a page that keeps failing.
      await updateHackathon(h.id, (cur) => (cur ? { ...cur, lastFetchedAt: new Date().toISOString() } : null));
    }
  }
  return out;
}
