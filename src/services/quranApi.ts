import type { Lang } from '../i18n/translations';
import type { ArabicScript } from '../store/preferences';
import {
  PACK_CHECKSUM_MANIFEST,
  buildArabicSurahPackId,
  buildArabicSurahUrl,
  buildChaptersFallbackPackId,
  buildChaptersFallbackUrl,
  buildChaptersPackId,
  buildChaptersUrl,
  buildSurahInfoPackId,
  buildSurahInfoUrl,
  buildTafsirSurahPackId,
  buildTafsirSurahUrl,
  buildTranslationSurahPackId,
  buildTranslationSurahUrl,
  getDefaultTranslationSlug,
  stripHtmlToSafeText,
} from './contentRegistry';
import { IntegrityError } from './integrity';
import { tryGetPack, verifyAndTrySavePack } from './offlineDb';

export interface SurahMeta {
  id: number;
  nameArabic: string;
  nameSimple: string;
  meaningEn: string;
  revelationPlace: string;
  versesCount: number;
}

export interface AyahItem {
  surah: number;
  ayah: number;
  verseKey: string;
  arabic: string;
  translation: string;
}

export interface TafsirEntry {
  surah: number;
  ayah: number;
  verseKey: string;
  text: string;
}

export interface SurahInfo {
  surah: number;
  shortText: string;
  text: string;
  source: string;
}

export interface FetchResult<T> {
  data: T;
  fromCache: boolean;
  packId: string;
  sha256: string;
}

export interface ApiClientOptions {
  fetchImpl?: typeof fetch;
  expectedSha256?: string;
  expectedArabicSha256?: string;
  expectedTranslationSha256?: string;
  forceRefresh?: boolean;
  translationSlug?: string;
  manifest?: Readonly<Record<string, string>>;
}

interface StoredArabicVerse {
  ayah: number;
  text: string;
}

interface StoredTranslationVerse {
  ayah: number;
  text: string;
}

export function assertValidSurahNumber(surah: number): void {
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) {
    throw new RangeError(
      `Invalid surah number: ${surah}. Expected an integer between 1 and 114.`,
    );
  }
}

