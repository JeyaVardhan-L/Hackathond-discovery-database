import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { createFileStore } from "../lib/store/file";
import { createPostgresStore, type SqlClient } from "../lib/store/postgres";
import type { Store } from "../lib/store/types";

/** Adapts in-process PGlite to the driver's client interface. */
function pgliteClient(db: PGlite): SqlClient {
  return {
    query: (text, params) => db.query(text, params) as Promise<{ rows: Record<string, unknown>[] }>,
    transaction: (fn) =>
      db.transaction((tx) =>
        fn((text, params) => tx.query(text, params) as Promise<{ rows: Record<string, unknown>[] }>)
      ),
  };
}

async function exercise(store: Store) {
  assert.deepEqual(await store.list("things"), []);
  await store.put("things", { id: "a", n: 1 });
  await store.put("things", { id: "b", n: 2 });
  assert.equal((await store.get<{ id: string; n: number }>("things", "a"))?.n, 1);
  assert.equal((await store.list("things")).length, 2);

  // 50 concurrent increments must not lose any update.
  await Promise.all(
    Array.from({ length: 50 }, () =>
      store.update<{ id: string; n: number }>("things", "a", (cur) => ({ id: "a", n: (cur?.n ?? 0) + 1 }))
    )
  );
  assert.equal((await store.get<{ id: string; n: number }>("things", "a"))?.n, 51);

  // update can create and delete
  await store.update("things", "c", () => ({ id: "c" }));
  assert.ok(await store.get("things", "c"));
  await store.update("things", "c", () => null);
  assert.equal(await store.get("things", "c"), null);

  assert.equal(await store.remove("things", "b"), true);
  assert.equal(await store.remove("things", "b"), false);

  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  await store.putBlob("x-1.png", png, "image/png");
  const blob = await store.getBlob("x-1.png");
  assert.ok(blob && blob.data.equals(png));
  assert.equal(blob!.mime, "image/png");
  await store.removeBlob("x-1.png");
  assert.equal(await store.getBlob("x-1.png"), null);
}

test("file store: CRUD, atomic updates, blobs", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "hv-store-"));
  try {
    const store = createFileStore({ dataDir: path.join(dir, "data"), uploadsDir: path.join(dir, "up") });
    await exercise(store);
    // the original hackathons.json format (a plain array) is preserved
    await store.put("hackathons", { id: "h1" });
    const raw = JSON.parse(await fs.readFile(path.join(dir, "data", "hackathons.json"), "utf-8"));
    assert.ok(Array.isArray(raw));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("file store rejects path tricks", async () => {
  const store = createFileStore({ dataDir: os.tmpdir(), uploadsDir: os.tmpdir() });
  await assert.rejects(() => store.list("../etc"));
  await assert.rejects(() => store.putBlob("../evil.png", Buffer.from("x"), "image/png"));
});

test("postgres store (PGlite): CRUD, atomic updates, blobs", async () => {
  const db = new PGlite();
  try {
    await exercise(createPostgresStore(pgliteClient(db)));
  } finally {
    await db.close();
  }
});
