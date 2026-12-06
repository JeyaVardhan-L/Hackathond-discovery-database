"use client";

import React, { useRef, useState } from "react";
import { ImagePlus, Loader2, Send } from "lucide-react";
import type { Capture } from "@/lib/types";
import { sendCapture, splitTextAndUrl } from "@/lib/client/capture";

interface SmartInputProps {
  onCaptured: (capture: Capture) => void;
}

/**
 * One box for everything: paste a link, type a hackathon name, paste a whole
 * post, or attach screenshots. It all lands in the Inbox and is researched
 * in the background.
 */
export function SmartInput({ onCaptured }: SmartInputProps) {
  const [value, setValue] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const submit = async () => {
    if (busy || (!value.trim() && files.length === 0)) return;
    setBusy(true);
    setError(null);
    try {
      const capture = await sendCapture({ ...splitTextAndUrl(value), images: files });
      onCaptured(capture);
      setValue("");
      setFiles([]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="flex items-stretch gap-2"
      >
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onPaste={(e) => {
            const imgs = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
            if (imgs.length) {
              e.preventDefault();
              setFiles((prev) => [...prev, ...imgs].slice(0, 10));
            }
          }}
          placeholder="Paste a link, a hackathon name, or a post…"
          aria-label="Add a hackathon"
          className="min-w-0 flex-1 border-2 border-black bg-white px-3 py-2 font-mono text-sm outline-none focus:bg-[#FFFDF7]"
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="nb-btn flex items-center gap-1 bg-white px-2.5 text-xs font-bold"
          title="Attach screenshots"
        >
          <ImagePlus className="h-4 w-4 stroke-[2.5]" />
          {files.length > 0 && <span>{files.length}</span>}
        </button>
        <button
          type="submit"
          disabled={busy}
          className="nb-btn flex items-center gap-1.5 bg-[#FFDE00] px-3 text-xs font-bold uppercase disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 stroke-[2.5]" />}
          Add
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          hidden
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            setFiles((prev) => [...prev, ...picked].slice(0, 10));
            e.target.value = "";
          }}
        />
      </form>
      {busy && files.length > 0 && (
        <p className="mt-1 font-mono text-[11px] text-neutral-600">Reading screenshots in your browser…</p>
      )}
      {error && <p className="mt-1 font-mono text-[11px] font-bold text-red-600">{error}</p>}
    </div>
  );
}
