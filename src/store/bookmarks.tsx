import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  isValidHadithCollectionId,
  type HadithCollectionId,
} from '../services/hadithRegistry';

export const BOOKMARKS_STORAGE_KEY = 'noorsakinah_reading_v1';

const MAX_HADITH_EXCERPT_LENGTH = 160;

export interface AyahBookmark {
  verseKey: string;
  surah: number;
  ayah: number;
  surahName: string;
  savedAt: number;
}

export interface HadithBookmark {
  hadithKey: string;
  collectionId: HadithCollectionId;
  sectionNumber: number;
  hadithNumber: number;
  excerpt: string;
  savedAt: number;
}

export interface LastReadPosition {
  surah: number;
  ayah: number;
  surahName: string;
  updatedAt: number;
}

export interface ReadingState {
  bookmarks: AyahBookmark[];
  hadithBookmarks: HadithBookmark[];
  lastRead: LastReadPosition | null;
}

const DEFAULT_READING_STATE: ReadingState = {
  bookmarks: [],
  hadithBookmarks: [],
  lastRead: null,
};

export function buildHadithBookmarkKey(
  collectionId: HadithCollectionId,
  hadithNumber: number,
): string {
  return `${collectionId}:${hadithNumber}`;
}

function isValidSurah(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 114
  );
}

function isValidAyah(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

function sanitizeBookmark(raw: unknown): AyahBookmark | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.verseKey !== 'string' ||
    candidate.verseKey.trim().length === 0 ||
    !isValidSurah(candidate.surah) ||
    !isValidAyah(candidate.ayah) ||
    typeof candidate.surahName !== 'string' ||
    typeof candidate.savedAt !== 'number' ||
    !Number.isFinite(candidate.savedAt)
  ) {
    return null;
  }

  return {
    verseKey: candidate.verseKey.trim(),
    surah: candidate.surah,
    ayah: candidate.ayah,
    surahName: candidate.surahName,
    savedAt: candidate.savedAt,
  };
}

/**
 * Validates and normalizes an untrusted Hadith bookmark entry.
 */
export function sanitizeHadithBookmark(raw: unknown): HadithBookmark | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.hadithKey !== 'string' ||
    candidate.hadithKey.trim().length === 0 ||
    typeof candidate.collectionId !== 'string' ||
    !isValidHadithCollectionId(candidate.collectionId) ||
    typeof candidate.sectionNumber !== 'number' ||
    !Number.isInteger(candidate.sectionNumber) ||
    candidate.sectionNumber < 0 ||
    typeof candidate.hadithNumber !== 'number' ||
    !Number.isFinite(candidate.hadithNumber) ||
    candidate.hadithNumber <= 0 ||
    typeof candidate.excerpt !== 'string' ||
    typeof candidate.savedAt !== 'number' ||
    !Number.isFinite(candidate.savedAt)
  ) {
    return null;
  }

  return {
    hadithKey: candidate.hadithKey.trim(),
    collectionId: candidate.collectionId,
    sectionNumber: candidate.sectionNumber,
    hadithNumber: candidate.hadithNumber,
    excerpt: candidate.excerpt.trim().slice(0, MAX_HADITH_EXCERPT_LENGTH),
    savedAt: candidate.savedAt,
  };
}

function sanitizeLastRead(raw: unknown): LastReadPosition | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const candidate = raw as Record<string, unknown>;
  if (
    !isValidSurah(candidate.surah) ||
    !isValidAyah(candidate.ayah) ||
    typeof candidate.surahName !== 'string' ||
    typeof candidate.updatedAt !== 'number' ||
    !Number.isFinite(candidate.updatedAt)
  ) {
    return null;
  }

  return {
    surah: candidate.surah,
    ayah: candidate.ayah,
    surahName: candidate.surahName,
    updatedAt: candidate.updatedAt,
  };
}

