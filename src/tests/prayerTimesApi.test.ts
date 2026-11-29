import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IntegrityError, sha256Hex } from '../services/integrity';
import {
  clearAllPacks,
  closeOfflineDb,
  getPack,
  listPacks,
} from '../services/offlineDb';
import {
  ALADHAN_API_BASE,
  BANGLADESH_CITY_PRESETS,
  DEFAULT_PRAYER_PREFS,
  type DailyPrayerSchedule,
  PRAYER_PREFS_STORAGE_KEY,
  assertValidYearMonth,
  buildMonthlyPrayerCalendarUrl,
  buildMonthlyPrayerPackId,
  computeNextPrayer,
  fetchDailyPrayerTimes,
  fetchMonthlyPrayerTimes,
  formatCountdown,
  formatPrayerTime12h,
  loadPrayerPrefs,
  normalizeTiming,
  sanitizePrayerPrefs,
  savePrayerPrefs,
} from '../services/prayerTimesApi';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeAlAdhanDay(params: {
  gregorianDate: string;
  readable?: string;
  hijriDay?: string;
  hijriMonthEn?: string;
  hijriMonthAr?: string;
  hijriYear?: string;
  timezone?: string;
  fajr?: string;
  sunrise?: string;
  dhuhr?: string;
  asr?: string;
  maghrib?: string;
  isha?: string;
}) {
  return {
    timings: {
      Fajr: params.fajr ?? '04:47 (+06)',
      Sunrise: params.sunrise ?? '06:05 (+06)',
      Dhuhr: params.dhuhr ?? '11:51 (+06)',
      Asr: params.asr ?? '15:44 (+06)',
      Maghrib: params.maghrib ?? '17:37 (+06)',
      Isha: params.isha ?? '18:54 (+06)',
    },
    date: {
      readable: params.readable ?? '01 Nov 2026',
      gregorian: {
        date: params.gregorianDate,
      },
      hijri: {
        day: params.hijriDay ?? '21',
        month: {
          en: params.hijriMonthEn ?? 'Jumādā al-ūlā',
          ar: params.hijriMonthAr ?? 'جُمادى الأولى',
        },
        year: params.hijriYear ?? '1448',
      },
    },
    meta: {
      timezone: params.timezone ?? 'Asia/Dhaka',
    },
  };
}

describe('prayerTimesApi presets and preferences', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defines 8 Bangladesh city presets with Dhaka first and Hanafi Karachi defaults', () => {
    expect(ALADHAN_API_BASE).toBe('https://api.aladhan.com/v1');
    expect(BANGLADESH_CITY_PRESETS.map((preset) => preset.id)).toEqual([
      'dhaka',
      'chattogram',
      'sylhet',
      'rajshahi',
      'khulna',
      'barishal',
      'rangpur',
      'mymensingh',
    ]);
    for (const preset of BANGLADESH_CITY_PRESETS) {
      expect(preset.country).toBe('Bangladesh');
      expect(preset.labelEn.length).toBeGreaterThan(0);
      expect(preset.labelBn.length).toBeGreaterThan(0);
    }
    expect(DEFAULT_PRAYER_PREFS).toEqual({
      city: 'Dhaka',
      country: 'Bangladesh',
      method: 1,
      school: 1,
    });
  });

  it('sanitizes untrusted prayer preferences cleanly', () => {
    expect(sanitizePrayerPrefs(null)).toEqual(DEFAULT_PRAYER_PREFS);
    expect(sanitizePrayerPrefs('bad')).toEqual(DEFAULT_PRAYER_PREFS);
    expect(
      sanitizePrayerPrefs({
        city: '  <b>Sylhet</b>  ',
        country: '',
        method: 1.5,
        school: 99,
      }),
    ).toEqual({
      city: 'Sylhet',
      country: 'Bangladesh',
      method: 1,
      school: 1,
    });
    expect(
      sanitizePrayerPrefs({
        city: 'Chattogram',
        country: 'Bangladesh',
        method: 3,
        school: 0,
      }),
    ).toEqual({
      city: 'Chattogram',
      country: 'Bangladesh',
      method: 3,
      school: 0,
    });
    expect(
      sanitizePrayerPrefs({
        method: -1,
        school: '0',
      }),
    ).toEqual(DEFAULT_PRAYER_PREFS);
  });

  it('persists and loads prayer preferences while tolerating malformed or unavailable storage', () => {
    savePrayerPrefs({
      city: 'Rajshahi',
      country: 'Bangladesh',
      method: 1,
      school: 0,
    });
    expect(loadPrayerPrefs()).toEqual({
      city: 'Rajshahi',
      country: 'Bangladesh',
      method: 1,
      school: 0,
    });

    window.localStorage.setItem(PRAYER_PREFS_STORAGE_KEY, '{not-valid-json');
    expect(loadPrayerPrefs()).toEqual(DEFAULT_PRAYER_PREFS);

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Storage denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Quota exceeded');
    });
    expect(loadPrayerPrefs()).toEqual(DEFAULT_PRAYER_PREFS);
    expect(() => savePrayerPrefs(DEFAULT_PRAYER_PREFS)).not.toThrow();
  });
});

