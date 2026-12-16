import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  QURAN_API_CDN_BASE,
  QURAN_FOUNDATION_BASE,
  TAFSIR_API_CDN_BASE,
  TAFSIR_EDITIONS,
  TRANSLATION_EDITIONS,
  buildArabicSurahPackId,
  buildArabicSurahUrl,
  buildChaptersFallbackPackId,
  buildChaptersPackId,
  buildChaptersUrl,
  buildSurahInfoPackId,
  buildSurahInfoUrl,
  buildTafsirSurahUrl,
  buildTranslationSurahPackId,
  buildTranslationSurahUrl,
  getDefaultTafsirSlug,
  getDefaultTranslationSlug,
  stripHtmlToSafeText,
} from '../services/contentRegistry';
import { IntegrityError, sha256Hex } from '../services/integrity';
import {
  clearAllPacks,
  closeOfflineDb,
  getPack,
  listPacks,
} from '../services/offlineDb';
import {
  assertValidSurahNumber,
  fetchSurahInfo,
  fetchSurahList,
  fetchSurahTafsir,
  fetchSurahVerses,
} from '../services/quranApi';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('contentRegistry & HTML sanitization', () => {
  it('builds deterministic URLs for indopak/uthmani, bn/en translations, and spa5k tafsir', () => {
    expect(buildChaptersUrl()).toBe(`${QURAN_FOUNDATION_BASE}/chapters?language=en`);
    expect(buildArabicSurahUrl(1, 'indopak')).toBe(
      `${QURAN_FOUNDATION_BASE}/quran/verses/indopak?chapter_number=1`,
    );
    expect(buildArabicSurahUrl(114, 'uthmani')).toBe(
      `${QURAN_FOUNDATION_BASE}/quran/verses/uthmani?chapter_number=114`,
    );

    expect(getDefaultTranslationSlug('bn')).toBe('ben-muhiuddinkhan');
    expect(getDefaultTranslationSlug('en')).toBe('eng-ummmuhammad');
    expect(TRANSLATION_EDITIONS.en.map((e) => e.slug)).toContain('eng-mustafakhattaba');

    expect(buildTranslationSurahUrl('ben-muhiuddinkhan', 2)).toBe(
      `${QURAN_API_CDN_BASE}/editions/ben-muhiuddinkhan/2.min.json`,
    );
    expect(buildTranslationSurahUrl('eng-mustafakhattaba', 2)).toBe(
      `${QURAN_API_CDN_BASE}/editions/eng-mustafakhattaba/2.min.json`,
    );

    expect(getDefaultTafsirSlug('bn')).toBe('bn-tafsir-ahsanul-bayaan');
    expect(getDefaultTafsirSlug('en')).toBe('en-al-jalalayn');
    expect(TAFSIR_EDITIONS.bn.map((e) => e.slug)).toEqual([
      'bn-tafsir-ahsanul-bayaan',
      'bn-tafsir-abu-bakr-zakaria',
      'bn-tafseer-ibn-e-kaseer',
    ]);
    expect(TAFSIR_EDITIONS.en.map((e) => e.slug)).toEqual([
      'en-al-jalalayn',
      'en-tafisr-ibn-kathir',
      'en-tafsir-maarif-ul-quran',
    ]);

    expect(buildTafsirSurahUrl('bn-tafsir-ahsanul-bayaan', 1)).toBe(
      `${TAFSIR_API_CDN_BASE}/tafsir/bn-tafsir-ahsanul-bayaan/1.json`,
    );
    expect(buildSurahInfoUrl(1, 'bn')).toBe(
      `${QURAN_FOUNDATION_BASE}/chapters/1/info?language=bn`,
    );
    expect(buildSurahInfoUrl(1, 'en')).toBe(
      `${QURAN_FOUNDATION_BASE}/chapters/1/info?language=en`,
    );
    expect(buildSurahInfoPackId(1, 'bn')).toBe('quran-surah-info-bn-1-v1');
  });

  it('stripHtmlToSafeText removes script/style blocks and tags while preserving Arabic/Bangla and decoding entities', () => {
    const dirty =
      '<style>.x{color:red}</style><p>بِسْمِ اللَّهِ &amp; বিসমিল্লাহ</p>' +
      '<script>alert("xss")</script><div>&lt;Allah&gt; &quot;Merciful&quot; &#39;One&#39;&nbsp;&nbsp;!</div>';

    expect(stripHtmlToSafeText(dirty)).toBe(
      'بِسْمِ اللَّهِ & বিসমিল্লাহ <Allah> "Merciful" \'One\' !',
    );
    expect(
      stripHtmlToSafeText(
        '<p>Ibn Kathir <strong>explanation</strong><script>alert(1)</script></p>',
      ),
    ).toBe('Ibn Kathir explanation');
  });
});

