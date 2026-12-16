import type { Lang } from '../i18n/translations';
import { PACK_CHECKSUM_MANIFEST, stripHtmlToSafeText } from './contentRegistry';
import {
  type HadithCollectionId,
  buildHadithInfoPackId,
  buildHadithInfoUrl,
  buildHadithSectionPackId,
  buildHadithSectionUrl,
  getHadithCollectionById,
  isValidHadithCollectionId,
} from './hadithRegistry';
import { IntegrityError } from './integrity';
import { tryGetPack, verifyAndTrySavePack } from './offlineDb';
import type { ApiClientOptions, FetchResult } from './quranApi';

export type { ApiClientOptions, FetchResult };

export interface HadithGrade {
  name: string;
  grade: string;
}

export interface HadithReference {
  book?: number;
  hadith?: number;
}

export interface HadithItem {
  hadithNumber: number;
  arabicNumber: number;
  arabic: string;
  text: string;
  grades: HadithGrade[];
  reference?: HadithReference;
}

export interface HadithSectionMeta {
  number: number;
  title: string;
  hadithFirst?: number;
  hadithLast?: number;
}

export interface HadithSectionData {
  collectionId: HadithCollectionId;
  sectionNumber: number;
  sectionTitle: string;
  hadiths: HadithItem[];
}

interface RawSectionDetail {
  hadithnumber_first?: number;
  hadithnumber_last?: number;
}

interface RawHadithInfoCollection {
  metadata?: {
    sections?: Record<string, string>;
    section_details?: Record<string, RawSectionDetail>;
    section_detail?: Record<string, RawSectionDetail>;
  };
}

interface RawHadithGrade {
  name?: string;
  grade?: string;
}

interface RawHadithReference {
  book?: number;
  hadith?: number;
}

interface RawHadithRow {
  hadithnumber?: number;
  arabicnumber?: number;
  text?: string;
  grades?: RawHadithGrade[];
  reference?: RawHadithReference;
}

interface StoredHadithSectionEntry {
  hadithNumber: number;
  arabicNumber: number;
  text: string;
  grades: HadithGrade[];
  reference?: HadithReference;
}

interface StoredHadithSection {
  sectionTitle: string;
  hadiths: StoredHadithSectionEntry[];
}

export function assertValidHadithSectionNumber(section: number): void {
  if (!Number.isInteger(section) || section < 0) {
    throw new RangeError(
      `Invalid hadith section number: ${section}. Expected a non-negative integer.`,
    );
  }
}

function assertValidCollectionId(
  collectionId: string,
): asserts collectionId is HadithCollectionId {
  if (!isValidHadithCollectionId(collectionId)) {
    throw new RangeError(
      `Invalid hadith collection id: ${String(collectionId)}.`,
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

function parseFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  return undefined;
}

function parseHadithInfo(raw: string): Record<string, HadithSectionMeta[]> {
  const parsed = JSON.parse(raw) as Record<string, RawHadithInfoCollection>;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid hadith info payload: expected collection map object.');
  }

  const result: Record<string, HadithSectionMeta[]> = {};

  for (const [collectionKey, entry] of Object.entries(parsed)) {
    const sectionsObj = entry?.metadata?.sections;
    if (!sectionsObj || typeof sectionsObj !== 'object' || Array.isArray(sectionsObj)) {
      continue;
    }

    const detailsObj =
      entry.metadata?.section_details ?? entry.metadata?.section_detail;

    const items: HadithSectionMeta[] = [];
    for (const [secKey, rawTitle] of Object.entries(sectionsObj)) {
      const secNum = Number(secKey);
      if (!Number.isInteger(secNum) || secNum < 0) {
        continue;
      }

      const title = stripHtmlToSafeText(
        typeof rawTitle === 'string' ? rawTitle : String(rawTitle ?? ''),
      );
      const detail =
        detailsObj && typeof detailsObj === 'object' ? detailsObj[secKey] : undefined;
      const hadithFirst = parseFiniteNumber(detail?.hadithnumber_first);
      const hadithLast = parseFiniteNumber(detail?.hadithnumber_last);

      const meta: HadithSectionMeta = {
        number: secNum,
        title,
      };
      if (hadithFirst !== undefined) {
        meta.hadithFirst = hadithFirst;
      }
      if (hadithLast !== undefined) {
        meta.hadithLast = hadithLast;
      }
      items.push(meta);
    }

    items.sort((a, b) => a.number - b.number);
    const hasNumberedSections = items.some((item) => item.number > 0);
    const filtered = hasNumberedSections
      ? items.filter((item) => !(item.number === 0 && item.title.length === 0))
      : items;

    if (filtered.length > 0) {
      result[collectionKey] = filtered;
    }
  }

  if (Object.keys(result).length === 0) {
    throw new Error('Invalid hadith info payload: expected at least one collection with sections.');
  }

  return result;
}

function parseHadithGrades(rawGrades: unknown): HadithGrade[] {
  if (!Array.isArray(rawGrades)) {
    return [];
  }
  const grades: HadithGrade[] = [];
  for (const entry of rawGrades) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const rawEntry = entry as RawHadithGrade;
    const name = stripHtmlToSafeText(String(rawEntry.name ?? ''));
    const grade = stripHtmlToSafeText(String(rawEntry.grade ?? ''));
    if (name.length > 0 || grade.length > 0) {
      grades.push({ name, grade });
    }
  }
  return grades;
}

