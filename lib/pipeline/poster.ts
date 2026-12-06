import { z } from "zod";
import { aiJson, type AiImage } from "../ai/router";
import { findUrls } from "../research/urls";

/** What we can read off a poster / social post before any web research. */
export interface PosterFacts {
  isHackathon: boolean;
  title: string;
  organizer: string;
  urls: string[];
  /** Date phrases exactly as written, e.g. "Register by 12 Jan, 11:59 PM IST". */
  dateMentions: string[];
  /** All readable text, verbatim (used to verify dates later). */
  text: string;
  provider?: string;
}

const PosterSchema = z.object({
  isHackathon: z.boolean().default(true),
  title: z.string().default(""),
  organizer: z.string().default(""),
  urls: z.array(z.string()).default([]),
  dateMentions: z.array(z.string()).default([]),
  text: z.string().default(""),
});

const PROMPT = (source: string) => `You read hackathon announcements (posters, social media posts, screenshots).
From the ${source}, return ONLY a JSON object:
{
  "isHackathon": boolean (false if this is clearly not about a hackathon/buildathon/ideathon/coding contest),
  "title": "the event's name exactly as written, without the year unless it is part of the name",
  "organizer": "host organisation, or empty string",
  "urls": ["every URL, domain or handle-like link visible, e.g. devfolio.co/x, bit.ly/y"],
  "dateMentions": ["every phrase that contains a date or deadline, copied VERBATIM"],
  "text": "all readable text, verbatim, in reading order (max ~2500 characters)"
}
Do not guess anything that is not visible.`;

/** Read a screenshot. Uses OCR text when it is good enough (cheap text model), else a vision model. */
export async function readPoster(input: { images: AiImage[]; ocrText?: string }): Promise<PosterFacts> {
  const ocr = input.ocrText?.trim() ?? "";
  const useOcr = ocr.length >= 120 || input.images.length === 0;
  const res = useOcr
    ? await aiJson({
        task: "text",
        prompt: `${PROMPT("OCR text below (it may contain OCR mistakes; fix obvious ones)")}\n\n=== OCR TEXT ===\n${ocr.slice(0, 6000)}`,
        validate: (v) => PosterSchema.safeParse(v).data ?? null,
      })
    : await aiJson({
        task: "vision",
        prompt: `${PROMPT(`${input.images.length} screenshot(s) of the same hackathon`)}`,
        images: input.images,
        validate: (v) => PosterSchema.safeParse(v).data ?? null,
      });
  const facts = res.value;
  const text = useOcr && ocr ? `${facts.text}\n${ocr}` : facts.text;
  return {
    ...facts,
    urls: [...new Set([...facts.urls, ...findUrls(text)])],
    text,
    provider: res.provider,
  };
}

/** Read a pasted social media post (text). */
export async function readPostText(text: string): Promise<PosterFacts> {
  const res = await aiJson({
    task: "text",
    prompt: `${PROMPT("pasted post text below")}\n\n=== POST ===\n${text.slice(0, 6000)}`,
    validate: (v) => PosterSchema.safeParse(v).data ?? null,
  });
  return {
    ...res.value,
    urls: [...new Set([...res.value.urls, ...findUrls(text)])],
    text: `${res.value.text}\n${text}`,
    provider: res.provider,
  };
}