function deduplicateByKey<T>(
  rawList: unknown,
  sanitizeItem: (entry: unknown) => T | null,
  getKey: (item: T) => string,
): T[] {
  const result: T[] = [];
  const seenKeys = new Set<string>();
  if (Array.isArray(rawList)) {
    for (const item of rawList) {
      const valid = sanitizeItem(item);
      if (valid) {
        const key = getKey(valid);
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          result.push(valid);
        }
      }
    }
  }
  return result;
}

function sanitizeReadingState(raw: unknown): ReadingState {
  if (typeof raw !== 'object' || raw === null) {
    return DEFAULT_READING_STATE;
  }
  const candidate = raw as Record<string, unknown>;

  const bookmarks = deduplicateByKey(
    candidate.bookmarks,
    sanitizeBookmark,
    (b) => b.verseKey,
  );
  const hadithBookmarks = deduplicateByKey(
    candidate.hadithBookmarks,
    sanitizeHadithBookmark,
    (b) => b.hadithKey,
  );
  const lastRead = sanitizeLastRead(candidate.lastRead);

  return { bookmarks, hadithBookmarks, lastRead };
}

function mergeByKey<T extends { savedAt: number }>(
  localItems: T[],
  remoteItems: T[],
  getKey: (item: T) => string,
): T[] {
  const byKey = new Map<string, T>();
  for (const item of localItems) {
    byKey.set(getKey(item), item);
  }
  for (const item of remoteItems) {
    const key = getKey(item);
    const existing = byKey.get(key);
    if (!existing || item.savedAt > existing.savedAt) {
      byKey.set(key, item);
    }
  }
  return Array.from(byKey.values()).sort((a, b) => b.savedAt - a.savedAt);
}

/**
 * Deterministically merges local and remote reading states.
 * Quran and Hadith bookmarks are deduplicated by key (newer `savedAt` wins) and sorted newest-first.
 * `lastRead` picks whichever side has the newer `updatedAt` (preserving non-null).
 */
export function mergeReadingStates(
  local: ReadingState,
  remote: ReadingState,
): ReadingState {
  const safeLocal = sanitizeReadingState(local);
  const safeRemote = sanitizeReadingState(remote);

  const bookmarks = mergeByKey(
    safeLocal.bookmarks,
    safeRemote.bookmarks,
    (b) => b.verseKey,
  );
  const hadithBookmarks = mergeByKey(
    safeLocal.hadithBookmarks,
    safeRemote.hadithBookmarks,
    (b) => b.hadithKey,
  );

  let lastRead: LastReadPosition | null = null;
  if (safeLocal.lastRead && safeRemote.lastRead) {
    lastRead =
      safeRemote.lastRead.updatedAt > safeLocal.lastRead.updatedAt
        ? safeRemote.lastRead
        : safeLocal.lastRead;
  } else {
    lastRead = safeLocal.lastRead ?? safeRemote.lastRead;
  }

  return { bookmarks, hadithBookmarks, lastRead };
}

function loadReadingState(): ReadingState {
  try {
    const stored = window.localStorage.getItem(BOOKMARKS_STORAGE_KEY);
    if (!stored) {
      return DEFAULT_READING_STATE;
    }
    return sanitizeReadingState(JSON.parse(stored));
  } catch {
    return DEFAULT_READING_STATE;
  }
}

