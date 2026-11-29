export const HADITH_API_CDN_BASE =
  'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1';

export type HadithCollectionId =
  | 'bukhari'
  | 'muslim'
  | 'abudawud'
  | 'tirmidhi'
  | 'nasai'
  | 'ibnmajah'
  | 'nawawi';

export interface HadithCollectionMeta {
  readonly id: HadithCollectionId;
  readonly nameEn: string;
  readonly nameBn: string;
  readonly nameAr: string;
  readonly editions: {
    readonly en: string;
    readonly bn: string;
    readonly ar: string;
  };
}

export const HADITH_COLLECTIONS: readonly HadithCollectionMeta[] = [
  {
    id: 'bukhari',
    nameEn: 'Sahih al-Bukhari',
    nameBn: 'সহীহ বুখারী',
    nameAr: 'صحيح البخاري',
    editions: {
      en: 'eng-bukhari',
      bn: 'ben-bukhari',
      ar: 'ara-bukhari',
    },
  },
  {
    id: 'muslim',
    nameEn: 'Sahih Muslim',
    nameBn: 'সহীহ মুসলিম',
    nameAr: 'صحيح مسلم',
    editions: {
      en: 'eng-muslim',
      bn: 'ben-muslim',
      ar: 'ara-muslim',
    },
  },
  {
    id: 'abudawud',
    nameEn: 'Sunan Abi Dawud',
    nameBn: 'সুনান আবূ দাঊদ',
    nameAr: 'سنن أبي داود',
    editions: {
      en: 'eng-abudawud',
      bn: 'ben-abudawud',
      ar: 'ara-abudawud',
    },
  },
  {
    id: 'tirmidhi',
    nameEn: "Jami' at-Tirmidhi",
    nameBn: 'জামে আত-তিরমিযী',
    nameAr: 'جامع الترمذي',
    editions: {
      en: 'eng-tirmidhi',
      bn: 'ben-tirmidhi',
      ar: 'ara-tirmidhi',
    },
  },
  {
    id: 'nasai',
    nameEn: "Sunan an-Nasa'i",
    nameBn: 'সুনান আন-নাসাঈ',
    nameAr: 'سنن النسائي',
    editions: {
      en: 'eng-nasai',
      bn: 'ben-nasai',
      ar: 'ara-nasai',
    },
  },
  {
    id: 'ibnmajah',
    nameEn: 'Sunan Ibn Majah',
    nameBn: 'সুনান ইবনে মাজাহ',
    nameAr: 'سنن ابن ماجه',
    editions: {
      en: 'eng-ibnmajah',
      bn: 'ben-ibnmajah',
      ar: 'ara-ibnmajah',
    },
  },
  {
    id: 'nawawi',
    nameEn: '40 Hadith Nawawi',
    nameBn: 'চল্লিশ হাদীস (নববী)',
    nameAr: 'الأربعون النووية',
    editions: {
      en: 'eng-nawawi',
      bn: 'ben-nawawi',
      ar: 'ara-nawawi',
    },
  },
] as const;

export function isValidHadithCollectionId(id: string): id is HadithCollectionId {
  return HADITH_COLLECTIONS.some((collection) => collection.id === id);
}

export function getHadithCollectionById(id: HadithCollectionId): HadithCollectionMeta {
  const collection = HADITH_COLLECTIONS.find((entry) => entry.id === id);
  if (!collection) {
    throw new RangeError(`Unknown hadith collection id: ${String(id)}`);
  }
  return collection;
}

export function buildHadithInfoUrl(): string {
  return `${HADITH_API_CDN_BASE}/info.json`;
}

export function buildHadithInfoPackId(): string {
  return 'hadith-info-v1';
}

export function buildHadithSectionUrl(
  editionSlug: string,
  sectionNumber: number,
): string {
  return `${HADITH_API_CDN_BASE}/editions/${encodeURIComponent(editionSlug)}/sections/${sectionNumber}.min.json`;
}

export function buildHadithSectionPackId(
  editionSlug: string,
  sectionNumber: number,
): string {
  return `hadith-section-${editionSlug}-${sectionNumber}-v1`;
}
