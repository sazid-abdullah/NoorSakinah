import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AuthUserSummary, CloudSyncAdapter } from '../services/firebaseSync';
import { clearAllPacks } from '../services/offlineDb';
import {
  AUDIO_STORAGE_KEY,
  AudioPlayerProvider,
  type AudioElementLike,
} from '../store/audioPlayer';
import { AuthSyncProvider } from '../store/authSync';
import { BookmarksProvider } from '../store/bookmarks';
import { PreferencesProvider, PREFS_STORAGE_KEY } from '../store/preferences';
import { WorshipTrackerProvider } from '../store/worshipTracker';
import App, { parseRouteFromHash } from '../App';

interface MockSyncController {
  adapter: CloudSyncAdapter;
  emitAuth: (user: AuthUserSummary | null) => void;
  signInMock: ReturnType<typeof vi.fn>;
  signOutMock: ReturnType<typeof vi.fn>;
  loadProgressMock: ReturnType<typeof vi.fn>;
  saveProgressMock: ReturnType<typeof vi.fn>;
}

function createMockSyncAdapter(configured = false): MockSyncController {
  let listener: ((user: AuthUserSummary | null) => void) | null = null;
  const loadProgressMock = vi.fn<CloudSyncAdapter['loadProgress']>(async () => null);
  const saveProgressMock = vi.fn<CloudSyncAdapter['saveProgress']>(async () => {});
  const signInMock = vi.fn<CloudSyncAdapter['signInWithGoogle']>(async () => {});
  const signOutMock = vi.fn<CloudSyncAdapter['signOut']>(async () => {});

  return {
    adapter: {
      isConfigured: configured,
      subscribeAuth: (cb) => {
        listener = cb;
        return () => {
          listener = null;
        };
      },
      signInWithGoogle: signInMock,
      signOut: signOutMock,
      loadProgress: loadProgressMock,
      saveProgress: saveProgressMock,
    },
    emitAuth: (user) => {
      listener?.(user);
    },
    signInMock,
    signOutMock,
    loadProgressMock,
    saveProgressMock,
  };
}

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

