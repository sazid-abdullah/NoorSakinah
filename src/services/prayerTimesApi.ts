import type { Lang } from '../i18n/translations';
import {
  SALAT_NAMES,
  type SalatName,
  getLocalDateKey,
  isValidDateKey,
} from '../store/worshipTracker';
import { PACK_CHECKSUM_MANIFEST, stripHtmlToSafeText } from './contentRegistry';
import { getPack, saveVerifiedPack } from './offlineDb';
import type { ApiClientOptions, FetchResult } from './quranApi';

export type { ApiClientOptions, FetchResult };

export const ALADHAN_API_BASE = 'https://api.aladhan.com/v1';
export const PRAYER_PREFS_STORAGE_KEY = 'noorsakinah_prayer_prefs_v1';

/**
 * Juristic method for Asr prayer: `1` = Hanafi (default), `0` = Shafi / Standard.
 */
export type PrayerSchool = 0 | 1;

export interface PrayerCityPreset {
  readonly id: string;
  readonly city: string;
  readonly country: string;
  readonly labelEn: string;
  readonly labelBn: string;
}

export const BANGLADESH_CITY_PRESETS: readonly PrayerCityPreset[] = [
  {
    id: 'dhaka',
    city: 'Dhaka',
    country: 'Bangladesh',
    labelEn: 'Dhaka',
    labelBn: 'ঢাকা',
  },
  {
    id: 'chattogram',
    city: 'Chattogram',
    country: 'Bangladesh',
    labelEn: 'Chattogram',
    labelBn: 'চট্টগ্রাম',
  },
  {
    id: 'sylhet',
    city: 'Sylhet',
    country: 'Bangladesh',
    labelEn: 'Sylhet',
    labelBn: 'সিলেট',
  },
  {
    id: 'rajshahi',
    city: 'Rajshahi',
    country: 'Bangladesh',
    labelEn: 'Rajshahi',
    labelBn: 'রাজশাহী',
  },
  {
    id: 'khulna',
    city: 'Khulna',
    country: 'Bangladesh',
    labelEn: 'Khulna',
    labelBn: 'খুলনা',
  },
  {
    id: 'barishal',
    city: 'Barishal',
    country: 'Bangladesh',
    labelEn: 'Barishal',
    labelBn: 'বরিশাল',
  },
  {
    id: 'rangpur',
    city: 'Rangpur',
    country: 'Bangladesh',
    labelEn: 'Rangpur',
    labelBn: 'রংপুর',
  },
  {
    id: 'mymensingh',
    city: 'Mymensingh',
    country: 'Bangladesh',
    labelEn: 'Mymensingh',
    labelBn: 'ময়মনসিংহ',
  },
] as const;

export interface PrayerLocationPrefs {
  city: string;
  country: string;
  method: number;
  school: PrayerSchool;
}

export const DEFAULT_PRAYER_PREFS: PrayerLocationPrefs = {
  city: 'Dhaka',
  country: 'Bangladesh',
  method: 1,
  school: 1,
};

export interface DailyPrayerTimings {
  fajr: string;
  sunrise: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
}

export interface HijriDateSummary {
  day: string;
  monthEn: string;
  monthAr: string;
  year: string;
}

export interface DailyPrayerSchedule {
  dateKey: string;
  readableDate: string;
  hijri: HijriDateSummary;
  timings: DailyPrayerTimings;
  timezone: string;
}

export interface NextPrayerInfo {
  prayer: SalatName;
  time24: string;
  minutesRemaining: number;
  isTomorrow: boolean;
}

interface RawAlAdhanDay {
  timings?: Record<string, unknown>;
  date?: {
    readable?: unknown;
    gregorian?: {
      date?: unknown;
    };
    hijri?: {
      day?: unknown;
      year?: unknown;
      month?: {
        en?: unknown;
        ar?: unknown;
      };
    };
  };
  meta?: {
    timezone?: unknown;
  };
}

const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;
const MINUTES_PER_DAY = 24 * 60;

function toBanglaDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => BANGLA_DIGITS[Number(digit)] ?? digit);
}

function toPackSlug(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'unknown';
}

/**
 * Normalizes untrusted prayer preference payloads into valid location/calculation defaults.
 */
