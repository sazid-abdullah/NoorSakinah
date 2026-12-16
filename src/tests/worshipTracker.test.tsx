import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SALAT_NAMES,
  WORSHIP_STORAGE_KEY,
  WorshipTrackerProvider,
  computeSalatStreak,
  countCompletedSalat,
  getLocalDateKey,
  isValidDateKey,
  mergeWorshipStates,
  useWorshipTracker,
  type DailyWorshipRecord,
  type WorshipState,
} from '../store/worshipTracker';

function makeDay(
  date: string,
  allPrayed = true,
  overrides: Partial<DailyWorshipRecord> = {},
): DailyWorshipRecord {
  return {
    date,
    prayers: {
      fajr: allPrayed,
      dhuhr: allPrayed,
      asr: allPrayed,
      maghrib: allPrayed,
      isha: allPrayed,
    },
    ayahsRead: 0,
    studyMinutes: 0,
    updatedAt: 1000,
    ...overrides,
  };
}

function wrapper({ children }: { children: ReactNode }) {
  return <WorshipTrackerProvider>{children}</WorshipTrackerProvider>;
}

describe('worshipTracker pure helpers', () => {
  it('getLocalDateKey formats local calendar date with zero padding', () => {
    const d1 = new Date(2026, 0, 5, 23, 55, 0);
    expect(getLocalDateKey(d1)).toBe('2026-01-05');

    const d2 = new Date(2026, 10, 28, 0, 15, 0);
    expect(getLocalDateKey(d2)).toBe('2026-11-28');
  });

  it('isValidDateKey accepts valid dates including leap days and rejects invalid dates', () => {
    expect(isValidDateKey('2024-02-29')).toBe(true);
    expect(isValidDateKey('2026-12-31')).toBe(true);

    expect(isValidDateKey('2026-02-29')).toBe(false);
    expect(isValidDateKey('2026-02-30')).toBe(false);
    expect(isValidDateKey('2026-13-01')).toBe(false);
    expect(isValidDateKey('2026-00-10')).toBe(false);
    expect(isValidDateKey('not-a-date')).toBe(false);
    expect(isValidDateKey('')).toBe(false);
  });

  it('countCompletedSalat counts completed prayers accurately', () => {
    expect(countCompletedSalat(null)).toBe(0);
    expect(countCompletedSalat(undefined)).toBe(0);
    expect(countCompletedSalat(makeDay('2026-11-28', false))).toBe(0);
    expect(
      countCompletedSalat(
        makeDay('2026-11-28', false, {
          prayers: { fajr: true, dhuhr: true, asr: false, maghrib: true, isha: false },
        }),
      ),
    ).toBe(3);
    expect(countCompletedSalat(makeDay('2026-11-28', true))).toBe(5);
  });

  it('computeSalatStreak handles empty, active, yesterday-preserved, broken, and year-boundary runs', () => {
    expect(computeSalatStreak({}, '2026-11-28')).toEqual({ current: 0, best: 0 });

    // Active streak ending today
    const activeToday: Record<string, DailyWorshipRecord> = {
      '2026-11-26': makeDay('2026-11-26', true),
      '2026-11-27': makeDay('2026-11-27', true),
      '2026-11-28': makeDay('2026-11-28', true),
    };
    expect(computeSalatStreak(activeToday, '2026-11-28')).toEqual({
      current: 3,
      best: 3,
    });

    // Yesterday complete, today in progress -> streak preserved
    const yesterdayPreserved: Record<string, DailyWorshipRecord> = {
      '2026-11-26': makeDay('2026-11-26', true),
      '2026-11-27': makeDay('2026-11-27', true),
      '2026-11-28': makeDay('2026-11-28', false, {
        prayers: { fajr: true, dhuhr: true, asr: false, maghrib: false, isha: false },
      }),
    };
    expect(computeSalatStreak(yesterdayPreserved, '2026-11-28')).toEqual({
      current: 2,
      best: 2,
    });

    // Broken streak with higher historical best
    const brokenWithBest: Record<string, DailyWorshipRecord> = {
      '2026-10-01': makeDay('2026-10-01', true),
      '2026-10-02': makeDay('2026-10-02', true),
      '2026-10-03': makeDay('2026-10-03', true),
      '2026-10-04': makeDay('2026-10-04', true),
      '2026-11-28': makeDay('2026-11-28', true),
    };
    expect(computeSalatStreak(brokenWithBest, '2026-11-28')).toEqual({
      current: 1,
      best: 4,
    });

    // Month and year boundary crossing
    const yearBoundary: Record<string, DailyWorshipRecord> = {
      '2026-12-30': makeDay('2026-12-30', true),
      '2026-12-31': makeDay('2026-12-31', true),
      '2027-01-01': makeDay('2027-01-01', true),
      '2027-01-02': makeDay('2027-01-02', true),
    };
    expect(computeSalatStreak(yearBoundary, '2027-01-02')).toEqual({
      current: 4,
      best: 4,
    });
  });

  it('mergeWorshipStates resolves per-day conflicts deterministically', () => {
    const local: WorshipState = {
      dailyAyahGoal: 15,
      days: {
        '2026-11-26': makeDay('2026-11-26', true, { updatedAt: 2000, ayahsRead: 10 }),
        '2026-11-27': makeDay('2026-11-27', false, {
          updatedAt: 1000,
          ayahsRead: 3,
          prayers: { fajr: true, dhuhr: false, asr: false, maghrib: false, isha: false },
        }),
        '2026-11-28': makeDay('2026-11-28', false, {
          updatedAt: 3000,
          ayahsRead: 7,
          studyMinutes: 10,
          prayers: { fajr: true, dhuhr: false, asr: false, maghrib: false, isha: false },
        }),
      },
    };

    const remote: WorshipState = {
      dailyAyahGoal: 25,
      days: {
        '2026-11-25': makeDay('2026-11-25', true, { updatedAt: 500, ayahsRead: 12 }),
        '2026-11-26': makeDay('2026-11-26', false, { updatedAt: 1000, ayahsRead: 2 }),
        '2026-11-27': makeDay('2026-11-27', true, { updatedAt: 2000, ayahsRead: 20 }),
        '2026-11-28': makeDay('2026-11-28', false, {
          updatedAt: 3000,
          ayahsRead: 5,
          studyMinutes: 25,
          prayers: { fajr: false, dhuhr: true, asr: false, maghrib: false, isha: false },
        }),
      },
    };

    const merged = mergeWorshipStates(local, remote);

    // Distinct dates preserved
    expect(merged.days['2026-11-25']?.ayahsRead).toBe(12);
    // Newer local wins
    expect(merged.days['2026-11-26']?.ayahsRead).toBe(10);
    // Newer remote wins
    expect(merged.days['2026-11-27']?.ayahsRead).toBe(20);
    expect(countCompletedSalat(merged.days['2026-11-27'])).toBe(5);
    // Equal updatedAt unions true prayers and takes max counts
    expect(merged.days['2026-11-28']?.prayers).toEqual({
      fajr: true,
      dhuhr: true,
      asr: false,
      maghrib: false,
      isha: false,
    });
    expect(merged.days['2026-11-28']?.ayahsRead).toBe(7);
    expect(merged.days['2026-11-28']?.studyMinutes).toBe(25);
  });
});

