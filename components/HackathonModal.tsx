"use client";

import React, { useState, useRef, useCallback } from "react";
import { format } from "date-fns";
import {
  X,
  Upload,
  Sparkles,
  Plus,
  Trash2,
  AlertTriangle,
  FileEdit,
  ChevronDown,
  ChevronUp,
  Globe,
  Layers,
  Images,
} from "lucide-react";
import type {
  EventType,
  ExtractedHackathon,
  Hackathon,
  HackathonEvent,
  HackathonLink,
} from "@/lib/types";
import { HACKATHON_COLORS, formatEventDateRange } from "@/lib/utils";

/** A background-processed Inbox capture opened for review. */
export interface InboxDraft {
  captureId: string;
  draft: ExtractedHackathon;
  screenshotUrls: string[];
}

interface HackathonModalProps {
  inboxDraft?: InboxDraft | null;
  isOpen: boolean;
  pastedImageDataUrls: string[];
  editingHackathon: Hackathon | null;
  onClose: () => void;
  onSaved: (hackathon: Hackathon, isEdit: boolean) => void;
  onSavedBatch: (hackathons: Hackathon[]) => void;
}

interface FormState {
  title: string;
  organizer: string;
  summary: string;
  mode: "Online" | "Offline" | "Hybrid" | "Unknown";
  prizePool: string;
  teamSize: string;
  color: string;
  links: HackathonLink[];
  events: HackathonEvent[];
  webResearched?: boolean;
  sources?: string[];
  location: string;
  eligibility: string;
  /** comma-separated */
  themes: string;
  canonicalUrl?: string;
  prizeValue?: number;
  warnings?: string[];
  duplicateOfId?: string | null;
}

/** Fields beyond the original form, sent with every save. */
function extraPayload(f: FormState) {
  const themes = f.themes
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  return {
    location: f.location.trim() || undefined,
    eligibility: f.eligibility.trim() || undefined,
    themes: themes.length ? themes : undefined,
    canonicalUrl: f.canonicalUrl || undefined,
    prizeValue: f.prizeValue ?? undefined,
    warnings: f.warnings?.length ? f.warnings : undefined,
  };
}

interface BatchItem {
  localId: string;
  imageDataUrl: string;
  form: FormState;
  error?: string;
  expanded: boolean;
}

const EMPTY_FORM: FormState = {
  title: "",
  organizer: "",
  summary: "",
  mode: "Online",
  prizePool: "",
  teamSize: "",
  color: "#FFDE00",
  links: [],
  events: [],
  location: "",
  eligibility: "",
  themes: "",
};

