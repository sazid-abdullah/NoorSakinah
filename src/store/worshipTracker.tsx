import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export const WORSHIP_STORAGE_KEY = 'noorsakinah_worship_v1';

export const SALAT_NAMES = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export type SalatName = (typeof SALAT_NAMES)[number];

export interface DailyWorshipRecord {
  date: string;
  prayers: Record<SalatName, boolean>;
  ayahsRead: number;
  studyMinutes: number;
  updatedAt: number;
}

export interface WorshipState {
  days: Record<string, DailyWorshipRecord>;
  dailyAyahGoal: number;
}

const DEFAULT_DAILY_AYAH_GOAL = 10;
const MIN_AYAH_GOAL = 1;
const MAX_AYAH_GOAL = 500;
const MS_PER_DAY = 86_400_000;

const DEFAULT_WORSHIP_STATE: WorshipState = {
  days: {},
  dailyAyahGoal: DEFAULT_DAILY_AYAH_GOAL,
};

function createEmptyPrayers(): Record<SalatName, boolean> {
  return {
    fajr: false,
    dhuhr: false,
    asr: false,
    maghrib: false,
    isha: false,
  };
}

function createEmptyDayRecord(dateKey: string): DailyWorshipRecord {
  return {
    date: dateKey,
    prayers: createEmptyPrayers(),
    ayahsRead: 0,
    studyMinutes: 0,
    updatedAt: 0,
  };
}

/**
 * Formats a Date using local calendar year, month, and day as YYYY-MM-DD.
 */
export function getLocalDateKey(date: Date = new Date()): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Validates a strict YYYY-MM-DD string representing a real calendar date.
 */
export function isValidDateKey(value: string): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  utcDate.setUTCFullYear(year);

  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

function dateKeyToUtcDayNumber(dateKey: string): number | null {
  if (!isValidDateKey(dateKey)) {
    return null;
  }
  const [yearStr, monthStr, dayStr] = dateKey.split('-');
  const utcDate = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr)));
  utcDate.setUTCFullYear(Number(yearStr));
  return Math.floor(utcDate.getTime() / MS_PER_DAY);
}

export function countCompletedSalat(record: DailyWorshipRecord | null | undefined): number {
  if (!record) {
    return 0;
  }
  let count = 0;
  for (const salat of SALAT_NAMES) {
    if (record.prayers[salat] === true) {
      count += 1;
    }
  }
  return count;
}

export function computeSalatStreak(
  days: Record<string, DailyWorshipRecord>,
  todayKey: string,
): { current: number; best: number } {
  const completeDays = new Set<number>();

  for (const [key, record] of Object.entries(days)) {
    const dayNum = dateKeyToUtcDayNumber(key);
    if (dayNum !== null && countCompletedSalat(record) === SALAT_NAMES.length) {
      completeDays.add(dayNum);
    }
  }

  let best = 0;
  for (const dayNum of completeDays) {
    if (!completeDays.has(dayNum - 1)) {
      let run = 1;
      while (completeDays.has(dayNum + run)) {
        run += 1;
      }
      if (run > best) {
        best = run;
      }
    }
  }

  let current = 0;
  const todayNum = dateKeyToUtcDayNumber(todayKey);
  if (todayNum !== null) {
    let cursor: number | null = null;
    if (completeDays.has(todayNum)) {
      cursor = todayNum;
    } else if (completeDays.has(todayNum - 1)) {
      cursor = todayNum - 1;
    }

    if (cursor !== null) {
      while (completeDays.has(cursor)) {
        current += 1;
        cursor -= 1;
      }
    }
  }

  return { current, best };
}

function clampDailyAyahGoal(goal: unknown): number {
  if (typeof goal !== 'number' || !Number.isFinite(goal)) {
    return DEFAULT_DAILY_AYAH_GOAL;
  }
  return Math.min(MAX_AYAH_GOAL, Math.max(MIN_AYAH_GOAL, Math.floor(goal)));
}

function sanitizeNonNegInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.floor(value);
}

function sanitizeDayRecord(dateKey: string, raw: unknown): DailyWorshipRecord | null {
  if (!isValidDateKey(dateKey) || typeof raw !== 'object' || raw === null) {
    return null;
  }

  const candidate = raw as Record<string, unknown>;
  const rawPrayers =
    typeof candidate.prayers === 'object' && candidate.prayers !== null
      ? (candidate.prayers as Record<string, unknown>)
      : {};

  const prayers = createEmptyPrayers();
  for (const salat of SALAT_NAMES) {
    prayers[salat] = rawPrayers[salat] === true;
  }

  const updatedAt =
    typeof candidate.updatedAt === 'number' &&
    Number.isFinite(candidate.updatedAt) &&
    candidate.updatedAt >= 0
      ? candidate.updatedAt
      : 0;

  return {
    date: dateKey,
    prayers,
    ayahsRead: sanitizeNonNegInt(candidate.ayahsRead),
    studyMinutes: sanitizeNonNegInt(candidate.studyMinutes),
    updatedAt,
  };
}

