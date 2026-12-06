import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { format } from "date-fns";
import { z } from "zod";
import { ExtractedHackathonSchema, toSafeHttpUrl } from "@/lib/types";
import { researchHackathon } from "@/lib/research";
import {
  assertValidImage,
  InvalidImageError,
  MAX_IMAGES_PER_REQUEST,
} from "@/lib/db";

/** Vision + web research can be slow; give the route up to 60s. */
export const maxDuration = 60;

/** Per-call timeout for AI provider requests. */
const AI_TIMEOUT_MS = 45_000;

interface ParsedImage {
  mimeType: string;
  data: string;
  dataUrl: string;
}

const PreliminaryVisionSchema = z.object({
  title: z.string().default(""),
  organizer: z.string().default(""),
  visibleUrls: z.array(z.string()).default([]),
});

function parseImageString(raw: string, fallbackMime = "image/png"): ParsedImage {
  const match = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (match) {
    return {
      mimeType: match[1],
      data: match[2],
      dataUrl: raw,
    };
  }
  return {
    mimeType: fallbackMime,
    data: raw,
    dataUrl: `data:${fallbackMime};base64,${raw}`,
  };
}

/** Check size and real file type; replaces the claimed MIME with the detected one. */
function validateImage(img: ParsedImage): ParsedImage {
  const kind = assertValidImage(Buffer.from(img.data, "base64"));
  return {
    mimeType: kind.mime,
    data: img.data,
    dataUrl: `data:${kind.mime};base64,${img.data}`,
  };
}

function stripCodeFences(text: string): string {
  const trimmed = text.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }
  return trimmed;
}

function isConfiguredKey(val: string | undefined, placeholder: string): boolean {
  return Boolean(val && val.trim() !== "" && val.trim() !== placeholder);
}

async function callNvidiaVision(
  images: ParsedImage[],
  prompt: string,
  maxTokens = 2048
): Promise<string> {
  const nvidiaModel =
    process.env.NVIDIA_MODEL || "nvidia/nemotron-3.5-super-vl-120b-a12b";
  const res = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: nvidiaModel,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            ...images.map((img) => ({
              type: "image_url",
              image_url: { url: img.dataUrl },
            })),
          ],
        },
      ],
      temperature: 0.1,
      max_tokens: maxTokens,
    }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`NVIDIA NIM API error (${res.status}): ${errBody}`);
  }

  const json = await res.json();
  const content = json?.choices?.[0]?.message?.content;
  if (!content || typeof content !== "string") {
    throw new Error("NVIDIA NIM returned an empty response.");
  }
  return content;
}

async function callGeminiVision(
  images: ParsedImage[],
  prompt: string,
  schemaType: "preliminary" | "synthesis"
): Promise<string> {
  const geminiModel = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  const responseSchema =
    schemaType === "preliminary"
      ? {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            organizer: { type: Type.STRING },
            visibleUrls: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ["title", "organizer", "visibleUrls"],
        }
      : {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            organizer: { type: Type.STRING },
            summary: { type: Type.STRING },
            mode: {
              type: Type.STRING,
              enum: ["Online", "Offline", "Hybrid", "Unknown"],
            },
            prizePool: { type: Type.STRING, nullable: true },
            teamSize: { type: Type.STRING, nullable: true },
            links: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  url: { type: Type.STRING },
                },
                required: ["label", "url"],
              },
            },
            events: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  startDate: { type: Type.STRING },
                  endDate: { type: Type.STRING, nullable: true },
                  type: {
                    type: Type.STRING,
                    enum: [
                      "registration_deadline",
                      "hackathon_date",
                      "submission",
                      "other",
                    ],
                  },
                },
                required: ["label", "startDate", "type"],
              },
            },
          },
          required: ["title", "organizer", "summary", "mode", "links", "events"],
        };

  const response = await ai.models.generateContent({
    model: geminiModel,
    contents: [
      ...images.map((img) => ({
        inlineData: {
          mimeType: img.mimeType,
          data: img.data,
        },
      })),
      { text: prompt },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema,
      httpOptions: { timeout: AI_TIMEOUT_MS },
    },
  });

  if (!response.text) {
    throw new Error("Gemini returned an empty response.");
  }
  return response.text;
}

