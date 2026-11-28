import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { clearAllPacks } from '../services/offlineDb';
import {
  AUDIO_STORAGE_KEY,
  AudioPlayerProvider,
  type AudioElementLike,
} from '../store/audioPlayer';
import { BookmarksProvider } from '../store/bookmarks';
import { PreferencesProvider, PREFS_STORAGE_KEY } from '../store/preferences';
import { WorshipTrackerProvider } from '../store/worshipTracker';
import App from '../App';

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

    if (url.includes('/editions/')) {
      return new Response(
        JSON.stringify({
          chapter: [{ verse: 1, text: 'In the name of Allah, the Entirely Merciful.' }],
        }),
        { status: 200 },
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
});
