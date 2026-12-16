import type { Lang } from '../i18n/translations';
import {
  AUDIO_STORAGE_KEY,
} from '../store/audioPlayer';
import {
  BOOKMARKS_STORAGE_KEY,
  sanitizeHadithBookmark,
  type AyahBookmark,
  type HadithBookmark,
  type LastReadPosition,
  type ReadingState,
} from '../store/bookmarks';
import {
  DEFAULT_PREFERENCES,
  PREFS_STORAGE_KEY,
  type ArabicScript,
  type Preferences,
  type ThemeMode,
} from '../store/preferences';
import {
  SALAT_NAMES,
  WORSHIP_STORAGE_KEY,
  getLocalDateKey,
  isValidDateKey,
  type DailyWorshipRecord,
  type SalatName,
  type WorshipState,
} from '../store/worshipTracker';
import { DEFAULT_RECITER_ID, isValidReciterId } from './audioRegistry';
import {
  TASBIH_STORAGE_KEY,
  sanitizeTasbihState,
  type TasbihState,
} from './dailyContent';
import {
  PRAYER_NOTIF_STORAGE_KEY,
  sanitizePrayerNotifPrefs,
  type PrayerNotificationPrefs,
} from './prayerNotifications';
import {
  PRAYER_PREFS_STORAGE_KEY,
  sanitizePrayerPrefs,
  type PrayerLocationPrefs,
} from './prayerTimesApi';

export const BACKUP_APP_ID = 'noor-sakinah' as const;
export const BACKUP_SCHEMA_VERSION = 1 as const;
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

export interface BackupAudioPrefs {
  reciterId: string;
  autoAdvance: boolean;
}

export interface NoorSakinahBackupData {
  worship: WorshipState;
  reading: ReadingState;
  prefs: Preferences;
  audio: BackupAudioPrefs;
  tasbih: TasbihState;
  prayerPrefs: PrayerLocationPrefs;
  prayerNotif: PrayerNotificationPrefs;
}

export interface NoorSakinahBackupPayload {
  app: typeof BACKUP_APP_ID;
  version: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  data: NoorSakinahBackupData;
}

export type BackupParseErrorCode =
  | 'too_large'
  | 'invalid_json'
  | 'invalid_format'
  | 'unsupported_version'
  | 'empty_backup';

const BACKUP_SECTION_KEYS = [
  'worship',
  'reading',
  'prefs',
  'audio',
  'tasbih',
  'prayerPrefs',
  'prayerNotif',
] as const;

const DEFAULT_DAILY_AYAH_GOAL = 10;
const MIN_AYAH_GOAL = 1;
const MAX_AYAH_GOAL = 500;

const DEFAULT_AUDIO_PREFS: BackupAudioPrefs = {
  reciterId: DEFAULT_RECITER_ID,
  autoAdvance: true,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isDangerousKey(key: string): boolean {
  return key === '__proto__' || key === 'constructor' || key === 'prototype';
}

function getOwnProperty(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

function getUtf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  return text.length;
}

function createEmptyPrayers(): Record<SalatName, boolean> {
  return {
    fajr: false,
    dhuhr: false,
    asr: false,
    maghrib: false,
    isha: false,
  };
}

function clampDailyAyahGoal(goal: unknown): number {
  if (typeof goal !== 'number' || !Number.isFinite(goal)) {
    return DEFAULT_DAILY_AYAH_GOAL;
  }
  return Math.min(MAX_AYAH_GOAL, Math.max(MIN_AYAH_GOAL, Math.floor(goal)));
}

function sanitizeNonNegInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.floor(value);
}

function sanitizeWorshipDayRecord(
  dateKey: string,
  raw: unknown,
): DailyWorshipRecord | null {
  if (isDangerousKey(dateKey) || !isValidDateKey(dateKey) || !isPlainObject(raw)) {
    return null;
  }

  const rawPrayers = isPlainObject(raw.prayers) ? raw.prayers : {};
  const prayers = createEmptyPrayers();
  for (const salat of SALAT_NAMES) {
    prayers[salat] = getOwnProperty(rawPrayers, salat) === true;
  }

  const updatedAtRaw = getOwnProperty(raw, 'updatedAt');
  const updatedAt =
    typeof updatedAtRaw === 'number' &&
    Number.isFinite(updatedAtRaw) &&
    updatedAtRaw >= 0
      ? updatedAtRaw
      : 0;

  return {
    date: dateKey,
    prayers,
    ayahsRead: sanitizeNonNegInt(getOwnProperty(raw, 'ayahsRead')),
    studyMinutes: sanitizeNonNegInt(getOwnProperty(raw, 'studyMinutes')),
    updatedAt,
  };
}

