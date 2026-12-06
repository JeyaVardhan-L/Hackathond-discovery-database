"use client";

import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useSyncExternalStore,
} from "react";
import { format, parseISO, startOfMonth } from "date-fns";
import { AnimatePresence } from "framer-motion";
import { Menu, Plus } from "lucide-react";
import type { Hackathon } from "@/lib/types";
import { Sidebar } from "./Sidebar";
import { CalendarWorkspace } from "./CalendarWorkspace";
import { FloatingWindow } from "./FloatingWindow";
import { HackathonModal } from "./HackathonModal";

interface HackVaultAppProps {
  initialHackathons: Hackathon[];
  initialMonthIso: string;
}

const subscribeNoop = () => () => {};
const getClientToday = () => format(new Date(), "yyyy-MM-dd");
const getServerToday = () => null;

export function HackVaultApp({
  initialHackathons,
  initialMonthIso,
}: HackVaultAppProps) {
  const [hackathons, setHackathons] = useState<Hackathon[]>(initialHackathons);
  const [currentMonth, setCurrentMonth] = useState<Date>(() =>
    startOfMonth(parseISO(initialMonthIso))
  );
  const todayStr = useSyncExternalStore(
    subscribeNoop,
    getClientToday,
    getServerToday
  );
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Single active floating window
  const [activeHackathonId, setActiveHackathonId] = useState<string | null>(
    null
  );
  const workspaceRef = useRef<HTMLDivElement | null>(null);

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [pastedImageDataUrls, setPastedImageDataUrls] = useState<string[]>([]);
  const [editingHackathon, setEditingHackathon] = useState<Hackathon | null>(
    null
  );

  // Latest edit state, readable from the once-registered paste listener.
  const editingRef = useRef<Hackathon | null>(null);
  useEffect(() => {
    editingRef.current = isModalOpen ? editingHackathon : null;
  }, [isModalOpen, editingHackathon]);

  // Global Ctrl+V / Cmd+V clipboard paste listener for images
  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      // Let normal paste work inside text fields.
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      // Never throw away an edit in progress.
      if (editingRef.current) return;

      const items = e.clipboardData?.items;
      if (!items) return;

      const imageFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }

      if (imageFiles.length === 0) return;
      e.preventDefault();

      Promise.all(
        imageFiles.map(
          (file) =>
            new Promise<string | null>((resolve) => {
              const reader = new FileReader();
              reader.onload = () =>
                resolve(typeof reader.result === "string" ? reader.result : null);
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(file);
            })
        )
      ).then((results) => {
        const valid = results.filter((r): r is string => Boolean(r));
        if (valid.length === 0) return;
        setEditingHackathon(null);
        setPastedImageDataUrls((prev) => [...prev, ...valid]);
        setIsModalOpen(true);
      });
    };

    window.addEventListener("paste", handleGlobalPaste);
    return () => window.removeEventListener("paste", handleGlobalPaste);
  }, []);

  const handleSelectHackathon = useCallback((id: string) => {
    setActiveHackathonId((prev) => (prev === id ? null : id));
  }, []);

  const handleOpenHackathon = useCallback((id: string) => {
    setActiveHackathonId(id);
  }, []);

  const handleCloseWindow = useCallback(() => {
    setActiveHackathonId(null);
  }, []);

  const handleDeleteHackathon = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/hackathons/${id}`, { method: "DELETE" });
      if (res.ok || res.status === 404) {
        setHackathons((prev) => prev.filter((h) => h.id !== id));
        setActiveHackathonId((prev) => (prev === id ? null : prev));
        return;
      }
      const data = await res.json().catch(() => ({}));
      window.alert(data.error || "Failed to delete hackathon. Please try again.");
    } catch {
      window.alert("Network error: could not delete hackathon.");
    }
  }, []);

  const handleOpenAddModal = useCallback(() => {
    setEditingHackathon(null);
    setPastedImageDataUrls([]);
    setIsModalOpen(true);
  }, []);

  const handleEditHackathon = useCallback((hackathon: Hackathon) => {
    setPastedImageDataUrls([]);
    setEditingHackathon(hackathon);
    setIsModalOpen(true);
  }, []);

  const handleModalSaved = useCallback(
    (saved: Hackathon, isEdit: boolean) => {
      if (isEdit) {
        setHackathons((prev) =>
          prev.map((h) => (h.id === saved.id ? saved : h))
        );
      } else {
        setHackathons((prev) => [saved, ...prev]);
        handleOpenHackathon(saved.id);
      }
      setIsModalOpen(false);
      setPastedImageDataUrls([]);
      setEditingHackathon(null);
    },
    [handleOpenHackathon]
  );

  const handleModalSavedBatch = useCallback(
    (savedList: Hackathon[]) => {
      if (savedList.length > 0) {
        setHackathons((prev) => [...savedList, ...prev]);
        handleOpenHackathon(savedList[0].id);
      }
      setIsModalOpen(false);
      setPastedImageDataUrls([]);
      setEditingHackathon(null);
    },
    [handleOpenHackathon]
  );

  const activeHackathon = activeHackathonId
    ? hackathons.find((h) => h.id === activeHackathonId) ?? null
    : null;

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-[#FFFDF7]">
      <Sidebar
        hackathons={hackathons}
        openWindowIds={activeHackathonId ? [activeHackathonId] : []}
        activeWindowId={activeHackathonId}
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

        {/* Single Active Floating macOS-Style Hackathon Window */}
        <AnimatePresence mode="wait">
          {activeHackathon && (
            <FloatingWindow
              key={activeHackathon.id}
              hackathon={activeHackathon}
              todayStr={todayStr}
              constraintsRef={workspaceRef}
              onClose={handleCloseWindow}
              onEdit={handleEditHackathon}
              onDelete={handleDeleteHackathon}
            />
          )}
        </AnimatePresence>
      </main>

      {isModalOpen && (
        <HackathonModal
          key={editingHackathon?.id || "new"}
          isOpen={isModalOpen}
          pastedImageDataUrls={pastedImageDataUrls}
          editingHackathon={editingHackathon}
          onClose={() => {
            setIsModalOpen(false);
            setPastedImageDataUrls([]);
            setEditingHackathon(null);
          }}
          onSaved={handleModalSaved}
          onSavedBatch={handleModalSavedBatch}
        />
      )}
    </div>
  );
}
