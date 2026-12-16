import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  IntegrityError,
  normalizeSha256,
  sha256Hex,
  verifySha256,
} from '../services/integrity';
import {
  clearAllPacks,
  closeOfflineDb,
  deletePack,
  getPack,
  getTotalStoredBytes,
  listPacks,
  saveVerifiedPack,
  tryGetPack,
  verifyAndTrySavePack,
} from '../services/offlineDb';

const EMPTY_SHA256 =
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const ABC_SHA256 =
  'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const AR_BN_TEXT = 'بِسْمِ اللَّهِ • বিসমিল্লাহ';
const AR_BN_SHA256 =
  '57c2eac9ae9f0435ceb86b8674b466182c7a3b120d52ffdfd3b8b00a50e87a5c';

describe('SHA-256 integrity verifier', () => {
  it('computes known SHA-256 vectors for empty string, ASCII, and UTF-8 Arabic + Bangla', async () => {
    await expect(sha256Hex('')).resolves.toBe(EMPTY_SHA256);
    await expect(sha256Hex('abc')).resolves.toBe(ABC_SHA256);
    await expect(sha256Hex(new TextEncoder().encode('abc'))).resolves.toBe(ABC_SHA256);
    await expect(sha256Hex(AR_BN_TEXT)).resolves.toBe(AR_BN_SHA256);
  });

  it('normalizes uppercase and whitespace-padded SHA-256 hashes and rejects malformed ones', () => {
    expect(normalizeSha256(`  ${ABC_SHA256.toUpperCase()} \n`)).toBe(ABC_SHA256);
    expect(() => normalizeSha256('not-a-hash')).toThrow(IntegrityError);
    expect(() => normalizeSha256('a'.repeat(63))).toThrow(IntegrityError);
    expect(() => normalizeSha256('g'.repeat(64))).toThrow(IntegrityError);
  });

  it('verifySha256 accepts uppercase/trimmed matching hashes', async () => {
    const verified = await verifySha256(
      AR_BN_TEXT,
      `  ${AR_BN_SHA256.toUpperCase()}  `,
      'quran-ar-bn-test',
    );
    expect(verified).toBe(AR_BN_SHA256);
  });

  it('verifySha256 throws IntegrityError on mismatch or malformed expected hash', async () => {
    const wrongHash = '0'.repeat(64);
    try {
      await verifySha256('abc', wrongHash, 'tafsir-bn-1');
      expect.unreachable('Expected verifySha256 to throw IntegrityError');
    } catch (err) {
      expect(err).toBeInstanceOf(IntegrityError);
      const integrityErr = err as IntegrityError;
      expect(integrityErr.expected).toBe(wrongHash);
      expect(integrityErr.actual).toBe(ABC_SHA256);
      expect(integrityErr.packId).toBe('tafsir-bn-1');
    }

    await expect(verifySha256('abc', 'bad-hash', 'tafsir-bn-1')).rejects.toThrow(
      IntegrityError,
    );
  });
});