function saveReadingState(state: ReadingState): void {
  try {
    window.localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export interface BookmarksContextValue {
  state: ReadingState;
  bookmarks: AyahBookmark[];
  hadithBookmarks: HadithBookmark[];
  lastRead: LastReadPosition | null;
  isBookmarked: (verseKey: string) => boolean;
  isHadithBookmarked: (hadithKey: string) => boolean;
  toggleBookmark: (item: Omit<AyahBookmark, 'savedAt'>) => void;
  toggleHadithBookmark: (item: Omit<HadithBookmark, 'savedAt'>) => void;
  setLastRead: (pos: Omit<LastReadPosition, 'updatedAt'>) => void;
  clearBookmarks: () => void;
  clearHadithBookmarks: () => void;
  replaceState: (next: ReadingState) => void;
}

const BookmarksContext = createContext<BookmarksContextValue | null>(null);

export function BookmarksProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ReadingState>(loadReadingState);

  useEffect(() => {
    saveReadingState(state);
  }, [state]);

  const bookmarkedSet = useMemo(
    () => new Set(state.bookmarks.map((b) => b.verseKey)),
    [state.bookmarks],
  );

  const hadithBookmarkedSet = useMemo(
    () => new Set(state.hadithBookmarks.map((b) => b.hadithKey)),
    [state.hadithBookmarks],
  );

  const isBookmarked = useCallback(
    (verseKey: string) => bookmarkedSet.has(verseKey),
    [bookmarkedSet],
  );

  const isHadithBookmarked = useCallback(
    (hadithKey: string) => hadithBookmarkedSet.has(hadithKey),
    [hadithBookmarkedSet],
  );

  const toggleBookmark = useCallback(
    (item: Omit<AyahBookmark, 'savedAt'>) => {
      setState((prev) => {
        const exists = prev.bookmarks.some((b) => b.verseKey === item.verseKey);
        if (exists) {
          return {
            ...prev,
            bookmarks: prev.bookmarks.filter((b) => b.verseKey !== item.verseKey),
          };
        }
        return {
          ...prev,
          bookmarks: [{ ...item, savedAt: Date.now() }, ...prev.bookmarks],
        };
      });
    },
    [],
  );

  const toggleHadithBookmark = useCallback(
    (item: Omit<HadithBookmark, 'savedAt'>) => {
      setState((prev) => {
        const exists = prev.hadithBookmarks.some(
          (b) => b.hadithKey === item.hadithKey,
        );
        if (exists) {
          return {
            ...prev,
            hadithBookmarks: prev.hadithBookmarks.filter(
              (b) => b.hadithKey !== item.hadithKey,
            ),
          };
        }
        const nextBookmark: HadithBookmark = {
          ...item,
          hadithKey: item.hadithKey.trim(),
          excerpt: item.excerpt.trim().slice(0, MAX_HADITH_EXCERPT_LENGTH),
          savedAt: Date.now(),
        };
        return {
          ...prev,
          hadithBookmarks: [nextBookmark, ...prev.hadithBookmarks],
        };
      });
    },
    [],
  );

  const setLastRead = useCallback(
    (pos: Omit<LastReadPosition, 'updatedAt'>) => {
      setState((prev) => ({
        ...prev,
        lastRead: {
          ...pos,
          updatedAt: Date.now(),
        },
      }));
    },
    [],
  );

  const clearBookmarks = useCallback(() => {
    setState((prev) => ({
      ...prev,
      bookmarks: [],
    }));
  }, []);

  const clearHadithBookmarks = useCallback(() => {
    setState((prev) => ({
      ...prev,
      hadithBookmarks: [],
    }));
  }, []);

  const replaceState = useCallback((next: ReadingState) => {
    setState(sanitizeReadingState(next));
  }, []);

  const value = useMemo<BookmarksContextValue>(
    () => ({
      state,
      bookmarks: state.bookmarks,
      hadithBookmarks: state.hadithBookmarks,
      lastRead: state.lastRead,
      isBookmarked,
      isHadithBookmarked,
      toggleBookmark,
      toggleHadithBookmark,
      setLastRead,
      clearBookmarks,
      clearHadithBookmarks,
      replaceState,
    }),
    [
      state,
      isBookmarked,
      isHadithBookmarked,
      toggleBookmark,
      toggleHadithBookmark,
      setLastRead,
      clearBookmarks,
      clearHadithBookmarks,
      replaceState,
    ],
  );

  return (
    <BookmarksContext.Provider value={value}>
      {children}
    </BookmarksContext.Provider>
  );
}

export function useBookmarks(): BookmarksContextValue {
  const ctx = useContext(BookmarksContext);
  if (!ctx) {
    throw new Error('useBookmarks must be used within a BookmarksProvider');
  }
  return ctx;
}
