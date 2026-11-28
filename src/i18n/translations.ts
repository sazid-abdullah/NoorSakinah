export type Lang = 'en' | 'bn';

const en = {
  appName: 'NoorSakinah',
  appTagline: 'Your serene companion for Quran, Hadith, and daily worship',
  tabToday: 'Today',
  tabQuran: 'Quran',
  tabHadith: 'Hadith',
  tabStudy: 'Study',
  tabSettings: 'Settings',
  themeLabel: 'Theme',
  themeLight: 'Cream Light',
  themeDark: 'Midnight Emerald',
  themeToggleAria: 'Toggle color theme',
  langLabel: 'Language',
  langEn: 'EN',
  langBn: 'বাং',
  langToggleAria: 'Switch language',
  scriptLabel: 'Arabic Script',
  scriptIndopak: 'Indo-Pak',
  scriptUthmani: 'Uthmani',
  todayDescription: 'Daily prayer times, verse of the day, and adhkar overview will appear here.',
  quranDescription: 'Browse surahs, read tafsir, and listen to recitations with offline support.',
  hadithDescription: 'Explore and read authenticated hadith collections and chapters.',
  studyDescription: 'Track your bookmarks, notes, and personal study progress.',
  settingsDescription: 'Manage theme, language, Arabic script, and optional sync preferences.',
  offlineReady: 'Offline ready',
  optionalSyncStatus: 'Sync is optional — works locally without signing in',
  brandLogoAlt: 'NoorSakinah emblem',
  primaryNavAria: 'Primary navigation',
  mobileNavAria: 'Bottom navigation',
  syncStatusLabel: 'Offline & Sync',
  quranSearchPlaceholder: 'Search surah by name or number...',
  quranSearchAria: 'Search surahs',
  quranSurahLabel: 'Surah',
  quranVersesCountLabel: 'verses',
  quranBackToSurahs: 'Back to Surahs',
  quranLoadingSurahs: 'Loading surahs...',
  quranLoadingVerses: 'Loading verses...',
  quranLoadError: 'Could not load Quran data. Please try again.',
  quranRetry: 'Retry',
  quranCachedBadge: 'Cached offline',
  quranBookmarkAdd: 'Bookmark',
  quranBookmarkRemove: 'Bookmarked',
  quranBookmarkAddAria: 'Add ayah bookmark',
  quranBookmarkRemoveAria: 'Remove ayah bookmark',
  quranBookmarksCountLabel: 'Bookmarks',
  quranContinueReading: 'Continue reading',
  quranOpenTafsir: 'Tafsir',
  quranNoSearchResults: 'No surahs match your search.',
} as const;

export type TranslationKey = keyof typeof en;

export const TRANSLATIONS: Record<Lang, Partial<Record<TranslationKey, string>>> & {
  en: Record<TranslationKey, string>;
} = {
  en,
  bn: {
    appName: 'নূরসাকিনাহ',
    appTagline: 'কুরআন, হাদিস ও দৈনন্দিন ইবাদতের প্রশান্ত সঙ্গী',
    tabToday: 'আজ',
    tabQuran: 'কুরআন',
    tabHadith: 'হাদিস',
    tabStudy: 'অধ্যয়ন',
    tabSettings: 'সেটিংস',
    themeLabel: 'থিম',
    themeLight: 'ক্রিম লাইট',
    themeDark: 'মিডনাইট এমারেল্ড',
    themeToggleAria: 'থিম পরিবর্তন করুন',
    langLabel: 'ভাষা',
    langEn: 'EN',
    langBn: 'বাং',
    langToggleAria: 'ভাষা পরিবর্তন করুন',
    scriptLabel: 'আরবি লিপি',
    scriptIndopak: 'ইন্দো-পাক',
    scriptUthmani: 'উসমানি',
    todayDescription: 'দৈনিক নামাজের সময়সূচি, আজকের আয়াত ও জিকিরের সারসংক্ষেপ এখানে প্রদর্শিত হবে।',
    quranDescription: 'অফলাইন সহায়তাসহ সূরা ব্রাউজ করুন, তাফসির পড়ুন এবং তিলাওয়াত শুনুন।',
    hadithDescription: 'প্রামাণিক হাদিস সংকলন ও অধ্যায়সমূহ অনুসন্ধান ও পাঠ করুন।',
    studyDescription: 'আপনার বুকমার্ক, নোট এবং ব্যক্তিগত অধ্যয়নের অগ্রগতি ট্র্যাক করুন।',
    settingsDescription: 'থিম, ভাষা, আরবি লিপি এবং ঐচ্ছিক সিঙ্ক পছন্দসমূহ পরিচালনা করুন।',
    offlineReady: 'অফলাইন ব্যবহারের জন্য প্রস্তুত',
    optionalSyncStatus: 'সিঙ্ক ঐচ্ছিক — লগইন ছাড়াই স্থানীয়ভাবে কাজ করে',
    brandLogoAlt: 'নূরসাকিনাহ প্রতীক',
    primaryNavAria: 'প্রধান নেভিগেশন',
    mobileNavAria: 'নিচের নেভিগেশন',
    syncStatusLabel: 'অফলাইন ও সিঙ্ক',
    quranSearchPlaceholder: 'নাম বা নম্বর দিয়ে সূরা খুঁজুন...',
    quranSearchAria: 'সূরা অনুসন্ধান',
    quranSurahLabel: 'সূরা',
    quranVersesCountLabel: 'আয়াত',
    quranBackToSurahs: 'সূরা তালিকায় ফিরুন',
    quranLoadingSurahs: 'সূরা তালিকা লোড হচ্ছে...',
    quranLoadingVerses: 'আয়াতসমূহ লোড হচ্ছে...',
    quranLoadError: 'কুরআনের তথ্য লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    quranRetry: 'আবার চেষ্টা করুন',
    quranCachedBadge: 'অফলাইনে সংরক্ষিত',
    quranBookmarkAdd: 'বুকমার্ক',
    quranBookmarkRemove: 'বুকমার্ককৃত',
    quranBookmarkAddAria: 'আয়াত বুকমার্ক করুন',
    quranBookmarkRemoveAria: 'আয়াত বুকমার্ক সরান',
    quranBookmarksCountLabel: 'বুকমার্ক',
    quranContinueReading: 'পড়া চালিয়ে যান',
    quranOpenTafsir: 'তাফসির',
    quranNoSearchResults: 'আপনার অনুসন্ধানের সাথে কোনো সূরা মেলেনি।',
  },
};

/**
 * Look up a localized string for `lang`, falling back to `en` when `bn` is missing or blank.
 */
export function t(
  lang: Lang,
  key: TranslationKey,
  dict: typeof TRANSLATIONS = TRANSLATIONS,
): string {
  if (lang === 'bn') {
    const localized = dict.bn[key];
    if (typeof localized === 'string' && localized.trim().length > 0) {
      return localized;
    }
  }
  const fallback = dict.en[key];
  return typeof fallback === 'string' && fallback.trim().length > 0 ? fallback : key;
}