function parseHadithReference(rawRef: unknown): HadithReference | undefined {
  if (!rawRef || typeof rawRef !== 'object') {
    return undefined;
  }
  const ref = rawRef as RawHadithReference;
  const book = parseFiniteNumber(ref.book);
  const hadith = parseFiniteNumber(ref.hadith);
  if (book === undefined && hadith === undefined) {
    return undefined;
  }
  const parsed: HadithReference = {};
  if (book !== undefined) {
    parsed.book = book;
  }
  if (hadith !== undefined) {
    parsed.hadith = hadith;
  }
  return parsed;
}

function parseHadithSection(raw: string, sectionNumber: number): StoredHadithSection {
  const parsed = JSON.parse(raw) as {
    metadata?: {
      section?: Record<string, string>;
      sections?: Record<string, string>;
    };
    hadiths?: RawHadithRow[];
  };

  if (!Array.isArray(parsed?.hadiths) || parsed.hadiths.length === 0) {
    throw new Error(
      `Invalid hadith section payload for section ${sectionNumber}: expected non-empty hadiths array.`,
    );
  }

  const key = String(sectionNumber);
  const rawTitle =
    parsed.metadata?.section?.[key] ??
    parsed.metadata?.sections?.[key] ??
    '';
  const sectionTitle = stripHtmlToSafeText(String(rawTitle));

  const hadiths: StoredHadithSectionEntry[] = parsed.hadiths.map((row, idx) => {
    const rawHadithNum = Number(row?.hadithnumber ?? row?.arabicnumber ?? idx + 1);
    const hadithNumber = Number.isFinite(rawHadithNum) ? rawHadithNum : idx + 1;
    const rawArabicNum = Number(row?.arabicnumber ?? hadithNumber);
    const arabicNumber = Number.isFinite(rawArabicNum) ? rawArabicNum : hadithNumber;
    const reference = parseHadithReference(row?.reference);

    const entry: StoredHadithSectionEntry = {
      hadithNumber,
      arabicNumber,
      text: stripHtmlToSafeText(String(row?.text ?? '')),
      grades: parseHadithGrades(row?.grades),
    };
    if (reference !== undefined) {
      entry.reference = reference;
    }
    return entry;
  });

  return {
    sectionTitle,
    hadiths,
  };
}

function isValidHadithInfoMap(
  data: unknown,
): data is Record<string, HadithSectionMeta[]> {
  return Boolean(data) && typeof data === 'object' && !Array.isArray(data);
}

function isValidStoredHadithSection(data: unknown): data is StoredHadithSection {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return false;
  }
  const candidate = data as Partial<StoredHadithSection>;
  return Array.isArray(candidate.hadiths) && candidate.hadiths.length > 0;
}

