/**
 * Session-scoped VectorStore backed by wa-sqlite.
 *
 * Browser: opens the SQLite database with MemoryVFS so the optional SQLite
 * backend never leaves long-lived browser storage. Durable browser vector restore
 * is owned by WorkerPersistence's 24-hour snapshot path.
 *
 * Node.js / headless (no `globalThis.indexedDB`): falls back to MemoryVFS
 * so unit tests run without a browser environment.
 *
 * Vectors are stored as raw Float32 BLOBs in a regular SQLite table.
 * KNN uses cosine similarity computed in JavaScript after a full collection
 * scan — the same algorithm as InMemoryVecStore.
 *
 * Note on sqlite-vec: sqlite-vec's native vec0 virtual table requires
 * `sqlite3_load_extension`, which wa-sqlite's WASM build does not expose
 * (WASM cannot load native .dylib/.so extensions). The `sqlite-vec` npm
 * package is therefore installed but not called here; it is reserved for
 * future integration with a native SQLite driver (e.g., better-sqlite3)
 * where the vec0 KNN index would replace the JavaScript cosine scan.
 *
 * @module
 */

import * as SQLite from 'wa-sqlite';
import { MemoryVFS } from 'wa-sqlite/src/examples/MemoryVFS.js';

import type { EmbeddedItemType } from './types/EmbeddedItemType.js';
import type { MetadataFilterType } from './types/MetadataFilterType.js';
import type { ScoredItemType } from './types/ScoredItemType.js';
import type { VecStoreSnapshotType } from './types/VecStoreSnapshotType.js';
import type { VectorStoreInterface } from './types/VectorStoreInterface.js';

import { SemanticError } from './errors/SemanticError.js';

// ── Module-private types ──────────────────────────────────────────────────────

type RowDataType = {
  readonly 'id': string;
  readonly 'metadata': Readonly<Record<string, boolean | number | string>> | undefined;
  readonly 'text': string | undefined;
  readonly 'vector': Float32Array;
};

type ExecResult = {
  readonly 'columns': string[];
  readonly 'rows': unknown[][];
};

type NodeFsModuleType = {
  readonly 'readFileSync': (path: string) => Uint8Array;
};

type NodeUrlModuleType = {
  readonly 'fileURLToPath': (url: string) => string;
};

// ── Module-private helpers ────────────────────────────────────────────────────

class Vec {
  static encode(vec: Float32Array): Uint8Array {
    const copy = new ArrayBuffer(vec.byteLength);
    new Uint8Array(copy).set(new Uint8Array(vec.buffer, vec.byteOffset, vec.byteLength));
    return new Uint8Array(copy);
  }

  static decode(blob: Uint8Array): Float32Array {
    const copy = new ArrayBuffer(blob.byteLength);
    new Uint8Array(copy).set(blob);
    return new Float32Array(copy);
  }
}

function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const ai = a[i] ?? 0;
    const bi = b[i] ?? 0;
    dot += ai * bi;
    normA += ai * ai;
    normB += bi * bi;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function passesFilter(
  metadata: Readonly<Record<string, boolean | number | string>> | undefined,
  filter: MetadataFilterType | undefined
): boolean {
  if (filter === undefined) {return true;}
  if (metadata === undefined) {return false;}
  for (const key of Object.keys(filter)) {
    if (metadata[key] !== filter[key]) {return false;}
  }
  return true;
}

function isNodeFsModule(value: unknown): value is NodeFsModuleType {
  return typeof value === 'object'
    && value !== null
    && 'readFileSync' in value
    && typeof value.readFileSync === 'function';
}

function isNodeUrlModule(value: unknown): value is NodeUrlModuleType {
  return typeof value === 'object'
    && value !== null
    && 'fileURLToPath' in value
    && typeof value.fileURLToPath === 'function';
}

function chunkArray<T>(values: readonly T[], chunkSize: number): T[][] {
  if (values.length === 0) {
    return [];
  }
  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += chunkSize) {
    chunks.push(values.slice(index, index + chunkSize));
  }
  return chunks;
}

function buildPlaceholders(count: number): string {
  const placeholders: string[] = [];
  for (let i = 0; i < count; i++) {
    placeholders.push('?');
  }
  return placeholders.join(', ');
}

// ── Schema (created once on connect) ─────────────────────────────────────────

const DDL_COLLECTIONS = `
  CREATE TABLE IF NOT EXISTS _collections (
    name       TEXT    NOT NULL PRIMARY KEY,
    dimensions INTEGER NOT NULL
  )
`.trim();

