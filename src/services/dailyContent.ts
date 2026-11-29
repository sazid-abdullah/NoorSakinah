import { getLocalDateKey, isValidDateKey } from '../store/worshipTracker';

export const TASBIH_STORAGE_KEY = 'noorsakinah_tasbih_v1';

const MS_PER_DAY = 86_400_000;
const MIN_TASBIH_TARGET = 1;
const MAX_TASBIH_TARGET = 1000;

export interface DailyVerse {
  id: string;
  surah: number;
  ayah: number;
  surahNameEn: string;
  surahNameBn: string;
  arabic: string;
  textEn: string;
  textBn: string;
}

export const DAILY_VERSES: readonly DailyVerse[] = [
  {
    id: '2:152',
    surah: 2,
    ayah: 152,
    surahNameEn: 'Al-Baqarah',
    surahNameBn: 'আল-বাকারা',
    arabic: 'فَاذْكُرُونِي أَذْكُرْكُمْ وَاشْكُرُوا لِي وَلَا تَكْفُرُونِ',
    textEn:
      'So remember Me; I will remember you. And be grateful to Me and do not deny Me.',
    textBn:
      'অতএব তোমরা আমাকে স্মরণ করো, আমিও তোমাদেরকে স্মরণ করব। আর আমার কৃতজ্ঞতা প্রকাশ করো এবং আমার প্রতি অকৃতজ্ঞ হয়ো না।',
  },
  {
    id: '2:153',
    surah: 2,
    ayah: 153,
    surahNameEn: 'Al-Baqarah',
    surahNameBn: 'আল-বাকারা',
    arabic:
      'يَا أَيُّهَا الَّذِينَ آمَنُوا اسْتَعِينُوا بِالصَّبْرِ وَالصَّلَاةِ إِنَّ اللَّهَ مَعَ الصَّابِرِينَ',
    textEn:
      'O you who have believed, seek help through patience and prayer. Indeed, Allah is with the patient.',
    textBn:
      'হে মুমিনগণ! তোমরা ধৈর্য ও সালাতের মাধ্যমে সাহায্য প্রার্থনা করো। নিশ্চয়ই আল্লাহ ধৈর্যশীলদের সাথে আছেন।',
  },
  {
    id: '2:255',
    surah: 2,
    ayah: 255,
    surahNameEn: 'Al-Baqarah',
    surahNameBn: 'আল-বাকারা',
    arabic:
      'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ لَّهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ مَن ذَا الَّذِي يَشْفَعُ عِندَهُ إِلَّا بِإِذْنِهِ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ وَلَا يُحِيطُونَ بِشَيْءٍ مِّنْ عِلْمِهِ إِلَّا بِمَا شَاءَ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ وَلَا يَئُودُهُ حِفْظُهُمَا وَهُوَ الْعَلِيُّ الْعَظِيمُ',
    textEn:
      'Allah - there is no deity except Him, the Ever-Living, the Sustainer of existence. Neither drowsiness overtakes Him nor sleep. To Him belongs whatever is in the heavens and whatever is on the earth. Who is it that can intercede with Him except by His permission? He knows what is before them and what will be after them, and they encompass not a thing of His knowledge except for what He wills. His Kursi extends over the heavens and the earth, and their preservation tires Him not. And He is the Most High, the Most Great.',
    textBn:
      'আল্লাহ—তিনি ব্যতীত কোনো সত্য ইলাহ নেই; তিনি চিরঞ্জীব, সর্বসত্তার ধারক। তাঁকে তন্দ্রা ও নিদ্রা স্পর্শ করে না। আসমানসমূহ ও জমিনে যা কিছু আছে সব তাঁরই। কে আছে যে তাঁর অনুমতি ছাড়া তাঁর নিকট সুপারিশ করবে? তাদের সামনে ও পেছনে যা কিছু আছে তা সবই তিনি জানেন। আর তিনি যা ইচ্ছা করেন তা ব্যতীত তাঁর জ্ঞানের কোনো কিছুই তারা আয়ত্ত করতে পারে না। তাঁর কুরসি আসমানসমূহ ও জমিনকে পরিব্যাপ্ত করে আছে এবং এতদুভয়ের সংরক্ষণ তাঁকে ক্লান্ত করে না। আর তিনিই সর্বোচ্চ, মহান।',
  },
  {
    id: '2:286',
    surah: 2,
    ayah: 286,
    surahNameEn: 'Al-Baqarah',
    surahNameBn: 'আল-বাকারা',
    arabic:
      'لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا لَهَا مَا كَسَبَتْ وَعَلَيْهَا مَا اكْتَسَبَتْ رَبَّنَا لَا تُؤَاخِذْنَا إِن نَّسِينَا أَوْ أَخْطَأْنَا رَبَّنَا وَلَا تَحْمِلْ عَلَيْنَا إِصْرًا كَمَا حَمَلْتَهُ عَلَى الَّذِينَ مِن قَبْلِنَا رَبَّنَا وَلَا تُحَمِّلْنَا مَا لَا طَاقَةَ لَنَا بِهِ وَاعْفُ عَنَّا وَاغْفِرْ لَنَا وَارْحَمْنَا أَنتَ مَوْلَانَا فَانصُرْنَا عَلَى الْقَوْمِ الْكَافِرِينَ',
    textEn:
      'Allah does not charge a soul except with that within its capacity. It will have the consequence of what good it has gained, and it will bear the consequence of what evil it has earned. Our Lord, do not impose blame upon us if we have forgotten or erred. Our Lord, and lay not upon us a burden like that which You laid upon those before us. Our Lord, and burden us not with that which we have no ability to bear. And pardon us; and forgive us; and have mercy upon us. You are our protector, so give us victory over the disbelieving people.',
    textBn:
      'আল্লাহ কোনো সত্তাকে তার সাধ্যের অতিরিক্ত বোঝা চাপিয়ে দেন না। সে যা ভালো উপার্জন করে তা তারই জন্য, আর যা মন্দ উপার্জন করে তা তারই বিরুদ্ধে যায়। হে আমাদের রব! যদি আমরা ভুলে যাই কিংবা ভুল করি, তবে আমাদেরকে পাকড়াও করবেন না। হে আমাদের রব! আমাদের পূর্ববর্তীদের ওপর যেরূপ ভারী বোঝা অর্পণ করেছিলেন, আমাদের ওপর সেরূপ বোঝা অর্পণ করবেন না। হে আমাদের রব! আমাদের ওপর এমন বোঝা চাপিয়ে দেবেন না যা বহন করার শক্তি আমাদের নেই। আর আমাদেরকে ক্ষমা করুন, আমাদের পাপ মার্জনা করুন এবং আমাদের প্রতি দয়া করুন। আপনিই আমাদের অভিভাবক; অতএব কাফির সম্প্রদায়ের বিরুদ্ধে আমাদেরকে সাহায্য করুন।',
  },
  {
    id: '3:139',
    surah: 3,
    ayah: 139,
    surahNameEn: "Ali 'Imran",
    surahNameBn: 'আলে ইমরান',
    arabic: 'وَلَا تَهِنُوا وَلَا تَحْزَنُوا وَأَنتُمُ الْأَعْلَوْنَ إِن كُنتُم مُّؤْمِنِينَ',
    textEn:
      'So do not weaken and do not grieve, and you will be superior if you are true believers.',
    textBn:
      'আর তোমরা দুর্বল হয়ো না এবং দুঃখিত হয়ো না; তোমরাই বিজয়ী হবে, যদি তোমরা প্রকৃত মুমিন হও।',
  },
  {
    id: '3:159',
    surah: 3,
    ayah: 159,
    surahNameEn: "Ali 'Imran",
    surahNameBn: 'আলে ইমরান',
    arabic:
      'فَبِمَا رَحْمَةٍ مِّنَ اللَّهِ لِنتَ لَهُمْ وَلَوْ كُنتَ فَظًّا غَلِيظَ الْقَلْبِ لَانفَضُّوا مِنْ حَوْلِكَ فَاعْفُ عَنْهُمْ وَاسْتَغْفِرْ لَهُمْ وَشَاوِرْهُمْ فِي الْأَمْرِ فَإِذَا عَزَمْتَ فَتَوَكَّلْ عَلَى اللَّهِ إِنَّ اللَّهَ يُحِبُّ الْمُتَوَكِّلِينَ',
    textEn:
      'So by mercy from Allah, you were lenient with them. And if you had been rude in speech and harsh in heart, they would have disbanded from about you. So pardon them and ask forgiveness for them and consult them in the matter. And when you have decided, then rely upon Allah. Indeed, Allah loves those who rely upon Him.',
    textBn:
      'আল্লাহর রহমতেই আপনি তাদের প্রতি কোমল হয়েছেন; আর আপনি যদি রূঢ় ও কঠোর হৃদয়ের হতেন, তবে তারা আপনার চারপাশ থেকে সরে পড়ত। অতএব আপনি তাদেরকে ক্ষমা করুন, তাদের জন্য ক্ষমা প্রার্থনা করুন এবং কাজে-কর্মে তাদের সাথে পরামর্শ করুন। অতঃপর যখন আপনি সংকল্পবদ্ধ হন, তখন আল্লাহর ওপর তাওয়াক্কুল করুন। নিশ্চয়ই আল্লাহ তাওয়াক্কুলকারীদের ভালোবাসেন।',
  },
  {
    id: '13:28',
    surah: 13,
    ayah: 28,
    surahNameEn: "Ar-Ra'd",
    surahNameBn: 'আর-রাদ',
    arabic:
      'الَّذِينَ آمَنُوا وَتَطْمَئِنُّ قُلُوبُهُم بِذِكْرِ اللَّهِ أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ',
    textEn:
      'Those who have believed and whose hearts are assured by the remembrance of Allah. Unquestionably, by the remembrance of Allah hearts are assured.',
    textBn:
      'যারা ঈমান এনেছে এবং আল্লাহর স্মরণে যাদের অন্তর প্রশান্ত হয়। জেনে রাখো, আল্লাহর স্মরণেই অন্তরসমূহ প্রশান্ত হয়।',
  },
  {
    id: '16:97',
    surah: 16,
    ayah: 97,
    surahNameEn: 'An-Nahl',
    surahNameBn: 'আন-নাহল',
    arabic:
      'مَنْ عَمِلَ صَالِحًا مِّن ذَكَرٍ أَوْ أُنثَىٰ وَهُوَ مُؤْمِنٌ فَلَنُحْيِيَنَّهُ حَيَاةً طَيِّبَةً وَلَنَجْزِيَنَّهُمْ أَجْرَهُم بِأَحْسَنِ مَا كَانُوا يَعْمَلُونَ',
    textEn:
      'Whoever does righteousness, whether male or female, while he is a believer - We will surely cause him to live a good life, and We will surely give them their reward according to the best of what they used to do.',
    textBn:
      'মুমিন হয়ে পুরুষ ও নারীর মধ্য থেকে যে কেউ সৎকর্ম করবে, আমরা অবশ্যই তাকে পবিত্র জীবন দান করব এবং তারা যে উত্তম কাজ করত, অবশ্যই তাদেরকে তার চেয়েও শ্রেষ্ঠ প্রতিদান দেব।',
  },
  {
    id: '29:69',
    surah: 29,
    ayah: 69,
    surahNameEn: "Al-'Ankabut",
    surahNameBn: 'আল-আনকাবূত',
    arabic: 'وَالَّذِينَ جَاهَدُوا فِينَا لَنَهْدِيَنَّهُمْ سُبُلَنَا وَإِنَّ اللَّهَ لَمَعَ الْمُحْسِنِينَ',
    textEn:
      'And those who strive for Us - We will surely guide them to Our ways. And indeed, Allah is with the doers of good.',
    textBn:
      'আর যারা আমাদের পথে সর্বাত্মক প্রচেষ্টা চালায়, আমরা অবশ্যই তাদেরকে আমাদের পথসমূহের দিকে পরিচালিত করব। নিশ্চয়ই আল্লাহ সৎকর্মশীলদের সাথে আছেন।',
  },
  {
    id: '33:41',
    surah: 33,
    ayah: 41,
    surahNameEn: 'Al-Ahzab',
    surahNameBn: 'আল-আহযাব',
    arabic: 'يَا أَيُّهَا الَّذِينَ آمَنُوا اذْكُرُوا اللَّهَ ذِكْرًا كَثِيرًا',
    textEn: 'O you who have believed, remember Allah with much remembrance.',
    textBn: 'হে মুমিনগণ! তোমরা আল্লাহকে অধিক পরিমাণে স্মরণ করো।',
  },
  {
    id: '39:53',
    surah: 39,
    ayah: 53,
    surahNameEn: 'Az-Zumar',
    surahNameBn: 'আয-যুমার',
    arabic:
      'قُلْ يَا عِبَادِيَ الَّذِينَ أَسْرَفُوا عَلَىٰ أَنفُسِهِمْ لَا تَقْنَطُوا مِن رَّحْمَةِ اللَّهِ إِنَّ اللَّهَ يَغْفِرُ الذُّنُوبَ جَمِيعًا إِنَّهُ هُوَ الْغَفُورُ الرَّحِيمُ',
    textEn:
      'Say, "O My servants who have transgressed against themselves, do not despair of the mercy of Allah. Indeed, Allah forgives all sins. Indeed, it is He who is the Forgiving, the Merciful."',
    textBn:
      'বলুন, "হে আমার বান্দাগণ, যারা নিজেদের প্রতি অবিচার করেছ, তোমরা আল্লাহর রহমত থেকে নিরাশ হয়ো না। নিশ্চয়ই আল্লাহ সমস্ত গুনাহ ক্ষমা করে দেন। নিশ্চয়ই তিনি পরম ক্ষমাশীল, অসীম দয়ালু।"',
  },
  {
    id: '65:3',
    surah: 65,
    ayah: 3,
    surahNameEn: 'At-Talaq',
    surahNameBn: 'আত-তালাক',
    arabic:
      'وَيَرْزُقْهُ مِنْ حَيْثُ لَا يَحْتَسِبُ وَمَن يَتَوَكَّلْ عَلَى اللَّهِ فَهُوَ حَسْبُهُ إِنَّ اللَّهَ بَالِغُ أَمْرِهِ قَدْ جَعَلَ اللَّهُ لِكُلِّ شَيْءٍ قَدْرًا',
    textEn:
      'And will provide for him from where he does not expect. And whoever relies upon Allah - then He is sufficient for him. Indeed, Allah will accomplish His purpose. Allah has already set for everything a decreed extent.',
    textBn:
      'এবং তাকে এমন উৎস থেকে রিযিক দেবেন যা সে কল্পনাও করতে পারবে না। আর যে ব্যক্তি আল্লাহর ওপর তাওয়াক্কুল করে, তিনিই তার জন্য যথেষ্ট। নিশ্চয়ই আল্লাহ তাঁর কাজ সম্পূর্ণ করবেন; আল্লাহ প্রতিটি বিষয়ের জন্য একটি নির্দিষ্ট পরিমাণ নির্ধারণ করে রেখেছেন।',
  },
  {
    id: '94:5',
    surah: 94,
    ayah: 5,
    surahNameEn: 'Ash-Sharh',
    surahNameBn: 'আশ-শারহ',
    arabic: 'فَإِنَّ مَعَ الْعُسْرِ يُسْرًا',
    textEn: 'For indeed, with hardship will be ease.',
    textBn: 'নিশ্চয়ই কষ্টের সাথেই রয়েছে স্বস্তি।',
  },
  {
    id: '112:1',
    surah: 112,
    ayah: 1,
    surahNameEn: 'Al-Ikhlas',
    surahNameBn: 'আল-ইখলাস',
    arabic: 'قُلْ هُوَ اللَّهُ أَحَدٌ',
    textEn: 'Say, "He is Allah, One."',
    textBn: 'বলুন, তিনিই আল্লাহ, একক।',
  },
] as const;

