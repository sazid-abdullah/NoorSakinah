import type { Lang } from '../i18n/translations';
import {
  SALAT_NAMES,
  getLocalDateKey,
  isValidDateKey,
  type SalatName,
} from '../store/worshipTracker';
import { isCapacitorNativeWebView } from './platform';
import {
  formatPrayerTime12h,
  normalizeTiming,
  type DailyPrayerSchedule,
} from './prayerTimesApi';

export const PRAYER_NOTIF_STORAGE_KEY = 'noorsakinah_prayer_notif_v1';
export const PRAYER_NOTIF_CHANNEL_ID = 'noor-sakinah-prayers';
export const PRAYER_NOTIF_ID_MIN = 51000;
export const PRAYER_NOTIF_ID_MAX = 51999;

export type PrayerLeadMinutes = 0 | 5 | 10 | 15;

export interface PrayerNotificationPrefs {
  enabled: boolean;
  prayers: Record<SalatName, boolean>;
  leadMinutes: PrayerLeadMinutes;
}

export const DEFAULT_PRAYER_NOTIF_PREFS: PrayerNotificationPrefs = {
  enabled: false,
  prayers: {
    fajr: true,
    dhuhr: true,
    asr: true,
    maghrib: true,
    isha: true,
  },
  leadMinutes: 0,
};

export type PrayerNotificationPermission =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'unsupported';

export interface ScheduledPrayerNotification {
  id: number;
  prayer: SalatName;
  dateKey: string;
  fireAt: Date;
  title: string;
  body: string;
}

const DEFAULT_MAX_DAYS = 7;
const MIN_MAX_DAYS = 1;
const MAX_MAX_DAYS = 14;

const PRAYER_NAMES_EN: Record<SalatName, string> = {
  fajr: 'Fajr',
  dhuhr: 'Dhuhr',
  asr: 'Asr',
  maghrib: 'Maghrib',
  isha: 'Isha',
};

const PRAYER_NAMES_BN: Record<SalatName, string> = {
  fajr: 'ফজর',
  dhuhr: 'যোহর',
  asr: 'আসর',
  maghrib: 'মাগরিব',
  isha: 'এশা',
};

const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

function toBanglaDigits(value: number | string): string {
  return String(value).replace(
    /\d/g,
    (digit) => BANGLA_DIGITS[Number(digit)] ?? digit,
  );
}

function cloneDefaultPrefs(): PrayerNotificationPrefs {
  return {
    enabled: DEFAULT_PRAYER_NOTIF_PREFS.enabled,
    prayers: { ...DEFAULT_PRAYER_NOTIF_PREFS.prayers },
    leadMinutes: DEFAULT_PRAYER_NOTIF_PREFS.leadMinutes,
  };
}

/**
 * Normalizes untrusted notification preference payloads into safe opt-in defaults.
 */
export function sanitizePrayerNotifPrefs(raw: unknown): PrayerNotificationPrefs {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return cloneDefaultPrefs();
  }

  const candidate = raw as Record<string, unknown>;
  const rawPrayers =
    typeof candidate.prayers === 'object' &&
    candidate.prayers !== null &&
    !Array.isArray(candidate.prayers)
      ? (candidate.prayers as Record<string, unknown>)
      : {};

  const prayers: Record<SalatName, boolean> = {
    fajr: typeof rawPrayers.fajr === 'boolean' ? rawPrayers.fajr : true,
    dhuhr: typeof rawPrayers.dhuhr === 'boolean' ? rawPrayers.dhuhr : true,
    asr: typeof rawPrayers.asr === 'boolean' ? rawPrayers.asr : true,
    maghrib:
      typeof rawPrayers.maghrib === 'boolean' ? rawPrayers.maghrib : true,
    isha: typeof rawPrayers.isha === 'boolean' ? rawPrayers.isha : true,
  };

  const leadMinutes: PrayerLeadMinutes =
    candidate.leadMinutes === 5 ||
    candidate.leadMinutes === 10 ||
    candidate.leadMinutes === 15
      ? candidate.leadMinutes
      : 0;

  return {
    enabled: candidate.enabled === true,
    prayers,
    leadMinutes,
  };
}

/**
 * Loads prayer notification preferences from `localStorage`, falling back to disabled defaults.
 */
export function loadPrayerNotifPrefs(): PrayerNotificationPrefs {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      return cloneDefaultPrefs();
    }
    const stored = storage.getItem(PRAYER_NOTIF_STORAGE_KEY);
    if (!stored) {
      return cloneDefaultPrefs();
    }
    return sanitizePrayerNotifPrefs(JSON.parse(stored));
  } catch {
    return cloneDefaultPrefs();
  }
}

