import fs from "fs";
import os from "os";
import path from "path";
import http from "http";
import type { AddressInfo } from "net";
import { resetQuotaCache } from "../lib/quota";

/** Run the app's file store inside a throwaway directory. */
export function useTempCwd(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hv-test-"));
  process.chdir(dir);
  delete (globalThis as { __hvStore?: unknown }).__hvStore;
  resetQuotaCache();
  return dir;
}

export type Handler = (req: http.IncomingMessage, body: string) => { status: number; body: unknown; type?: string };

/** Tiny HTTP server for faking AI / search providers. */
export async function fakeServer(handler: Handler): Promise<{ url: string; close: () => Promise<void>; hits: string[] }> {
  const hits: string[] = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      hits.push(`${req.method} ${req.url}`);
      const out = handler(req, body);
      res.writeHead(out.status, { "Content-Type": out.type ?? "application/json" });
      res.end(typeof out.body === "string" ? out.body : JSON.stringify(out.body));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    hits,
    close: () => new Promise((r) => server.close(() => r())),
  };
}

export const chatReply = (content: string) => ({ choices: [{ message: { content } }] });

/** Clear every provider key so tests only see what they set. */
export function clearProviderEnv() {
  for (const k of Object.keys(process.env)) {
    if (/_(API_KEYS?|TOKENS?|BASE_URL|MODEL)$|^AI_(PROVIDER|TEXT_ORDER|VISION_ORDER)$|^(TAVILY|EXA|JINA|SERPER|BRAVE)/.test(k)) {
      delete process.env[k];
    }
  }
}
