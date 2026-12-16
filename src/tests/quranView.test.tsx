import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAllPacks, closeOfflineDb } from '../services/offlineDb';
import { AudioPlayerProvider, type AudioElementLike } from '../store/audioPlayer';
import {
  BOOKMARKS_STORAGE_KEY,
  BookmarksProvider,
  buildHadithBookmarkKey,
  useBookmarks,
} from '../store/bookmarks';
import { PreferencesProvider, usePreferences } from '../store/preferences';
import { QuranView, type QuranViewProps } from '../views/QuranView';

function createFakeAudio(): AudioElementLike {
  return {
    src: '',
    paused: true,
    play: () => Promise.resolve(),
    pause: () => {},
    load: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createMockFetch() {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    if (url.includes('/chapters?language=en')) {
      return jsonResponse({
        chapters: [
          {
            id: 1,
            name_arabic: 'الفاتحة',
            name_simple: 'Al-Fatihah',
            translated_name: { name: 'The Opener' },
            revelation_place: 'makkah',
            verses_count: 7,
          },
          {
            id: 112,
            name_arabic: 'الإخلاص',
            name_simple: 'Al-Ikhlas',
            translated_name: { name: 'The Sincerity' },
            revelation_place: 'makkah',
            verses_count: 4,
          },
        ],
      });
    }
    if (url.includes('/verses/indopak?chapter_number=1')) {
      return jsonResponse({
        verses: [
          { verse_key: '1:1', text_indopak: 'بِسۡمِ اللّٰہِ الرَّحۡمٰنِ الرَّحِیۡمِ' },
        ],
      });
    }
    if (url.includes('/verses/uthmani?chapter_number=1')) {
      return jsonResponse({
        verses: [
          { verse_key: '1:1', text_uthmani: 'بِسْمِ اللَّهِ الرَّحْمَـٰنِ الرَّحِيمِ' },
        ],
      });
    }
    if (url.includes('/editions/eng-ummmuhammad/1.min.json')) {
      return jsonResponse({
        chapter: [
          {
            verse: 1,
            text: 'In the name of Allah, the Entirely Merciful, the Especially Merciful.',
          },
        ],
      });
    }
    if (url.includes('/editions/ben-muhiuddinkhan/1.min.json')) {
      return jsonResponse({
        chapter: [{ verse: 1, text: 'পরম করুণাময় অসীম দয়ালু আল্লাহর নামে শুরু করছি' }],
      });
    }
    throw new Error(`Unexpected URL: ${url}`);
  });
}

function BookmarksHarness() {
  const {
    bookmarks,
    hadithBookmarks,
    lastRead,
    isBookmarked,
    isHadithBookmarked,
    toggleBookmark,
    toggleHadithBookmark,
    setLastRead,
    clearBookmarks,
    clearHadithBookmarks,
  } = useBookmarks();

  const hadithKey = buildHadithBookmarkKey('bukhari', 1);

  return (
    <div>
      <span data-testid="bm-count">{bookmarks.length}</span>
      <span data-testid="bm-1-1">{String(isBookmarked('1:1'))}</span>
      <span data-testid="hbm-count">{hadithBookmarks.length}</span>
      <span data-testid="hbm-bukhari-1">{String(isHadithBookmarked(hadithKey))}</span>
      <span data-testid="hbm-excerpt">{hadithBookmarks[0]?.excerpt ?? ''}</span>
      <span data-testid="last-read">
        {lastRead ? `${lastRead.surah}:${lastRead.ayah}` : 'none'}
      </span>
      <button
        type="button"
        onClick={() =>
          toggleBookmark({
            verseKey: '1:1',
            surah: 1,
            ayah: 1,
            surahName: 'Al-Fatihah',
          })
        }
      >
        Toggle 1:1
      </button>
      <button
        type="button"
        onClick={() =>
          toggleHadithBookmark({
            hadithKey,
            collectionId: 'bukhari',
            sectionNumber: 1,
            hadithNumber: 1,
            excerpt: `  ${'A'.repeat(180)}  `,
          })
        }
      >
        Toggle Hadith
      </button>
      <button
        type="button"
        onClick={() =>
          setLastRead({ surah: 112, ayah: 2, surahName: 'Al-Ikhlas' })
        }
      >
        Set LastRead
      </button>
      <button type="button" onClick={clearBookmarks}>
        Clear
      </button>
      <button type="button" onClick={clearHadithBookmarks}>
        Clear Hadith
      </button>
    </div>
  );
}

