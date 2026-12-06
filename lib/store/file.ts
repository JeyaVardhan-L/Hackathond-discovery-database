import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import type { Blob, Doc, Store } from "./types";

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/**
 * Local driver: each collection is a JSON array in `<dataDir>/<collection>.json`
 * (hackathons.json keeps the original format). Blobs are files in `uploadsDir`.
 * Writes are atomic (temp file + rename) and serialised by an in-process lock.
 */
export function createFileStore(opts: { dataDir: string; uploadsDir: string }): Store {
  const { dataDir, uploadsDir } = opts;
  let lockChain: Promise<unknown> = Promise.resolve();

  function withLock<T>(fn: () => Promise<T>): Promise<T> {
    const run = lockChain.then(fn, fn);
    lockChain = run.catch(() => undefined);
    return run;
  }

  const fileFor = (collection: string) => {
    if (!/^[a-z0-9_-]+$/i.test(collection)) throw new Error(`Bad collection: ${collection}`);
    return path.join(dataDir, `${collection}.json`);
  };

  async function readAll<T extends Doc>(collection: string): Promise<T[]> {
    try {
      const parsed = JSON.parse(await fs.readFile(fileFor(collection), "utf-8"));
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return [];
      throw err;
    }
  }

  async function writeAll<T extends Doc>(collection: string, docs: T[]): Promise<void> {
    await fs.mkdir(dataDir, { recursive: true });
    const target = fileFor(collection);
    const tmp = `${target}.${randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(docs, null, 2), "utf-8");
    try {
      await fs.rename(tmp, target);
    } catch (err) {
      await fs.unlink(tmp).catch(() => undefined);
      throw err;
    }
  }

  const blobPath = (name: string) => {
    if (!/^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(name)) throw new Error("Bad blob name");
    return path.join(uploadsDir, name);
  };

  return {
    kind: "file",
    list: (c) => withLock(() => readAll(c)),
    get: <T extends Doc>(c: string, id: string) =>
      withLock(async () => (await readAll<T>(c)).find((d) => d.id === id) ?? null),
    put: (c, doc) =>
      withLock(async () => {
        const all = await readAll(c);
        const i = all.findIndex((d) => d.id === doc.id);
        if (i === -1) all.unshift(doc);
        else all[i] = doc;
        await writeAll(c, all);
      }),
    remove: (c, id) =>
      withLock(async () => {
        const all = await readAll(c);
        const next = all.filter((d) => d.id !== id);
        if (next.length === all.length) return false;
        await writeAll(c, next);
        return true;
      }),
    update: <T extends Doc>(
      c: string,
      id: string,
      fn: (current: T | null) => T | null | Promise<T | null>
    ) =>
      withLock(async () => {
        const all = await readAll<T>(c);
        const i = all.findIndex((d) => d.id === id);
        const next = await fn(i === -1 ? null : all[i]);
        if (next === null) {
          if (i !== -1) {
            all.splice(i, 1);
            await writeAll(c, all);
          }
          return null;
        }
        if (next.id !== id) throw new Error("update() must not change the id");
        if (i === -1) all.unshift(next);
        else all[i] = next;
        await writeAll(c, all);
        return next;
      }),
    async putBlob(name, data) {
      await fs.mkdir(uploadsDir, { recursive: true });
      await fs.writeFile(blobPath(name), data);
    },
    async getBlob(name): Promise<Blob | null> {
      try {
        const data = await fs.readFile(blobPath(name));
        const ext = name.split(".").pop()!.toLowerCase();
        return { data, mime: MIME_BY_EXT[ext] ?? "application/octet-stream" };
      } catch {
        return null;
      }
    },
    async removeBlob(name) {
      try {
        await fs.unlink(blobPath(name));
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") throw err;
      }
    },
  };
}
