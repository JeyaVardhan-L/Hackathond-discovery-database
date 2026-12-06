"use client";

import React, { useState } from "react";
import { formatDistanceToNow, parseISO } from "date-fns";
import { AlertTriangle, CheckCircle2, ExternalLink, Inbox, Loader2, RotateCw, Search, Trash2 } from "lucide-react";
import type { Capture, CaptureStatus } from "@/lib/types";

interface InboxViewProps {
  captures: Capture[];
  onReview: (capture: Capture) => void;
  onChanged: (capture: Capture | null, removedId?: string) => void;
  onOpenHackathon: (id: string) => void;
}

const STATUS_META: Record<CaptureStatus, { label: string; bg: string }> = {
  pending: { label: "Queued", bg: "#E5E7EB" },
  processing: { label: "Researching", bg: "#BFDBFE" },
  ready: { label: "Ready to review", bg: "#A7F3D0" },
  needs_choice: { label: "Which one?", bg: "#FDE68A" },
  failed: { label: "Failed", bg: "#FCA5A5" },
  done: { label: "Saved", bg: "#FFFFFF" },
  dismissed: { label: "Dismissed", bg: "#FFFFFF" },
};

function describeInput(c: Capture): string {
  if (c.draft?.title) return c.draft.title;
  if (c.input.url) return c.input.url;
  if (c.input.text) return c.input.text.split("\n")[0].slice(0, 120);
  const n = c.input.imageUrls?.length ?? 0;
  return n ? `${n} screenshot${n > 1 ? "s" : ""}` : "Capture";
}

async function act(id: string, body: object): Promise<Capture | null> {
  const res = await fetch(`/api/capture/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Failed (${res.status})`);
  return data.capture ?? null;
}

export function InboxView({ captures, onReview, onChanged, onOpenHackathon }: InboxViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<Record<string, string>>({});

  const run = async (id: string, body: object) => {
    setBusyId(id);
    try {
      onChanged(await act(id, body));
    } catch (e) {
      window.alert((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/capture/${id}`, { method: "DELETE" });
      if (res.ok || res.status === 404) onChanged(null, id);
    } finally {
      setBusyId(null);
    }
  };

  if (captures.length === 0) {
    return (
      <div className="mx-auto mt-10 max-w-md border-[3px] border-dashed border-black bg-white p-8 text-center">
        <Inbox className="mx-auto h-10 w-10 stroke-[2]" />
        <p className="mt-3 text-lg font-bold">Inbox is empty</p>
        <p className="mt-1 font-mono text-xs text-neutral-600">
          Paste a screenshot (Ctrl+V), a link, or just a hackathon name above. HackVault looks it up and puts the
          result here for you to check.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      {captures.map((c) => {
        const meta = STATUS_META[c.status];
        const busy = busyId === c.id || c.status === "processing" || c.status === "pending";
        return (
          <article key={c.id} className="border-[3px] border-black bg-white nb-shadow-sm">
            <header className="flex items-start gap-3 p-3">
              {c.input.imageUrls?.[0] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={c.input.imageUrls[0]}
                  alt=""
                  className="h-16 w-16 shrink-0 border-2 border-black object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="border-2 border-black px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase"
                    style={{ backgroundColor: meta.bg }}
                  >
                    {(c.status === "processing" || c.status === "pending") && (
                      <Loader2 className="mr-1 inline h-3 w-3 animate-spin" />
                    )}
                    {meta.label}
                  </span>
                  <span className="font-mono text-[10px] uppercase text-neutral-500">
                    {c.source} · {formatDistanceToNow(parseISO(c.createdAt), { addSuffix: true })}
                  </span>
                </div>
                <h3 className="mt-1 truncate font-bold">{describeInput(c)}</h3>
                {c.draft && (
                  <p className="font-mono text-xs text-neutral-600">
                    {c.draft.events.length} date{c.draft.events.length === 1 ? "" : "s"} found
                    {c.draft.organizer && c.draft.organizer !== "Unknown" ? ` · ${c.draft.organizer}` : ""}
                    {c.draft.provider ? ` · via ${c.draft.provider}` : ""}
                  </p>
                )}
                {c.status === "failed" && c.error && (
                  <p className="mt-1 flex items-start gap-1 font-mono text-xs text-red-700">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {c.error}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {c.status === "ready" && (
                  <button
                    type="button"
                    onClick={() => onReview(c)}
                    className="nb-btn bg-[#FFDE00] px-3 py-1.5 text-xs font-bold uppercase"
                  >
                    Review
                  </button>
                )}
                {c.status === "done" && c.hackathonId && (
                  <button
                    type="button"
                    onClick={() => onOpenHackathon(c.hackathonId!)}
                    className="nb-btn flex items-center gap-1 bg-white px-2.5 py-1.5 text-xs font-bold"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Open
                  </button>
                )}
                {c.status === "failed" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => run(c.id, { action: "retry" })}
                    className="nb-btn flex items-center gap-1 bg-white px-2.5 py-1.5 text-xs font-bold"
                    title="Try again"
                  >
                    <RotateCw className="h-3.5 w-3.5" /> Retry
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === c.id}
                  onClick={() => (c.status === "done" ? remove(c.id) : run(c.id, { action: "dismiss" }))}
                  className="nb-btn bg-white p-1.5"
                  title={c.status === "done" ? "Clear from inbox" : "Dismiss"}
                  aria-label="Dismiss"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </header>

            {c.status === "needs_choice" && (
              <div className="border-t-2 border-black bg-[#FFFDF7] p-3">
                <p className="mb-2 flex items-center gap-1.5 font-mono text-xs font-bold">
                  <Search className="h-3.5 w-3.5" /> Several pages match. Which is the official one?
                </p>
                <ul className="space-y-1.5">
                  {(c.candidates ?? []).map((cand) => (
                    <li key={cand.url} className="flex items-start gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => run(c.id, { action: "choose", url: cand.url })}
                        className="nb-btn shrink-0 bg-white px-2 py-1 text-[11px] font-bold"
                      >
                        This one
                      </button>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{cand.title}</p>
                        <a
                          href={cand.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 truncate font-mono text-[11px] text-blue-700 underline"
                        >
                          {cand.host} <ExternalLink className="h-3 w-3" />
                        </a>
                        {cand.snippet && <p className="line-clamp-2 text-xs text-neutral-600">{cand.snippet}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const url = manualUrl[c.id]?.trim();
                    if (url) void run(c.id, { action: "choose", url });
                  }}
                >
                  <input
                    value={manualUrl[c.id] ?? ""}
                    onChange={(e) => setManualUrl((m) => ({ ...m, [c.id]: e.target.value }))}
                    placeholder="…or paste the right link"
                    className="min-w-0 flex-1 border-2 border-black px-2 py-1 font-mono text-xs"
                  />
                  <button type="submit" disabled={busy} className="nb-btn bg-white px-2 py-1 text-[11px] font-bold">
                    Use link
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => run(c.id, { action: "choose", url: "none" })}
                    className="nb-btn bg-white px-2 py-1 text-[11px] font-bold"
                    title="Build the entry from the post alone"
                  >
                    None of these
                  </button>
                </form>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
