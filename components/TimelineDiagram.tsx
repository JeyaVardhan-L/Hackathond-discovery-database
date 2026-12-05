"use client";

import React from "react";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { Check } from "lucide-react";
import type { HackathonEvent } from "@/lib/types";
import {
  EVENT_TYPE_META,
  formatEventDateRange,
  sortEventsChronologically,
} from "@/lib/utils";

interface TimelineDiagramProps {
  events: HackathonEvent[];
  todayStr: string | null;
}

export function TimelineDiagram({ events, todayStr }: TimelineDiagramProps) {
  const sorted = sortEventsChronologically(events);

  if (sorted.length === 0) {
    return (
      <div className="border-2 border-dashed border-black bg-[#FFFDF7] p-3 font-mono text-xs text-neutral-600">
        No timeline milestones recorded.
      </div>
    );
  }

  const today = todayStr ? parseISO(todayStr) : null;

  return (
    <div className="border-2 border-black bg-[#FFFDF7] p-3">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-black">
          Milestone Timeline
        </span>
        <span className="font-mono text-[10px] text-neutral-600">
          {sorted.length} {sorted.length === 1 ? "event" : "events"}
        </span>
      </div>

      {/* Horizontal scrollable node-and-connector diagram on md+, vertical stack on narrow */}
      <div className="overflow-x-auto pb-1">
        <div className="flex flex-col md:flex-row md:items-start gap-3 md:gap-0 min-w-0 md:min-w-max">
          {sorted.map((ev, idx) => {
            const meta = EVENT_TYPE_META[ev.type];
            const endCompareStr = ev.endDate || ev.startDate;
            const isPast =
              today !== null &&
              differenceInCalendarDays(parseISO(endCompareStr), today) < 0;
            const isLast = idx === sorted.length - 1;

            return (
              <div
                key={ev.id}
                className="relative flex md:flex-col items-start md:items-center md:w-[155px] shrink-0 gap-2.5 md:gap-0"
              >
                {/* Connector Line (Desktop Horizontal) */}
                {!isLast && (
                  <div className="hidden md:block absolute top-[13px] left-[calc(50%+14px)] right-[calc(-50%+14px)] h-[3px] bg-black" />
                )}

                {/* Connector Line (Mobile Vertical) */}
                {!isLast && (
                  <div className="md:hidden absolute left-[13px] top-[28px] bottom-[-12px] w-[3px] bg-black" />
                )}

                {/* Node Circle */}
                <div
                  className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-black ${
                    isPast ? "opacity-55" : "nb-shadow-sm"
                  }`}
                  style={{ backgroundColor: meta.bg }}
                  title={meta.label}
                >
                  {isPast ? (
                    <Check className="h-3.5 w-3.5 stroke-[3] text-black" />
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-black" />
                  )}
                </div>

                {/* Event Card */}
                <div
                  className={`md:mt-2 w-full border-2 border-black bg-white p-2 ${
                    isPast ? "opacity-65 bg-neutral-100" : "nb-shadow-sm"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className="border border-black px-1 py-0.5 font-mono text-[9px] font-bold uppercase leading-none"
                      style={{ backgroundColor: meta.bg }}
                    >
                      {meta.shortLabel}
                    </span>
                    {isPast && (
                      <span className="font-mono text-[9px] font-bold uppercase text-neutral-500">
                        PAST
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs font-bold leading-snug text-black line-clamp-2">
                    {ev.label}
                  </p>
                  <p className="mt-1 font-mono text-[10px] font-bold text-neutral-700">
                    {formatEventDateRange(ev.startDate, ev.endDate)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