function dateKeyToUtcDayNumber(dateKey: string): number {
  const [yearStr, monthStr, dayStr] = dateKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  utcDate.setUTCFullYear(year);
  return Math.floor(utcDate.getTime() / MS_PER_DAY);
}

/**
 * Deterministically selects a verse for the local calendar day with zero network calls.
 */
export function getVerseOfTheDay(date: Date = new Date()): DailyVerse {
  const safeDate =
    date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const dateKey = getLocalDateKey(safeDate);
  const dayNumber = dateKeyToUtcDayNumber(dateKey);
  const index =
    ((dayNumber % DAILY_VERSES.length) + DAILY_VERSES.length) %
    DAILY_VERSES.length;
  return DAILY_VERSES[index];
}

export type AdhkarCategory = 'morning' | 'evening' | 'after-salat';

export interface DhikrItem {
  id: string;
  category: AdhkarCategory;
  arabic: string;
  transliteration: string;
  textEn: string;
  textBn: string;
  referenceEn: string;
  referenceBn: string;
  targetCount: number;
}

const AYAT_AL_KURSI_AR =
  'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ لَّهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ مَن ذَا الَّذِي يَشْفَعُ عِندَهُ إِلَّا بِإِذْنِهِ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ وَلَا يُحِيطُونَ بِشَيْءٍ مِّنْ عِلْمِهِ إِلَّا بِمَا شَاءَ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ وَلَا يَئُودُهُ حِفْظُهُمَا وَهُوَ الْعَلِيُّ الْعَظِيمُ';
