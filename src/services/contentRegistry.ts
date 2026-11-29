import type { Lang } from '../i18n/translations';
import type { ArabicScript } from '../store/preferences';

export const QURAN_FOUNDATION_BASE = 'https://api.quran.com/api/v4';
export const QURAN_API_CDN_BASE = 'https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1';
export const TAFSIR_API_CDN_BASE = 'https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@v1.2.3';

export interface EditionEntry {
  readonly slug: string;
  readonly label: string;
  readonly isDefault?: boolean;
}

export const TRANSLATION_EDITIONS: Readonly<Record<Lang, readonly EditionEntry[]>> = {
  bn: [
    {
      slug: 'ben-muhiuddinkhan',
      label: 'Muhiuddin Khan',
      isDefault: true,
    },
  ],
  en: [
    {
      slug: 'eng-ummmuhammad',
      label: 'Sahih International',
      isDefault: true,
    },
    {
      slug: 'eng-mustafakhattaba',
      label: 'The Clear Quran',
    },
  ],
};

export const TAFSIR_EDITIONS: Readonly<Record<Lang, readonly EditionEntry[]>> = {
  bn: [
    {
      slug: 'bn-tafsir-ahsanul-bayaan',
      label: 'Tafsir Ahsanul Bayaan',
      isDefault: true,
    },
    {
      slug: 'bn-tafsir-abu-bakr-zakaria',
      label: 'Tafsir Abu Bakr Zakaria',
    },
    {
      slug: 'bn-tafseer-ibn-e-kaseer',
      label: 'Tafsir Ibn Kathir (Bangla)',
    },
  ],
  en: [
    {
      slug: 'en-al-jalalayn',
      label: 'Tafsir Al-Jalalayn',
      isDefault: true,
    },
    {
      slug: 'en-tafisr-ibn-kathir',
      label: 'Tafsir Ibn Kathir',
    },
    {
      slug: 'en-tafsir-maarif-ul-quran',
      label: 'Maarif-ul-Quran',
    },
  ],
};

/**
 * Optional pinned SHA-256 checksum manifest keyed by deterministic packId.
 * Entries can be populated at build/release time or overridden in tests.
 */
export const PACK_CHECKSUM_MANIFEST: Readonly<Record<string, string>> = {};

export function getDefaultTranslationSlug(lang: Lang): string {
  const editions = TRANSLATION_EDITIONS[lang];
  return (editions.find((e) => e.isDefault) ?? editions[0]).slug;
}

export function getDefaultTafsirSlug(lang: Lang): string {
  const editions = TAFSIR_EDITIONS[lang];
  return (editions.find((e) => e.isDefault) ?? editions[0]).slug;
}

export function buildChaptersUrl(): string {
  return `${QURAN_FOUNDATION_BASE}/chapters?language=en`;
}

export function buildChaptersFallbackUrl(): string {
  return `${QURAN_API_CDN_BASE}/info.min.json`;
}

export function buildArabicSurahUrl(surah: number, script: ArabicScript): string {
  return `${QURAN_FOUNDATION_BASE}/quran/verses/${script}?chapter_number=${surah}`;
}

export function buildTranslationSurahUrl(editionSlug: string, surah: number): string {
  return `${QURAN_API_CDN_BASE}/editions/${encodeURIComponent(editionSlug)}/${surah}.min.json`;
}

export function buildTafsirSurahUrl(tafsirSlug: string, surah: number): string {
  return `${TAFSIR_API_CDN_BASE}/tafsir/${encodeURIComponent(tafsirSlug)}/${surah}.json`;
}

export function buildSurahInfoUrl(surah: number, lang: Lang): string {
  return `${QURAN_FOUNDATION_BASE}/chapters/${surah}/info?language=${lang === 'bn' ? 'bn' : 'en'}`;
}

export function buildChaptersPackId(): string {
  return 'quran-chapters-v1';
}

export function buildChaptersFallbackPackId(): string {
  return 'quran-chapters-fallback-v1';
}

export function buildArabicSurahPackId(surah: number, script: ArabicScript): string {
  return `quran-arabic-${script}-${surah}-v1`;
}

export function buildTranslationSurahPackId(editionSlug: string, surah: number): string {
  return `quran-translation-${editionSlug}-${surah}-v1`;
}

export function buildTafsirSurahPackId(tafsirSlug: string, surah: number): string {
  return `quran-tafsir-${tafsirSlug}-${surah}-v1`;
}

export function buildSurahInfoPackId(surah: number, lang: Lang): string {
  return `quran-surah-info-${lang}-${surah}-v1`;
}

/**
 * Strips `<script>` / `<style>` blocks and all HTML tags, decodes basic HTML entities,
 * and normalizes whitespace so Tafsir/translation text can never inject unsanitized HTML.
 */
export function stripHtmlToSafeText(raw: string): string {
  if (!raw) {
    return '';
  }

  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
