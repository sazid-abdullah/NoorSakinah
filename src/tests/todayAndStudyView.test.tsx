import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllPacks,
  closeOfflineDb,
  saveVerifiedPack,
} from '../services/offlineDb';
import { BOOKMARKS_STORAGE_KEY, BookmarksProvider } from '../store/bookmarks';
import { PreferencesProvider } from '../store/preferences';
import { WorshipTrackerProvider } from '../store/worshipTracker';
import { StudyView } from '../views/StudyView';
import { TodayView } from '../views/TodayView';

describe('TodayView', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await clearAllPacks();
  });

  afterEach(() => {
    closeOfflineDb();
  });

  it('toggles all 5 prayers, updates 5 / 5 and streak, logs ayahs/minutes, and triggers Continue Reading CTA', () => {
    const onOpenSurah = vi.fn();
    const onOpenQuran = vi.fn();

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView onOpenSurah={onOpenSurah} onOpenQuran={onOpenQuran} />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    expect(screen.getByText('0 / 5')).toBeTruthy();

    for (const name of ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']) {
      fireEvent.click(screen.getByRole('button', { name }));
    }

    expect(screen.getByText('5 / 5')).toBeTruthy();
    expect(screen.getAllByText('1 days').length).toBe(2);

    fireEvent.click(screen.getByRole('button', { name: '+5 Ayahs' }));
    fireEvent.click(screen.getByRole('button', { name: '+10m' }));

    expect(screen.getByText('Goal: 5 / 10')).toBeTruthy();
    expect(screen.getByText('10 min')).toBeTruthy();

    // No lastRead -> calls onOpenQuran
    fireEvent.click(screen.getByRole('button', { name: 'Open Quran Reader' }));
    expect(onOpenQuran).toHaveBeenCalledTimes(1);
    expect(onOpenSurah).not.toHaveBeenCalled();
  });

  it('calls onOpenSurah when lastRead exists in BookmarksProvider', () => {
    window.localStorage.setItem(
      BOOKMARKS_STORAGE_KEY,
      JSON.stringify({
        bookmarks: [],
        lastRead: { surah: 2, ayah: 255, surahName: 'Al-Baqarah', updatedAt: 1000 },
      }),
    );

    const onOpenSurah = vi.fn();
    const onOpenQuran = vi.fn();

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView onOpenSurah={onOpenSurah} onOpenQuran={onOpenQuran} />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Al-Baqarah (2:255)' }));
    expect(onOpenSurah).toHaveBeenCalledWith(2);
    expect(onOpenQuran).not.toHaveBeenCalled();
  });

  it('clamps <progress> aria-valuenow to dailyAyahGoal when ayahsRead exceeds goal', () => {
    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView onOpenSurah={vi.fn()} onOpenQuran={vi.fn()} />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: '+10 Ayahs' }));
    fireEvent.click(screen.getByRole('button', { name: '+5 Ayahs' }));

    expect(screen.getByText('Goal: 15 / 10')).toBeTruthy();
    const progress = screen.getByRole('progressbar') as HTMLProgressElement;
    expect(progress.getAttribute('aria-valuenow')).toBe('10');
    expect(progress.value).toBe(10);
  });
});

describe('StudyView', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await clearAllPacks();
  });

  afterEach(() => {
    closeOfflineDb();
  });

  it('renders saved bookmarks, opens surah, and removes bookmark', () => {
    window.localStorage.setItem(
      BOOKMARKS_STORAGE_KEY,
      JSON.stringify({
        bookmarks: [
          {
            verseKey: '1:1',
            surah: 1,
            ayah: 1,
            surahName: 'Al-Fatihah',
            savedAt: 1000,
          },
        ],
        lastRead: null,
      }),
    );

    const onOpenSurah = vi.fn();
    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <StudyView onOpenSurah={onOpenSurah} />
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    expect(screen.getByText('Al-Fatihah')).toBeTruthy();
    expect(screen.getByText('1:1')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(onOpenSurah).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(
      screen.getByText('No bookmarks saved yet. Bookmark any ayah in the Quran reader.'),
    ).toBeTruthy();
  });

  it('displays verified IndexedDB packs with SHA-256 prefix, deletes a pack, and clears all packs', async () => {
    const p1 = await saveVerifiedPack({
      id: 'quran:surah:1:uthmani',
      kind: 'quran',
      lang: 'ar',
      version: '1.0.0',
      rawPayload: JSON.stringify({ verses: [{ id: 1, text: 'Bismillah' }] }),
    });
    const p2 = await saveVerifiedPack({
      id: 'tafsir:en:1',
      kind: 'tafsir',
      lang: 'en',
      version: '1.0.0',
      rawPayload: JSON.stringify({ ayahs: [{ ayah: 1, text: 'Tafsir text' }] }),
    });

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <StudyView onOpenSurah={vi.fn()} />
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    expect(await screen.findByText('quran:surah:1:uthmani')).toBeTruthy();
    expect(screen.getByText('tafsir:en:1')).toBeTruthy();
    expect(screen.getByText(p1.sha256.slice(0, 8))).toBeTruthy();
    expect(screen.getByText(p2.sha256.slice(0, 8))).toBeTruthy();
    expect(screen.getByText(/Storage used: \d+ B/)).toBeTruthy();

    const firstPackItem = screen.getByText('quran:surah:1:uthmani').closest('li')!;
    fireEvent.click(within(firstPackItem).getByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(screen.queryByText('quran:surah:1:uthmani')).toBeNull();
    });
    expect(screen.getByText('tafsir:en:1')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Clear Offline Cache' }));

    await waitFor(() => {
      expect(
        screen.getByText(
          'No offline packs cached yet. Open surahs or tafsir to cache them for offline use.',
        ),
      ).toBeTruthy();
    });
    expect(screen.getByText('Storage used: 0 B')).toBeTruthy();
  });
});