const AYAT_AL_KURSI_TRANSLIT =
  "Allahu la ilaha illa Huwal-Hayyul-Qayyum, la ta'khudhuhu sinatun wa la nawm, lahu ma fis-samawati wa ma fil-ard, man dhal-ladhi yashfa'u 'indahu illa bi-idhnih, ya'lamu ma bayna aydihim wa ma khalfahum, wa la yuhituna bishay'in min 'ilmihi illa bima sha'a, wasi'a kursiyyuhus-samawati wal-ard, wa la ya'uduhu hifdhuhuma wa Huwal-'Aliyyul-'Adhim.";
const AYAT_AL_KURSI_EN =
  'Allah - there is no deity except Him, the Ever-Living, the Sustainer of existence. Neither drowsiness overtakes Him nor sleep. To Him belongs whatever is in the heavens and whatever is on the earth. Who is it that can intercede with Him except by His permission? He knows what is before them and what will be after them, and they encompass not a thing of His knowledge except for what He wills. His Kursi extends over the heavens and the earth, and their preservation tires Him not. And He is the Most High, the Most Great.';
const AYAT_AL_KURSI_BN =
  'আল্লাহ—তিনি ব্যতীত কোনো সত্য ইলাহ নেই; তিনি চিরঞ্জীব, সর্বসত্তার ধারক। তাঁকে তন্দ্রা ও নিদ্রা স্পর্শ করে না। আসমানসমূহ ও জমিনে যা কিছু আছে সব তাঁরই। কে আছে যে তাঁর অনুমতি ছাড়া তাঁর নিকট সুপারিশ করবে? তাদের সামনে ও পেছনে যা কিছু আছে তা সবই তিনি জানেন। আর তিনি যা ইচ্ছা করেন তা ব্যতীত তাঁর জ্ঞানের কোনো কিছুই তারা আয়ত্ত করতে পারে না। তাঁর কুরসি আসমানসমূহ ও জমিনকে পরিব্যাপ্ত করে আছে এবং এতদুভয়ের সংরক্ষণ তাঁকে ক্লান্ত করে না। আর তিনিই সর্বোচ্চ, মহান।';

