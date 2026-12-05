"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { format, parseISO, startOfMonth } from "date-fns";
import { AnimatePresence } from "framer-motion";
import { Menu, Plus } from "lucide-react";
import type { Hackathon } from "@/lib/types";
import { Sidebar } from "./Sidebar";
import { CalendarWorkspace } from "./CalendarWorkspace";
import { FloatingWindow } from "./FloatingWindow";

interface HackVaultAppProps {
  initialHackathons: Hackathon[];
  initialMonthIso: string;
}

export function HackVaultApp({
  initialHackathons,
  initialMonthIso,
}: HackVaultAppProps) {
  const [hackathons, setHackathons] = useState<Hackathon[]>(initialHackathons);
  const [currentMonth, setCurrentMonth] = useState<Date>(() =>
    startOfMonth(parseISO(initialMonthIso))
  );
  const [todayStr, setTodayStr] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Ordered list of open window IDs; index determines z-index (last = frontmost)
  const [openWindowIds, setOpenWindowIds] = useState<string[]>([]);
  const workspaceRef = useRef<HTMLDivElement | null>(null);

  // Prevent hydration mismatch by computing today's date only on the client
  useEffect(() => {
    setTodayStr(format(new Date(), "yyyy-MM-dd"));
  }, []);

  const handleSelectHackathon = useCallback((id: string) => {
    setOpenWindowIds((prev) => {
      const without = prev.filter((item) => item !== id);
      return [...without, id];
    });
  }, []);

  const handleCloseWindow = useCallback((id: string) => {
    setOpenWindowIds((prev) => prev.filter((item) => item !== id));
  }, []);

  const handleDeleteHackathon = useCallback(async (id: string) => {
    const res = await fetch(`/api/hackathons/${id}`, { method: "DELETE" });
    if (res.ok) {
      setHackathons((prev) => prev.filter((h) => h.id !== id));
      setOpenWindowIds((prev) => prev.filter((w) => w !== id));
    }
  }, []);

  const handleOpenAddModal = useCallback(() => {
    // Wired in modal milestone
  }, []);

  const handleEditHackathon = useCallback((_hackathon: Hackathon) => {
    // Wired in modal milestone
  }, []);

  const activeWindowId =
    openWindowIds.length > 0 ? openWindowIds[openWindowIds.length - 1] : null;

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-[#FFFDF7]">
      <Sidebar
        hackathons={hackathons}
        openWindowIds={openWindowIds}
        activeWindowId={activeWindowId}
        todayStr={todayStr}
        isOpenMobile={isSidebarOpen}
        onCloseMobile={() => setIsSidebarOpen(false)}
        onOpenAddModal={handleOpenAddModal}
        onSelectHackathon={handleSelectHackathon}
      />

      <main
        ref={workspaceRef}
        className="relative flex flex-1 flex-col overflow-hidden"
      >
        {/* Mobile Top Bar */}
        <header className="flex items-center justify-between border-b-[3px] border-black bg-white px-4 py-2.5 lg:hidden">
          <button
            type="button"
            onClick={() => setIsSidebarOpen(true)}
            className="nb-btn flex items-center gap-2 bg-white px-3 py-1.5 text-sm font-bold"
          >
            <Menu className="h-4 w-4 stroke-[2.5]" />
            HACKVAULT
          </button>
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="nb-btn flex items-center gap-1.5 bg-[#FFDE00] px-3 py-1.5 text-xs font-bold uppercase"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            Scan
          </button>
        </header>

        {/* Calendar Workspace */}
        <div className="flex-1 overflow-auto p-3 md:p-5">
          <CalendarWorkspace
            hackathons={hackathons}
            currentMonth={currentMonth}
            todayStr={todayStr}
            onChangeMonth={setCurrentMonth}
            onSelectHackathon={handleSelectHackathon}
          />
        </div>

        {/* Floating macOS-Style Hackathon Windows */}
        <AnimatePresence>
          {openWindowIds.map((winId, idx) => {
            const hack = hackathons.find((h) => h.id === winId);
            if (!hack) return null;
            return (
              <FloatingWindow
                key={hack.id}
                hackathon={hack}
                zIndex={30 + idx}
                initialOffsetIndex={idx}
                todayStr={todayStr}
                constraintsRef={workspaceRef}
                onFocus={() => handleSelectHackathon(hack.id)}
                onClose={() => handleCloseWindow(hack.id)}
                onEdit={handleEditHackathon}
                onDelete={handleDeleteHackathon}
              />
            );
          })}
        </AnimatePresence>
      </main>
    </div>
  );
}
