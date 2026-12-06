"use client";

import React from "react";
import { Plus, Terminal, X, ClipboardPaste } from "lucide-react";
import type { Hackathon } from "@/lib/types";
import { getHackathonStatusBadge } from "@/lib/utils";

interface SidebarProps {
  hackathons: Hackathon[];
  openWindowIds: string[];
  activeWindowId: string | null;
  todayStr: string | null;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onOpenAddModal: () => void;
  onSelectHackathon: (id: string) => void;
}

export function Sidebar({
  hackathons,
  openWindowIds,
  activeWindowId,
  todayStr,
  isOpenMobile,
  onCloseMobile,
  onOpenAddModal,
  onSelectHackathon,
}: SidebarProps) {
  return (
    <>
      {/* Mobile backdrop */}
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[300px] shrink-0 flex-col border-r-[3px] border-black bg-[#FFFDF7] transition-transform duration-200 lg:static lg:translate-x-0 ${
          isOpenMobile ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Top Branding & Primary CTA */}
        <div className="border-b-[3px] border-black bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center border-2 border-black bg-[#FFDE00] nb-shadow-sm">
                <Terminal className="h-5 w-5 stroke-[2.5]" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight leading-none">
                  HACKVAULT
                </h1>
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-neutral-600 mt-0.5">
                  Hackathon Tracker
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onCloseMobile}
              className="flex h-8 w-8 items-center justify-center border-2 border-black bg-white lg:hidden"
              aria-label="Close sidebar"
            >
              <X className="h-4 w-4 stroke-[2.5]" />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenAddModal}
            className="nb-btn mt-4 flex w-full items-center justify-center gap-2 bg-[#FFDE00] px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-black cursor-pointer"
          >
            <Plus className="h-4 w-4 stroke-[3]" />
            Scan Screenshot
          </button>

          <div className="mt-2.5 flex items-center justify-center gap-1.5 border border-dashed border-black/40 bg-[#FFFDF7] px-2 py-1 font-mono text-[11px] text-neutral-700">
            <ClipboardPaste className="h-3.5 w-3.5 shrink-0" />
            <span>Ctrl+V anywhere: screenshot, link or text</span>
          </div>
        </div>

        {/* Section Header */}
        <div className="flex items-center justify-between border-b-2 border-black bg-[#C4B5FD] px-4 py-2">
          <span className="font-mono text-xs font-bold uppercase tracking-wider">
            Saved Hackathons
          </span>
          <span className="border-2 border-black bg-white px-1.5 py-0.5 font-mono text-xs font-bold leading-none">
            {hackathons.length}
          </span>
        </div>

        {/* Compact Single-Line Rows */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
          {hackathons.length === 0 ? (
            <div className="border-2 border-dashed border-black bg-white p-4 text-center">
              <p className="text-sm font-bold">No hackathons yet</p>
              <p className="mt-1 font-mono text-xs text-neutral-600">
                Upload or paste a poster screenshot to extract dates!
              </p>
            </div>
          ) : (
            hackathons.map((hack) => {
              const badge = getHackathonStatusBadge(hack, todayStr);
              const isOpen = openWindowIds.includes(hack.id);
              const isActive = activeWindowId === hack.id;

              return (
                <button
                  key={hack.id}
                  type="button"
                  onClick={() => {
                    onSelectHackathon(hack.id);
                    onCloseMobile();
                  }}
                  className={`group flex h-10 w-full items-center justify-between gap-2 border-2 border-black px-2.5 text-left transition-all cursor-pointer ${
                    isActive
                      ? "bg-[#FFDE00] nb-shadow-sm -translate-x-[1px] -translate-y-[1px]"
                      : isOpen
                      ? "bg-white nb-shadow-sm"
                      : "bg-white hover:bg-[#FFFDF7] hover:nb-shadow-sm"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border-2 border-black"
                      style={{ backgroundColor: hack.color || "#FFDE00" }}
                    />
                    <span className="truncate text-sm font-bold text-black">
                      {hack.title}
                    </span>
                  </div>
                  <span
                    className="shrink-0 border-[1.5px] border-black px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-black"
                    style={{ backgroundColor: badge.bg }}
                  >
                    {badge.text}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="border-t-2 border-black bg-white px-4 py-2.5 font-mono text-[11px] text-neutral-600 flex items-center justify-between">
          <span>HACKVAULT · FREE TIER</span>
          <span className="font-bold text-black">● READY</span>
        </div>
      </aside>
    </>
  );
}