export const ADHKAR_ITEMS: readonly DhikrItem[] = [
  {
    id: 'morning-ayat-al-kursi',
    category: 'morning',
    arabic: AYAT_AL_KURSI_AR,
    transliteration: AYAT_AL_KURSI_TRANSLIT,
    textEn: AYAT_AL_KURSI_EN,
    textBn: AYAT_AL_KURSI_BN,
    referenceEn: 'Quran 2:255 (Hisnul Muslim)',
    referenceBn: 'সূরা আল-বাকারা ২:২৫৫ (হিসনুল মুসলিম)',
    targetCount: 1,
  },
  {
    id: 'morning-sayyidul-istighfar',
    category: 'morning',
    arabic:
      'اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَٰهَ إِلَّا أَنْتَ خَلَقْتَنِي وَأَنَا عَبْدُكَ وَأَنَا عَلَىٰ عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ وَأَبُوءُ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ',
    transliteration:
      "Allahumma Anta Rabbi la ilaha illa Anta, khalaqtani wa ana 'abduka, wa ana 'ala 'ahdika wa wa'dika mastata'tu, a'udhu bika min sharri ma sana'tu, abu'u laka bini'matika 'alayya, wa abu'u bidhanbi faghfir li fa'innahu la yaghfirudh-dhunuba illa Anta.",
    textEn:
      'O Allah, You are my Lord, none has the right to be worshipped except You. You created me and I am Your servant, and I abide to Your covenant and promise as best I can. I seek refuge in You from the evil of what I have done. I acknowledge Your favor upon me and I acknowledge my sin, so forgive me, for verily none can forgive sins except You.',
    textBn:
      'হে আল্লাহ! আপনি আমার রব, আপনি ছাড়া কোনো সত্য ইলাহ নেই। আপনি আমাকে সৃষ্টি করেছেন এবং আমি আপনার বান্দা। আমি সাধ্যমতো আপনার অঙ্গীকার ও প্রতিশ্রুতির ওপর অটল আছি। আমি যা করেছি তার অনিষ্ট থেকে আপনার আশ্রয় চাই। আমার ওপর আপনার অনুগ্রহের স্বীকৃতি দিচ্ছি এবং আমার গুনাহের কথাও স্বীকার করছি; অতএব আমাকে ক্ষমা করুন, কেননা আপনি ব্যতীত আর কেউ গুনাহ ক্ষমা করতে পারে না।',
    referenceEn: 'Sahih al-Bukhari 6306',
    referenceBn: 'সহীহ বুখারী ৬৩০৬',
    targetCount: 1,
  },
  {
    id: 'morning-subhanallahi-wa-bihamdihi',
    category: 'morning',
    arabic: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ',
    transliteration: 'SubhanAllahi wa bihamdihi',
    textEn: 'Glory be to Allah and praise Him.',
    textBn: 'আল্লাহ পবিত্র ও মহিমান্বিত এবং তাঁরই প্রশংসা।',
    referenceEn: 'Sahih al-Bukhari 6405, Sahih Muslim 2692',
    referenceBn: 'সহীহ বুখারী ৬৪০৫, সহীহ মুসলিম ২৬৯২',
    targetCount: 100,
  },
  {
    id: 'morning-asbahna-wa-asbahal-mulk',
    category: 'morning',
    arabic:
      'أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ وَالْحَمْدُ لِلَّهِ لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَىٰ كُلِّ شَيْءٍ قَدِيرٌ',
    transliteration:
      "Asbahna wa asbahal-mulku lillah, walhamdulillahi, la ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamdu wa Huwa 'ala kulli shay'in Qadir.",
    textEn:
      'We have reached the morning and at this very time all sovereignty belongs to Allah, and all praise is for Allah. None has the right to be worshipped except Allah alone, without partner; to Him belongs all sovereignty and praise, and He is over all things Omnipotent.',
    textBn:
      'আমরা সকালে উপনীত হয়েছি এবং সমগ্র রাজত্বও আল্লাহর জন্যই সকালে উপনীত হয়েছে, আর সকল প্রশংসা আল্লাহর জন্য। আল্লাহ ছাড়া কোনো সত্য ইলাহ নেই, তিনি একক, তাঁর কোনো শরীক নেই; রাজত্ব তাঁরই এবং সকল প্রশংসা তাঁরই, আর তিনি সর্ববিষয়ে সর্বশক্তিমান।',
    referenceEn: 'Sahih Muslim 2723',
    referenceBn: 'সহীহ মুসলিম ২৭২৩',
    targetCount: 1,
  },
  {
    id: 'evening-ayat-al-kursi',
    category: 'evening',
    arabic: AYAT_AL_KURSI_AR,
    transliteration: AYAT_AL_KURSI_TRANSLIT,
    textEn: AYAT_AL_KURSI_EN,
    textBn: AYAT_AL_KURSI_BN,
    referenceEn: 'Quran 2:255 (Hisnul Muslim)',
    referenceBn: 'সূরা আল-বাকারা ২:২৫৫ (হিসনুল মুসলিম)',
    targetCount: 1,
  },
  {
    id: 'evening-amsayna-wa-amsal-mulk',
    category: 'evening',
    arabic:
      'أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ وَالْحَمْدُ لِلَّهِ لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَىٰ كُلِّ شَيْءٍ قَدِيرٌ',
    transliteration:
      "Amsayna wa amsal-mulku lillah, walhamdulillahi, la ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamdu wa Huwa 'ala kulli shay'in Qadir.",
    textEn:
      'We have reached the evening and at this very time all sovereignty belongs to Allah, and all praise is for Allah. None has the right to be worshipped except Allah alone, without partner; to Him belongs all sovereignty and praise, and He is over all things Omnipotent.',
    textBn:
      'আমরা সন্ধ্যায় উপনীত হয়েছি এবং সমগ্র রাজত্বও আল্লাহর জন্যই সন্ধ্যায় উপনীত হয়েছে, আর সকল প্রশংসা আল্লাহর জন্য। আল্লাহ ছাড়া কোনো সত্য ইলাহ নেই, তিনি একক, তাঁর কোনো শরীক নেই; রাজত্ব তাঁরই এবং সকল প্রশংসা তাঁরই, আর তিনি সর্ববিষয়ে সর্বশক্তিমান।',
    referenceEn: 'Sahih Muslim 2723',
    referenceBn: 'সহীহ মুসলিম ২৭২৩',
    targetCount: 1,
  },
  {
    id: 'evening-audhu-bi-kalimatillah',
    category: 'evening',
    arabic: 'أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ',
    transliteration: "A'udhu bi kalimatillahit-tammati min sharri ma khalaq",
    textEn:
      'I seek refuge in the perfect words of Allah from the evil of what He has created.',
    textBn:
      'আল্লাহর পরিপূর্ণ বাণীসমূহের মাধ্যমে তাঁর সৃষ্ট সকল কিছুর অনিষ্ট থেকে আশ্রয় প্রার্থনা করছি।',
    referenceEn: 'Sahih Muslim 2709',
    referenceBn: 'সহীহ মুসলিম ২৭০৯',
    targetCount: 3,
  },
  {
    id: 'evening-allahumma-bika-amsayna',
    category: 'evening',
    arabic:
      'اللَّهُمَّ بِكَ أَمْسَيْنَا وَبِكَ أَصْبَحْنَا وَبِكَ نَحْيَا وَبِكَ نَمُوتُ وَإِلَيْكَ الْمَصِيرُ',
    transliteration:
      'Allahumma bika amsayna, wa bika asbahna, wa bika nahya, wa bika namutu, wa ilaykal-masir.',
    textEn:
      'O Allah, by Your leave we have reached the evening and by Your leave we have reached the morning, by Your leave we live and die, and unto You is our return.',
    textBn:
      'হে আল্লাহ! আপনার অনুগ্রহে আমরা সন্ধ্যায় উপনীত হয়েছি, আপনারই অনুগ্রহে আমরা সকালে উপনীত হই, আপনারই ইচ্ছায় আমরা জীবিত থাকি ও মৃত্যুবরণ করি এবং আপনারই নিকট আমাদের প্রত্যাবর্তন।',
    referenceEn: "Jami' at-Tirmidhi 3391",
    referenceBn: 'জামে তিরমিযী ৩৩৯১',
    targetCount: 1,
  },
  {
    id: 'after-salat-astaghfirullah',
    category: 'after-salat',
    arabic: 'أَسْتَغْفِرُ اللَّهَ',
    transliteration: 'Astaghfirullah',
    textEn: 'I seek the forgiveness of Allah.',
    textBn: 'আমি আল্লাহর নিকট ক্ষমা প্রার্থনা করছি।',
    referenceEn: 'Sahih Muslim 591',
    referenceBn: 'সহীহ মুসলিম ৫৯১',
    targetCount: 3,
  },
  {
    id: 'after-salat-antas-salam',
    category: 'after-salat',
    arabic:
      'اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ',
    transliteration:
      'Allahumma Antas-Salamu wa minkas-salamu, tabarakta ya Dhal-Jalali wal-Ikram.',
    textEn:
      'O Allah, You are Peace and from You comes peace. Blessed are You, O Possessor of Majesty and Honor.',
    textBn:
      'হে আল্লাহ! আপনিই শান্তিময় এবং আপনার নিকট থেকেই শান্তি আসে। হে মহিমাময় ও সম্মানিত, আপনি বরকতময়।',
    referenceEn: 'Sahih Muslim 591',
    referenceBn: 'সহীহ মুসলিম ৫৯১',
    targetCount: 1,
  },
  {
    id: 'after-salat-subhanallah',
    category: 'after-salat',
    arabic: 'سُبْحَانَ اللَّهِ',
    transliteration: 'SubhanAllah',
    textEn: 'Glory be to Allah.',
    textBn: 'আল্লাহ পবিত্র ও মহিমান্বিত।',
    referenceEn: 'Sahih Muslim 597',
    referenceBn: 'সহীহ মুসলিম ৫৯৭',
    targetCount: 33,
  },
  {
    id: 'after-salat-alhamdulillah',
    category: 'after-salat',
    arabic: 'الْحَمْدُ لِلَّهِ',
    transliteration: 'Alhamdulillah',
    textEn: 'All praise is due to Allah.',
    textBn: 'সকল প্রশংসা আল্লাহর জন্য।',
    referenceEn: 'Sahih Muslim 597',
    referenceBn: 'সহীহ মুসলিম ৫৯৭',
    targetCount: 33,
  },
  {
    id: 'after-salat-allahuakbar',
    category: 'after-salat',
    arabic: 'اللَّهُ أَكْبَرُ',
    transliteration: 'Allahu Akbar',
    textEn: 'Allah is the Greatest.',
    textBn: 'আল্লাহ সর্বশ্রেষ্ঠ।',
    referenceEn: 'Sahih Muslim 597',
    referenceBn: 'সহীহ মুসলিম ৫৯৭',
    targetCount: 33,
  },
  {
    id: 'after-salat-ayat-al-kursi',
    category: 'after-salat',
    arabic: AYAT_AL_KURSI_AR,
    transliteration: AYAT_AL_KURSI_TRANSLIT,
    textEn: AYAT_AL_KURSI_EN,
    textBn: AYAT_AL_KURSI_BN,
    referenceEn: "Sunan an-Nasa'i al-Kubra 9928 (Quran 2:255)",
    referenceBn: 'সুনানে নাসাঈ কুবরা ৯৯২৮ (সূরা ২:২৫৫)',
    targetCount: 1,
  },
] as const;