describe('prayerTimesApi validators, builders, and normalizeTiming', () => {
  it('assertValidYearMonth enforces integer bounds 1970..2100 and 1..12', () => {
    expect(() => assertValidYearMonth(1970, 1)).not.toThrow();
    expect(() => assertValidYearMonth(2100, 12)).not.toThrow();

    expect(() => assertValidYearMonth(1969, 1)).toThrow(RangeError);
    expect(() => assertValidYearMonth(2101, 1)).toThrow(RangeError);
    expect(() => assertValidYearMonth(2026.5, 5)).toThrow(RangeError);
    expect(() => assertValidYearMonth(2026, 0)).toThrow(RangeError);
    expect(() => assertValidYearMonth(2026, 13)).toThrow(RangeError);
    expect(() => assertValidYearMonth(2026, 6.2)).toThrow(RangeError);
    expect(() => assertValidYearMonth(Number.NaN, 1)).toThrow(RangeError);
  });

  it('builds deterministic AlAdhan URLs and IndexedDB packIds', () => {
    expect(buildMonthlyPrayerCalendarUrl(2026, 11, DEFAULT_PRAYER_PREFS)).toBe(
      `${ALADHAN_API_BASE}/calendarByCity/2026/11?city=Dhaka&country=Bangladesh&method=1&school=1`,
    );
    expect(buildMonthlyPrayerPackId(2026, 3, DEFAULT_PRAYER_PREFS)).toBe(
      'prayer-dhaka-bangladesh-m1-s1-2026-03-v1',
    );
    expect(
      buildMonthlyPrayerPackId(2026, 11, {
        city: "Cox's Bazar",
        country: 'Bangladesh',
        method: 2,
        school: 0,
      }),
    ).toBe('prayer-cox-s-bazar-bangladesh-m2-s0-2026-11-v1');
  });

  it('normalizeTiming strips timezone suffixes, zero-pads hours, and rejects invalid timings', () => {
    expect(normalizeTiming('04:47 (+06)')).toBe('04:47');
    expect(normalizeTiming(' 4:07 (BST) ')).toBe('04:07');
    expect(normalizeTiming('15:44')).toBe('15:44');
    expect(normalizeTiming('00:00:59 (+06)')).toBe('00:00');
    expect(normalizeTiming('23:59')).toBe('23:59');

    expect(() => normalizeTiming('24:00')).toThrow();
    expect(() => normalizeTiming('12:60')).toThrow();
    expect(() => normalizeTiming('-1:15')).toThrow();
    expect(() => normalizeTiming('4:5')).toThrow();
    expect(() => normalizeTiming('invalid')).toThrow();
    expect(() => normalizeTiming('')).toThrow();
    expect(() => normalizeTiming(null)).toThrow();
    expect(() => normalizeTiming(447)).toThrow();
  });
});

