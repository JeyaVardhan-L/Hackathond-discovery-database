import type { Blob, Doc, Store } from "./types";

type Row = Record<string, unknown>;
export type Query = (text: string, params?: unknown[]) => Promise<{ rows: Row[] }>;

/** What the driver needs from a database client (pg Pool or PGlite both fit). */
export interface SqlClient {
  query: Query;
  /** Run `fn` inside one transaction. */
  transaction<T>(fn: (q: Query) => Promise<T>): Promise<T>;
}

const SCHEMA = `
create table if not exists hv_docs (
  collection text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (collection, id)
);
create table if not exists hv_blobs (
  name text primary key,
  mime text not null,
  data bytea not null,
  created_at timestamptz not null default now()
);`;

/**
 * Postgres driver. Every document is one jsonb row; images are bytea rows.
 * Works with free Supabase or Neon (set DATABASE_URL).
 */
export function createPostgresStore(client: SqlClient): Store {
  let ready: Promise<void> | null = null;
  const init = () => {
    if (!ready) {
      ready = (async () => {
        for (const stmt of SCHEMA.split(";").map((s) => s.trim()).filter(Boolean)) {
          await client.query(stmt);
        }
      })().catch((err) => {
        ready = null;
        throw err;
      });
    }
    return ready;
  };

  const parse = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;

  return {
    kind: "postgres",
    async list<T extends Doc>(collection: string) {
      await init();
      const { rows } = await client.query(
        "select data from hv_docs where collection = $1 order by updated_at desc",
        [collection]
      );
      return rows.map((r) => parse<T>(r.data));
    },
    async get<T extends Doc>(collection: string, id: string) {
      await init();
      const { rows } = await client.query(
        "select data from hv_docs where collection = $1 and id = $2",
        [collection, id]
      );
      return rows[0] ? parse<T>(rows[0].data) : null;
    },
    async put(collection, doc) {
      await init();
      await client.query(
        `insert into hv_docs (collection, id, data) values ($1, $2, $3::jsonb)
         on conflict (collection, id) do update set data = excluded.data, updated_at = now()`,
        [collection, doc.id, JSON.stringify(doc)]
      );
    },
    async remove(collection, id) {
      await init();
      const { rows } = await client.query(
        "delete from hv_docs where collection = $1 and id = $2 returning id",
        [collection, id]
      );
      return rows.length > 0;
    },
    async update<T extends Doc>(
      collection: string,
      id: string,
      fn: (current: T | null) => T | null | Promise<T | null>
    ) {
      await init();
      return client.transaction(async (q) => {
        const { rows } = await q(
          "select data from hv_docs where collection = $1 and id = $2 for update",
          [collection, id]
        );
        const current = rows[0] ? parse<T>(rows[0].data) : null;
        const next = await fn(current);
        if (next === null) {
          if (current) await q("delete from hv_docs where collection = $1 and id = $2", [collection, id]);
          return null;
        }
        if (next.id !== id) throw new Error("update() must not change the id");
        await q(
          `insert into hv_docs (collection, id, data) values ($1, $2, $3::jsonb)
           on conflict (collection, id) do update set data = excluded.data, updated_at = now()`,
          [collection, id, JSON.stringify(next)]
        );
        return next;
      });
    },
    async putBlob(name, data, mime) {
      await init();
      await client.query(
        `insert into hv_blobs (name, mime, data) values ($1, $2, $3)
         on conflict (name) do update set mime = excluded.mime, data = excluded.data`,
        [name, mime, data]
      );
    },
    async getBlob(name): Promise<Blob | null> {
      await init();
      const { rows } = await client.query("select mime, data from hv_blobs where name = $1", [name]);
      if (!rows[0]) return null;
      const raw = rows[0].data as Uint8Array;
      return { mime: String(rows[0].mime), data: Buffer.from(raw) };
    },
    async removeBlob(name) {
      await init();
      await client.query("delete from hv_blobs where name = $1", [name]);
    },
  };
}

/** Real client for production, backed by node-postgres. */
export async function createPgClient(connectionString: string): Promise<SqlClient> {
  const { Pool } = await import("pg");
  const local = /localhost|127\.0\.0\.1/.test(connectionString);
  const pool = new Pool({
    connectionString,
    max: 3,
    ssl: local ? undefined : { rejectUnauthorized: false },
  });
  return {
    query: (text, params) => pool.query(text, params as unknown[]),
    async transaction(fn) {
      const conn = await pool.connect();
      try {
        await conn.query("begin");
        const result = await fn((text, params) => conn.query(text, params as unknown[]));
        await conn.query("commit");
        return result;
      } catch (err) {
        await conn.query("rollback").catch(() => undefined);
        throw err;
      } finally {
        conn.release();
      }
    },
  };
}
