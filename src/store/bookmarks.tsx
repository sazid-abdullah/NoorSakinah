import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export const BOOKMARKS_STORAGE_KEY = 'noorsakinah_reading_v1';

export interface AyahBookmark {
  verseKey: string;
  surah: number;
  ayah: number;
  surahName: string;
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
  lastRead: LastReadPosition | null;
}

const DEFAULT_READING_STATE: ReadingState = {
  bookmarks: [],
  lastRead: null,
};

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

function sanitizeReadingState(raw: unknown): ReadingState {
  if (typeof raw !== 'object' || raw === null) {
    return DEFAULT_READING_STATE;
  }
  const candidate = raw as Record<string, unknown>;

  const bookmarks: AyahBookmark[] = [];
  const seenKeys = new Set<string>();
  if (Array.isArray(candidate.bookmarks)) {
    for (const item of candidate.bookmarks) {
      const valid = sanitizeBookmark(item);
      if (valid && !seenKeys.has(valid.verseKey)) {
        seenKeys.add(valid.verseKey);
        bookmarks.push(valid);
      }
    }
  }

  const lastRead = sanitizeLastRead(candidate.lastRead);

  return { bookmarks, lastRead };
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
  bookmarks: AyahBookmark[];
  lastRead: LastReadPosition | null;
  isBookmarked: (verseKey: string) => boolean;
  toggleBookmark: (item: Omit<AyahBookmark, 'savedAt'>) => void;
  setLastRead: (pos: Omit<LastReadPosition, 'updatedAt'>) => void;
  clearBookmarks: () => void;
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

  const isBookmarked = useCallback(
    (verseKey: string) => bookmarkedSet.has(verseKey),
    [bookmarkedSet],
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

  const value = useMemo<BookmarksContextValue>(
    () => ({
      bookmarks: state.bookmarks,
      lastRead: state.lastRead,
      isBookmarked,
      toggleBookmark,
      setLastRead,
      clearBookmarks,
    }),
    [
      state.bookmarks,
      state.lastRead,
      isBookmarked,
      toggleBookmark,
      setLastRead,
      clearBookmarks,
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
