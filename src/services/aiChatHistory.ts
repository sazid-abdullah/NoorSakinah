import type { AiCitation } from './aiAssistant';
import { isValidHadithCollectionId } from './hadithRegistry';

export const AI_CHAT_DB_NAME = 'noorsakinah_ai_chats_v1';
export const AI_CHAT_DB_VERSION = 1;
export const AI_CHAT_EXPORT_APP_ID = 'noor-sakinah-ai-chats' as const;
export const AI_CHAT_EXPORT_VERSION = 1 as const;
export const MAX_AI_CHAT_EXPORT_BYTES = 5 * 1024 * 1024;

const CHATS_STORE_NAME = 'chats';
const CHAT_META_STORE_NAME = 'chat_meta';
const MAX_CHAT_TITLE_LENGTH = 60;
const UNTITLED_CHAT_TITLE = 'Untitled study chat';

export type PersistedAiChatMessage =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'assistant'; text: string; citations: AiCitation[] };

export interface AiChatThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: PersistedAiChatMessage[];
}

export interface AiChatSummary {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  byteSize: number;
}

export interface AiChatExportPayload {
  app: typeof AI_CHAT_EXPORT_APP_ID;
  version: typeof AI_CHAT_EXPORT_VERSION;
  exportedAt: string;
  threads: AiChatThread[];
}

export type AiChatImportErrorCode =
  | 'too_large'
  | 'invalid_json'
  | 'invalid_format'
  | 'unsupported_version'
  | 'empty_import';

export type AiChatImportParseResult =
  | { ok: true; threads: AiChatThread[] }
  | { ok: false; error: AiChatImportErrorCode };

let dbPromise: Promise<IDBDatabase> | null = null;
let cachedDb: IDBDatabase | null = null;
let threadSeq = 0;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function getUtf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  return text.length;
}

function openAiChatDb(): Promise<IDBDatabase> {
  if (cachedDb) {
    return Promise.resolve(cachedDb);
  }
  if (dbPromise) {
    return dbPromise;
  }

  if (typeof globalThis.indexedDB === 'undefined') {
    return Promise.reject(
      new Error('IndexedDB is unavailable in this environment.'),
    );
  }

  let request: IDBOpenDBRequest;
  try {
    request = globalThis.indexedDB.open(AI_CHAT_DB_NAME, AI_CHAT_DB_VERSION);
  } catch (err) {
    dbPromise = null;
    return Promise.reject(err);
  }

  let settled = false;
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CHATS_STORE_NAME)) {
        db.createObjectStore(CHATS_STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(CHAT_META_STORE_NAME)) {
        db.createObjectStore(CHAT_META_STORE_NAME, { keyPath: 'id' });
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
        closeAiChatDb();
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
      reject(
        request.error ?? new Error('Failed to open AI chat history IndexedDB.'),
      );
    };

    request.onblocked = () => {
      if (settled) {
        return;
      }
      settled = true;
      dbPromise = null;
      reject(new Error('Opening AI chat history IndexedDB was blocked.'));
    };
  });

  if (!settled) {
    dbPromise = pending;
  }

  return pending;
}

/**
 * Closes the cached AI chat IndexedDB handle cleanly (useful for test isolation).
 */
export function closeAiChatDb(): void {
  if (cachedDb) {
    cachedDb.close();
    cachedDb = null;
  }
  dbPromise = null;
}

function runReadRequest<T>(
  operation: (store: IDBObjectStore) => IDBRequest<T>,
  storeName: string = CHATS_STORE_NAME,
): Promise<T> {
  return openAiChatDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const request = operation(store);

        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
          reject(
            request.error ?? new Error('AI chat IndexedDB read request failed.'),
          );
        tx.onabort = () =>
          reject(
            tx.error ?? new Error('AI chat IndexedDB read transaction aborted.'),
          );
      }),
  );
}

