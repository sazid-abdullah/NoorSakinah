import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { clearAllPacks, closeOfflineDb } from '../services/offlineDb';
import {
  PRAYER_NOTIF_STORAGE_KEY,
  buildUpcomingPrayerNotifications,
  type PrayerNotificationBridge,
  type PrayerNotificationPermission,
} from '../services/prayerNotifications';
import { PRAYER_PREFS_STORAGE_KEY } from '../services/prayerTimesApi';
import { AudioPlayerProvider, type AudioElementLike } from '../store/audioPlayer';
import { BookmarksProvider } from '../store/bookmarks';
import { PreferencesProvider } from '../store/preferences';
import { WorshipTrackerProvider } from '../store/worshipTracker';

const FIXED_NOW = new Date(2026, 10, 30, 10, 0);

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

function makeAlAdhanPayload(gregorianDates: string[], fajr = '04:47 (+06)') {
  return {
    code: 200,
    status: 'OK',
    data: gregorianDates.map((dateStr) => ({
      timings: {
        Fajr: fajr,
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
    })),
  };
}

function createMockPrayerFetch() {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    const isChattogram = url.toLowerCase().includes('chattogram');
    const fajr = isChattogram ? '04:40 (+06)' : '04:47 (+06)';

    if (url.includes('/calendarByCity/2026/11')) {
      return new Response(JSON.stringify(makeAlAdhanPayload(['30-11-2026'], fajr)), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('/calendarByCity/2026/12')) {
      return new Response(JSON.stringify(makeAlAdhanPayload(['01-12-2026'], fajr)), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response('Not Found', { status: 404 });
  });
}

function createMockBridge(options?: {
  supported?: boolean;
  initialPermission?: PrayerNotificationPermission;
  requestResult?: PrayerNotificationPermission;
}) {
  const supported = options?.supported ?? true;
  let permission: PrayerNotificationPermission = supported
    ? (options?.initialPermission ?? 'prompt')
    : 'unsupported';

  const checkPermission = vi.fn(async () => permission);
  const requestPermission = vi.fn(async () => {
    permission = options?.requestResult ?? 'granted';
    return permission;
  });
  const cancelAllPrayerNotifications = vi.fn(async () => {});
  const syncPrayerNotifications = vi.fn<
    PrayerNotificationBridge['syncPrayerNotifications']
  >(async (schedules, prefs, lang, nowArg) => {
    if (!supported || permission !== 'granted' || !prefs.enabled) {
      return { scheduledCount: 0, permission };
    }
    const items = buildUpcomingPrayerNotifications(schedules, prefs, lang, nowArg);
    return { scheduledCount: items.length, permission: 'granted' };
  });

  const bridge: PrayerNotificationBridge = {
    isSupported: () => supported,
    checkPermission,
    requestPermission,
    cancelAllPrayerNotifications,
    syncPrayerNotifications,
  };

  return {
    bridge,
    checkPermission,
    requestPermission,
    cancelAllPrayerNotifications,
    syncPrayerNotifications,
  };
}

function renderAppWithBridge(
  bridge: PrayerNotificationBridge,
  fetchImpl: typeof fetch,
  nowOverride: Date = FIXED_NOW,
) {
  return render(
    <PreferencesProvider>
      <BookmarksProvider>
        <WorshipTrackerProvider>
          <AudioPlayerProvider createAudio={createFakeAudio}>
            <App
              notificationBridge={bridge}
              fetchImpl={fetchImpl}
              now={nowOverride}
            />
          </AudioPlayerProvider>
        </WorshipTrackerProvider>
      </BookmarksProvider>
    </PreferencesProvider>,
  );
}

describe('Prayer Reminders Settings UI & auto-sync', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    window.location.hash = '#/settings';
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.lang = '';
    await clearAllPacks();
  });

  afterEach(() => {
    closeOfflineDb();
    vi.restoreAllMocks();
  });

  it('shows Android-only note, hides controls, and never syncs or fetches on static web', async () => {
    const mockFetch = createMockPrayerFetch();
    const mock = createMockBridge({ supported: false });

    renderAppWithBridge(mock.bridge, mockFetch);

    const notifTitle = screen.getByText('Prayer Reminders');
    const notifCard = notifTitle.closest('.sync-card') as HTMLElement;
    expect(notifCard).toBeTruthy();
    expect(
      within(notifCard).getByText(
        'Prayer reminders are available in the NoorSakinah Android app.',
      ),
    ).toBeTruthy();
    expect(within(notifCard).getByText('Off')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enable Reminders' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Notify for prayers' })).toBeNull();

    await waitFor(() => {
      expect(mock.syncPrayerNotifications).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  it('opts in on native, loads current + next month on Nov 30, schedules reminders, and shows active count', async () => {
    const mockFetch = createMockPrayerFetch();
    const mock = createMockBridge({
      supported: true,
      initialPermission: 'prompt',
      requestResult: 'granted',
    });

    renderAppWithBridge(mock.bridge, mockFetch);

    const enableBtn = await screen.findByRole('button', { name: 'Enable Reminders' });
    fireEvent.click(enableBtn);

    await waitFor(() => {
      expect(mock.requestPermission).toHaveBeenCalledTimes(1);
      expect(mock.syncPrayerNotifications).toHaveBeenCalledTimes(1);
    });

    const saved = JSON.parse(
      window.localStorage.getItem(PRAYER_NOTIF_STORAGE_KEY) ?? '{}',
    );
    expect(saved.enabled).toBe(true);

    const fetchedUrls = mockFetch.mock.calls.map((call) => String(call[0]));
    expect(fetchedUrls.some((u) => u.includes('/calendarByCity/2026/11'))).toBe(true);
    expect(fetchedUrls.some((u) => u.includes('/calendarByCity/2026/12'))).toBe(true);

    const [syncedSchedules] = mock.syncPrayerNotifications.mock.calls[0];
    expect(syncedSchedules.map((s) => s.dateKey)).toEqual([
      '2026-11-30',
      '2026-12-01',
    ]);

    // On 2026-11-30 10:00: Dhuhr/Asr/Maghrib/Isha (4) + 2026-12-01 all 5 prayers (5) = 9
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText('Upcoming reminders scheduled: 9')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Disable Reminders' })).toBeTruthy();
  });

  it('keeps enabled=false, displays denied alert, and does not schedule when permission is denied', async () => {
    const mockFetch = createMockPrayerFetch();
    const mock = createMockBridge({
      supported: true,
      initialPermission: 'prompt',
      requestResult: 'denied',
    });

    renderAppWithBridge(mock.bridge, mockFetch);

    fireEvent.click(await screen.findByRole('button', { name: 'Enable Reminders' }));

    await waitFor(() => {
      expect(mock.requestPermission).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Permission denied')).toBeTruthy();
    });

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain(
      'Notification permission is blocked. Allow notifications for NoorSakinah in Android Settings.',
    );

    const rawSaved = window.localStorage.getItem(PRAYER_NOTIF_STORAGE_KEY);
    if (rawSaved !== null) {
      expect(JSON.parse(rawSaved).enabled).toBe(false);
    }
    expect(mock.syncPrayerNotifications).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Notify for prayers' })).toBeNull();
  });

  it('surfaces notifEnableFailed alert instead of failing silently when requestPermission returns unsupported', async () => {
    const mockFetch = createMockPrayerFetch();
    const mock = createMockBridge({
      supported: true,
      initialPermission: 'prompt',
      requestResult: 'unsupported',
    });

    renderAppWithBridge(mock.bridge, mockFetch);

    fireEvent.click(await screen.findByRole('button', { name: 'Enable Reminders' }));

    await waitFor(() => {
      expect(mock.requestPermission).toHaveBeenCalledTimes(1);
    });

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(
      'Could not enable reminders. Check notification permission in Android Settings.',
    );

    const rawSaved = window.localStorage.getItem(PRAYER_NOTIF_STORAGE_KEY);
    if (rawSaved !== null) {
      expect(JSON.parse(rawSaved).enabled).toBe(false);
    }
    expect(mock.syncPrayerNotifications).not.toHaveBeenCalled();
  });

  it('re-syncs on prayer toggle, lead time, Bangla switch, TodayView city change, and cancels on disable', async () => {
    const mockFetch = createMockPrayerFetch();
    const mock = createMockBridge({
      supported: true,
      initialPermission: 'granted',
      requestResult: 'granted',
    });

    renderAppWithBridge(mock.bridge, mockFetch);

    fireEvent.click(await screen.findByRole('button', { name: 'Enable Reminders' }));
    await waitFor(() => {
      expect(mock.syncPrayerNotifications).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Upcoming reminders scheduled: 9')).toBeTruthy();
    });

    // 1. Toggle Fajr off -> removes 2026-12-01 Fajr -> 8 scheduled
    const prayersGroup = screen.getByRole('group', { name: 'Notify for prayers' });
    const fajrBtn = within(prayersGroup).getByRole('button', { name: 'Fajr' });
    fireEvent.click(fajrBtn);

    await waitFor(() => {
      expect(mock.syncPrayerNotifications).toHaveBeenCalledTimes(2);
      expect(screen.getByText('Upcoming reminders scheduled: 8')).toBeTruthy();
    });
    expect(fajrBtn.getAttribute('aria-pressed')).toBe('false');
    expect(
      JSON.parse(window.localStorage.getItem(PRAYER_NOTIF_STORAGE_KEY) ?? '{}').prayers.fajr,
    ).toBe(false);

    // 2. Select 10m early
    const leadGroup = screen.getByRole('group', { name: 'Reminder timing' });
    const lead10Btn = within(leadGroup).getByRole('button', { name: '10m early' });
    fireEvent.click(lead10Btn);

    await waitFor(() => {
      expect(mock.syncPrayerNotifications).toHaveBeenCalledTimes(3);
    });
    expect(lead10Btn.getAttribute('aria-pressed')).toBe('true');
    expect(mock.syncPrayerNotifications.mock.calls[2][1].leadMinutes).toBe(10);

    // 3. Switch language to Bangla -> triggers re-sync with 'bn'
    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }));

    await waitFor(() => {
      expect(mock.syncPrayerNotifications).toHaveBeenCalledTimes(4);
    });
    expect(mock.syncPrayerNotifications.mock.calls[3][2]).toBe('bn');
    expect(screen.getByText('নামাজের রিমাইন্ডার')).toBeTruthy();
    expect(screen.getByText('আসন্ন রিমাইন্ডার নির্ধারিত: 8')).toBeTruthy();

    // 4. Switch to Today tab and change city to Chattogram -> triggers re-sync with Chattogram schedules
    const primaryNav = screen.getByRole('navigation', { name: 'প্রধান নেভিগেশন' });
    fireEvent.click(within(primaryNav).getByRole('button', { name: 'আজ' }));

    const citySelect = await screen.findByLabelText('শহর');
    fireEvent.change(citySelect, { target: { value: 'chattogram' } });

    await waitFor(() => {
      expect(mock.syncPrayerNotifications).toHaveBeenCalledTimes(5);
    });
    expect(
      JSON.parse(window.localStorage.getItem(PRAYER_PREFS_STORAGE_KEY) ?? '{}').city,
    ).toBe('Chattogram');
    expect(mock.syncPrayerNotifications.mock.calls[4][0][0].timings.fajr).toBe('04:40');

    // 5. Return to Settings and disable reminders -> cancels owned notifications
    fireEvent.click(within(primaryNav).getByRole('button', { name: 'সেটিংস' }));
    mock.cancelAllPrayerNotifications.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'রিমাইন্ডার বন্ধ করুন' }));

    await waitFor(() => {
      expect(mock.cancelAllPrayerNotifications).toHaveBeenCalledTimes(1);
    });
    expect(
      JSON.parse(window.localStorage.getItem(PRAYER_NOTIF_STORAGE_KEY) ?? '{}').enabled,
    ).toBe(false);
    const notifCard = screen.getByText('নামাজের রিমাইন্ডার').closest('.sync-card') as HTMLElement;
    expect(within(notifCard).getByText('বন্ধ')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'যে নামাজগুলোর জন্য রিমাইন্ডার' })).toBeNull();
  });

  it('shows Off and Enable Reminders when restored prefs have enabled=true but OS permission is still prompt', async () => {
    window.localStorage.setItem(
      PRAYER_NOTIF_STORAGE_KEY,
      JSON.stringify({
        enabled: true,
        leadMinutes: 5,
        prayers: {
          fajr: true,
          dhuhr: true,
          asr: true,
          maghrib: true,
          isha: true,
        },
      }),
    );

    const mockFetch = createMockPrayerFetch();
    const mock = createMockBridge({
      supported: true,
      initialPermission: 'prompt',
      requestResult: 'granted',
    });

    renderAppWithBridge(mock.bridge, mockFetch);

    await waitFor(() => {
      expect(mock.checkPermission).toHaveBeenCalled();
    });

    const notifCard = screen.getByText('Prayer Reminders').closest('.sync-card') as HTMLElement;
    expect(within(notifCard).getByText('Off')).toBeTruthy();
    expect(within(notifCard).queryByText('Active')).toBeNull();
    expect(
      within(notifCard).getByRole('button', { name: 'Enable Reminders' }),
    ).toBeTruthy();
    expect(
      within(notifCard).queryByRole('button', { name: 'Disable Reminders' }),
    ).toBeNull();
  });

  it('re-checks permission and re-syncs prayer notifications on visibilitychange and focus wake-up', async () => {
    window.localStorage.setItem(
      PRAYER_NOTIF_STORAGE_KEY,
      JSON.stringify({
        enabled: true,
        leadMinutes: 0,
        prayers: {
          fajr: true,
          dhuhr: true,
          asr: true,
          maghrib: true,
          isha: true,
        },
      }),
    );

    const mockFetch = createMockPrayerFetch();
    const mock = createMockBridge({
      supported: true,
      initialPermission: 'granted',
    });

    renderAppWithBridge(mock.bridge, mockFetch);

    await waitFor(() => {
      expect(mock.syncPrayerNotifications).toHaveBeenCalledTimes(1);
    });
    const checksAfterMount = mock.checkPermission.mock.calls.length;

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(mock.checkPermission.mock.calls.length).toBeGreaterThan(checksAfterMount);
      expect(mock.syncPrayerNotifications).toHaveBeenCalledTimes(2);
    });

    const checksBeforeFocus = mock.checkPermission.mock.calls.length;
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    await waitFor(() => {
      expect(mock.checkPermission.mock.calls.length).toBeGreaterThan(checksBeforeFocus);
      expect(mock.syncPrayerNotifications).toHaveBeenCalledTimes(3);
    });
  });

  it('fetches both February and March timetables on Feb 23 of a non-leap year', async () => {
    window.localStorage.setItem(
      PRAYER_NOTIF_STORAGE_KEY,
      JSON.stringify({
        enabled: true,
        leadMinutes: 0,
        prayers: {
          fajr: true,
          dhuhr: true,
          asr: true,
          maghrib: true,
          isha: true,
        },
      }),
    );

    const febNow = new Date(2026, 1, 23, 10, 0, 0);
    const febMarchFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/calendarByCity/2026/2')) {
        return new Response(
          JSON.stringify(
            makeAlAdhanPayload([
              '23-02-2026',
              '24-02-2026',
              '25-02-2026',
              '26-02-2026',
              '27-02-2026',
              '28-02-2026',
            ]),
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/calendarByCity/2026/3')) {
        return new Response(
          JSON.stringify(makeAlAdhanPayload(['01-03-2026'])),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    const mock = createMockBridge({
      supported: true,
      initialPermission: 'granted',
    });

    renderAppWithBridge(mock.bridge, febMarchFetch, febNow);

    await waitFor(() => {
      expect(mock.syncPrayerNotifications).toHaveBeenCalledTimes(1);
    });

    const fetchedUrls = febMarchFetch.mock.calls.map((call) => String(call[0]));
    expect(fetchedUrls.some((u) => u.includes('/calendarByCity/2026/2'))).toBe(true);
    expect(fetchedUrls.some((u) => u.includes('/calendarByCity/2026/3'))).toBe(true);
  });
});
