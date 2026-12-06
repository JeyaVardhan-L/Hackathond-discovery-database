"use client";

import React, { useEffect, useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { Check, ExternalLink, Loader2, Plus, RefreshCw, Search } from "lucide-react";
import type { Capture, DiscoveredHackathon } from "@/lib/types";
import { canonicalizeUrl } from "@/lib/research/urls";

interface DiscoverViewProps {
  /** Official URLs already in your vault, to mark them. */
  savedUrls: string[];
  onCaptured: (c: Capture) => void;
}

const fmtRange = (d: DiscoveredHackathon) => {
  if (!d.startsAt) return d.dateText ?? "Dates TBA";
  const s = format(parseISO(d.startsAt), "d MMM");
  if (!d.endsAt || d.endsAt === d.startsAt) return format(parseISO(d.startsAt), "d MMM yyyy");
  return `${s} – ${format(parseISO(d.endsAt), "d MMM yyyy")}`;
};

export function DiscoverView({ savedUrls, onCaptured }: DiscoverViewProps) {
  const [items, setItems] = useState<DiscoveredHackathon[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<"all" | "devpost" | "mlh">("all");
  const [mode, setMode] = useState<"all" | "Online" | "Offline">("all");

  const load = async (refresh = false) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/discover${refresh ? "?refresh=1" : ""}`, { cache: "no-store" });
      const data = await res.json();
      setItems(data.items ?? []);
      setErrors(data.errors ?? []);
    } catch {
      setErrors(["Could not load the feed."]);
      setItems((prev) => prev ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetch("/api/discover", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        setItems(data.items ?? []);
        setErrors(data.errors ?? []);
      })
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
    };
  }, []);

  const saved = useMemo(() => new Set(savedUrls.map((u) => canonicalizeUrl(u) ?? u)), [savedUrls]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items ?? []).filter(
      (d) =>
        (source === "all" || d.source === source) &&
        (mode === "all" || d.mode === mode) &&
        (!q || [d.title, d.organizer, d.location, ...(d.themes ?? [])].join(" ").toLowerCase().includes(q))
    );
  }, [items, query, source, mode]);

  const add = async (d: DiscoveredHackathon) => {
    setBusyId(d.id);
    try {
      const res = await fetch("/api/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: d.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setItems((prev) => prev?.map((x) => (x.id === d.id ? data.item : x)) ?? null);
      if (data.capture) onCaptured(data.capture);
    } catch (e) {
      window.alert((e as Error).message || "Failed");
    } finally {
      setBusyId(null);
    }
  };

  const chip = (active: boolean) =>
    `border-[1.5px] border-black px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
      active ? "bg-black text-white" : "bg-white"
    }`;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <label className="flex items-center gap-1 border-2 border-black bg-white px-2 py-1">
          <Search className="h-3.5 w-3.5" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search open hackathons…"
            className="w-48 bg-transparent font-mono text-xs outline-none"
          />
        </label>
        {(["all", "devpost", "mlh"] as const).map((s) => (
          <button key={s} type="button" className={chip(source === s)} onClick={() => setSource(s)}>
            {s === "all" ? "All sources" : s}
          </button>
        ))}
        {(["all", "Online", "Offline"] as const).map((m) => (
          <button key={m} type="button" className={chip(mode === m)} onClick={() => setMode(m)}>
            {m === "all" ? "Any mode" : m}
          </button>
        ))}
        <button
          type="button"
          onClick={() => load(true)}
          disabled={loading}
          className="nb-btn ml-auto flex items-center gap-1 bg-white px-2 py-1 text-[11px] font-bold"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {errors.length > 0 && (
        <p className="mb-2 font-mono text-[11px] text-neutral-600">Some sources failed: {errors.join("; ")}</p>
      )}

      {items === null ? (
        <p className="flex items-center gap-2 font-mono text-sm">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading open hackathons from Devpost and MLH…
        </p>
      ) : shown.length === 0 ? (
        <p className="font-mono text-sm">Nothing matches.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((d) => {
            const inVault = saved.has(canonicalizeUrl(d.url) ?? d.url);
            return (
              <article key={d.id} className="flex flex-col border-[3px] border-black bg-white nb-shadow-sm">
                <div className="flex-1 p-3">
                  <div className="mb-1 flex items-center gap-1.5">
                    <span className="border-[1.5px] border-black bg-[#C4B5FD] px-1 font-mono text-[9px] font-bold uppercase">
                      {d.source}
                    </span>
                    {d.mode && (
                      <span className="border-[1.5px] border-black px-1 font-mono text-[9px] font-bold uppercase">{d.mode}</span>
                    )}
                  </div>
                  <h3 className="font-bold leading-tight">{d.title}</h3>
                  <p className="mt-1 font-mono text-xs">{fmtRange(d)}</p>
                  {d.location && <p className="truncate font-mono text-[11px] text-neutral-600">{d.location}</p>}
                  {d.prize && <p className="font-mono text-[11px] font-bold">🏆 {d.prize}</p>}
                  {d.themes && d.themes.length > 0 && (
                    <p className="mt-1 line-clamp-1 font-mono text-[10px] text-neutral-600">{d.themes.join(" · ")}</p>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 border-t-2 border-black bg-[#FFFDF7] px-3 py-2">
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 font-mono text-[11px] underline"
                  >
                    Open <ExternalLink className="h-3 w-3" />
                  </a>
                  {inVault || d.captureId ? (
                    <span className="flex items-center gap-1 font-mono text-[11px] font-bold">
                      <Check className="h-3.5 w-3.5" /> {inVault ? "In your vault" : "In inbox"}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => add(d)}
                      className="nb-btn flex items-center gap-1 bg-[#FFDE00] px-2 py-1 text-[11px] font-bold uppercase"
                    >
                      {busyId === d.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                      Track
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
