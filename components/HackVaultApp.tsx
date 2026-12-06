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
import { applyFilters, DEFAULT_FILTERS, type Filters } from "@/lib/agenda";
import type { Capture, Hackathon } from "@/lib/types";
import { sendCapture, splitTextAndUrl } from "@/lib/client/capture";
import { Sidebar } from "./Sidebar";
import { CalendarWorkspace } from "./CalendarWorkspace";
import { FloatingWindow } from "./FloatingWindow";
import { HackathonModal, type InboxDraft } from "./HackathonModal";
import { InboxView } from "./InboxView";
import { AgendaView } from "./AgendaView";
import { FilterBar } from "./FilterBar";
import { DiscoverView } from "./DiscoverView";
import { SettingsView } from "./SettingsView";
import { SmartInput } from "./SmartInput";
import { ViewTabs, type View } from "./ViewTabs";

interface HackVaultAppProps {
  initialHackathons: Hackathon[];
  initialCaptures: Capture[];
  initialMonthIso: string;
  initialView?: View;
  initialToast?: string | null;
}

const isBusy = (c: Capture) => c.status === "pending" || c.status === "processing";

const subscribeNoop = () => () => {};
const getClientToday = () => format(new Date(), "yyyy-MM-dd");
const getServerToday = () => null;

