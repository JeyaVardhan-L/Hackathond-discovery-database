"use client";

import React, { useMemo } from "react";
import { format, parseISO } from "date-fns";
import { AlertTriangle, CalendarClock } from "lucide-react";
import type { Hackathon } from "@/lib/types";
import { STATUS_LABELS } from "@/lib/types";
import { agendaItems, findConflicts, type AgendaItem, type Bucket } from "@/lib/agenda";
import { EVENT_TYPE_META } from "@/lib/utils";

interface AgendaViewProps {
  hackathons: Hackathon[];
  todayStr: string | null;
  onSelectHackathon: (id: string) => void;
}

const SECTIONS: { id: Bucket; title: string; bg: string }[] = [
  { id: "overdue", title: "Missed? (last 7 days)", bg: "#FCA5A5" },
  { id: "today", title: "Today", bg: "#FFDE00" },
  { id: "week", title: "Next 7 days", bg: "#4ECDC4" },
  { id: "later", title: "Later", bg: "#C4B5FD" },
];

function whenLabel(item: AgendaItem): string {
  if (item.bucket === "overdue") return `${-item.daysUntil}d ago`;
  if (item.ongoing) return `until ${format(parseISO(item.date), "d MMM")}`;
  if (item.daysUntil === 0) return "today";
  if (item.daysUntil === 1) return "tomorrow";
  return `in ${item.daysUntil}d`;
}

export function AgendaView({ hackathons, todayStr, onSelectHackathon }: AgendaViewProps) {
  const items = useMemo(() => (todayStr ? agendaItems(hackathons, todayStr) : []), [hackathons, todayStr]);
  const conflicts = useMemo(() => findConflicts(hackathons), [hackathons]);

  if (!todayStr) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {conflicts.length > 0 && (
        <div className="border-[3px] border-black bg-[#FDE68A] p-3 nb-shadow-sm">
          <p className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase">
            <AlertTriangle className="h-4 w-4" /> Clashes between hackathons you are in
          </p>
          <ul className="mt-1.5 space-y-0.5 text-sm">
            {conflicts.map((c) => (
              <li key={`${c.a.id}-${c.b.id}`}>
                <b>{c.a.title}</b> and <b>{c.b.title}</b> overlap{" "}
                {c.from === c.to
                  ? `on ${format(parseISO(c.from), "d MMM")}`
                  : `${format(parseISO(c.from), "d MMM")} – ${format(parseISO(c.to), "d MMM")}`}
              </li>
            ))}
          </ul>
        </div>
      )}

      {items.length === 0 && (
        <div className="mt-10 border-[3px] border-dashed border-black bg-white p-8 text-center">
          <CalendarClock className="mx-auto h-10 w-10 stroke-[2]" />
          <p className="mt-3 text-lg font-bold">Nothing coming up</p>
          <p className="mt-1 font-mono text-xs text-neutral-600">Add hackathons and their dates show up here.</p>
        </div>
      )}

      {SECTIONS.map((section) => {
        const rows = items.filter((i) => i.bucket === section.id);
        if (rows.length === 0) return null;
        return (
          <section key={section.id} className="border-[3px] border-black bg-white nb-shadow-sm">
            <h2
              className="flex items-center justify-between border-b-[3px] border-black px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wider"
              style={{ backgroundColor: section.bg }}
            >
              {section.title}
              <span className="border-2 border-black bg-white px-1.5 leading-tight">{rows.length}</span>
            </h2>
            <ul className="divide-y-2 divide-black">
              {rows.map((item) => {
                const meta = EVENT_TYPE_META[item.event.type];
                return (
                  <li key={`${item.hackathon.id}-${item.event.id}`}>
                    <button
                      type="button"
                      onClick={() => onSelectHackathon(item.hackathon.id)}
                      className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[#FFFDF7]"
                    >
                      <div className="w-14 shrink-0 text-center">
                        <div className="font-mono text-[10px] font-bold uppercase text-neutral-500">
                          {format(parseISO(item.date), "EEE")}
                        </div>
                        <div className="text-lg font-bold leading-none">{format(parseISO(item.date), "d")}</div>
                        <div className="font-mono text-[10px] font-bold uppercase">
                          {format(parseISO(item.date), "MMM")}
                        </div>
                      </div>
                      <span
                        className="shrink-0 border-[1.5px] border-black px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase"
                        style={{ backgroundColor: meta.bg }}
                      >
                        {meta.shortLabel}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">
                          <span
                            className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full border border-black align-middle"
                            style={{ backgroundColor: item.hackathon.color }}
                          />
                          {item.hackathon.title}
                        </p>
                        <p className="truncate font-mono text-xs text-neutral-600">
                          {item.event.label}
                          {item.event.time ? ` · ${item.event.time}${item.event.timezone ? ` ${item.event.timezone}` : ""}` : ""}
                          {item.event.confidence === "low" ? " · unverified" : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono text-xs font-bold">{whenLabel(item)}</p>
                        <p className="font-mono text-[10px] uppercase text-neutral-500">
                          {STATUS_LABELS[item.hackathon.status ?? "interested"]}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