/**
 * Persists sanitized prayer notification preferences to `localStorage`, ignoring storage errors.
 */
export function savePrayerNotifPrefs(prefs: PrayerNotificationPrefs): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      return;
    }
    storage.setItem(
      PRAYER_NOTIF_STORAGE_KEY,
      JSON.stringify(sanitizePrayerNotifPrefs(prefs)),
    );
  } catch {
    // Ignore storage quota / privacy mode / unavailable localStorage errors.
  }
}

function formatNotificationCopy(
  prayer: SalatName,
  time24: string,
  leadMinutes: PrayerLeadMinutes,
  lang: Lang,
): { title: string; body: string } {
  const formattedTime = formatPrayerTime12h(time24, lang);

  if (lang === 'bn') {
    const prayerName = PRAYER_NAMES_BN[prayer];
    if (leadMinutes > 0) {
      const bnLead = toBanglaDigits(leadMinutes);
      return {
        title: `${bnLead} মিনিট পর ${prayerName}`,
        body: `${prayerName} নামাজের সময় ${formattedTime} (${bnLead} মিনিট বাকি)।`,
      };
    }
    return {
      title: `${prayerName} নামাজের সময়`,
      body: `${prayerName} ওয়াক্তের সময় হয়েছে (${formattedTime})।`,
    };
  }

  const prayerName = PRAYER_NAMES_EN[prayer];
  if (leadMinutes > 0) {
    return {
      title: `${prayerName} in ${leadMinutes} min`,
      body: `${prayerName} prayer is at ${formattedTime} (in ${leadMinutes} min).`,
    };
  }
  return {
    title: `${prayerName} Prayer Time`,
    body: `It is time for ${prayerName} (${formattedTime}).`,
  };
}

/**
 * Builds deterministic upcoming local notification schedules from offline-cached prayer schedules.
 */
export function buildUpcomingPrayerNotifications(
  schedules: readonly DailyPrayerSchedule[],
  prefs: PrayerNotificationPrefs,
  lang: Lang,
  now: Date = new Date(),
  maxDays: number = DEFAULT_MAX_DAYS,
): ScheduledPrayerNotification[] {
  const safePrefs = sanitizePrayerNotifPrefs(prefs);
  if (!safePrefs.enabled || !Array.isArray(schedules) || schedules.length === 0) {
    return [];
  }

  const safeNow =
    now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const clampedDays =
    typeof maxDays === 'number' && Number.isFinite(maxDays)
      ? Math.min(MAX_MAX_DAYS, Math.max(MIN_MAX_DAYS, Math.floor(maxDays)))
      : DEFAULT_MAX_DAYS;

  const todayKey = getLocalDateKey(safeNow);
  const upcomingDays = schedules
    .filter(
      (schedule) =>
        schedule &&
        typeof schedule.dateKey === 'string' &&
        isValidDateKey(schedule.dateKey) &&
        schedule.dateKey >= todayKey,
    )
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .slice(0, clampedDays);

  const notifications: ScheduledPrayerNotification[] = [];
  const maxNotifications = PRAYER_NOTIF_ID_MAX - PRAYER_NOTIF_ID_MIN + 1;

  for (const schedule of upcomingDays) {
    const [yearStr, monthStr, dayStr] = schedule.dateKey.split('-');
    const year = Number(yearStr);
    const monthIndex = Number(monthStr) - 1;
    const day = Number(dayStr);

    for (const prayer of SALAT_NAMES) {
      if (notifications.length >= maxNotifications) {
        return notifications;
      }
      if (!safePrefs.prayers[prayer]) {
        continue;
      }

      let time24: string;
      try {
        time24 = normalizeTiming(schedule.timings?.[prayer]);
      } catch {
        continue;
      }

      const [hourStr, minuteStr] = time24.split(':');
      const prayerDate = new Date(
        year,
        monthIndex,
        day,
        Number(hourStr),
        Number(minuteStr),
        0,
        0,
      );
      const fireAt = new Date(
        prayerDate.getTime() - safePrefs.leadMinutes * 60_000,
      );

      if (fireAt.getTime() <= safeNow.getTime()) {
        continue;
      }

      const { title, body } = formatNotificationCopy(
        prayer,
        time24,
        safePrefs.leadMinutes,
        lang,
      );

      notifications.push({
        id: PRAYER_NOTIF_ID_MIN + notifications.length,
        prayer,
        dateKey: schedule.dateKey,
        fireAt,
        title,
        body,
      });
    }
  }

  return notifications;
}

