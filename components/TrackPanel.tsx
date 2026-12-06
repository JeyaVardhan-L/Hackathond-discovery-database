"use client";

import React, { useState } from "react";
import { format, parseISO } from "date-fns";
import { AlertTriangle, Check, Loader2, X } from "lucide-react";
import { HACKATHON_STATUSES, STATUS_LABELS, type Hackathon, type HackathonStatus } from "@/lib/types";

interface TrackPanelProps {
  hackathon: Hackathon;
  onUpdated: (h: Hackathon) => void;
}

async function patchHackathon(id: string, body: object): Promise<Hackathon> {
  const res = await fetch(`/api/hackathons/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Failed (${res.status})`);
  return data.hackathon as Hackathon;
}

/** Your side of a hackathon: where you are, notes, team, and page changes to approve. */
export function TrackPanel({ hackathon, onUpdated }: TrackPanelProps) {
  const [notes, setNotes] = useState(hackathon.notes ?? "");
  const [members, setMembers] = useState((hackathon.team?.members ?? []).join(", "));
  const [idea, setIdea] = useState(hackathon.team?.idea ?? "");
  const [repoUrl, setRepoUrl] = useState(hackathon.team?.repoUrl ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (body: object) => {
    setSaving(true);
    setError(null);
    try {
      onUpdated(await patchHackathon(hackathon.id, body));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const saveTeam = () => {
    const team = {
      members: members.split(",").map((m) => m.trim()).filter(Boolean),
      idea: idea.trim() || undefined,
      repoUrl: repoUrl.trim() || undefined,
    };
    const cur = hackathon.team;
    if (
      JSON.stringify(team) ===
      JSON.stringify({ members: cur?.members ?? [], idea: cur?.idea, repoUrl: cur?.repoUrl })
    )
      return;
    void save({ team });
  };

  const pc = hackathon.pendingChange;
  const input = "w-full border-2 border-black bg-white px-2 py-1 font-mono text-xs outline-none focus:bg-[#FFFDF7]";

  return (
    <div className="space-y-3">
      {pc && (
        <div className="border-2 border-black bg-[#FDE68A] p-2.5">
          <p className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase">
            <AlertTriangle className="h-3.5 w-3.5" /> The official page changed ·{" "}
            {format(parseISO(pc.detectedAt), "d MMM")}
          </p>
          <p className="mt-1 text-xs">{pc.summary}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => save({ pendingChangeAction: "accept" })}
              className="nb-btn flex items-center gap-1 bg-white px-2 py-1 text-[11px] font-bold"
            >
              <Check className="h-3 w-3" /> Use new dates
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => save({ pendingChangeAction: "dismiss" })}
              className="nb-btn flex items-center gap-1 bg-white px-2 py-1 text-[11px] font-bold"
            >
              <X className="h-3 w-3" /> Keep mine
            </button>
          </div>
        </div>
      )}

      <div className="border-2 border-black bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider">My progress</span>
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        </div>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Status">
          {HACKATHON_STATUSES.map((s: HackathonStatus) => {
            const active = (hackathon.status ?? "interested") === s;
            return (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={saving}
                onClick={() => !active && save({ status: s })}
                className={`border-[1.5px] border-black px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  active ? "bg-black text-white" : "bg-white hover:bg-[#FFFDF7]"
                }`}
              >
                {STATUS_LABELS[s]}
              </button>
            );
          })}
        </div>

        <label className="block">
          <span className="font-mono text-[10px] font-bold uppercase text-neutral-600">Notes</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => notes !== (hackathon.notes ?? "") && save({ notes })}
            rows={3}
            placeholder="Ideas, requirements, what to prepare…"
            className={input}
          />
        </label>

        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="font-mono text-[10px] font-bold uppercase text-neutral-600">Team (comma separated)</span>
            <input value={members} onChange={(e) => setMembers(e.target.value)} onBlur={saveTeam} className={input} />
          </label>
          <label className="block">
            <span className="font-mono text-[10px] font-bold uppercase text-neutral-600">Repo</span>
            <input
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              onBlur={saveTeam}
              placeholder="https://github.com/…"
              className={input}
            />
          </label>
        </div>
        <label className="block">
          <span className="font-mono text-[10px] font-bold uppercase text-neutral-600">Project idea</span>
          <input value={idea} onChange={(e) => setIdea(e.target.value)} onBlur={saveTeam} className={input} />
        </label>
        {error && <p className="font-mono text-[11px] font-bold text-red-600">{error}</p>}
      </div>
    </div>
  );
}
