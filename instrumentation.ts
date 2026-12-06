/**
 * Local scheduler: when HackVault runs on your own computer or a small server
 * (`npm start`), run the background jobs in-process. On Vercel this is off;
 * Vercel Cron / the GitHub Action call /api/cron instead.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.VERCEL || process.env.HV_SCHEDULER === "off" || process.env.NODE_ENV === "test") return;
  const g = globalThis as { __hvScheduler?: boolean };
  if (g.__hvScheduler) return;
  g.__hvScheduler = true;

  const { runJobs } = await import("./lib/jobs");
  const { telegramConfigured, telegramMode } = await import("./lib/telegram");
  let busy = false;
  const tick = async (jobs?: Parameters<typeof runJobs>[0]) => {
    if (busy) return;
    busy = true;
    try {
      await runJobs(jobs, { budgetMs: 5 * 60_000 });
    } catch (err) {
      console.error("scheduler:", err);
    } finally {
      busy = false;
    }
  };
  setTimeout(() => void tick(), 15_000);
  setInterval(() => void tick(), 10 * 60_000);
  // Telegram messages should feel instant when polling.
  if (telegramConfigured() && telegramMode() === "poll") setInterval(() => void tick(["telegram"]), 20_000);
}
