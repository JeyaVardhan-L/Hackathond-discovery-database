import { z } from "zod";

export type EventType =
  | "registration_deadline"
  | "hackathon_date"
  | "submission"
  | "other";

export type Confidence = "high" | "medium" | "low";

export interface HackathonEvent {
  id: string;
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  type: EventType;
  /** Local time of day, "HH:mm", when known (e.g. a 23:59 deadline). */
  time?: string;
  /** IANA zone or abbreviation from the source, e.g. "Asia/Kolkata" or "PST". */
  timezone?: string;
  /** Verbatim snippet from the source that this date came from. */
  evidence?: string;
  /** high = found verbatim on the official page, low = guessed. */
  confidence?: Confidence;
  sourceUrl?: string;
}

export interface HackathonLink {
  label: string;
  url: string;
}

/** Where you are with a hackathon. */
export const HACKATHON_STATUSES = [
  "interested",
  "registered",
  "team_formed",
  "building",
  "submitted",
  "result",
  "archived",
] as const;
export type HackathonStatus = (typeof HACKATHON_STATUSES)[number];

export const STATUS_LABELS: Record<HackathonStatus, string> = {
  interested: "Interested",
  registered: "Registered",
  team_formed: "Team formed",
  building: "Building",
  submitted: "Submitted",
  result: "Result",
  archived: "Archived",
};

export interface TeamInfo {
  members: string[];
  idea?: string;
  repoUrl?: string;
}

/** A change detected on the source page that you have not accepted yet. */
export interface PendingChange {
  detectedAt: string;
  summary: string;
  events: HackathonEvent[];
}

export type Mode = "Online" | "Offline" | "Hybrid" | "Unknown";

export interface Hackathon {
  id: string;
  title: string;
  organizer: string;
  summary: string;
  mode: Mode;
  prizePool?: string;
  /** Numeric prize in USD-ish units, for sorting. */
  prizeValue?: number;
  teamSize?: string;
  color: string;
  links: HackathonLink[];
  events: HackathonEvent[];
  screenshotUrl?: string; // e.g., "/uploads/<id>-0.png" (backward compat)
  screenshotUrls?: string[]; // e.g., ["/uploads/<id>-0.png", ...]
  webResearched?: boolean;
  sources?: string[];
  createdAt: string;
  updatedAt?: string;
  // --- organising ---
  status?: HackathonStatus;
  notes?: string;
  team?: TeamInfo;
  // --- details ---
  location?: string;
  country?: string;
  themes?: string[];
  /** Who may join, e.g. "Students only, India". */
  eligibility?: string;
  // --- provenance & refresh ---
  /** Official page, normalised; used for dedup and refresh. */
  canonicalUrl?: string;
  /** The social post you captured it from. */
  sourcePostUrl?: string;
  lastFetchedAt?: string;
  contentHash?: string;
  pendingChange?: PendingChange;
  warnings?: string[];
}

export const EventTypeSchema = z.enum([
  "registration_deadline",
  "hackathon_date",
  "submission",
  "other",
]);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date in YYYY-MM-DD form (rejects 2026-02-31). */
export function isRealDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const DateSchema = z.string().refine(isRealDate, "Date must be a real YYYY-MM-DD date");

export const HackathonEventSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  startDate: DateSchema,
  endDate: DateSchema.optional().or(z.literal("")),
  type: EventTypeSchema,
  time: z.string().regex(/^\d{2}:\d{2}$/).optional().or(z.literal("")),
  timezone: z.string().max(64).optional(),
  evidence: z.string().max(500).optional(),
  confidence: z.enum(["high", "medium", "low"]).optional(),
  sourceUrl: z.string().max(2000).optional(),
});

/**
 * Normalise a user/AI supplied link: adds https:// when missing and returns
 * null for anything that is not a plain http(s) URL (blocks javascript:, data:, ...).
 */
export function toSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(candidate);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.hostname ? u.toString() : null;
  } catch {
    return null;
  }
}

export const HackathonLinkSchema = z.object({
  label: z.string().min(1),
  url: z.string().min(1),
});

/** Link list that normalises URLs and silently drops unsafe or empty ones. */
const SafeLinksSchema = z.array(HackathonLinkSchema).transform((links) =>
  links.flatMap((l) => {
    const url = toSafeHttpUrl(l.url);
    return url ? [{ label: l.label.trim() || "Link", url }] : [];
  })
);

const ModeSchema = z.enum(["Online", "Offline", "Hybrid", "Unknown"]);
const StatusSchema = z.enum(HACKATHON_STATUSES);
const TeamSchema = z.object({
  members: z.array(z.string().max(100)).max(20).default([]),
  idea: z.string().max(5000).optional(),
  repoUrl: z.string().max(2000).optional(),
});