describe('prayerTimesApi cache-first monthly & daily fetching', () => {
  beforeEach(async () => {
    await clearAllPacks();
  });

  afterEach(() => {
    closeOfflineDb();
  });

  it('caches a full monthly response once, sanitizes HTML, converts dateKey, and serves multiple days offline', async () => {
    const payload = {
      code: 200,
      status: 'OK',
      data: [
        makeAlAdhanDay({
          gregorianDate: '01-11-2026',
          readable: '<b>01 Nov 2026</b><script>xss()</script>',
          hijriDay: '<span>21</span>',
          hijriMonthEn: 'Jumādā &amp; al-ūlā',
          hijriMonthAr: 'جُمادى الأولى',
          hijriYear: '1448',
          timezone: 'Asia/Dhaka<style>.x{}</style>',
          fajr: '04:47 (+06)',
          sunrise: '06:05 (+06)',
          dhuhr: '11:51 (+06)',
          asr: '15:44 (+06)',
          maghrib: '17:37 (+06)',
          isha: '18:54 (+06)',
        }),
        makeAlAdhanDay({
          gregorianDate: '02-11-2026',
          readable: '02 Nov 2026',
          hijriDay: '22',
          fajr: '04:48 (+06)',
          sunrise: '06:06 (+06)',
          dhuhr: '11:51 (+06)',
          asr: '15:43 (+06)',
          maghrib: '17:36 (+06)',
          isha: '18:54 (+06)',
        }),
      ],
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(payload));

    const day1 = await fetchDailyPrayerTimes(
      new Date(2026, 10, 1, 9, 0),
      DEFAULT_PRAYER_PREFS,
      { fetchImpl: fetchMock },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(day1.fromCache).toBe(false);
    expect(day1.packId).toBe('prayer-dhaka-bangladesh-m1-s1-2026-11-v1');
    expect(day1.data).toEqual({
      dateKey: '2026-11-01',
      readableDate: '01 Nov 2026',
      hijri: {
        day: '21',
        monthEn: 'Jumādā & al-ūlā',
        monthAr: 'جُمادى الأولى',
        year: '1448',
      },
      timings: {
        fajr: '04:47',
        sunrise: '06:05',
        dhuhr: '11:51',
        asr: '15:44',
        maghrib: '17:37',
        isha: '18:54',
      },
      timezone: 'Asia/Dhaka',
    });

    const offlineFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error('Offline'));
    const day2 = await fetchDailyPrayerTimes(
      new Date(2026, 10, 2, 14, 0),
      DEFAULT_PRAYER_PREFS,
      { fetchImpl: offlineFetch },
    );

    expect(offlineFetch).not.toHaveBeenCalled();
    expect(day2.fromCache).toBe(true);
    expect(day2.data.dateKey).toBe('2026-11-02');
    expect(day2.data.timings.fajr).toBe('04:48');

    const packs = await listPacks();
    expect(packs).toHaveLength(1);
    expect(packs[0]?.kind).toBe('prayer');
    expect(packs[0]?.lang).toBe('multi');
    expect(packs[0]?.version).toBe('1');
  });

  it('falls back to date.getDate() - 1 when dateKey is absent and throws if still out of bounds', async () => {
    const payload = {
      data: [
        makeAlAdhanDay({
          gregorianDate: '01-12-2026',
          readable: 'Index 0 Entry',
        }),
      ],
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(payload));

    const firstByIndex = await fetchDailyPrayerTimes(
      new Date(2026, 10, 1, 10, 0),
      DEFAULT_PRAYER_PREFS,
      { fetchImpl: fetchMock },
    );
    expect(firstByIndex.data.readableDate).toBe('Index 0 Entry');

    await expect(
      fetchDailyPrayerTimes(
        new Date(2026, 10, 5, 10, 0),
        DEFAULT_PRAYER_PREFS,
        { fetchImpl: fetchMock },
      ),
    ).rejects.toThrow('Prayer schedule not found for 2026-11-05.');
  });

  it('throws IntegrityError on SHA-256 mismatch without persisting into IndexedDB', async () => {
    const payload = {
      data: [makeAlAdhanDay({ gregorianDate: '15-11-2026' })],
    };
    const wrongHash = await sha256Hex('tampered-payload');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(payload));

    await expect(
      fetchMonthlyPrayerTimes(2026, 11, DEFAULT_PRAYER_PREFS, {
        fetchImpl: fetchMock,
        expectedSha256: wrongHash,
      }),
    ).rejects.toBeInstanceOf(IntegrityError);

    const packId = buildMonthlyPrayerPackId(2026, 11, DEFAULT_PRAYER_PREFS);
    expect(await getPack(packId)).toBeNull();
    expect(await listPacks()).toHaveLength(0);
  });

  it('preserves RangeError for invalid month/year or invalid Date', async () => {
    await expect(
      fetchMonthlyPrayerTimes(1960, 1, DEFAULT_PRAYER_PREFS),
    ).rejects.toBeInstanceOf(RangeError);
    await expect(
      fetchDailyPrayerTimes(new Date('invalid-date'), DEFAULT_PRAYER_PREFS),
    ).rejects.toBeInstanceOf(RangeError);
  });
});