export function sanitizePrayerPrefs(raw: unknown): PrayerLocationPrefs {
  if (typeof raw !== 'object' || raw === null) {
    return { ...DEFAULT_PRAYER_PREFS };
  }

  const candidate = raw as Record<string, unknown>;

  const rawCity =
    typeof candidate.city === 'string' ? stripHtmlToSafeText(candidate.city) : '';
  const city = rawCity.length > 0 ? rawCity : DEFAULT_PRAYER_PREFS.city;

  const rawCountry =
    typeof candidate.country === 'string'
      ? stripHtmlToSafeText(candidate.country)
      : '';
  const country = rawCountry.length > 0 ? rawCountry : DEFAULT_PRAYER_PREFS.country;

  const method =
    typeof candidate.method === 'number' &&
    Number.isInteger(candidate.method) &&
    candidate.method >= 0 &&
    candidate.method <= 99
      ? candidate.method
      : DEFAULT_PRAYER_PREFS.method;

  const school: PrayerSchool = candidate.school === 0 ? 0 : 1;

  return {
    city,
    country,
    method,
    school,
  };
}

/**
 * Loads saved prayer location preferences from `localStorage`, falling back to defaults.
 */
export function loadPrayerPrefs(): PrayerLocationPrefs {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      return { ...DEFAULT_PRAYER_PREFS };
    }
    const stored = storage.getItem(PRAYER_PREFS_STORAGE_KEY);
    if (!stored) {
      return { ...DEFAULT_PRAYER_PREFS };
    }
    return sanitizePrayerPrefs(JSON.parse(stored));
  } catch {
    return { ...DEFAULT_PRAYER_PREFS };
  }
}

/**
 * Persists sanitized prayer location preferences to `localStorage`, ignoring storage errors.
 */
export function savePrayerPrefs(prefs: PrayerLocationPrefs): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      return;
    }
    storage.setItem(
      PRAYER_PREFS_STORAGE_KEY,
      JSON.stringify(sanitizePrayerPrefs(prefs)),
    );
  } catch {
    // Ignore storage quota / privacy mode / unavailable localStorage errors.
  }
}

/**
 * Ensures `year` is an integer in `1970..2100` and `month` is an integer in `1..12`.
 */
export function assertValidYearMonth(year: number, month: number): void {
  if (!Number.isInteger(year) || year < 1970 || year > 2100) {
    throw new RangeError(
      `Invalid year: ${year}. Expected an integer between 1970 and 2100.`,
    );
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError(
      `Invalid month: ${month}. Expected an integer between 1 and 12.`,
    );
  }
}

/**
 * Builds the AlAdhan `calendarByCity` URL for a given month and location preferences.
 */
export function buildMonthlyPrayerCalendarUrl(
  year: number,
  month: number,
  prefs: PrayerLocationPrefs = DEFAULT_PRAYER_PREFS,
): string {
  assertValidYearMonth(year, month);
  const safePrefs = sanitizePrayerPrefs(prefs);
  return `${ALADHAN_API_BASE}/calendarByCity/${year}/${month}?city=${encodeURIComponent(safePrefs.city)}&country=${encodeURIComponent(safePrefs.country)}&method=${safePrefs.method}&school=${safePrefs.school}`;
}

/**
 * Builds the deterministic IndexedDB pack id for a monthly prayer calendar.
 */
export function buildMonthlyPrayerPackId(
  year: number,
  month: number,
  prefs: PrayerLocationPrefs = DEFAULT_PRAYER_PREFS,
): string {
  assertValidYearMonth(year, month);
  const safePrefs = sanitizePrayerPrefs(prefs);
  const monthPadded = String(month).padStart(2, '0');
  return `prayer-${toPackSlug(safePrefs.city)}-${toPackSlug(safePrefs.country)}-m${safePrefs.method}-s${safePrefs.school}-${year}-${monthPadded}-v1`;
}

/**
 * Extracts and validates a 24-hour `"HH:MM"` string from AlAdhan timing values like `"04:47 (+06)"`.
 */