const DDL_VECTORS = `
  CREATE TABLE IF NOT EXISTS _vectors (
    collection TEXT NOT NULL,
    id         TEXT NOT NULL,
    vector     BLOB NOT NULL,
    text       TEXT,
    metadata   TEXT,
    PRIMARY KEY (collection, id)
  )
`.trim();

const DDL_INDEX = `
  CREATE INDEX IF NOT EXISTS idx_vectors_col ON _vectors (collection)
`.trim();

const UPSERT_CHUNK_SIZE = 100;
const ID_CHUNK_SIZE = 200;

// ── SqliteVecStore ────────────────────────────────────────────────────────────

export class SqliteVecStore implements VectorStoreInterface {
  #sqlite3: SQLiteAPI | null = null;
  #db: number | null = null;
  #connected = false;

  constructor(_dbName = 'leadography-vec') {}

  // ── Lifecycle ───────────────────────────────────────────────────────────────

  async connect(): Promise<void> {
    if (this.#connected) {return;}

    // Load WASM factory — in Node.js, provide the binary from disk so the
    // Emscripten module does not attempt a relative fetch() that would fail.
    const factoryOpts = await SqliteVecStore.#buildFactoryOpts();

    // Import the async WASM factory. The module declaration uses `export =`
    // (CJS style), but the actual .mjs file has `export default`. TypeScript's
    // dynamic import of an `export =` module synthesises { default: T }.
    const factoryMod = await import('wa-sqlite/dist/wa-sqlite-async.mjs');
    // Annotate as unknown (safe widening) to avoid no-unsafe-assignment on
    // the any-typed Promise<any> returned by the Emscripten factory.
    const wasmModule: unknown = await factoryMod.default(factoryOpts);
    const sqlite3 = SQLite.Factory(wasmModule);

    // Session-scoped VFS only. Browser durability is handled by the worker snapshot
    // layer so vector persistence can share the app-wide 24-hour expiry policy.
    // Cast through unknown: wa-sqlite's VFS.Base xRead declaration uses
    // pData: {size, value} but SQLiteVFS expects pData: Uint8Array —
    // a type-declaration inconsistency in wa-sqlite. Runtime types match.
    const vfs = new MemoryVFS();
    sqlite3.vfs_register(vfs as unknown as SQLiteVFS, false);
    const vfsName = vfs.name;

    this.#db = await sqlite3.open_v2(
      'main',
      SQLite.SQLITE_OPEN_READWRITE | SQLite.SQLITE_OPEN_CREATE,
      vfsName
    );
    this.#sqlite3 = sqlite3;

    // Bootstrap schema (idempotent)
    await sqlite3.exec(this.#db, DDL_COLLECTIONS);
    await sqlite3.exec(this.#db, DDL_VECTORS);
    await sqlite3.exec(this.#db, DDL_INDEX);

    this.#connected = true;
  }

  async disconnect(): Promise<void> {
    if (!this.#connected || this.#db === null || this.#sqlite3 === null) {return;}
    await this.#sqlite3.close(this.#db);
    this.#sqlite3 = null;
    this.#db = null;
    this.#connected = false;
  }

  // ── Collection management ───────────────────────────────────────────────────

  async collections(): Promise<readonly string[]> {
    const result = await this.#exec(
      'SELECT name FROM _collections ORDER BY name',
      []
    );
    return result.rows.map(r => { const result = String(r[0] ?? ''); return result; });
  }

  async createCollection(name: string, dimensions: number): Promise<void> {
    await this.#exec(
      'INSERT OR IGNORE INTO _collections (name, dimensions) VALUES (?, ?)',
      [name, dimensions]
    );
  }

  async count(collection: string): Promise<number> {
    const result = await this.#exec(
      'SELECT COUNT(*) FROM _vectors WHERE collection = ?',
      [collection]
    );
    return Number(result.rows[0]?.[0] ?? 0);
  }

  // ── CRUD ────────────────────────────────────────────────────────────────────

  async upsert(collection: string, items: readonly EmbeddedItemType[]): Promise<void> {
    if (!(await this.#collectionExists(collection))) {
      throw SemanticError.create(
        `Collection "${collection}" does not exist. Call createCollection first.`
      );
    }
    const chunks = chunkArray(items, UPSERT_CHUNK_SIZE);
    await this.#runInTransaction(async () => {
      for (const chunk of chunks) {
        const params: (null | number | string | Uint8Array)[] = [];
        const valuesSql: string[] = [];
        for (const item of chunk) {
          const vectorBytes = Vec.encode(item.vector);
          const metaJson = item.metadata !== undefined
            ? JSON.stringify(item.metadata)
            : null;
          valuesSql.push('(?, ?, ?, ?, ?)');
          params.push(collection, item.id, vectorBytes, item.text ?? null, metaJson);
        }
        await this.#exec(
          `INSERT OR REPLACE INTO _vectors
             (collection, id, vector, text, metadata)
           VALUES ${valuesSql.join(', ')}`,
          params
        );
      }
    });
  }

  async delete(collection: string, ids: readonly string[]): Promise<void> {
    if (!(await this.#collectionExists(collection))) {
      throw SemanticError.create(`Collection "${collection}" does not exist.`);
    }
    const chunks = chunkArray(ids, ID_CHUNK_SIZE);
    await this.#runInTransaction(async () => {
      for (const chunk of chunks) {
        const params: (null | number | string | Uint8Array)[] = [collection, ...chunk];
        await this.#exec(
          `DELETE FROM _vectors
           WHERE collection = ? AND id IN (${buildPlaceholders(chunk.length)})`,
          params
        );
      }
    });
  }

  async existingIds(collection: string, ids: readonly string[]): Promise<ReadonlySet<string>> {
    if (!(await this.#collectionExists(collection))) {return new Set<string>();}
    if (ids.length === 0) {return new Set<string>();}
    const found = new Set<string>();
    for (const chunk of chunkArray(ids, ID_CHUNK_SIZE)) {
      const result = await this.#exec(
        `SELECT id FROM _vectors
         WHERE collection = ? AND id IN (${buildPlaceholders(chunk.length)})`,
        [collection, ...chunk]
      );
      for (const row of result.rows) {
        const rowId = row[0];
        if (typeof rowId === 'string') {
          found.add(rowId);
        }
      }
    }
    return found;
  }

  // ── Query ───────────────────────────────────────────────────────────────────

  async query(
    collection: string,
    vector: Float32Array,
    topK: number,
    filter?: MetadataFilterType
  ): Promise<readonly ScoredItemType[]> {
    if (!(await this.#collectionExists(collection))) {
      throw SemanticError.create(`Collection "${collection}" does not exist.`);
    }

    const allRows = await this.#fetchAll(collection);
    const scored: ScoredItemType[] = [];

    for (const row of allRows) {
      if (!passesFilter(row.metadata, filter)) {continue;}
      scored.push({
        'id': row.id,
        'metadata': row.metadata,
        'score': cosine(vector, row.vector),
        'text': row.text
      });
    }

    scored.sort((a, b) => {return b.score - a.score;});
    return scored.slice(0, topK);
  }

  async queryById(
    collection: string,
    id: string,
    topK: number,
    filter?: MetadataFilterType
  ): Promise<readonly ScoredItemType[]> {
    if (!(await this.#collectionExists(collection))) {
      throw SemanticError.create(`Collection "${collection}" does not exist.`);
    }
    const result = await this.#exec(
      'SELECT vector FROM _vectors WHERE collection = ? AND id = ? LIMIT 1',
      [collection, id]
    );
    if (result.rows.length === 0) {
      throw SemanticError.create(
        `queryById: id "${id}" is not present in collection "${collection}".`
      );
    }
    const blobVal = result.rows[0]?.[0];
    if (!(blobVal instanceof Uint8Array)) {
      throw SemanticError.create(
        `queryById: malformed vector blob for id "${id}".`
      );
    }
    return await this.query(collection, Vec.decode(blobVal), topK, filter);
  }

  // Batch form of queryById: one round-trip to fetch every requested query
  // vector (instead of one per id) plus the one full-table scan `query()`
  // already pays per call — so N ids cost 2 round-trips total, not 2×N.
  async queryByIds(
    collection: string,
    ids: readonly string[],
    topK: number,
    filter?: MetadataFilterType
  ): Promise<ReadonlyMap<string, readonly ScoredItemType[]>> {
    if (!(await this.#collectionExists(collection))) {
      throw SemanticError.create(`Collection "${collection}" does not exist.`);
    }
    if (ids.length === 0) {
      return new Map();
    }

    const queryVectors = new Map<string, Float32Array>();
    for (const chunk of chunkArray(ids, ID_CHUNK_SIZE)) {
      const result = await this.#exec(
        `SELECT id, vector FROM _vectors WHERE collection = ? AND id IN (${buildPlaceholders(chunk.length)})`,
        [collection, ...chunk]
      );
      for (const row of result.rows) {
        const rowId = row[0];
        const blobVal = row[1];
        if (typeof rowId !== 'string' || !(blobVal instanceof Uint8Array)) { continue; }
        queryVectors.set(rowId, Vec.decode(blobVal));
      }
    }

    const allRows = await this.#fetchAll(collection);

    const output = new Map<string, readonly ScoredItemType[]>();
    for (const [id, queryVector] of queryVectors) {
      const scored: ScoredItemType[] = [];
      for (const row of allRows) {
        if (!passesFilter(row.metadata, filter)) { continue; }
        scored.push({
          'id': row.id,
          'metadata': row.metadata,
          'score': cosine(queryVector, row.vector),
          'text': row.text
        });
      }
      scored.sort((a, b) => { return b.score - a.score; });
      output.set(id, scored.slice(0, topK));
    }
    return output;
  }

  async serialize(): Promise<VecStoreSnapshotType> {
    const collections = await this.#exec(
      'SELECT name, dimensions FROM _collections ORDER BY name',
      []
    );
    const snapshotCollections: Record<string, VecStoreSnapshotType['collections'][string]> = {};
    for (const row of collections.rows) {
      const name = row[0];
      const dimensions = row[1];
      if (typeof name !== 'string' || typeof dimensions !== 'number') {
        continue;
      }
      const items = await this.#fetchAll(name);
      snapshotCollections[name] = {
        'dimensions': dimensions,
        'items': items.map((item) => {
          const snap = {
            'id': item.id,
            'vector': Array.from(item.vector),
            ...(item.text !== undefined ? { 'text': item.text } : {}),
            ...(item.metadata !== undefined ? { 'metadata': item.metadata } : {})
          };
          return snap;
        })
      };
    }
    return { 'collections': snapshotCollections };
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  #requireDb(): { readonly 'db': number; readonly 'sqlite3': SQLiteAPI } {
    if (this.#sqlite3 === null || this.#db === null) {
      throw SemanticError.create(
        'SqliteVecStore: not connected. Call connect() first.'
      );
    }
    return { 'db': this.#db, 'sqlite3': this.#sqlite3 };
  }

  async #exec(
    sql: string,
    params: readonly (null | number | string | Uint8Array)[]
  ): Promise<ExecResult> {
    const { db, sqlite3 } = this.#requireDb();
    const raw = await sqlite3.execWithParams(db, sql, [...params]);
    return { 'columns': raw.columns, 'rows': raw.rows as unknown[][] };
  }

  async #runInTransaction<T>(operation: () => Promise<T>): Promise<T> {
    const { db, sqlite3 } = this.#requireDb();
    await sqlite3.exec(db, 'BEGIN IMMEDIATE');
    try {
      const result = await operation();
      await sqlite3.exec(db, 'COMMIT');
      return result;
    } catch (error) {
      try {
        await sqlite3.exec(db, 'ROLLBACK');
      } catch {
        // Ignore rollback failures and rethrow the original error.
      }
      throw error;
    }
  }

  async #collectionExists(name: string): Promise<boolean> {
    const result = await this.#exec(
      'SELECT 1 FROM _collections WHERE name = ? LIMIT 1',
      [name]
    );
    return result.rows.length > 0;
  }

  async #fetchAll(collection: string): Promise<readonly RowDataType[]> {
    const result = await this.#exec(
      'SELECT id, vector, text, metadata FROM _vectors WHERE collection = ?',
      [collection]
    );
    const out: RowDataType[] = [];
    for (const row of result.rows) {
      const id = row[0];
      const blobVal = row[1];
      const textVal = row[2];
      const metaVal = row[3];

      if (typeof id !== 'string' || !(blobVal instanceof Uint8Array)) {continue;}

      const text = typeof textVal === 'string' ? textVal : undefined;
      const metadata = typeof metaVal === 'string'
        ? (JSON.parse(metaVal) as Record<string, boolean | number | string>)
        : undefined;

      out.push({ 'id': id, 'metadata': metadata, 'text': text, 'vector': Vec.decode(blobVal) });
    }
    return out;
  }

  // Builds Emscripten factory options. In Node.js there is no IndexedDB, and
  // the WASM module cannot resolve a relative .wasm URL without a web server.
  // Providing wasmBinary bypasses the fetch() path entirely.
  static async #buildFactoryOpts(): Promise<Record<string, unknown>> {
    if ('indexedDB' in globalThis) {return {};}

    const nodeFsSpecifier = 'node:fs';
    const nodeUrlSpecifier = 'node:url';
    const fsModule: unknown = await import(/* @vite-ignore */ nodeFsSpecifier);
    const urlModule: unknown = await import(/* @vite-ignore */ nodeUrlSpecifier);
    if (!isNodeFsModule(fsModule) || !isNodeUrlModule(urlModule)) {
      throw SemanticError.create('SqliteVecStore: Node WASM loader modules are unavailable.');
    }
    const wasmHref = import.meta.resolve('wa-sqlite/dist/wa-sqlite-async.wasm');
    const wasmBinary = fsModule.readFileSync(urlModule.fileURLToPath(wasmHref));
    return { 'wasmBinary': wasmBinary };
  }
}
