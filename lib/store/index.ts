import path from "path";
import { createFileStore } from "./file";
import { createPgClient, createPostgresStore } from "./postgres";
import type { Store } from "./types";

export * from "./types";

const globalForStore = globalThis as unknown as { __hvStore?: Promise<Store> };

/**
 * The app's store. Uses Postgres when DATABASE_URL is set (for hosting on
 * Vercel with free Supabase/Neon), otherwise local files.
 */
export function getStore(): Promise<Store> {
  if (!globalForStore.__hvStore) {
    const url = process.env.DATABASE_URL?.trim();
    globalForStore.__hvStore = url
      ? createPgClient(url).then(createPostgresStore)
      : Promise.resolve(
          createFileStore({
            dataDir: path.join(process.cwd(), "data"),
            uploadsDir: path.join(process.cwd(), "public", "uploads"),
          })
        );
  }
  return globalForStore.__hvStore;
}

/** Small key/value helpers on the "kv" collection (counters, settings, cursors). */
export async function kvGet<T>(key: string): Promise<T | null> {
  const store = await getStore();
  const doc = await store.get<{ id: string; value: T }>("kv", key);
  return doc ? doc.value : null;
}

export async function kvSet<T>(key: string, value: T): Promise<void> {
  const store = await getStore();
  await store.put("kv", { id: key, value });
}

export async function kvUpdate<T>(key: string, fn: (cur: T | null) => T): Promise<T> {
  const store = await getStore();
  const saved = await store.update<{ id: string; value: T }>("kv", key, (cur) => ({
    id: key,
    value: fn(cur ? cur.value : null),
  }));
  return saved!.value;
}