/**
 * Returns the curated authentic adhkar items belonging to a specific daily category.
 */
export function getAdhkarByCategory(
  category: AdhkarCategory,
): readonly DhikrItem[] {
  return ADHKAR_ITEMS.filter((item) => item.category === category);
}

export type TasbihPresetId =
  | 'subhanallah'
  | 'alhamdulillah'
  | 'allahuakbar'
  | 'astaghfirullah'
  | 'tahlil'
  | 'salawat';

export interface TasbihPreset {
  id: TasbihPresetId;
  arabic: string;
  labelEn: string;
  labelBn: string;
  defaultTarget: number;
}

export const TASBIH_PRESETS: readonly TasbihPreset[] = [
  {
    id: 'subhanallah',
    arabic: 'سُبْحَانَ اللَّهِ',
    labelEn: 'SubhanAllah',
    labelBn: 'সুবহানাল্লাহ',
    defaultTarget: 33,
  },
  {
    id: 'alhamdulillah',
    arabic: 'الْحَمْدُ لِلَّهِ',
    labelEn: 'Alhamdulillah',
    labelBn: 'আলহামদুলিল্লাহ',
    defaultTarget: 33,
  },
  {
    id: 'allahuakbar',
    arabic: 'اللَّهُ أَكْبَرُ',
    labelEn: 'Allahu Akbar',
    labelBn: 'আল্লাহু আকবার',
    defaultTarget: 34,
  },
  {
    id: 'astaghfirullah',
    arabic: 'أَسْتَغْفِرُ اللَّهَ',
    labelEn: 'Astaghfirullah',
    labelBn: 'আস্তাগফিরুল্লাহ',
    defaultTarget: 100,
  },
  {
    id: 'tahlil',
    arabic: 'لَا إِلَٰهَ إِلَّا اللَّهُ',
    labelEn: 'La ilaha illallah',
    labelBn: 'লা ইলাহা ইল্লাল্লাহ',
    defaultTarget: 100,
  },
  {
    id: 'salawat',
    arabic: 'اللَّهُمَّ صَلِّ عَلَىٰ مُحَمَّدٍ',
    labelEn: "Allahumma salli 'ala Muhammad",
    labelBn: 'আল্লাহুম্মা সাল্লি আলা মুহাম্মাদ',
    defaultTarget: 100,
  },
] as const;