function runWriteTransaction(
  operation: (chatsStore: IDBObjectStore, metaStore: IDBObjectStore) => void,
): Promise<void> {
  return openAiChatDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(
          [CHATS_STORE_NAME, CHAT_META_STORE_NAME],
          'readwrite',
        );
        const chatsStore = tx.objectStore(CHATS_STORE_NAME);
        const metaStore = tx.objectStore(CHAT_META_STORE_NAME);

        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(
            tx.error ?? new Error('AI chat IndexedDB write transaction failed.'),
          );
        tx.onabort = () =>
          reject(
            tx.error ?? new Error('AI chat IndexedDB write transaction aborted.'),
          );

        operation(chatsStore, metaStore);
      }),
  );
}

function sanitizeCitation(raw: unknown): AiCitation | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  if (raw.kind === 'quran') {
    const surah = raw.surah;
    const ayah = raw.ayah;
    const label = typeof raw.label === 'string' ? raw.label.trim() : '';
    if (
      typeof surah !== 'number' ||
      !Number.isInteger(surah) ||
      surah < 1 ||
      surah > 114 ||
      typeof ayah !== 'number' ||
      !Number.isInteger(ayah) ||
      ayah < 1 ||
      label.length === 0
    ) {
      return null;
    }

    const quote = typeof raw.quote === 'string' ? raw.quote.trim() : '';
    return {
      kind: 'quran',
      surah,
      ayah,
      label,
      ...(quote.length > 0 ? { quote } : {}),
    };
  }

  if (raw.kind === 'hadith') {
    const collectionId = raw.collectionId;
    const hadithNumber = raw.hadithNumber;
    const label = typeof raw.label === 'string' ? raw.label.trim() : '';
    if (
      typeof collectionId !== 'string' ||
      !isValidHadithCollectionId(collectionId) ||
      typeof hadithNumber !== 'number' ||
      !Number.isFinite(hadithNumber) ||
      hadithNumber <= 0 ||
      label.length === 0
    ) {
      return null;
    }

    const sectionNumber =
      typeof raw.sectionNumber === 'number' &&
      Number.isInteger(raw.sectionNumber) &&
      raw.sectionNumber >= 0
        ? raw.sectionNumber
        : undefined;
    const quote = typeof raw.quote === 'string' ? raw.quote.trim() : '';

    return {
      kind: 'hadith',
      collectionId,
      hadithNumber,
      label,
      ...(sectionNumber !== undefined ? { sectionNumber } : {}),
      ...(quote.length > 0 ? { quote } : {}),
    };
  }

  return null;
}

function sanitizeMessage(
  raw: unknown,
  fallbackIndex: number,
  allowGeneratedId: boolean,
): PersistedAiChatMessage | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
  const id =
    rawId.length > 0
      ? rawId
      : allowGeneratedId
        ? `msg_${fallbackIndex + 1}`
        : '';
  if (id.length === 0) {
    return null;
  }

  const text = typeof raw.text === 'string' ? raw.text.trim() : '';
  if (text.length === 0) {
    return null;
  }

  if (raw.role === 'user') {
    return {
      id,
      role: 'user',
      text,
    };
  }

  if (raw.role === 'assistant') {
    const citations = Array.isArray(raw.citations)
      ? raw.citations
          .map((item) => sanitizeCitation(item))
          .filter((item): item is AiCitation => item !== null)
      : [];

    return {
      id,
      role: 'assistant',
      text,
      citations,
    };
  }

  return null;
}

function sanitizeMessages(
  rawMessages: unknown,
  allowGeneratedId: boolean,
): PersistedAiChatMessage[] {
  if (!Array.isArray(rawMessages)) {
    return [];
  }

  const cleaned: PersistedAiChatMessage[] = [];
  for (let i = 0; i < rawMessages.length; i += 1) {
    const sanitized = sanitizeMessage(rawMessages[i], i, allowGeneratedId);
    if (sanitized !== null) {
      cleaned.push(sanitized);
    }
  }
  return cleaned;
}

