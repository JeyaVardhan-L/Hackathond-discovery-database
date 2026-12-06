"use client";

import React from "react";
import { CalendarDays, Compass, Inbox, ListTodo, Settings } from "lucide-react";

export type View = "calendar" | "agenda" | "inbox" | "discover" | "settings";

interface ViewTabsProps {
  view: View;
  onChange: (v: View) => void;
  inboxCount: number;
  /** Something in the inbox is waiting for you. */
  inboxAttention: boolean;
}

const TABS: { id: View; label: string; icon: typeof Inbox }[] = [
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "agenda", label: "Agenda", icon: ListTodo },
  { id: "inbox", label: "Inbox", icon: Inbox },
  { id: "discover", label: "Discover", icon: Compass },
  { id: "settings", label: "Settings", icon: Settings },
];

export function ViewTabs({ view, onChange, inboxCount, inboxAttention }: ViewTabsProps) {
  return (
    <nav className="flex gap-1.5 overflow-x-auto md:ml-auto" aria-label="Views">
      {TABS.map(({ id, label, icon: Icon }) => {
        const active = view === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            aria-current={active ? "page" : undefined}
            className={`flex shrink-0 items-center gap-1.5 border-2 border-black px-2.5 py-1.5 text-xs font-bold uppercase transition-all ${
              active ? "bg-black text-white" : "bg-white hover:bg-[#FFFDF7]"
            }`}
          >
            <Icon className="h-3.5 w-3.5 stroke-[2.5]" />
            {label}
            {id === "inbox" && inboxCount > 0 && (
              <span
                className={`border-[1.5px] border-black px-1 font-mono text-[10px] leading-tight text-black ${
                  inboxAttention ? "bg-[#FFDE00]" : "bg-white"
                }`}
              >
                {inboxCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