/**
 * Fetches section metadata for a hadith collection cache-first from IndexedDB,
 * sharing a single cached `info.json` pack across all 7 collections.
 */
export async function fetchHadithSections(
  collectionId: HadithCollectionId,
  options?: ApiClientOptions,
): Promise<FetchResult<HadithSectionMeta[]>> {
  assertValidCollectionId(collectionId);

  const packId = buildHadithInfoPackId();

  if (!options?.forceRefresh) {
    const cached = await tryGetPack<Record<string, HadithSectionMeta[]>>(
      packId,
      isValidHadithInfoMap,
    );
    const cachedSections = cached?.data[collectionId];
    if (cached && Array.isArray(cachedSections) && cachedSections.length > 0) {
      return {
        data: cachedSections,
        fromCache: true,
        packId,
        sha256: cached.sha256,
      };
    }
  }

  const rawPayload = await fetchRawText(buildHadithInfoUrl(), options?.fetchImpl);
  const saved = await verifyAndTrySavePack<Record<string, HadithSectionMeta[]>>({
    id: packId,
    kind: 'hadith',
    lang: 'multi',
    version: '1',
    rawPayload,
    expectedSha256: resolveExpectedSha256(packId, options, options?.expectedSha256),
    parse: parseHadithInfo,
  });

  const sections = saved.data[collectionId];
  if (!Array.isArray(sections) || sections.length === 0) {
    throw new Error(`No sections found for hadith collection "${collectionId}".`);
  }

  return {
    data: sections,
    fromCache: false,
    packId,
    sha256: saved.sha256,
  };
}

/**
 * Fetches a localized hadith section (`bn` with `en` fallback, or `en`) and its
 * Arabic counterpart cache-first, merging them by hadith number with graceful
 * Arabic degradation on non-integrity failures.
 */
