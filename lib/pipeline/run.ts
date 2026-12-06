import { NoProviderError, type AiImage } from "../ai/router";
import { readHackathons } from "../db";
import { resolveOfficialPage } from "../research/resolve";
import { gatherSource, type SourceBundle } from "../research/sources";
import { canonicalizeUrl, findUrls, hostTier, isSocialUrl } from "../research/urls";
import { toSafeHttpUrl, type Candidate, type ExtractedHackathon } from "../types";
import { readPoster, readPostText, type PosterFacts } from "./poster";
import { synthesize, synthesizeFromStructured, type Synthesis } from "./synthesize";
import { findDuplicate, parsePrizeValue, verify } from "./verify";

export interface PipelineInput {
  text?: string;
  url?: string;
  images?: AiImage[];
  ocrText?: string;
  /** URL picked by the user from candidates, or "none" to skip web research. */
  chosenUrl?: string;
}

export type PipelineResult =
  | { kind: "ready"; draft: ExtractedHackathon; log: string[] }
  | { kind: "needs_choice"; candidates: Candidate[]; log: string[]; title: string };

export class PipelineError extends Error {
  constructor(
    message: string,
    readonly log: string[],
    /** True when retrying later might help (e.g. out of free quota). */
    readonly retryable: boolean
  ) {
    super(message);
  }
}

const NAME_MAX = 100;

function guessYear(facts: PosterFacts | null): number | undefined {
  const years = [...(facts?.dateMentions.join(" ") ?? "").matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1]));
  return years.length ? Math.max(...years) : undefined;
}

/**
 * The capture pipeline:
 *   read input (screenshot / post text / link / name)
 *   -> find the official page (or ask the user to pick)
 *   -> read it (platform APIs, structured data, relevant text)
 *   -> merge with an AI model (free provider waterfall)
 *   -> verify dates and links in code -> check for duplicates.
 */
