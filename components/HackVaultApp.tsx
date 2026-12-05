"use client";

import React, { useState, useEffect, useCallback } from "react";
import { format } from "date-fns";
import { Menu, Plus } from "lucide-react";
import type { Hackathon } from "@/lib/types";
import { Sidebar } from "./Sidebar";

interface HackVaultAppProps {
  initialHackathons: Hackathon[];
}

export function HackVaultApp({ initialHackathons }: HackVaultAppProps) {
  const [hackathons] = useState<Hackathon[]>(initialHackathons);
  const [todayStr, setTodayStr] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [openWindowIds, setOpenWindowIds] = useState<string[]>([]);
  const [activeWindowId, setActiveWindowId] = useState<string | null>(null);

  // Prevent hydration mismatch by computing today's date only on the client
  useEffect(() => {
    setTodayStr(format(new Date(), "yyyy-MM-dd"));
  }, []);

  const handleSelectHackathon = useCallback((id: string) => {
    setOpenWindowIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setActiveWindowId(id);
  }, []);

  const handleOpenAddModal = useCallback(() => {
    // Wired in modal milestone
  }, []);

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

      <main className="relative flex flex-1 flex-col overflow-hidden">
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

        {/* Calendar Workspace Placeholder */}
        <div className="flex-1 overflow-auto p-4 md:p-6">
          <div className="nb-card p-6">
            <h2 className="text-2xl font-bold">Calendar Workspace</h2>
            <p className="mt-2 font-mono text-sm text-neutral-600">
              Loaded {hackathons.length} hackathons from local disk.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