export interface TasbihState {
  dateKey: string;
  activePresetId: TasbihPresetId;
  count: number;
  target: number;
  totalToday: number;
  adhkarProgress: Record<string, number>;
}

const DEFAULT_PRESET = TASBIH_PRESETS[0];

function resolveTodayKey(todayKey?: string): string {
  if (typeof todayKey === 'string' && isValidDateKey(todayKey)) {
    return todayKey;
  }
  return getLocalDateKey();
}

function findPreset(presetId: unknown): TasbihPreset {
  if (typeof presetId === 'string') {
    const match = TASBIH_PRESETS.find((preset) => preset.id === presetId);
    if (match) {
      return match;
    }
  }
  return DEFAULT_PRESET;
}

function clampTarget(target: unknown, fallback: number): number {
  if (typeof target !== 'number' || !Number.isFinite(target)) {
    return fallback;
  }
  return Math.min(
    MAX_TASBIH_TARGET,
    Math.max(MIN_TASBIH_TARGET, Math.floor(target)),
  );
}

function sanitizeNonNegativeInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.floor(value);
}

function sanitizeAdhkarProgress(raw: unknown): Record<string, number> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {};
  }
  const progress: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (
      !key ||
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype'
    ) {
      continue;
    }
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      progress[key] = Math.floor(value);
    }
  }
  return progress;
}