describe('IndexedDB offline content pack store', () => {
  beforeEach(async () => {
    await clearAllPacks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    closeOfflineDb();
  });

  it('stores a verified pack, reads it back intact, lists summaries without data, sums bytes, and deletes it', async () => {
    const quranPayload = JSON.stringify({
      surah: 1,
      ayah: 1,
      text: AR_BN_TEXT,
    });
    const quranHash = await sha256Hex(quranPayload);
    const expectedByteSize = new TextEncoder().encode(quranPayload).byteLength;

    const savedQuran = await saveVerifiedPack<{
      surah: number;
      ayah: number;
      text: string;
    }>({
      id: 'quran-uthmani-1',
      kind: 'quran',
      lang: 'ar',
      version: '1.0.0',
      rawPayload: quranPayload,
      expectedSha256: quranHash.toUpperCase(),
    });

    expect(savedQuran.sha256).toBe(quranHash);
    expect(savedQuran.byteSize).toBe(expectedByteSize);
    expect(savedQuran.data).toEqual({ surah: 1, ayah: 1, text: AR_BN_TEXT });

    const hadithPayload = JSON.stringify({ collection: 'bukhari', count: 10 });
    const hadithByteSize = new TextEncoder().encode(hadithPayload).byteLength;
    const savedHadith = await saveVerifiedPack<{ collection: string; count: number }>({
      id: 'hadith-bukhari-en',
      kind: 'hadith',
      lang: 'en',
      version: '1.0.0',
      rawPayload: hadithPayload,
    });
    expect(savedHadith.sha256).toBe(await sha256Hex(hadithPayload));

    const loaded = await getPack<{ surah: number; ayah: number; text: string }>(
      'quran-uthmani-1',
    );
    expect(loaded).not.toBeNull();
    expect(loaded?.data).toEqual({ surah: 1, ayah: 1, text: AR_BN_TEXT });
    expect(loaded?.byteSize).toBe(expectedByteSize);

    const summaries = await listPacks();
    expect(summaries).toHaveLength(2);
    for (const summary of summaries) {
      expect('data' in summary).toBe(false);
    }

    await expect(getTotalStoredBytes()).resolves.toBe(
      expectedByteSize + hadithByteSize,
    );

    await deletePack('quran-uthmani-1');
    await expect(getPack('quran-uthmani-1')).resolves.toBeNull();
    await expect(getTotalStoredBytes()).resolves.toBe(hadithByteSize);
  });

  it('rejects hash mismatch with IntegrityError and writes zero records to IndexedDB', async () => {
    const payload = JSON.stringify({ surah: 112, text: 'Qul huwa Allahu ahad' });
    await expect(
      saveVerifiedPack({
        id: 'corrupt-pack',
        kind: 'translation',
        lang: 'en',
        version: '1.0.0',
        rawPayload: payload,
        expectedSha256: 'f'.repeat(64),
      }),
    ).rejects.toThrow(IntegrityError);

    await expect(getPack('corrupt-pack')).resolves.toBeNull();
    await expect(listPacks()).resolves.toEqual([]);
    await expect(getTotalStoredBytes()).resolves.toBe(0);
  });

  it('rejects invalid JSON without writing anything to IndexedDB', async () => {
    const invalidJson = '{ "surah": 1, ';
    const hash = await sha256Hex(invalidJson);

    await expect(
      saveVerifiedPack({
        id: 'bad-json-pack',
        kind: 'tafsir',
        lang: 'bn',
        version: '1.2.3',
        rawPayload: invalidJson,
        expectedSha256: hash,
      }),
    ).rejects.toThrow(SyntaxError);

    await expect(getPack('bad-json-pack')).resolves.toBeNull();
    await expect(listPacks()).resolves.toEqual([]);
  });

  it('rejects empty or whitespace id and rawPayload cleanly', async () => {
    await expect(
      saveVerifiedPack({
        id: '   ',
        kind: 'prayer',
        lang: 'en',
        version: '1.0.0',
        rawPayload: '{"ok":true}',
      }),
    ).rejects.toThrow('Pack id must be a non-empty string.');

    await expect(
      saveVerifiedPack({
        id: 'prayer-dhaka',
        kind: 'prayer',
        lang: 'en',
        version: '1.0.0',
        rawPayload: '   \n  ',
      }),
    ).rejects.toThrow('Pack rawPayload must be a non-empty string.');

    await expect(listPacks()).resolves.toEqual([]);
  });

  it('keeps pack_meta synchronized across saveVerifiedPack, deletePack, and clearAllPacks', async () => {
    const first = await saveVerifiedPack({
      id: 'sync-pack-1',
      kind: 'hadith',
      lang: 'en',
      version: '1',
      rawPayload: JSON.stringify({ text: 'Hadith 1' }),
    });
    const second = await saveVerifiedPack({
      id: 'sync-pack-2',
      kind: 'quran',
      lang: 'ar',
      version: '1',
      rawPayload: JSON.stringify({ text: 'Ayah 1' }),
    });

    const readMetaStore = async () =>
      new Promise<unknown[]>((resolve, reject) => {
        const req = globalThis.indexedDB.open('noorsakinah_offline_v1', 2);
        req.onsuccess = () => {
          const db = req.result;
          expect(db.objectStoreNames.contains('pack_meta')).toBe(true);
          const tx = db.transaction('pack_meta', 'readonly');
          const getAllReq = tx.objectStore('pack_meta').getAll();
          getAllReq.onsuccess = () => {
            const res = getAllReq.result;
            db.close();
            resolve(res);
          };
          getAllReq.onerror = () => {
            db.close();
            reject(getAllReq.error);
          };
        };
        req.onerror = () => reject(req.error);
      });

    closeOfflineDb();
    const metaAfterSave = await readMetaStore();
    expect(metaAfterSave).toHaveLength(2);
    expect(metaAfterSave).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: first.id, byteSize: first.byteSize }),
        expect.objectContaining({ id: second.id, byteSize: second.byteSize }),
      ]),
    );
    for (const entry of metaAfterSave as Array<Record<string, unknown>>) {
      expect('data' in entry).toBe(false);
    }

    await deletePack('sync-pack-1');
    closeOfflineDb();
    const metaAfterDelete = (await readMetaStore()) as Array<Record<string, unknown>>;
    expect(metaAfterDelete).toHaveLength(1);
    expect(metaAfterDelete[0]?.id).toBe('sync-pack-2');

    await clearAllPacks();
    closeOfflineDb();
    const metaAfterClear = await readMetaStore();
    expect(metaAfterClear).toEqual([]);
  });

  it('upgrades an existing v1 IndexedDB database to v2 and backfills pack_meta summaries', async () => {
    closeOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const delReq = globalThis.indexedDB.deleteDatabase('noorsakinah_offline_v1');
      delReq.onsuccess = () => resolve();
      delReq.onerror = () => reject(delReq.error);
      delReq.onblocked = () => reject(new Error('deleteDatabase blocked'));
    });

    await new Promise<void>((resolve, reject) => {
      const openV1 = globalThis.indexedDB.open('noorsakinah_offline_v1', 1);
      openV1.onupgradeneeded = () => {
        const db = openV1.result;
        if (!db.objectStoreNames.contains('packs')) {
          db.createObjectStore('packs', { keyPath: 'id' });
        }
      };
      openV1.onsuccess = () => {
        const db = openV1.result;
        const tx = db.transaction('packs', 'readwrite');
        const store = tx.objectStore('packs');
        store.put({
          id: 'legacy-v1-pack-1',
          kind: 'quran',
          lang: 'ar',
          version: '1',
          sha256: 'a'.repeat(64),
          byteSize: 120,
          updatedAt: 1700000000000,
          data: { verses: [1, 2, 3] },
        });
        store.put({
          id: 'legacy-v1-pack-2',
          kind: 'hadith',
          lang: 'bn',
          version: '1',
          sha256: 'b'.repeat(64),
          byteSize: 280,
          updatedAt: 1700000001000,
          data: { hadiths: ['a', 'b'] },
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      };
      openV1.onerror = () => reject(openV1.error);
    });

    const summaries = await listPacks();
    expect(summaries).toHaveLength(2);
    expect(summaries).toEqual(
      expect.arrayContaining([
        {
          id: 'legacy-v1-pack-1',
          kind: 'quran',
          lang: 'ar',
          version: '1',
          sha256: 'a'.repeat(64),
          byteSize: 120,
          updatedAt: 1700000000000,
        },
        {
          id: 'legacy-v1-pack-2',
          kind: 'hadith',
          lang: 'bn',
          version: '1',
          sha256: 'b'.repeat(64),
          byteSize: 280,
          updatedAt: 1700000001000,
        },
      ]),
    );
    for (const summary of summaries) {
      expect('data' in summary).toBe(false);
    }

    await expect(getTotalStoredBytes()).resolves.toBe(400);
    const loaded = await getPack<{ verses: number[] }>('legacy-v1-pack-1');
    expect(loaded?.data).toEqual({ verses: [1, 2, 3] });
  });

  it('recovers cleanly when indexedDB.open throws synchronously without poisoning subsequent opens', async () => {
    closeOfflineDb();
    vi.spyOn(globalThis.indexedDB, 'open').mockImplementationOnce(() => {
      throw new Error('Simulated SecurityError');
    });

    await expect(getPack('any-pack')).rejects.toThrow('Simulated SecurityError');

    const saved = await saveVerifiedPack({
      id: 'post-throw-pack',
      kind: 'quran',
      lang: 'ar',
      version: '1',
      rawPayload: JSON.stringify({ ok: true }),
    });
    expect(saved.id).toBe('post-throw-pack');

    const loaded = await getPack<{ ok: boolean }>('post-throw-pack');
    expect(loaded?.data).toEqual({ ok: true });
  });

  it('closes a superseded DB handle if onsuccess fires after onblocked already rejected', async () => {
    closeOfflineDb();
    const fakeClose = vi.fn();
    const fakeDb = {
      close: fakeClose,
      onversionchange: null,
      onclose: null,
    } as unknown as IDBDatabase;

    const fakeRequest = {
      result: fakeDb,
      error: null,
      transaction: null,
      onupgradeneeded: null as (() => void) | null,
      onsuccess: null as (() => void) | null,
      onerror: null as (() => void) | null,
      onblocked: null as (() => void) | null,
    };

    vi.spyOn(globalThis.indexedDB, 'open').mockImplementationOnce(() => {
      queueMicrotask(() => {
        fakeRequest.onblocked?.();
      });
      return fakeRequest as unknown as IDBOpenDBRequest;
    });

    await expect(getPack('blocked-pack')).rejects.toThrow(
      'Opening offline IndexedDB was blocked.',
    );

    // Delayed onsuccess after rejection must immediately close the handle
    fakeRequest.onsuccess?.();
    expect(fakeClose).toHaveBeenCalledTimes(1);

    // Subsequent normal open must succeed against real fake-indexeddb
    const saved = await saveVerifiedPack({
      id: 'after-blocked-pack',
      kind: 'hadith',
      lang: 'en',
      version: '1',
      rawPayload: JSON.stringify({ recovered: true }),
    });
    expect(saved.data).toEqual({ recovered: true });
  });

  it('tryGetPack evicts malformed records and invalid-shape payloads and returns null', async () => {
    // 1. Insert a malformed record directly into IndexedDB (missing sha256 & null data)
    await saveVerifiedPack({
      id: 'seed-db',
      kind: 'quran',
      lang: 'ar',
      version: '1',
      rawPayload: JSON.stringify({ seed: true }),
    });
    closeOfflineDb();

    await new Promise<void>((resolve, reject) => {
      const openReq = globalThis.indexedDB.open('noorsakinah_offline_v1', 2);
      openReq.onsuccess = () => {
        const db = openReq.result;
        const tx = db.transaction('packs', 'readwrite');
        tx.objectStore('packs').put({
          id: 'malformed-record',
          kind: 'quran',
          lang: 'ar',
          version: '1',
          sha256: '',
          byteSize: Number.NaN,
          updatedAt: Date.now(),
          data: null,
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      };
      openReq.onerror = () => reject(openReq.error);
    });

    await expect(tryGetPack('malformed-record')).resolves.toBeNull();
    // Wait a tick for best-effort async eviction to finish
    await new Promise((r) => setTimeout(r, 10));
    await expect(getPack('malformed-record')).resolves.toBeNull();

    // 2. Valid record that fails caller shape validator gets evicted
    await saveVerifiedPack({
      id: 'wrong-shape-pack',
      kind: 'tafsir',
      lang: 'en',
      version: '1',
      rawPayload: JSON.stringify([]),
    });

    const isNonEmptyArray = (d: unknown): d is unknown[] =>
      Array.isArray(d) && d.length > 0;
    await expect(tryGetPack('wrong-shape-pack', isNonEmptyArray)).resolves.toBeNull();
    await new Promise((r) => setTimeout(r, 10));
    await expect(getPack('wrong-shape-pack')).resolves.toBeNull();
  });

  it('verifyAndTrySavePack still throws IntegrityError on hash mismatch but returns verified data when IDB write fails', async () => {
    const payload = JSON.stringify({ surah: 1, ok: true });
    const validHash = await sha256Hex(payload);
    const wrongHash = validHash === '0'.repeat(64) ? '1'.repeat(64) : '0'.repeat(64);

    await expect(
      verifyAndTrySavePack({
        id: 'integrity-check-pack',
        kind: 'quran',
        lang: 'ar',
        version: '1',
        rawPayload: payload,
        expectedSha256: wrongHash,
      }),
    ).rejects.toThrow(IntegrityError);

    closeOfflineDb();
    vi.spyOn(globalThis.indexedDB, 'open').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    const verified = await verifyAndTrySavePack<{ surah: number; ok: boolean }>({
      id: 'in-memory-fallback-pack',
      kind: 'quran',
      lang: 'ar',
      version: '1',
      rawPayload: payload,
      expectedSha256: validHash,
    });

    expect(verified.id).toBe('in-memory-fallback-pack');
    expect(verified.sha256).toBe(validHash);
    expect(verified.data).toEqual({ surah: 1, ok: true });
  });
});