function createMockFetch(): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url.includes('/chapters')) {
      return new Response(
        JSON.stringify({
          chapters: [
            {
              id: 1,
              name_arabic: 'الفاتحة',
              name_simple: 'Al-Fatihah',
              translated_name: { name: 'The Opener' },
              revelation_place: 'makkah',
              verses_count: 7,
            },
          ],
        }),
        { status: 200 },
      );
    }

    if (url.includes('/quran/verses/')) {
      return new Response(
        JSON.stringify({
          verses: [
            {
              id: 1,
              verse_key: '1:1',
              text_indopak: 'بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ',
              text_uthmani: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
            },
          ],
        }),
        { status: 200 },
      );
    }

    if (url.endsWith('/info.json')) {
      return new Response(
        JSON.stringify({
          bukhari: {
            metadata: {
              sections: {
                '0': '',
                '1': 'Revelation',
              },
              section_details: {
                '1': { hadithnumber_first: 1, hadithnumber_last: 7 },
              },
            },
          },
        }),
        { status: 200 },
      );
    }

    if (url.includes('/sections/')) {
      if (url.includes('/ara-bukhari/')) {
        return new Response(
          JSON.stringify({
            metadata: { section: { '1': 'بدء الوحي' } },
            hadiths: [{ hadithnumber: 1, arabicnumber: 1, text: 'إنما الأعمال بالنيات' }],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          metadata: { section: { '1': 'Revelation' } },
          hadiths: [
            {
              hadithnumber: 1,
              arabicnumber: 1,
              text: 'Actions are judged by intentions.',
              grades: [],
              reference: { book: 1, hadith: 1 },
            },
          ],
        }),
        { status: 200 },
      );
    }

    if (url.includes('/editions/')) {
      return new Response(
        JSON.stringify({
          chapter: [{ verse: 1, text: 'In the name of Allah, the Entirely Merciful.' }],
        }),
        { status: 200 },
      );
    }

    if (url.includes('/calendarByCity/')) {
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, '0');
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const yyyy = now.getFullYear();
      const dateStr = `${dd}-${mm}-${yyyy}`;
      return new Response(
        JSON.stringify({
          code: 200,
          status: 'OK',
          data: [
            {
              timings: {
                Fajr: '04:47 (+06)',
                Sunrise: '06:05 (+06)',
                Dhuhr: '11:51 (+06)',
                Asr: '15:44 (+06)',
                Maghrib: '17:37 (+06)',
                Isha: '18:54 (+06)',
              },
              date: {
                readable: dateStr,
                gregorian: { date: dateStr },
                hijri: {
                  day: '19',
                  month: { en: 'Jumādā al-ākhirah', ar: 'جُمادى الآخرة' },
                  year: '1448',
                },
              },
              meta: { timezone: 'Asia/Dhaka' },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;
}

function renderApp(
  fetchImpl: typeof fetch = createMockFetch(),
  syncAdapter: CloudSyncAdapter = createMockSyncAdapter(false).adapter,
) {
  return render(
    <PreferencesProvider>
      <BookmarksProvider>
        <WorshipTrackerProvider>
          <AuthSyncProvider adapter={syncAdapter}>
            <AudioPlayerProvider createAudio={createFakeAudio}>
              <App fetchImpl={fetchImpl} />
            </AudioPlayerProvider>
          </AuthSyncProvider>
        </WorshipTrackerProvider>
      </BookmarksProvider>
    </PreferencesProvider>,
  );
}

describe('App', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    window.location.hash = '';
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.lang = '';
    await clearAllPacks();
  });

  it('renders header logo, localized app name, and defaults to Today tab', () => {
    renderApp();

    const logo = screen.getByAltText('NoorSakinah emblem') as HTMLImageElement;
    expect(logo.getAttribute('src')).toBe('./logo.png');
    expect(screen.getByText('NoorSakinah')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Today' })).toBeTruthy();
  });

  it('switches active view and updates window.location.hash when clicking tabs', () => {
    renderApp();

    const primaryNav = screen.getByRole('navigation', { name: 'Primary navigation' });
    fireEvent.click(within(primaryNav).getByRole('button', { name: 'Quran' }));

    expect(window.location.hash).toBe('#/quran');
    expect(screen.getByRole('heading', { name: 'Quran' })).toBeTruthy();

    fireEvent.click(within(primaryNav).getByRole('button', { name: 'Settings' }));
    expect(window.location.hash).toBe('#/settings');
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
  });

  it('falls back to Today tab on unknown hash', () => {
    window.location.hash = '#/unknown-route';
    renderApp();

    expect(screen.getByRole('heading', { name: 'Today' })).toBeTruthy();
  });

  it('toggles language from header quick button to Bangla (bn)', () => {
    renderApp();

    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }));

    expect(document.documentElement.lang).toBe('bn');
    expect(screen.getByText('নূরসাকিনাহ')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'আজ' })).toBeTruthy();
  });

  it('updates theme, language, and Arabic script from Settings controls', () => {
    window.location.hash = '#/settings';
    renderApp();

    fireEvent.click(screen.getByRole('button', { name: 'Midnight Emerald' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    fireEvent.click(screen.getByRole('button', { name: 'Uthmani' }));
    const savedBeforeLang = JSON.parse(window.localStorage.getItem(PREFS_STORAGE_KEY) ?? '{}');
    expect(savedBeforeLang).toEqual({
      theme: 'dark',
      lang: 'en',
      arabicScript: 'uthmani',
    });

    const langGroup = screen.getByRole('group', { name: 'Language' });
    fireEvent.click(within(langGroup).getByRole('button', { name: 'বাং' }));
    expect(document.documentElement.lang).toBe('bn');
    expect(screen.getByRole('heading', { name: 'সেটিংস' })).toBeTruthy();
  });

  it('deep-links #/quran/1 to Surah 1 reader and falls back on invalid #/quran/999', async () => {
    window.location.hash = '#/quran/1';
    renderApp();

    await waitFor(() => {
      expect(screen.getByText('In the name of Allah, the Entirely Merciful.')).toBeTruthy();
    });
    expect(screen.getByRole('heading', { name: 'Al-Fatihah' })).toBeTruthy();

    window.location.hash = '#/quran/1/';
    fireEvent(window, new HashChangeEvent('hashchange'));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Al-Fatihah' })).toBeTruthy();
    });

    window.location.hash = '#/quran/999';
    fireEvent(window, new HashChangeEvent('hashchange'));

    await waitFor(() => {
      expect(screen.getByRole('searchbox', { name: 'Search surahs' })).toBeTruthy();
    });
  });

  it('deep-links #/hadith, #/hadith/:collection, and #/hadith/:collection/:section with safe fallbacks', async () => {
    window.location.hash = '#/hadith';
    renderApp();

    expect(screen.getByRole('heading', { name: 'Hadith Collections' })).toBeTruthy();

    window.location.hash = '#/hadith/bukhari';
    fireEvent(window, new HashChangeEvent('hashchange'));

    await waitFor(() => {
      expect(screen.getByText('Revelation')).toBeTruthy();
    });

    window.location.hash = '#/hadith/bukhari/1';
    fireEvent(window, new HashChangeEvent('hashchange'));

    await waitFor(() => {
      expect(screen.getByText('Actions are judged by intentions.')).toBeTruthy();
    });
    expect(screen.getByText('إنما الأعمال بالنيات')).toBeTruthy();

    window.location.hash = '#/hadith/bukhari/abc';
    fireEvent(window, new HashChangeEvent('hashchange'));

    await waitFor(() => {
      expect(
        screen.getByRole('searchbox', { name: 'Search hadith chapters' }),
      ).toBeTruthy();
    });

    window.location.hash = '#/hadith/unknown';
    fireEvent(window, new HashChangeEvent('hashchange'));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Hadith Collections' })).toBeTruthy();
    });
  });

  it('updates Reciter and Auto-Advance in Settings and persists to localStorage', () => {
    window.location.hash = '#/settings';
    renderApp();

    const reciterGroup = screen.getByRole('group', { name: 'Reciter' });
    fireEvent.click(within(reciterGroup).getByRole('button', { name: 'Mahmoud Khalil Al-Husary' }));

    const autoAdvanceGroup = screen.getByRole('group', { name: 'Auto-advance to next ayah' });
    fireEvent.click(within(autoAdvanceGroup).getByRole('button', { name: 'Off' }));

    const savedAudioPrefs = JSON.parse(window.localStorage.getItem(AUDIO_STORAGE_KEY) ?? '{}');
    expect(savedAudioPrefs).toEqual({
      reciterId: 'husary',
      autoAdvance: false,
    });
  });

  it('shows local-only unconfigured Cloud Sync panel without Sign-In button', () => {
    window.location.hash = '#/settings';
    renderApp();

    expect(screen.getByText('Offline & Sync')).toBeTruthy();
    expect(screen.getByText('Local only (cloud sync not configured)')).toBeTruthy();
    expect(screen.getByText('Sync is optional — works locally without signing in')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sign in with Google' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sync now' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
  });

  it('shows Google Sign-In in configured signed-out mode and handles sign-in & non-blocking errors', async () => {
    window.location.hash = '#/settings';
    const controller = createMockSyncAdapter(true);
    controller.signInMock.mockRejectedValueOnce(new Error('Popup closed'));
    renderApp(createMockFetch(), controller.adapter);

    expect(screen.getByText('Local only — not signed in')).toBeTruthy();
    const signInBtn = screen.getByRole('button', { name: 'Sign in with Google' });

    fireEvent.click(signInBtn);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Popup closed');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    await waitFor(() => {
      expect(controller.signInMock).toHaveBeenCalledTimes(2);
    });
  });

  it('shows user identity, Synced status, Sync now, Sign out, and Bangla labels when signed in', async () => {
    window.location.hash = '#/settings';
    const controller = createMockSyncAdapter(true);
    renderApp(createMockFetch(), controller.adapter);

    await act(async () => {
      controller.emitAuth({
        uid: 'user-1',
        email: 'amina@example.com',
        displayName: 'Amina Rahman',
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Synced')).toBeTruthy();
    });
    expect(screen.getByText('Amina Rahman')).toBeTruthy();
    expect(screen.getByText(/Last synced:/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));
    await waitFor(() => {
      expect(controller.loadProgressMock).toHaveBeenCalledTimes(2);
      expect(controller.saveProgressMock).toHaveBeenCalledTimes(2);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }));
    expect(screen.getByText('অফলাইন ও সিঙ্ক')).toBeTruthy();
    expect(screen.getByText('সিঙ্ক সম্পন্ন')).toBeTruthy();
    expect(screen.getByText(/সাইন ইন করা অ্যাকাউন্ট:/)).toBeTruthy();
    expect(screen.getByText(/সর্বশেষ সিঙ্ক:/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'এখনই সিঙ্ক করুন' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'সাইন আউট' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'সাইন আউট' }));
    await waitFor(() => {
      expect(controller.signOutMock).toHaveBeenCalledTimes(1);
    });
  });

  it('parses deep-linked Quran ayah and Hadith item hashes safely', () => {
    expect(parseRouteFromHash('#/quran/2/153')).toEqual({
      tab: 'quran',
      surah: 2,
      ayah: 153,
      hadithCollection: null,
      hadithSection: null,
      hadithNumber: null,
    });

    expect(parseRouteFromHash('#/hadith/bukhari/1/5')).toEqual({
      tab: 'hadith',
      surah: null,
      ayah: null,
      hadithCollection: 'bukhari',
      hadithSection: 1,
      hadithNumber: 5,
    });

    expect(parseRouteFromHash('#/hadith/bukhari/h/5')).toEqual({
      tab: 'hadith',
      surah: null,
      ayah: null,
      hadithCollection: 'bukhari',
      hadithSection: null,
      hadithNumber: 5,
    });

    expect(parseRouteFromHash('#/quran/2/0')).toEqual({
      tab: 'quran',
      surah: null,
      ayah: null,
      hadithCollection: null,
      hadithSection: null,
      hadithNumber: null,
    });

    expect(parseRouteFromHash('#/hadith/bukhari/h/0')).toEqual({
      tab: 'hadith',
      surah: null,
      ayah: null,
      hadithCollection: 'bukhari',
      hadithSection: null,
      hadithNumber: null,
    });
  });

  it('auto-resolves #/hadith/bukhari/h/1 to section 1 and highlights hadith #1', async () => {
    window.location.hash = '#/hadith/bukhari/h/1';
    renderApp();

    await waitFor(() => {
      expect(screen.getByText('Actions are judged by intentions.')).toBeTruthy();
    });
    expect(window.location.hash).toBe('#/hadith/bukhari/1/1');
    const item = document.querySelector('li[data-hadith-number="1"]');
    expect(item?.getAttribute('data-highlighted')).toBe('true');
  });
});