function QuranWithPrefsControls(props: QuranViewProps) {
  const { setArabicScript, setLang } = usePreferences();
  return (
    <div>
      <button type="button" onClick={() => setArabicScript('uthmani')}>
        Switch Uthmani
      </button>
      <button type="button" onClick={() => setLang('bn')}>
        Switch Bangla
      </button>
      <QuranView {...props} />
    </div>
  );
}

describe('BookmarksProvider', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await clearAllPacks();
  });

  afterEach(() => {
    closeOfflineDb();
  });

  it('toggles bookmarks, updates lastRead, and persists across re-mounts', () => {
    const { unmount } = render(
      <BookmarksProvider>
        <BookmarksHarness />
      </BookmarksProvider>,
    );

    expect(screen.getByTestId('bm-count').textContent).toBe('0');
    expect(screen.getByTestId('last-read').textContent).toBe('none');

    fireEvent.click(screen.getByText('Toggle 1:1'));
    expect(screen.getByTestId('bm-count').textContent).toBe('1');
    expect(screen.getByTestId('bm-1-1').textContent).toBe('true');

    fireEvent.click(screen.getByText('Set LastRead'));
    expect(screen.getByTestId('last-read').textContent).toBe('112:2');

    unmount();

    render(
      <BookmarksProvider>
        <BookmarksHarness />
      </BookmarksProvider>,
    );

    expect(screen.getByTestId('bm-count').textContent).toBe('1');
    expect(screen.getByTestId('bm-1-1').textContent).toBe('true');
    expect(screen.getByTestId('last-read').textContent).toBe('112:2');

    fireEvent.click(screen.getByText('Toggle 1:1'));
    expect(screen.getByTestId('bm-count').textContent).toBe('0');
    expect(screen.getByTestId('bm-1-1').textContent).toBe('false');
  });

  it('recovers cleanly from corrupt localStorage JSON or invalid entries', () => {
    window.localStorage.setItem(BOOKMARKS_STORAGE_KEY, '{not-valid-json');
    const { unmount } = render(
      <BookmarksProvider>
        <BookmarksHarness />
      </BookmarksProvider>,
    );
    expect(screen.getByTestId('bm-count').textContent).toBe('0');
    expect(screen.getByTestId('last-read').textContent).toBe('none');
    unmount();

    window.localStorage.setItem(
      BOOKMARKS_STORAGE_KEY,
      JSON.stringify({
        bookmarks: [{ verseKey: '999:1', surah: 999, ayah: 1, surahName: 'Bad', savedAt: 1 }],
        lastRead: { surah: 0, ayah: 1, surahName: 'Bad', updatedAt: 1 },
      }),
    );

    render(
      <BookmarksProvider>
        <BookmarksHarness />
      </BookmarksProvider>,
    );
    expect(screen.getByTestId('bm-count').textContent).toBe('0');
    expect(screen.getByTestId('last-read').textContent).toBe('none');
  });

  it('throws a clear error when useBookmarks is called outside BookmarksProvider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<BookmarksHarness />)).toThrow(
      'useBookmarks must be used within a BookmarksProvider',
    );
    spy.mockRestore();
  });

  it('toggles, caps excerpt, persists, clears, and sanitizes Hadith bookmarks', () => {
    const { unmount } = render(
      <BookmarksProvider>
        <BookmarksHarness />
      </BookmarksProvider>,
    );

    expect(screen.getByTestId('hbm-count').textContent).toBe('0');
    expect(screen.getByTestId('hbm-bukhari-1').textContent).toBe('false');

    fireEvent.click(screen.getByText('Toggle Hadith'));
    expect(screen.getByTestId('hbm-count').textContent).toBe('1');
    expect(screen.getByTestId('hbm-bukhari-1').textContent).toBe('true');
    expect(screen.getByTestId('hbm-excerpt').textContent?.length).toBe(160);

    unmount();

    const remount = render(
      <BookmarksProvider>
        <BookmarksHarness />
      </BookmarksProvider>,
    );
    expect(screen.getByTestId('hbm-count').textContent).toBe('1');
    expect(screen.getByTestId('hbm-bukhari-1').textContent).toBe('true');

    fireEvent.click(screen.getByText('Clear Hadith'));
    expect(screen.getByTestId('hbm-count').textContent).toBe('0');
    remount.unmount();

    window.localStorage.setItem(
      BOOKMARKS_STORAGE_KEY,
      JSON.stringify({
        bookmarks: [],
        hadithBookmarks: [
          {
            hadithKey: 'muslim:1',
            collectionId: 'muslim',
            sectionNumber: 1,
            hadithNumber: 1,
            excerpt: 'Valid',
            savedAt: 100,
          },
          {
            hadithKey: 'muslim:1',
            collectionId: 'muslim',
            sectionNumber: 1,
            hadithNumber: 1,
            excerpt: 'Duplicate',
            savedAt: 200,
          },
          {
            hadithKey: 'bad:1',
            collectionId: 'invalid',
            sectionNumber: 1,
            hadithNumber: 1,
            excerpt: 'Bad collection',
            savedAt: 300,
          },
          {
            hadithKey: 'bukhari:0',
            collectionId: 'bukhari',
            sectionNumber: -1,
            hadithNumber: 0,
            excerpt: 'Bad numbers',
            savedAt: 400,
          },
        ],
        lastRead: null,
      }),
    );

    render(
      <BookmarksProvider>
        <BookmarksHarness />
      </BookmarksProvider>,
    );
    expect(screen.getByTestId('hbm-count').textContent).toBe('1');
    expect(screen.getByTestId('hbm-excerpt').textContent).toBe('Valid');
  });
});

