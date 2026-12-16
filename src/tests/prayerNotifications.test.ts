import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PRAYER_NOTIF_PREFS,
  PRAYER_NOTIF_CHANNEL_ID,
  PRAYER_NOTIF_ID_MAX,
  PRAYER_NOTIF_ID_MIN,
  PRAYER_NOTIF_STORAGE_KEY,
  buildUpcomingPrayerNotifications,
  createPrayerNotificationBridge,
  loadPrayerNotifPrefs,
  sanitizePrayerNotifPrefs,
  savePrayerNotifPrefs,
  type LocalNotificationsPluginLike,
  type PrayerNotificationPrefs,
} from '../services/prayerNotifications';
import type { DailyPrayerSchedule } from '../services/prayerTimesApi';

function makeSchedule(dateKey: string): DailyPrayerSchedule {
  return {
    dateKey,
    readableDate: dateKey,
    hijri: {
      day: '19',
      monthEn: 'Jumādā al-ākhirah',
      monthAr: 'جُمادى الآخرة',
      year: '1448',
    },
    timings: {
      fajr: '04:47',
      sunrise: '06:05',
      dhuhr: '11:51',
      asr: '15:44',
      maghrib: '17:37',
      isha: '18:54',
    },
    timezone: 'Asia/Dhaka',
  };
}

function createMockPlugin(
  overrides: Partial<LocalNotificationsPluginLike> = {},
): LocalNotificationsPluginLike {
  return {
    checkPermissions: vi.fn(async () => ({ display: 'granted' })),
    requestPermissions: vi.fn(async () => ({ display: 'granted' })),
    createChannel: vi.fn(async () => {}),
    getPending: vi.fn(async () => ({ notifications: [] })),
    cancel: vi.fn(async () => {}),
    schedule: vi.fn(async () => ({ notifications: [] })),
    ...overrides,
  };
}

describe('prayerNotifications preferences storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('defaults to opt-in disabled and sanitizes untrusted payloads', () => {
    expect(DEFAULT_PRAYER_NOTIF_PREFS.enabled).toBe(false);
    expect(sanitizePrayerNotifPrefs(null)).toEqual(DEFAULT_PRAYER_NOTIF_PREFS);
    expect(sanitizePrayerNotifPrefs('invalid')).toEqual(
      DEFAULT_PRAYER_NOTIF_PREFS,
    );

    expect(
      sanitizePrayerNotifPrefs({
        enabled: true,
        leadMinutes: 10,
        prayers: { fajr: false, asr: 'yes', maghrib: false },
      }),
    ).toEqual({
      enabled: true,
      leadMinutes: 10,
      prayers: {
        fajr: false,
        dhuhr: true,
        asr: true,
        maghrib: false,
        isha: true,
      },
    });

    expect(
      sanitizePrayerNotifPrefs({
        enabled: true,
        leadMinutes: 25,
      }).leadMinutes,
    ).toBe(0);
  });

  it('loads and saves preferences resiliently across malformed JSON and throwing storage', () => {
    const prefs: PrayerNotificationPrefs = {
      enabled: true,
      leadMinutes: 15,
      prayers: {
        fajr: true,
        dhuhr: false,
        asr: true,
        maghrib: true,
        isha: false,
      },
    };

    savePrayerNotifPrefs(prefs);
    expect(window.localStorage.getItem(PRAYER_NOTIF_STORAGE_KEY)).toBeTruthy();
    expect(loadPrayerNotifPrefs()).toEqual(prefs);

    window.localStorage.setItem(PRAYER_NOTIF_STORAGE_KEY, '{not-json');
    expect(loadPrayerNotifPrefs()).toEqual(DEFAULT_PRAYER_NOTIF_PREFS);

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    expect(loadPrayerNotifPrefs()).toEqual(DEFAULT_PRAYER_NOTIF_PREFS);
    expect(() => savePrayerNotifPrefs(prefs)).not.toThrow();
  });
});

