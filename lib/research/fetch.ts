import dns from "dns/promises";
import net from "net";
import { canUse, recordFailure, recordUse } from "../quota";

/** Honest user agent: we identify ourselves and respect sites that refuse us. */
export const USER_AGENT = "HackVault/1.0 (personal hackathon tracker; +https://github.com/JeyaVardhan-L/Hackathond-discovery-database)";
const MAX_BYTES = 3 * 1024 * 1024;

export class BlockedUrlError extends Error {}

/** The site refused automated access (403/429/503). We do not try to get around it. */
export class SiteRefusedError extends Error {}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6 === "::1" || v6 === "::") return true;
  if (v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80")) return true;
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  return mapped ? isPrivateIp(mapped[1]) : false;
}

/**
 * Refuse URLs that point at this machine or the local network, so a pasted
 * link can never make the server read internal services (SSRF).
 * Set HV_ALLOW_PRIVATE_FETCH=1 only for tests.
 */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new BlockedUrlError("Not a valid URL");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new BlockedUrlError("Only http(s) URLs are allowed");
  if (u.username || u.password) throw new BlockedUrlError("URLs with credentials are not allowed");
  if (process.env.HV_ALLOW_PRIVATE_FETCH === "1") return u;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new BlockedUrlError("Local addresses are not allowed");
  }
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => []);
  if (addrs.length === 0) throw new BlockedUrlError(`Could not resolve ${host}`);
  if (addrs.some((a) => isPrivateIp(a.address))) throw new BlockedUrlError("Private network addresses are not allowed");
  return u;
}

export interface FetchedPage {
  url: string;
  finalUrl: string;
  status: number;
  contentType: string;
  body: string;
}

/** GET a public page with redirect checks, a timeout and a size cap. */
export async function fetchPublic(url: string, opts: { timeoutMs?: number; accept?: string } = {}): Promise<FetchedPage> {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublicUrl(current);
    const res = await fetch(current, {
      redirect: "manual",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: opts.accept ?? "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 12_000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location")!, current).toString();
      continue;
    }
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > MAX_BYTES) {
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
    }
    return {
      url,
      finalUrl: current,
      status: res.status,
      contentType: res.headers.get("content-type") ?? "",
      body: Buffer.concat(chunks).toString("utf-8"),
    };
  }
  throw new Error("Too many redirects");
}

/**
 * Read a page through Jina Reader (free; renders JavaScript-heavy pages to text).
 * Used when a plain fetch returns an empty app shell.
 */
export async function fetchViaJinaReader(url: string): Promise<string | null> {
  await assertPublicUrl(url);
  const slot = "reader:jina#0";
  if (!(await canUse(slot, Number(process.env.JINA_READER_DAILY_LIMIT) || 200)).ok) return null;
  try {
    await recordUse(slot);
    const key = process.env.JINA_API_KEY?.trim();
    const base = process.env.JINA_READER_BASE_URL?.trim() || "https://r.jina.ai";
    const res = await fetch(`${base}/${url}`, {
      headers: { Accept: "text/plain", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      await recordFailure(slot, res.status === 429 ? "rate_minute" : "server", `HTTP ${res.status}`);
      return null;
    }
    const text = (await res.text()).trim();
    return text.length >= 200 ? text : null;
  } catch (err) {
    await recordFailure(slot, "server", (err as Error).message);
    return null;
  }
}
