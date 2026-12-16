import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assertValidHadithSectionNumber,
  fetchHadithSection,
  fetchHadithSections,
} from '../services/hadithApi';
import {
  HADITH_API_CDN_BASE,
  HADITH_COLLECTIONS,
  type HadithCollectionId,
  buildHadithInfoPackId,
  buildHadithInfoUrl,
  buildHadithSectionPackId,
  buildHadithSectionUrl,
  getHadithCollectionById,
  isValidHadithCollectionId,
  localizeHadithSectionTitle,
} from '../services/hadithRegistry';
import { IntegrityError, sha256Hex } from '../services/integrity';
import { clearAllPacks, closeOfflineDb, getPack, listPacks } from '../services/offlineDb';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('hadithRegistry URLs, slugs, and guards', () => {
  it('exposes the 7 verified collections with eng/ben/ara slugs and deterministic URLs', () => {
    expect(HADITH_API_CDN_BASE).toBe(
      'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1',
    );
    expect(HADITH_COLLECTIONS.map((c) => c.id)).toEqual([
      'bukhari',
      'muslim',
      'abudawud',
      'tirmidhi',
      'nasai',
      'ibnmajah',
      'nawawi',
    ]);

    for (const col of HADITH_COLLECTIONS) {
      expect(isValidHadithCollectionId(col.id)).toBe(true);
      expect(col.editions.en).toBe(`eng-${col.id}`);
      expect(col.editions.bn).toBe(`ben-${col.id}`);
      expect(col.editions.ar).toBe(`ara-${col.id}`);
      expect(getHadithCollectionById(col.id)).toEqual(col);
    }

    expect(isValidHadithCollectionId('unknown-book')).toBe(false);
    expect(() =>
      getHadithCollectionById('unknown-book' as HadithCollectionId),
    ).toThrow(RangeError);

    expect(buildHadithInfoUrl()).toBe(`${HADITH_API_CDN_BASE}/info.json`);
    expect(buildHadithInfoPackId()).toBe('hadith-info-v1');
    expect(buildHadithSectionUrl('eng-bukhari', 1)).toBe(
      `${HADITH_API_CDN_BASE}/editions/eng-bukhari/sections/1.min.json`,
    );
    expect(buildHadithSectionPackId('ben-muslim', 0)).toBe(
      'hadith-section-ben-muslim-0-v1',
    );
  });

  it('assertValidHadithSectionNumber allows non-negative integers and rejects invalid values', () => {
    expect(() => assertValidHadithSectionNumber(0)).not.toThrow();
    expect(() => assertValidHadithSectionNumber(97)).not.toThrow();
    expect(() => assertValidHadithSectionNumber(-1)).toThrow(RangeError);
    expect(() => assertValidHadithSectionNumber(1.5)).toThrow(RangeError);
    expect(() => assertValidHadithSectionNumber(Number.NaN)).toThrow(RangeError);
    expect(() => assertValidHadithSectionNumber(Number.POSITIVE_INFINITY)).toThrow(
      RangeError,
    );
  });

  it('localizeHadithSectionTitle localizes standard chapters to Bangla and falls back cleanly', () => {
    expect(localizeHadithSectionTitle('bukhari', 2, 'The Book of Faith', 'en')).toBe(
      'The Book of Faith',
    );
    expect(localizeHadithSectionTitle('nawawi', 1, 'Forty Hadith', 'bn')).toBe(
      'চল্লিশ হাদীস (নববী)',
    );
    expect(localizeHadithSectionTitle('muslim', 0, 'Introduction', 'bn')).toBe(
      'ভূমিকা',
    );
    expect(localizeHadithSectionTitle('muslim', 1, 'The Book of Faith', 'bn')).toBe(
      'ঈমান',
    );
    expect(
      localizeHadithSectionTitle('abudawud', 1, 'Purification (Kitab Al-Taharah)', 'bn'),
    ).toBe('পবিত্রতা');
    expect(
      localizeHadithSectionTitle('tirmidhi', 2, 'The Chapters on Prayer', 'bn'),
    ).toBe('সালাত (নামাজ)');
    expect(
      localizeHadithSectionTitle(
        'abudawud',
        3,
        "The Book Of The Prayer For Rain (Kitab al-Istisqa')",
        'bn',
      ),
    ).toBe('ইসতিসকা (বৃষ্টির জন্য দুআ)');
    expect(
      localizeHadithSectionTitle('bukhari', 99, 'Unmapped Custom Chapter', 'bn'),
    ).toBe('Unmapped Custom Chapter');
    expect(localizeHadithSectionTitle('bukhari', 1, '   ', 'bn')).toBe('   ');
  });
});

