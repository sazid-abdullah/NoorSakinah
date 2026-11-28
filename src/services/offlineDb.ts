import { sha256Hex, verifySha256 } from './integrity';

const DB_NAME = 'noorsakinah_offline_v1';
const DB_VERSION = 1;
const STORE_NAME = 'packs';

export type PackKind = 'quran' | 'translation' | 'tafsir' | 'hadith' | 'prayer';

export interface OfflinePackRecord<T = unknown> {
  id: string;
  kind: PackKind;
  lang: string;
  version: string;
  sha256: string;
  byteSize: number;
  updatedAt: number;
  data: T;
}

export type OfflinePackSummary = Omit<OfflinePackRecord<never>, 'data'>;

export interface SaveVerifiedPackInput<T> {
  id: string;
  kind: PackKind;
  lang: string;
  version: string;
  rawPayload: string;
  expectedSha256?: string;
  parse?: (raw: string) => T;
}

let dbPromise: Promise<IDBDatabase> | null = null;
let cachedDb: IDBDatabase | null = null;

function openOfflineDb(): Promise<IDBDatabase> {
  if (cachedDb) {
    return Promise.resolve(cachedDb);
  }
  if (dbPromise) {
    return dbPromise;
  }

  if (typeof globalThis.indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this environment.'));
  }

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      cachedDb = db;
      db.onversionchange = () => {
        closeOfflineDb();
      };
      db.onclose = () => {
        cachedDb = null;
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open offline IndexedDB.'));
    };

    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('Opening offline IndexedDB was blocked.'));
    };
  });

  return dbPromise;
}

/**
 * Closes the cached IndexedDB handle cleanly (useful for test isolation).
 */
export function closeOfflineDb(): void {
  if (cachedDb) {
    cachedDb.close();
    cachedDb = null;
  }
  dbPromise = null;
}

function runReadRequest<T>(
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openOfflineDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const request = operation(store);

        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
          reject(request.error ?? new Error('IndexedDB read request failed.'));
        tx.onabort = () =>
          reject(tx.error ?? new Error('IndexedDB read transaction aborted.'));
      }),
  );
}

function runWriteTransaction(
  operation: (store: IDBObjectStore) => void,
): Promise<void> {
  return openOfflineDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);

        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error ?? new Error('IndexedDB write transaction failed.'));
        tx.onabort = () =>
          reject(tx.error ?? new Error('IndexedDB write transaction aborted.'));

        operation(store);
      }),
  );
}

/**
 * Verifies SHA-256 (when `expectedSha256` is provided), parses `rawPayload`,
 * and persists the verified pack into IndexedDB. Never writes on hash or parse failure.
 */
export async function saveVerifiedPack<T = unknown>(
  input: SaveVerifiedPackInput<T>,
): Promise<OfflinePackRecord<T>> {
  if (!input.id || input.id.trim().length === 0) {
    throw new Error('Pack id must be a non-empty string.');
  }
  if (!input.rawPayload || input.rawPayload.trim().length === 0) {
    throw new Error('Pack rawPayload must be a non-empty string.');
  }

  const sha256 =
    input.expectedSha256 !== undefined
      ? await verifySha256(input.rawPayload, input.expectedSha256, input.id)
      : await sha256Hex(input.rawPayload);

  const parseFn = input.parse ?? (JSON.parse as (raw: string) => T);
  const data = parseFn(input.rawPayload);
  const byteSize = new TextEncoder().encode(input.rawPayload).byteLength;

  const record: OfflinePackRecord<T> = {
    id: input.id,
    kind: input.kind,
    lang: input.lang,
    version: input.version,
    sha256,
    byteSize,
    updatedAt: Date.now(),
    data,
  };

  await runWriteTransaction((store) => {
    store.put(record);
  });

  return record;
}

/**
 * Retrieves a stored offline pack by id, or null if not found.
 */
export async function getPack<T = unknown>(
  id: string,
): Promise<OfflinePackRecord<T> | null> {
  if (!id || id.trim().length === 0) {
    return null;
  }
  const result = await runReadRequest<OfflinePackRecord<T> | undefined>((store) =>
    store.get(id),
  );
  return result ?? null;
}

/**
 * Lists metadata for all stored offline packs without loading their `data` payloads.
 */
export async function listPacks(): Promise<OfflinePackSummary[]> {
  const records = await runReadRequest<OfflinePackRecord[]>((store) =>
    store.getAll(),
  );
  return records.map(({ id, kind, lang, version, sha256, byteSize, updatedAt }) => ({
    id,
    kind,
    lang,
    version,
    sha256,
    byteSize,
    updatedAt,
  }));
}

/**
 * Deletes a stored offline pack by id.
 */
export async function deletePack(id: string): Promise<void> {
  if (!id || id.trim().length === 0) {
    return;
  }
  await runWriteTransaction((store) => {
    store.delete(id);
  });
}

/**
 * Returns the total UTF-8 byte size across all stored offline packs.
 */
export async function getTotalStoredBytes(): Promise<number> {
  const summaries = await listPacks();
  return summaries.reduce((total, pack) => total + pack.byteSize, 0);
}

/**
 * Removes all stored offline packs from IndexedDB.
 */
export async function clearAllPacks(): Promise<void> {
  await runWriteTransaction((store) => {
    store.clear();
  });
}
