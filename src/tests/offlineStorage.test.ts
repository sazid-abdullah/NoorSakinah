import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
});