function sanitizeThread(
  raw: unknown,
  fallbackNow?: number,
): AiChatThread | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (id.length === 0) {
    return null;
  }

  const messages = sanitizeMessages(raw.messages, true);
  if (messages.length === 0) {
    return null;
  }

  const nowMs = fallbackNow ?? Date.now();
  const createdAt =
    typeof raw.createdAt === 'number' &&
    Number.isFinite(raw.createdAt) &&
    raw.createdAt >= 0
      ? raw.createdAt
      : nowMs;
  const updatedAt =
    typeof raw.updatedAt === 'number' &&
    Number.isFinite(raw.updatedAt) &&
    raw.updatedAt >= 0
      ? raw.updatedAt
      : createdAt;

  const rawTitle = typeof raw.title === 'string' ? raw.title.trim() : '';
  const title = rawTitle.length > 0 ? rawTitle : deriveChatTitle(messages);

  return {
    id,
    title,
    createdAt,
    updatedAt,
    messages,
  };
}

function isStrictlyValidStoredThread(
  record: unknown,
  expectedId: string,
): record is AiChatThread {
  if (!isPlainObject(record)) {
    return false;
  }
  if (
    record.id !== expectedId ||
    typeof record.title !== 'string' ||
    record.title.trim().length === 0 ||
    typeof record.createdAt !== 'number' ||
    !Number.isFinite(record.createdAt) ||
    typeof record.updatedAt !== 'number' ||
    !Number.isFinite(record.updatedAt) ||
    !Array.isArray(record.messages) ||
    record.messages.length === 0
  ) {
    return false;
  }

  for (let i = 0; i < record.messages.length; i += 1) {
    const rawMsg = record.messages[i];
    const sanitized = sanitizeMessage(rawMsg, i, false);
    if (!sanitized) {
      return false;
    }
    if (sanitized.role === 'assistant') {
      const rawAssistant = rawMsg as { citations?: unknown };
      if (!Array.isArray(rawAssistant.citations)) {
        return false;
      }
      if (rawAssistant.citations.length !== sanitized.citations.length) {
        return false;
      }
    }
  }

  return true;
}

function isValidChatSummary(record: unknown): record is AiChatSummary {
  if (!isPlainObject(record)) {
    return false;
  }
  return (
    typeof record.id === 'string' &&
    record.id.trim().length > 0 &&
    typeof record.title === 'string' &&
    record.title.trim().length > 0 &&
    typeof record.createdAt === 'number' &&
    Number.isFinite(record.createdAt) &&
    typeof record.updatedAt === 'number' &&
    Number.isFinite(record.updatedAt) &&
    typeof record.messageCount === 'number' &&
    Number.isInteger(record.messageCount) &&
    record.messageCount >= 0 &&
    typeof record.byteSize === 'number' &&
    Number.isFinite(record.byteSize) &&
    record.byteSize >= 0
  );
}

function toSummary(thread: AiChatThread): AiChatSummary {
  return {
    id: thread.id,
    title: thread.title,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
    messageCount: thread.messages.length,
    byteSize: getUtf8ByteLength(JSON.stringify(thread)),
  };
}

/**
 * Derives a concise chat title from the first user message (max 60 chars with ellipsis).
 */
export function deriveChatTitle(
  messages: readonly PersistedAiChatMessage[],
): string {
  for (const msg of messages) {
    if (msg.role === 'user') {
      const collapsed = msg.text.replace(/\s+/g, ' ').trim();
      if (collapsed.length === 0) {
        continue;
      }
      if (collapsed.length <= MAX_CHAT_TITLE_LENGTH) {
        return collapsed;
      }
      return `${collapsed.slice(0, MAX_CHAT_TITLE_LENGTH - 1).trimEnd()}…`;
    }
  }
  return UNTITLED_CHAT_TITLE;
}

/**
 * Generates a unique, non-empty identifier for a persisted AI study chat thread.
 */
