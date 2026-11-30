import type { Lang } from '../i18n/translations';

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

const HADITH_SECTION_OVERRIDES_BN: Readonly<Record<string, string>> = {
  'nawawi:1': 'চল্লিশ হাদীস (নববী)',
  'muslim:0': 'ভূমিকা',
  'tirmidhi:0': 'ভূমিকা',
  'ibnmajah:0': 'ভূমিকা',
};

const HADITH_CHAPTER_TITLES_BN: Readonly<Record<string, string>> = {
  introduction: 'ভূমিকা',
  'introduction to sunan ibn majah': 'ভূমিকা ও সুন্নাহর অনুসরণ',
  'the book of sunnah': 'সুন্নাহর অধ্যায়',
  sunnah: 'সুন্নাহ',
  revelation: 'ওহীর সূচনা',
  belief: 'ঈমান',
  faith: 'ঈমান',
  iman: 'ঈমান',
  'faith and its signs': 'ঈমান ও তার নিদর্শন',
  knowledge: 'ইলম (জ্ঞান)',
  ilm: 'ইলম (জ্ঞান)',
  "'ilm": 'ইলম (জ্ঞান)',
  purification: 'পবিত্রতা',
  taharah: 'পবিত্রতা',
  ablutions: 'ওযু ও পবিত্রতা',
  ablution: 'ওযু',
  wudu: 'ওযু',
  'purification and its sunnah': 'পবিত্রতা ও তার সুন্নাত',
  bathing: 'গোসল',
  ghusl: 'গোসল',
  menstruation: 'হায়েয (ঋতুস্রাব)',
  'menstrual periods': 'হায়েয (ঋতুস্রাব)',
  haid: 'হায়েয (ঋতুস্রাব)',
  tayammum: 'তায়াম্মুম',
  'rubbing hands and feet with dust': 'তায়াম্মুম',
  prayer: 'সালাত (নামাজ)',
  prayers: 'সালাত (নামাজ)',
  salat: 'সালাত (নামাজ)',
  salah: 'সালাত (নামাজ)',
  'establishing the prayer and the sunnah regarding them': 'সালাত কায়েম ও তার সুন্নাত',
  mosques: 'মসজিদসমূহ',
  'the mosques and places of prayer': 'মসজিদ ও সালাতের স্থান',
  'virtues of the prayer hall': 'মসজিদে সালাতের ফযীলত',
  'times of the prayers': 'সালাতের ওয়াক্তসমূহ',
  'times of prayer': 'সালাতের ওয়াক্তসমূহ',
  'prayer times': 'সালাতের ওয়াক্তসমূহ',
  'call to prayers': 'আযান',
  'call to prayer': 'আযান',
  'the call to prayer': 'আযান',
  adhan: 'আযান',
  'adhan and the sunnah regarding it': 'আযান ও তার বিধান',
  'friday prayer': 'জুমুআহ',
  'the friday prayer': 'জুমুআহ',
  friday: 'জুমুআহ',
  jumuah: 'জুমুআহ',
  "jumu'ah": 'জুমুআহ',
  'fear prayer': 'ভয়ের সালাত (সালাতুল খওফ)',
  'prayer of fear': 'ভয়ের সালাত (সালাতুল খওফ)',
  'the two festivals': 'দুই ঈদ',
  'two festivals': 'দুই ঈদ',
  "the two 'eids": 'দুই ঈদ',
  eids: 'দুই ঈদ',
  eid: 'ঈদ',
  'prayers of the two eids': 'দুই ঈদের সালাত',
  'witr prayer': 'বিতর সালাত',
  witr: 'বিতর সালাত',
  'al-witr': 'বিতর সালাত',
  istisqa: 'ইসতিসকা (বৃষ্টির জন্য দুআ)',
  'prayer for rain': 'ইসতিসকা (বৃষ্টির জন্য দুআ)',
  'invoking allah for rain': 'ইসতিসকা (বৃষ্টির জন্য দুআ)',
  eclipses: 'সূর্য ও চন্দ্রগ্রহণ (কুসূফ)',
  eclipse: 'সূর্য ও চন্দ্রগ্রহণ (কুসূফ)',
  'eclipse prayer': 'কুসূফ ও খূসুফ সালাত',
  'prostration during recitation': 'তিলাওয়াতের সিজদাহ',
  "prostration during recitation of qur'an": 'তিলাওয়াতের সিজদাহ',
  'prostration of recitation': 'তিলাওয়াতের সিজদাহ',
  "prostrations of the qur'an": 'তিলাওয়াতের সিজদাহ',
  'shortening the prayers': 'কসর সালাত (সালাত সংক্ষিপ্তকরণ)',
  'shortening prayers': 'কসর সালাত',
  'prayer of travelers': 'মুসাফিরের সালাত',
  tahajjud: 'তাহাজ্জুদ (রাতের সালাত)',
  'night prayer': 'তাহাজ্জুদ (রাতের সালাত)',
  'prayer at night': 'তাহাজ্জুদ (রাতের সালাত)',
  'qiyam al-lail': 'কিয়ামুল লাইল ও তাহাজ্জুদ',
  'praying at night in ramadaan': 'তারাবীহ সালাত',
  funerals: 'জানাযা',
  funeral: 'জানাযা',
  "jana'iz": 'জানাযা',
  "al-jana'iz": 'জানাযা',
  zakat: 'যাকাত',
  zakah: 'যাকাত',
  'obligatory charity tax': 'যাকাত',
  hajj: 'হজ্জ',
  pilgrimage: 'হজ্জ',
  'the rites of hajj': 'হজ্জের আহকাম',
  umrah: 'উমরাহ',
  "'umrah": 'উমরাহ',
  'minor pilgrimage': 'উমরাহ',
  fasting: 'সিয়াম (রোজা)',
  sawm: 'সিয়াম (রোজা)',
  siyam: 'সিয়াম (রোজা)',
  'night of qadr': 'লাইলাতুল কদর',
  'laylatul qadr': 'লাইলাতুল কদর',
  'virtues of the night of qadr': 'লাইলাতুল কদরের ফযীলত',
  "i'tikaf": 'ইতিকাফ',
  itikaf: 'ইতিকাফ',
  'retiring to a mosque for remembrance of allah': 'ইতিকাফ',
  'sales and trade': 'ক্রয়-বিক্রয় ও ব্যবসা',
  sales: 'ক্রয়-বিক্রয়',
  'business transactions': 'ব্যবসা-বাণিজ্য',
  transactions: 'লেনদেন ও ব্যবসা',
  loans: 'ঋণ ও কর্জ',
  'loans, payment of loans, freezing of property, bankruptcy':
    'ঋণ, পরিশোধ ও দেউলিয়াত্ব',
  oppressions: 'জুলুম ও অন্যায়',
  oppression: 'জুলুম ও অন্যায়',
  mazalim: 'জুলুম ও প্রতিকার',
  gifts: 'হেবা ও উপহার',
  gift: 'হেবা ও উপহার',
  witnesses: 'সাক্ষ্য ও প্রমাণ',
  witness: 'সাক্ষ্য',
  peacemaking: 'সন্ধি ও মীমাংসা',
  peace: 'সন্ধি ও মীমাংসা',
  'wills and testaments': 'ওসিয়ত',
  wills: 'ওসিয়ত',
  wasaaya: 'ওসিয়ত',
  jihad: 'জিহাদ ও সংগ্রাম',
  'jihad and expeditions': 'জিহাদ ও অভিযান',
  'fighting for the cause of allah': 'জিহাদ',
  'beginning of creation': 'সৃষ্টির সূচনা',
  creation: 'সৃষ্টির সূচনা',
  prophets: 'নবী-রাসূলগণ (আ.)',
  'stories of the prophets': 'নবীগণের কাহিনী',
  virtues: 'ফযীলত ও মর্যাদা',
  merits: 'ফযীলত ও মর্যাদা',
  'virtues and merits of the prophet and his companions':
    'নবী (সা.) ও সাহাবীদের মর্যাদা',
  'companions of the prophet': 'সাহাবায়ে কেরামের মর্যাদা',
  'military expeditions': 'গাযওয়া ও অভিযান (মাগাযী)',
  'military expeditions led by the prophet': 'রাসূলুল্লাহ (সা.)-এর অভিযানসমূহ',
  maghazi: 'মাগাযী (যুদ্ধাভিযান)',
  "prophetic commentary on the qur'an": 'তাফসীরুল কুরআন',
  'quranic commentary': 'তাফসীরুল কুরআন',
  tafsir: 'তাফসীরুল কুরআন',
  commentary: 'তাফসীর',
  "virtues of the qur'an": 'কুরআনের ফযীলত',
  'virtues of the quran': 'কুরআনের ফযীলত',
  marriage: 'বিবাহ (নিকাহ)',
  'wedlock, marriage': 'বিবাহ (নিকাহ)',
  wedlock: 'বিবাহ (নিকাহ)',
  nikah: 'বিবাহ (নিকাহ)',
  divorce: 'তালাক',
  talaq: 'তালাক',
  food: 'খাদ্য ও আহার',
  'food, meals': 'খাদ্য ও আহার',
  foods: 'খাদ্যসমূহ',
  meals: 'আহার ও আপ্যায়ন',
  drinks: 'পানীয়সমূহ',
  drink: 'পানীয়',
  aqiqah: 'আকীকাহ',
  "al-'aqiqah": 'আকীকাহ',
  'sacrifice on occasion of birth': 'আকীকাহ',
  sacrifices: 'কুরবানী (উদহিয়াহ)',
  sacrifice: 'কুরবানী',
  'al-adhahi': 'কুরবানী',
  'al-adha': 'কুরবানী',
  'hunting, slaughtering': 'শিকার ও যবেহ',
  'hunting and slaughtering': 'শিকার ও যবেহ',
  hunting: 'শিকার',
  slaughtering: 'যবেহ',
  patients: 'রোগী ও শুশ্রূষা',
  'visiting the sick': 'রোগী দর্শন',
  medicine: 'চিকিৎসা ও ঔষধ',
  dress: 'পোশাক ও সাজসজ্জা',
  clothing: 'পোশাক',
  'dress and adornment': 'পোশাক ও সাজসজ্জা',
  'good manners': 'আদব ও শিষ্টাচার',
  'good manners and form': 'আদব ও শিষ্টাচার',
  manners: 'আদব ও শিষ্টাচার',
  adab: 'আদব ও শিষ্টাচার',
  'al-adab': 'আদব ও শিষ্টাচার',
  'asking permission': 'অনুমতি গ্রহণ (ইসতিযান)',
  'seeking permission': 'অনুমতি গ্রহণ',
  invocations: 'দুআ ও যিকির',
  supplications: 'দুআ ও যিকির',
  supplication: 'দুআ',
  "du'a": 'দুআ ও যিকির',
  dua: 'দুআ ও যিকির',
  'heart-melting': 'রিকাক (হৃদয় কোমলকারী উপদেশ)',
  'to make the heart tender': 'রিকাক (হৃদয় কোমলকারী উপদেশ)',
  'ar-riqaq': 'রিকাক',
  riqaq: 'রিকাক',
  'divine will': 'তাকদীর (ভাগ্য)',
  'al-qadar': 'তাকদীর',
  qadar: 'তাকদীর',
  'oaths and vows': 'কসম ও মানত',
  oaths: 'কসম ও শপথ',
  vows: 'মানত',
  inheritance: 'মীরাস (উত্তরাধিকার)',
  'laws of inheritance': 'মীরাস (উত্তরাধিকার আইন)',
  'shares of inheritance': 'মীরাস ও ফারায়েয',
  "fara'id": 'ফারায়েয (উত্তরাধিকার)',
  "al-fara'id": 'ফারায়েয',
  punishments: 'হুদূদ (দণ্ডবিধি)',
  'limits and punishments set by allah': 'হুদূদ (শরয়ী দণ্ডবিধি)',
  'legal punishments': 'শরয়ী দণ্ডবিধি',
  hudud: 'হুদূদ',
  'blood money': 'দিয়াত (রক্তপণ)',
  diyat: 'দিয়াত (রক্তপণ)',
  'ad-diyat': 'দিয়াত (রক্তপণ)',
  dreams: 'স্বপ্ন ও তার ব্যাখ্যা',
  'interpretation of dreams': 'স্বপ্ন ও তার ব্যাখ্যা',
  afflictions: 'ফিতনাসমূহ',
  'afflictions and the end of the world': 'ফিতনা ও কিয়ামতের আলামত',
  fitan: 'ফিতনাসমূহ',
  tribulations: 'ফিতনা ও পরীক্ষা',
  judgments: 'বিচার ও শাসনব্যবস্থা (আহকাম)',
  ahkam: 'আহকাম (বিচারব্যবস্থা)',
  'office of the judge': 'বিচারকের বিধান',
  "holding fast to the qur'an and sunnah": 'কুরআন ও সুন্নাহ আঁকড়ে ধরা',
  'holding fast to the book and sunnah': 'কুরআন ও সুন্নাহ আঁকড়ে ধরা',
  tawheed: 'তাওহীদ (আল্লাহর একত্ববাদ)',
  tawhid: 'তাওহীদ (আল্লাহর একত্ববাদ)',
  'oneness of allah': 'তাওহীদ (আল্লাহর একত্ববাদ)',
  'oneness, uniqueness of allah': 'তাওহীদ (আল্লাহর একত্ববাদ)',
  'righteousness and kinship': 'সদাচরণ ও আত্মীয়তার সম্পর্ক',
  'righteousness and maintaining good relations with relatives':
    'সদাচরণ ও আত্মীয়তার সম্পর্ক',
  'virtue, enjoining good manners, and joining of the ties of kinship':
    'সদাচরণ, সুসম্পর্ক ও আত্মীয়তা',
  righteousness: 'সদাচরণ ও নেক আমল',
  zuhd: 'যুহদ (দুনিয়াবিমুখতা)',
  asceticism: 'যুহদ (দুনিয়াবিমুখতা)',
  'piety and softening of hearts': 'যুহদ ও হৃদয় কোমলতা',
  repentance: 'তাওবাহ',
  tawbah: 'তাওবাহ',
  paradise: 'জান্নাত',
  'description of paradise': 'জান্নাতের বিবরণ',
  'paradise, its description, its bounties and its inhabitants':
    'জান্নাত ও তার নেয়ামতসমূহ',
  hellfire: 'জাহান্নাম',
  'description of hellfire': 'জাহান্নামের বিবরণ',
  hell: 'জাহান্নাম',
  agriculture: 'কৃষিকাজ',
  'distribution of water': 'পানি ও সেচ ব্যবস্থা',
  'manumission of slaves': 'দাসমুক্তি',
  'virtues of madinah': 'মদীনার ফযীলত',
};