describe('WorshipTrackerProvider', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('toggles all 5 prayers, updates streak, logs ayahs/minutes, clamps goal, and persists', () => {
    const { result, unmount } = renderHook(() => useWorshipTracker(), { wrapper });

    expect(result.current.todaySalatCount).toBe(0);
    expect(result.current.streak).toEqual({ current: 0, best: 0 });
    expect(result.current.state.dailyAyahGoal).toBe(10);

    for (const salat of SALAT_NAMES) {
      act(() => {
        result.current.toggleSalat(salat);
      });
    }

    expect(result.current.todaySalatCount).toBe(5);
    expect(result.current.streak).toEqual({ current: 1, best: 1 });

    // Logging valid and invalid deltas
    act(() => {
      result.current.logAyahsRead(5.8);
      result.current.logAyahsRead(-3);
      result.current.logAyahsRead(Number.NaN);
      result.current.logAyahsRead(0);
      result.current.logStudyMinutes(15.4);
      result.current.logStudyMinutes(-10);
    });

    expect(result.current.todayRecord.ayahsRead).toBe(5);
    expect(result.current.todayRecord.studyMinutes).toBe(15);

    // Goal clamping
    act(() => {
      result.current.setDailyAyahGoal(0);
    });
    expect(result.current.state.dailyAyahGoal).toBe(1);

    act(() => {
      result.current.setDailyAyahGoal(999);
    });
    expect(result.current.state.dailyAyahGoal).toBe(500);

    unmount();

    const { result: remounted } = renderHook(() => useWorshipTracker(), { wrapper });
    expect(remounted.current.todaySalatCount).toBe(5);
    expect(remounted.current.todayRecord.ayahsRead).toBe(5);
    expect(remounted.current.todayRecord.studyMinutes).toBe(15);
    expect(remounted.current.state.dailyAyahGoal).toBe(500);
  });

  it('recovers cleanly from corrupt localStorage JSON and invalid fields', () => {
    window.localStorage.setItem(WORSHIP_STORAGE_KEY, '{bad-json');
    const { result, unmount } = renderHook(() => useWorshipTracker(), { wrapper });
    expect(result.current.state).toEqual({ days: {}, dailyAyahGoal: 10 });
    unmount();

    window.localStorage.setItem(
      WORSHIP_STORAGE_KEY,
      JSON.stringify({
        dailyAyahGoal: -50,
        days: {
          '2026-02-30': { ayahsRead: 10 },
          '2026-11-28': {
            date: '2026-11-28',
            prayers: { fajr: true, dhuhr: 'yes' },
            ayahsRead: -4,
            studyMinutes: Number.NaN,
            updatedAt: 'bad',
          },
        },
      }),
    );

    const { result: sanitized } = renderHook(() => useWorshipTracker(), { wrapper });
    expect(sanitized.current.state.dailyAyahGoal).toBe(1);
    expect(sanitized.current.state.days['2026-02-30']).toBeUndefined();
    expect(sanitized.current.getDayRecord('2026-11-28')).toEqual({
      date: '2026-11-28',
      prayers: {
        fajr: true,
        dhuhr: false,
        asr: false,
        maghrib: false,
        isha: false,
      },
      ayahsRead: 0,
      studyMinutes: 0,
      updatedAt: 0,
    });
  });

  it('throws a clear error when useWorshipTracker is called outside WorshipTrackerProvider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useWorshipTracker())).toThrow(
      'useWorshipTracker must be used within a WorshipTrackerProvider',
    );
    spy.mockRestore();
  });

  it('rolls over todayKey automatically at local midnight while preserving Day 1 prayers and streak', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 10, 28, 23, 59, 0));
      const { result } = renderHook(() => useWorshipTracker(), { wrapper });

      expect(result.current.todayKey).toBe('2026-11-28');

      for (const salat of SALAT_NAMES) {
        act(() => {
          result.current.toggleSalat(salat);
        });
      }

      expect(result.current.todaySalatCount).toBe(5);
      expect(result.current.streak).toEqual({ current: 1, best: 1 });

      act(() => {
        vi.advanceTimersByTime(61_000);
      });

      expect(result.current.todayKey).toBe('2026-11-29');
      expect(result.current.todaySalatCount).toBe(0);
      expect(countCompletedSalat(result.current.getDayRecord('2026-11-28'))).toBe(5);
      expect(result.current.streak).toEqual({ current: 1, best: 1 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('writes toggleSalat to Day 2 right after midnight without running timers and leaves Day 1 untouched', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 10, 28, 23, 59, 30));
      const { result } = renderHook(() => useWorshipTracker(), { wrapper });

      for (const salat of SALAT_NAMES) {
        act(() => {
          result.current.toggleSalat(salat);
        });
      }

      expect(result.current.getDayRecord('2026-11-28').prayers.fajr).toBe(true);
      expect(countCompletedSalat(result.current.getDayRecord('2026-11-28'))).toBe(5);

      // Cross midnight without running scheduled timers
      vi.setSystemTime(new Date(2026, 10, 29, 0, 1, 0));

      act(() => {
        result.current.toggleSalat('fajr');
      });

      expect(result.current.todayKey).toBe('2026-11-29');
      expect(result.current.getDayRecord('2026-11-28').prayers.fajr).toBe(true);
      expect(countCompletedSalat(result.current.getDayRecord('2026-11-28'))).toBe(5);
      expect(result.current.getDayRecord('2026-11-29').prayers.fajr).toBe(true);
      expect(result.current.todaySalatCount).toBe(1);
      expect(result.current.streak).toEqual({ current: 1, best: 1 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('refreshes todayKey on window focus and document visibilitychange wake-up', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 10, 28, 23, 55, 0));
      const { result } = renderHook(() => useWorshipTracker(), { wrapper });
      expect(result.current.todayKey).toBe('2026-11-28');

      // Advance clock to Day 2 without firing timers, then dispatch focus
      vi.setSystemTime(new Date(2026, 10, 29, 7, 0, 0));
      act(() => {
        window.dispatchEvent(new Event('focus'));
      });
      expect(result.current.todayKey).toBe('2026-11-29');

      // Advance clock to Day 3 without firing timers, then dispatch visibilitychange
      vi.setSystemTime(new Date(2026, 10, 30, 8, 0, 0));
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(result.current.todayKey).toBe('2026-11-30');
    } finally {
      vi.useRealTimers();
    }
  });
});