export function HackVaultApp({
  initialHackathons,
  initialCaptures,
  initialMonthIso,
  initialView = "calendar",
  initialToast = null,
}: HackVaultAppProps) {
  const [hackathons, setHackathons] = useState<Hackathon[]>(initialHackathons);
  const [captures, setCaptures] = useState<Capture[]>(initialCaptures);
  const [view, setView] = useState<View>(initialView);
  const [inboxDraft, setInboxDraft] = useState<InboxDraft | null>(null);
  const [toast, setToast] = useState<string | null>(initialToast);

  // Drop ?view=…&shared=… so a reload does not repeat the message.
  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }, []);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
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

  // Whether a dialog is open, read by the once-registered paste listener.
  const modalOpenRef = useRef(false);
  useEffect(() => {
    modalOpenRef.current = isModalOpen;
  }, [isModalOpen]);

  const upsertCapture = useCallback((c: Capture | null, removedId?: string) => {
    setCaptures((prev) => {
      if (removedId) return prev.filter((x) => x.id !== removedId);
      if (!c) return prev;
      if (c.status === "dismissed") return prev.filter((x) => x.id !== c.id);
      const i = prev.findIndex((x) => x.id === c.id);
      if (i === -1) return [c, ...prev];
      const next = [...prev];
      next[i] = c;
      return next;
    });
  }, []);

  const handleCaptured = useCallback(
    (c: Capture) => {
      upsertCapture(c);
      setToast("Added to Inbox — researching in the background");
    },
    [upsertCapture]
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Poll while something is being researched.
  const anyBusy = captures.some(isBusy);
  useEffect(() => {
    if (!anyBusy) return;
    const t = setInterval(async () => {
      try {
        const res = await fetch("/api/capture", { cache: "no-store" });
        if (res.ok) setCaptures((await res.json()).captures);
      } catch {
        /* offline; try again next tick */
      }
    }, 3000);
    return () => clearInterval(t);
  }, [anyBusy]);

  // Global Ctrl+V / Cmd+V: screenshots, links and text all go to the Inbox.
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
      // Never interrupt a dialog in progress.
      if (modalOpenRef.current) return;

      const data = e.clipboardData;
      if (!data) return;
      const images = Array.from(data.files).filter((f) => f.type.startsWith("image/"));
      const text = data.getData("text/plain");
      if (images.length === 0 && !text.trim()) return;
      e.preventDefault();

      sendCapture({ ...splitTextAndUrl(text), images })
        .then(handleCaptured)
        .catch((err) => setToast(`Could not add: ${(err as Error).message}`));
    };

    window.addEventListener("paste", handleGlobalPaste);
    return () => window.removeEventListener("paste", handleGlobalPaste);
  }, [handleCaptured]);

  const handleSelectHackathon = useCallback((id: string) => {
    setActiveHackathonId((prev) => (prev === id ? null : id));
  }, []);

  const handleOpenHackathon = useCallback((id: string) => {
    setActiveHackathonId(id);
  }, []);

  const handleReviewCapture = useCallback((c: Capture) => {
    if (!c.draft) return;
    setEditingHackathon(null);
    setPastedImageDataUrls([]);
    setInboxDraft({ captureId: c.id, draft: c.draft, screenshotUrls: c.input.imageUrls ?? [] });
    setIsModalOpen(true);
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
    setInboxDraft(null);
    setEditingHackathon(null);
    setPastedImageDataUrls([]);
    setIsModalOpen(true);
  }, []);

  const handleEditHackathon = useCallback((hackathon: Hackathon) => {
    setInboxDraft(null);
    setPastedImageDataUrls([]);
    setEditingHackathon(hackathon);
    setIsModalOpen(true);
  }, []);

  const handleModalSaved = useCallback(
    (saved: Hackathon, isEdit: boolean) => {
      if (inboxDraft) {
        const capId = inboxDraft.captureId;
        setCaptures((prev) =>
          prev.map((c) => (c.id === capId ? { ...c, status: "done", hackathonId: saved.id } : c))
        );
        setInboxDraft(null);
      }
      if (isEdit) {
        setHackathons((prev) =>
          prev.map((h) => (h.id === saved.id ? saved : h))
        );
      } else {
        setHackathons((prev) => [saved, ...prev]);
      }
      if (inboxDraft || !isEdit) {
        setView("calendar");
        handleOpenHackathon(saved.id);
      }
      setIsModalOpen(false);
      setPastedImageDataUrls([]);
      setEditingHackathon(null);
    },
    [handleOpenHackathon, inboxDraft]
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

  const handleHackathonUpdated = useCallback((saved: Hackathon) => {
    setHackathons((prev) => prev.map((h) => (h.id === saved.id ? saved : h)));
  }, []);

  const visibleHackathons = React.useMemo(
    () => applyFilters(hackathons, filters, todayStr),
    [hackathons, filters, todayStr]
  );

  const activeHackathon = activeHackathonId
    ? hackathons.find((h) => h.id === activeHackathonId) ?? null
    : null;

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-[#FFFDF7]">
      <Sidebar
        hackathons={visibleHackathons}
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

        {/* Capture bar + view switcher */}
        <div className="flex flex-col gap-2 border-b-[3px] border-black bg-white px-3 py-2.5 md:flex-row md:items-center md:px-5">
          <div className="md:max-w-xl md:flex-1">
            <SmartInput onCaptured={handleCaptured} />
          </div>
          <ViewTabs
            view={view}
            onChange={setView}
            inboxCount={captures.filter((c) => c.status !== "done").length}
            inboxAttention={captures.some((c) => c.status === "ready" || c.status === "needs_choice")}
          />
        </div>

        <div className="flex-1 overflow-auto p-3 md:p-5">
          {(view === "calendar" || view === "agenda") && (
            <FilterBar
              filters={filters}
              onChange={setFilters}
              shown={visibleHackathons.length}
              total={hackathons.length}
            />
          )}
          {view === "agenda" && (
            <AgendaView
              hackathons={visibleHackathons}
              todayStr={todayStr}
              onSelectHackathon={handleOpenHackathon}
            />
          )}
          {view === "settings" && <SettingsView />}
          {view === "discover" && (
            <DiscoverView
              savedUrls={hackathons.flatMap((h) => [h.canonicalUrl, ...h.links.map((l) => l.url)]).filter((u): u is string => Boolean(u))}
              onCaptured={handleCaptured}
            />
          )}
          {view === "calendar" && (
            <CalendarWorkspace
              hackathons={visibleHackathons}
              currentMonth={currentMonth}
              todayStr={todayStr}
              onChangeMonth={setCurrentMonth}
              onSelectHackathon={handleSelectHackathon}
            />
          )}
          {view === "inbox" && (
            <InboxView
              captures={captures}
              onReview={handleReviewCapture}
              onChanged={upsertCapture}
              onOpenHackathon={(id) => {
                setView("calendar");
                handleOpenHackathon(id);
              }}
            />
          )}
        </div>

        {toast && (
          <div
            role="status"
            className="pointer-events-none absolute bottom-5 left-1/2 z-40 -translate-x-1/2 border-[3px] border-black bg-[#FFDE00] px-4 py-2 font-mono text-xs font-bold nb-shadow-sm"
          >
            {toast}
          </div>
        )}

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
              onUpdated={handleHackathonUpdated}
            />
          )}
        </AnimatePresence>
      </main>

      {isModalOpen && (
        <HackathonModal
          key={editingHackathon?.id || inboxDraft?.captureId || "new"}
          inboxDraft={inboxDraft}
          isOpen={isModalOpen}
          pastedImageDataUrls={pastedImageDataUrls}
          editingHackathon={editingHackathon}
          onClose={() => {
            setInboxDraft(null);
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