function normalizeSectionTitleForLookup(rawTitle: string): string {
  const withoutParens = rawTitle
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  return withoutParens
    .replace(/^(?:the\s+)?(?:book|chapters?)\s+(?:of|on)\s+(?:the\s+)?/i, '')
    .replace(/[:.]+$/, '')
    .trim();
}

/**
 * Localizes a `fawazahmed0/hadith-api@1` English section/chapter title to Bangla when `lang === 'bn'`,
 * falling back cleanly to `englishTitle` if no mapping matches.
 */
export function localizeHadithSectionTitle(
  collectionId: HadithCollectionId,
  sectionNumber: number,
  englishTitle: string,
  lang: Lang,
): string {
  if (lang !== 'bn' || englishTitle.trim().length === 0) {
    return englishTitle;
  }

  const exactOverride = HADITH_SECTION_OVERRIDES_BN[`${collectionId}:${sectionNumber}`];
  if (exactOverride) {
    return exactOverride;
  }

  const normalized = normalizeSectionTitleForLookup(englishTitle);
  if (normalized.length > 0 && HADITH_CHAPTER_TITLES_BN[normalized]) {
    return HADITH_CHAPTER_TITLES_BN[normalized];
  }

  const rawLower = englishTitle
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (rawLower.length > 0 && HADITH_CHAPTER_TITLES_BN[rawLower]) {
    return HADITH_CHAPTER_TITLES_BN[rawLower];
  }

  return englishTitle;
}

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