export async function POST(req: NextRequest) {
  try {
    const rawProvider = process.env.AI_PROVIDER?.trim().toLowerCase();
    const hasNvidia = isConfiguredKey(
      process.env.NVIDIA_API_KEY,
      "your_nvapi_key_here"
    );
    const hasGemini = isConfiguredKey(
      process.env.GEMINI_API_KEY,
      "your_gemini_key_here"
    );

    let provider: "nvidia" | "gemini";
    if (rawProvider === "nvidia" || rawProvider === "gemini") {
      provider = rawProvider;
    } else if (hasNvidia) {
      provider = "nvidia";
    } else if (hasGemini) {
      provider = "gemini";
    } else {
      return NextResponse.json(
        {
          error:
            "No AI provider API key is configured. Add NVIDIA_API_KEY or GEMINI_API_KEY to .env.local and restart the dev server.",
        },
        { status: 500 }
      );
    }

    if (provider === "nvidia" && !hasNvidia) {
      return NextResponse.json(
        {
          error:
            "AI_PROVIDER is set to 'nvidia', but NVIDIA_API_KEY is missing. Add NVIDIA_API_KEY to .env.local and restart the dev server.",
        },
        { status: 500 }
      );
    }

    if (provider === "gemini" && !hasGemini) {
      return NextResponse.json(
        {
          error:
            "AI_PROVIDER is set to 'gemini', but GEMINI_API_KEY is missing. Add GEMINI_API_KEY to .env.local and restart the dev server.",
        },
        { status: 500 }
      );
    }

    const contentType = req.headers.get("content-type") || "";
    const parsedImages: ParsedImage[] = [];

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const entries = [
        ...formData.getAll("files"),
        ...formData.getAll("images"),
        ...formData.getAll("file"),
        ...formData.getAll("image"),
      ];
      for (const entry of entries) {
        if (entry instanceof File && entry.size > 0) {
          const buf = Buffer.from(await entry.arrayBuffer());
          const mimeType = entry.type || "image/png";
          const data = buf.toString("base64");
          parsedImages.push({
            mimeType,
            data,
            dataUrl: `data:${mimeType};base64,${data}`,
          });
        }
      }
    } else {
      const body = await req.json();
      const fallbackMime =
        typeof body?.mimeType === "string" ? body.mimeType : "image/png";

      if (Array.isArray(body?.images)) {
        for (const item of body.images) {
          if (typeof item === "string" && item.trim()) {
            parsedImages.push(parseImageString(item, fallbackMime));
          }
        }
      } else if (typeof body?.image === "string" && body.image.trim()) {
        parsedImages.push(parseImageString(body.image, fallbackMime));
      }
    }

    if (parsedImages.length === 0) {
      return NextResponse.json(
        { error: "No images provided. Send 'images' array or 'image' string." },
        { status: 400 }
      );
    }

    if (parsedImages.length > MAX_IMAGES_PER_REQUEST) {
      return NextResponse.json(
        { error: `Too many images (max ${MAX_IMAGES_PER_REQUEST}).` },
        { status: 400 }
      );
    }
    for (let i = 0; i < parsedImages.length; i++) {
      parsedImages[i] = validateImage(parsedImages[i]);
    }

    // STEP 1: Vision Pass — extract title, organizer, and visible URLs
    const prelimPrompt = `Inspect the provided hackathon screenshot(s) and extract ONLY:
{
  "title": string (the hackathon name),
  "organizer": string (host/organizer name, or "" if unknown),
  "visibleUrls": string[] (any URLs, domains, or Devpost/Unstop/Devfolio links visible on the image)
}
Return ONLY valid JSON.`;

    let prelim = { title: "", organizer: "", visibleUrls: [] as string[] };
    try {
      const prelimRaw =
        provider === "nvidia"
          ? await callNvidiaVision(parsedImages, prelimPrompt, 512)
          : await callGeminiVision(parsedImages, prelimPrompt, "preliminary");
      const prelimParsed = PreliminaryVisionSchema.safeParse(
        JSON.parse(stripCodeFences(prelimRaw))
      );
      if (prelimParsed.success) {
        prelim = prelimParsed.data;
      }
    } catch (err) {
      // Non-fatal: continue to synthesis even if preliminary pass fails
      console.warn("Preliminary vision pass warning:", err);
    }

    // STEP 2: Web Research Pass (100% Free)
    let researchText = "";
    let sources: string[] = [];
    if (prelim.title || prelim.visibleUrls.length > 0) {
      const researched = await researchHackathon(
        prelim.title,
        prelim.organizer,
        prelim.visibleUrls
      );
      researchText = researched.researchText;
      sources = researched.sources;
    }

    // STEP 3: Synthesis Pass — combine screenshot(s) + web research into final JSON
    const todayStr = format(new Date(), "yyyy-MM-dd");
    const synthesisPrompt = `You are a structured data extractor for hackathon posters, flyers, timelines, and event screenshots.
Today's date is ${todayStr}.
You are given ${parsedImages.length} screenshot(s) for the SAME hackathon${
      researchText
        ? " PLUS live web research fetched from official/event pages below"
        : ""
    }.
Combine details across the screenshot(s)${
      researchText ? " and web research" : ""
    } into ONE rich, accurate JSON object.

${
  researchText
    ? `=== LIVE WEB RESEARCH CONTEXT ===\n${researchText}\n=== END WEB RESEARCH ===\n\n`
    : ""
}Return ONLY valid JSON matching this exact structure (no extra commentary):
{
  "title": string,
  "organizer": string,
  "summary": string (rich description including tracks/themes if found),
  "mode": "Online" | "Offline" | "Hybrid" | "Unknown",
  "prizePool": string | null,
  "teamSize": string | null,
  "links": [{ "label": string, "url": string }],
  "events": [
    {
      "label": string,
      "startDate": "YYYY-MM-DD",
      "endDate": "YYYY-MM-DD" | null,
      "type": "registration_deadline" | "hackathon_date" | "submission" | "other"
    }
  ]
}

Rules:
1. All dates MUST be formatted as YYYY-MM-DD.
2. If a year is missing on a screenshot, infer the nearest upcoming year relative to today (${todayStr}).
3. Categorize each event's "type" strictly as one of:
   - "registration_deadline" (registration closes, early bird deadline, application cutoff)
   - "hackathon_date" (main hacking period, build weekend, event dates)
   - "submission" (project submission, demo deadline, code freeze)
   - "other" (kickoff, mixer, workshops, winners announcement, demo day)
4. For multi-day events (e.g. "Oct 12-14"), set startDate to the first day and endDate to the last day. For single-day events, set endDate to null.
5. Set "mode" strictly to one of: "Online", "Offline", "Hybrid", "Unknown".
6. Include verified official/event URLs in "links" (include https:// if missing).`;

    const rawText =
      provider === "nvidia"
        ? await callNvidiaVision(parsedImages, synthesisPrompt, 2048)
        : await callGeminiVision(parsedImages, synthesisPrompt, "synthesis");

    const cleanedText = stripCodeFences(rawText);

    let jsonParsed: unknown;
    try {
      jsonParsed = JSON.parse(cleanedText);
    } catch {
      return NextResponse.json(
        {
          error: `AI provider (${provider}) response was not valid JSON.`,
          raw: cleanedText,
        },
        { status: 502 }
      );
    }

    const validated = ExtractedHackathonSchema.safeParse(jsonParsed);
    if (!validated.success) {
      return NextResponse.json(
        {
          error: "Extracted data failed schema validation.",
          details: validated.error.flatten(),
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      extracted: {
        ...validated.data,
        // Drop links the model returned that are not plain http(s) URLs.
        links: validated.data.links.flatMap((l) => {
          const url = toSafeHttpUrl(l.url);
          return url && l.label.trim() ? [{ label: l.label, url }] : [];
        }),
        webResearched: sources.length > 0,
        sources,
      },
      provider,
    });
  } catch (error) {
    if (error instanceof InvalidImageError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      return NextResponse.json(
        { error: "The AI provider took too long to respond. Please try again." },
        { status: 504 }
      );
    }
    console.error("POST /api/extract error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Failed to extract hackathon details.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