describe('buildUpcomingPrayerNotifications', () => {
  it('returns empty array when disabled', () => {
    const now = new Date(2026, 10, 30, 10, 0, 0);
    const items = buildUpcomingPrayerNotifications(
      [makeSchedule('2026-11-30')],
      DEFAULT_PRAYER_NOTIF_PREFS,
      'en',
      now,
    );
    expect(items).toEqual([]);
  });

  it('skips past times, subtracts leadMinutes, filters prayers, caps maxDays, and formats EN/BN copy', () => {
    // 2026-11-30 at 15:40 local time:
    // fajr (04:47), dhuhr (11:51) are past;
    // asr (15:44) with leadMinutes=10 fires at 15:34 -> past, skipped!
    // maghrib (17:37) -> 17:27, isha (18:54) -> 18:44 on 2026-11-30
    const now = new Date(2026, 10, 30, 15, 40, 0);
    const schedules = [
      makeSchedule('2026-11-29'), // past day -> ignored
      makeSchedule('2026-12-02'),
      makeSchedule('2026-11-30'),
      makeSchedule('2026-12-01'),
    ];

    const prefs: PrayerNotificationPrefs = {
      enabled: true,
      leadMinutes: 10,
      prayers: {
        fajr: true,
        dhuhr: false,
        asr: true,
        maghrib: true,
        isha: false,
      },
    };

    const enItems = buildUpcomingPrayerNotifications(
      schedules,
      prefs,
      'en',
      now,
      2,
    );

    // Day 1 (11-30): only maghrib (17:27)
    // Day 2 (12-01): fajr (04:37), asr (15:34), maghrib (17:27) — dhuhr/isha disabled, day 12-02 excluded by maxDays=2
    expect(enItems).toHaveLength(4);
    expect(enItems.map((i) => `${i.dateKey}:${i.prayer}`)).toEqual([
      '2026-11-30:maghrib',
      '2026-12-01:fajr',
      '2026-12-01:asr',
      '2026-12-01:maghrib',
    ]);
    expect(enItems[0].id).toBe(PRAYER_NOTIF_ID_MIN);
    expect(enItems[3].id).toBe(PRAYER_NOTIF_ID_MIN + 3);
    expect(enItems.every((i) => i.id >= PRAYER_NOTIF_ID_MIN && i.id <= PRAYER_NOTIF_ID_MAX)).toBe(
      true,
    );
    expect(enItems[0].fireAt).toEqual(new Date(2026, 10, 30, 17, 27, 0));
    expect(enItems[0].title).toBe('Maghrib in 10 min');
    expect(enItems[0].body).toContain('5:37 PM');
    expect(enItems[0].body).toContain('10 min');

    const bnItems = buildUpcomingPrayerNotifications(
      [makeSchedule('2026-12-01')],
      {
        enabled: true,
        leadMinutes: 0,
        prayers: {
          fajr: true,
          dhuhr: false,
          asr: false,
          maghrib: false,
          isha: false,
        },
      },
      'bn',
      now,
    );
    expect(bnItems).toHaveLength(1);
    expect(bnItems[0].title).toBe('ফজর নামাজের সময়');
    expect(bnItems[0].body).toContain('৪:৪৭ AM');
  });
});

