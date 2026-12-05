import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { format } from "date-fns";
import { ExtractedHackathonSchema } from "@/lib/types";

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === "your_key_here") {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY is missing. Please add GEMINI_API_KEY=your_key to .env.local and restart the dev server.",
        },
        { status: 500 }
      );
    }

    const contentType = req.headers.get("content-type") || "";
    let base64Image = "";
    let mimeType = "image/png";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") ?? formData.get("image");
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json(
          { error: "No image file provided in multipart form." },
          { status: 400 }
        );
      }
      const buf = Buffer.from(await file.arrayBuffer());
      base64Image = buf.toString("base64");
      mimeType = file.type || "image/png";
    } else {
      const body = await req.json();
      if (typeof body?.image === "string") {
        const parsed = parseDataUrl(body.image);
        if (parsed) {
          mimeType = parsed.mimeType;
          base64Image = parsed.data;
        } else {
          base64Image = body.image;
          mimeType = typeof body.mimeType === "string" ? body.mimeType : "image/png";
        }
      } else {
        return NextResponse.json(
          { error: "Missing 'image' base64 string or data URL." },
          { status: 400 }
        );
      }
    }

    const todayStr = format(new Date(), "yyyy-MM-dd");
    const ai = new GoogleGenAI({ apiKey });

    const prompt = `You are a structured data extractor for hackathon posters, flyers, and event screenshots.
Today's date is ${todayStr}.
Analyze the provided image and extract all hackathon details into JSON.

Rules:
1. All dates MUST be formatted as YYYY-MM-DD.
2. If a year is missing on the poster/screenshot, infer the nearest upcoming year relative to today (${todayStr}).
3. Categorize each event's "type" strictly as one of:
   - "registration_deadline" (registration closes, early bird deadline, application cutoff)
   - "hackathon_date" (main hacking period, build weekend, event dates)
   - "submission" (project submission, demo deadline, code freeze)
   - "other" (kickoff, mixer, workshops, winners announcement, demo day)
4. For multi-day events (e.g. "Oct 12-14"), set startDate to the first day and endDate to the last day. For single-day events, omit endDate or set it to null.
5. Set "mode" strictly to one of: "Online", "Offline", "Hybrid", "Unknown".
6. Extract any URLs/links visible on the image (include https:// if missing).`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        {
          inlineData: {
            mimeType,
            data: base64Image,
          },
        },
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

    const rawText = response.text;
    if (!rawText) {
      return NextResponse.json(
        { error: "Gemini returned an empty response." },
        { status: 502 }
      );
    }

    let jsonParsed: unknown;
    try {
      jsonParsed = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { error: "Gemini response was not valid JSON.", raw: rawText },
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

    return NextResponse.json({ extracted: validated.data });
  } catch (error) {
    console.error("POST /api/extract error:", error);
    const message =
      error instanceof Error ? error.message : "Failed to extract hackathon details.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
