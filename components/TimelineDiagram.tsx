"use client";

import React from "react";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { Check } from "lucide-react";
import type { EventType, HackathonEvent } from "@/lib/types";
import { EVENT_TYPE_META, sortEventsChronologically } from "@/lib/utils";

interface TimelineDiagramProps {
  events: HackathonEvent[];
  todayStr: string | null;
}

const TIMETABLE_TYPE_LABEL: Record<EventType, string> = {
  registration_deadline: "REGISTRATION",
  hackathon_date: "HACKATHON",
  submission: "SUBMISSION",
  other: "MILESTONE",
};

function formatCompactDate(startDate: string, endDate?: string): string {
  try {
    const start = parseISO(startDate);
    if (!endDate || endDate === startDate) {
      return format(start, "MMM dd").toUpperCase();
    }
    const end = parseISO(endDate);
    if (start.getMonth() === end.getMonth()) {
      return `${format(start, "MMM dd")}–${format(end, "dd")}`.toUpperCase();
    }
    return `${format(start, "MMM dd")}–${format(end, "MMM dd")}`.toUpperCase();
  } catch {
    return startDate;
  }
}

function getRelativeBadge(
  startDate: string,
  endDate: string | undefined,
  today: Date | null
): { text: string; bg: string; isPast: boolean } {
  if (!today) {
    return { text: "Scheduled", bg: "#FFFFFF", isPast: false };
  }
  const start = parseISO(startDate);
  const end = endDate ? parseISO(endDate) : start;

  const diffStart = differenceInCalendarDays(start, today);
  const diffEnd = differenceInCalendarDays(end, today);

  if (diffEnd < 0) {
    return { text: "Passed", bg: "#E5E7EB", isPast: true };
  }
  if (diffStart <= 0 && diffEnd >= 0) {
    return { text: "Today", bg: "#FFDE00", isPast: false };
  }
  if (diffStart === 1) {
    return { text: "In 1 day", bg: "#FFF7AE", isPast: false };
  }
  return { text: `In ${diffStart} days`, bg: "#FFFFFF", isPast: false };
}

export function TimelineDiagram({ events, todayStr }: TimelineDiagramProps) {
  const sorted = sortEventsChronologically(events);

  if (sorted.length === 0) {
    return (
      <div className="border-2 border-dashed border-black bg-[#FFFDF7] p-3 font-mono text-xs text-neutral-600">
        No schedule milestones recorded.
      </div>
    );
  }

  const today = todayStr ? parseISO(todayStr) : null;

  return (
    <div className="border-2 border-black bg-[#FFFDF7]">
      <div className="flex items-center justify-between border-b-2 border-black bg-white px-3 py-2">
        <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-black">
          Schedule & Timetable
        </span>
        <span className="border border-black bg-[#FFFDF7] px-1.5 py-0.5 font-mono text-[10px] font-bold">
          {sorted.length} {sorted.length === 1 ? "STAGE" : "STAGES"}
        </span>
      </div>

      <div className="divide-y-2 divide-black/15 p-3 space-y-0">
        {sorted.map((ev, idx) => {
          const meta = EVENT_TYPE_META[ev.type];
          const rel = getRelativeBadge(ev.startDate, ev.endDate, today);
          const isLast = idx === sorted.length - 1;

          return (
            <div
              key={ev.id}
              className={`relative flex items-center gap-3 py-2.5 first:pt-1 last:pb-1 ${
                rel.isPast ? "opacity-60" : ""
              }`}
            >
              {/* Left Date Column */}
              <div className="w-[78px] shrink-0 text-right font-mono text-[11px] font-bold tracking-tight text-black">
                {formatCompactDate(ev.startDate, ev.endDate)}
              </div>

              {/* Vertical Track & Node */}
              <div className="relative flex w-5 shrink-0 items-center justify-center self-stretch">
                {!isLast && (
                  <div className="absolute top-1/2 bottom-[-50%] w-[2.5px] bg-black" />
                )}
                {idx > 0 && (
                  <div className="absolute top-[-50%] bottom-1/2 w-[2.5px] bg-black" />
                )}
                <div
                  className="relative z-10 flex h-5 w-5 items-center justify-center rounded-full border-2 border-black"
                  style={{ backgroundColor: meta.bg }}
                >
                  {rel.isPast ? (
                    <Check className="h-3 w-3 stroke-[3] text-black" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-black" />
                  )}
                </div>
              </div>

              {/* Type Pill + Stage Title */}
              <div className="flex min-w-0 flex-1 flex-wrap sm:flex-nowrap items-center gap-2">
                <span
                  className="shrink-0 border-[1.5px] border-black px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase leading-none text-black"
                  style={{ backgroundColor: meta.bg }}
                >
                  {TIMETABLE_TYPE_LABEL[ev.type]}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs font-bold text-black">
                  {ev.label}
                </span>
              </div>

              {/* Right-aligned Relative Badge */}
              <span
                className="shrink-0 border-[1.5px] border-black px-2 py-0.5 font-mono text-[10px] font-bold leading-none text-black"
                style={{ backgroundColor: rel.bg }}
              >
                {rel.text}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