function makeLocalId(): string {
  return `ev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function extractedToForm(ext: ExtractedHackathon, colorIdx = 0): FormState {
  return {
    title: ext.title || "",
    organizer: ext.organizer || "",
    summary: ext.summary || "",
    mode: ext.mode || "Unknown",
    prizePool: ext.prizePool || "",
    teamSize: ext.teamSize || "",
    color: HACKATHON_COLORS[colorIdx % HACKATHON_COLORS.length],
    links: ext.links || [],
    events: (ext.events || []).map((ev, idx) => ({
      id: `${makeLocalId()}-${idx}`,
      label: ev.label,
      startDate: ev.startDate,
      endDate: ev.endDate || "",
      type: ev.type,
      time: ev.time || undefined,
      timezone: ev.timezone || undefined,
      evidence: ev.evidence || undefined,
      confidence: ev.confidence || undefined,
      sourceUrl: ev.sourceUrl || undefined,
    })),
    webResearched: ext.webResearched,
    sources: ext.sources,
    location: [ext.location, ext.country].filter(Boolean).join(", "),
    eligibility: ext.eligibility || "",
    themes: (ext.themes || []).join(", "),
    canonicalUrl: ext.canonicalUrl || undefined,
    prizeValue: ext.prizeValue ?? undefined,
    warnings: ext.warnings,
    duplicateOfId: ext.duplicateOfId,
  };
}

export function HackathonModal({
  inboxDraft = null,
  isOpen,
  pastedImageDataUrls,
  editingHackathon,
  onClose,
  onSaved,
  onSavedBatch,
}: HackathonModalProps) {
  const [uploadMode, setUploadMode] = useState<"batch" | "single">("batch");
  const [step, setStep] = useState<
    "upload" | "scanning" | "review" | "batch-review"
  >(() => (editingHackathon || inboxDraft ? "review" : "upload"));
  const [mergeIntoDuplicate, setMergeIntoDuplicate] = useState(false);

  const [localImages, setLocalImages] = useState<string[]>([]);
  const [removedPastedCount, setRemovedPastedCount] = useState<Set<number>>(
    () => new Set()
  );

  const [retainedUrls, setRetainedUrls] = useState<string[]>(() => {
    if (inboxDraft) return inboxDraft.screenshotUrls;
    if (!editingHackathon) return [];
    if (editingHackathon.screenshotUrls?.length) {
      return editingHackathon.screenshotUrls;
    }
    return editingHackathon.screenshotUrl ? [editingHackathon.screenshotUrl] : [];
  });

  const [scanProgress, setScanProgress] = useState<{
    done: number;
    total: number;
    label: string;
  }>({ done: 0, total: 0, label: "" });

  const [batchItems, setBatchItems] = useState<BatchItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const [form, setForm] = useState<FormState>(() => {
    if (editingHackathon) {
      return {
        title: editingHackathon.title,
        organizer: editingHackathon.organizer,
        summary: editingHackathon.summary,
        mode: editingHackathon.mode,
        prizePool: editingHackathon.prizePool || "",
        teamSize: editingHackathon.teamSize || "",
        color: editingHackathon.color || "#FFDE00",
        links: editingHackathon.links.map((l) => ({ ...l })),
        events: editingHackathon.events.map((ev) => ({
          ...ev,
          endDate: ev.endDate || "",
        })),
        webResearched: editingHackathon.webResearched,
        sources: editingHackathon.sources,
        location: editingHackathon.location || "",
        eligibility: editingHackathon.eligibility || "",
        themes: (editingHackathon.themes || []).join(", "),
        canonicalUrl: editingHackathon.canonicalUrl,
        prizeValue: editingHackathon.prizeValue,
        warnings: editingHackathon.warnings,
      };
    }
    if (inboxDraft) return extractedToForm(inboxDraft.draft, Math.floor(Math.random() * HACKATHON_COLORS.length));
    return EMPTY_FORM;
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activePasted = pastedImageDataUrls.filter(
    (_, idx) => !removedPastedCount.has(idx)
  );
  const queuedImages = [...activePasted, ...localImages];

  const runSingleExtraction = useCallback(async (images: string[]) => {
    if (images.length === 0) return;
    setStep("scanning");
    setScanProgress({
      done: 0,
      total: 1,
      label: `Analyzing ${images.length} screenshot(s) & web researching...`,
    });
    setErrorMsg(null);
    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to extract details from screenshots.");
        setStep("review");
        return;
      }

      const ext = data.extracted as ExtractedHackathon;
      setForm(
        extractedToForm(ext, Math.floor(Math.random() * HACKATHON_COLORS.length))
      );
      setStep("review");
    } catch {
      setErrorMsg("Network error while scanning screenshots.");
      setStep("review");
    }
  }, []);

  const runBatchExtraction = useCallback(async (images: string[]) => {
    if (images.length === 0) return;
    setStep("scanning");
    setErrorMsg(null);
    const total = images.length;
    setScanProgress({
      done: 0,
      total,
      label: `Scanning 1 of ${total}: Vision & Web researching...`,
    });

    const results: BatchItem[] = new Array(total);
    let completed = 0;

    // Process 2 at a time for fast yet respectful concurrency
    const concurrency = 2;
    let cursor = 0;

    const worker = async () => {
      while (cursor < total) {
        const idx = cursor++;
        const imgUrl = images[idx];
        setScanProgress({
          done: completed,
          total,
          label: `Scanning ${Math.min(completed + 1, total)} of ${total}: Web researching...`,
        });

        try {
          const res = await fetch("/api/extract", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ images: [imgUrl] }),
          });
          const data = await res.json();
          if (!res.ok) {
            results[idx] = {
              localId: makeLocalId(),
              imageDataUrl: imgUrl,
              form: {
                ...EMPTY_FORM,
                title: `Hackathon #${idx + 1}`,
                color: HACKATHON_COLORS[idx % HACKATHON_COLORS.length],
              },
              error: data.error || "Extraction failed — edit manually",
              expanded: true,
            };
          } else {
            const ext = data.extracted as ExtractedHackathon;
            results[idx] = {
              localId: makeLocalId(),
              imageDataUrl: imgUrl,
              form: extractedToForm(ext, idx),
              expanded: false,
            };
          }
        } catch {
          results[idx] = {
            localId: makeLocalId(),
            imageDataUrl: imgUrl,
            form: {
              ...EMPTY_FORM,
              title: `Hackathon #${idx + 1}`,
              color: HACKATHON_COLORS[idx % HACKATHON_COLORS.length],
            },
            error: "Network error — edit manually",
            expanded: true,
          };
        }

        completed++;
        setScanProgress({
          done: completed,
          total,
          label:
            completed < total
              ? `Scanning ${completed + 1} of ${total}: Web researching...`
              : `Completed ${total} of ${total}!`,
        });
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, total) }, () => worker())
    );

    setBatchItems(results);
    setStep("batch-review");
  }, []);

  const handleFiles = useCallback((files: FileList | File[]) => {
    const validFiles = Array.from(files).filter((f) =>
      f.type.startsWith("image/")
    );
    if (validFiles.length === 0) {
      setErrorMsg("Please select valid image files (PNG, JPG, WebP).");
      return;
    }
    setErrorMsg(null);

    Promise.all(
      validFiles.map(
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
      const urls = results.filter((r): r is string => Boolean(r));
      if (urls.length > 0) {
        setLocalImages((prev) => [...prev, ...urls]);
      }
    });
  }, []);

  const handleRemoveQueuedImage = (queuedIdx: number) => {
    if (queuedIdx < activePasted.length) {
      let seen = 0;
      for (let i = 0; i < pastedImageDataUrls.length; i++) {
        if (!removedPastedCount.has(i)) {
          if (seen === queuedIdx) {
            setRemovedPastedCount((prev) => {
              const next = new Set(prev);
              next.add(i);
              return next;
            });
            break;
          }
          seen++;
        }
      }
    } else {
      const localIdx = queuedIdx - activePasted.length;
      setLocalImages((prev) => prev.filter((_, i) => i !== localIdx));
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (e.dataTransfer.files?.length) {
      handleFiles(e.dataTransfer.files);
    }
  };

  // Single form event/link helpers
  const handleAddEvent = () => {
    setForm((prev) => ({
      ...prev,
      events: [
        ...prev.events,
        {
          id: makeLocalId(),
          label: "New Milestone",
          // Local date, not UTC (toISOString can be off by a day).
          startDate: format(new Date(), "yyyy-MM-dd"),
          endDate: "",
          type: "other",
        },
      ],
    }));
  };

  const handleUpdateEvent = (idx: number, patch: Partial<HackathonEvent>) => {
    setForm((prev) => ({
      ...prev,
      events: prev.events.map((ev, i) => (i === idx ? { ...ev, ...patch } : ev)),
    }));
  };

  const handleRemoveEvent = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      events: prev.events.filter((_, i) => i !== idx),
    }));
  };

  const handleAddLink = () => {
    setForm((prev) => ({
      ...prev,
      links: [...prev.links, { label: "Website", url: "https://" }],
    }));
  };

  const handleUpdateLink = (idx: number, patch: Partial<HackathonLink>) => {
    setForm((prev) => ({
      ...prev,
      links: prev.links.map((l, i) => (i === idx ? { ...l, ...patch } : l)),
    }));
  };

  const handleRemoveLink = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      links: prev.links.filter((_, i) => i !== idx),
    }));
  };

  // Batch item helpers
  const updateBatchItemForm = (localId: string, patch: Partial<FormState>) => {
    setBatchItems((prev) =>
      prev.map((item) =>
        item.localId === localId
          ? { ...item, form: { ...item.form, ...patch } }
          : item
      )
    );
  };

  const toggleBatchExpand = (localId: string) => {
    setBatchItems((prev) =>
      prev.map((item) =>
        item.localId === localId ? { ...item, expanded: !item.expanded } : item
      )
    );
  };

  const removeBatchItem = (localId: string) => {
    setBatchItems((prev) => prev.filter((item) => item.localId !== localId));
  };

  const handleSaveBatch = async () => {
    if (batchItems.length === 0) return;
    setIsSaving(true);
    setErrorMsg(null);
    const savedHackathons: Hackathon[] = [];

    try {
      for (const item of batchItems) {
        const f = item.form;
        const cleanEvents = f.events
          .filter(
            (ev) => ev.label.trim() && /^\d{4}-\d{2}-\d{2}$/.test(ev.startDate)
          )
          .map((ev) => ({
            ...ev,
            endDate:
              ev.endDate && /^\d{4}-\d{2}-\d{2}$/.test(ev.endDate)
                ? ev.endDate
                : undefined,
          }));
        const cleanLinks = f.links.filter(
          (l) => l.label.trim() && l.url.trim()
        );

        const res = await fetch("/api/hackathons", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: f.title.trim() || "Untitled Hackathon",
            organizer: f.organizer.trim() || "Unknown Organizer",
            summary: f.summary.trim(),
            mode: f.mode,
            prizePool: f.prizePool.trim() || undefined,
            teamSize: f.teamSize.trim() || undefined,
            color: f.color,
            links: cleanLinks,
            events: cleanEvents,
            screenshotDataUrls: [item.imageDataUrl],
            webResearched: f.webResearched,
            sources: f.sources,
            ...extraPayload(f),
          }),
        });

        const data = await res.json();
        if (res.ok && data.hackathon) {
          savedHackathons.push(data.hackathon);
        }
      }

      if (savedHackathons.length === 0) {
        setErrorMsg("Failed to save batch hackathons.");
        return;
      }
      onSavedBatch(savedHackathons);
    } catch {
      setErrorMsg("Network error while saving batch hackathons.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setErrorMsg("Hackathon title is required.");
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);

    try {
      const cleanEvents = form.events
        .filter(
          (ev) => ev.label.trim() && /^\d{4}-\d{2}-\d{2}$/.test(ev.startDate)
        )
        .map((ev) => ({
          ...ev,
          endDate:
            ev.endDate && /^\d{4}-\d{2}-\d{2}$/.test(ev.endDate)
              ? ev.endDate
              : undefined,
        }));

      const cleanLinks = form.links.filter(
        (l) => l.label.trim() && l.url.trim()
      );

      if (inboxDraft) {
        const res = await fetch(`/api/capture/${inboxDraft.captureId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "accept",
            mergeIntoId: mergeIntoDuplicate && form.duplicateOfId ? form.duplicateOfId : undefined,
            hackathon: {
              title: form.title.trim(),
              organizer: form.organizer.trim() || "Unknown Organizer",
              summary: form.summary.trim(),
              mode: form.mode,
              prizePool: form.prizePool.trim() || undefined,
              teamSize: form.teamSize.trim() || undefined,
              color: form.color,
              links: cleanLinks,
              events: cleanEvents,
              existingScreenshotUrls: retainedUrls,
              screenshotDataUrls: queuedImages.length > 0 ? queuedImages : undefined,
              webResearched: form.webResearched,
              sources: form.sources,
              ...extraPayload(form),
            },
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || "Failed to save hackathon.");
          return;
        }
        onSaved(data.hackathon, Boolean(data.merged));
      } else if (editingHackathon) {
        const res = await fetch(`/api/hackathons/${editingHackathon.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: form.title.trim(),
            organizer: form.organizer.trim() || "Unknown Organizer",
            summary: form.summary.trim(),
            mode: form.mode,
            prizePool: form.prizePool.trim() || undefined,
            teamSize: form.teamSize.trim() || undefined,
            color: form.color,
            links: cleanLinks,
            events: cleanEvents,
            ...extraPayload(form),
            retainedScreenshotUrls: retainedUrls,
            screenshotDataUrls:
              queuedImages.length > 0 ? queuedImages : undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || "Failed to update hackathon.");
          return;
        }
        onSaved(data.hackathon, true);
      } else {
        const res = await fetch("/api/hackathons", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: form.title.trim(),
            organizer: form.organizer.trim() || "Unknown Organizer",
            summary: form.summary.trim(),
            mode: form.mode,
            prizePool: form.prizePool.trim() || undefined,
            teamSize: form.teamSize.trim() || undefined,
            color: form.color,
            links: cleanLinks,
            events: cleanEvents,
            screenshotDataUrls:
              queuedImages.length > 0 ? queuedImages : undefined,
            webResearched: form.webResearched,
            sources: form.sources,
            ...extraPayload(form),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || "Failed to save hackathon.");
          return;
        }
        onSaved(data.hackathon, false);
      }
    } catch {
      setErrorMsg("Failed to save hackathon to local storage.");
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const totalPreviewCount = retainedUrls.length + queuedImages.length;
  const progressPct =
    scanProgress.total > 0
      ? Math.round((scanProgress.done / scanProgress.total) * 100)
      : 0;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3 md:p-6">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col border-[3px] border-black bg-[#FFFDF7] shadow-[8px_8px_0px_#000000]">
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between border-b-[3px] border-black bg-[#FFDE00] px-4 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 stroke-[2.5]" />
            <h2 className="text-base md:text-lg font-bold uppercase tracking-wide">
              {editingHackathon
                ? "Edit Hackathon"
                : step === "upload"
                ? "Scan Hackathon Screenshots"
                : step === "scanning"
                ? "Vision + Web Research..."
                : step === "batch-review"
                ? `Batch Review (${batchItems.length})`
                : "Review & Save to Calendar"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="nb-btn flex h-8 w-8 items-center justify-center bg-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4 stroke-[2.5]" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6">
          {errorMsg && (
            <div className="mb-4 flex items-start gap-2.5 border-2 border-black bg-[#FF6B6B] p-3 text-black nb-shadow-sm">
              <AlertTriangle className="h-5 w-5 shrink-0 stroke-[2.5] mt-0.5" />
              <div className="text-xs font-bold leading-relaxed">
                {errorMsg}
              </div>
            </div>
          )}

          {/* STEP 1: UPLOAD / QUEUE */}
          {step === "upload" && (
            <div className="space-y-4">
              {/* Mode Toggle */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border-2 border-black bg-white p-2">
                <button
                  type="button"
                  onClick={() => setUploadMode("batch")}
                  className={`flex items-center gap-2 border-2 border-black px-3 py-2 text-left transition-all cursor-pointer ${
                    uploadMode === "batch"
                      ? "bg-[#FFDE00] nb-shadow-sm"
                      : "bg-[#FFFDF7] opacity-75 hover:opacity-100"
                  }`}
                >
                  <Layers className="h-4 w-4 shrink-0 stroke-[2.5]" />
                  <div>
                    <p className="text-xs font-bold uppercase">
                      Batch Mode (Default)
                    </p>
                    <p className="font-mono text-[10px] text-neutral-700">
                      Each screenshot = 1 separate hackathon
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setUploadMode("single")}
                  className={`flex items-center gap-2 border-2 border-black px-3 py-2 text-left transition-all cursor-pointer ${
                    uploadMode === "single"
                      ? "bg-[#4ECDC4] nb-shadow-sm"
                      : "bg-[#FFFDF7] opacity-75 hover:opacity-100"
                  }`}
                >
                  <Images className="h-4 w-4 shrink-0 stroke-[2.5]" />
                  <div>
                    <p className="text-xs font-bold uppercase">Single Mode</p>
                    <p className="font-mono text-[10px] text-neutral-700">
                      Combine all screenshots into 1 hackathon
                    </p>
                  </div>
                </button>
              </div>

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(true);
                }}
                onDragLeave={() => setIsDraggingOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`flex min-h-[190px] cursor-pointer flex-col items-center justify-center border-[3px] border-dashed border-black p-6 text-center transition-colors ${
                  isDraggingOver
                    ? "bg-[#FFDE00]/40"
                    : "bg-white hover:bg-[#FFF7AE]/40"
                }`}
              >
                <div className="flex h-12 w-12 items-center justify-center border-2 border-black bg-[#4ECDC4] nb-shadow-sm">
                  <Upload className="h-6 w-6 stroke-[2.5]" />
                </div>
                <p className="mt-3 text-base md:text-lg font-bold">
                  Drop hackathon screenshots here (1 or 10+ at once)
                </p>
                <p className="mt-1 font-mono text-xs text-neutral-600">
                  Select multiple files, or press{" "}
                  <span className="border border-black bg-[#FFDE00] px-1 font-bold text-black">
                    Ctrl+V / ⌘V
                  </span>{" "}
                  repeatedly to queue screenshots
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      handleFiles(e.target.files);
                      e.target.value = "";
                    }
                  }}
                />
              </div>

              {/* Queued Thumbnail Strip */}
              {queuedImages.length > 0 && (
                <div className="border-2 border-black bg-white p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold uppercase">
                      Queued Screenshots ({queuedImages.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="font-mono text-xs font-bold underline cursor-pointer"
                    >
                      + Add More
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {queuedImages.map((src, idx) => (
                      <div
                        key={idx}
                        className="relative h-20 w-24 border-2 border-black bg-[#FFFDF7] p-1 nb-shadow-sm"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={src}
                          alt={`Queued screenshot ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveQueuedImage(idx);
                          }}
                          className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border-2 border-black bg-[#FF6B6B] text-black hover:scale-110 cursor-pointer"
                          aria-label={`Remove screenshot ${idx + 1}`}
                        >
                          <X className="h-3 w-3 stroke-[3]" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setStep("review")}
                  className="nb-btn inline-flex items-center gap-1.5 bg-white px-4 py-2 text-xs font-bold uppercase cursor-pointer"
                >
                  <FileEdit className="h-4 w-4 stroke-[2.5]" />
                  Skip & Enter Manually
                </button>

                {queuedImages.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      uploadMode === "batch"
                        ? void runBatchExtraction(queuedImages)
                        : void runSingleExtraction(queuedImages)
                    }
                    className="nb-btn inline-flex items-center gap-2 bg-[#FFDE00] px-5 py-2 text-xs font-bold uppercase cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4 stroke-[2.5]" />
                    {uploadMode === "batch"
                      ? `Scan & Research All (${queuedImages.length})`
                      : `Scan ${queuedImages.length} ${
                          queuedImages.length === 1
                            ? "Screenshot"
                            : "Screenshots"
                        }`}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: SCANNING PROGRESS */}
          {step === "scanning" && (
            <div className="flex flex-col items-center justify-center py-10 text-center space-y-5">
              <div className="w-full max-w-md border-[3px] border-black bg-white p-3 nb-shadow">
                <div className="flex items-center justify-between font-mono text-xs font-bold mb-2">
                  <span>PROGRESS</span>
                  <span>
                    {scanProgress.done} / {scanProgress.total} ({progressPct}%)
                  </span>
                </div>
                <div className="h-5 w-full border-2 border-black bg-[#FFFDF7] overflow-hidden">
                  <div
                    className="h-full bg-[#FFDE00] border-r-2 border-black transition-all duration-300"
                    style={{ width: `${Math.max(progressPct, 8)}%` }}
                  />
                </div>
              </div>

              <div className="inline-flex items-center gap-2 border-2 border-black bg-[#4ECDC4] px-4 py-2 font-mono text-xs md:text-sm font-bold nb-shadow-sm animate-pulse">
                <Globe className="h-4 w-4 stroke-[2.5]" />
                {scanProgress.label || "Vision + Web Research in progress..."}
              </div>

              <p className="font-mono text-xs text-neutral-600 max-w-md">
                Running vision pass, searching official pages, and synthesizing
                deadlines & prize pools.
              </p>
            </div>
          )}

          {/* STEP 3A: BATCH REVIEW LIST */}
          {step === "batch-review" && (
            <div className="space-y-3">
              {batchItems.length === 0 ? (
                <div className="border-2 border-dashed border-black bg-white p-6 text-center">
                  <p className="text-sm font-bold">All items removed.</p>
                </div>
              ) : (
                batchItems.map((item, idx) => (
                  <div
                    key={item.localId}
                    className="border-[3px] border-black bg-white nb-shadow-sm"
                  >
                    {/* Card Header */}
                    <div className="flex items-center justify-between gap-3 p-3 bg-[#FFFDF7] border-b-2 border-black">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.imageDataUrl}
                          alt={`Batch item ${idx + 1}`}
                          className="h-12 w-14 shrink-0 border-2 border-black object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-3 w-3 shrink-0 rounded-full border-2 border-black"
                              style={{ backgroundColor: item.form.color }}
                            />
                            <p className="truncate text-sm font-bold">
                              {item.form.title || `Hackathon #${idx + 1}`}
                            </p>
                            {item.form.webResearched && (
                              <span className="shrink-0 inline-flex items-center gap-1 border border-black bg-[#4ECDC4] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase">
                                <Globe className="h-2.5 w-2.5" />
                                Web Enriched
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate font-mono text-[11px] text-neutral-600">
                            {item.form.organizer || "Unknown"} ·{" "}
                            {item.form.events.length} events ·{" "}
                            {item.form.prizePool || "Prize TBA"}
                          </p>
                          {item.error && (
                            <p className="mt-0.5 font-mono text-[10px] font-bold text-[#B91C1C]">
                              {item.error}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleBatchExpand(item.localId)}
                          className="nb-btn flex h-8 items-center gap-1 bg-white px-2.5 font-mono text-xs font-bold cursor-pointer"
                        >
                          {item.expanded ? (
                            <>
                              Hide <ChevronUp className="h-3.5 w-3.5" />
                            </>
                          ) : (
                            <>
                              Edit <ChevronDown className="h-3.5 w-3.5" />
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeBatchItem(item.localId)}
                          className="nb-btn flex h-8 w-8 items-center justify-center bg-[#FF6B6B] cursor-pointer"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Expandable Quick Edit Body */}
                    {item.expanded && (
                      <div className="p-3 space-y-3 bg-white">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="sm:col-span-2">
                            <label className="block font-mono text-[10px] font-bold uppercase mb-1">
                              Title
                            </label>
                            <input
                              type="text"
                              value={item.form.title}
                              onChange={(e) =>
                                updateBatchItemForm(item.localId, {
                                  title: e.target.value,
                                })
                              }
                              className="w-full border-2 border-black bg-[#FFFDF7] px-2.5 py-1.5 text-xs font-bold"
                            />
                          </div>
                          <div>
                            <label className="block font-mono text-[10px] font-bold uppercase mb-1">
                              Organizer
                            </label>
                            <input
                              type="text"
                              value={item.form.organizer}
                              onChange={(e) =>
                                updateBatchItemForm(item.localId, {
                                  organizer: e.target.value,
                                })
                              }
                              className="w-full border-2 border-black bg-[#FFFDF7] px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block font-mono text-[10px] font-bold uppercase mb-1">
                              Prize Pool
                            </label>
                            <input
                              type="text"
                              value={item.form.prizePool}
                              onChange={(e) =>
                                updateBatchItemForm(item.localId, {
                                  prizePool: e.target.value,
                                })
                              }
                              className="w-full border-2 border-black bg-[#FFFDF7] px-2.5 py-1.5 text-xs"
                            />
                          </div>
                        </div>

                        {item.form.events.length > 0 && (
                          <div className="border border-black bg-[#FFFDF7] p-2 space-y-1">
                            <p className="font-mono text-[10px] font-bold uppercase">
                              Extracted Schedule
                            </p>
                            {item.form.events.map((ev) => (
                              <div
                                key={ev.id}
                                className="flex items-center justify-between gap-2 font-mono text-[11px]"
                              >
                                <span className="truncate font-bold">
                                  {ev.label}
                                </span>
                                <span className="shrink-0 text-neutral-700">
                                  {formatEventDateRange(
                                    ev.startDate,
                                    ev.endDate
                                  )}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* STEP 3B: SINGLE REVIEW & EDIT FORM */}
          {step === "review" && (
            <form
              id="hackathon-form"
              onSubmit={handleSubmitSingle}
              className="space-y-5"
            >
              {form.webResearched && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-2 border-black bg-[#4ECDC4] px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase">
                    <Globe className="h-4 w-4 stroke-[2.5]" />
                    Web Enriched from Official Sources
                  </span>
                  {form.sources && form.sources.length > 0 && (
                    <span className="font-mono text-[10px] truncate max-w-xs">
                      {form.sources[0]}
                    </span>
                  )}
                </div>
              )}

              {form.warnings && form.warnings.length > 0 && (
                <div className="border-2 border-black bg-[#FFF7AE] px-3 py-2 space-y-1">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase">
                    <AlertTriangle className="h-4 w-4 stroke-[2.5]" />
                    Please check
                  </span>
                  <ul className="list-disc pl-5 text-xs font-medium space-y-0.5">
                    {form.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                  {inboxDraft && form.duplicateOfId && (
                    <label className="mt-1 flex items-center gap-2 font-mono text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mergeIntoDuplicate}
                        onChange={(e) => setMergeIntoDuplicate(e.target.checked)}
                      />
                      Update the saved one instead of adding a new hackathon
                    </label>
                  )}
                </div>
              )}

              {totalPreviewCount > 0 && (
                <div className="border-2 border-black bg-white p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold uppercase">
                      Attached Screenshots ({totalPreviewCount})
                    </span>
                    <span className="font-mono text-[11px] text-neutral-600">
                      Stored with the hackathon
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    {retainedUrls.map((url, idx) => (
                      <div
                        key={`ret-${url}`}
                        className="relative h-16 w-20 border-2 border-black bg-[#FFFDF7] p-0.5"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={url}
                          alt={`Saved screenshot ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setRetainedUrls((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border-2 border-black bg-[#FF6B6B] cursor-pointer"
                          aria-label="Remove saved screenshot"
                        >
                          <X className="h-3 w-3 stroke-[3]" />
                        </button>
                      </div>
                    ))}
                    {queuedImages.map((src, idx) => (
                      <div
                        key={`new-${idx}`}
                        className="relative h-16 w-20 border-2 border-black bg-[#FFFDF7] p-0.5"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={src}
                          alt={`New screenshot ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveQueuedImage(idx)}
                          className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border-2 border-black bg-[#FF6B6B] cursor-pointer"
                          aria-label="Remove screenshot"
                        >
                          <X className="h-3 w-3 stroke-[3]" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Basic Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Hackathon Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, title: e.target.value }))
                    }
                    placeholder="e.g. Global AI Buildathon 2026"
                    className="w-full border-2 border-black bg-white px-3 py-2 text-sm font-bold focus:bg-[#FFF7AE] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Organizer
                  </label>
                  <input
                    type="text"
                    value={form.organizer}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        organizer: e.target.value,
                      }))
                    }
                    placeholder="e.g. Devpost / MLH"
                    className="w-full border-2 border-black bg-white px-3 py-2 text-sm font-medium focus:bg-[#FFF7AE] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Mode
                  </label>
                  <select
                    value={form.mode}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        mode: e.target.value as FormState["mode"],
                      }))
                    }
                    className="w-full border-2 border-black bg-white px-3 py-2 text-sm font-bold focus:bg-[#FFF7AE] focus:outline-none"
                  >
                    <option value="Online">Online</option>
                    <option value="Offline">Offline</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="Unknown">Unknown</option>
                  </select>
                </div>

                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Prize Pool
                  </label>
                  <input
                    type="text"
                    value={form.prizePool}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        prizePool: e.target.value,
                      }))
                    }
                    placeholder="e.g. $25,000"
                    className="w-full border-2 border-black bg-white px-3 py-2 text-sm font-medium focus:bg-[#FFF7AE] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Team Size
                  </label>
                  <input
                    type="text"
                    value={form.teamSize}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        teamSize: e.target.value,
                      }))
                    }
                    placeholder="e.g. 1-4 members"
                    className="w-full border-2 border-black bg-white px-3 py-2 text-sm font-medium focus:bg-[#FFF7AE] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Location
                  </label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
                    placeholder="e.g. Bengaluru, India"
                    className="w-full border-2 border-black bg-white px-3 py-2 text-sm font-medium focus:bg-[#FFF7AE] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Who can join
                  </label>
                  <input
                    type="text"
                    value={form.eligibility}
                    onChange={(e) => setForm((prev) => ({ ...prev, eligibility: e.target.value }))}
                    placeholder="e.g. Students only"
                    className="w-full border-2 border-black bg-white px-3 py-2 text-sm font-medium focus:bg-[#FFF7AE] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Themes (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={form.themes}
                    onChange={(e) => setForm((prev) => ({ ...prev, themes: e.target.value }))}
                    placeholder="e.g. AI, Web3, Health"
                    className="w-full border-2 border-black bg-white px-3 py-2 text-sm font-medium focus:bg-[#FFF7AE] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Tag Color
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {HACKATHON_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, color: hex }))
                        }
                        className={`h-7 w-7 border-2 border-black cursor-pointer transition-transform ${
                          form.color === hex
                            ? "scale-110 nb-shadow-sm ring-2 ring-black ring-offset-1"
                            : ""
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={`Select color ${hex}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Summary
                  </label>
                  <textarea
                    rows={3}
                    value={form.summary}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, summary: e.target.value }))
                    }
                    placeholder="Key tracks, themes, or eligibility notes..."
                    className="w-full border-2 border-black bg-white px-3 py-2 text-sm font-medium focus:bg-[#FFF7AE] focus:outline-none"
                  />
                </div>
              </div>

              {/* Events / Timeline Milestones */}
              <div className="border-2 border-black bg-white p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold uppercase">
                    Timeline Events & Deadlines
                  </span>
                  <button
                    type="button"
                    onClick={handleAddEvent}
                    className="nb-btn inline-flex items-center gap-1 bg-[#4ECDC4] px-2.5 py-1 font-mono text-xs font-bold cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                    Add Event
                  </button>
                </div>

                {form.events.length === 0 ? (
                  <p className="font-mono text-xs text-neutral-500">
                    No events added yet. Add registration deadlines or hackathon
                    dates.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {form.events.map((ev, idx) => (
                      <div
                        key={ev.id}
                        className="grid grid-cols-1 md:grid-cols-12 gap-2 border-2 border-black bg-[#FFFDF7] p-2"
                      >
                        <input
                          type="text"
                          value={ev.label}
                          onChange={(e) =>
                            handleUpdateEvent(idx, { label: e.target.value })
                          }
                          placeholder="Event label"
                          className="md:col-span-4 border border-black bg-white px-2 py-1 text-xs font-bold"
                        />
                        <select
                          value={ev.type}
                          onChange={(e) =>
                            handleUpdateEvent(idx, {
                              type: e.target.value as EventType,
                            })
                          }
                          className="md:col-span-3 border border-black bg-white px-2 py-1 font-mono text-xs font-bold"
                        >
                          <option value="registration_deadline">
                            Registration
                          </option>
                          <option value="hackathon_date">Hackathon</option>
                          <option value="submission">Submission</option>
                          <option value="other">Milestone</option>
                        </select>
                        <input
                          type="date"
                          value={ev.startDate}
                          onChange={(e) =>
                            handleUpdateEvent(idx, {
                              startDate: e.target.value,
                            })
                          }
                          className="md:col-span-2 border border-black bg-white px-1.5 py-1 font-mono text-xs"
                        />
                        <input
                          type="date"
                          value={ev.endDate || ""}
                          onChange={(e) =>
                            handleUpdateEvent(idx, { endDate: e.target.value })
                          }
                          title="Optional end date"
                          className="md:col-span-2 border border-black bg-white px-1.5 py-1 font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveEvent(idx)}
                          className="md:col-span-1 flex items-center justify-center border border-black bg-[#FF6B6B] py-1 cursor-pointer"
                          aria-label="Remove event"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        {(ev.confidence || ev.evidence || ev.time) && (
                          <div className="md:col-span-12 flex flex-wrap items-center gap-2 font-mono text-[10px]">
                            {ev.confidence && (
                              <span
                                className="border border-black px-1.5 py-0.5 font-bold uppercase"
                                style={{
                                  backgroundColor:
                                    ev.confidence === "high" ? "#A7F3D0" : ev.confidence === "medium" ? "#FFF7AE" : "#FF6B6B",
                                }}
                                title={
                                  ev.confidence === "high"
                                    ? "Found on the official page"
                                    : ev.confidence === "medium"
                                      ? "Found on the poster/post only"
                                      : "Not found in any source — check it"
                                }
                              >
                                {ev.confidence === "high" ? "verified" : ev.confidence === "medium" ? "from poster" : "unverified"}
                              </span>
                            )}
                            {ev.time && (
                              <span className="font-bold">
                                {ev.time} {ev.timezone ?? ""}
                              </span>
                            )}
                            {ev.evidence && <span className="truncate text-neutral-600">“{ev.evidence}”</span>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Links */}
              <div className="border-2 border-black bg-white p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold uppercase">
                    Links
                  </span>
                  <button
                    type="button"
                    onClick={handleAddLink}
                    className="nb-btn inline-flex items-center gap-1 bg-[#C4B5FD] px-2.5 py-1 font-mono text-xs font-bold cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                    Add Link
                  </button>
                </div>

                {form.links.map((link, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={link.label}
                      onChange={(e) =>
                        handleUpdateLink(idx, { label: e.target.value })
                      }
                      placeholder="Label (e.g. Website)"
                      className="w-1/3 border border-black bg-[#FFFDF7] px-2 py-1 text-xs font-bold"
                    />
                    <input
                      type="text"
                      value={link.url}
                      onChange={(e) =>
                        handleUpdateLink(idx, { url: e.target.value })
                      }
                      placeholder="https://..."
                      className="flex-1 border border-black bg-[#FFFDF7] px-2 py-1 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveLink(idx)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center border border-black bg-[#FF6B6B] cursor-pointer"
                      aria-label="Remove link"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </form>
          )}
        </div>

        {/* Modal Footer */}
        {(step === "review" || step === "batch-review") && (
          <div className="flex shrink-0 items-center justify-end gap-3 border-t-[3px] border-black bg-white px-4 py-3">
            <button
              type="button"
              onClick={onClose}
              className="nb-btn bg-white px-4 py-2 text-xs font-bold uppercase cursor-pointer"
            >
              Cancel
            </button>
            {step === "batch-review" ? (
              <button
                type="button"
                disabled={isSaving || batchItems.length === 0}
                onClick={() => void handleSaveBatch()}
                className="nb-btn bg-[#FFDE00] px-5 py-2 text-xs font-bold uppercase cursor-pointer disabled:opacity-50"
              >
                {isSaving
                  ? "Saving..."
                  : `Save All (${batchItems.length}) to Calendar`}
              </button>
            ) : (
              <button
                type="submit"
                form="hackathon-form"
                disabled={isSaving}
                className="nb-btn bg-[#FFDE00] px-5 py-2 text-xs font-bold uppercase cursor-pointer disabled:opacity-50"
              >
                {isSaving
                  ? "Saving..."
                  : editingHackathon
                  ? "Update Hackathon"
                  : "Save to Calendar"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
