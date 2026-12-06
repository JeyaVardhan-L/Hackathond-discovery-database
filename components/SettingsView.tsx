"use client";

import React, { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { useRouter } from "next/navigation";
import { CalendarPlus, Check, Copy, Cpu, LogOut, MessageCircle, Search, Timer, X } from "lucide-react";
import type { AppStatus, ServiceStatus } from "@/lib/status";
import { ocrEnabled, setOcrEnabled } from "@/lib/client/capture";

function Meter({ used, limit }: { used: number; limit: number }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="h-2.5 w-24 border-[1.5px] border-black bg-white">
        <div className="h-full" style={{ width: `${pct}%`, backgroundColor: pct > 85 ? "#FF6B6B" : "#4ECDC4" }} />
      </div>
      <span className="font-mono text-[10px]">
        {used}/{limit}
      </span>
    </div>
  );
}

function ServiceTable({ rows, showRoles }: { rows: ServiceStatus[]; showRoles?: boolean }) {
  return (
    <table className="w-full text-left text-xs">
      <tbody className="divide-y divide-black/20">
        {rows.map((r) => (
          <tr key={r.id} className={r.configured ? "" : "text-neutral-500"}>
            <td className="py-1.5 pr-2">
              <span className="inline-flex items-center gap-1 font-bold">
                {r.configured ? <Check className="h-3.5 w-3.5 text-green-700" /> : <X className="h-3.5 w-3.5" />}
                {r.label}
              </span>
              {r.keys > 1 && <span className="ml-1 font-mono text-[10px]">×{r.keys} keys</span>}
              {showRoles && r.roles?.length ? (
                <span className="ml-1 font-mono text-[10px] text-neutral-500">({r.roles.join(", ")})</span>
              ) : null}
            </td>
            <td className="py-1.5 pr-2">{r.configured && <Meter used={r.usedToday} limit={r.limitToday} />}</td>
            <td className="py-1.5 font-mono text-[10px]">
              {r.coolingUntil ? (
                <span className="text-orange-700">resting, back {formatDistanceToNow(r.coolingUntil, { addSuffix: true })}</span>
              ) : r.lastError ? (
                <span className="text-red-700" title={r.lastError}>
                  last error: {r.lastError.slice(0, 60)}
                </span>
              ) : !r.configured && r.signupUrl ? (
                <span>free key: {r.signupUrl}</span>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Card({ icon: Icon, title, children }: { icon: typeof Cpu; title: string; children: React.ReactNode }) {
  return (
    <section className="border-[3px] border-black bg-white nb-shadow-sm">
      <h2 className="flex items-center gap-1.5 border-b-[3px] border-black bg-[#FFFDF7] px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wider">
        <Icon className="h-4 w-4" /> {title}
      </h2>
      <div className="p-3">{children}</div>
    </section>
  );
}

export function SettingsView() {
  const router = useRouter();
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [copied, setCopied] = useState(false);
  const [ocr, setOcr] = useState(() => ocrEnabled());
  const [hookMsg, setHookMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => !cancelled && setStatus(d))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!status) return <p className="font-mono text-sm">Loading…</p>;

  const aiReady = status.ai.some((a) => a.configured);
  const visionReady = status.ai.some((a) => a.configured && a.roles?.includes("screenshots"));

  return (
    <div className="mx-auto grid max-w-4xl gap-4">
      {!aiReady && (
        <div className="border-[3px] border-black bg-[#FCA5A5] p-3 text-sm font-bold">
          No AI key yet. Links from Devpost and pages with structured dates still work, but screenshots and most pages
          need at least one free key (Gemini, Groq, Mistral… see below) in your environment.
        </div>
      )}
      {aiReady && !visionReady && (
        <div className="border-[3px] border-black bg-[#FDE68A] p-3 text-sm">
          None of your AI providers reads images. Screenshots will rely on in-browser OCR; add a Gemini, Mistral,
          OpenRouter, GitHub or NVIDIA key for better screenshot reading.
        </div>
      )}

      <Card icon={Cpu} title={`Free AI providers · today (${status.day} UTC)`}>
        <p className="mb-2 font-mono text-[11px] text-neutral-600">
          HackVault uses them in order and moves on when one runs out or fails. Add several, all on free tiers.
        </p>
        <ServiceTable rows={status.ai} showRoles />
      </Card>

      <Card icon={Search} title="Free web search">
        <p className="mb-2 font-mono text-[11px] text-neutral-600">
          Used to find the official page when you only have a name. Devpost lookups need no key.
        </p>
        <ServiceTable rows={status.search} />
      </Card>

      <Card icon={CalendarPlus} title="Calendar subscription">
        {status.calendarUrl ? (
          <>
            <p className="mb-2 text-xs">
              Add this URL in Google Calendar (Other calendars → From URL), Apple Calendar or Outlook. It updates on its
              own, with reminders before deadlines. Keep it private.
            </p>
            <div className="flex gap-2">
              <input readOnly value={status.calendarUrl} className="min-w-0 flex-1 border-2 border-black px-2 py-1 font-mono text-[11px]" />
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(status.calendarUrl!);
                  setCopied(true);
                }}
                className="nb-btn flex items-center gap-1 bg-[#FFDE00] px-2 text-[11px] font-bold"
              >
                <Copy className="h-3.5 w-3.5" /> {copied ? "Copied" : "Copy"}
              </button>
            </div>
            {!status.auth.enabled && (
              <p className="mt-2 font-mono text-[10px] text-neutral-600">
                Calendar apps can only reach it once HackVault is online (e.g. on Vercel).
              </p>
            )}
          </>
        ) : (
          <p className="text-xs">Set AUTH_SECRET or ICS_TOKEN to get a private feed URL.</p>
        )}
      </Card>

      <Card icon={MessageCircle} title="Telegram bot">
        {status.telegram.configured ? (
          <div className="space-y-2 text-xs">
            <p>
              Bot connected ({status.telegram.mode === "webhook" ? "webhook" : "polling"}).{" "}
              {status.telegram.chatSet
                ? "Forward posts, links or screenshots to it; reminders arrive there too."
                : "Send /start to your bot, then set TELEGRAM_CHAT_ID to the id it replies with."}
            </p>
            {status.telegram.mode === "webhook" && (
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch("/api/telegram/setup", { method: "POST" });
                  const d = await res.json();
                  setHookMsg(res.ok ? "Webhook registered." : d.error);
                }}
                className="nb-btn bg-white px-2 py-1 text-[11px] font-bold"
              >
                Register webhook
              </button>
            )}
            {hookMsg && <p className="font-mono text-[11px]">{hookMsg}</p>}
          </div>
        ) : (
          <p className="text-xs">
            Create a bot with @BotFather (free), set TELEGRAM_BOT_TOKEN, send it /start, then set TELEGRAM_CHAT_ID.
          </p>
        )}
      </Card>

      <Card icon={Timer} title="Background jobs & storage">
        <p className="text-xs">
          Storage: <b>{status.storage === "postgres" ? "Postgres (DATABASE_URL)" : "local files (data/)"}</b>
        </p>
        {status.jobs ? (
          <div className="mt-1 text-xs">
            Last run {formatDistanceToNow(new Date(status.jobs.at), { addSuffix: true })}:{" "}
            {Object.entries(status.jobs.report).map(([name, r]) => (
              <span key={name} className={`mr-2 font-mono text-[11px] ${r.ok ? "" : "text-red-700"}`} title={r.error}>
                {r.ok ? "✓" : "✗"} {name}
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-1 text-xs">Jobs have not run yet.</p>
        )}
        <label className="mt-3 flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={ocr}
            onChange={(e) => {
              setOcr(e.target.checked);
              setOcrEnabled(e.target.checked);
            }}
          />
          Read screenshot text in this browser first (saves AI quota; downloads ~10 MB once)
        </label>
        {status.auth.enabled && (
          <button
            type="button"
            onClick={async () => {
              await fetch("/api/login", { method: "DELETE" });
              router.replace("/login");
              router.refresh();
            }}
            className="nb-btn mt-3 flex items-center gap-1 bg-white px-2 py-1 text-[11px] font-bold"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        )}
      </Card>
    </div>
  );
}