async function fetchRawText(url: string, fetchImpl?: typeof fetch): Promise<string> {
  const fetcher = fetchImpl ?? globalThis.fetch;
  if (typeof fetcher !== 'function') {
    throw new Error('Fetch API is unavailable in this environment.');
  }

  const response = await fetcher(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} while fetching ${url}`);
  }
  return response.text();
}

function resolveExpectedSha256(
  packId: string,
  options?: ApiClientOptions,
  explicitSha256?: string,
): string | undefined {
  return (
    explicitSha256 ??
    options?.manifest?.[packId] ??
    PACK_CHECKSUM_MANIFEST[packId]
  );
}

function parseQuranFoundationChapters(raw: string): SurahMeta[] {
  const parsed = JSON.parse(raw) as {
    chapters?: Array<{
      id?: number;
      name_arabic?: string;
      name_simple?: string;
      translated_name?: { name?: string };
      revelation_place?: string;
      verses_count?: number;
    }>;
  };

  if (!Array.isArray(parsed?.chapters) || parsed.chapters.length === 0) {
    throw new Error('Invalid chapters payload: expected non-empty chapters array.');
  }

  return parsed.chapters.map((ch) => {
    const id = Number(ch.id);
    if (!Number.isInteger(id) || id < 1 || id > 114) {
      throw new Error(`Invalid chapter id in chapters payload: ${String(ch.id)}`);
    }
    return {
      id,
      nameArabic: String(ch.name_arabic ?? ''),
      nameSimple: String(ch.name_simple ?? ''),
      meaningEn: String(ch.translated_name?.name ?? ''),
      revelationPlace: String(ch.revelation_place ?? ''),
      versesCount: Number(ch.verses_count ?? 0),
    };
  });
}

function parseFallbackChapters(raw: string): SurahMeta[] {
  const parsed = JSON.parse(raw) as {
    chapters?: Array<{
      chapter?: number;
      id?: number;
      arabicname?: string;
      name_arabic?: string;
      name?: string;
      name_simple?: string;
      englishname?: string;
      translated_name?: { name?: string };
      revelation?: string;
      revelation_place?: string;
      verses?: unknown[];
      verses_count?: number;
    }>;
  };

  if (!Array.isArray(parsed?.chapters) || parsed.chapters.length === 0) {
    throw new Error('Invalid fallback chapters payload: expected non-empty chapters array.');
  }

  return parsed.chapters.map((ch) => {
    const id = Number(ch.chapter ?? ch.id);
    if (!Number.isInteger(id) || id < 1 || id > 114) {
      throw new Error(`Invalid chapter id in fallback chapters payload: ${String(id)}`);
    }
    return {
      id,
      nameArabic: String(ch.arabicname ?? ch.name_arabic ?? ''),
      nameSimple: String(ch.name ?? ch.name_simple ?? ''),
      meaningEn: String(ch.englishname ?? ch.translated_name?.name ?? ''),
      revelationPlace: String(ch.revelation ?? ch.revelation_place ?? ''),
      versesCount: Array.isArray(ch.verses)
        ? ch.verses.length
        : Number(ch.verses_count ?? 0),
    };
  });
}

function parseArabicVerses(raw: string, script: ArabicScript): StoredArabicVerse[] {
  const parsed = JSON.parse(raw) as {
    verses?: Array<{
      id?: number;
      verse_key?: string;
      text_indopak?: string;
      text_uthmani?: string;
      text?: string;
    }>;
  };

  if (!Array.isArray(parsed?.verses) || parsed.verses.length === 0) {
    throw new Error('Invalid Arabic verses payload: expected non-empty verses array.');
  }

  return parsed.verses.map((verse, idx) => {
    const keyParts = typeof verse.verse_key === 'string' ? verse.verse_key.split(':') : [];
    const parsedAyah = keyParts.length === 2 ? Number(keyParts[1]) : idx + 1;
    const ayah = Number.isInteger(parsedAyah) && parsedAyah > 0 ? parsedAyah : idx + 1;
    const rawText =
      script === 'indopak'
        ? (verse.text_indopak ?? verse.text_uthmani ?? verse.text ?? '')
        : (verse.text_uthmani ?? verse.text_indopak ?? verse.text ?? '');

    return {
      ayah,
      text: stripHtmlToSafeText(String(rawText)),
    };
  });
}

function parseTranslationVerses(raw: string): StoredTranslationVerse[] {
  const parsed = JSON.parse(raw) as {
    chapter?: Array<{ verse?: number; text?: string }>;
    verses?: Array<{ verse?: number; ayah?: number; text?: string }>;
  };

  const rows = Array.isArray(parsed?.chapter)
    ? parsed.chapter
    : Array.isArray(parsed?.verses)
      ? parsed.verses
      : null;

  if (!rows || rows.length === 0) {
    throw new Error('Invalid translation payload: expected non-empty chapter array.');
  }

  return rows.map((row, idx) => {
    const candidateAyah = Number(row.verse ?? ('ayah' in row ? row.ayah : undefined) ?? idx + 1);
    const ayah =
      Number.isInteger(candidateAyah) && candidateAyah > 0 ? candidateAyah : idx + 1;
    return {
      ayah,
      text: stripHtmlToSafeText(String(row.text ?? '')),
    };
  });
}

interface RawTafsirEntry {
  surah?: number;
  ayah?: number;
  verse?: number;
  text?: string;
}

function parseTafsirEntries(raw: string, surah: number): TafsirEntry[] {
  const parsed = JSON.parse(raw) as
    | Array<RawTafsirEntry | null | undefined>
    | {
        ayahs?: Array<RawTafsirEntry | null | undefined>;
        tafsir?: Array<RawTafsirEntry | null | undefined>;
      };

  const rows = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.ayahs)
      ? parsed.ayahs
      : Array.isArray(parsed?.tafsir)
        ? parsed.tafsir
        : null;

  if (!rows || rows.length === 0) {
    throw new Error('Invalid tafsir payload: expected non-empty ayahs array.');
  }

  return rows.map((entry, idx) => {
    const candidateAyah = Number(entry?.ayah ?? entry?.verse ?? idx + 1);
    const ayah =
      Number.isInteger(candidateAyah) && candidateAyah > 0 ? candidateAyah : idx + 1;
    const candidateSurah = Number(entry?.surah ?? surah);
    const resolvedSurah =
      Number.isInteger(candidateSurah) && candidateSurah > 0 ? candidateSurah : surah;
    return {
      surah: resolvedSurah,
      ayah,
      verseKey: `${resolvedSurah}:${ayah}`,
      text: stripHtmlToSafeText(String(entry?.text ?? '')),
    };
  });
}

function parseSurahInfo(raw: string, surah: number): SurahInfo {
  const parsed = JSON.parse(raw) as {
    chapter_info?: {
      short_text?: string;
      text?: string;
      source?: string;
    };
  };

  const info = parsed?.chapter_info;
  const shortText = stripHtmlToSafeText(String(info?.short_text ?? ''));
  const text = stripHtmlToSafeText(String(info?.text ?? ''));
  const source = stripHtmlToSafeText(String(info?.source ?? ''));

  if (!shortText && !text) {
    throw new Error(`Invalid surah info payload for surah ${surah}: empty content.`);
  }

  return {
    surah,
    shortText,
    text,
    source,
  };
}

function isNonEmptyArray<T>(data: unknown): data is T[] {
  return Array.isArray(data) && data.length > 0;
}

function isValidSurahInfo(data: unknown): data is SurahInfo {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return false;
  }
  const candidate = data as Partial<SurahInfo>;
  const hasShortText =
    typeof candidate.shortText === 'string' && candidate.shortText.trim().length > 0;
  const hasText =
    typeof candidate.text === 'string' && candidate.text.trim().length > 0;
  return hasShortText || hasText;
}

/**
 * Fetches the 114-surah chapter index cache-first from IndexedDB,
 * falling back to `fawazahmed0/quran-api@1/info.min.json` if Quran Foundation fails.
 */
export async function fetchSurahList(
  options?: ApiClientOptions,
): Promise<FetchResult<SurahMeta[]>> {
  const packId = buildChaptersPackId();

  if (!options?.forceRefresh) {
    const cached = await tryGetPack<SurahMeta[]>(packId, isNonEmptyArray);
    if (cached) {
      return {
        data: cached.data,
        fromCache: true,
        packId,
        sha256: cached.sha256,
      };
    }
  }

  const expectedSha256 = resolveExpectedSha256(
    packId,
    options,
    options?.expectedSha256,
  );

  try {
    const rawPayload = await fetchRawText(buildChaptersUrl(), options?.fetchImpl);
    const saved = await verifyAndTrySavePack<SurahMeta[]>({
      id: packId,
      kind: 'quran',
      lang: 'en',
      version: '1',
      rawPayload,
      expectedSha256,
      parse: parseQuranFoundationChapters,
    });
    return {
      data: saved.data,
      fromCache: false,
      packId,
      sha256: saved.sha256,
    };
  } catch (primaryErr) {
    if (primaryErr instanceof IntegrityError) {
      throw primaryErr;
    }

    const fallbackRaw = await fetchRawText(
      buildChaptersFallbackUrl(),
      options?.fetchImpl,
    );
    const fallbackExpectedSha256 = resolveExpectedSha256(
      buildChaptersFallbackPackId(),
      options,
      undefined,
    );
    const saved = await verifyAndTrySavePack<SurahMeta[]>({
      id: packId,
      kind: 'quran',
      lang: 'en',
      version: '1',
      rawPayload: fallbackRaw,
      expectedSha256: fallbackExpectedSha256,
      parse: parseFallbackChapters,
    });
    return {
      data: saved.data,
      fromCache: false,
      packId,
      sha256: saved.sha256,
    };
  }
}

/**
 * Fetches Arabic verses (by script) and translation (by language/slug) cache-first,
 * verifies and persists each pack separately, and merges them by verse number.
 */
export async function fetchSurahVerses(
  surah: number,
  script: ArabicScript,
  lang: Lang,
  options?: ApiClientOptions,
): Promise<FetchResult<AyahItem[]>> {
  assertValidSurahNumber(surah);

  const arabicPackId = buildArabicSurahPackId(surah, script);
  const translationSlug = options?.translationSlug ?? getDefaultTranslationSlug(lang);
  const translationPackId = buildTranslationSurahPackId(translationSlug, surah);

  let arabicVerses: StoredArabicVerse[];
  let arabicFromCache = false;
  let arabicSha256 = '';

  const cachedArabic = options?.forceRefresh
    ? null
    : await tryGetPack<StoredArabicVerse[]>(arabicPackId, isNonEmptyArray);

  if (cachedArabic) {
    arabicVerses = cachedArabic.data;
    arabicFromCache = true;
    arabicSha256 = cachedArabic.sha256;
  } else {
    const rawArabic = await fetchRawText(
      buildArabicSurahUrl(surah, script),
      options?.fetchImpl,
    );
    const savedArabic = await verifyAndTrySavePack<StoredArabicVerse[]>({
      id: arabicPackId,
      kind: 'quran',
      lang: 'ar',
      version: '1',
      rawPayload: rawArabic,
      expectedSha256: resolveExpectedSha256(
        arabicPackId,
        options,
        options?.expectedArabicSha256,
      ),
      parse: (raw) => parseArabicVerses(raw, script),
    });
    arabicVerses = savedArabic.data;
    arabicSha256 = savedArabic.sha256;
  }

  let translationVerses: StoredTranslationVerse[];
  let translationFromCache = false;
  let translationSha256 = '';

  const cachedTranslation = options?.forceRefresh
    ? null
    : await tryGetPack<StoredTranslationVerse[]>(translationPackId, isNonEmptyArray);

  if (cachedTranslation) {
    translationVerses = cachedTranslation.data;
    translationFromCache = true;
    translationSha256 = cachedTranslation.sha256;
  } else {
    const rawTranslation = await fetchRawText(
      buildTranslationSurahUrl(translationSlug, surah),
      options?.fetchImpl,
    );
    const savedTranslation = await verifyAndTrySavePack<StoredTranslationVerse[]>({
      id: translationPackId,
      kind: 'translation',
      lang,
      version: '1',
      rawPayload: rawTranslation,
      expectedSha256: resolveExpectedSha256(
        translationPackId,
        options,
        options?.expectedTranslationSha256,
      ),
      parse: parseTranslationVerses,
    });
    translationVerses = savedTranslation.data;
    translationSha256 = savedTranslation.sha256;
  }

  const translationByAyah = new Map<number, string>();
  for (const item of translationVerses) {
    translationByAyah.set(item.ayah, item.text);
  }

  const merged: AyahItem[] = arabicVerses.map((v) => ({
    surah,
    ayah: v.ayah,
    verseKey: `${surah}:${v.ayah}`,
    arabic: v.text,
    translation: translationByAyah.get(v.ayah) ?? '',
  }));

  return {
    data: merged,
    fromCache: arabicFromCache && translationFromCache,
    packId: `${arabicPackId}+${translationPackId}`,
    sha256: translationSha256 || arabicSha256,
  };
}

/**
 * Fetches surah tafsir cache-first from `spa5k/tafsir_api@v1.2.3`,
 * sanitizing all HTML before persisting into IndexedDB.
 */
export async function fetchSurahTafsir(
  surah: number,
  tafsirSlug: string,
  options?: ApiClientOptions,
): Promise<FetchResult<TafsirEntry[]>> {
  assertValidSurahNumber(surah);

  const packId = buildTafsirSurahPackId(tafsirSlug, surah);

  if (!options?.forceRefresh) {
    const cached = await tryGetPack<TafsirEntry[]>(packId, isNonEmptyArray);
    if (cached) {
      return {
        data: cached.data,
        fromCache: true,
        packId,
        sha256: cached.sha256,
      };
    }
  }

  const rawPayload = await fetchRawText(
    buildTafsirSurahUrl(tafsirSlug, surah),
    options?.fetchImpl,
  );

  const lang: Lang = tafsirSlug.startsWith('bn-') ? 'bn' : 'en';
  const saved = await verifyAndTrySavePack<TafsirEntry[]>({
    id: packId,
    kind: 'tafsir',
    lang,
    version: '1',
    rawPayload,
    expectedSha256: resolveExpectedSha256(
      packId,
      options,
      options?.expectedSha256,
    ),
    parse: (raw) => parseTafsirEntries(raw, surah),
  });

  return {
    data: saved.data,
    fromCache: false,
    packId,
    sha256: saved.sha256,
  };
}

/**
 * Fetches Surah-level introduction metadata cache-first from Quran Foundation,
 * falling back to English (`language=en`) if Bangla info fails or is empty.
 */
export async function fetchSurahInfo(
  surah: number,
  lang: Lang,
  options?: ApiClientOptions,
): Promise<FetchResult<SurahInfo>> {
  assertValidSurahNumber(surah);

  const packId = buildSurahInfoPackId(surah, lang);

  if (!options?.forceRefresh) {
    const cached = await tryGetPack<SurahInfo>(packId, isValidSurahInfo);
    if (cached) {
      return {
        data: cached.data,
        fromCache: true,
        packId,
        sha256: cached.sha256,
      };
    }
  }

  const expectedSha256 = resolveExpectedSha256(
    packId,
    options,
    options?.expectedSha256,
  );

  try {
    const rawPayload = await fetchRawText(
      buildSurahInfoUrl(surah, lang),
      options?.fetchImpl,
    );
    const saved = await verifyAndTrySavePack<SurahInfo>({
      id: packId,
      kind: 'tafsir',
      lang,
      version: '1',
      rawPayload,
      expectedSha256,
      parse: (raw) => parseSurahInfo(raw, surah),
    });
    return {
      data: saved.data,
      fromCache: false,
      packId,
      sha256: saved.sha256,
    };
  } catch (primaryErr) {
    if (primaryErr instanceof IntegrityError || lang !== 'bn') {
      throw primaryErr;
    }

    const fallbackPackId = buildSurahInfoPackId(surah, 'en');
    if (!options?.forceRefresh) {
      const cachedFallback = await tryGetPack<SurahInfo>(
        fallbackPackId,
        isValidSurahInfo,
      );
      if (cachedFallback) {
        return {
          data: cachedFallback.data,
          fromCache: true,
          packId: fallbackPackId,
          sha256: cachedFallback.sha256,
        };
      }
    }

    const fallbackRaw = await fetchRawText(
      buildSurahInfoUrl(surah, 'en'),
      options?.fetchImpl,
    );
    const fallbackExpectedSha256 = resolveExpectedSha256(
      fallbackPackId,
      options,
      undefined,
    );
    const saved = await verifyAndTrySavePack<SurahInfo>({
      id: fallbackPackId,
      kind: 'tafsir',
      lang: 'en',
      version: '1',
      rawPayload: fallbackRaw,
      expectedSha256: fallbackExpectedSha256,
      parse: (raw) => parseSurahInfo(raw, surah),
    });
    return {
      data: saved.data,
      fromCache: false,
      packId: fallbackPackId,
      sha256: saved.sha256,
    };
  }
}
