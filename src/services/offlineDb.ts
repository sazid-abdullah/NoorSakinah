import { sha256Hex, verifySha256 } from './integrity';

const DB_NAME = 'noorsakinah_offline_v1';
const DB_VERSION = 2;
const STORE_NAME = 'packs';
const META_STORE_NAME = 'pack_meta';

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

function toPackSummary(record: OfflinePackRecord): OfflinePackSummary {
  return {
    id: record.id,
    kind: record.kind,
    lang: record.lang,
    version: record.version,
    sha256: record.sha256,
    byteSize: record.byteSize,
    updatedAt: record.updatedAt,
  };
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

  let request: IDBOpenDBRequest;
  try {
    request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
  } catch (err) {
    dbPromise = null;
    return Promise.reject(err);
  }

  let settled = false;
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(META_STORE_NAME)) {
        const metaStore = db.createObjectStore(META_STORE_NAME, { keyPath: 'id' });
        const tx = request.transaction;
        if (tx) {
          const packsStore = tx.objectStore(STORE_NAME);
          const cursorReq = packsStore.openCursor();
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result;
            if (!cursor) {
              return;
            }
            const record = cursor.value as OfflinePackRecord | null | undefined;
            if (record && typeof record.id === 'string' && record.id.trim().length > 0) {
              metaStore.put(toPackSummary(record));
            }
            cursor.continue();
          };
        }
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      if (settled) {
        db.close();
        return;
      }
      settled = true;
      cachedDb = db;
      db.onversionchange = () => {
        closeOfflineDb();
      };
      db.onclose = () => {
        if (cachedDb === db) {
          cachedDb = null;
          dbPromise = null;
        }
      };
      resolve(db);
    };

    request.onerror = () => {
      if (settled) {
        return;
      }
      settled = true;
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open offline IndexedDB.'));
    };

    request.onblocked = () => {
      if (settled) {
        return;
      }
      settled = true;
      dbPromise = null;
      reject(new Error('Opening offline IndexedDB was blocked.'));
    };
  });

  if (!settled) {
    dbPromise = pending;
  }

  return pending;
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
  storeName: string = STORE_NAME,
): Promise<T> {
  return openOfflineDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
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
  operation: (packsStore: IDBObjectStore, metaStore: IDBObjectStore) => void,
): Promise<void> {
  return openOfflineDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_NAME, META_STORE_NAME], 'readwrite');
        const packsStore = tx.objectStore(STORE_NAME);
        const metaStore = tx.objectStore(META_STORE_NAME);

        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error ?? new Error('IndexedDB write transaction failed.'));
        tx.onabort = () =>
          reject(tx.error ?? new Error('IndexedDB write transaction aborted.'));

        operation(packsStore, metaStore);
      }),
  );
}

function isValidPackRecord<T>(
  record: unknown,
  expectedId: string,
): record is OfflinePackRecord<T> {
  if (!record || typeof record !== 'object') {
    return false;
  }
  const candidate = record as Partial<OfflinePackRecord<T>>;
  return (
    candidate.id === expectedId &&
    typeof candidate.sha256 === 'string' &&
    candidate.sha256.trim().length > 0 &&
    typeof candidate.byteSize === 'number' &&
    Number.isFinite(candidate.byteSize) &&
    candidate.data !== undefined &&
    candidate.data !== null
  );
}

async function prepareVerifiedPack<T = unknown>(
  input: SaveVerifiedPackInput<T>,
): Promise<{ record: OfflinePackRecord<T>; summary: OfflinePackSummary }> {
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
  return { record, summary: toPackSummary(record) };
}

/**
 * Verifies SHA-256 (when `expectedSha256` is provided), parses `rawPayload`,
 * and persists the verified pack into IndexedDB. Never writes on hash or parse failure.
 */
export async function saveVerifiedPack<T = unknown>(
  input: SaveVerifiedPackInput<T>,
): Promise<OfflinePackRecord<T>> {
  const { record, summary } = await prepareVerifiedPack(input);

  await runWriteTransaction((packsStore, metaStore) => {
    packsStore.put(record);
    metaStore.put(summary);
  });

  return record;
}

/**
 * Verifies SHA-256 and parses `rawPayload` first (always propagating validation,
 * IntegrityError, and parse errors), then attempts best-effort IndexedDB persistence
 * while returning the verified in-memory record even if storage fails.
 */
export async function verifyAndTrySavePack<T = unknown>(
  input: SaveVerifiedPackInput<T>,
): Promise<OfflinePackRecord<T>> {
  const { record, summary } = await prepareVerifiedPack(input);

  try {
    await runWriteTransaction((packsStore, metaStore) => {
      packsStore.put(record);
      metaStore.put(summary);
    });
  } catch {
    // Best-effort offline caching: ignore quota/IDB write failures after verification succeeds.
  }

  return record;
}

/**
 * Retrieves a stored offline pack by id, or null if not found or malformed.
 */
export async function getPack<T = unknown>(
  id: string,
): Promise<OfflinePackRecord<T> | null> {
  if (!id || id.trim().length === 0) {
    return null;
  }
  const result = await runReadRequest<unknown>((store) => store.get(id));
  if (result === undefined) {
    return null;
  }
  if (!isValidPackRecord<T>(result, id)) {
    void deletePack(id).catch(() => {});
    return null;
  }
  return result;
}

/**
 * Resiliently retrieves a stored offline pack by id, catching IDB/read errors and
 * optionally validating the `data` payload shape (evicting invalid entries).
 */
export async function tryGetPack<T = unknown>(
  id: string,
  isValidData?: (data: unknown) => data is T,
): Promise<OfflinePackRecord<T> | null> {
  try {
    const record = await getPack<T>(id);
    if (!record) {
      return null;
    }
    if (isValidData && !isValidData(record.data)) {
      void deletePack(id).catch(() => {});
      return null;
    }
    return record;
  } catch {
    return null;
  }
}

/**
 * Lists metadata for all stored offline packs without loading their `data` payloads.
 */
export async function listPacks(): Promise<OfflinePackSummary[]> {
  return runReadRequest<OfflinePackSummary[]>(
    (store) => store.getAll(),
    META_STORE_NAME,
  );
}

/**
 * Deletes a stored offline pack by id.
 */
export async function deletePack(id: string): Promise<void> {
  if (!id || id.trim().length === 0) {
    return;
  }
  await runWriteTransaction((packsStore, metaStore) => {
    packsStore.delete(id);
    metaStore.delete(id);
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
  await runWriteTransaction((packsStore, metaStore) => {
    packsStore.clear();
    metaStore.clear();
  });
}
