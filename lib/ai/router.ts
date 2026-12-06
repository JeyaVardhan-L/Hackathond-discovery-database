import { GoogleGenAI } from "@google/genai";
import { canUse, classifyHttpFailure, recordFailure, recordUse, type FailureKind } from "../quota";
import { providersFor, type ProviderDef } from "./providers";

export interface AiImage {
  mimeType: string;
  /** base64, without the data: prefix */
  data: string;
}

export interface AiRequest<T> {
  task: "text" | "vision";
  system?: string;
  prompt: string;
  images?: AiImage[];
  /** Return the typed value, or null if the JSON is not acceptable. */
  validate: (value: unknown) => T | null;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface AiResult<T> {
  value: T;
  provider: string;
  model: string;
  attempts: string[];
}

export class NoProviderError extends Error {
  constructor(
    message: string,
    readonly attempts: string[]
  ) {
    super(message);
  }
}

class ProviderError extends Error {
  constructor(
    readonly kind: FailureKind,
    message: string
  ) {
    super(message);
  }
}

/** Pull the first JSON object out of a model reply (handles ``` fences and chatter). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : text).trim();
  try {
    return JSON.parse(body);
  } catch {
    // fall through to brace scanning
  }
  const start = body.indexOf("{");
  if (start === -1) throw new Error("no JSON object in reply");
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < body.length; i++) {
    const ch = body[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return JSON.parse(body.slice(start, i + 1));
  }
  throw new Error("unterminated JSON object in reply");
}

async function callOpenAiCompatible(
  p: ProviderDef,
  key: string,
  model: string,
  req: AiRequest<unknown>,
  jsonMode: boolean
): Promise<string> {
  const userContent =
    req.images && req.images.length > 0
      ? [
          { type: "text", text: req.prompt },
          ...req.images.map((img) => ({
            type: "image_url",
            image_url: { url: `data:${img.mimeType};base64,${img.data}` },
          })),
        ]
      : req.prompt;

  const body: Record<string, unknown> = {
    model,
    messages: [
      ...(req.system ? [{ role: "system", content: req.system }] : []),
      { role: "user", content: userContent },
    ],
    temperature: 0.1,
    max_tokens: req.maxTokens ?? 3000,
  };
  if (jsonMode) body.response_format = { type: "json_object" };

  let res: Response;
  try {
    res = await fetch(`${p.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(p.id === "openrouter" ? { "X-Title": "HackVault" } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(req.timeoutMs ?? 45_000),
    });
  } catch (err) {
    throw new ProviderError("server", `network/timeout: ${(err as Error).message}`);
  }

  const text = await res.text();
  if (!res.ok) {
    // Some APIs reject response_format: retry once without it.
    if (jsonMode && res.status === 400 && /response_format|json/i.test(text)) {
      return callOpenAiCompatible(p, key, model, req, false);
    }
    throw new ProviderError(classifyHttpFailure(res.status, text), `HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  let json: { choices?: { message?: { content?: unknown } }[] };
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProviderError("server", "response was not JSON");
  }
  const content = json.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new ProviderError("bad_output", "empty reply");
  }
  return content;
}

async function callGemini(key: string, model: string, req: AiRequest<unknown>): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: key });
  try {
    const response = await ai.models.generateContent({
      model,
      contents: [
        ...(req.images ?? []).map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.data } })),
        { text: req.prompt },
      ],
      config: {
        systemInstruction: req.system,
        responseMimeType: "application/json",
        temperature: 0.1,
        maxOutputTokens: req.maxTokens ?? 3000,
        httpOptions: { timeout: req.timeoutMs ?? 45_000 },
      },
    });
    if (!response.text) throw new ProviderError("bad_output", "empty reply");
    return response.text;
  } catch (err) {
    if (err instanceof ProviderError) throw err;
    const e = err as { status?: number; message?: string };
    const msg = e.message ?? String(err);
    const status = e.status ?? Number(msg.match(/\b(4\d\d|5\d\d)\b/)?.[1] ?? 0);
    throw new ProviderError(status ? classifyHttpFailure(status, msg) : "server", msg.slice(0, 300));
  }
}

/**
 * Ask the first available free provider for JSON. On a rate limit, auth
 * error, timeout or unusable reply it records the failure (with a cooldown)
 * and moves on to the next provider/key.
 */
export async function aiJson<T>(req: AiRequest<T>): Promise<AiResult<T>> {
  const providers = providersFor(req.task);
  const attempts: string[] = [];
  if (providers.length === 0) {
    throw new NoProviderError(
      req.task === "vision"
        ? "No AI provider that reads screenshots is configured. Add a free GEMINI_API_KEY or MISTRAL_API_KEY (see Settings)."
        : "No AI provider is configured. Add a free key such as GEMINI_API_KEY or GROQ_API_KEY (see Settings).",
      attempts
    );
  }

  for (const p of providers) {
    const model = req.task === "vision" ? p.visionModel! : p.textModel!;
    for (let k = 0; k < p.keys.length; k++) {
      const slot = `${p.id}#${k}`;
      const gate = await canUse(slot, p.dailyLimit);
      if (!gate.ok) {
        attempts.push(`${slot}: skipped (${gate.reason})`);
        continue;
      }
      try {
        await recordUse(slot);
        const raw =
          p.kind === "gemini"
            ? await callGemini(p.keys[k], model, req as AiRequest<unknown>)
            : await callOpenAiCompatible(p, p.keys[k], model, req as AiRequest<unknown>, p.supportsJsonMode);
        let parsed: unknown;
        try {
          parsed = extractJson(raw);
        } catch (err) {
          throw new ProviderError("bad_output", (err as Error).message);
        }
        const value = req.validate(parsed);
        if (value === null) throw new ProviderError("bad_output", "reply did not match the expected shape");
        attempts.push(`${slot}: ok (${model})`);
        return { value, provider: p.id, model, attempts };
      } catch (err) {
        const kind = err instanceof ProviderError ? err.kind : "server";
        const msg = (err as Error).message;
        attempts.push(`${slot}: ${kind} - ${msg.slice(0, 120)}`);
        await recordFailure(slot, kind, msg);
        // A bad key or rate limit affects only this key; try the next one.
        // Bad output is model-specific; other keys of the same provider would
        // likely fail the same way, so move to the next provider.
        if (kind === "bad_output") break;
      }
    }
  }
  throw new NoProviderError("All AI providers failed or are out of free quota right now.", attempts);
}