export function normalizeTiming(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error(`Invalid prayer timing: expected string, received ${typeof raw}.`);
  }

  const match = /^\s*(\d{1,2}):(\d{2})(?::\d{2})?(?:\s+.*)?$/.exec(raw);
  if (!match) {
    throw new Error(`Invalid prayer timing format: "${raw}".`);
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isInteger(hours) ||
    hours < 0 ||
    hours > 23 ||
    !Number.isInteger(minutes) ||
    minutes < 0 ||
    minutes > 59
  ) {
    throw new Error(`Invalid prayer timing out of range: "${raw}".`);
  }

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function parseGregorianDateToKey(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('Invalid AlAdhan payload: missing date.gregorian.date string.');
  }

  const match = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(raw.trim());
  if (!match) {
    throw new Error(`Invalid AlAdhan gregorian date format: "${raw}".`);
  }

  const day = match[1].padStart(2, '0');
  const month = match[2].padStart(2, '0');
  const year = match[3];
  const dateKey = `${year}-${month}-${day}`;

  if (!isValidDateKey(dateKey)) {
    throw new Error(`Invalid calendar date in AlAdhan payload: "${raw}".`);
  }

  return dateKey;
}

function parseMonthlyPrayerCalendar(raw: string): DailyPrayerSchedule[] {
  const parsed = JSON.parse(raw) as {
    data?: unknown;
  };

  if (!Array.isArray(parsed?.data) || parsed.data.length === 0) {
    throw new Error(
      'Invalid AlAdhan monthly payload: expected non-empty data array.',
    );
  }

  return parsed.data.map((item) => {
    if (!item || typeof item !== 'object') {
      throw new Error('Invalid AlAdhan day entry: expected object.');
    }

    const dayEntry = item as RawAlAdhanDay;
    const rawTimings = dayEntry.timings;
    if (!rawTimings || typeof rawTimings !== 'object') {
      throw new Error('Invalid AlAdhan day entry: missing timings object.');
    }

    const dateKey = parseGregorianDateToKey(dayEntry.date?.gregorian?.date);
    const readableDate = stripHtmlToSafeText(String(dayEntry.date?.readable ?? ''));

    const hijriRaw = dayEntry.date?.hijri;
    const hijri: HijriDateSummary = {
      day: stripHtmlToSafeText(String(hijriRaw?.day ?? '')),
      monthEn: stripHtmlToSafeText(String(hijriRaw?.month?.en ?? '')),
      monthAr: stripHtmlToSafeText(String(hijriRaw?.month?.ar ?? '')),
      year: stripHtmlToSafeText(String(hijriRaw?.year ?? '')),
    };

    const timings: DailyPrayerTimings = {
      fajr: normalizeTiming(rawTimings.Fajr ?? rawTimings.fajr),
      sunrise: normalizeTiming(rawTimings.Sunrise ?? rawTimings.sunrise),
      dhuhr: normalizeTiming(rawTimings.Dhuhr ?? rawTimings.dhuhr),
      asr: normalizeTiming(rawTimings.Asr ?? rawTimings.asr),
      maghrib: normalizeTiming(rawTimings.Maghrib ?? rawTimings.maghrib),
      isha: normalizeTiming(rawTimings.Isha ?? rawTimings.isha),
    };

    const timezone = stripHtmlToSafeText(String(dayEntry.meta?.timezone ?? ''));

    return {
      dateKey,
      readableDate,
      hijri,
      timings,
      timezone,
    };
  });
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

/**
 * Fetches a full month of AlAdhan prayer schedules cache-first via IndexedDB (`kind: 'prayer'`).
 */
export async function fetchMonthlyPrayerTimes(
  year: number,
  month: number,
  prefs: PrayerLocationPrefs = DEFAULT_PRAYER_PREFS,
  options?: ApiClientOptions,
): Promise<FetchResult<DailyPrayerSchedule[]>> {
  assertValidYearMonth(year, month);
  const safePrefs = sanitizePrayerPrefs(prefs);
  const packId = buildMonthlyPrayerPackId(year, month, safePrefs);

  if (!options?.forceRefresh) {
    const cached = await getPack<DailyPrayerSchedule[]>(packId);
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
    buildMonthlyPrayerCalendarUrl(year, month, safePrefs),
    options?.fetchImpl,
  );

  const saved = await saveVerifiedPack<DailyPrayerSchedule[]>({
    id: packId,
    kind: 'prayer',
    lang: 'multi',
    version: '1',
    rawPayload,
    expectedSha256: resolveExpectedSha256(
      packId,
      options,
      options?.expectedSha256,
    ),
    parse: parseMonthlyPrayerCalendar,
  });

  return {
    data: saved.data,
    fromCache: false,
    packId,
    sha256: saved.sha256,
  };
}

/**
 * Resolves a single day's prayer schedule using the cached monthly prayer pack.
 */
export async function fetchDailyPrayerTimes(
  date: Date,
  prefs: PrayerLocationPrefs = DEFAULT_PRAYER_PREFS,
  options?: ApiClientOptions,
): Promise<FetchResult<DailyPrayerSchedule>> {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new RangeError('Invalid Date provided to fetchDailyPrayerTimes.');
  }

  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const monthly = await fetchMonthlyPrayerTimes(year, month, prefs, options);

  const targetDateKey = getLocalDateKey(date);
  const daySchedule =
    monthly.data.find((entry) => entry.dateKey === targetDateKey) ??
    monthly.data[date.getDate() - 1];

  if (!daySchedule) {
    throw new Error(`Prayer schedule not found for ${targetDateKey}.`);
  }

  return {
    data: daySchedule,
    fromCache: monthly.fromCache,
    packId: monthly.packId,
    sha256: monthly.sha256,
  };
}