function sanitizeWorshipState(raw: unknown): WorshipState {
  if (!isPlainObject(raw)) {
    return {
      days: {},
      dailyAyahGoal: DEFAULT_DAILY_AYAH_GOAL,
    };
  }

  const days: Record<string, DailyWorshipRecord> = {};
  const rawDays = getOwnProperty(raw, 'days');
  if (isPlainObject(rawDays)) {
    for (const [key, value] of Object.entries(rawDays)) {
      if (isDangerousKey(key)) {
        continue;
      }
      const sanitized = sanitizeWorshipDayRecord(key, value);
      if (sanitized) {
        days[key] = sanitized;
      }
    }
  }

  return {
    days,
    dailyAyahGoal: clampDailyAyahGoal(getOwnProperty(raw, 'dailyAyahGoal')),
  };
}

function isValidSurah(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 114
  );
}

function isValidAyah(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

function sanitizeAyahBookmark(raw: unknown): AyahBookmark | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  const verseKey = getOwnProperty(raw, 'verseKey');
  const surah = getOwnProperty(raw, 'surah');
  const ayah = getOwnProperty(raw, 'ayah');
  const surahName = getOwnProperty(raw, 'surahName');
  const savedAt = getOwnProperty(raw, 'savedAt');

  if (
    typeof verseKey !== 'string' ||
    verseKey.trim().length === 0 ||
    !isValidSurah(surah) ||
    !isValidAyah(ayah) ||
    typeof surahName !== 'string' ||
    typeof savedAt !== 'number' ||
    !Number.isFinite(savedAt)
  ) {
    return null;
  }

  return {
    verseKey: verseKey.trim(),
    surah,
    ayah,
    surahName,
    savedAt,
  };
}

function sanitizeLastRead(raw: unknown): LastReadPosition | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  const surah = getOwnProperty(raw, 'surah');
  const ayah = getOwnProperty(raw, 'ayah');
  const surahName = getOwnProperty(raw, 'surahName');
  const updatedAt = getOwnProperty(raw, 'updatedAt');

  if (
    !isValidSurah(surah) ||
    !isValidAyah(ayah) ||
    typeof surahName !== 'string' ||
    typeof updatedAt !== 'number' ||
    !Number.isFinite(updatedAt)
  ) {
    return null;
  }

  return {
    surah,
    ayah,
    surahName,
    updatedAt,
  };
}

function deduplicateByKey<T>(
  rawList: unknown,
  sanitizeItem: (entry: unknown) => T | null,
  getKey: (item: T) => string,
): T[] {
  const result: T[] = [];
  const seenKeys = new Set<string>();
  if (Array.isArray(rawList)) {
    for (const item of rawList) {
      const valid = sanitizeItem(item);
      if (valid) {
        const key = getKey(valid);
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          result.push(valid);
        }
      }
    }
  }
  return result;
}

function sanitizeReadingState(raw: unknown): ReadingState {
  if (!isPlainObject(raw)) {
    return {
      bookmarks: [],
      hadithBookmarks: [],
      lastRead: null,
    };
  }

  const bookmarks = deduplicateByKey(
    getOwnProperty(raw, 'bookmarks'),
    sanitizeAyahBookmark,
    (b) => b.verseKey,
  );
  const hadithBookmarks = deduplicateByKey<HadithBookmark>(
    getOwnProperty(raw, 'hadithBookmarks'),
    (entry) => (isPlainObject(entry) ? sanitizeHadithBookmark(entry) : null),
    (b) => b.hadithKey,
  );
  const lastRead = sanitizeLastRead(getOwnProperty(raw, 'lastRead'));

  return {
    bookmarks,
    hadithBookmarks,
    lastRead,
  };
}

function sanitizePreferences(raw: unknown): Preferences {
  if (!isPlainObject(raw)) {
    return { ...DEFAULT_PREFERENCES };
  }

  const rawTheme = getOwnProperty(raw, 'theme');
  const theme: ThemeMode =
    rawTheme === 'light' || rawTheme === 'dark'
      ? rawTheme
      : DEFAULT_PREFERENCES.theme;

  const rawLang = getOwnProperty(raw, 'lang');
  const lang: Lang =
    rawLang === 'en' || rawLang === 'bn' ? rawLang : DEFAULT_PREFERENCES.lang;

  const rawScript = getOwnProperty(raw, 'arabicScript');
  const arabicScript: ArabicScript =
    rawScript === 'indopak' || rawScript === 'uthmani'
      ? rawScript
      : DEFAULT_PREFERENCES.arabicScript;

  return { theme, lang, arabicScript };
}

