import { format } from "date-fns";
import { listCaptures } from "./db";
import { needsWork, processCapture } from "./pipeline/captures";
import { refreshDiscover } from "./discover";
import { refreshSome } from "./refresh";
import { sendDueReminders } from "./reminders";
import { kvGet, kvSet } from "./store";
import { pollTelegram } from "./telegram";

export const JOB_NAMES = ["telegram", "captures", "reminders", "discover", "refresh"] as const;
export type JobName = (typeof JOB_NAMES)[number];

export interface JobReport {
  ok: boolean;
  ms: number;
  result?: unknown;
  error?: string;
}

const LAST_RUN_KEY = "jobs:lastRun";

/**
 * Background work, safe to call often (every few minutes) from the local
 * scheduler, Vercel Cron or a GitHub Action. Each job limits itself so one
 * run stays well inside a serverless time limit.
 */
export async function runJobs(
  only: readonly JobName[] = JOB_NAMES,
  opts: { budgetMs?: number } = {}
): Promise<Record<string, JobReport>> {
  const started = Date.now();
  const budget = opts.budgetMs ?? 50_000;
  const today = format(new Date(), "yyyy-MM-dd");
  const jobs: Record<JobName, () => Promise<unknown>> = {
    telegram: () => pollTelegram(),
    captures: async () => {
      let done = 0;
      for (const c of (await listCaptures()).filter(needsWork).slice(0, 3)) {
        if (Date.now() - started > budget) break;
        await processCapture(c.id);
        done++;
      }
      return done;
    },
    reminders: () => sendDueReminders(today),
    discover: () => refreshDiscover({ minHours: 12 }),
    refresh: () => refreshSome(today, 2),
  };

  const report: Record<string, JobReport> = {};
  for (const name of only) {
    if (Date.now() - started > budget) {
      report[name] = { ok: false, ms: 0, error: "skipped: out of time, runs next time" };
      continue;
    }
    const t = Date.now();
    try {
      report[name] = { ok: true, ms: Date.now() - t, result: await jobs[name]() };
      report[name].ms = Date.now() - t;
    } catch (err) {
      report[name] = { ok: false, ms: Date.now() - t, error: (err as Error).message };
      console.error(`job ${name} failed:`, err);
    }
  }
  await kvSet(LAST_RUN_KEY, { at: new Date().toISOString(), report });
  return report;
}

export const lastJobRun = () => kvGet<{ at: string; report: Record<string, JobReport> }>(LAST_RUN_KEY);
