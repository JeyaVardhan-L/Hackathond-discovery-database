"use client";

import React, { useState } from "react";
import { motion, useDragControls } from "framer-motion";
import {
  ExternalLink,
  Image as ImageIcon,
  Pencil,
  Trash2,
  Users,
  Trophy,
  Globe,
  Building2,
  ChevronLeft,
  ChevronRight,
  MapPin,
  GraduationCap,
} from "lucide-react";
import { toSafeHttpUrl, type Hackathon } from "@/lib/types";
import { TimelineDiagram } from "./TimelineDiagram";
import { TrackPanel } from "./TrackPanel";

interface FloatingWindowProps {
  hackathon: Hackathon;
  todayStr: string | null;
  constraintsRef: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onEdit: (hackathon: Hackathon) => void;
  onDelete: (id: string) => Promise<void>;
  onUpdated: (hackathon: Hackathon) => void;
}

export function FloatingWindow({
  hackathon,
  todayStr,
  constraintsRef,
  onClose,
  onEdit,
  onDelete,
  onUpdated,
}: FloatingWindowProps) {
  const dragControls = useDragControls();
  const [isMinimized, setIsMinimized] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showScreenshot, setShowScreenshot] = useState(false);
  const [activeScreenshotIdx, setActiveScreenshotIdx] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const screenshots =
    hackathon.screenshotUrls && hackathon.screenshotUrls.length > 0
      ? hackathon.screenshotUrls
      : hackathon.screenshotUrl
      ? [hackathon.screenshotUrl]
      : [];
  const safeScreenshotIdx =
    screenshots.length > 0
      ? Math.min(activeScreenshotIdx, screenshots.length - 1)
      : 0;

  const handleDeleteConfirm = async () => {
    setIsDeleting(true);
    try {
      await onDelete(hackathon.id);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="pointer-events-none fixed inset-0 md:absolute z-40 flex items-center justify-center p-3 md:p-6">
      <motion.div
        drag
        dragControls={dragControls}
        dragListener={false}
        dragMomentum={false}
        dragConstraints={constraintsRef}
        dragElastic={0.05}
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 12 }}
        transition={{
          type: "spring",
          stiffness: 380,
          damping: 28,
        }}
        className={`pointer-events-auto flex flex-col border-[3px] border-black bg-white shadow-[6px_6px_0px_#000000] max-w-[calc(100vw-24px)] ${
          isExpanded
            ? "w-[780px] max-h-[86vh]"
            : "w-[580px] max-h-[82vh]"
        }`}
      >
        {/* macOS-Style Neobrutalist Title Bar */}
        <div
          onPointerDown={(e) => {
            dragControls.start(e);
          }}
          className="flex shrink-0 select-none items-center justify-between gap-3 border-b-[3px] border-black px-3 py-2.5 cursor-grab active:cursor-grabbing"
          style={{ backgroundColor: hackathon.color || "#FFDE00" }}
        >
        <div className="flex items-center gap-2 shrink-0">
          {/* Red Close */}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="h-4 w-4 rounded-full border-2 border-black bg-[#FF6B6B] hover:scale-110 transition-transform cursor-pointer"
            title="Close window"
            aria-label="Close window"
          />
          {/* Yellow Minimize */}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setIsMinimized((v) => !v);
            }}
            className="h-4 w-4 rounded-full border-2 border-black bg-[#FFDE00] hover:scale-110 transition-transform cursor-pointer"
            title={isMinimized ? "Restore window" : "Minimize window"}
            aria-label={isMinimized ? "Restore window" : "Minimize window"}
          />
          {/* Green Toggle Expand/Compact */}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setIsExpanded((v) => !v);
              if (isMinimized) setIsMinimized(false);
            }}
            className="h-4 w-4 rounded-full border-2 border-black bg-[#4ECDC4] hover:scale-110 transition-transform cursor-pointer"
            title={isExpanded ? "Compact size" : "Expand window"}
            aria-label={isExpanded ? "Compact size" : "Expand window"}
          />
        </div>

        <h3 className="min-w-0 flex-1 truncate text-sm font-bold uppercase tracking-wide text-black">
          {hackathon.title}
        </h3>

        <div className="flex shrink-0 items-center gap-1.5">
          {hackathon.webResearched && (
            <span className="hidden sm:inline-flex items-center gap-1 border-2 border-black bg-[#4ECDC4] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase">
              <Globe className="h-2.5 w-2.5" />
              Web Enriched
            </span>
          )}
          <span className="border-2 border-black bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase">
            {hackathon.mode}
          </span>
        </div>
      </div>

      {/* Scrollable Window Body */}
      {!isMinimized && (
        <>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* 1. Quick Metadata Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="border-2 border-black bg-[#FFFDF7] p-2">
                <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-neutral-600">
                  <Building2 className="h-3 w-3 shrink-0" />
                  <span className="truncate">Organizer</span>
                </div>
                <p className="mt-0.5 truncate text-xs font-bold">
                  {hackathon.organizer || "Unknown"}
                </p>
              </div>

              <div className="border-2 border-black bg-[#FFFDF7] p-2">
                <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-neutral-600">
                  <Globe className="h-3 w-3 shrink-0" />
                  <span className="truncate">Mode</span>
                </div>
                <p className="mt-0.5 truncate text-xs font-bold">
                  {hackathon.mode}
                </p>
              </div>

              <div className="border-2 border-black bg-[#FFFDF7] p-2">
                <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-neutral-600">
                  <Trophy className="h-3 w-3 shrink-0" />
                  <span className="truncate">Prize Pool</span>
                </div>
                <p className="mt-0.5 truncate text-xs font-bold">
                  {hackathon.prizePool || "TBA"}
                </p>
              </div>

              <div className="border-2 border-black bg-[#FFFDF7] p-2">
                <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-neutral-600">
                  <Users className="h-3 w-3 shrink-0" />
                  <span className="truncate">Team Size</span>
                </div>
                <p className="mt-0.5 truncate text-xs font-bold">
                  {hackathon.teamSize || "Flexible"}
                </p>
              </div>
            </div>

            {(hackathon.location || hackathon.eligibility || (hackathon.themes?.length ?? 0) > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {hackathon.location && (
                  <span className="inline-flex items-center gap-1 border-2 border-black bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold">
                    <MapPin className="h-3 w-3" /> {hackathon.location}
                  </span>
                )}
                {hackathon.eligibility && (
                  <span className="inline-flex items-center gap-1 border-2 border-black bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold">
                    <GraduationCap className="h-3 w-3" /> {hackathon.eligibility}
                  </span>
                )}
                {hackathon.themes?.map((t) => (
                  <span key={t} className="border-[1.5px] border-black bg-[#A7F3D0] px-1.5 py-0.5 font-mono text-[10px] font-bold">
                    #{t}
                  </span>
                ))}
              </div>
            )}

            <TrackPanel hackathon={hackathon} onUpdated={onUpdated} />

            {/* 2. Structured Timetable / Schedule */}
            <TimelineDiagram events={hackathon.events} todayStr={todayStr} />

            {/* 3. Related Links */}
            {hackathon.links.length > 0 && (
              <div>
                <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-black mb-2">
                  Links & Resources
                </span>
                <div className="flex flex-wrap gap-2">
                  {hackathon.links.map((link, idx) => {
                    const href = toSafeHttpUrl(link.url);
                    if (!href) return null;
                    return (
                    <a
                      key={`${link.url}-${idx}`}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="nb-btn inline-flex items-center gap-1.5 bg-[#C4B5FD] px-3 py-1.5 text-xs font-bold text-black"
                    >
                      <span>{link.label}</span>
                      <ExternalLink className="h-3 w-3 stroke-[2.5]" />
                    </a>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4. Summary & Screenshot Gallery Toggle */}
            <div className="border-2 border-black bg-white p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider">
                  Summary
                </span>
                {screenshots.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowScreenshot((v) => !v)}
                    className="nb-btn inline-flex items-center gap-1.5 bg-[#FFDE00] px-2.5 py-1 font-mono text-[11px] font-bold cursor-pointer"
                  >
                    <ImageIcon className="h-3.5 w-3.5 stroke-[2.5]" />
                    {showScreenshot
                      ? "Hide Screenshots"
                      : screenshots.length > 1
                      ? `View Screenshots (${screenshots.length})`
                      : "View Screenshot"}
                  </button>
                )}
              </div>

              <p className="text-sm leading-relaxed text-neutral-800 whitespace-pre-line">
                {hackathon.summary || "No summary provided."}
              </p>

              {showScreenshot && screenshots.length > 0 && (
                <div className="border-2 border-black bg-neutral-100 p-2 space-y-2">
                  <div className="relative flex items-center justify-center bg-white border border-black">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={screenshots[safeScreenshotIdx]}
                      alt={`${hackathon.title} screenshot ${safeScreenshotIdx + 1}`}
                      className="w-full h-auto max-h-[420px] object-contain"
                    />
                    {screenshots.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveScreenshotIdx(
                              (safeScreenshotIdx - 1 + screenshots.length) %
                                screenshots.length
                            )
                          }
                          className="nb-btn absolute left-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center bg-[#FFDE00] cursor-pointer"
                          aria-label="Previous screenshot"
                        >
                          <ChevronLeft className="h-4 w-4 stroke-[2.5]" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveScreenshotIdx(
                              (safeScreenshotIdx + 1) % screenshots.length
                            )
                          }
                          className="nb-btn absolute right-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center bg-[#FFDE00] cursor-pointer"
                          aria-label="Next screenshot"
                        >
                          <ChevronRight className="h-4 w-4 stroke-[2.5]" />
                        </button>
                      </>
                    )}
                  </div>

                  {screenshots.length > 1 && (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        {screenshots.map((url, idx) => (
                          <button
                            key={url}
                            type="button"
                            onClick={() => setActiveScreenshotIdx(idx)}
                            className={`h-10 w-12 border-2 border-black overflow-hidden cursor-pointer ${
                              idx === safeScreenshotIdx
                                ? "ring-2 ring-black ring-offset-1 nb-shadow-sm"
                                : "opacity-70 hover:opacity-100"
                            }`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={url}
                              alt={`Thumbnail ${idx + 1}`}
                              className="h-full w-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                      <span className="font-mono text-[11px] font-bold">
                        {safeScreenshotIdx + 1} / {screenshots.length}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Pinned Action Footer */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t-[3px] border-black bg-[#FFFDF7] px-4 py-2.5">
            <button
              type="button"
              onClick={() => onEdit(hackathon)}
              className="nb-btn inline-flex items-center gap-1.5 bg-white px-3 py-1.5 text-xs font-bold cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5 stroke-[2.5]" />
              Edit Details
            </button>

            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleDeleteConfirm}
                  className="nb-btn bg-[#FF6B6B] px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isDeleting ? "Deleting..." : "Confirm Delete"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="nb-btn bg-white px-3 py-1.5 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="nb-btn inline-flex items-center gap-1.5 bg-[#FF6B6B] px-3 py-1.5 text-xs font-bold cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5 stroke-[2.5]" />
                Delete
              </button>
            )}
          </div>
        </>
      )}
    </motion.div>
    </div>
  );
}