export interface LocalNotificationsPluginLike {
  checkPermissions: () => Promise<{ display: string }>;
  requestPermissions: () => Promise<{ display: string }>;
  createChannel: (channel: {
    id: string;
    name: string;
    description?: string;
    importance?: 0 | 1 | 2 | 3 | 4 | 5;
  }) => Promise<void>;
  getPending: () => Promise<{ notifications: Array<{ id: number }> }>;
  cancel: (options: { notifications: Array<{ id: number }> }) => Promise<void>;
  schedule: (options: {
    notifications: Array<{
      id: number;
      title: string;
      body: string;
      channelId?: string;
      schedule?: { at?: Date; allowWhileIdle?: boolean };
    }>;
  }) => Promise<unknown>;
}

export interface PrayerNotificationBridge {
  isSupported: () => boolean;
  checkPermission: () => Promise<PrayerNotificationPermission>;
  requestPermission: () => Promise<PrayerNotificationPermission>;
  cancelAllPrayerNotifications: () => Promise<void>;
  syncPrayerNotifications: (
    schedules: readonly DailyPrayerSchedule[],
    prefs: PrayerNotificationPrefs,
    lang: Lang,
    now?: Date,
  ) => Promise<{
    scheduledCount: number;
    permission: PrayerNotificationPermission;
  }>;
}

export interface CreatePrayerNotificationBridgeOptions {
  isNative?: () => boolean;
  loadNativePlugin?: () => Promise<LocalNotificationsPluginLike>;
  permissionTimeoutMs?: number;
}

const DEFAULT_PERMISSION_TIMEOUT_MS = 4000;
const DEFAULT_PROMPT_TIMEOUT_MS = 15000;

type NativePluginBox = { plugin: LocalNotificationsPluginLike };

function withTimeout<T>(
  promise: Promise<T>,
  ms: number = DEFAULT_PERMISSION_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Permission request timed out'));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function getGlobalNativePlugin(): LocalNotificationsPluginLike | undefined {
  return (
    globalThis as {
      Capacitor?: {
        Plugins?: {
          LocalNotifications?: LocalNotificationsPluginLike;
        };
      };
    }
  ).Capacitor?.Plugins?.LocalNotifications;
}

async function defaultLoadNativePluginBox(): Promise<NativePluginBox> {
  try {
    const mod = await import('@capacitor/local-notifications');
    if (mod?.LocalNotifications) {
      return {
        plugin: mod.LocalNotifications as unknown as LocalNotificationsPluginLike,
      };
    }
  } catch {
    // Fall back to Capacitor's global plugin registry if dynamic import fails in WebView.
  }

  const fallback = getGlobalNativePlugin();
  if (fallback) {
    return { plugin: fallback };
  }

  throw new Error('LocalNotifications plugin is unavailable');
}

function mapPermissionState(display: unknown): PrayerNotificationPermission {
  if (display === 'granted') {
    return 'granted';
  }
  if (display === 'denied') {
    return 'denied';
  }
  if (display === 'prompt' || display === 'prompt-with-rationale') {
    return 'prompt';
  }
  return 'unsupported';
}

async function cancelOwnedNotifications(
  plugin: LocalNotificationsPluginLike,
): Promise<void> {
  const pending = await plugin.getPending();
  const owned = (pending?.notifications ?? []).filter(
    (entry) =>
      Number.isInteger(entry?.id) &&
      entry.id >= PRAYER_NOTIF_ID_MIN &&
      entry.id <= PRAYER_NOTIF_ID_MAX,
  );
  if (owned.length === 0) {
    return;
  }
  await plugin.cancel({
    notifications: owned.map((entry) => ({ id: entry.id })),
  });
}

/**
 * Creates a safe prayer-notification bridge that no-ops on web and lazily loads
 * `@capacitor/local-notifications` only inside Capacitor native WebViews.
 */