export function createChatThreadId(now: number = Date.now()): string {
  threadSeq += 1;
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  return `chat_${now}_${threadSeq}_${randomSuffix}`;
}

/**
 * Sanitizes and saves a chat thread plus its lightweight summary into IndexedDB.
 */
export async function saveAiChatThread(
  thread: AiChatThread,
): Promise<AiChatSummary> {
  const id = typeof thread?.id === 'string' ? thread.id.trim() : '';
  if (id.length === 0) {
    throw new Error('Chat thread id must be a non-empty string.');
  }

  const messages = sanitizeMessages(thread.messages, true);
  if (messages.length === 0) {
    throw new Error('Chat thread must contain at least one valid message.');
  }

  const nowMs = Date.now();
  const createdAt =
    typeof thread.createdAt === 'number' &&
    Number.isFinite(thread.createdAt) &&
    thread.createdAt >= 0
      ? thread.createdAt
      : nowMs;
  const updatedAt =
    typeof thread.updatedAt === 'number' &&
    Number.isFinite(thread.updatedAt) &&
    thread.updatedAt >= 0
      ? thread.updatedAt
      : createdAt;

  const rawTitle = typeof thread.title === 'string' ? thread.title.trim() : '';
  const title = rawTitle.length > 0 ? rawTitle : deriveChatTitle(messages);

  const cleanThread: AiChatThread = {
    id,
    title,
    createdAt,
    updatedAt,
    messages,
  };
  const summary = toSummary(cleanThread);

  await runWriteTransaction((chatsStore, metaStore) => {
    chatsStore.put(cleanThread);
    metaStore.put(summary);
  });

  return summary;
}

/**
 * Lists lightweight chat metadata from `chat_meta`, sorted by `updatedAt` descending.
 */
export async function listAiChatSummaries(): Promise<AiChatSummary[]> {
  const rawSummaries = await runReadRequest<unknown[]>(
    (store) => store.getAll(),
    CHAT_META_STORE_NAME,
  );
  if (!Array.isArray(rawSummaries)) {
    return [];
  }
  return rawSummaries
    .filter((entry): entry is AiChatSummary => isValidChatSummary(entry))
    .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
}

/**
 * Loads a full chat thread by `id` from IndexedDB, evicting corrupted records if found.
 */
export async function getAiChatThread(id: string): Promise<AiChatThread | null> {
  const normalizedId = typeof id === 'string' ? id.trim() : '';
  if (normalizedId.length === 0) {
    return null;
  }

  const record = await runReadRequest<unknown>(
    (store) => store.get(normalizedId),
    CHATS_STORE_NAME,
  );
  if (record === undefined) {
    return null;
  }

  if (!isStrictlyValidStoredThread(record, normalizedId)) {
    await deleteAiChatThread(normalizedId).catch(() => {});
    return null;
  }

  return record;
}

/**
 * Deletes a chat thread and its metadata entry by `id`.
 */
export async function deleteAiChatThread(id: string): Promise<void> {
  const normalizedId = typeof id === 'string' ? id.trim() : '';
  if (normalizedId.length === 0) {
    return;
  }

  await runWriteTransaction((chatsStore, metaStore) => {
    chatsStore.delete(normalizedId);
    metaStore.delete(normalizedId);
  });
}

/**
 * Clears all stored AI chat threads and metadata from IndexedDB.
 */
export async function clearAllAiChatThreads(): Promise<void> {
  await runWriteTransaction((chatsStore, metaStore) => {
    chatsStore.clear();
    metaStore.clear();
  });
}

/**
 * Returns total UTF-8 byte size across all stored AI chat threads.
 */
export async function getAiChatStorageBytes(): Promise<number> {
  const summaries = await listAiChatSummaries();
  return summaries.reduce((total, summary) => total + summary.byteSize, 0);
}

/**
 * Loads all valid full AI chat threads from IndexedDB, sorted by `updatedAt` descending.
 */
