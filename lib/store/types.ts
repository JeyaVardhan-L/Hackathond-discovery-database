/** Anything stored in a collection must have a string id. */
export interface Doc {
  id: string;
}

export interface Blob {
  data: Buffer;
  mime: string;
}

/**
 * Minimal document + blob store. Two drivers implement it:
 *  - file: JSON files in ./data and images in ./public/uploads (local, zero setup)
 *  - postgres: any Postgres via DATABASE_URL (free Supabase / Neon) for hosting
 */
export interface Store {
  readonly kind: "file" | "postgres";
  list<T extends Doc>(collection: string): Promise<T[]>;
  get<T extends Doc>(collection: string, id: string): Promise<T | null>;
  put<T extends Doc>(collection: string, doc: T): Promise<void>;
  remove(collection: string, id: string): Promise<boolean>;
  /**
   * Atomic read-modify-write of one document. Return the new doc to save it,
   * or null to delete it. Returns what was saved (or null).
   */
  update<T extends Doc>(
    collection: string,
    id: string,
    fn: (current: T | null) => T | null | Promise<T | null>
  ): Promise<T | null>;
  putBlob(name: string, data: Buffer, mime: string): Promise<void>;
  getBlob(name: string): Promise<Blob | null>;
  removeBlob(name: string): Promise<void>;
}

export const COLLECTIONS = {
  hackathons: "hackathons",
  captures: "captures",
  discovered: "discovered",
  kv: "kv",
} as const;