/** Fields shared by create and update (all optional here). */
const DetailFields = {
  prizePool: z.string().optional(),
  prizeValue: z.number().nonnegative().optional(),
  teamSize: z.string().optional(),
  status: StatusSchema.optional(),
  notes: z.string().max(20000).optional(),
  team: TeamSchema.optional(),
  location: z.string().max(200).optional(),
  country: z.string().max(100).optional(),
  themes: z.array(z.string().max(60)).max(20).optional(),
  eligibility: z.string().max(500).optional(),
  canonicalUrl: z.string().max(2000).optional(),
  sourcePostUrl: z.string().max(2000).optional(),
  webResearched: z.boolean().optional(),
  sources: z.array(z.string()).optional(),
  warnings: z.array(z.string()).optional(),
};

export const HackathonCreateSchema = z.object({
  title: z.string().min(1, "Title is required"),
  organizer: z.string().default("Unknown Organizer"),
  summary: z.string().default(""),
  mode: ModeSchema.default("Unknown"),
  color: z.string().default("#FFDE00"),
  links: SafeLinksSchema.default([]),
  events: z.array(HackathonEventSchema).default([]),
  screenshotDataUrl: z.string().optional(),
  screenshotDataUrls: z.array(z.string()).optional(),
  /** Screenshots already stored (e.g. from an inbox capture) to attach. */
  existingScreenshotUrls: z.array(z.string()).optional(),
  ...DetailFields,
});

export const HackathonUpdateSchema = z.object({
  title: z.string().min(1).optional(),
  organizer: z.string().optional(),
  summary: z.string().optional(),
  mode: ModeSchema.optional(),
  color: z.string().optional(),
  links: SafeLinksSchema.optional(),
  events: z.array(HackathonEventSchema).optional(),
  retainedScreenshotUrls: z.array(z.string()).optional(),
  screenshotDataUrls: z.array(z.string()).optional(),
  /** "accept" applies pendingChange.events; "dismiss" drops it. */
  pendingChangeAction: z.enum(["accept", "dismiss"]).optional(),
  ...DetailFields,
});

/** What the AI pipeline returns for one hackathon (before you review it). */
export const ExtractedEventSchema = z.object({
  label: z.string(),
  startDate: z.string().regex(DATE_RE),
  endDate: z.string().regex(DATE_RE).optional().nullable(),
  type: EventTypeSchema,
  time: z.string().optional().nullable(),
  timezone: z.string().optional().nullable(),
  evidence: z.string().optional().nullable(),
  confidence: z.enum(["high", "medium", "low"]).optional().nullable(),
  sourceUrl: z.string().optional().nullable(),
});

export const ExtractedHackathonSchema = z.object({
  title: z.string().min(1),
  organizer: z.string().default("Unknown"),
  summary: z.string().default(""),
  mode: ModeSchema.default("Unknown"),
  prizePool: z.string().optional().nullable(),
  prizeValue: z.number().optional().nullable(),
  teamSize: z.string().optional().nullable(),
  location: z.string().optional().nullable(),
  country: z.string().optional().nullable(),
  themes: z.array(z.string()).optional().nullable(),
  eligibility: z.string().optional().nullable(),
  links: z.array(z.object({ label: z.string(), url: z.string() })).default([]),
  events: z.array(ExtractedEventSchema).default([]),
  webResearched: z.boolean().optional(),
  sources: z.array(z.string()).optional(),
  canonicalUrl: z.string().optional().nullable(),
  warnings: z.array(z.string()).optional(),
  duplicateOfId: z.string().optional().nullable(),
  provider: z.string().optional().nullable(),
});

export type ExtractedHackathon = z.infer<typeof ExtractedHackathonSchema>;
export type ExtractedEvent = z.infer<typeof ExtractedEventSchema>;

// ---------------------------------------------------------------------------
// Inbox captures
// ---------------------------------------------------------------------------
export type CaptureStatus =
  | "pending"
  | "processing"
  | "ready"
  | "needs_choice"
  | "failed"
  | "done"
  | "dismissed";

export type CaptureSource = "web" | "share" | "telegram" | "shortcut" | "discover";

export interface Candidate {
  url: string;
  title: string;
  snippet?: string;
  host: string;
  score: number;
}

export interface Capture {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: CaptureStatus;
  source: CaptureSource;
  input: {
    text?: string;
    url?: string;
    /** Stored screenshots, as /uploads/... URLs. */
    imageUrls?: string[];
    /** Text read from the screenshots by OCR in the browser. */
    ocrText?: string;
  };
  draft?: ExtractedHackathon;
  candidates?: Candidate[];
  /** URL you picked from the candidates. */
  chosenUrl?: string;
  error?: string;
  attempts: number;
  /** Short trail of what the pipeline did, for debugging. */
  log?: string[];
  hackathonId?: string;
}

// ---------------------------------------------------------------------------
// Discover feed
// ---------------------------------------------------------------------------
export interface DiscoveredHackathon {
  id: string;
  source: "devpost" | "mlh";
  title: string;
  url: string;
  organizer?: string;
  startsAt?: string;
  endsAt?: string;
  dateText?: string;
  location?: string;
  mode?: Mode;
  prize?: string;
  themes?: string[];
  imageUrl?: string;
  fetchedAt: string;
  captureId?: string;
}
