"use client";

import React from "react";
import { Search, X } from "lucide-react";
import { HACKATHON_STATUSES, STATUS_LABELS, type HackathonStatus, type Mode } from "@/lib/types";
import { DEFAULT_FILTERS, filtersActive, type Filters } from "@/lib/agenda";

interface FilterBarProps {
  filters: Filters;
  onChange: (f: Filters) => void;
  shown: number;
  total: number;
}

const MODES: Mode[] = ["Online", "Offline", "Hybrid"];

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export function FilterBar({ filters, onChange, shown, total }: FilterBarProps) {
  const chip = (active: boolean) =>
    `shrink-0 border-[1.5px] border-black px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
      active ? "bg-black text-white" : "bg-white hover:bg-[#FFFDF7]"
    }`;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-1.5">
      <label className="flex items-center gap-1 border-2 border-black bg-white px-2 py-1">
        <Search className="h-3.5 w-3.5" />
        <input
          value={filters.query}
          onChange={(e) => onChange({ ...filters, query: e.target.value })}
          placeholder="Search title, theme, notes…"
          aria-label="Search hackathons"
          className="w-44 bg-transparent font-mono text-xs outline-none"
        />
      </label>
      {HACKATHON_STATUSES.map((s: HackathonStatus) => (
        <button
          key={s}
          type="button"
          className={chip(filters.statuses.includes(s))}
          onClick={() => onChange({ ...filters, statuses: toggle(filters.statuses, s) })}
        >
          {STATUS_LABELS[s]}
        </button>
      ))}
      <span className="mx-1 h-4 w-px bg-black" />
      {MODES.map((m) => (
        <button
          key={m}
          type="button"
          className={chip(filters.modes.includes(m))}
          onClick={() => onChange({ ...filters, modes: toggle(filters.modes, m) })}
        >
          {m}
        </button>
      ))}
      <button
        type="button"
        className={chip(filters.hideEnded)}
        onClick={() => onChange({ ...filters, hideEnded: !filters.hideEnded })}
      >
        Hide ended
      </button>
      {filtersActive(filters) && (
        <button
          type="button"
          onClick={() => onChange(DEFAULT_FILTERS)}
          className="flex items-center gap-0.5 font-mono text-[10px] font-bold underline"
        >
          <X className="h-3 w-3" /> Clear ({shown}/{total})
        </button>
      )}
    </div>
  );
}
