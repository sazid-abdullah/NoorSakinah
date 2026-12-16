import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_RECITER_ID } from '../services/audioRegistry';
import {
  BACKUP_APP_ID,
  BACKUP_SCHEMA_VERSION,
  MAX_BACKUP_BYTES,
  applyBackupToStorage,
  createBackupPayload,
  getBackupFilename,
  parseBackupJson,
  serializeBackup,
} from '../services/backup';
import { TASBIH_STORAGE_KEY } from '../services/dailyContent';
import {
  DEFAULT_PRAYER_NOTIF_PREFS,
  PRAYER_NOTIF_STORAGE_KEY,
} from '../services/prayerNotifications';
import {
  DEFAULT_PRAYER_PREFS,
  PRAYER_PREFS_STORAGE_KEY,
} from '../services/prayerTimesApi';
import { AUDIO_STORAGE_KEY } from '../store/audioPlayer';
import { BOOKMARKS_STORAGE_KEY } from '../store/bookmarks';
import { DEFAULT_PREFERENCES, PREFS_STORAGE_KEY } from '../store/preferences';
import { WORSHIP_STORAGE_KEY } from '../store/worshipTracker';

const AI_PREFS_STORAGE_KEY = 'noorsakinah_ai_prefs_v1';

describe('backup service', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('round-trips populated data across all 7 storage keys', () => {
    const todayKey = '2026-12-14';
    const fixedNow = new Date('2026-12-14T13:30:00.000Z');

    const worship = {
      days: {
        '2026-12-14': {
          date: '2026-12-14',
          prayers: {
            fajr: true,
            dhuhr: true,
            asr: false,
            maghrib: true,
            isha: false,
          },
          ayahsRead: 25,
          studyMinutes: 40,
          updatedAt: 1734183000000,
        },
      },
      dailyAyahGoal: 30,
    };

    const reading = {
      bookmarks: [
        {
          verseKey: '2:255',
          surah: 2,
          ayah: 255,
          surahName: 'Al-Baqarah',
          savedAt: 1734180000000,
        },
      ],
      hadithBookmarks: [
        {
          hadithKey: 'bukhari:1',
          collectionId: 'bukhari',
          sectionNumber: 1,
          hadithNumber: 1,
          excerpt: 'Actions are judged by intentions.',
          savedAt: 1734181000000,
        },
      ],
      lastRead: {
        surah: 36,
        ayah: 12,
        surahName: 'Ya-Sin',
        updatedAt: 1734182000000,
      },
    };

    const prefs = {
      theme: 'dark' as const,
      lang: 'bn' as const,
      arabicScript: 'uthmani' as const,
    };

    const audio = {
      reciterId: 'husary',
      autoAdvance: false,
    };

    const tasbih = {
      dateKey: todayKey,
      activePresetId: 'alhamdulillah' as const,
      count: 19,
      target: 99,
      totalToday: 65,
      adhkarProgress: {
        'morning-ayat-al-kursi': 1,
        'after-salat-subhanallah': 33,
      },
    };

    const prayerPrefs = {
      city: 'Sylhet',
      country: 'Bangladesh',
      method: 2,
      school: 0 as const,
    };

    const prayerNotif = {
      enabled: true,
      prayers: {
        fajr: true,
        dhuhr: false,
        asr: true,
        maghrib: true,
        isha: false,
      },
      leadMinutes: 10 as const,
    };

    window.localStorage.setItem(WORSHIP_STORAGE_KEY, JSON.stringify(worship));
    window.localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(reading));
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(audio));
    window.localStorage.setItem(TASBIH_STORAGE_KEY, JSON.stringify(tasbih));
    window.localStorage.setItem(
      PRAYER_PREFS_STORAGE_KEY,
      JSON.stringify(prayerPrefs),
    );
    window.localStorage.setItem(
      PRAYER_NOTIF_STORAGE_KEY,
      JSON.stringify(prayerNotif),
    );

    const payload = createBackupPayload({ now: fixedNow, todayKey });
    expect(payload.app).toBe(BACKUP_APP_ID);
    expect(payload.version).toBe(BACKUP_SCHEMA_VERSION);
    expect(payload.exportedAt).toBe(fixedNow.toISOString());

    const serialized = serializeBackup(payload);
    expect(serialized).toContain('\n  "app": "noor-sakinah"');

    const parsed = parseBackupJson(serialized, { todayKey });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      throw new Error('Expected backup parse to succeed');
    }

    expect(parsed.payload).toEqual(payload);

    window.localStorage.clear();
    const applied = applyBackupToStorage(parsed.payload.data);
    expect(applied).toEqual({ ok: true });

    expect(
      JSON.parse(window.localStorage.getItem(WORSHIP_STORAGE_KEY) ?? 'null'),
    ).toEqual(worship);
    expect(
      JSON.parse(window.localStorage.getItem(BOOKMARKS_STORAGE_KEY) ?? 'null'),
    ).toEqual(reading);
    expect(
      JSON.parse(window.localStorage.getItem(PREFS_STORAGE_KEY) ?? 'null'),
    ).toEqual(prefs);
    expect(
      JSON.parse(window.localStorage.getItem(AUDIO_STORAGE_KEY) ?? 'null'),
    ).toEqual(audio);
    expect(
      JSON.parse(window.localStorage.getItem(TASBIH_STORAGE_KEY) ?? 'null'),
    ).toEqual(tasbih);
    expect(
      JSON.parse(
        window.localStorage.getItem(PRAYER_PREFS_STORAGE_KEY) ?? 'null',
      ),
    ).toEqual(prayerPrefs);
    expect(
      JSON.parse(
        window.localStorage.getItem(PRAYER_NOTIF_STORAGE_KEY) ?? 'null',
      ),
    ).toEqual(prayerNotif);
  });

  it('never exports noorsakinah_ai_prefs_v1 / Gemini API key and leaves it untouched on restore', () => {
    const secretAiPrefs = JSON.stringify({
      apiKey: 'AIzaSy-SUPER-SECRET-TEST-KEY',
      tier: 'best',
      models: { best: 'gemini-2.5-pro' },
    });
    window.localStorage.setItem(AI_PREFS_STORAGE_KEY, secretAiPrefs);

    const payload = createBackupPayload({ todayKey: '2026-12-14' });
    const serialized = serializeBackup(payload);

    expect(serialized).not.toContain('AIzaSy-SUPER-SECRET-TEST-KEY');
    expect(serialized).not.toContain(AI_PREFS_STORAGE_KEY);
    expect(serialized).not.toContain('aiPrefs');

    // Also ensure unknown AI fields injected into a backup JSON are stripped
    const poisonedJson = JSON.stringify({
      app: BACKUP_APP_ID,
      version: BACKUP_SCHEMA_VERSION,
      exportedAt: '2026-12-14T12:00:00.000Z',
      data: {
        prefs: { theme: 'dark', lang: 'en', arabicScript: 'indopak' },
        aiPrefs: { apiKey: 'INJECTED-KEY' },
        [AI_PREFS_STORAGE_KEY]: { apiKey: 'INJECTED-KEY-2' },
      },
    });

    const parsed = parseBackupJson(poisonedJson, { todayKey: '2026-12-14' });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      throw new Error('Expected backup parse to succeed');
    }

    expect(Object.keys(parsed.payload.data).sort()).toEqual([
      'audio',
      'prayerNotif',
      'prayerPrefs',
      'prefs',
      'reading',
      'tasbih',
      'worship',
    ]);

    const applied = applyBackupToStorage(parsed.payload.data);
    expect(applied).toEqual({ ok: true });
    expect(window.localStorage.getItem(AI_PREFS_STORAGE_KEY)).toBe(
      secretAiPrefs,
    );
  });

  it('rejects invalid, unsupported, empty, and oversized backups without mutating localStorage', () => {
    const existingPrefs = JSON.stringify({
      theme: 'dark',
      lang: 'bn',
      arabicScript: 'uthmani',
    });
    window.localStorage.setItem(PREFS_STORAGE_KEY, existingPrefs);

    expect(parseBackupJson('')).toEqual({ ok: false, error: 'invalid_json' });
    expect(parseBackupJson('   ')).toEqual({
      ok: false,
      error: 'invalid_json',
    });
    expect(parseBackupJson('{not-valid-json')).toEqual({
      ok: false,
      error: 'invalid_json',
    });

    expect(parseBackupJson('[]')).toEqual({
      ok: false,
      error: 'invalid_format',
    });
    expect(
      parseBackupJson(
        JSON.stringify({
          app: 'other-app',
          version: 1,
          data: { prefs: DEFAULT_PREFERENCES },
        }),
      ),
    ).toEqual({ ok: false, error: 'invalid_format' });

    expect(
      parseBackupJson(
        JSON.stringify({
          app: BACKUP_APP_ID,
          version: '1',
          data: { prefs: DEFAULT_PREFERENCES },
        }),
      ),
    ).toEqual({ ok: false, error: 'invalid_format' });

    expect(
      parseBackupJson(
        JSON.stringify({
          app: BACKUP_APP_ID,
          version: 2,
          data: { prefs: DEFAULT_PREFERENCES },
        }),
      ),
    ).toEqual({ ok: false, error: 'unsupported_version' });

    expect(
      parseBackupJson(
        JSON.stringify({
          app: BACKUP_APP_ID,
          version: 1,
        }),
      ),
    ).toEqual({ ok: false, error: 'invalid_format' });

    expect(
      parseBackupJson(
        JSON.stringify({
          app: BACKUP_APP_ID,
          version: 1,
          data: {},
        }),
      ),
    ).toEqual({ ok: false, error: 'empty_backup' });

    expect(
      parseBackupJson(
        JSON.stringify({
          app: BACKUP_APP_ID,
          version: 1,
          data: { unknownSection: true },
        }),
      ),
    ).toEqual({ ok: false, error: 'empty_backup' });

    const oversized = 'a'.repeat(MAX_BACKUP_BYTES + 1);
    expect(parseBackupJson(oversized)).toEqual({
      ok: false,
      error: 'too_large',
    });

    // Existing localStorage remains completely untouched
    expect(window.localStorage.getItem(PREFS_STORAGE_KEY)).toBe(existingPrefs);
  });

  it('sanitizes invalid fields, prototype-pollution keys, and partial backups cleanly', () => {
    const todayKey = '2026-12-14';
    const rawJson = `{
      "app": "noor-sakinah",
      "version": 1,
      "exportedAt": "2026-12-14T10:00:00.000Z",
      "data": {
        "__proto__": { "polluted": true },
        "worship": {
          "dailyAyahGoal": 9999,
          "days": {
            "__proto__": { "ayahsRead": 99 },
            "2026-02-30": {
              "date": "2026-02-30",
              "prayers": { "fajr": true },
              "ayahsRead": 5,
              "studyMinutes": 10,
              "updatedAt": 100
            },
            "2026-12-14": {
              "date": "wrong-date",
              "prayers": { "fajr": true, "dhuhr": "yes" },
              "ayahsRead": -7,
              "studyMinutes": 12.9,
              "updatedAt": -5
            }
          }
        },
        "reading": {
          "bookmarks": [
            { "verseKey": " 1:1 ", "surah": 1, "ayah": 1, "surahName": "Al-Fatihah", "savedAt": 100 },
            { "verseKey": "1:1", "surah": 1, "ayah": 1, "surahName": "Duplicate", "savedAt": 200 },
            { "verseKey": "999:1", "surah": 999, "ayah": 1, "surahName": "Invalid", "savedAt": 300 }
          ],
          "hadithBookmarks": [
            {
              "hadithKey": "invalid-collection:1",
              "collectionId": "nonexistent",
              "sectionNumber": 1,
              "hadithNumber": 1,
              "excerpt": "Invalid",
              "savedAt": 100
            },
            {
              "hadithKey": "muslim:12",
              "collectionId": "muslim",
              "sectionNumber": 1,
              "hadithNumber": 12,
              "excerpt": "Valid hadith",
              "savedAt": 200
            }
          ],
          "lastRead": { "surah": 0, "ayah": 1, "surahName": "Invalid", "updatedAt": 10 }
        },
        "audio": {
          "reciterId": "unknown_reciter",
          "autoAdvance": "not-a-boolean"
        }
      }
    }`;

    const parsed = parseBackupJson(rawJson, { todayKey });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      throw new Error('Expected backup parse to succeed');
    }

    // Prototype was not polluted
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    // Worship sanitized: goal clamped to 500, invalid date dropped, negative values clamped
    expect(parsed.payload.data.worship).toEqual({
      dailyAyahGoal: 500,
      days: {
        '2026-12-14': {
          date: '2026-12-14',
          prayers: {
            fajr: true,
            dhuhr: false,
            asr: false,
            maghrib: false,
            isha: false,
          },
          ayahsRead: 0,
          studyMinutes: 12,
          updatedAt: 0,
        },
      },
    });

    // Reading sanitized: invalid surah & collection dropped, duplicates removed
    expect(parsed.payload.data.reading).toEqual({
      bookmarks: [
        {
          verseKey: '1:1',
          surah: 1,
          ayah: 1,
          surahName: 'Al-Fatihah',
          savedAt: 100,
        },
      ],
      hadithBookmarks: [
        {
          hadithKey: 'muslim:12',
          collectionId: 'muslim',
          sectionNumber: 1,
          hadithNumber: 12,
          excerpt: 'Valid hadith',
          savedAt: 200,
        },
      ],
      lastRead: null,
    });

    // Audio sanitized: invalid reciter & autoAdvance fall back to defaults
    expect(parsed.payload.data.audio).toEqual({
      reciterId: DEFAULT_RECITER_ID,
      autoAdvance: true,
    });

    // Omitted sections in partial backup default cleanly
    expect(parsed.payload.data.prefs).toEqual(DEFAULT_PREFERENCES);
    expect(parsed.payload.data.tasbih).toEqual({
      dateKey: todayKey,
      activePresetId: 'subhanallah',
      count: 0,
      target: 33,
      totalToday: 0,
      adhkarProgress: {},
    });
    expect(parsed.payload.data.prayerPrefs).toEqual(DEFAULT_PRAYER_PREFS);
    expect(parsed.payload.data.prayerNotif).toEqual(DEFAULT_PRAYER_NOTIF_PREFS);
  });

  it('formats backup filenames with local YYYY-MM-DD and handles storage_error when setItem throws', () => {
    const localDate = new Date(2026, 2, 7, 9, 15, 0);
    expect(getBackupFilename(localDate)).toBe(
      'noorsakinah-backup-2026-03-07.json',
    );

    const payload = createBackupPayload({ todayKey: '2026-03-07' });
    const failingStorage: Pick<Storage, 'setItem'> = {
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };

    expect(applyBackupToStorage(payload.data, failingStorage)).toEqual({
      ok: false,
      error: 'storage_error',
    });
  });

  it('rolls back previously written keys atomically when a mid-write QuotaExceededError occurs without touching AI prefs', () => {
    const store = new Map<string, string>();
    const originalWorship = JSON.stringify({ days: {}, dailyAyahGoal: 42 });
    const secretAiPrefs = JSON.stringify({ apiKey: 'AIza-KEEP-ME' });
    store.set(WORSHIP_STORAGE_KEY, originalWorship);
    store.set(AI_PREFS_STORAGE_KEY, secretAiPrefs);
    // BOOKMARKS_STORAGE_KEY is intentionally absent before restore

    let writeCount = 0;
    const flakyStorage: Pick<Storage, 'setItem' | 'getItem' | 'removeItem'> = {
      getItem: (key) => (store.has(key) ? store.get(key)! : null),
      setItem: (key, value) => {
        writeCount += 1;
        if (writeCount === 3) {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        }
        store.set(key, value);
      },
      removeItem: (key) => {
        store.delete(key);
      },
    };

    const payload = createBackupPayload({ todayKey: '2026-12-16' });
    payload.data.worship.dailyAyahGoal = 99;
    payload.data.reading.bookmarks = [
      {
        verseKey: '1:1',
        surah: 1,
        ayah: 1,
        surahName: 'Al-Fatihah',
        savedAt: 1700000000000,
      },
    ];

    const result = applyBackupToStorage(payload.data, flakyStorage);
    expect(result).toEqual({ ok: false, error: 'storage_error' });

    // Key 1 (previously existed) restored to original value
    expect(store.get(WORSHIP_STORAGE_KEY)).toBe(originalWorship);
    // Key 2 (previously absent) removed on rollback
    expect(store.has(BOOKMARKS_STORAGE_KEY)).toBe(false);
    // Key 3 (failed) was never written
    expect(store.has(PREFS_STORAGE_KEY)).toBe(false);
    // AI prefs untouched
    expect(store.get(AI_PREFS_STORAGE_KEY)).toBe(secretAiPrefs);
  });
});