function sanitizeAudioPrefs(raw: unknown): BackupAudioPrefs {
  if (!isPlainObject(raw)) {
    return { ...DEFAULT_AUDIO_PREFS };
  }

  const rawReciterId = getOwnProperty(raw, 'reciterId');
  const reciterId =
    typeof rawReciterId === 'string' && isValidReciterId(rawReciterId)
      ? rawReciterId
      : DEFAULT_AUDIO_PREFS.reciterId;

  const rawAutoAdvance = getOwnProperty(raw, 'autoAdvance');
  const autoAdvance =
    typeof rawAutoAdvance === 'boolean'
      ? rawAutoAdvance
      : DEFAULT_AUDIO_PREFS.autoAdvance;

  return { reciterId, autoAdvance };
}

function readJsonFromStorage(
  storage: Pick<Storage, 'getItem'> | undefined,
  key: string,
): unknown {
  if (!storage) {
    return undefined;
  }
  try {
    const raw = storage.getItem(key);
    if (!raw) {
      return undefined;
    }
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function resolveDefaultStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function sanitizeBackupData(
  rawData: Record<string, unknown>,
  todayKey?: string,
): NoorSakinahBackupData {
  const rawPrayerPrefs = getOwnProperty(rawData, 'prayerPrefs');
  return {
    worship: sanitizeWorshipState(getOwnProperty(rawData, 'worship')),
    reading: sanitizeReadingState(getOwnProperty(rawData, 'reading')),
    prefs: sanitizePreferences(getOwnProperty(rawData, 'prefs')),
    audio: sanitizeAudioPrefs(getOwnProperty(rawData, 'audio')),
    tasbih: sanitizeTasbihState(getOwnProperty(rawData, 'tasbih'), todayKey),
    prayerPrefs: sanitizePrayerPrefs(
      isPlainObject(rawPrayerPrefs) ? rawPrayerPrefs : null,
    ),
    prayerNotif: sanitizePrayerNotifPrefs(getOwnProperty(rawData, 'prayerNotif')),
  };
}

/**
 * Returns a deterministic local-date filename: `noorsakinah-backup-YYYY-MM-DD.json`.
 */
export function getBackupFilename(now: Date = new Date()): string {
  const safeDate =
    now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  return `noorsakinah-backup-${getLocalDateKey(safeDate)}.json`;
}

/**
 * Reads and sanitizes the 7 allowed NoorSakinah localStorage keys into a versioned backup payload.
 * Strictly excludes `noorsakinah_ai_prefs_v1` / API keys.
 */
export function createBackupPayload(options?: {
  storage?: Pick<Storage, 'getItem'>;
  now?: Date;
  todayKey?: string;
}): NoorSakinahBackupPayload {
  const safeNow =
    options?.now instanceof Date && !Number.isNaN(options.now.getTime())
      ? options.now
      : new Date();
  const storage = options?.storage ?? resolveDefaultStorage();
  const resolvedTodayKey =
    typeof options?.todayKey === 'string' && isValidDateKey(options.todayKey)
      ? options.todayKey
      : getLocalDateKey(safeNow);

  const rawPrayerPrefs = readJsonFromStorage(storage, PRAYER_PREFS_STORAGE_KEY);

  return {
    app: BACKUP_APP_ID,
    version: BACKUP_SCHEMA_VERSION,
    exportedAt: safeNow.toISOString(),
    data: {
      worship: sanitizeWorshipState(
        readJsonFromStorage(storage, WORSHIP_STORAGE_KEY),
      ),
      reading: sanitizeReadingState(
        readJsonFromStorage(storage, BOOKMARKS_STORAGE_KEY),
      ),
      prefs: sanitizePreferences(
        readJsonFromStorage(storage, PREFS_STORAGE_KEY),
      ),
      audio: sanitizeAudioPrefs(
        readJsonFromStorage(storage, AUDIO_STORAGE_KEY),
      ),
      tasbih: sanitizeTasbihState(
        readJsonFromStorage(storage, TASBIH_STORAGE_KEY),
        resolvedTodayKey,
      ),
      prayerPrefs: sanitizePrayerPrefs(
        isPlainObject(rawPrayerPrefs) ? rawPrayerPrefs : null,
      ),
      prayerNotif: sanitizePrayerNotifPrefs(
        readJsonFromStorage(storage, PRAYER_NOTIF_STORAGE_KEY),
      ),
    },
  };
}

/**
 * Serializes a backup payload into pretty-printed JSON.
 */
export function serializeBackup(payload: NoorSakinahBackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

/**
 * Validates and sanitizes an untrusted JSON backup string into a normalized payload.
 */
export function parseBackupJson(
  rawText: string,
  options?: { todayKey?: string },
):
  | { ok: true; payload: NoorSakinahBackupPayload }
  | { ok: false; error: BackupParseErrorCode } {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return { ok: false, error: 'invalid_json' };
  }

  if (
    rawText.length > MAX_BACKUP_BYTES ||
    getUtf8ByteLength(rawText) > MAX_BACKUP_BYTES
  ) {
    return { ok: false, error: 'too_large' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'invalid_json' };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'invalid_format' };
  }

  const app = getOwnProperty(parsed, 'app');
  if (app !== BACKUP_APP_ID) {
    return { ok: false, error: 'invalid_format' };
  }

  const version = getOwnProperty(parsed, 'version');
  if (typeof version !== 'number' || !Number.isFinite(version)) {
    return { ok: false, error: 'invalid_format' };
  }
  if (version !== BACKUP_SCHEMA_VERSION) {
    return { ok: false, error: 'unsupported_version' };
  }

  const rawData = getOwnProperty(parsed, 'data');
  if (!isPlainObject(rawData)) {
    return { ok: false, error: 'invalid_format' };
  }

  const hasRecognizedSection = BACKUP_SECTION_KEYS.some((key) =>
    Object.prototype.hasOwnProperty.call(rawData, key),
  );
  if (!hasRecognizedSection) {
    return { ok: false, error: 'empty_backup' };
  }

  const rawExportedAt = getOwnProperty(parsed, 'exportedAt');
  const exportedAt =
    typeof rawExportedAt === 'string' &&
    rawExportedAt.trim().length > 0 &&
    !Number.isNaN(Date.parse(rawExportedAt))
      ? rawExportedAt
      : new Date().toISOString();

  return {
    ok: true,
    payload: {
      app: BACKUP_APP_ID,
      version: BACKUP_SCHEMA_VERSION,
      exportedAt,
      data: sanitizeBackupData(rawData, options?.todayKey),
    },
  };
}

/**
 * Writes all 7 sanitized backup sections to their exact localStorage keys.
 * Strictly never touches or clears `noorsakinah_ai_prefs_v1`.
 */
export function applyBackupToStorage(
  data: NoorSakinahBackupData,
  storage?: Pick<Storage, 'setItem'> & Partial<Pick<Storage, 'getItem' | 'removeItem'>>,
): { ok: true } | { ok: false; error: 'storage_error' } {
  const targetStorage = storage ?? resolveDefaultStorage();
  if (!targetStorage) {
    return { ok: false, error: 'storage_error' };
  }

  const rawData = isPlainObject(data)
    ? (data as unknown as Record<string, unknown>)
    : {};
  const rawTasbih = getOwnProperty(rawData, 'tasbih');
  const tasbihDateKey =
    isPlainObject(rawTasbih) && typeof getOwnProperty(rawTasbih, 'dateKey') === 'string'
      ? (getOwnProperty(rawTasbih, 'dateKey') as string)
      : undefined;

  const sanitized = sanitizeBackupData(rawData, tasbihDateKey);

  const entries: ReadonlyArray<readonly [string, string]> = [
    [WORSHIP_STORAGE_KEY, JSON.stringify(sanitized.worship)],
    [BOOKMARKS_STORAGE_KEY, JSON.stringify(sanitized.reading)],
    [PREFS_STORAGE_KEY, JSON.stringify(sanitized.prefs)],
    [AUDIO_STORAGE_KEY, JSON.stringify(sanitized.audio)],
    [TASBIH_STORAGE_KEY, JSON.stringify(sanitized.tasbih)],
    [PRAYER_PREFS_STORAGE_KEY, JSON.stringify(sanitized.prayerPrefs)],
    [PRAYER_NOTIF_STORAGE_KEY, JSON.stringify(sanitized.prayerNotif)],
  ];

  const previousValues = new Map<string, string | null>();
  if (typeof targetStorage.getItem === 'function') {
    for (const [key] of entries) {
      try {
        previousValues.set(key, targetStorage.getItem(key));
      } catch {
        previousValues.set(key, null);
      }
    }
  }

  const writtenKeys: string[] = [];
  try {
    for (const [key, serializedValue] of entries) {
      targetStorage.setItem(key, serializedValue);
      writtenKeys.push(key);
    }
    return { ok: true };
  } catch {
    for (let i = writtenKeys.length - 1; i >= 0; i -= 1) {
      const key = writtenKeys[i];
      if (!previousValues.has(key)) {
        continue;
      }
      const prev = previousValues.get(key) ?? null;
      try {
        if (typeof prev === 'string') {
          targetStorage.setItem(key, prev);
        } else if (typeof targetStorage.removeItem === 'function') {
          targetStorage.removeItem(key);
        }
      } catch {
        // Best-effort per-key rollback
      }
    }
    return { ok: false, error: 'storage_error' };
  }
}
