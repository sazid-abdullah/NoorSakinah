import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TASBIH_STORAGE_KEY,
  getAdhkarByCategory,
  getVerseOfTheDay,
} from '../services/dailyContent';
import {
  clearAllPacks,
  closeOfflineDb,
  saveVerifiedPack,
} from '../services/offlineDb';
import { PRAYER_PREFS_STORAGE_KEY } from '../services/prayerTimesApi';
import { BOOKMARKS_STORAGE_KEY, BookmarksProvider } from '../store/bookmarks';
import { PREFS_STORAGE_KEY, PreferencesProvider } from '../store/preferences';
import { WorshipTrackerProvider } from '../store/worshipTracker';
import { StudyView } from '../views/StudyView';
import { TodayView } from '../views/TodayView';

function createPrayerPayload(overrides?: {
  gregorianDate?: string;
  fajr?: string;
  sunrise?: string;
  dhuhr?: string;
  asr?: string;
  maghrib?: string;
  isha?: string;
  hijriDay?: string;
  hijriMonthEn?: string;
  hijriYear?: string;
}) {
  return {
    code: 200,
    status: 'OK',
    data: [
      {
        timings: {
          Fajr: overrides?.fajr ?? '04:47 (+06)',
          Sunrise: overrides?.sunrise ?? '06:05 (+06)',
          Dhuhr: overrides?.dhuhr ?? '11:51 (+06)',
          Asr: overrides?.asr ?? '15:44 (+06)',
          Maghrib: overrides?.maghrib ?? '17:37 (+06)',
          Isha: overrides?.isha ?? '18:54 (+06)',
        },
        date: {
          readable: '29 Nov 2026',
          gregorian: {
            date: overrides?.gregorianDate ?? '29-11-2026',
          },
          hijri: {
            day: overrides?.hijriDay ?? '18',
            month: {
              en: overrides?.hijriMonthEn ?? 'Jumādā al-ākhirah',
              ar: 'جُمادى الآخرة',
            },
            year: overrides?.hijriYear ?? '1448',
          },
        },
        meta: {
          timezone: 'Asia/Dhaka',
        },
      },
    ],
  };
}