export async function runPipeline(input: PipelineInput): Promise<PipelineResult> {
  const log: string[] = [];
  const text = input.text?.trim() ?? "";
  const images = input.images ?? [];

  // 1. What did we get?
  const inputUrls = [input.url, ...findUrls(text)]
    .map((u) => (u ? toSafeHttpUrl(u) : null))
    .filter((u): u is string => Boolean(u));
  const sourcePostUrl = inputUrls.find(isSocialUrl);
  const looksLikeName = text && inputUrls.length === 0 && text.length <= NAME_MAX && !text.includes("\n");

  let poster: PosterFacts | null = null;
  try {
    if (images.length > 0 || (input.ocrText?.trim().length ?? 0) > 0) {
      poster = await readPoster({ images, ocrText: input.ocrText });
      log.push(`read screenshot via ${poster.provider}: "${poster.title}"`);
    } else if (text && !looksLikeName && text.replace(/https?:\/\/\S+/g, "").trim().length > 40) {
      poster = await readPostText(text);
      log.push(`read post text via ${poster.provider}: "${poster.title}"`);
    }
  } catch (err) {
    if (err instanceof NoProviderError) {
      log.push(...err.attempts);
      // Without AI we can still continue if we have a link.
      if (inputUrls.filter((u) => !isSocialUrl(u)).length === 0) {
        throw new PipelineError(err.message, log, true);
      }
    } else throw err;
  }

  const warnings: string[] = [];
  if (poster && !poster.isHackathon) warnings.push("This may not be a hackathon announcement.");

  // 2. Find the official page.
  const allUrls = [...inputUrls, ...(poster?.urls ?? [])]
    .map((u) => toSafeHttpUrl(u))
    .filter((u): u is string => Boolean(u) && !isSocialUrl(u!));
  allUrls.sort((a, b) => hostTier(b) - hostTier(a));
  const title = poster?.title || (looksLikeName ? text : "");

  let officialUrl: string | undefined;
  const knownUrls: string[] = [...inputUrls, ...(poster?.urls ?? [])];

  if (input.chosenUrl && input.chosenUrl !== "none") {
    officialUrl = toSafeHttpUrl(input.chosenUrl) ?? undefined;
    log.push(`using chosen page ${officialUrl}`);
  } else if (allUrls.length > 0) {
    officialUrl = allUrls[0];
    log.push(`using link from input ${officialUrl}`);
  } else if (input.chosenUrl !== "none" && title) {
    const res = await resolveOfficialPage({ title, organizer: poster?.organizer, year: guessYear(poster) });
    log.push(...res.attempts);
    knownUrls.push(...res.candidates.map((c) => c.url));
    if (res.best) {
      officialUrl = res.best.url;
      log.push(`resolved official page ${officialUrl} (score ${res.best.score})`);
    } else if (res.candidates.length > 0) {
      return { kind: "needs_choice", candidates: res.candidates, log, title };
    } else if (!res.searched) {
      warnings.push("No search engine is configured or all are out of quota; add a free search key for better results.");
    }
  }
  if (!title && !officialUrl) {
    throw new PipelineError("Couldn't find a hackathon name or link in this capture.", log, false);
  }

  // 3. Read it.
  let bundle: SourceBundle | null = null;
  if (officialUrl) {
    try {
      bundle = await gatherSource(officialUrl);
      knownUrls.push(bundle.canonicalUrl, ...bundle.links.map((l) => l.url));
      warnings.push(...bundle.notes.map((n) => `Source: ${n}`));
      log.push(`read ${bundle.pages.length} page(s), ${bundle.structured.length} structured event(s)`);
    } catch (err) {
      warnings.push(`Couldn't read the official page: ${(err as Error).message}`);
      log.push(`read failed: ${(err as Error).message}`);
    }
  }
  if (!poster && !bundle && !title) {
    throw new PipelineError("Nothing readable was found for this capture.", log, true);
  }

  // 4. Merge with AI (or structured data only when no AI quota is left).
  let synth: Synthesis | null = null;
  let provider: string | undefined;
  try {
    const out = await synthesize(poster, bundle, looksLikeName ? text : undefined);
    synth = out.value;
    provider = out.provider;
    log.push(`synthesized via ${provider}`);
  } catch (err) {
    if (!(err instanceof NoProviderError)) throw err;
    log.push(...err.attempts);
    synth = bundle ? synthesizeFromStructured(bundle, poster) : null;
    if (!synth) throw new PipelineError(err.message, log, true);
    provider = "structured-data";
    warnings.push("No AI quota available — filled from the page's structured data only.");
  }

  // 5. Verify in code, then check for duplicates.
  const checked = verify(synth, {
    pageText: bundle?.text ?? "",
    posterText: poster?.text ?? (looksLikeName ? "" : text),
    knownUrls,
    canonicalUrl: bundle?.canonicalUrl ?? (officialUrl ? canonicalizeUrl(officialUrl) ?? undefined : undefined),
  });
  const canonicalUrl = bundle?.canonicalUrl ?? (officialUrl ? canonicalizeUrl(officialUrl) : null);
  const dup = findDuplicate({ title: synth.title, canonicalUrl, events: checked.events }, await readHackathons());

  const draft: ExtractedHackathon = {
    title: synth.title,
    organizer: synth.organizer || "Unknown",
    summary: synth.summary,
    mode: synth.mode,
    prizePool: synth.prizePool ?? null,
    prizeValue: parsePrizeValue(synth.prizePool) ?? null,
    teamSize: synth.teamSize ?? null,
    location: synth.location ?? null,
    country: synth.country ?? null,
    themes: synth.themes ?? null,
    eligibility: synth.eligibility ?? null,
    links: checked.links,
    events: checked.events,
    webResearched: Boolean(bundle),
    sources: bundle ? [bundle.canonicalUrl, ...bundle.pages.map((p) => p.finalUrl)].filter((v, i, a) => a.indexOf(v) === i) : [],
    canonicalUrl,
    warnings: [...warnings, ...checked.warnings, ...(dup ? [`Looks like "${dup.title}", which you already saved.`] : [])],
    duplicateOfId: dup?.id ?? null,
    provider: provider ?? null,
  };
  if (sourcePostUrl) draft.links.push({ label: "Original post", url: sourcePostUrl });
  return { kind: "ready", draft, log };
}
