"use client";

import React, { useMemo } from "react";
import {
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  format,
  isSameMonth,
  parseISO,
} from "date-fns";
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon } from "lucide-react";
import type { Hackathon, HackathonEvent } from "@/lib/types";
import { EVENT_TYPE_META } from "@/lib/utils";

interface CalendarWorkspaceProps {
  hackathons: Hackathon[];
  currentMonth: Date;
  todayStr: string | null;
  onChangeMonth: (next: Date) => void;
  onSelectHackathon: (hackathonId: string) => void;
}

interface DayEventItem {
  hackathon: Hackathon;
  event: HackathonEvent;
  isContinuation: boolean;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CalendarWorkspace({
  hackathons,
  currentMonth,
  todayStr,
  onChangeMonth,
  onSelectHackathon,
}: CalendarWorkspaceProps) {
  const days = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const gridStart = startOfWeek(monthStart, { weekStartsOn: 0 });
    const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });
    return eachDayOfInterval({ start: gridStart, end: gridEnd });
  }, [currentMonth]);

  // Map YYYY-MM-DD -> array of events (handling multi-day spans)
  const eventsByDay = useMemo(() => {
    const map = new Map<string, DayEventItem[]>();

    for (const hackathon of hackathons) {
      for (const ev of hackathon.events) {
        try {
          const start = parseISO(ev.startDate);
          const end = ev.endDate ? parseISO(ev.endDate) : start;
          const spanEnd = end < start ? start : end;
          const spanDays = eachDayOfInterval({ start, end: spanEnd });

          spanDays.forEach((day, idx) => {
            const key = format(day, "yyyy-MM-dd");
            const existing = map.get(key) ?? [];
            existing.push({
              hackathon,
              event: ev,
              isContinuation: idx > 0,
            });
            map.set(key, existing);
          });
        } catch {
          // Ignore malformed dates
        }
      }
    }

    return map;
  }, [hackathons]);

  const handleGoToday = () => {
    const base = todayStr ? parseISO(todayStr) : new Date();
    onChangeMonth(startOfMonth(base));
  };

  return (
    <div className="flex h-full flex-col gap-4">
      {/* Top Toolbar: Month Navigation & Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-[3px] border-black bg-white p-3 md:p-4 nb-shadow">
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex h-10 w-10 items-center justify-center border-2 border-black bg-[#4ECDC4]">
            <CalendarIcon className="h-5 w-5 stroke-[2.5]" />
          </div>
          <div>
            <h2 className="text-xl md:text-2xl font-bold tracking-tight leading-none">
              {format(currentMonth, "MMMM yyyy")}
            </h2>
            <p className="font-mono text-[11px] text-neutral-600 mt-1">
              Click any event pill to inspect details
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Legend */}
          <div className="hidden xl:flex items-center gap-2 border-2 border-black bg-[#FFFDF7] px-2.5 py-1.5">
            {(
              [
                "registration_deadline",
                "hackathon_date",
                "submission",
                "other",
              ] as const
            ).map((type) => {
              const meta = EVENT_TYPE_META[type];
              return (
                <div key={type} className="flex items-center gap-1.5">
                  <span
                    className="h-3 w-3 border-[1.5px] border-black"
                    style={{ backgroundColor: meta.bg }}
                  />
                  <span className="font-mono text-[11px] font-bold">
                    {meta.label}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Navigation Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeMonth(subMonths(currentMonth, 1))}
              className="nb-btn flex h-9 w-9 items-center justify-center bg-white cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4 stroke-[2.5]" />
            </button>
            <button
              type="button"
              onClick={handleGoToday}
              className="nb-btn h-9 bg-[#FFDE00] px-3 font-mono text-xs font-bold uppercase cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => onChangeMonth(addMonths(currentMonth, 1))}
              className="nb-btn flex h-9 w-9 items-center justify-center bg-white cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4 stroke-[2.5]" />
            </button>
          </div>
        </div>
      </div>

      {/* Compact Legend for smaller screens */}
      <div className="flex xl:hidden flex-wrap items-center gap-3 border-2 border-black bg-white px-3 py-2 nb-shadow-sm">
        {(
          [
            "registration_deadline",
            "hackathon_date",
            "submission",
            "other",
          ] as const
        ).map((type) => {
          const meta = EVENT_TYPE_META[type];
          return (
            <div key={type} className="flex items-center gap-1.5">
              <span
                className="h-3 w-3 border-[1.5px] border-black"
                style={{ backgroundColor: meta.bg }}
              />
              <span className="font-mono text-[11px] font-bold">
                {meta.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* 7-Column Neobrutalist Calendar Grid */}
      <div className="flex flex-1 flex-col overflow-hidden border-[3px] border-black bg-white nb-shadow">
        {/* Weekday Headers */}
        <div className="grid grid-cols-7 border-b-[3px] border-black bg-black gap-[2px]">
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              className="bg-[#FFFDF7] py-2 text-center font-mono text-xs font-bold uppercase tracking-wider text-black"
            >
              {day}
            </div>
          ))}
        </div>

        {/* Day Cells */}
        <div className="grid flex-1 grid-cols-7 auto-rows-fr bg-black gap-[2px] overflow-y-auto">
          {days.map((day) => {
            const dateKey = format(day, "yyyy-MM-dd");
            const inCurrentMonth = isSameMonth(day, currentMonth);
            const isToday = todayStr === dateKey;
            const dayEvents = eventsByDay.get(dateKey) ?? [];

            return (
              <div
                key={dateKey}
                className={`min-h-[105px] flex flex-col p-1.5 transition-colors ${
                  isToday
                    ? "bg-[#FFF7AE]"
                    : inCurrentMonth
                    ? "bg-white"
                    : "bg-[#F3F1EA] text-neutral-500"
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={`inline-flex h-6 min-w-6 items-center justify-center px-1 font-mono text-xs font-bold ${
                      isToday
                        ? "border-2 border-black bg-[#FFDE00] text-black nb-shadow-sm"
                        : inCurrentMonth
                        ? "text-black"
                        : "text-neutral-500"
                    }`}
                  >
                    {format(day, "d")}
                  </span>
                  {isToday && (
                    <span className="font-mono text-[9px] font-bold uppercase tracking-wider bg-black text-[#FFDE00] px-1 py-0.5 leading-none">
                      TODAY
                    </span>
                  )}
                </div>

                {/* Event Pills */}
                <div className="flex flex-col gap-1 overflow-y-auto">
                  {dayEvents.map((item, idx) => {
                    const meta = EVENT_TYPE_META[item.event.type];
                    const past = todayStr !== null && dateKey < todayStr;
                    const archived = item.hackathon.status === "archived";
                    return (
                      <button
                        key={`${item.hackathon.id}-${item.event.id}-${idx}`}
                        type="button"
                        onClick={() => onSelectHackathon(item.hackathon.id)}
                        title={`${item.hackathon.title}: ${item.event.label}${item.event.time ? ` (${item.event.time})` : ""}`}
                        className={`group flex h-6 w-full items-center gap-1.5 overflow-hidden border-[1.5px] border-black px-1.5 text-left transition-transform hover:-translate-y-[1px] hover:nb-shadow-sm active:translate-y-0 cursor-pointer ${
                          past || archived ? "opacity-45 grayscale" : ""
                        }`}
                        style={{ backgroundColor: meta.bg, color: meta.text }}
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full border border-black"
                          style={{
                            backgroundColor: item.hackathon.color || "#FFFFFF",
                          }}
                        />
                        <span className="min-w-0 flex-1 truncate text-[11px] font-bold leading-none">
                          {item.isContinuation ? "↳ " : ""}
                          {item.hackathon.title}
                        </span>
                        {!item.isContinuation && (
                          <span className="hidden shrink-0 font-mono text-[9px] font-bold uppercase leading-none opacity-70 2xl:inline">
                            {meta.shortLabel}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