function createMockPrayerFetch(
  overrides?: Parameters<typeof createPrayerPayload>[0],
) {
  return vi.fn<typeof fetch>(async () => {
    return new Response(JSON.stringify(createPrayerPayload(overrides)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
}

describe('TodayView', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await clearAllPacks();
  });

  afterEach(() => {
    closeOfflineDb();
  });

  it('toggles all 5 prayers, updates 5 / 5 and streak, logs ayahs/minutes, and triggers Continue Reading CTA', async () => {
    const onOpenSurah = vi.fn();
    const onOpenQuran = vi.fn();
    const fixedNow = new Date(2026, 10, 29, 13, 0);
    const fetchMock = createMockPrayerFetch();

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={onOpenSurah}
              onOpenQuran={onOpenQuran}
              fetchImpl={fetchMock}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    expect(await screen.findByText('4:47 AM')).toBeTruthy();
    expect(screen.getByText('0 / 5')).toBeTruthy();

    const salatGroup = screen.getByRole('group', { name: 'Daily Salat' });
    for (const name of ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']) {
      fireEvent.click(within(salatGroup).getByRole('button', { name }));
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

  it('calls onOpenSurah when lastRead exists in BookmarksProvider', async () => {
    window.localStorage.setItem(
      BOOKMARKS_STORAGE_KEY,
      JSON.stringify({
        bookmarks: [],
        lastRead: { surah: 2, ayah: 255, surahName: 'Al-Baqarah', updatedAt: 1000 },
      }),
    );

    const onOpenSurah = vi.fn();
    const onOpenQuran = vi.fn();
    const fixedNow = new Date(2026, 10, 29, 13, 0);

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={onOpenSurah}
              onOpenQuran={onOpenQuran}
              fetchImpl={createMockPrayerFetch()}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    expect(await screen.findByText('4:47 AM')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Al-Baqarah (2:255)' }));
    expect(onOpenSurah).toHaveBeenCalledWith(2);
    expect(onOpenQuran).not.toHaveBeenCalled();
  });

  it('clamps <progress> aria-valuenow to dailyAyahGoal when ayahsRead exceeds goal', async () => {
    const fixedNow = new Date(2026, 10, 29, 13, 0);

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={vi.fn()}
              onOpenQuran={vi.fn()}
              fetchImpl={createMockPrayerFetch()}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    expect(await screen.findByText('4:47 AM')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '+10 Ayahs' }));
    fireEvent.click(screen.getByRole('button', { name: '+5 Ayahs' }));

    expect(screen.getByText('Goal: 15 / 10')).toBeTruthy();
    const progress = screen.getByRole('progressbar') as HTMLProgressElement;
    expect(progress.getAttribute('aria-valuenow')).toBe('10');
    expect(progress.value).toBe(10);
  });

  it('renders Dhaka Hanafi 12h times, Sunrise, Hijri date, and Next Prayer countdown in EN and BN', async () => {
    const fixedNow = new Date(2026, 10, 29, 13, 0);
    const fetchMock = createMockPrayerFetch();

    const { unmount } = render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={vi.fn()}
              onOpenQuran={vi.fn()}
              fetchImpl={fetchMock}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    const prayerSection = screen.getByRole('region', { name: 'Prayer Times' });
    const expectedEnDate = new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(fixedNow);
    expect(await within(prayerSection).findByText('18 Jumādā al-ākhirah 1448 AH')).toBeTruthy();
    expect(within(prayerSection).getByText(expectedEnDate)).toBeTruthy();
    expect(prayerSection.querySelector('.prayer-hijri-meta')?.textContent).toBe(
      `${expectedEnDate} • 18 Jumādā al-ākhirah 1448 AH`,
    );
    expect(within(prayerSection).queryByText('Karachi (18°)')).toBeNull();
    expect(within(prayerSection).getByText('4:47 AM')).toBeTruthy();
    expect(within(prayerSection).getByText('Sunrise')).toBeTruthy();
    expect(within(prayerSection).getByText('6:05 AM')).toBeTruthy();
    expect(within(prayerSection).getByText('11:51 AM')).toBeTruthy();
    expect(within(prayerSection).getByText('5:37 PM')).toBeTruthy();
    expect(within(prayerSection).getByText('6:54 PM')).toBeTruthy();

    const nextBanner = prayerSection.querySelector('.prayer-next-banner')!;
    expect(within(nextBanner as HTMLElement).getByText('Next Prayer')).toBeTruthy();
    expect(within(nextBanner as HTMLElement).getByText('Asr')).toBeTruthy();
    expect(within(nextBanner as HTMLElement).getByText('3:44 PM')).toBeTruthy();
    expect(within(nextBanner as HTMLElement).getByText('in 2h 44m')).toBeTruthy();

    const highlightedTile = prayerSection.querySelector('[data-next="true"]')!;
    expect(highlightedTile).toBeTruthy();
    expect(within(highlightedTile as HTMLElement).getByText('Asr')).toBeTruthy();
    expect(within(highlightedTile as HTMLElement).getByText('3:44 PM')).toBeTruthy();

    unmount();

    window.localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({ theme: 'light', lang: 'bn', arabicScript: 'indopak' }),
    );

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={vi.fn()}
              onOpenQuran={vi.fn()}
              fetchImpl={fetchMock}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    const bnPrayerSection = screen.getByRole('region', { name: 'নামাজের সময়সূচি' });
    const expectedBnDate = new Intl.DateTimeFormat('bn-BD', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(fixedNow);
    expect(await within(bnPrayerSection).findByText('৪:৪৭ AM')).toBeTruthy();
    expect(within(bnPrayerSection).getByText(expectedBnDate)).toBeTruthy();
    expect(within(bnPrayerSection).getByText('১৮ জমাদিউস সানি ১৪৪৮ হিজরি')).toBeTruthy();
    expect(within(bnPrayerSection).queryByText('করাচি (১৮°)')).toBeNull();
    expect(within(bnPrayerSection).getByText('সূর্যোদয়')).toBeTruthy();
    expect(within(bnPrayerSection).getByText('৬:০৫ AM')).toBeTruthy();
    expect(within(bnPrayerSection).getByText('বাকি ২ ঘণ্টা ৪৪ মি.')).toBeTruthy();
  });

  it('persists city and Asr school changes and fetches the updated AlAdhan URL', async () => {
    const fixedNow = new Date(2026, 10, 29, 13, 0);
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      const isShafi = url.includes('school=0');
      return new Response(
        JSON.stringify(
          createPrayerPayload({
            asr: isShafi ? '15:02 (+06)' : '15:44 (+06)',
          }),
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={vi.fn()}
              onOpenQuran={vi.fn()}
              fetchImpl={fetchMock}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    expect(await screen.findByText('4:47 AM')).toBeTruthy();
    expect(requestedUrls[0]).toContain('city=Dhaka&country=Bangladesh&method=1&school=1');

    fireEvent.change(screen.getByRole('combobox', { name: 'City' }), {
      target: { value: 'sylhet' },
    });

    await waitFor(() => {
      expect(
        requestedUrls.some((u) => u.includes('city=Sylhet&country=Bangladesh&method=1&school=1')),
      ).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Standard (Shafi)' }));

    expect((await screen.findAllByText('3:02 PM')).length).toBe(2);
    expect(
      requestedUrls.some((u) => u.includes('city=Sylhet&country=Bangladesh&method=1&school=0')),
    ).toBe(true);

    const saved = JSON.parse(
      window.localStorage.getItem(PRAYER_PREFS_STORAGE_KEY) ?? '{}',
    );
    expect(saved).toEqual({
      city: 'Sylhet',
      country: 'Bangladesh',
      method: 1,
      school: 0,
    });
  });

  it('shows Cached offline badge on remount with zero extra network requests', async () => {
    const fixedNow = new Date(2026, 10, 29, 13, 0);
    const firstFetch = createMockPrayerFetch();

    const { unmount } = render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={vi.fn()}
              onOpenQuran={vi.fn()}
              fetchImpl={firstFetch}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    expect(await screen.findByText('4:47 AM')).toBeTruthy();
    expect(screen.queryByText('Cached offline')).toBeNull();
    expect(firstFetch).toHaveBeenCalledTimes(1);

    unmount();

    const offlineFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error('Offline'));

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={vi.fn()}
              onOpenQuran={vi.fn()}
              fetchImpl={offlineFetch}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    expect(await screen.findByText('Cached offline')).toBeTruthy();
    expect(screen.getByText('4:47 AM')).toBeTruthy();
    expect(offlineFetch).not.toHaveBeenCalled();
  });

  it('recovers via Retry on prayer fetch error while keeping Daily Salat usable', async () => {
    const fixedNow = new Date(2026, 10, 29, 13, 0);
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(createPrayerPayload()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={vi.fn()}
              onOpenQuran={vi.fn()}
              fetchImpl={fetchMock}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    const alertBox = await screen.findByRole('alert');
    expect(
      within(alertBox).getByText('Could not load prayer times. Please try again.'),
    ).toBeTruthy();

    // Daily Salat remains interactive despite prayer fetch failure.
    const salatGroup = screen.getByRole('group', { name: 'Daily Salat' });
    fireEvent.click(within(salatGroup).getByRole('button', { name: 'Fajr' }));
    expect(screen.getByText('1 / 5')).toBeTruthy();

    fireEvent.click(within(alertBox).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('4:47 AM')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('renders deterministic Verse of the Day in EN and BN and opens the surah', async () => {
    const fixedNow = new Date(2026, 10, 30, 13, 0);
    const expectedVerse = getVerseOfTheDay(fixedNow);
    const onOpenSurah = vi.fn();

    const { unmount } = render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={onOpenSurah}
              onOpenQuran={vi.fn()}
              fetchImpl={createMockPrayerFetch({ gregorianDate: '30-11-2026' })}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    const verseSection = screen.getByRole('region', { name: 'Verse of the Day' });
    expect(within(verseSection).getByText(expectedVerse.arabic)).toBeTruthy();
    expect(within(verseSection).getByText(expectedVerse.textEn)).toBeTruthy();
    expect(
      within(verseSection).getByText(
        `${expectedVerse.surahNameEn} ${expectedVerse.surah}:${expectedVerse.ayah}`,
      ),
    ).toBeTruthy();

    fireEvent.click(within(verseSection).getByRole('button', { name: 'Read Surah' }));
    expect(onOpenSurah).toHaveBeenCalledWith(expectedVerse.surah);

    unmount();

    window.localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({ theme: 'light', lang: 'bn', arabicScript: 'indopak' }),
    );

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={vi.fn()}
              onOpenQuran={vi.fn()}
              fetchImpl={createMockPrayerFetch({ gregorianDate: '30-11-2026' })}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    const bnVerseSection = screen.getByRole('region', { name: 'আজকের আয়াত' });
    expect(within(bnVerseSection).getByText(expectedVerse.arabic)).toBeTruthy();
    expect(within(bnVerseSection).getByText(expectedVerse.textBn)).toBeTruthy();
    expect(
      within(bnVerseSection).getByText(
        `${expectedVerse.surahNameBn} ${expectedVerse.surah}:${expectedVerse.ayah}`,
      ),
    ).toBeTruthy();
  });

  it('increments Tasbih, persists across remount, switches presets, changes target to 99, reaches target badge, and resets count while keeping Today total', async () => {
    const fixedNow = new Date(2026, 10, 30, 13, 0);
    const fetchMock = createMockPrayerFetch({ gregorianDate: '30-11-2026' });

    const { unmount } = render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={vi.fn()}
              onOpenQuran={vi.fn()}
              fetchImpl={fetchMock}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    const dhikrSection = screen.getByRole('region', { name: 'Adhkar & Tasbih' });
    const tapBtn = within(dhikrSection).getByRole('button', { name: 'Tap to Count' });

    fireEvent.click(tapBtn);
    fireEvent.click(tapBtn);
    expect(within(dhikrSection).getByText('2 / 33')).toBeTruthy();
    expect(within(dhikrSection).getByText('Today: 2')).toBeTruthy();

    unmount();

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={vi.fn()}
              onOpenQuran={vi.fn()}
              fetchImpl={fetchMock}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    const remountedSection = screen.getByRole('region', { name: 'Adhkar & Tasbih' });
    expect(within(remountedSection).getByText('2 / 33')).toBeTruthy();
    expect(within(remountedSection).getByText('Today: 2')).toBeTruthy();

    // Switch preset -> resets active count to 0, keeps Today total
    fireEvent.click(within(remountedSection).getByRole('button', { name: 'Allahu Akbar' }));
    expect(within(remountedSection).getByText('0 / 34')).toBeTruthy();
    expect(within(remountedSection).getByText('Today: 2')).toBeTruthy();

    // Change target to 99
    fireEvent.click(within(remountedSection).getByRole('button', { name: '99' }));
    expect(within(remountedSection).getByText('0 / 99')).toBeTruthy();

    // Switch back to SubhanAllah (33) and tap 33 times to reach target badge
    fireEvent.click(within(remountedSection).getByRole('button', { name: 'SubhanAllah' }));
    expect(within(remountedSection).getByText('0 / 33')).toBeTruthy();
    const remountedTapBtn = within(remountedSection).getByRole('button', {
      name: 'Tap to Count',
    });
    for (let i = 0; i < 33; i += 1) {
      fireEvent.click(remountedTapBtn);
    }
    expect(within(remountedSection).getByText('33 / 33')).toBeTruthy();
    expect(within(remountedSection).getByText('Target reached')).toBeTruthy();
    expect(within(remountedSection).getByText('Today: 35')).toBeTruthy();

    // Reset active count while preserving Today total
    fireEvent.click(within(remountedSection).getByRole('button', { name: 'Reset' }));
    expect(within(remountedSection).getByText('0 / 33')).toBeTruthy();
    expect(within(remountedSection).queryByText('Target reached')).toBeNull();
    expect(within(remountedSection).getByText('Today: 35')).toBeTruthy();

    const stored = JSON.parse(
      window.localStorage.getItem(TASBIH_STORAGE_KEY) ?? '{}',
    );
    expect(stored.totalToday).toBe(35);
    expect(stored.count).toBe(0);
  });

  it('switches to Daily Adhkar mode, renders Morning/Evening/After Salat items, increments to cap, and resets', async () => {
    const fixedNow = new Date(2026, 10, 30, 13, 0);
    const morningFirst = getAdhkarByCategory('morning')[0];
    const eveningItems = getAdhkarByCategory('evening');
    const eveningThreeX = eveningItems.find((item) => item.targetCount === 3)!;
    const afterSalatFirst = getAdhkarByCategory('after-salat')[0];

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={vi.fn()}
              onOpenQuran={vi.fn()}
              fetchImpl={createMockPrayerFetch({ gregorianDate: '30-11-2026' })}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    const dhikrSection = screen.getByRole('region', { name: 'Adhkar & Tasbih' });
    fireEvent.click(within(dhikrSection).getByRole('button', { name: 'Daily Adhkar' }));

    // Morning items rendered by default
    expect(within(dhikrSection).getByText(morningFirst.transliteration)).toBeTruthy();

    // Switch to After Salat
    fireEvent.click(within(dhikrSection).getByRole('button', { name: 'After Salat' }));
    expect(within(dhikrSection).getByText(afterSalatFirst.transliteration)).toBeTruthy();

    // Switch to Evening and increment the 3x item to cap
    fireEvent.click(within(dhikrSection).getByRole('button', { name: 'Evening' }));
    const card = within(dhikrSection)
      .getByText(eveningThreeX.transliteration)
      .closest('li')!;

    expect(within(card).getByText('0 / 3')).toBeTruthy();
    const countBtn = within(card).getByRole('button', { name: 'Count' });
    fireEvent.click(countBtn);
    fireEvent.click(countBtn);
    fireEvent.click(countBtn);

    expect(within(card).getByText('3 / 3')).toBeTruthy();
    const doneBtn = within(card).getByRole('button', { name: 'Done' }) as HTMLButtonElement;
    expect(doneBtn.disabled).toBe(true);
    expect(within(dhikrSection).getByText('Today: 3')).toBeTruthy();

    // Reset dhikr item progress
    fireEvent.click(within(card).getByRole('button', { name: 'Reset' }));
    expect(within(card).getByText('0 / 3')).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Count' })).toBeTruthy();
  });

  it('records morning Tasbih tap under Day 2 before timer tick and preserves it across focus, visibilitychange, and minute rollover', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 10, 29, 23, 59, 10));
      const fetchMock = createMockPrayerFetch({ gregorianDate: '29-11-2026' });

      render(
        <PreferencesProvider>
          <BookmarksProvider>
            <WorshipTrackerProvider>
              <TodayView
                onOpenSurah={vi.fn()}
                onOpenQuran={vi.fn()}
                fetchImpl={fetchMock}
              />
            </WorshipTrackerProvider>
          </BookmarksProvider>
        </PreferencesProvider>,
      );

      const dhikrSection = screen.getByRole('region', { name: 'Adhkar & Tasbih' });
      const tapBtn = within(dhikrSection).getByRole('button', { name: 'Tap to Count' });

      fireEvent.click(tapBtn);
      fireEvent.click(tapBtn);
      expect(within(dhikrSection).getByText('2 / 33')).toBeTruthy();
      expect(within(dhikrSection).getByText('Today: 2')).toBeTruthy();

      // Move system time to Day 2 without advancing the minute timer
      vi.setSystemTime(new Date(2026, 10, 30, 5, 30, 15));

      // Tap Tasbih immediately on Day 2 before any timer or wake event fires
      fireEvent.click(tapBtn);

      expect(within(dhikrSection).getByText('1 / 33')).toBeTruthy();
      expect(within(dhikrSection).getByText('Today: 1')).toBeTruthy();

      const storedAfterTap = JSON.parse(
        window.localStorage.getItem(TASBIH_STORAGE_KEY) ?? '{}',
      );
      expect(storedAfterTap.dateKey).toBe('2026-11-30');
      expect(storedAfterTap.count).toBe(1);
      expect(storedAfterTap.totalToday).toBe(1);

      // Wake events and next minute tick must NOT wipe Day 2's count to 0
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('focus'));
        vi.advanceTimersByTime(61_000);
      });

      expect(within(dhikrSection).getByText('1 / 33')).toBeTruthy();
      expect(within(dhikrSection).getByText('Today: 1')).toBeTruthy();

      const storedAfterRollover = JSON.parse(
        window.localStorage.getItem(TASBIH_STORAGE_KEY) ?? '{}',
      );
      expect(storedAfterRollover.dateKey).toBe('2026-11-30');
      expect(storedAfterRollover.count).toBe(1);
      expect(storedAfterRollover.totalToday).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('localizes Hijri date header with Bangla digits, month name, and হিজরি in bn while preserving AH in en', async () => {
    const fixedNow = new Date(2026, 2, 15, 10, 0);
    const fetchMock = createMockPrayerFetch({
      gregorianDate: '15-03-2026',
      hijriDay: '25',
      hijriMonthEn: 'Ramaḍān',
      hijriYear: '1447',
    });

    const { unmount } = render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={vi.fn()}
              onOpenQuran={vi.fn()}
              fetchImpl={fetchMock}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    const enSection = screen.getByRole('region', { name: 'Prayer Times' });
    expect(await within(enSection).findByText('25 Ramaḍān 1447 AH')).toBeTruthy();
    unmount();

    window.localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({ theme: 'light', lang: 'bn', arabicScript: 'indopak' }),
    );

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <TodayView
              onOpenSurah={vi.fn()}
              onOpenQuran={vi.fn()}
              fetchImpl={fetchMock}
              now={fixedNow}
            />
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    const bnSection = screen.getByRole('region', { name: 'নামাজের সময়সূচি' });
    expect(await within(bnSection).findByText('২৫ রমজান ১৪৪৭ হিজরি')).toBeTruthy();
    expect(within(bnSection).queryByText('25 Ramaḍān 1447 AH')).toBeNull();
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

  it('renders Saved Hadiths, opens collection section via onOpenHadith, and removes hadith bookmark', () => {
    window.localStorage.setItem(
      BOOKMARKS_STORAGE_KEY,
      JSON.stringify({
        bookmarks: [],
        hadithBookmarks: [
          {
            hadithKey: 'bukhari:1',
            collectionId: 'bukhari',
            sectionNumber: 1,
            hadithNumber: 1,
            excerpt: 'The reward of deeds depends upon the intentions.',
            savedAt: 2000,
          },
        ],
        lastRead: null,
      }),
    );

    const onOpenHadith = vi.fn();
    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <StudyView onOpenSurah={vi.fn()} onOpenHadith={onOpenHadith} />
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    const savedHadithsSection = screen.getByRole('region', {
      name: 'Saved Hadiths',
    });
    expect(within(savedHadithsSection).getByText('Sahih al-Bukhari')).toBeTruthy();
    expect(within(savedHadithsSection).getByText('#1')).toBeTruthy();
    expect(
      within(savedHadithsSection).getByText(
        'The reward of deeds depends upon the intentions.',
      ),
    ).toBeTruthy();

    fireEvent.click(within(savedHadithsSection).getByRole('button', { name: 'Open' }));
    expect(onOpenHadith).toHaveBeenCalledWith('bukhari', 1);

    fireEvent.click(within(savedHadithsSection).getByRole('button', { name: 'Remove' }));
    expect(
      within(savedHadithsSection).getByText(
        'No hadiths saved yet. Bookmark any hadith in the Hadith reader.',
      ),
    ).toBeTruthy();
  });

  it('hides Offline Content Packs UI while keeping Saved Bookmarks and Saved Hadiths active', async () => {
    await saveVerifiedPack({
      id: 'quran:surah:1:uthmani',
      kind: 'quran',
      lang: 'ar',
      version: '1.0.0',
      rawPayload: JSON.stringify({ verses: [{ id: 1, text: 'Bismillah' }] }),
    });

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <StudyView onOpenSurah={vi.fn()} />
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    expect(screen.getByRole('region', { name: 'Saved Bookmarks' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Saved Hadiths' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Offline Content Packs' })).toBeNull();
    expect(screen.queryByText('Offline Content Packs')).toBeNull();
    expect(screen.queryByText('quran:surah:1:uthmani')).toBeNull();
  });
});