function sanitizeWorshipState(raw: unknown): WorshipState {
  if (typeof raw !== 'object' || raw === null) {
    return DEFAULT_WORSHIP_STATE;
  }

  const candidate = raw as Record<string, unknown>;
  const days: Record<string, DailyWorshipRecord> = {};

  if (typeof candidate.days === 'object' && candidate.days !== null) {
    for (const [key, value] of Object.entries(candidate.days as Record<string, unknown>)) {
      const sanitized = sanitizeDayRecord(key, value);
      if (sanitized) {
        days[key] = sanitized;
      }
    }
  }

  return {
    days,
    dailyAyahGoal: clampDailyAyahGoal(candidate.dailyAyahGoal),
  };
}

export function mergeWorshipStates(
  local: WorshipState,
  remote: WorshipState,
): WorshipState {
  const safeLocal = sanitizeWorshipState(local);
  const safeRemote = sanitizeWorshipState(remote);
  const mergedDays: Record<string, DailyWorshipRecord> = {};

  const allKeys = new Set([
    ...Object.keys(safeLocal.days),
    ...Object.keys(safeRemote.days),
  ]);

  for (const key of allKeys) {
    const localRec = safeLocal.days[key];
    const remoteRec = safeRemote.days[key];

    if (!localRec) {
      mergedDays[key] = remoteRec;
      continue;
    }
    if (!remoteRec) {
      mergedDays[key] = localRec;
      continue;
    }

    if (localRec.updatedAt > remoteRec.updatedAt) {
      mergedDays[key] = localRec;
    } else if (remoteRec.updatedAt > localRec.updatedAt) {
      mergedDays[key] = remoteRec;
    } else {
      const prayers = createEmptyPrayers();
      for (const salat of SALAT_NAMES) {
        prayers[salat] = localRec.prayers[salat] || remoteRec.prayers[salat];
      }
      mergedDays[key] = {
        date: key,
        prayers,
        ayahsRead: Math.max(localRec.ayahsRead, remoteRec.ayahsRead),
        studyMinutes: Math.max(localRec.studyMinutes, remoteRec.studyMinutes),
        updatedAt: localRec.updatedAt,
      };
    }
  }

  return {
    days: mergedDays,
    dailyAyahGoal: safeLocal.dailyAyahGoal,
  };
}

function loadWorshipState(): WorshipState {
  try {
    const stored = window.localStorage.getItem(WORSHIP_STORAGE_KEY);
    if (!stored) {
      return DEFAULT_WORSHIP_STATE;
    }
    return sanitizeWorshipState(JSON.parse(stored));
  } catch {
    return DEFAULT_WORSHIP_STATE;
  }
}