export function createPrayerNotificationBridge(
  options: CreatePrayerNotificationBridgeOptions = {},
): PrayerNotificationBridge {
  const isNative = options.isNative ?? (() => isCapacitorNativeWebView());
  const customLoadNativePlugin = options.loadNativePlugin;
  const loadNativePluginBox: () => Promise<NativePluginBox> =
    customLoadNativePlugin
      ? async () => ({ plugin: await customLoadNativePlugin() })
      : defaultLoadNativePluginBox;
  const explicitTimeoutMs =
    typeof options.permissionTimeoutMs === 'number' &&
    Number.isFinite(options.permissionTimeoutMs) &&
    options.permissionTimeoutMs > 0
      ? options.permissionTimeoutMs
      : undefined;
  const permissionTimeoutMs = explicitTimeoutMs ?? DEFAULT_PERMISSION_TIMEOUT_MS;
  const promptTimeoutMs = explicitTimeoutMs ?? DEFAULT_PROMPT_TIMEOUT_MS;

  let pluginPromise: Promise<NativePluginBox | null> | null = null;
  let opSeq = 0;
  let opQueue: Promise<void> = Promise.resolve();

  const enqueue = <T,>(task: () => Promise<T>): Promise<T> => {
    const run = opQueue.then(task, task);
    opQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  const getNativePlugin = (): Promise<NativePluginBox | null> => {
    if (!pluginPromise) {
      pluginPromise = loadNativePluginBox().catch(() => {
        pluginPromise = null;
        return null;
      });
    }
    return pluginPromise;
  };

  return {
    isSupported() {
      return isNative();
    },

    async checkPermission() {
      if (!isNative()) {
        return 'unsupported';
      }
      try {
        const box = await withTimeout(getNativePlugin(), permissionTimeoutMs);
        if (!box) {
          return 'unsupported';
        }
        const status = await withTimeout(
          box.plugin.checkPermissions(),
          permissionTimeoutMs,
        );
        return mapPermissionState(status?.display);
      } catch {
        return 'unsupported';
      }
    },

    async requestPermission() {
      if (!isNative()) {
        return 'unsupported';
      }
      try {
        const box = await withTimeout(getNativePlugin(), permissionTimeoutMs);
        if (!box) {
          return 'unsupported';
        }
        const existing = await withTimeout(
          box.plugin.checkPermissions(),
          permissionTimeoutMs,
        );
        if (mapPermissionState(existing?.display) === 'granted') {
          return 'granted';
        }
        const status = await withTimeout(
          box.plugin.requestPermissions(),
          promptTimeoutMs,
        );
        return mapPermissionState(status?.display);
      } catch {
        return 'unsupported';
      }
    },

    cancelAllPrayerNotifications() {
      if (!isNative()) {
        return Promise.resolve();
      }
      opSeq += 1;
      return enqueue(async () => {
        try {
          const box = await getNativePlugin();
          if (!box) {
            return;
          }
          await cancelOwnedNotifications(box.plugin);
        } catch {
          // Safe no-op fallback if native plugin throws.
        }
      });
    },

    syncPrayerNotifications(schedules, prefs, lang, now = new Date()) {
      if (!isNative()) {
        return Promise.resolve({ scheduledCount: 0, permission: 'unsupported' });
      }

      const mySeq = ++opSeq;
      return enqueue(async () => {
        let currentPermission: PrayerNotificationPermission = 'unsupported';
        if (mySeq !== opSeq) {
          return { scheduledCount: 0, permission: currentPermission };
        }
        try {
          const box = await getNativePlugin();
          if (!box) {
            return { scheduledCount: 0, permission: 'unsupported' };
          }
          const { plugin } = box;

          const safePrefs = sanitizePrayerNotifPrefs(prefs);
          const status = await plugin.checkPermissions();
          currentPermission = mapPermissionState(status?.display);

          if (mySeq !== opSeq) {
            return { scheduledCount: 0, permission: currentPermission };
          }

          if (!safePrefs.enabled || currentPermission !== 'granted') {
            await cancelOwnedNotifications(plugin);
            return { scheduledCount: 0, permission: currentPermission };
          }

          try {
            await plugin.createChannel({
              id: PRAYER_NOTIF_CHANNEL_ID,
              name: 'Prayer Times',
              description: 'Daily Salat reminders',
              importance: 4,
            });
          } catch {
            // Channel creation is Android-only; ignore errors on other platforms.
          }

          await cancelOwnedNotifications(plugin);

          if (mySeq !== opSeq) {
            return { scheduledCount: 0, permission: currentPermission };
          }

          const upcoming = buildUpcomingPrayerNotifications(
            schedules,
            safePrefs,
            lang,
            now,
          );

          if (upcoming.length > 0) {
            await plugin.schedule({
              notifications: upcoming.map((item) => ({
                id: item.id,
                title: item.title,
                body: item.body,
                channelId: PRAYER_NOTIF_CHANNEL_ID,
                schedule: {
                  at: item.fireAt,
                  allowWhileIdle: true,
                },
              })),
            });
          }

          return {
            scheduledCount: upcoming.length,
            permission: 'granted',
          };
        } catch {
          return {
            scheduledCount: 0,
            permission: currentPermission,
          };
        }
      });
    },
  };
}