export async function fetchHadithSection(
  collectionId: HadithCollectionId,
  sectionNumber: number,
  lang: Lang,
  options?: ApiClientOptions,
): Promise<FetchResult<HadithSectionData>> {
  assertValidCollectionId(collectionId);
  assertValidHadithSectionNumber(sectionNumber);

  const collection = getHadithCollectionById(collectionId);
  const primarySlug = lang === 'bn' ? collection.editions.bn : collection.editions.en;
  const localizedPackId = buildHadithSectionPackId(primarySlug, sectionNumber);

  let effectiveLocalizedPackId = localizedPackId;
  let localizedSection: StoredHadithSection;
  let localizedFromCache = false;
  let localizedSha256 = '';

  const cachedLocalized = options?.forceRefresh
    ? null
    : await tryGetPack<StoredHadithSection>(
        localizedPackId,
        isValidStoredHadithSection,
      );

  if (cachedLocalized) {
    localizedSection = cachedLocalized.data;
    localizedFromCache = true;
    localizedSha256 = cachedLocalized.sha256;
  } else {
    const primaryExpectedSha256 = resolveExpectedSha256(
      localizedPackId,
      options,
      options?.expectedSha256 ?? options?.expectedTranslationSha256,
    );

    try {
      const rawLocalized = await fetchRawText(
        buildHadithSectionUrl(primarySlug, sectionNumber),
        options?.fetchImpl,
      );
      const savedLocalized = await verifyAndTrySavePack<StoredHadithSection>({
        id: localizedPackId,
        kind: 'hadith',
        lang,
        version: '1',
        rawPayload: rawLocalized,
        expectedSha256: primaryExpectedSha256,
        parse: (raw) => parseHadithSection(raw, sectionNumber),
      });
      localizedSection = savedLocalized.data;
      localizedSha256 = savedLocalized.sha256;
    } catch (primaryErr) {
      if (primaryErr instanceof IntegrityError || lang !== 'bn') {
        throw primaryErr;
      }

      const fallbackSlug = collection.editions.en;
      const fallbackPackId = buildHadithSectionPackId(fallbackSlug, sectionNumber);
      effectiveLocalizedPackId = fallbackPackId;

      const cachedFallback = options?.forceRefresh
        ? null
        : await tryGetPack<StoredHadithSection>(
            fallbackPackId,
            isValidStoredHadithSection,
          );

      if (cachedFallback) {
        localizedSection = cachedFallback.data;
        localizedFromCache = true;
        localizedSha256 = cachedFallback.sha256;
      } else {
        const fallbackRaw = await fetchRawText(
          buildHadithSectionUrl(fallbackSlug, sectionNumber),
          options?.fetchImpl,
        );
        const fallbackExpectedSha256 = resolveExpectedSha256(
          fallbackPackId,
          options,
          undefined,
        );
        const savedFallback = await verifyAndTrySavePack<StoredHadithSection>({
          id: fallbackPackId,
          kind: 'hadith',
          lang: 'en',
          version: '1',
          rawPayload: fallbackRaw,
          expectedSha256: fallbackExpectedSha256,
          parse: (raw) => parseHadithSection(raw, sectionNumber),
        });
        localizedSection = savedFallback.data;
        localizedSha256 = savedFallback.sha256;
      }
    }
  }

  const arabicSlug = collection.editions.ar;
  const arabicPackId = buildHadithSectionPackId(arabicSlug, sectionNumber);

  let arabicSection: StoredHadithSection | null = null;
  let arabicFromCache = false;
  let arabicSha256 = '';

  const cachedArabic = options?.forceRefresh
    ? null
    : await tryGetPack<StoredHadithSection>(arabicPackId, isValidStoredHadithSection);

  if (cachedArabic) {
    arabicSection = cachedArabic.data;
    arabicFromCache = true;
    arabicSha256 = cachedArabic.sha256;
  } else {
    try {
      const rawArabic = await fetchRawText(
        buildHadithSectionUrl(arabicSlug, sectionNumber),
        options?.fetchImpl,
      );
      const savedArabic = await verifyAndTrySavePack<StoredHadithSection>({
        id: arabicPackId,
        kind: 'hadith',
        lang: 'ar',
        version: '1',
        rawPayload: rawArabic,
        expectedSha256: resolveExpectedSha256(
          arabicPackId,
          options,
          options?.expectedArabicSha256,
        ),
        parse: (raw) => parseHadithSection(raw, sectionNumber),
      });
      arabicSection = savedArabic.data;
      arabicSha256 = savedArabic.sha256;
    } catch (arabicErr) {
      if (arabicErr instanceof IntegrityError) {
        throw arabicErr;
      }
      arabicSection = null;
    }
  }

  const arabicByHadithNumber = new Map<number, string>();
  const arabicByArabicNumber = new Map<number, string>();
  if (arabicSection) {
    for (const item of arabicSection.hadiths) {
      if (!arabicByHadithNumber.has(item.hadithNumber)) {
        arabicByHadithNumber.set(item.hadithNumber, item.text);
      }
      if (!arabicByArabicNumber.has(item.arabicNumber)) {
        arabicByArabicNumber.set(item.arabicNumber, item.text);
      }
    }
  }

  const hadiths: HadithItem[] = localizedSection.hadiths.map((item, idx) => {
    const arabicText =
      arabicByHadithNumber.get(item.hadithNumber) ??
      arabicByArabicNumber.get(item.arabicNumber) ??
      arabicSection?.hadiths[idx]?.text ??
      '';

    const merged: HadithItem = {
      hadithNumber: item.hadithNumber,
      arabicNumber: item.arabicNumber,
      arabic: arabicText,
      text: item.text,
      grades: item.grades,
    };
    if (item.reference !== undefined) {
      merged.reference = item.reference;
    }
    return merged;
  });

  const sectionTitle =
    localizedSection.sectionTitle || arabicSection?.sectionTitle || '';

  return {
    data: {
      collectionId,
      sectionNumber,
      sectionTitle,
      hadiths,
    },
    fromCache: arabicSection ? localizedFromCache && arabicFromCache : localizedFromCache,
    packId: arabicSection
      ? `${effectiveLocalizedPackId}+${arabicPackId}`
      : effectiveLocalizedPackId,
    sha256: localizedSha256 || arabicSha256,
  };
}
