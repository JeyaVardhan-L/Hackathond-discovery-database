import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { format } from "date-fns";
import { ExtractedHackathonSchema } from "@/lib/types";

interface ParsedImage {
  mimeType: string;
  data: string;
  dataUrl: string;
}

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

    const todayStr = format(new Date(), "yyyy-MM-dd");

    const prompt = `You are a structured data extractor for hackathon posters, flyers, timelines, and event screenshots.
Today's date is ${todayStr}.
You are given ${parsedImages.length} screenshot(s) for the SAME hackathon. Combine details across all screenshots (poster, timeline, prizes, rules, links) into ONE unified JSON object.

Return ONLY valid JSON matching this exact structure (no extra commentary):
{
  "title": string,
  "organizer": string,
  "summary": string,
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
6. Extract any URLs/links visible across any screenshot (include https:// if missing).`;

    let rawText: string | undefined;

    if (provider === "nvidia") {
      const nvidiaModel =
        process.env.NVIDIA_MODEL || "nvidia/nemotron-3.5-super-vl-120b-a12b";
      const nvidiaRes = await fetch(
        "https://integrate.api.nvidia.com/v1/chat/completions",
        {
          method: "POST",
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
                  ...parsedImages.map((img) => ({
                    type: "image_url",
                    image_url: { url: img.dataUrl },
                  })),
                ],
              },
            ],
            temperature: 0.1,
            max_tokens: 2048,
          }),
        }
      );

      if (!nvidiaRes.ok) {
        const errBody = await nvidiaRes.text();
        return NextResponse.json(
          {
            error: `NVIDIA NIM API error (${nvidiaRes.status}): ${errBody}`,
          },
          { status: 502 }
        );
      }

      const nvidiaJson = await nvidiaRes.json();
      rawText = nvidiaJson?.choices?.[0]?.message?.content;
    } else {
      const geminiModel = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

      const response = await ai.models.generateContent({
        model: geminiModel,
        contents: [
          ...parsedImages.map((img) => ({
            inlineData: {
              mimeType: img.mimeType,
              data: img.data,
            },
          })),
          { text: prompt },
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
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
          },
        },
      });

      rawText = response.text;
    }

    if (!rawText) {
      return NextResponse.json(
        { error: `AI provider (${provider}) returned an empty response.` },
        { status: 502 }
      );
    }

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

    return NextResponse.json({ extracted: validated.data, provider });
  } catch (error) {
    console.error("POST /api/extract error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Failed to extract hackathon details.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