describe('prayerTimesApi formatting and countdown helpers', () => {
  const sampleSchedule: DailyPrayerSchedule = {
    dateKey: '2026-11-29',
    readableDate: '29 Nov 2026',
    hijri: {
      day: '18',
      monthEn: 'Jumādā al-ākhirah',
      monthAr: 'جُمادى الآخرة',
      year: '1448',
    },
    timings: {
      fajr: '04:47',
      sunrise: '06:05',
      dhuhr: '11:51',
      asr: '15:44',
      maghrib: '17:37',
      isha: '18:54',
    },
    timezone: 'Asia/Dhaka',
  };

  it('formats 24h times into 12h English and Bangla strings including midnight and noon edge cases', () => {
    expect(formatPrayerTime12h('04:47', 'en')).toBe('4:47 AM');
    expect(formatPrayerTime12h('04:47', 'bn')).toBe('৪:৪৭ AM');
    expect(formatPrayerTime12h('15:44', 'en')).toBe('3:44 PM');
    expect(formatPrayerTime12h('15:44', 'bn')).toBe('৩:৪৪ PM');
    expect(formatPrayerTime12h('00:00', 'en')).toBe('12:00 AM');
    expect(formatPrayerTime12h('00:00', 'bn')).toBe('১২:০০ AM');
    expect(formatPrayerTime12h('12:00', 'en')).toBe('12:00 PM');
    expect(formatPrayerTime12h('12:00', 'bn')).toBe('১২:০০ PM');
    expect(formatPrayerTime12h('23:59', 'en')).toBe('11:59 PM');
  });

  it('computes next prayer before Fajr, mid-day, at exact prayer minute, and after Isha rollover', () => {
    expect(
      computeNextPrayer(sampleSchedule, new Date(2026, 10, 29, 3, 30)),
    ).toEqual({
      prayer: 'fajr',
      time24: '04:47',
      minutesRemaining: 77,
      isTomorrow: false,
    });

    expect(
      computeNextPrayer(sampleSchedule, new Date(2026, 10, 29, 4, 47)),
    ).toEqual({
      prayer: 'dhuhr',
      time24: '11:51',
      minutesRemaining: 424,
      isTomorrow: false,
    });

    expect(
      computeNextPrayer(sampleSchedule, new Date(2026, 10, 29, 13, 0)),
    ).toEqual({
      prayer: 'asr',
      time24: '15:44',
      minutesRemaining: 164,
      isTomorrow: false,
    });

    expect(
      computeNextPrayer(sampleSchedule, new Date(2026, 10, 29, 18, 54)),
    ).toEqual({
      prayer: 'fajr',
      time24: '04:47',
      minutesRemaining: 593,
      isTomorrow: true,
    });

    expect(
      computeNextPrayer(sampleSchedule, new Date(2026, 10, 29, 23, 0)),
    ).toEqual({
      prayer: 'fajr',
      time24: '04:47',
      minutesRemaining: 347,
      isTomorrow: true,
    });
  });

  it('formats countdown durations in English and Bangla', () => {
    expect(formatCountdown(135, 'en')).toBe('2h 15m');
    expect(formatCountdown(135, 'bn')).toBe('২ ঘণ্টা ১৫ মি.');
    expect(formatCountdown(120, 'en')).toBe('2h');
    expect(formatCountdown(120, 'bn')).toBe('২ ঘণ্টা');
    expect(formatCountdown(45, 'en')).toBe('45m');
    expect(formatCountdown(45, 'bn')).toBe('৪৫ মি.');
    expect(formatCountdown(0, 'en')).toBe('0m');
    expect(formatCountdown(0, 'bn')).toBe('০ মি.');
    expect(formatCountdown(-12, 'en')).toBe('0m');
    expect(formatCountdown(Number.NaN, 'bn')).toBe('০ মি.');
  });
});