export async function exportAllAiChatThreads(): Promise<AiChatThread[]> {
  const rawThreads = await runReadRequest<unknown[]>(
    (store) => store.getAll(),
    CHATS_STORE_NAME,
  );
  if (!Array.isArray(rawThreads)) {
    return [];
  }

  return rawThreads
    .map((entry) => sanitizeThread(entry))
    .filter((entry): entry is AiChatThread => entry !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
}

/**
 * Builds the local-date filename for AI chat export downloads.
 */
export function getAiChatExportFilename(now: Date = new Date()): string {
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${AI_CHAT_EXPORT_APP_ID}-${year}-${month}-${day}.json`;
}

/**
 * Serializes sanitized AI chat threads into a validated export JSON payload (never includes API keys).
 */
export function serializeAiChatExport(
  threads: readonly AiChatThread[],
  now: Date = new Date(),
): string {
  const nowMs = now.getTime();
  const sanitizedThreads = threads
    .map((thread) => sanitizeThread(thread, nowMs))
    .filter((thread): thread is AiChatThread => thread !== null);

  const payload: AiChatExportPayload = {
    app: AI_CHAT_EXPORT_APP_ID,
    version: AI_CHAT_EXPORT_VERSION,
    exportedAt: now.toISOString(),
    threads: sanitizedThreads,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Validates and sanitizes an imported AI chat JSON string without touching IndexedDB.
 */
export function parseAiChatImportJson(rawText: string): AiChatImportParseResult {
  if (typeof rawText !== 'string') {
    return { ok: false, error: 'invalid_json' };
  }

  if (getUtf8ByteLength(rawText) > MAX_AI_CHAT_EXPORT_BYTES) {
    return { ok: false, error: 'too_large' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'invalid_json' };
  }

  if (
    !isPlainObject(parsed) ||
    parsed.app !== AI_CHAT_EXPORT_APP_ID ||
    !Array.isArray(parsed.threads)
  ) {
    return { ok: false, error: 'invalid_format' };
  }

  if (parsed.version !== AI_CHAT_EXPORT_VERSION) {
    return { ok: false, error: 'unsupported_version' };
  }

  const byId = new Map<string, AiChatThread>();
  const fallbackNow = Date.now();
  for (const item of parsed.threads) {
    const clean = sanitizeThread(item, fallbackNow);
    if (!clean) {
      continue;
    }
    const existing = byId.get(clean.id);
    if (!existing || clean.updatedAt > existing.updatedAt) {
      byId.set(clean.id, clean);
    }
  }

  const threads = Array.from(byId.values());
  if (threads.length === 0) {
    return { ok: false, error: 'empty_import' };
  }

  return { ok: true, threads };
}

/**
 * Merges imported AI chat threads into IndexedDB without deleting existing chats.
 */
export async function importAiChatThreads(
  threads: readonly AiChatThread[],
): Promise<{ importedCount: number; updatedCount: number; skippedCount: number }> {
  const existingSummaries = await listAiChatSummaries();
  const existingUpdatedAt = new Map<string, number>();
  for (const summary of existingSummaries) {
    existingUpdatedAt.set(summary.id, summary.updatedAt);
  }

  let importedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  for (const incoming of threads) {
    const clean = sanitizeThread(incoming);
    if (!clean) {
      skippedCount += 1;
      continue;
    }

    const prevUpdatedAt = existingUpdatedAt.get(clean.id);
    if (prevUpdatedAt === undefined) {
      await saveAiChatThread(clean);
      existingUpdatedAt.set(clean.id, clean.updatedAt);
      importedCount += 1;
      continue;
    }

    if (clean.updatedAt > prevUpdatedAt) {
      await saveAiChatThread(clean);
      existingUpdatedAt.set(clean.id, clean.updatedAt);
      updatedCount += 1;
      continue;
    }

    skippedCount += 1;
  }

  return { importedCount, updatedCount, skippedCount };
}