describe('hadithApi cache-first verified service', () => {
  beforeEach(async () => {
    await clearAllPacks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    closeOfflineDb();
  });

  it('fetchHadithSections parses info.json once, skips empty section 0, sanitizes titles, and shares 1 cached pack across collections', async () => {
    const infoPayload = {
      bukhari: {
        metadata: {
          sections: {
            '0': '',
            '10': '<b>Call to Prayers</b><script>alert(1)</script>',
            '1': 'Revelation &amp; Faith',
            '2': 'Belief',
          },
          section_details: {
            '1': { hadithnumber_first: 1, hadithnumber_last: 7 },
            '2': { hadithnumber_first: 8, hadithnumber_last: 58 },
          },
        },
      },
      muslim: {
        metadata: {
          sections: {
            '0': 'Introduction',
            '1': 'The Book of Faith',
          },
          section_detail: {
            '0': { hadithnumber_first: 1, hadithnumber_last: 7 },
            '1': { hadithnumber_first: 8, hadithnumber_last: 533 },
          },
        },
      },
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(infoPayload));

    const bukhari = await fetchHadithSections('bukhari', { fetchImpl: fetchMock });
    expect(bukhari.fromCache).toBe(false);
    expect(bukhari.packId).toBe('hadith-info-v1');
    expect(bukhari.data).toEqual([
      { number: 1, title: 'Revelation & Faith', hadithFirst: 1, hadithLast: 7 },
      { number: 2, title: 'Belief', hadithFirst: 8, hadithLast: 58 },
      { number: 10, title: 'Call to Prayers' },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const offlineFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error('Offline'));
    const muslim = await fetchHadithSections('muslim', { fetchImpl: offlineFetch });
    expect(muslim.fromCache).toBe(true);
    expect(muslim.packId).toBe('hadith-info-v1');
    expect(muslim.data).toEqual([
      { number: 0, title: 'Introduction', hadithFirst: 1, hadithLast: 7 },
      { number: 1, title: 'The Book of Faith', hadithFirst: 8, hadithLast: 533 },
    ]);
    expect(offlineFetch).not.toHaveBeenCalled();

    const packs = await listPacks();
    expect(packs).toHaveLength(1);
    expect(packs[0]?.id).toBe('hadith-info-v1');
    expect(packs[0]?.kind).toBe('hadith');
    expect(packs[0]?.lang).toBe('multi');
  });

  it('fetchHadithSections rejects invalid collection ids', async () => {
    await expect(
      fetchHadithSections('invalid-collection' as HadithCollectionId),
    ).rejects.toThrow(RangeError);
  });

  it('fetchHadithSection merges EN/Arabic by hadithNumber, arabicNumber, and index while sanitizing HTML and keeping grades/reference', async () => {
    const enSection = {
      metadata: {
        section: {
          '1': '<p>Purification &amp; Wudu</p><script>evil()</script>',
        },
      },
      hadiths: [
        {
          hadithnumber: 1,
          arabicnumber: 1,
          text: '<p>Actions are by <b>intentions</b>.</p><script>xss()</script>',
          grades: [
            { name: '<b>Al-Albani</b>', grade: 'Sahih &amp; Sound' },
          ],
          reference: { book: 1, hadith: 1 },
        },
        {
          hadithnumber: 20,
          arabicnumber: 2,
          text: 'Second narration &quot;quoted&quot;',
          grades: [],
          reference: { book: 1, hadith: 2 },
        },
        {
          hadithnumber: 30,
          arabicnumber: 30,
          text: 'Third narration',
        },
      ],
    };

    const arSection = {
      metadata: {
        section: { '1': 'الطهارة' },
      },
      hadiths: [
        {
          hadithnumber: 1,
          arabicnumber: 1,
          text: '<style>.x{}</style>إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ',
        },
        {
          hadithnumber: 99,
          arabicnumber: 2,
          text: 'الحديث الثاني',
        },
        {
          hadithnumber: 888,
          arabicnumber: 888,
          text: 'الحديث الثالث',
        },
      ],
    };

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/eng-abudawud/sections/1.min.json')) {
        return jsonResponse(enSection);
      }
      if (url.includes('/ara-abudawud/sections/1.min.json')) {
        return jsonResponse(arSection);
      }
      return jsonResponse({}, 404);
    });

    const result = await fetchHadithSection('abudawud', 1, 'en', {
      fetchImpl: fetchMock,
    });
    expect(result.fromCache).toBe(false);
    expect(result.packId).toBe(
      'hadith-section-eng-abudawud-1-v1+hadith-section-ara-abudawud-1-v1',
    );
    expect(result.data).toEqual({
      collectionId: 'abudawud',
      sectionNumber: 1,
      sectionTitle: 'Purification & Wudu',
      hadiths: [
        {
          hadithNumber: 1,
          arabicNumber: 1,
          arabic: 'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ',
          text: 'Actions are by intentions .',
          grades: [{ name: 'Al-Albani', grade: 'Sahih & Sound' }],
          reference: { book: 1, hadith: 1 },
        },
        {
          hadithNumber: 20,
          arabicNumber: 2,
          arabic: 'الحديث الثاني',
          text: 'Second narration "quoted"',
          grades: [],
          reference: { book: 1, hadith: 2 },
        },
        {
          hadithNumber: 30,
          arabicNumber: 30,
          arabic: 'الحديث الثالث',
          text: 'Third narration',
          grades: [],
        },
      ],
    });

    const offlineFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error('Offline'));
    const cached = await fetchHadithSection('abudawud', 1, 'en', {
      fetchImpl: offlineFetch,
    });
    expect(cached.fromCache).toBe(true);
    expect(cached.data).toEqual(result.data);
    expect(offlineFetch).not.toHaveBeenCalled();
  });

  it('fetchHadithSection falls back from bn to en cleanly, caches under eng-* packId, and leaves ben-* unpoisoned for recovery', async () => {
    const enSection = {
      metadata: { section: { '1': 'Revelation' } },
      hadiths: [
        {
          hadithnumber: 1,
          arabicnumber: 1,
          text: 'Fallback English narration',
          grades: [],
          reference: { book: 1, hadith: 1 },
        },
      ],
    };
    const arSection = {
      metadata: { section: { '1': 'بدء الوحي' } },
      hadiths: [
        {
          hadithnumber: 1,
          arabicnumber: 1,
          text: 'وحي',
        },
      ],
    };
    const bnPrimaryHash = await sha256Hex('{"metadata":{},"hadiths":[]}');

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/ben-bukhari/sections/1.min.json')) {
        return jsonResponse({ error: 'Not found' }, 404);
      }
      if (url.includes('/eng-bukhari/sections/1.min.json')) {
        return jsonResponse(enSection);
      }
      if (url.includes('/ara-bukhari/sections/1.min.json')) {
        return jsonResponse(arSection);
      }
      return jsonResponse({}, 404);
    });

    const result = await fetchHadithSection('bukhari', 1, 'bn', {
      fetchImpl: fetchMock,
      expectedSha256: bnPrimaryHash,
    });
    expect(result.fromCache).toBe(false);
    expect(result.packId).toBe(
      'hadith-section-eng-bukhari-1-v1+hadith-section-ara-bukhari-1-v1',
    );
    expect(result.data.sectionTitle).toBe('Revelation');
    expect(result.data.hadiths[0]?.text).toBe('Fallback English narration');
    expect(result.data.hadiths[0]?.arabic).toBe('وحي');

    // Bangla pack key must NOT be poisoned; English pack key holds the fallback
    await expect(getPack('hadith-section-ben-bukhari-1-v1')).resolves.toBeNull();
    const cachedEnPack = await getPack('hadith-section-eng-bukhari-1-v1');
    expect(cachedEnPack).not.toBeNull();
    expect(cachedEnPack?.lang).toBe('en');

    // While offline/BN still failing, cached English fallback is served
    const offlineFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error('Offline'));
    const cachedFallbackResult = await fetchHadithSection('bukhari', 1, 'bn', {
      fetchImpl: offlineFetch,
    });
    expect(cachedFallbackResult.fromCache).toBe(true);
    expect(cachedFallbackResult.packId).toBe(
      'hadith-section-eng-bukhari-1-v1+hadith-section-ara-bukhari-1-v1',
    );
    expect(cachedFallbackResult.data).toEqual(result.data);

    // Once BN recovers, requesting BN fetches and caches real Bangla hadith
    const recoveredBnFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/ben-bukhari/sections/1.min.json')) {
        return jsonResponse({
          metadata: { section: { '1': 'ওহীর সূচনা' } },
          hadiths: [
            {
              hadithnumber: 1,
              arabicnumber: 1,
              text: 'সকল আমল নিয়তের উপর নির্ভরশীল।',
              grades: [],
            },
          ],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const recoveredResult = await fetchHadithSection('bukhari', 1, 'bn', {
      fetchImpl: recoveredBnFetch,
    });
    expect(recoveredResult.fromCache).toBe(false);
    expect(recoveredResult.packId).toBe(
      'hadith-section-ben-bukhari-1-v1+hadith-section-ara-bukhari-1-v1',
    );
    expect(recoveredResult.data.sectionTitle).toBe('ওহীর সূচনা');
    expect(recoveredResult.data.hadiths[0]?.text).toBe(
      'সকল আমল নিয়তের উপর নির্ভরশীল।',
    );
    expect(recoveredResult.data.hadiths[0]?.arabic).toBe('وحي');
  });

  it('degrades gracefully when Arabic fetch fails on a non-integrity error', async () => {
    const bnSection = {
      metadata: { section: { '1': 'চল্লিশ হাদীস' } },
      hadiths: [
        {
          hadithnumber: 1,
          arabicnumber: 1,
          text: 'নিয়তের উপর সকল আমল নির্ভরশীল।',
          grades: [],
        },
      ],
    };

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/ben-nawawi/sections/1.min.json')) {
        return jsonResponse(bnSection);
      }
      return jsonResponse({ error: 'Arabic upstream unavailable' }, 503);
    });

    const result = await fetchHadithSection('nawawi', 1, 'bn', {
      fetchImpl: fetchMock,
    });
    expect(result.fromCache).toBe(false);
    expect(result.packId).toBe('hadith-section-ben-nawawi-1-v1');
    expect(result.data.sectionTitle).toBe('চল্লিশ হাদীস');
    expect(result.data.hadiths).toEqual([
      {
        hadithNumber: 1,
        arabicNumber: 1,
        arabic: '',
        text: 'নিয়তের উপর সকল আমল নির্ভরশীল।',
        grades: [],
      },
    ]);
  });

  it('throws IntegrityError without falling back or writing to IndexedDB on hash mismatch', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/ben-muslim/sections/1.min.json')) {
        return jsonResponse({
          metadata: { section: { '1': 'Faith' } },
          hadiths: [{ hadithnumber: 1, arabicnumber: 1, text: 'Tampered' }],
        });
      }
      if (url.includes('/eng-muslim/sections/1.min.json')) {
        throw new Error('Should not fall back to EN on IntegrityError');
      }
      return jsonResponse({}, 404);
    });

    await expect(
      fetchHadithSection('muslim', 1, 'bn', {
        fetchImpl: fetchMock,
        expectedSha256: '0'.repeat(64),
      }),
    ).rejects.toThrow(IntegrityError);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(listPacks()).resolves.toEqual([]);

    const arabicMismatchFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/eng-muslim/sections/1.min.json')) {
        return jsonResponse({
          metadata: { section: { '1': 'Faith' } },
          hadiths: [{ hadithnumber: 1, arabicnumber: 1, text: 'Valid EN' }],
        });
      }
      return jsonResponse({
        metadata: { section: { '1': 'الإيمان' } },
        hadiths: [{ hadithnumber: 1, arabicnumber: 1, text: 'Tampered AR' }],
      });
    });

    await expect(
      fetchHadithSection('muslim', 1, 'en', {
        fetchImpl: arabicMismatchFetch,
        expectedArabicSha256: 'f'.repeat(64),
      }),
    ).rejects.toThrow(IntegrityError);
  });

  it('rejects invalid collection id or section number in fetchHadithSection', async () => {
    await expect(
      fetchHadithSection('unknown' as HadithCollectionId, 1, 'en'),
    ).rejects.toThrow(RangeError);
    await expect(fetchHadithSection('bukhari', -1, 'en')).rejects.toThrow(
      RangeError,
    );
    await expect(fetchHadithSection('bukhari', 1.2, 'bn')).rejects.toThrow(
      RangeError,
    );
  });

  it('fetchHadithSections re-fetches from network when cached hadith-info-v1 lacks the requested collection', async () => {
    const partialInfo = {
      bukhari: {
        metadata: {
          sections: { '1': 'Revelation' },
        },
      },
    };
    const fullInfo = {
      bukhari: {
        metadata: {
          sections: { '1': 'Revelation' },
        },
      },
      muslim: {
        metadata: {
          sections: { '1': 'The Book of Faith' },
        },
      },
    };

    const firstFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(partialInfo));
    const bukhari = await fetchHadithSections('bukhari', { fetchImpl: firstFetch });
    expect(bukhari.fromCache).toBe(false);
    expect(bukhari.data).toEqual([{ number: 1, title: 'Revelation' }]);

    const secondFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(fullInfo));
    const muslim = await fetchHadithSections('muslim', { fetchImpl: secondFetch });
    expect(muslim.fromCache).toBe(false);
    expect(muslim.data).toEqual([{ number: 1, title: 'The Book of Faith' }]);
    expect(secondFetch).toHaveBeenCalledTimes(1);
  });

  it('online Hadith reads succeed gracefully when IndexedDB throws', async () => {
    closeOfflineDb();
    vi.spyOn(globalThis.indexedDB, 'open').mockImplementation(() => {
      throw new Error('IndexedDB unavailable');
    });

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith('/info.json')) {
        return jsonResponse({
          nawawi: {
            metadata: {
              sections: { '1': 'Forty Hadith' },
            },
          },
        });
      }
      if (url.includes('/eng-nawawi/sections/1.min.json')) {
        return jsonResponse({
          metadata: { section: { '1': 'Forty Hadith' } },
          hadiths: [{ hadithnumber: 1, arabicnumber: 1, text: 'Actions are by intentions.' }],
        });
      }
      if (url.includes('/ara-nawawi/sections/1.min.json')) {
        return jsonResponse({
          metadata: { section: { '1': 'الأربعون النووية' } },
          hadiths: [{ hadithnumber: 1, arabicnumber: 1, text: 'إنما الأعمال بالنيات' }],
        });
      }
      return jsonResponse({}, 404);
    });

    const sections = await fetchHadithSections('nawawi', { fetchImpl: fetchMock });
    expect(sections.fromCache).toBe(false);
    expect(sections.data).toEqual([{ number: 1, title: 'Forty Hadith' }]);

    const section = await fetchHadithSection('nawawi', 1, 'en', {
      fetchImpl: fetchMock,
    });
    expect(section.fromCache).toBe(false);
    expect(section.data.hadiths[0]?.text).toBe('Actions are by intentions.');
    expect(section.data.hadiths[0]?.arabic).toBe('إنما الأعمال بالنيات');
  });
});
