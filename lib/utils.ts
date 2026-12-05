import { differenceInCalendarDays, parseISO, format } from "date-fns";
import type { EventType, Hackathon, HackathonEvent } from "./types";

export const EVENT_TYPE_META: Record<
  EventType,
  { label: string; shortLabel: string; bg: string; text: string }
> = {
  registration_deadline: {
    label: "Registration",
    shortLabel: "Reg",
    bg: "#FF6B6B",
    text: "#000000",
  },
  hackathon_date: {
    label: "Hackathon",
    shortLabel: "Hack",
    bg: "#FFDE00",
    text: "#000000",
  },
  submission: {
    label: "Submission",
    shortLabel: "Sub",
    bg: "#4ECDC4",
    text: "#000000",
  },
  other: {
    label: "Milestone",
    shortLabel: "Event",
    bg: "#C4B5FD",
    text: "#000000",
  },
};

export const HACKATHON_COLORS = [
  "#FFDE00",
  "#FF6B6B",
  "#4ECDC4",
  "#C4B5FD",
  "#A7F3D0",
  "#FDBA74",
];

export interface StatusBadge {
  text: string;
  bg: string;
}

export function getHackathonStatusBadge(
  hackathon: Hackathon,
  todayStr: string | null
): StatusBadge {
  if (!todayStr || hackathon.events.length === 0) {
    return { text: "Saved", bg: "#FFFFFF" };
  }

  const today = parseISO(todayStr);

  // Check if any hackathon_date is currently live
  for (const ev of hackathon.events) {
    if (ev.type === "hackathon_date") {
      const start = parseISO(ev.startDate);
      const end = ev.endDate ? parseISO(ev.endDate) : start;
      if (
        differenceInCalendarDays(today, start) >= 0 &&
        differenceInCalendarDays(end, today) >= 0
      ) {
        return { text: "Live", bg: "#FFDE00" };
      }
    }
  }

  // Find nearest upcoming event
  const upcoming = hackathon.events
    .map((ev) => ({
      ev,
      diff: differenceInCalendarDays(parseISO(ev.startDate), today),
    }))
    .filter((item) => item.diff >= 0)
    .sort((a, b) => a.diff - b.diff);

  if (upcoming.length > 0) {
    const { ev, diff } = upcoming[0];
    const prefix = EVENT_TYPE_META[ev.type].shortLabel;
    const bg = EVENT_TYPE_META[ev.type].bg;
    if (diff === 0) {
      return { text: `${prefix}: Today`, bg };
    }
    return { text: `${prefix}: ${diff}d`, bg };
  }

  return { text: "Ended", bg: "#E5E7EB" };
}

export function sortEventsChronologically(
  events: HackathonEvent[]
): HackathonEvent[] {
  return [...events].sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function formatEventDateRange(startDate: string, endDate?: string): string {
  try {
    const start = parseISO(startDate);
    if (!endDate || endDate === startDate) {
      return format(start, "MMM d, yyyy");
    }
    const end = parseISO(endDate);
    if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
      return `${format(start, "MMM d")}–${format(end, "d, yyyy")}`;
    }
    return `${format(start, "MMM d")} – ${format(end, "MMM d, yyyy")}`;
  } catch {
    return endDate ? `${startDate} – ${endDate}` : startDate;
  }
}