describe('QuranView', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await clearAllPacks();
  });

  afterEach(() => {
    closeOfflineDb();
  });

  it('loads and filters surahs by number, English name, and Arabic name', async () => {
    const fetchMock = createMockFetch();
    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <AudioPlayerProvider createAudio={createFakeAudio}>
            <QuranView fetchImpl={fetchMock} />
          </AudioPlayerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    expect(await screen.findByText('Al-Fatihah')).toBeTruthy();
    expect(screen.getByText('Al-Ikhlas')).toBeTruthy();

    const searchInput = screen.getByRole('searchbox');

    fireEvent.change(searchInput, { target: { value: '112' } });
    expect(screen.queryByText('Al-Fatihah')).toBeNull();
    expect(screen.getByText('Al-Ikhlas')).toBeTruthy();

    fireEvent.change(searchInput, { target: { value: 'fatihah' } });
    expect(screen.getByText('Al-Fatihah')).toBeTruthy();
    expect(screen.queryByText('Al-Ikhlas')).toBeNull();

    fireEvent.change(searchInput, { target: { value: 'الإخلاص' } });
    expect(screen.queryByText('Al-Fatihah')).toBeNull();
    expect(screen.getByText('Al-Ikhlas')).toBeTruthy();
  });

  it('opens a surah, renders RTL Arabic + translation, re-fetches on script/lang change, toggles bookmark, and fires onOpenTafsir', async () => {
    const fetchMock = createMockFetch();
    const onOpenTafsir = vi.fn();

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <AudioPlayerProvider createAudio={createFakeAudio}>
            <QuranWithPrefsControls
              fetchImpl={fetchMock}
              onOpenTafsir={onOpenTafsir}
            />
          </AudioPlayerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    fireEvent.click(await screen.findByText('Al-Fatihah'));

    const indopakEl = await screen.findByText(
      'بِسۡمِ اللّٰہِ الرَّحۡمٰنِ الرَّحِیۡمِ',
    );
    expect(indopakEl.getAttribute('dir')).toBe('rtl');
    expect(indopakEl.getAttribute('lang')).toBe('ar');
    expect(
      screen.getByText(
        'In the name of Allah, the Entirely Merciful, the Especially Merciful.',
      ),
    ).toBeTruthy();

    // Toggle bookmark
    const bookmarkBtn = screen.getByRole('button', { name: 'Add ayah bookmark' });
    expect(bookmarkBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(bookmarkBtn);
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Remove ayah bookmark' }).getAttribute('aria-pressed'),
      ).toBe('true');
    });

    // Open Tafsir callback (Surah mode + per-ayah mode)
    fireEvent.click(screen.getByRole('button', { name: 'Surah Tafsir' }));
    expect(onOpenTafsir).toHaveBeenCalledWith(1, null, 'Al-Fatihah', 1);

    fireEvent.click(screen.getByRole('button', { name: 'Tafsir' }));
    expect(onOpenTafsir).toHaveBeenCalledWith(1, 1, 'Al-Fatihah', 1);

    // Switch script to Uthmani -> re-fetches Uthmani text
    fireEvent.click(screen.getByText('Switch Uthmani'));
    expect(
      await screen.findByText('بِسْمِ اللَّهِ الرَّحْمَـٰنِ الرَّحِيمِ'),
    ).toBeTruthy();

    // Switch language to Bangla -> re-fetches Bangla translation
    fireEvent.click(screen.getByText('Switch Bangla'));
    expect(
      await screen.findByText('পরম করুণাময় অসীম দয়ালু আল্লাহর নামে শুরু করছি'),
    ).toBeTruthy();
  });

  it('shows error state on fetch failure and recovers on Retry click', async () => {
    let shouldFail = true;
    const baseFetch = createMockFetch();
    const flakyFetch = vi.fn<typeof fetch>(async (input, init) => {
      if (shouldFail) {
        return jsonResponse({ error: 'temporary' }, 500);
      }
      return baseFetch(input, init);
    });

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <AudioPlayerProvider createAudio={createFakeAudio}>
            <QuranView fetchImpl={flakyFetch} />
          </AudioPlayerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    expect(
      await screen.findByText('Could not load Quran data. Please try again.'),
    ).toBeTruthy();

    shouldFail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Al-Fatihah')).toBeTruthy();
  });

  it('plays an ayah, highlights it with data-active="true", and toggles Play/Pause', async () => {
    const fetchMock = createMockFetch();
    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <AudioPlayerProvider createAudio={createFakeAudio}>
            <QuranView selectedSurah={1} fetchImpl={fetchMock} />
          </AudioPlayerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    await screen.findByText(
      'In the name of Allah, the Entirely Merciful, the Especially Merciful.',
    );

    const playBtn = screen.getByRole('button', { name: 'Play' });
    fireEvent.click(playBtn);

    const pauseBtn = await screen.findByRole('button', { name: 'Pause' });
    expect(pauseBtn).toBeTruthy();

    const activeCard = pauseBtn.closest('li');
    expect(activeCard?.getAttribute('data-active')).toBe('true');
    expect(activeCard?.classList.contains('ayah-card-active')).toBe(true);

    fireEvent.click(pauseBtn);
    expect(await screen.findByRole('button', { name: 'Play' })).toBeTruthy();
  });

  it('keeps Play Surah disabled while verses are loading and enables it once loaded', async () => {
    let resolveVerses!: (res: Response) => void;
    const versesPromise = new Promise<Response>((resolve) => {
      resolveVerses = resolve;
    });
    const baseFetch = createMockFetch();
    const deferredFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes('/verses/')) {
        return versesPromise;
      }
      return baseFetch(input, init);
    });

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <AudioPlayerProvider createAudio={createFakeAudio}>
            <QuranView selectedSurah={1} fetchImpl={deferredFetch} />
          </AudioPlayerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    const playSurahBtn = screen.getByRole('button', {
      name: 'Play Surah',
    }) as HTMLButtonElement;
    expect(playSurahBtn.disabled).toBe(true);

    resolveVerses(
      jsonResponse({
        verses: [
          { verse_key: '1:1', text_indopak: 'بِسۡمِ اللّٰہِ الرَّحۡمٰنِ الرَّحِیۡمِ' },
        ],
      }),
    );

    await waitFor(() => {
      expect(playSurahBtn.disabled).toBe(false);
    });
  });

  it('highlights and scrolls to targetAyah once without crashing when scrollIntoView is undefined', async () => {
    const fetchMock = createMockFetch();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const scrollIntoViewMock = vi.fn();

    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollIntoViewMock,
    });

    try {
      const first = render(
        <PreferencesProvider>
          <BookmarksProvider>
            <AudioPlayerProvider createAudio={createFakeAudio}>
              <QuranView selectedSurah={1} targetAyah={1} fetchImpl={fetchMock} />
            </AudioPlayerProvider>
          </BookmarksProvider>
        </PreferencesProvider>,
      );

      await screen.findByText(
        'In the name of Allah, the Entirely Merciful, the Especially Merciful.',
      );

      const ayahCard = document.querySelector('li[data-ayah="1"]');
      expect(ayahCard).toBeTruthy();
      expect(ayahCard?.getAttribute('data-highlighted')).toBe('true');
      expect(ayahCard?.classList.contains('ayah-card-active')).toBe(true);
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
      expect(scrollIntoViewMock).toHaveBeenCalledWith({
        behavior: 'smooth',
        block: 'center',
      });

      // Toggling bookmark should not re-trigger scrollIntoView
      fireEvent.click(screen.getByRole('button', { name: 'Add ayah bookmark' }));
      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: 'Remove ayah bookmark' }),
        ).toBeTruthy();
      });
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);

      first.unmount();

      // When scrollIntoView is undefined, rendering with targetAyah does not crash
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        writable: true,
        value: undefined,
      });

      render(
        <PreferencesProvider>
          <BookmarksProvider>
            <AudioPlayerProvider createAudio={createFakeAudio}>
              <QuranView selectedSurah={1} targetAyah={1} fetchImpl={fetchMock} />
            </AudioPlayerProvider>
          </BookmarksProvider>
        </PreferencesProvider>,
      );

      await screen.findByText(
        'In the name of Allah, the Entirely Merciful, the Especially Merciful.',
      );
      expect(
        document.querySelector('li[data-ayah="1"]')?.getAttribute('data-highlighted'),
      ).toBe('true');
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        writable: true,
        value: originalScrollIntoView,
      });
    }
  });

  it('re-scrolls to targetAyah after language/script switches load and when navigationNonce increments', async () => {
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const scrollIntoViewMock = vi.fn();

    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollIntoViewMock,
    });

    let resolveBn!: (res: Response) => void;
    const bnPromise = new Promise<Response>((resolve) => {
      resolveBn = resolve;
    });

    const baseFetch = createMockFetch();
    const deferredFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes('/editions/ben-muhiuddinkhan/1.min.json')) {
        return bnPromise;
      }
      return baseFetch(input, init);
    });

    try {
      const view = render(
        <PreferencesProvider>
          <BookmarksProvider>
            <AudioPlayerProvider createAudio={createFakeAudio}>
              <QuranWithPrefsControls
                selectedSurah={1}
                targetAyah={1}
                navigationNonce={0}
                fetchImpl={deferredFetch}
              />
            </AudioPlayerProvider>
          </BookmarksProvider>
        </PreferencesProvider>,
      );

      await screen.findByText(
        'In the name of Allah, the Entirely Merciful, the Especially Merciful.',
      );
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);

      // Switch EN -> BN while BN fetch is pending: must NOT scroll on stale EN DOM
      fireEvent.click(screen.getByText('Switch Bangla'));
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);

      // Resolve BN translation -> scrolls after Bangla verses load
      resolveBn(
        jsonResponse({
          chapter: [{ verse: 1, text: 'পরম করুণাময় অসীম দয়ালু আল্লাহর নামে শুরু করছি' }],
        }),
      );
      await screen.findByText('পরম করুণাময় অসীম দয়ালু আল্লাহর নামে শুরু করছি');
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(2);

      // Switch indopak -> uthmani -> scrolls after Uthmani verses load
      fireEvent.click(screen.getByText('Switch Uthmani'));
      await screen.findByText('بِسْمِ اللَّهِ الرَّحْمَـٰنِ الرَّحِيمِ');
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(3);

      // Increment navigationNonce for the same ayah -> re-scrolls
      view.rerender(
        <PreferencesProvider>
          <BookmarksProvider>
            <AudioPlayerProvider createAudio={createFakeAudio}>
              <QuranWithPrefsControls
                selectedSurah={1}
                targetAyah={1}
                navigationNonce={1}
                fetchImpl={deferredFetch}
              />
            </AudioPlayerProvider>
          </BookmarksProvider>
        </PreferencesProvider>,
      );
      await waitFor(() => {
        expect(scrollIntoViewMock).toHaveBeenCalledTimes(4);
      });

      view.unmount();
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        writable: true,
        value: originalScrollIntoView,
      });
    }
  });
});
