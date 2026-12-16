import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { t } from '../i18n/translations';
import { MAX_BACKUP_BYTES } from '../services/backup';
import { clearAllPacks } from '../services/offlineDb';
import {
  AUDIO_STORAGE_KEY,
  AudioPlayerProvider,
  type AudioElementLike,
} from '../store/audioPlayer';
import { BOOKMARKS_STORAGE_KEY, BookmarksProvider } from '../store/bookmarks';
import { PreferencesProvider, PREFS_STORAGE_KEY } from '../store/preferences';
import { WORSHIP_STORAGE_KEY, WorshipTrackerProvider } from '../store/worshipTracker';
import App, { INTRO_SEEN_SESSION_KEY, parseRouteFromHash } from '../App';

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
    window.sessionStorage.clear();
    window.location.hash = '';
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.lang = '';
    await clearAllPacks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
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

  it('parses and resolves fractional hadith deep-links (#/hadith/muslim/h/8.1 and #/hadith/muslim/1/8.1)', async () => {
    expect(parseRouteFromHash('#/hadith/muslim/h/8.1')).toEqual({
      tab: 'hadith',
      surah: null,
      ayah: null,
      hadithCollection: 'muslim',
      hadithSection: null,
      hadithNumber: 8.1,
    });

    expect(parseRouteFromHash('#/hadith/muslim/1/8.1')).toEqual({
      tab: 'hadith',
      surah: null,
      ayah: null,
      hadithCollection: 'muslim',
      hadithSection: 1,
      hadithNumber: 8.1,
    });

    const fractionalFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/info.json')) {
        return new Response(
          JSON.stringify({
            muslim: {
              metadata: {
                sections: { '1': 'The Book of Faith' },
                section_details: {
                  '1': { hadithnumber_first: 8, hadithnumber_last: 222 },
                },
              },
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/eng-muslim/sections/1.min.json')) {
        return new Response(
          JSON.stringify({
            metadata: { section: { '1': 'The Book of Faith' } },
            hadiths: [
              {
                hadithnumber: 8.1,
                arabicnumber: 8.1,
                text: 'Fractional Muslim hadith 8.1 narration.',
                grades: [],
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/ara-muslim/sections/1.min.json')) {
        return new Response(
          JSON.stringify({
            metadata: { section: { '1': 'الإيمان' } },
            hadiths: [{ hadithnumber: 8.1, arabicnumber: 8.1, text: 'حديث الإيمان' }],
          }),
          { status: 200 },
        );
      }
      return new Response('Not Found', { status: 404 });
    }) as typeof fetch;

    window.location.hash = '#/hadith/muslim/h/8.1';
    renderApp(fractionalFetch);

    await waitFor(() => {
      expect(screen.getByText('Fractional Muslim hadith 8.1 narration.')).toBeTruthy();
    });
    expect(window.location.hash).toBe('#/hadith/muslim/1/8.1');
    const item = document.querySelector('li[data-hadith-number="8.1"]');
    expect(item?.getAttribute('data-highlighted')).toBe('true');
  });

  it('auto-resolving #/hadith/bukhari/h/2057 uses history.replaceState and re-opens cleanly after switching EN -> BN', async () => {
    const bukhari2057Fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/info.json')) {
        return new Response(
          JSON.stringify({
            bukhari: {
              metadata: {
                sections: { '34': 'Sales and Trade' },
                section_details: {
                  '34': { hadithnumber_first: 2047, hadithnumber_last: 2238 },
                },
              },
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/eng-bukhari/sections/34.min.json')) {
        return new Response(
          JSON.stringify({
            metadata: { section: { '34': 'Sales and Trade' } },
            hadiths: [
              {
                hadithnumber: 2057,
                arabicnumber: 2057,
                text: 'English Bukhari 2057 narration.',
                grades: [],
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/ben-bukhari/sections/34.min.json')) {
        return new Response(
          JSON.stringify({
            metadata: { section: { '34': 'ক্রয়-বিক্রয়' } },
            hadiths: [
              {
                hadithnumber: 2057,
                arabicnumber: 2057,
                text: 'বাংলা বুখারী ২০৫৭ হাদিস।',
                grades: [],
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/ara-bukhari/sections/34.min.json')) {
        return new Response(
          JSON.stringify({
            metadata: { section: { '34': 'البيوع' } },
            hadiths: [{ hadithnumber: 2057, arabicnumber: 2057, text: 'البيعان بالخيار' }],
          }),
          { status: 200 },
        );
      }
      return new Response('Not Found', { status: 404 });
    }) as typeof fetch;

    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');

    window.location.hash = '#/hadith/bukhari/h/2057';
    renderApp(bukhari2057Fetch);

    await waitFor(() => {
      expect(screen.getByText('English Bukhari 2057 narration.')).toBeTruthy();
    });
    expect(replaceStateSpy).toHaveBeenCalledWith(null, '', '#/hadith/bukhari/34/2057');
    expect(window.location.hash).toBe('#/hadith/bukhari/34/2057');
    expect(
      document.querySelector('li[data-hadith-number="2057"]')?.getAttribute('data-highlighted'),
    ).toBe('true');

    // Switch EN -> BN
    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }));
    await waitFor(() => {
      expect(screen.getByText('বাংলা বুখারী ২০৫৭ হাদিস।')).toBeTruthy();
    });

    // Re-open the exact same citation (#/hadith/bukhari/h/2057) after switching to BN
    replaceStateSpy.mockClear();
    window.location.hash = '#/hadith/bukhari/h/2057';
    fireEvent(window, new HashChangeEvent('hashchange'));

    await waitFor(() => {
      expect(window.location.hash).toBe('#/hadith/bukhari/34/2057');
      expect(screen.getByText('বাংলা বুখারী ২০৫৭ হাদিস।')).toBeTruthy();
    });
    expect(replaceStateSpy).toHaveBeenCalledWith(null, '', '#/hadith/bukhari/34/2057');
    expect(
      document.querySelector('li[data-hadith-number="2057"]')?.getAttribute('data-highlighted'),
    ).toBe('true');
  });

  it('falls back to document.execCommand("copy") when navigator.clipboard is unavailable', async () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const originalExecCommand = Object.getOwnPropertyDescriptor(document, 'execCommand');
    const execCommandMock = vi.fn().mockReturnValue(true);

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      writable: true,
      value: execCommandMock,
    });

    try {
      window.location.hash = '#/settings';
      renderApp();

      fireEvent.click(screen.getByRole('button', { name: 'Copy JSON' }));

      await waitFor(() => {
        expect(execCommandMock).toHaveBeenCalledWith('copy');
      });
      expect(screen.getByRole('status').textContent).toContain(
        t('en', 'backupCopiedNotice'),
      );
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
      if (originalExecCommand) {
        Object.defineProperty(document, 'execCommand', originalExecCommand);
      } else {
        Reflect.deleteProperty(document, 'execCommand');
      }
    }
  });

  it('handles Download Backup in Capacitor Android WebView via navigator.share and falls back to clipboard copy without blob download', async () => {
    const win = window as Window & { Capacitor?: { isNativePlatform?: () => boolean } };
    const originalCapacitor = Object.getOwnPropertyDescriptor(window, 'Capacitor');
    const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share');
    const originalCanShare = Object.getOwnPropertyDescriptor(navigator, 'canShare');
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const createObjectURLSpy = vi.fn().mockReturnValue('blob:mock');

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectURLSpy,
    });

    try {
      window.location.hash = '#/settings';
      const view = renderApp();

      // Simulate Capacitor Android WebView after initial mount
      Object.defineProperty(window, 'Capacitor', {
        configurable: true,
        writable: true,
        value: { isNativePlatform: () => true },
      });

      // 1. With navigator.share available
      const shareMock = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        writable: true,
        value: shareMock,
      });
      Object.defineProperty(navigator, 'canShare', {
        configurable: true,
        writable: true,
        value: vi.fn().mockReturnValue(true),
      });

      fireEvent.click(screen.getByRole('button', { name: 'Download Backup (.json)' }));

      await waitFor(() => {
        expect(shareMock).toHaveBeenCalledTimes(1);
      });
      expect(createObjectURLSpy).not.toHaveBeenCalled();
      expect(screen.getByRole('status').textContent).toContain(
        t('en', 'backupExportedNotice'),
      );

      // 2. Without navigator.share -> falls back to clipboard copy
      const writeTextMock = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        writable: true,
        value: undefined,
      });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: writeTextMock },
      });

      fireEvent.click(screen.getByRole('button', { name: 'Download Backup (.json)' }));

      await waitFor(() => {
        expect(writeTextMock).toHaveBeenCalledTimes(1);
      });
      expect(createObjectURLSpy).not.toHaveBeenCalled();
      expect(screen.getByRole('status').textContent).toContain(
        t('en', 'backupCopiedNotice'),
      );
      expect(screen.getByRole('status').textContent).not.toContain(
        t('en', 'backupExportedNotice'),
      );

      // Restore window.Capacitor before unmount so cleanup stays on web mode
      if (originalCapacitor) {
        Object.defineProperty(window, 'Capacitor', originalCapacitor);
      } else {
        delete win.Capacitor;
      }
      view.unmount();
    } finally {
      if (originalCapacitor) {
        Object.defineProperty(window, 'Capacitor', originalCapacitor);
      } else {
        delete win.Capacitor;
      }
      if (originalShare) {
        Object.defineProperty(navigator, 'share', originalShare);
      } else {
        Reflect.deleteProperty(navigator, 'share');
      }
      if (originalCanShare) {
        Object.defineProperty(navigator, 'canShare', originalCanShare);
      } else {
        Reflect.deleteProperty(navigator, 'canShare');
      }
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
      if (originalCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
      } else {
        Reflect.deleteProperty(URL, 'createObjectURL');
      }
    }
  });

  it('rejects oversized backup files before reading them into memory', async () => {
    window.location.hash = '#/settings';
    renderApp();

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    const oversizedFile = new File(['{}'], 'huge.json', { type: 'application/json' });
    Object.defineProperty(oversizedFile, 'size', { value: MAX_BACKUP_BYTES + 1 });
    const textSpy = vi.fn().mockResolvedValue('{}');
    Object.defineProperty(oversizedFile, 'text', { value: textSpy });

    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain(
        t('en', 'backupErrorTooLarge'),
      );
    });
    expect(textSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('plays the logo launch intro once per session, unmounts cleanly, and skips when reduced motion is enabled', () => {
    expect(INTRO_SEEN_SESSION_KEY).toBe('noorsakinah_intro_seen_v1');

    // 1. First launch (empty sessionStorage): renders intro, sets session flag, unmounts on timer
    vi.useFakeTimers();
    try {
      const firstView = renderApp();

      const intro = document.querySelector('.launch-intro');
      expect(intro).toBeTruthy();
      expect(intro?.getAttribute('aria-hidden')).toBe('true');
      expect(intro?.getAttribute('role')).toBe('presentation');

      const introLogo = intro?.querySelector('img.launch-intro-logo') as HTMLImageElement | null;
      expect(introLogo).toBeTruthy();
      expect(introLogo?.getAttribute('alt')).toBe('');
      expect(introLogo?.getAttribute('src')).toBe('./logo.png');

      expect(window.sessionStorage.getItem(INTRO_SEEN_SESSION_KEY)).toBe('1');

      act(() => {
        vi.advanceTimersByTime(1500);
      });
      expect(document.querySelector('.launch-intro')).toBeTruthy();

      act(() => {
        vi.advanceTimersByTime(850);
      });
      expect(document.querySelector('.launch-intro')).toBeNull();

      firstView.unmount();
    } finally {
      vi.useRealTimers();
    }

    // 2. Subsequent render in the same session: does not replay
    const secondView = renderApp();
    expect(document.querySelector('.launch-intro')).toBeNull();
    secondView.unmount();

    // 3. Fresh session: unmounts cleanly on overlay animationEnd (and ignores bubbled child animationEnd)
    window.sessionStorage.clear();
    const thirdView = renderApp();
    const freshIntro = document.querySelector('.launch-intro');
    expect(freshIntro).toBeTruthy();
    const freshLogo = freshIntro?.querySelector('.launch-intro-logo');
    expect(freshLogo).toBeTruthy();

    fireEvent.animationEnd(freshLogo!);
    expect(document.querySelector('.launch-intro')).toBeTruthy();

    fireEvent.animationEnd(freshIntro!);
    expect(document.querySelector('.launch-intro')).toBeNull();
    thirdView.unmount();

    // 4. Reduced motion preference: skipped immediately even with empty sessionStorage
    window.sessionStorage.clear();
    const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)',
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    try {
      const reducedView = renderApp();
      expect(document.querySelector('.launch-intro')).toBeNull();
      reducedView.unmount();
    } finally {
      if (originalMatchMedia) {
        Object.defineProperty(window, 'matchMedia', originalMatchMedia);
      } else {
        Reflect.deleteProperty(window, 'matchMedia');
      }
    }
  });

  it('switches tabs on horizontal swipe with live drag, edge damping, snap-back, and ignores vertical scrolls or open drawers', () => {
    window.sessionStorage.setItem(INTRO_SEEN_SESSION_KEY, '1');
    renderApp();

    const main = screen.getByRole('main');
    const getTrack = () => document.querySelector('.tab-carousel-track') as HTMLElement | null;

    expect(screen.getByRole('heading', { name: 'Today' })).toBeTruthy();
    expect(getTrack()?.style.transform).toBe('translate3d(-0%, 0, 0)');

    const swipeMain = (startX: number, startY: number, dx: number, dy: number) => {
      fireEvent.touchStart(main, {
        touches: [{ clientX: startX, clientY: startY }],
      });
      fireEvent.touchEnd(main, {
        changedTouches: [{ clientX: startX + dx, clientY: startY + dy }],
      });
    };

    const parseDragOffsetPx = (transform: string): number => {
      const match = /translate3d\(calc\(-?\d+%\s*\+\s*([-\d.]+)px\)/.exec(transform);
      return match ? Number(match[1]) : 0;
    };

    // Live horizontal drag translates .tab-carousel-track in real time, and releasing a short drag (dx = -25) snaps back
    fireEvent.touchStart(main, {
      touches: [{ clientX: 200, clientY: 200 }],
    });
    fireEvent.touchMove(main, {
      touches: [{ clientX: 175, clientY: 202 }],
    });
    const shortDragTransform = getTrack()?.style.transform ?? '';
    expect(shortDragTransform).toContain('translate3d(calc(-0% + ');
    expect(parseDragOffsetPx(shortDragTransform)).toBe(-25);

    fireEvent.touchEnd(main, {
      changedTouches: [{ clientX: 175, clientY: 202 }],
    });
    expect(window.location.hash).toBe('');
    expect(screen.getByRole('heading', { name: 'Today' })).toBeTruthy();
    expect(getTrack()?.style.transform).toBe('translate3d(-0%, 0, 0)');

    // Edge rubber-band damping on Today (dragging past left edge dx = +100 vs in-bounds dx = -100)
    fireEvent.touchStart(main, {
      touches: [{ clientX: 150, clientY: 200 }],
    });
    fireEvent.touchMove(main, {
      touches: [{ clientX: 250, clientY: 202 }],
    });
    const edgeDragMagnitude = Math.abs(parseDragOffsetPx(getTrack()?.style.transform ?? ''));
    fireEvent.touchCancel(main);
    expect(getTrack()?.style.transform).toBe('translate3d(-0%, 0, 0)');

    fireEvent.touchStart(main, {
      touches: [{ clientX: 250, clientY: 200 }],
    });
    fireEvent.touchMove(main, {
      touches: [{ clientX: 150, clientY: 202 }],
    });
    const inBoundsDragMagnitude = Math.abs(parseDragOffsetPx(getTrack()?.style.transform ?? ''));
    expect(edgeDragMagnitude).toBeGreaterThan(0);
    expect(edgeDragMagnitude).toBeLessThan(inBoundsDragMagnitude);
    fireEvent.touchCancel(main);
    expect(getTrack()?.style.transform).toBe('translate3d(-0%, 0, 0)');

    // Swipe left (dx = -100, dy = 8): today -> quran
    swipeMain(220, 200, -100, 8);
    expect(window.location.hash).toBe('#/quran');
    expect(screen.getByRole('heading', { name: 'Quran' })).toBeTruthy();
    expect(getTrack()?.style.transform).toBe('translate3d(-100%, 0, 0)');

    // Swipe right (dx = 100, dy = 5): quran -> today
    swipeMain(100, 200, 100, 5);
    expect(window.location.hash).toBe('#/today');
    expect(screen.getByRole('heading', { name: 'Today' })).toBeTruthy();
    expect(getTrack()?.style.transform).toBe('translate3d(-0%, 0, 0)');

    // Diagonal / vertical scroll (dx = -70, dy = 120): must NOT switch tabs
    swipeMain(220, 200, -70, 120);
    expect(window.location.hash).toBe('#/today');
    expect(screen.getByRole('heading', { name: 'Today' })).toBeTruthy();

    // Open AI drawer and swipe left: must NOT switch tabs while drawer is open
    fireEvent.click(screen.getByRole('button', { name: t('en', 'aiButtonAria') }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    swipeMain(220, 200, -100, 6);
    expect(window.location.hash).toBe('#/today');
    expect(screen.getByRole('heading', { name: 'Today' })).toBeTruthy();
  });

  it('keeps the outgoing slide mounted during tab transitions and unmounts it after transitionend or the 300ms timer', () => {
    window.sessionStorage.setItem(INTRO_SEEN_SESSION_KEY, '1');
    renderApp();

    const track = document.querySelector('.tab-carousel-track') as HTMLElement | null;
    expect(track).toBeTruthy();
    expect(document.querySelectorAll('.tab-carousel-slide')).toHaveLength(5);
    expect(document.querySelector('.tab-slide-outgoing')).toBeNull();

    const primaryNav = screen.getByRole('navigation', { name: 'Primary navigation' });
    fireEvent.click(within(primaryNav).getByRole('button', { name: 'Quran' }));

    expect(screen.getByRole('heading', { name: 'Quran' })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(track?.style.transform).toBe('translate3d(-100%, 0, 0)');

    const outgoingAfterClick = document.querySelector('.tab-slide-outgoing');
    expect(outgoingAfterClick).toBeTruthy();
    expect(outgoingAfterClick?.querySelector('span.page-title')?.textContent).toBe('Today');

    const transitionEndEvent = new Event('transitionend', { bubbles: true });
    Object.defineProperty(transitionEndEvent, 'propertyName', { value: 'transform' });
    fireEvent(track!, transitionEndEvent);

    expect(document.querySelector('.tab-slide-outgoing')).toBeNull();

    vi.useFakeTimers();
    try {
      fireEvent.click(within(primaryNav).getByRole('button', { name: 'Hadith' }));
      expect(track?.style.transform).toBe('translate3d(-200%, 0, 0)');
      expect(document.querySelector('.tab-slide-outgoing')).toBeTruthy();

      act(() => {
        vi.advanceTimersByTime(300);
      });

      expect(document.querySelector('.tab-slide-outgoing')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
