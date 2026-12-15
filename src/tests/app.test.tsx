import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { clearAllPacks } from '../services/offlineDb';
import {
  AUDIO_STORAGE_KEY,
  AudioPlayerProvider,
  type AudioElementLike,
} from '../store/audioPlayer';
import { BOOKMARKS_STORAGE_KEY, BookmarksProvider } from '../store/bookmarks';
import { PreferencesProvider, PREFS_STORAGE_KEY } from '../store/preferences';
import { WORSHIP_STORAGE_KEY, WorshipTrackerProvider } from '../store/worshipTracker';
import App, { parseRouteFromHash } from '../App';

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

function renderApp(fetchImpl: typeof fetch = createMockFetch()) {
  return render(
    <PreferencesProvider>
      <BookmarksProvider>
        <WorshipTrackerProvider>
          <AudioPlayerProvider createAudio={createFakeAudio}>
            <App fetchImpl={fetchImpl} />
          </AudioPlayerProvider>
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

  it('renders Settings locally without Cloud Sync buttons while keeping Prayer Reminders and AI Settings', () => {
    window.location.hash = '#/settings';
    renderApp();

    expect(screen.getByText('Prayer Reminders')).toBeTruthy();
    expect(screen.getByText('AI Study Assistant (BYOK)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sign in with Google' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sync now' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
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

  it('renders Backup & Restore card in Settings in EN and BN', () => {
    window.location.hash = '#/settings';
    renderApp();

    expect(screen.getByText('Backup & Restore')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download Backup (.json)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy JSON' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Import Backup (.json)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Paste JSON' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }));

    expect(screen.getByText('ব্যাকআপ ও পুনরুদ্ধার')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ব্যাকআপ ডাউনলোড (.json)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'JSON কপি করুন' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ব্যাকআপ ইমপোর্ট (.json)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'JSON পেস্ট করুন' })).toBeTruthy();
  });

  it('shows an alert on invalid backup JSON via Paste JSON without modifying existing state or localStorage', () => {
    const initialPrefs = { theme: 'dark', lang: 'en', arabicScript: 'uthmani' };
    const initialWorship = {
      days: {
        '2026-12-15': {
          date: '2026-12-15',
          prayers: { fajr: true, dhuhr: false, asr: false, maghrib: false, isha: false },
          ayahsRead: 12,
          studyMinutes: 20,
          updatedAt: 1700000000000,
        },
      },
      dailyAyahGoal: 15,
    };
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(initialPrefs));
    window.localStorage.setItem(WORSHIP_STORAGE_KEY, JSON.stringify(initialWorship));
    window.location.hash = '#/settings';
    renderApp();

    fireEvent.click(screen.getByRole('button', { name: 'Paste JSON' }));
    const textarea = screen.getByLabelText('Paste backup JSON');
    fireEvent.change(textarea, { target: { value: '{invalid-json' } });
    fireEvent.click(screen.getByRole('button', { name: 'Restore from JSON' }));

    expect(screen.getByRole('alert').textContent).toContain('Invalid JSON');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(JSON.parse(window.localStorage.getItem(PREFS_STORAGE_KEY) ?? '{}')).toEqual(
      initialPrefs,
    );
    expect(JSON.parse(window.localStorage.getItem(WORSHIP_STORAGE_KEY) ?? '{}')).toEqual(
      initialWorship,
    );
  });

  it('shows overwrite confirmation on valid backup JSON, supports Cancel, and restores live state while preserving Gemini API key', () => {
    const aiPrefsRaw = JSON.stringify({
      apiKey: 'AIzaTestSecretKey',
      model: 'gemini-2.5-flash',
    });
    window.localStorage.setItem('noorsakinah_ai_prefs_v1', aiPrefsRaw);
    window.location.hash = '#/settings';
    renderApp();

    const backupJson = JSON.stringify({
      app: 'noor-sakinah',
      version: 1,
      exportedAt: '2026-12-15T10:00:00.000Z',
      data: {
        prefs: { theme: 'dark', lang: 'bn', arabicScript: 'uthmani' },
        audio: { reciterId: 'husary', autoAdvance: false },
        reading: {
          bookmarks: [
            {
              verseKey: '2:255',
              surah: 2,
              ayah: 255,
              surahName: 'Al-Baqarah',
              savedAt: 1700000000000,
            },
          ],
          hadithBookmarks: [],
          lastRead: null,
        },
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Paste JSON' }));
    fireEvent.change(screen.getByLabelText('Paste backup JSON'), {
      target: { value: backupJson },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Restore from JSON' }));

    const confirmDialog = screen.getByRole('alertdialog');
    expect(within(confirmDialog).getByText('Confirm Backup Restore')).toBeTruthy();

    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.lang).toBe('en');

    fireEvent.click(screen.getByRole('button', { name: 'Restore from JSON' }));
    const confirmDialogAgain = screen.getByRole('alertdialog');
    fireEvent.click(within(confirmDialogAgain).getByRole('button', { name: 'Confirm Restore' }));

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.lang).toBe('bn');
    expect(screen.getByRole('heading', { name: 'সেটিংস' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('ব্যাকআপ সফলভাবে পুনরুদ্ধার হয়েছে।');

    expect(JSON.parse(window.localStorage.getItem(PREFS_STORAGE_KEY) ?? '{}')).toEqual({
      theme: 'dark',
      lang: 'bn',
      arabicScript: 'uthmani',
    });
    expect(JSON.parse(window.localStorage.getItem(AUDIO_STORAGE_KEY) ?? '{}')).toEqual({
      reciterId: 'husary',
      autoAdvance: false,
    });
    expect(JSON.parse(window.localStorage.getItem(BOOKMARKS_STORAGE_KEY) ?? '{}')).toMatchObject({
      bookmarks: [{ verseKey: '2:255', surah: 2, ayah: 255, surahName: 'Al-Baqarah' }],
    });
    expect(window.localStorage.getItem('noorsakinah_ai_prefs_v1')).toBe(aiPrefsRaw);
  });

  it('copies valid noor-sakinah JSON via Copy JSON while excluding noorsakinah_ai_prefs_v1', async () => {
    window.localStorage.setItem(
      'noorsakinah_ai_prefs_v1',
      JSON.stringify({ apiKey: 'AIzaShouldNeverBeCopied', model: 'gemini-2.5-flash' }),
    );
    const writeText = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    try {
      window.location.hash = '#/settings';
      renderApp();

      fireEvent.click(screen.getByRole('button', { name: 'Copy JSON' }));

      await waitFor(() => {
        expect(writeText).toHaveBeenCalledTimes(1);
      });
      const copiedText = writeText.mock.calls[0][0] as string;
      const parsed = JSON.parse(copiedText) as {
        app: string;
        version: number;
        data: Record<string, unknown>;
      };
      expect(parsed.app).toBe('noor-sakinah');
      expect(parsed.version).toBe(1);
      expect(parsed.data).toHaveProperty('prefs');
      expect(copiedText).not.toContain('AIzaShouldNeverBeCopied');
      expect(copiedText).not.toContain('noorsakinah_ai_prefs_v1');
      expect(screen.getByRole('status').textContent).toContain(
        'Backup JSON copied to clipboard.',
      );
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
    }
  });
});