/**
 * Creates a clean initial Tasbih & Adhkar state for the given local date key.
 */
export function createDefaultTasbihState(todayKey?: string): TasbihState {
  return {
    dateKey: resolveTodayKey(todayKey),
    activePresetId: DEFAULT_PRESET.id,
    count: 0,
    target: DEFAULT_PRESET.defaultTarget,
    totalToday: 0,
    adhkarProgress: {},
  };
}

/**
 * Sanitizes untrusted Tasbih state and resets daily counts on date rollover while preserving preset/target.
 */
export function sanitizeTasbihState(
  raw: unknown,
  todayKey?: string,
): TasbihState {
  const resolvedTodayKey = resolveTodayKey(todayKey);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return createDefaultTasbihState(resolvedTodayKey);
  }

  const candidate = raw as Record<string, unknown>;
  const preset = findPreset(candidate.activePresetId);
  const target = clampTarget(candidate.target, preset.defaultTarget);
  const storedDateKey =
    typeof candidate.dateKey === 'string' && isValidDateKey(candidate.dateKey)
      ? candidate.dateKey
      : null;

  if (storedDateKey !== resolvedTodayKey) {
    return {
      dateKey: resolvedTodayKey,
      activePresetId: preset.id,
      count: 0,
      target,
      totalToday: 0,
      adhkarProgress: {},
    };
  }

  return {
    dateKey: resolvedTodayKey,
    activePresetId: preset.id,
    count: sanitizeNonNegativeInt(candidate.count),
    target,
    totalToday: sanitizeNonNegativeInt(candidate.totalToday),
    adhkarProgress: sanitizeAdhkarProgress(candidate.adhkarProgress),
  };
}

