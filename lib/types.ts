import { z } from "zod";

export type EventType =
  | "registration_deadline"
  | "hackathon_date"
  | "submission"
  | "other";

export interface HackathonEvent {
  id: string;
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  type: EventType;
}

export interface HackathonLink {
  label: string;
  url: string;
}

export interface Hackathon {
  id: string;
  title: string;
  organizer: string;
  summary: string;
  mode: "Online" | "Offline" | "Hybrid" | "Unknown";
  prizePool?: string;
  teamSize?: string;
  color: string;
  links: HackathonLink[];
  events: HackathonEvent[];
  screenshotUrl?: string; // e.g., "/uploads/<id>-0.png" (backward compat)
  screenshotUrls?: string[]; // e.g., ["/uploads/<id>-0.png", ...]
  webResearched?: boolean;
  sources?: string[];
  createdAt: string;
}

export const EventTypeSchema = z.enum([
  "registration_deadline",
  "hackathon_date",
  "submission",
  "other",
]);

export const HackathonEventSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
    .optional()
    .or(z.literal("")),
  type: EventTypeSchema,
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
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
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
    // A bare "https://" placeholder parses to nothing useful; drop it too.
    return url && new URL(url).hostname ? [{ label: l.label.trim() || "Link", url }] : [];
  })
);

export const HackathonCreateSchema = z.object({
  title: z.string().min(1, "Title is required"),
  organizer: z.string().default("Unknown Organizer"),
  summary: z.string().default(""),
  mode: z.enum(["Online", "Offline", "Hybrid", "Unknown"]).default("Unknown"),
  prizePool: z.string().optional(),
  teamSize: z.string().optional(),
  color: z.string().default("#FFDE00"),
  links: SafeLinksSchema.default([]),
  events: z.array(HackathonEventSchema).default([]),
  screenshotDataUrl: z.string().optional(),
  screenshotDataUrls: z.array(z.string()).optional(),
  webResearched: z.boolean().optional(),
  sources: z.array(z.string()).optional(),
});

export const HackathonUpdateSchema = z.object({
  title: z.string().min(1).optional(),
  organizer: z.string().optional(),
  summary: z.string().optional(),
  mode: z.enum(["Online", "Offline", "Hybrid", "Unknown"]).optional(),
  prizePool: z.string().optional(),
  teamSize: z.string().optional(),
  color: z.string().optional(),
  links: SafeLinksSchema.optional(),
  events: z.array(HackathonEventSchema).optional(),
  retainedScreenshotUrls: z.array(z.string()).optional(),
  screenshotDataUrls: z.array(z.string()).optional(),
  webResearched: z.boolean().optional(),
  sources: z.array(z.string()).optional(),
});

export const ExtractedHackathonSchema = z.object({
  title: z.string().min(1),
  organizer: z.string().default("Unknown"),
  summary: z.string().default(""),
  mode: z.enum(["Online", "Offline", "Hybrid", "Unknown"]).default("Unknown"),
  prizePool: z.string().optional().nullable(),
  teamSize: z.string().optional().nullable(),
  links: z
    .array(
      z.object({
        label: z.string(),
        url: z.string(),
      })
    )
    .default([]),
  events: z
    .array(
      z.object({
        label: z.string(),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .nullable(),
        type: EventTypeSchema,
      })
    )
    .default([]),
  webResearched: z.boolean().optional(),
  sources: z.array(z.string()).optional(),
});

export type ExtractedHackathon = z.infer<typeof ExtractedHackathonSchema>;