/**
 * Formats a 24-hour `"HH:MM"` string into localized 12-hour clock text (`en` or `bn` digits).
 */
export function formatPrayerTime12h(hhmm: string, lang: Lang): string {
  const normalized = normalizeTiming(hhmm);
  const [hourStr, minuteStr] = normalized.split(':');
  const hour24 = Number(hourStr);
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const clockText = `${hour12}:${minuteStr}`;
  const localizedClock = lang === 'bn' ? toBanglaDigits(clockText) : clockText;
  return `${localizedClock} ${period}`;
}

function toMinutesSinceMidnight(hhmm: string): number {
  const normalized = normalizeTiming(hhmm);
  const [hourStr, minuteStr] = normalized.split(':');
  return Number(hourStr) * 60 + Number(minuteStr);
}

/**
 * Determines the next upcoming fard prayer strictly after `now`, rolling over to tomorrow's Fajr after Isha.
 */
export function computeNextPrayer(
  schedule: DailyPrayerSchedule,
  now: Date = new Date(),
): NextPrayerInfo {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  for (const prayer of SALAT_NAMES) {
    const time24 = normalizeTiming(schedule.timings[prayer]);
    const prayerMinutes = toMinutesSinceMidnight(time24);
    if (prayerMinutes > nowMinutes) {
      return {
        prayer,
        time24,
        minutesRemaining: prayerMinutes - nowMinutes,
        isTomorrow: false,
      };
    }
  }

  const fajrTime24 = normalizeTiming(schedule.timings.fajr);
  const fajrMinutes = toMinutesSinceMidnight(fajrTime24);
  return {
    prayer: 'fajr',
    time24: fajrTime24,
    minutesRemaining: MINUTES_PER_DAY - nowMinutes + fajrMinutes,
    isTomorrow: true,
  };
}

/**
 * Formats a remaining duration in minutes into localized English or Bangla countdown text.
 */
export function formatCountdown(minutesRemaining: number, lang: Lang): string {
  if (!Number.isFinite(minutesRemaining) || minutesRemaining <= 0) {
    return lang === 'bn' ? '০ মি.' : '0m';
  }

  const totalMinutes = Math.floor(minutesRemaining);
  if (totalMinutes <= 0) {
    return lang === 'bn' ? '০ মি.' : '0m';
  }

  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;

  if (hours === 0) {
    return lang === 'bn' ? `${toBanglaDigits(mins)} মি.` : `${mins}m`;
  }
  if (mins === 0) {
    return lang === 'bn' ? `${toBanglaDigits(hours)} ঘণ্টা` : `${hours}h`;
  }
  return lang === 'bn'
    ? `${toBanglaDigits(hours)} ঘণ্টা ${toBanglaDigits(mins)} মি.`
    : `${hours}h ${mins}m`;
}