describe('quranApi cache-first verified service', () => {
  beforeEach(async () => {
    await clearAllPacks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    closeOfflineDb();
  });

  it('fetchSurahList caches chapters on first fetch and serves from cache even when fetchImpl rejects', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        chapters: [
          {
            id: 1,
            name_arabic: 'الفاتحة',
            name_simple: 'Al-Fatihah',
            translated_name: { name: 'The Opener' },
            revelation_place: 'makkah',
            verses_count: 7,
          },
        ],
      }),
    );

    const first = await fetchSurahList({ fetchImpl: fetchMock });
    expect(first.fromCache).toBe(false);
    expect(first.packId).toBe('quran-chapters-v1');
    expect(first.data).toEqual([
      {
        id: 1,
        nameArabic: 'الفاتحة',
        nameSimple: 'Al-Fatihah',
        meaningEn: 'The Opener',
        revelationPlace: 'makkah',
        versesCount: 7,
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const failingFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error('Offline'));
    const second = await fetchSurahList({ fetchImpl: failingFetch });
    expect(second.fromCache).toBe(true);
    expect(second.data).toEqual(first.data);
    expect(failingFetch).not.toHaveBeenCalled();
  });

  it('fetchSurahList falls back to info.min.json when primary Quran Foundation request fails', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('api.quran.com')) {
        return jsonResponse({ error: 'upstream down' }, 503);
      }
      if (url.endsWith('/info.min.json')) {
        return jsonResponse({
          chapters: [
            {
              chapter: 112,
              arabicname: 'الإخلاص',
              name: 'Al-Ikhlas',
              englishname: 'Sincerity',
              revelation: 'Mecca',
              verses: [1, 2, 3, 4],
            },
          ],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await fetchSurahList({ fetchImpl: fetchMock });
    expect(result.fromCache).toBe(false);
    expect(result.data).toEqual([
      {
        id: 112,
        nameArabic: 'الإخلاص',
        nameSimple: 'Al-Ikhlas',
        meaningEn: 'Sincerity',
        revelationPlace: 'Mecca',
        versesCount: 4,
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fetchSurahVerses merges indopak/uthmani Arabic with bn/en translations and caches results', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/verses/indopak?chapter_number=1')) {
        return jsonResponse({
          verses: [
            { verse_key: '1:1', text_indopak: 'بِسۡمِ اللّٰہِ الرَّحۡمٰنِ الرَّحِیۡمِ' },
          ],
        });
      }
      if (url.includes('/verses/uthmani?chapter_number=1')) {
        return jsonResponse({
          verses: [
            { verse_key: '1:1', text_uthmani: 'بِسْمِ اللَّهِ الرَّحْمَـٰنِ الرَّحِيمِ' },
          ],
        });
      }
      if (url.includes('/editions/ben-muhiuddinkhan/1.min.json')) {
        return jsonResponse({
          chapter: [{ verse: 1, text: 'শুরু করছি আল্লাহর নামে যিনি পরম করুণাময়' }],
        });
      }
      if (url.includes('/editions/eng-ummmuhammad/1.min.json')) {
        return jsonResponse({
          chapter: [
            {
              verse: 1,
              text: 'In the name of Allah, the Entirely Merciful, the Especially Merciful.',
            },
          ],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const bnIndopak = await fetchSurahVerses(1, 'indopak', 'bn', {
      fetchImpl: fetchMock,
    });
    expect(bnIndopak.fromCache).toBe(false);
    expect(bnIndopak.data).toEqual([
      {
        surah: 1,
        ayah: 1,
        verseKey: '1:1',
        arabic: 'بِسۡمِ اللّٰہِ الرَّحۡمٰنِ الرَّحِیۡمِ',
        translation: 'শুরু করছি আল্লাহর নামে যিনি পরম করুণাময়',
      },
    ]);

    const bnCached = await fetchSurahVerses(1, 'indopak', 'bn', {
      fetchImpl: vi.fn<typeof fetch>().mockRejectedValue(new Error('Offline')),
    });
    expect(bnCached.fromCache).toBe(true);
    expect(bnCached.data).toEqual(bnIndopak.data);

    const enUthmani = await fetchSurahVerses(1, 'uthmani', 'en', {
      fetchImpl: fetchMock,
    });
    expect(enUthmani.fromCache).toBe(false);
    expect(enUthmani.data[0].arabic).toBe('بِسْمِ اللَّهِ الرَّحْمَـٰنِ الرَّحِيمِ');
    expect(enUthmani.data[0].translation).toContain('Entirely Merciful');
  });

  it('fetchSurahTafsir sanitizes HTML in tafsir text and serves from cache on repeat call', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        ayahs: [
          {
            surah: 1,
            ayah: 1,
            text: '<p><strong>বিসমিল্লাহ</strong> <script>evil()</script> অর্থ আল্লাহর নামে।</p>',
          },
        ],
      }),
    );

    const first = await fetchSurahTafsir(1, 'bn-tafseer-ibn-e-kaseer', {
      fetchImpl: fetchMock,
    });
    expect(first.fromCache).toBe(false);
    expect(first.data).toEqual([
      {
        surah: 1,
        ayah: 1,
        verseKey: '1:1',
        text: 'বিসমিল্লাহ অর্থ আল্লাহর নামে।',
      },
    ]);

    const second = await fetchSurahTafsir(1, 'bn-tafseer-ibn-e-kaseer', {
      fetchImpl: vi.fn<typeof fetch>().mockRejectedValue(new Error('Offline')),
    });
    expect(second.fromCache).toBe(true);
    expect(second.data).toEqual(first.data);
  });

  it('fetchSurahTafsir parses live top-level JSON array payloads and preserves paragraph breaks while stripping HTML', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse([
        {
          text: '<p>Line 1</p><script>alert(1)</script>\n\n\n  Line 2  <strong>note</strong>  ',
          ayah: 1,
          surah: 1,
        },
        {
          text: 'Second ayah\n\nThird line',
        },
      ]),
    );

    const res = await fetchSurahTafsir(1, 'en-tafisr-ibn-kathir', {
      fetchImpl: fetchMock,
    });

    expect(res.fromCache).toBe(false);
    expect(res.data).toEqual([
      {
        surah: 1,
        ayah: 1,
        verseKey: '1:1',
        text: 'Line 1\n\nLine 2 note',
      },
      {
        surah: 1,
        ayah: 2,
        verseKey: '1:2',
        text: 'Second ayah\n\nThird line',
      },
    ]);
  });

  it('enforces surah range guards, HTTP error guards, and SHA-256 IntegrityError without writing to IndexedDB', async () => {
    for (const invalid of [0, 115, 1.5, Number.NaN, -1]) {
      expect(() => assertValidSurahNumber(invalid)).toThrow(RangeError);
      await expect(fetchSurahVerses(invalid, 'indopak', 'en')).rejects.toThrow(
        RangeError,
      );
      await expect(
        fetchSurahTafsir(invalid, 'en-tafisr-ibn-kathir'),
      ).rejects.toThrow(RangeError);
    }

    const http500Fetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('Server Error', { status: 500 }));

    await expect(
      fetchSurahTafsir(1, 'en-tafisr-ibn-kathir', { fetchImpl: http500Fetch }),
    ).rejects.toThrow('HTTP 500');
    await expect(listPacks()).resolves.toEqual([]);

    const tafsirPayload = JSON.stringify({
      ayahs: [{ surah: 1, ayah: 1, text: 'Authentic tafsir' }],
    });
    const actualHash = await sha256Hex(tafsirPayload);
    const wrongHash = actualHash === '0'.repeat(64) ? '1'.repeat(64) : '0'.repeat(64);

    const mismatchFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(tafsirPayload, { status: 200 }));

    await expect(
      fetchSurahTafsir(1, 'en-tafisr-ibn-kathir', {
        fetchImpl: mismatchFetch,
        expectedSha256: wrongHash,
      }),
    ).rejects.toThrow(IntegrityError);

    await expect(listPacks()).resolves.toEqual([]);
  });

  it('fetchSurahVerses resolves distinct manifest or per-pack SHA-256 hashes without colliding', async () => {
    const arabicBody = JSON.stringify({
      verses: [{ verse_key: '1:1', text_indopak: 'بِسۡمِ اللّٰہِ' }],
    });
    const translationBody = JSON.stringify({
      chapter: [{ verse: 1, text: 'In the name of Allah' }],
    });
    const arabicSha = await sha256Hex(arabicBody);
    const translationSha = await sha256Hex(translationBody);

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/verses/indopak?chapter_number=1')) {
        return new Response(arabicBody, { status: 200 });
      }
      if (url.includes('/editions/eng-ummmuhammad/1.min.json')) {
        return new Response(translationBody, { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const manifestRes = await fetchSurahVerses(1, 'indopak', 'en', {
      fetchImpl: fetchMock,
      expectedSha256: '0'.repeat(64),
      manifest: {
        [buildArabicSurahPackId(1, 'indopak')]: arabicSha,
        [buildTranslationSurahPackId('eng-ummmuhammad', 1)]: translationSha,
      },
    });
    expect(manifestRes.data[0]?.arabic).toBe('بِسۡمِ اللّٰہِ');
    expect(manifestRes.data[0]?.translation).toBe('In the name of Allah');

    const explicitRes = await fetchSurahVerses(1, 'indopak', 'en', {
      fetchImpl: fetchMock,
      forceRefresh: true,
      expectedSha256: '0'.repeat(64),
      expectedArabicSha256: arabicSha,
      expectedTranslationSha256: translationSha,
    });
    expect(explicitRes.fromCache).toBe(false);
    expect(explicitRes.data[0]?.translation).toBe('In the name of Allah');
  });

  it('fetchSurahList fallback resolves quran-chapters-fallback-v1 in options.manifest while storing under quran-chapters-v1', async () => {
    const fallbackBody = JSON.stringify({
      chapters: [
        {
          chapter: 1,
          arabicname: 'الفاتحة',
          name: 'Al-Fatihah',
          englishname: 'The Opener',
          revelation: 'Mecca',
          verses: [1, 2, 3, 4, 5, 6, 7],
        },
      ],
    });
    const fallbackSha = await sha256Hex(fallbackBody);
    const wrongPrimarySha = fallbackSha === '0'.repeat(64) ? '1'.repeat(64) : '0'.repeat(64);

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('api.quran.com')) {
        return jsonResponse({ error: 'unavailable' }, 503);
      }
      if (url.endsWith('/info.min.json')) {
        return new Response(fallbackBody, { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await fetchSurahList({
      fetchImpl: fetchMock,
      expectedSha256: wrongPrimarySha,
      manifest: {
        [buildChaptersPackId()]: wrongPrimarySha,
        [buildChaptersFallbackPackId()]: fallbackSha,
      },
    });

    expect(result.packId).toBe(buildChaptersPackId());
    expect(result.sha256).toBe(fallbackSha);
    expect(result.data[0]?.nameSimple).toBe('Al-Fatihah');

    await expect(
      fetchSurahList({
        fetchImpl: fetchMock,
        forceRefresh: true,
        manifest: {
          [buildChaptersFallbackPackId()]: wrongPrimarySha,
        },
      }),
    ).rejects.toThrow(IntegrityError);
  });

  it('fetchSurahInfo loads cache-first, sanitizes HTML, falls back from bn to en on failure or empty payload, and validates surah range', async () => {
    for (const invalid of [0, 115, 1.5, Number.NaN, -1]) {
      await expect(fetchSurahInfo(invalid, 'en')).rejects.toThrow(RangeError);
    }

    const enFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        chapter_info: {
          short_text: '<p>Opening chapter <strong>summary</strong><script>evil()</script></p>',
          text: '<p>Para 1</p>\n\n<p>Para 2</p>',
          source: '<span>Sayyid Abul Ala Maududi</span>',
        },
      }),
    );

    const first = await fetchSurahInfo(1, 'en', { fetchImpl: enFetch });
    expect(first.fromCache).toBe(false);
    expect(first.packId).toBe(buildSurahInfoPackId(1, 'en'));
    expect(first.data).toEqual({
      surah: 1,
      shortText: 'Opening chapter summary',
      text: 'Para 1\n\nPara 2',
      source: 'Sayyid Abul Ala Maududi',
    });

    const cached = await fetchSurahInfo(1, 'en', {
      fetchImpl: vi.fn<typeof fetch>().mockRejectedValue(new Error('Offline')),
    });
    expect(cached.fromCache).toBe(true);
    expect(cached.data).toEqual(first.data);

    const bnFallbackOnHttpError = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/chapters/2/info?language=bn')) {
        return jsonResponse({ error: 'not found' }, 404);
      }
      if (url.includes('/chapters/2/info?language=en')) {
        return jsonResponse({
          chapter_info: {
            short_text: 'English fallback short summary.',
            text: 'English fallback full introduction.',
            source: 'Ibn Kathir',
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const bnRes1 = await fetchSurahInfo(2, 'bn', {
      fetchImpl: bnFallbackOnHttpError,
      expectedSha256: '0'.repeat(64),
    });
    expect(bnRes1.fromCache).toBe(false);
    expect(bnRes1.packId).toBe(buildSurahInfoPackId(2, 'en'));
    expect(bnRes1.data).toEqual({
      surah: 2,
      shortText: 'English fallback short summary.',
      text: 'English fallback full introduction.',
      source: 'Ibn Kathir',
    });

    const bnFallbackOnEmpty = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/chapters/3/info?language=bn')) {
        return jsonResponse({
          chapter_info: {
            short_text: '   ',
            text: '<p>  </p>',
            source: 'Unknown',
          },
        });
      }
      if (url.includes('/chapters/3/info?language=en')) {
        return jsonResponse({
          chapter_info: {
            short_text: 'Surah Al-Imran summary.',
            text: '',
            source: 'Quran Foundation',
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const bnRes2 = await fetchSurahInfo(3, 'bn', { fetchImpl: bnFallbackOnEmpty });
    expect(bnRes2.packId).toBe(buildSurahInfoPackId(3, 'en'));
    expect(bnRes2.data).toEqual({
      surah: 3,
      shortText: 'Surah Al-Imran summary.',
      text: '',
      source: 'Quran Foundation',
    });
  });

  it('fetchSurahInfo BN->EN fallback stores under en packId and leaves bn unpoisoned so BN succeeds on recovery', async () => {
    const failingBnFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/chapters/4/info?language=bn')) {
        return jsonResponse({ error: 'temporarily unavailable' }, 503);
      }
      if (url.includes('/chapters/4/info?language=en')) {
        return jsonResponse({
          chapter_info: {
            short_text: 'English intro for An-Nisa.',
            text: 'Full English text.',
            source: 'Maududi',
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const fallbackRes = await fetchSurahInfo(4, 'bn', { fetchImpl: failingBnFetch });
    expect(fallbackRes.fromCache).toBe(false);
    expect(fallbackRes.packId).toBe(buildSurahInfoPackId(4, 'en'));
    expect(fallbackRes.data.shortText).toBe('English intro for An-Nisa.');

    // Bangla cache key must remain empty; English cache key holds the fallback
    await expect(getPack(buildSurahInfoPackId(4, 'bn'))).resolves.toBeNull();
    const cachedEn = await getPack(buildSurahInfoPackId(4, 'en'));
    expect(cachedEn).not.toBeNull();
    expect(cachedEn?.lang).toBe('en');

    // When BN recovers later, requesting BN fetches and caches real Bangla content
    const recoveredBnFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/chapters/4/info?language=bn')) {
        return jsonResponse({
          chapter_info: {
            short_text: 'সূরা আন-নিসার সংক্ষিপ্ত পরিচিতি।',
            text: 'বিস্তারিত বাংলা পরিচিতি।',
            source: 'তাফসীর',
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const recoveredRes = await fetchSurahInfo(4, 'bn', { fetchImpl: recoveredBnFetch });
    expect(recoveredRes.fromCache).toBe(false);
    expect(recoveredRes.packId).toBe(buildSurahInfoPackId(4, 'bn'));
    expect(recoveredRes.data.shortText).toBe('সূরা আন-নিসার সংক্ষিপ্ত পরিচিতি।');
  });

  it('online Quran reads succeed gracefully when IndexedDB throws', async () => {
    closeOfflineDb();
    vi.spyOn(globalThis.indexedDB, 'open').mockImplementation(() => {
      throw new Error('IndexedDB disabled in private mode');
    });

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/chapters?language=en')) {
        return jsonResponse({
          chapters: [
            {
              id: 1,
              name_arabic: 'الفاتحة',
              name_simple: 'Al-Fatihah',
              translated_name: { name: 'The Opener' },
              revelation_place: 'makkah',
              verses_count: 7,
            },
          ],
        });
      }
      if (url.includes('/chapters/1/info?language=en')) {
        return jsonResponse({
          chapter_info: {
            short_text: 'Opening surah',
            text: 'Full text',
            source: 'Source',
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const listRes = await fetchSurahList({ fetchImpl: fetchMock });
    expect(listRes.fromCache).toBe(false);
    expect(listRes.data).toHaveLength(1);
    expect(listRes.data[0]?.nameSimple).toBe('Al-Fatihah');

    const infoRes = await fetchSurahInfo(1, 'en', { fetchImpl: fetchMock });
    expect(infoRes.fromCache).toBe(false);
    expect(infoRes.data.shortText).toBe('Opening surah');
  });
});