/**
 * Loads Tasbih state from `localStorage`, applying day-rollover normalization and falling back safely.
 */
export function loadTasbihState(todayKey?: string): TasbihState {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      return createDefaultTasbihState(todayKey);
    }
    const stored = storage.getItem(TASBIH_STORAGE_KEY);
    if (!stored) {
      return createDefaultTasbihState(todayKey);
    }
    return sanitizeTasbihState(JSON.parse(stored), todayKey);
  } catch {
    return createDefaultTasbihState(todayKey);
  }
}

/**
 * Persists sanitized Tasbih state to `localStorage`, ignoring storage quota or security errors.
 */
export function saveTasbihState(state: TasbihState): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      return;
    }
    const safeState = sanitizeTasbihState(state, state?.dateKey);
    storage.setItem(TASBIH_STORAGE_KEY, JSON.stringify(safeState));
  } catch {
    // Ignore storage quota / privacy mode / unavailable localStorage errors.
  }
}

/**
 * Increments the active tasbih counter and total daily dhikr count by 1 after day-rollover normalization.
 */
export function incrementTasbih(
  state: TasbihState,
  todayKey?: string,
): TasbihState {
  const base = sanitizeTasbihState(state, todayKey);
  return {
    ...base,
    count: base.count + 1,
    totalToday: base.totalToday + 1,
  };
}

/**
 * Resets the active tasbih counter to 0 while preserving `totalToday`.
 */
export function resetTasbihCount(
  state: TasbihState,
  todayKey?: string,
): TasbihState {
  const base = sanitizeTasbihState(state, todayKey);
  return {
    ...base,
    count: 0,
  };
}

/**
 * Switches the active tasbih preset, resets `count` to 0, updates `target` to the preset default, and keeps `totalToday`.
 */
export function selectTasbihPreset(
  state: TasbihState,
  presetId: TasbihPresetId,
  todayKey?: string,
): TasbihState {
  const base = sanitizeTasbihState(state, todayKey);
  const preset = findPreset(presetId);
  return {
    ...base,
    activePresetId: preset.id,
    target: preset.defaultTarget,
    count: 0,
  };
}

/**
 * Updates the active tasbih target clamped to an integer in `1..1000`.
 */
export function setTasbihTarget(
  state: TasbihState,
  target: number,
  todayKey?: string,
): TasbihState {
  const base = sanitizeTasbihState(state, todayKey);
  return {
    ...base,
    target: clampTarget(target, base.target),
  };
}

/**
 * Increments a daily dhikr item's progress up to `maxCount`, adding to `totalToday` only when incremented.
 */
export function incrementDhikrProgress(
  state: TasbihState,
  dhikrId: string,
  maxCount: number,
  todayKey?: string,
): TasbihState {
  const base = sanitizeTasbihState(state, todayKey);
  if (
    typeof dhikrId !== 'string' ||
    !dhikrId ||
    dhikrId === '__proto__' ||
    dhikrId === 'constructor' ||
    dhikrId === 'prototype' ||
    typeof maxCount !== 'number' ||
    !Number.isFinite(maxCount)
  ) {
    return base;
  }

  const cap = Math.floor(maxCount);
  if (cap <= 0) {
    return base;
  }

  const current = base.adhkarProgress[dhikrId] ?? 0;
  if (current >= cap) {
    return base;
  }

  return {
    ...base,
    totalToday: base.totalToday + 1,
    adhkarProgress: {
      ...base.adhkarProgress,
      [dhikrId]: current + 1,
    },
  };
}

/**
 * Resets a single daily dhikr item's progress back to 0.
 */
export function resetDhikrProgress(
  state: TasbihState,
  dhikrId: string,
  todayKey?: string,
): TasbihState {
  const base = sanitizeTasbihState(state, todayKey);
  if (
    typeof dhikrId !== 'string' ||
    !dhikrId ||
    dhikrId === '__proto__' ||
    dhikrId === 'constructor' ||
    dhikrId === 'prototype'
  ) {
    return base;
  }

  return {
    ...base,
    adhkarProgress: {
      ...base.adhkarProgress,
      [dhikrId]: 0,
    },
  };
}