function saveWorshipState(state: WorshipState): void {
  try {
    window.localStorage.setItem(WORSHIP_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export interface WorshipTrackerContextValue {
  state: WorshipState;
  todayKey: string;
  todayRecord: DailyWorshipRecord;
  todaySalatCount: number;
  streak: { current: number; best: number };
  getDayRecord: (dateKey: string) => DailyWorshipRecord;
  toggleSalat: (salat: SalatName, dateKey?: string) => void;
  logAyahsRead: (delta: number, dateKey?: string) => void;
  logStudyMinutes: (delta: number, dateKey?: string) => void;
  setDailyAyahGoal: (goal: number) => void;
  replaceState: (next: WorshipState) => void;
}

const WorshipTrackerContext = createContext<WorshipTrackerContextValue | null>(null);

export function WorshipTrackerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WorshipState>(loadWorshipState);

  useEffect(() => {
    saveWorshipState(state);
  }, [state]);

  const [todayKey, setTodayKey] = useState<string>(() => getLocalDateKey());

  const refreshTodayKey = useCallback(() => {
    const next = getLocalDateKey();
    setTodayKey((prev) => (prev === next ? prev : next));
  }, []);

  useEffect(() => {
    const now = new Date();
    const nextMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      0,
      50,
    );
    const delayMs = Math.max(1000, nextMidnight.getTime() - now.getTime());
    const timeoutId = window.setTimeout(() => {
      refreshTodayKey();
    }, delayMs);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshTodayKey();
      }
    };
    const handleFocus = () => {
      refreshTodayKey();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);

    return () => {
      window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [todayKey, refreshTodayKey]);

  const getDayRecord = useCallback(
    (dateKey: string): DailyWorshipRecord =>
      state.days[dateKey] ?? createEmptyDayRecord(dateKey),
    [state.days],
  );

  const todayRecord = useMemo(
    () => getDayRecord(todayKey),
    [getDayRecord, todayKey],
  );

  const todaySalatCount = useMemo(
    () => countCompletedSalat(todayRecord),
    [todayRecord],
  );

  const streak = useMemo(
    () => computeSalatStreak(state.days, todayKey),
    [state.days, todayKey],
  );

  const toggleSalat = useCallback((salat: SalatName, dateKey?: string) => {
    const resolvedDateKey = dateKey ?? getLocalDateKey();
    if (!isValidDateKey(resolvedDateKey)) {
      return;
    }
    if (dateKey === undefined) {
      setTodayKey((prev) => (prev === resolvedDateKey ? prev : resolvedDateKey));
    }
    setState((prev) => {
      const existing = prev.days[resolvedDateKey] ?? createEmptyDayRecord(resolvedDateKey);
      return {
        ...prev,
        days: {
          ...prev.days,
          [resolvedDateKey]: {
            ...existing,
            prayers: {
              ...existing.prayers,
              [salat]: !existing.prayers[salat],
            },
            updatedAt: Date.now(),
          },
        },
      };
    });
  }, []);

  const logAyahsRead = useCallback((delta: number, dateKey?: string) => {
    const resolvedDateKey = dateKey ?? getLocalDateKey();
    if (!isValidDateKey(resolvedDateKey) || typeof delta !== 'number' || !Number.isFinite(delta)) {
      return;
    }
    const increment = Math.floor(delta);
    if (increment <= 0) {
      return;
    }
    if (dateKey === undefined) {
      setTodayKey((prev) => (prev === resolvedDateKey ? prev : resolvedDateKey));
    }
    setState((prev) => {
      const existing = prev.days[resolvedDateKey] ?? createEmptyDayRecord(resolvedDateKey);
      return {
        ...prev,
        days: {
          ...prev.days,
          [resolvedDateKey]: {
            ...existing,
            ayahsRead: existing.ayahsRead + increment,
            updatedAt: Date.now(),
          },
        },
      };
    });
  }, []);

  const logStudyMinutes = useCallback((delta: number, dateKey?: string) => {
    const resolvedDateKey = dateKey ?? getLocalDateKey();
    if (!isValidDateKey(resolvedDateKey) || typeof delta !== 'number' || !Number.isFinite(delta)) {
      return;
    }
    const increment = Math.floor(delta);
    if (increment <= 0) {
      return;
    }
    if (dateKey === undefined) {
      setTodayKey((prev) => (prev === resolvedDateKey ? prev : resolvedDateKey));
    }
    setState((prev) => {
      const existing = prev.days[resolvedDateKey] ?? createEmptyDayRecord(resolvedDateKey);
      return {
        ...prev,
        days: {
          ...prev.days,
          [resolvedDateKey]: {
            ...existing,
            studyMinutes: existing.studyMinutes + increment,
            updatedAt: Date.now(),
          },
        },
      };
    });
  }, []);

  const setDailyAyahGoal = useCallback((goal: number) => {
    if (typeof goal !== 'number' || !Number.isFinite(goal)) {
      return;
    }
    setState((prev) => ({
      ...prev,
      dailyAyahGoal: clampDailyAyahGoal(goal),
    }));
  }, []);

  const replaceState = useCallback((next: WorshipState) => {
    setState(sanitizeWorshipState(next));
  }, []);

  const value = useMemo<WorshipTrackerContextValue>(
    () => ({
      state,
      todayKey,
      todayRecord,
      todaySalatCount,
      streak,
      getDayRecord,
      toggleSalat,
      logAyahsRead,
      logStudyMinutes,
      setDailyAyahGoal,
      replaceState,
    }),
    [
      state,
      todayKey,
      todayRecord,
      todaySalatCount,
      streak,
      getDayRecord,
      toggleSalat,
      logAyahsRead,
      logStudyMinutes,
      setDailyAyahGoal,
      replaceState,
    ],
  );

  return (
    <WorshipTrackerContext.Provider value={value}>
      {children}
    </WorshipTrackerContext.Provider>
  );
}

export function useWorshipTracker(): WorshipTrackerContextValue {
  const ctx = useContext(WorshipTrackerContext);
  if (!ctx) {
    throw new Error('useWorshipTracker must be used within a WorshipTrackerProvider');
  }
  return ctx;
}