describe('createPrayerNotificationBridge', () => {
  it('acts as a zero-import no-op on static web', async () => {
    const loadNativePlugin = vi.fn(async () => createMockPlugin());
    const bridge = createPrayerNotificationBridge({
      isNative: () => false,
      loadNativePlugin,
    });

    expect(bridge.isSupported()).toBe(false);
    expect(await bridge.checkPermission()).toBe('unsupported');
    expect(await bridge.requestPermission()).toBe('unsupported');
    await expect(bridge.cancelAllPrayerNotifications()).resolves.toBeUndefined();
    expect(
      await bridge.syncPrayerNotifications(
        [makeSchedule('2026-12-01')],
        { ...DEFAULT_PRAYER_NOTIF_PREFS, enabled: true },
        'en',
      ),
    ).toEqual({ scheduledCount: 0, permission: 'unsupported' });

    expect(loadNativePlugin).not.toHaveBeenCalled();
  });

  it('checks and requests native permissions with prompt-with-rationale mapped to prompt', async () => {
    const plugin = createMockPlugin({
      checkPermissions: vi.fn(async () => ({ display: 'prompt-with-rationale' })),
      requestPermissions: vi.fn(async () => ({ display: 'denied' })),
    });
    const bridge = createPrayerNotificationBridge({
      isNative: () => true,
      loadNativePlugin: async () => plugin,
    });

    expect(bridge.isSupported()).toBe(true);
    expect(await bridge.checkPermission()).toBe('prompt');
    expect(await bridge.requestPermission()).toBe('denied');
  });

  it('cancels only owned notification IDs in 51000..51999 and preserves external IDs', async () => {
    const plugin = createMockPlugin({
      getPending: vi.fn(async () => ({
        notifications: [
          { id: 99 },
          { id: PRAYER_NOTIF_ID_MIN },
          { id: PRAYER_NOTIF_ID_MAX },
          { id: 60000 },
        ],
      })),
    });
    const bridge = createPrayerNotificationBridge({
      isNative: () => true,
      loadNativePlugin: async () => plugin,
    });

    await bridge.cancelAllPrayerNotifications();

    expect(plugin.cancel).toHaveBeenCalledTimes(1);
    expect(plugin.cancel).toHaveBeenCalledWith({
      notifications: [
        { id: PRAYER_NOTIF_ID_MIN },
        { id: PRAYER_NOTIF_ID_MAX },
      ],
    });
  });

  it('schedules upcoming notifications with channel creation on native when enabled and granted', async () => {
    const now = new Date(2026, 10, 30, 18, 0, 0);
    const plugin = createMockPlugin({
      getPending: vi.fn(async () => ({
        notifications: [{ id: 99 }, { id: 51005 }],
      })),
    });
    const bridge = createPrayerNotificationBridge({
      isNative: () => true,
      loadNativePlugin: async () => plugin,
    });

    const result = await bridge.syncPrayerNotifications(
      [makeSchedule('2026-11-30')],
      {
        enabled: true,
        leadMinutes: 5,
        prayers: {
          fajr: true,
          dhuhr: true,
          asr: true,
          maghrib: true,
          isha: true,
        },
      },
      'en',
      now,
    );

    expect(result).toEqual({ scheduledCount: 1, permission: 'granted' });
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
    expect(plugin.createChannel).toHaveBeenCalledWith({
      id: PRAYER_NOTIF_CHANNEL_ID,
      name: 'Prayer Times',
      description: 'Daily Salat reminders',
      importance: 4,
    });
    expect(plugin.cancel).toHaveBeenCalledWith({
      notifications: [{ id: 51005 }],
    });
    expect(plugin.schedule).toHaveBeenCalledWith({
      notifications: [
        expect.objectContaining({
          id: PRAYER_NOTIF_ID_MIN,
          channelId: PRAYER_NOTIF_CHANNEL_ID,
          title: 'Isha in 5 min',
          schedule: {
            at: new Date(2026, 10, 30, 18, 49, 0),
            allowWhileIdle: true,
          },
        }),
      ],
    });
    const scheduledPayload = vi.mocked(plugin.schedule).mock.calls[0]?.[0];
    expect(scheduledPayload?.notifications[0]).not.toHaveProperty(
      'isExactNotification',
    );
  });

  it('cancels existing notifications without prompting when disabled or permission is denied', async () => {
    const now = new Date(2026, 10, 30, 10, 0, 0);
    const plugin = createMockPlugin({
      checkPermissions: vi.fn(async () => ({ display: 'denied' })),
      getPending: vi.fn(async () => ({ notifications: [{ id: 51001 }] })),
    });
    const bridge = createPrayerNotificationBridge({
      isNative: () => true,
      loadNativePlugin: async () => plugin,
    });

    const deniedResult = await bridge.syncPrayerNotifications(
      [makeSchedule('2026-11-30')],
      { ...DEFAULT_PRAYER_NOTIF_PREFS, enabled: true },
      'en',
      now,
    );
    expect(deniedResult).toEqual({ scheduledCount: 0, permission: 'denied' });
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
    expect(plugin.schedule).not.toHaveBeenCalled();
    expect(plugin.cancel).toHaveBeenCalledWith({
      notifications: [{ id: 51001 }],
    });

    const grantedPlugin = createMockPlugin({
      checkPermissions: vi.fn(async () => ({ display: 'granted' })),
      getPending: vi.fn(async () => ({ notifications: [{ id: 51002 }] })),
    });
    const disabledBridge = createPrayerNotificationBridge({
      isNative: () => true,
      loadNativePlugin: async () => grantedPlugin,
    });
    const disabledResult = await disabledBridge.syncPrayerNotifications(
      [makeSchedule('2026-11-30')],
      DEFAULT_PRAYER_NOTIF_PREFS,
      'en',
      now,
    );
    expect(disabledResult).toEqual({ scheduledCount: 0, permission: 'granted' });
    expect(grantedPlugin.schedule).not.toHaveBeenCalled();
    expect(grantedPlugin.cancel).toHaveBeenCalledWith({
      notifications: [{ id: 51002 }],
    });
  });

  it('fails gracefully when native plugin loader or methods throw', async () => {
    const failingLoaderBridge = createPrayerNotificationBridge({
      isNative: () => true,
      loadNativePlugin: async () => {
        throw new Error('Plugin missing');
      },
    });

    expect(await failingLoaderBridge.checkPermission()).toBe('unsupported');
    expect(await failingLoaderBridge.requestPermission()).toBe('unsupported');
    await expect(
      failingLoaderBridge.cancelAllPrayerNotifications(),
    ).resolves.toBeUndefined();
    expect(
      await failingLoaderBridge.syncPrayerNotifications(
        [makeSchedule('2026-12-01')],
        { ...DEFAULT_PRAYER_NOTIF_PREFS, enabled: true },
        'en',
      ),
    ).toEqual({ scheduledCount: 0, permission: 'unsupported' });

    const throwingPlugin = createMockPlugin({
      schedule: vi.fn(async () => {
        throw new Error('Schedule failed');
      }),
    });
    const throwingScheduleBridge = createPrayerNotificationBridge({
      isNative: () => true,
      loadNativePlugin: async () => throwingPlugin,
    });

    expect(
      await throwingScheduleBridge.syncPrayerNotifications(
        [makeSchedule('2026-12-01')],
        { ...DEFAULT_PRAYER_NOTIF_PREFS, enabled: true },
        'en',
        new Date(2026, 10, 30, 10, 0, 0),
      ),
    ).toEqual({ scheduledCount: 0, permission: 'granted' });
  });

  it('resolves checkPermission and requestPermission to unsupported after permissionTimeoutMs when native bridge hangs', async () => {
    const hangingRequestPlugin = createMockPlugin({
      checkPermissions: vi.fn(async () => ({ display: 'prompt' })),
      requestPermissions: vi.fn(
        () => new Promise<{ display: string }>(() => {}),
      ),
    });
    const bridge = createPrayerNotificationBridge({
      isNative: () => true,
      loadNativePlugin: async () => hangingRequestPlugin,
      permissionTimeoutMs: 20,
    });

    expect(await bridge.requestPermission()).toBe('unsupported');

    const hangingCheckPlugin = createMockPlugin({
      checkPermissions: vi.fn(() => new Promise<{ display: string }>(() => {})),
    });
    const hangingCheckBridge = createPrayerNotificationBridge({
      isNative: () => true,
      loadNativePlugin: async () => hangingCheckPlugin,
      permissionTimeoutMs: 20,
    });

    expect(await hangingCheckBridge.checkPermission()).toBe('unsupported');
  });

  it('does not hang or invoke then() when Capacitor LocalNotifications is a registerPlugin-style Proxy', async () => {
    const thenSpy = vi.fn(() => new Promise(() => {}));
    const basePlugin = createMockPlugin({
      checkPermissions: vi.fn(async () => ({ display: 'granted' })),
      requestPermissions: vi.fn(async () => ({ display: 'granted' })),
    });
    const capacitorProxy = new Proxy(basePlugin, {
      get(target, prop, receiver) {
        if (prop === 'then') {
          return thenSpy;
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    vi.doMock('@capacitor/local-notifications', () => ({
      LocalNotifications: capacitorProxy,
    }));

    try {
      const bridge = createPrayerNotificationBridge({
        isNative: () => true,
        permissionTimeoutMs: 200,
      });

      expect(await bridge.checkPermission()).toBe('granted');
      expect(await bridge.requestPermission()).toBe('granted');
      expect(thenSpy).not.toHaveBeenCalled();
    } finally {
      vi.doUnmock('@capacitor/local-notifications');
    }
  });

  it('aborts an in-flight sync when cancelAllPrayerNotifications is called concurrently so no ghost alarms are scheduled', async () => {
    const now = new Date(2026, 10, 30, 10, 0, 0);
    let markCheckStarted!: () => void;
    const checkStarted = new Promise<void>((resolve) => {
      markCheckStarted = resolve;
    });
    let resolveCheckPermissions!: (value: { display: string }) => void;

    const plugin = createMockPlugin({
      checkPermissions: vi.fn(() => {
        markCheckStarted();
        return new Promise<{ display: string }>((resolve) => {
          resolveCheckPermissions = resolve;
        });
      }),
      getPending: vi.fn(async () => ({
        notifications: [{ id: PRAYER_NOTIF_ID_MIN }],
      })),
    });

    const bridge = createPrayerNotificationBridge({
      isNative: () => true,
      loadNativePlugin: async () => plugin,
    });

    const syncPromise = bridge.syncPrayerNotifications(
      [makeSchedule('2026-11-30')],
      { ...DEFAULT_PRAYER_NOTIF_PREFS, enabled: true },
      'en',
      now,
    );

    await checkStarted;

    // User disables reminders while sync is paused inside checkPermissions()
    const cancelPromise = bridge.cancelAllPrayerNotifications();

    resolveCheckPermissions({ display: 'granted' });

    const [syncResult] = await Promise.all([syncPromise, cancelPromise]);

    expect(syncResult).toEqual({ scheduledCount: 0, permission: 'granted' });
    expect(plugin.schedule).not.toHaveBeenCalled();
    expect(plugin.cancel).toHaveBeenCalledWith({
      notifications: [{ id: PRAYER_NOTIF_ID_MIN }],
    });
  });
});
