import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { TafsirDrawer, type TafsirTarget } from './components/TafsirDrawer';
import { t, type TranslationKey } from './i18n/translations';
import {
  DEFAULT_TIERED_MODELS,
  clearAiApiKey,
  discoverAvailableGeminiModels,
  hasAiApiKey,
  loadAiPrefs,
  sanitizeAiPrefs,
  saveAiPrefs,
  type AiModelTier,
  type AiPrefs,
} from './services/aiAssistant';
import { AUDIO_RECITERS } from './services/audioRegistry';
import {
  MAX_BACKUP_BYTES,
  applyBackupToStorage,
  createBackupPayload,
  getBackupFilename,
  parseBackupJson,
  serializeBackup,
  type BackupParseErrorCode,
  type NoorSakinahBackupPayload,
} from './services/backup';
import {
  isValidHadithCollectionId,
  type HadithCollectionId,
} from './services/hadithRegistry';
import { isCapacitorNativeWebView } from './services/platform';
import {
  createPrayerNotificationBridge,
  loadPrayerNotifPrefs,
  savePrayerNotifPrefs,
  type PrayerLeadMinutes,
  type PrayerNotificationBridge,
  type PrayerNotificationPermission,
  type PrayerNotificationPrefs,
} from './services/prayerNotifications';
import {
  fetchMonthlyPrayerTimes,
  loadPrayerPrefs,
} from './services/prayerTimesApi';
import { useAudioPlayer } from './store/audioPlayer';
import { useBookmarks } from './store/bookmarks';
import { usePreferences } from './store/preferences';
import {
  SALAT_NAMES,
  getLocalDateKey,
  useWorshipTracker,
  type SalatName,
} from './store/worshipTracker';
import { HadithView } from './views/HadithView';
import { QuranView } from './views/QuranView';
import { StudyView } from './views/StudyView';
import { TodayView } from './views/TodayView';

export type TabId = 'today' | 'quran' | 'hadith' | 'study' | 'settings';

export interface AppProps {
  fetchImpl?: typeof fetch;
  notificationBridge?: PrayerNotificationBridge;
  now?: Date;
}

export interface ParsedRoute {
  tab: TabId;
  surah: number | null;
  ayah: number | null;
  hadithCollection: HadithCollectionId | null;
  hadithSection: number | null;
  hadithNumber: number | null;
}

const VALID_TABS: readonly TabId[] = ['today', 'quran', 'hadith', 'study', 'settings'];
export const INTRO_SEEN_SESSION_KEY = 'noorsakinah_intro_seen_v1';

const SALAT_LABEL_KEYS: Record<SalatName, TranslationKey> = {
  fajr: 'salatFajr',
  dhuhr: 'salatDhuhr',
  asr: 'salatAsr',
  maghrib: 'salatMaghrib',
  isha: 'salatIsha',
};

const AI_TIER_LABEL_KEYS: Record<AiModelTier, TranslationKey> = {
  best: 'aiTierBest',
  medium: 'aiTierMedium',
  fast: 'aiTierFast',
};

const BACKUP_ERROR_KEYS: Record<BackupParseErrorCode, TranslationKey> = {
  too_large: 'backupErrorTooLarge',
  invalid_json: 'backupErrorInvalidJson',
  invalid_format: 'backupErrorInvalidFormat',
  unsupported_version: 'backupErrorUnsupportedVersion',
  empty_backup: 'backupErrorEmpty',
};

async function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('File read failed'));
    reader.readAsText(file);
  });
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document === 'undefined' || !document.body) {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';

  try {
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    return Boolean(document.execCommand?.('copy'));
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}

const NOTIF_LEAD_OPTIONS: readonly {
  value: PrayerLeadMinutes;
  labelKey: TranslationKey;
}[] = [
  { value: 0, labelKey: 'notifLeadAtTime' },
  { value: 5, labelKey: 'notifLead5' },
  { value: 10, labelKey: 'notifLead10' },
  { value: 15, labelKey: 'notifLead15' },
];

interface TabMeta {
  id: TabId;
  labelKey: TranslationKey;
  descriptionKey: TranslationKey;
}

const TABS: readonly TabMeta[] = [
  { id: 'today', labelKey: 'tabToday', descriptionKey: 'todayDescription' },
  { id: 'quran', labelKey: 'tabQuran', descriptionKey: 'quranDescription' },
  { id: 'hadith', labelKey: 'tabHadith', descriptionKey: 'hadithDescription' },
  { id: 'study', labelKey: 'tabStudy', descriptionKey: 'studyDescription' },
  { id: 'settings', labelKey: 'tabSettings', descriptionKey: 'settingsDescription' },
];

export function parseRouteFromHash(hash: string): ParsedRoute {
  const cleaned = hash.replace(/^#\/?/, '').trim().replace(/\/+$/, '');
  const [rawTab = '', rawParam = '', rawSubParam = '', rawThirdParam = '', ...extra] =
    cleaned.split('/');
  const tabLower = rawTab.toLowerCase();

  if (tabLower === 'quran') {
    if (
      rawParam &&
      rawThirdParam === '' &&
      extra.length === 0 &&
      /^\d+$/.test(rawParam)
    ) {
      const surah = Number(rawParam);
      if (Number.isInteger(surah) && surah >= 1 && surah <= 114) {
        if (rawSubParam === '') {
          return {
            tab: 'quran',
            surah,
            ayah: null,
            hadithCollection: null,
            hadithSection: null,
            hadithNumber: null,
          };
        }
        if (/^\d+$/.test(rawSubParam)) {
          const ayah = Number(rawSubParam);
          if (Number.isInteger(ayah) && ayah >= 1) {
            return {
              tab: 'quran',
              surah,
              ayah,
              hadithCollection: null,
              hadithSection: null,
              hadithNumber: null,
            };
          }
        }
      }
    }
    return {
      tab: 'quran',
      surah: null,
      ayah: null,
      hadithCollection: null,
      hadithSection: null,
      hadithNumber: null,
    };
  }

  if (tabLower === 'hadith') {
    const candidateCollection = rawParam.toLowerCase();
    if (candidateCollection && isValidHadithCollectionId(candidateCollection)) {
      if (
        rawSubParam.toLowerCase() === 'h' &&
        rawThirdParam &&
        extra.length === 0 &&
        /^\d+(?:\.\d+)?$/.test(rawThirdParam)
      ) {
        const hadithNumber = Number(rawThirdParam);
        if (Number.isFinite(hadithNumber) && hadithNumber > 0) {
          return {
            tab: 'hadith',
            surah: null,
            ayah: null,
            hadithCollection: candidateCollection,
            hadithSection: null,
            hadithNumber,
          };
        }
      }
      if (rawSubParam && extra.length === 0 && /^\d+$/.test(rawSubParam)) {
        const section = Number(rawSubParam);
        if (Number.isInteger(section) && section >= 0) {
          if (rawThirdParam === '') {
            return {
              tab: 'hadith',
              surah: null,
              ayah: null,
              hadithCollection: candidateCollection,
              hadithSection: section,
              hadithNumber: null,
            };
          }
          if (/^\d+(?:\.\d+)?$/.test(rawThirdParam)) {
            const hadithNumber = Number(rawThirdParam);
            if (Number.isFinite(hadithNumber) && hadithNumber > 0) {
              return {
                tab: 'hadith',
                surah: null,
                ayah: null,
                hadithCollection: candidateCollection,
                hadithSection: section,
                hadithNumber,
              };
            }
          }
        }
      }
      return {
        tab: 'hadith',
        surah: null,
        ayah: null,
        hadithCollection: candidateCollection,
        hadithSection: null,
        hadithNumber: null,
      };
    }
    return {
      tab: 'hadith',
      surah: null,
      ayah: null,
      hadithCollection: null,
      hadithSection: null,
      hadithNumber: null,
    };
  }

  if ((VALID_TABS as readonly string[]).includes(tabLower) && rawParam === '') {
    return {
      tab: tabLower as TabId,
      surah: null,
      ayah: null,
      hadithCollection: null,
      hadithSection: null,
      hadithNumber: null,
    };
  }

  return {
    tab: 'today',
    surah: null,
    ayah: null,
    hadithCollection: null,
    hadithSection: null,
    hadithNumber: null,
  };
}

function TabIcon({ tab }: { tab: TabId }) {
  switch (tab) {
    case 'today':
      return (
        <svg className="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      );
    case 'quran':
      return (
        <svg className="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v18H4.5A2.5 2.5 0 0 0 2 23V5.5Z" />
          <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v18h7.5A2.5 2.5 0 0 1 22 23V5.5Z" />
        </svg>
      );
    case 'hadith':
      return (
        <svg className="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6M8 13h8M8 17h6" />
        </svg>
      );
    case 'study':
      return (
        <svg className="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
        </svg>
      );
    case 'settings':
      return (
        <svg className="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
  }
}

function ThemeIcon({ isDark }: { isDark: boolean }) {
  if (isDark) {
    return (
      <svg className="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    );
  }
  return (
    <svg className="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

export function App({ fetchImpl, notificationBridge, now }: AppProps = {}) {
  const {
    prefs,
    setTheme,
    toggleTheme,
    setLang,
    toggleLang,
    setArabicScript,
    replacePrefs,
  } = usePreferences();
  const { replaceState: replaceReadingState } = useBookmarks();
  const { replaceState: replaceWorshipState } = useWorshipTracker();
  const {
    currentTrack,
    reciterId,
    autoAdvance,
    setReciterId,
    setAutoAdvance,
    replaceAudioPrefs,
  } = useAudioPlayer();
  const bridge = useMemo(
    () => notificationBridge ?? createPrayerNotificationBridge(),
    [notificationBridge],
  );
  const [route, setRoute] = useState<ParsedRoute>(() =>
    parseRouteFromHash(window.location.hash),
  );
  const [navigationNonce, setNavigationNonce] = useState<number>(0);
  const [tafsirTarget, setTafsirTarget] = useState<TafsirTarget | null>(null);
  const [aiPrefs, setAiPrefs] = useState<AiPrefs>(() => loadAiPrefs());
  const [aiOpen, setAiOpen] = useState<boolean>(false);
  const [aiKeyInput, setAiKeyInput] = useState<string>('');
  const [aiModelsLoading, setAiModelsLoading] = useState<boolean>(false);
  const [aiModelsNotice, setAiModelsNotice] = useState<TranslationKey | null>(null);
  const aiDiscoverySeqRef = useRef<number>(0);
  const [notifPrefs, setNotifPrefs] = useState<PrayerNotificationPrefs>(() =>
    loadPrayerNotifPrefs(),
  );
  const [notifPermission, setNotifPermission] =
    useState<PrayerNotificationPermission>(() =>
      bridge.isSupported() ? 'prompt' : 'unsupported',
    );
  const [notifScheduledCount, setNotifScheduledCount] = useState<number>(0);
  const [notifSyncing, setNotifSyncing] = useState<boolean>(false);
  const [notifEnabling, setNotifEnabling] = useState<boolean>(false);
  const [notifError, setNotifError] = useState<TranslationKey | null>(null);
  const [notifDayKey, setNotifDayKey] = useState<string>(() =>
    getLocalDateKey(now ?? new Date()),
  );
  const [notifResumeTick, setNotifResumeTick] = useState<number>(0);
  const [prayerPrefsVersion, setPrayerPrefsVersion] = useState<number>(0);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupPasteOpen, setBackupPasteOpen] = useState<boolean>(false);
  const [backupPasteText, setBackupPasteText] = useState<string>('');
  const [pendingBackup, setPendingBackup] = useState<NoorSakinahBackupPayload | null>(null);
  const [backupNotice, setBackupNotice] = useState<TranslationKey | null>(null);
  const [backupError, setBackupError] = useState<TranslationKey | null>(null);
  const [showLaunchIntro, setShowLaunchIntro] = useState<boolean>(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }
    try {
      if (window.sessionStorage.getItem(INTRO_SEEN_SESSION_KEY) === '1') {
        return false;
      }
    } catch {
      // Ignore sessionStorage access errors
    }
    return true;
  });
  const [introLogoReady, setIntroLogoReady] = useState<boolean>(false);
  const introLogoRef = useRef<HTMLImageElement | null>(null);
  const [settlingTab, setSettlingTab] = useState<TabId | null>(null);
  const [premountNeighbors, setPremountNeighbors] = useState<boolean>(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const scrollSettleTimerRef = useRef<number | null>(null);
  const programmaticScrollRef = useRef<boolean>(false);
  const programmaticTimerRef = useRef<number | null>(null);
  const targetTabIndexRef = useRef<number | null>(null);
  const currentTabRef = useRef<TabId>(route.tab);
  const swipeLocked =
    aiOpen || tafsirTarget !== null || pendingBackup !== null || showLaunchIntro;

  const startTabSettle = useCallback((fromTab: TabId, toTab: TabId) => {
    if (fromTab === toTab) {
      return;
    }
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setSettlingTab(null);
      return;
    }
    setSettlingTab(fromTab);
    settleTimerRef.current = window.setTimeout(() => {
      setSettlingTab(null);
      settleTimerRef.current = null;
    }, 450);
  }, []);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      if (scrollSettleTimerRef.current !== null) {
        window.clearTimeout(scrollSettleTimerRef.current);
        scrollSettleTimerRef.current = null;
      }
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = null;
      }
    };
  }, []);

  const applyRoute = useCallback(
    (nextRoute: ParsedRoute, options?: { skipSettle?: boolean }) => {
      const fromTab = currentTabRef.current;
      if (nextRoute.tab !== fromTab) {
        if (!options?.skipSettle) {
          startTabSettle(fromTab, nextRoute.tab);
        }
        if (window.scrollY > 0) {
          window.scrollTo?.(0, 0);
        }
      }
      currentTabRef.current = nextRoute.tab;
      setRoute(nextRoute);
    },
    [startTabSettle],
  );

  useEffect(() => {
    if (!showLaunchIntro) {
      return;
    }
    try {
      window.sessionStorage.setItem(INTRO_SEEN_SESSION_KEY, '1');
    } catch {
      // Ignore sessionStorage access errors
    }
    let active = true;
    let fallbackTimer: number | null = null;
    const markReady = () => {
      if (!active) {
        return;
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      setIntroLogoReady(true);
    };
    const img = introLogoRef.current;
    if (typeof img?.decode === 'function') {
      fallbackTimer = window.setTimeout(markReady, 400);
      img.decode().then(markReady, markReady);
    } else {
      markReady();
    }
    return () => {
      active = false;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };
  }, [showLaunchIntro]);

  useEffect(() => {
    if (!showLaunchIntro || !introLogoReady) {
      return;
    }
    const timer = window.setTimeout(() => {
      setShowLaunchIntro(false);
    }, 2350);
    return () => {
      window.clearTimeout(timer);
    };
  }, [showLaunchIntro, introLogoReady]);

  const activeTab = route.tab;
  const activeTabIndex = Math.max(0, VALID_TABS.indexOf(activeTab));
  const selectedSurah = route.surah;
  const selectedHadithCollection = route.hadithCollection;
  const selectedHadithSection = route.hadithSection;

  useEffect(() => {
    const onHashChange = () => {
      const nextRoute = parseRouteFromHash(window.location.hash);
      applyRoute(nextRoute);
      if (nextRoute.tab !== 'quran' || nextRoute.surah === null) {
        setTafsirTarget(null);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [applyRoute]);

  useEffect(() => {
    if (!bridge.isSupported()) {
      setNotifPermission('unsupported');
      return;
    }
    let cancelled = false;
    bridge
      .checkPermission()
      .then((perm) => {
        if (!cancelled) {
          setNotifPermission(perm);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNotifPermission('unsupported');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [bridge]);

  useEffect(() => {
    if (!bridge.isSupported()) {
      return;
    }
    let cancelled = false;
    let timeoutId: number | null = null;

    const refreshDayKey = () => {
      const nextKey = getLocalDateKey(now ?? new Date());
      setNotifDayKey((prev) => (prev === nextKey ? prev : nextKey));
    };

    const handleResume = () => {
      refreshDayKey();
      setNotifResumeTick((tick) => tick + 1);
      bridge
        .checkPermission()
        .then((perm) => {
          if (!cancelled) {
            setNotifPermission(perm);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setNotifPermission('unsupported');
          }
        });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleResume();
      }
    };

    if (now === undefined) {
      const current = new Date();
      const nextMidnight = new Date(
        current.getFullYear(),
        current.getMonth(),
        current.getDate() + 1,
        0,
        0,
        0,
        50,
      );
      const delayMs = Math.max(1000, nextMidnight.getTime() - current.getTime());
      timeoutId = window.setTimeout(() => {
        refreshDayKey();
      }, delayMs);
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleResume);

    return () => {
      cancelled = true;
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleResume);
    };
  }, [bridge, now, notifDayKey]);

  useEffect(() => {
    if (!bridge.isSupported()) {
      return;
    }

    if (!notifPrefs.enabled) {
      setNotifSyncing(false);
      setNotifScheduledCount(0);
      void bridge.cancelAllPrayerNotifications();
      return;
    }

    let cancelled = false;
    setNotifSyncing(true);

    const runSync = async () => {
      try {
        const prayerPrefs = loadPrayerPrefs();
        const baseNow = now ?? new Date();
        const year = baseNow.getFullYear();
        const month = baseNow.getMonth() + 1;
        const daysInCurrentMonth = new Date(year, month, 0).getDate();
        const needsNextMonth = baseNow.getDate() + 6 > daysInCurrentMonth;
        const nextMonthDate = new Date(year, month, 1);

        const [currentRes, nextRes] = await Promise.all([
          fetchMonthlyPrayerTimes(year, month, prayerPrefs, { fetchImpl }),
          needsNextMonth
            ? fetchMonthlyPrayerTimes(
                nextMonthDate.getFullYear(),
                nextMonthDate.getMonth() + 1,
                prayerPrefs,
                { fetchImpl },
              ).catch(() => null)
            : Promise.resolve(null),
        ]);

        if (cancelled) {
          return;
        }

        const schedules = nextRes
          ? [...currentRes.data, ...nextRes.data]
          : currentRes.data;

        const syncNow = now ?? new Date();
        const result = await bridge.syncPrayerNotifications(
          schedules,
          notifPrefs,
          prefs.lang,
          syncNow,
        );

        if (!cancelled) {
          setNotifScheduledCount(result.scheduledCount);
          setNotifPermission(result.permission);
          setNotifError(null);
        }
      } catch {
        if (!cancelled) {
          setNotifError('notifEnableFailed');
        }
      } finally {
        if (!cancelled) {
          setNotifSyncing(false);
        }
      }
    };

    void runSync();

    return () => {
      cancelled = true;
    };
  }, [
    bridge,
    notifPrefs,
    prefs.lang,
    prayerPrefsVersion,
    fetchImpl,
    now,
    notifDayKey,
    notifResumeTick,
  ]);

  const navigateToTab = useCallback(
    (tab: TabId, options?: { skipSettle?: boolean }) => {
      const nextHash = `#/${tab}`;
      if (window.location.hash !== nextHash) {
        window.location.hash = nextHash;
      }
      applyRoute(
        {
          tab,
          surah: null,
          ayah: null,
          hadithCollection: null,
          hadithSection: null,
          hadithNumber: null,
        },
        options,
      );
      setTafsirTarget(null);
    },
    [applyRoute],
  );

  const finishProgrammaticScroll = useCallback(() => {
    if (programmaticTimerRef.current !== null) {
      window.clearTimeout(programmaticTimerRef.current);
      programmaticTimerRef.current = null;
    }
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    const targetIdx = targetTabIndexRef.current;
    programmaticScrollRef.current = false;
    targetTabIndexRef.current = null;
    const viewport = viewportRef.current;
    if (viewport) {
      delete viewport.dataset.programmaticScroll;
      if (viewport.clientWidth > 0 && targetIdx !== null) {
        const expectedLeft = targetIdx * viewport.clientWidth;
        if (Math.abs(viewport.scrollLeft - expectedLeft) > 1) {
          viewport.scrollLeft = expectedLeft;
        }
      }
    }
    setSettlingTab(null);
  }, []);

  const syncScrollToTab = useCallback(
    (index: number, behavior: ScrollBehavior) => {
      const viewport = viewportRef.current;
      if (!viewport || viewport.clientWidth <= 0) {
        return;
      }
      if (scrollSettleTimerRef.current !== null) {
        window.clearTimeout(scrollSettleTimerRef.current);
        scrollSettleTimerRef.current = null;
      }
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = null;
      }
      const left = index * viewport.clientWidth;
      if (Math.abs(viewport.scrollLeft - left) <= 1) {
        delete viewport.dataset.programmaticScroll;
        programmaticScrollRef.current = false;
        targetTabIndexRef.current = null;
        return;
      }
      programmaticScrollRef.current = true;
      targetTabIndexRef.current = index;
      if (behavior === 'smooth') {
        viewport.dataset.programmaticScroll = 'true';
        if (typeof viewport.scrollTo === 'function') {
          viewport.scrollTo({ left, behavior });
        } else {
          viewport.scrollLeft = left;
        }
        programmaticTimerRef.current = window.setTimeout(finishProgrammaticScroll, 450);
      } else {
        if (typeof viewport.scrollTo === 'function') {
          viewport.scrollTo({ left, behavior: 'auto' });
        } else {
          viewport.scrollLeft = left;
        }
        finishProgrammaticScroll();
      }
    },
    [finishProgrammaticScroll],
  );

  useEffect(() => {
    const behavior: ScrollBehavior =
      settlingTab !== null && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? 'smooth'
        : 'auto';
    syncScrollToTab(activeTabIndex, behavior);
  }, [activeTabIndex, syncScrollToTab]);

  const handleViewportScrollSettled = useCallback(() => {
    if (scrollSettleTimerRef.current !== null) {
      window.clearTimeout(scrollSettleTimerRef.current);
      scrollSettleTimerRef.current = null;
    }
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    if (programmaticScrollRef.current) {
      setPremountNeighbors(false);
      finishProgrammaticScroll();
      return;
    }

    setPremountNeighbors(false);
    setSettlingTab(null);

    if (swipeLocked) {
      return;
    }

    const viewport = viewportRef.current;
    if (!viewport || viewport.clientWidth <= 0) {
      return;
    }
    const snappedIdx = Math.max(
      0,
      Math.min(VALID_TABS.length - 1, Math.round(viewport.scrollLeft / viewport.clientWidth)),
    );
    const snappedTab = VALID_TABS[snappedIdx];
    if (snappedTab !== currentTabRef.current) {
      navigateToTab(snappedTab, { skipSettle: true });
    }
  }, [finishProgrammaticScroll, navigateToTab, swipeLocked]);

  const handleViewportScroll = useCallback(() => {
    if (programmaticScrollRef.current) {
      const viewport = viewportRef.current;
      const targetIdx = targetTabIndexRef.current;
      if (
        viewport &&
        targetIdx !== null &&
        viewport.clientWidth > 0 &&
        Math.abs(viewport.scrollLeft - targetIdx * viewport.clientWidth) <= 2
      ) {
        finishProgrammaticScroll();
      }
      return;
    }
    if (scrollSettleTimerRef.current !== null) {
      window.clearTimeout(scrollSettleTimerRef.current);
    }
    scrollSettleTimerRef.current = window.setTimeout(() => {
      scrollSettleTimerRef.current = null;
      handleViewportScrollSettled();
    }, 140);
  }, [finishProgrammaticScroll, handleViewportScrollSettled]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    viewport.addEventListener('scrollend', handleViewportScrollSettled);
    return () => {
      viewport.removeEventListener('scrollend', handleViewportScrollSettled);
    };
  }, [handleViewportScrollSettled]);

  const handleViewportTouchStart = useCallback(() => {
    if (swipeLocked) {
      return;
    }
    if (programmaticScrollRef.current) {
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = null;
      }
      programmaticScrollRef.current = false;
      targetTabIndexRef.current = null;
      if (viewportRef.current) {
        delete viewportRef.current.dataset.programmaticScroll;
      }
    }
    setPremountNeighbors(true);
  }, [swipeLocked]);

  const handleSelectSurah = useCallback(
    (surah: number | null, ayah: number | null = null) => {
      const validAyah =
        surah !== null && ayah !== null && Number.isInteger(ayah) && ayah >= 1
          ? ayah
          : null;
      const nextHash =
        surah !== null
          ? validAyah !== null
            ? `#/quran/${surah}/${validAyah}`
            : `#/quran/${surah}`
          : '#/quran';
      if (window.location.hash !== nextHash) {
        window.location.hash = nextHash;
      }
      applyRoute({
        tab: 'quran',
        surah,
        ayah: validAyah,
        hadithCollection: null,
        hadithSection: null,
        hadithNumber: null,
      });
      setNavigationNonce((n) => n + 1);
      if (surah === null) {
        setTafsirTarget(null);
      }
    },
    [applyRoute],
  );

  const handleSelectHadithCollection = useCallback(
    (collection: HadithCollectionId | null) => {
      const nextHash = collection !== null ? `#/hadith/${collection}` : '#/hadith';
      if (window.location.hash !== nextHash) {
        window.location.hash = nextHash;
      }
      applyRoute({
        tab: 'hadith',
        surah: null,
        ayah: null,
        hadithCollection: collection,
        hadithSection: null,
        hadithNumber: null,
      });
    },
    [applyRoute],
  );

  const handleSelectHadithSection = useCallback(
    (
      collection: HadithCollectionId,
      section: number | null,
      hadithNumber: number | null = null,
      options?: { replaceHistory?: boolean },
    ) => {
      const validHadith =
        hadithNumber !== null && Number.isFinite(hadithNumber) && hadithNumber > 0
          ? hadithNumber
          : null;
      const nextHash =
        section !== null
          ? validHadith !== null
            ? `#/hadith/${collection}/${section}/${validHadith}`
            : `#/hadith/${collection}/${section}`
          : validHadith !== null
            ? `#/hadith/${collection}/h/${validHadith}`
            : `#/hadith/${collection}`;
      if (window.location.hash !== nextHash) {
        if (options?.replaceHistory) {
          try {
            window.history.replaceState(null, '', nextHash);
          } catch {
            window.location.hash = nextHash;
          }
        } else {
          window.location.hash = nextHash;
        }
      }
      applyRoute({
        tab: 'hadith',
        surah: null,
        ayah: null,
        hadithCollection: collection,
        hadithSection: section,
        hadithNumber: validHadith,
      });
      setNavigationNonce((n) => n + 1);
    },
    [applyRoute],
  );

  const handleOpenTafsir = useCallback(
    (surah: number, ayah: number | null, surahName: string, totalAyahs?: number) => {
      setAiOpen(false);
      setTafsirTarget({ surah, ayah, surahName, totalAyahs });
    },
    [],
  );

  const handleChangeTafsirAyah = useCallback((ayah: number) => {
    setTafsirTarget((prev) => (prev ? { ...prev, ayah } : prev));
  }, []);

  const handleCloseTafsir = useCallback(() => {
    setTafsirTarget(null);
  }, []);

  const handleToggleAiDrawer = useCallback(() => {
    setAiOpen((prev) => {
      const next = !prev;
      if (next) {
        setTafsirTarget(null);
      }
      return next;
    });
  }, []);

  const refreshAiModels = useCallback(
    async (apiKey: string, basePrefs: AiPrefs) => {
      const seq = ++aiDiscoverySeqRef.current;
      setAiModelsLoading(true);
      setAiModelsNotice(null);
      try {
        const discovered = await discoverAvailableGeminiModels(apiKey, {
          fetchImpl,
        });
        if (aiDiscoverySeqRef.current !== seq) {
          return;
        }
        const next = sanitizeAiPrefs({
          ...basePrefs,
          apiKey,
          model: discovered[0]?.id ?? basePrefs.model,
          discoveredModels: discovered,
        });
        setAiPrefs(next);
        saveAiPrefs(next);
        setAiModelsNotice('aiModelsDetectedNote');
      } catch {
        if (aiDiscoverySeqRef.current !== seq) {
          return;
        }
        setAiModelsNotice('aiModelsDetectError');
      } finally {
        if (aiDiscoverySeqRef.current === seq) {
          setAiModelsLoading(false);
        }
      }
    },
    [fetchImpl],
  );

  const handleSaveAiKey = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = aiKeyInput.trim();
      if (trimmed.length === 0) {
        return;
      }
      const next = sanitizeAiPrefs({ ...aiPrefs, apiKey: trimmed });
      setAiPrefs(next);
      saveAiPrefs(next);
      setAiKeyInput('');
      void refreshAiModels(trimmed, next);
    },
    [aiKeyInput, aiPrefs, refreshAiModels],
  );

  const handleClearAiKey = useCallback(() => {
    aiDiscoverySeqRef.current += 1;
    clearAiApiKey();
    setAiPrefs((prev) => ({ apiKey: '', model: prev.model }));
    setAiKeyInput('');
    setAiModelsLoading(false);
    setAiModelsNotice(null);
  }, []);

  const handlePrayerPrefsChange = useCallback(() => {
    setPrayerPrefsVersion((v) => v + 1);
  }, []);

  const handleDownloadBackup = useCallback(async () => {
    setBackupError(null);
    setBackupNotice(null);
    const payload = createBackupPayload({ now });
    const json = serializeBackup(payload);
    const filename = getBackupFilename(now);

    if (isCapacitorNativeWebView()) {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          let sharedWithFile = false;
          if (typeof File !== 'undefined') {
            const file = new File([json], filename, { type: 'application/json' });
            if (!navigator.canShare || navigator.canShare({ files: [file] })) {
              await navigator.share({ title: filename, files: [file] });
              sharedWithFile = true;
            }
          }
          if (!sharedWithFile) {
            await navigator.share({ title: filename, text: json });
          }
          setBackupNotice('backupExportedNotice');
          return;
        } catch (err) {
          if (
            typeof err === 'object' &&
            err !== null &&
            'name' in err &&
            (err as { name?: unknown }).name === 'AbortError'
          ) {
            return;
          }
        }
      }

      const copied = await copyTextToClipboard(json);
      if (copied) {
        setBackupNotice('backupCopiedNotice');
      } else {
        setBackupError('backupCopyFailed');
      }
      return;
    }

    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setBackupNotice('backupExportedNotice');
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }, [now]);

  const handleCopyBackup = useCallback(async () => {
    setBackupError(null);
    setBackupNotice(null);
    const json = serializeBackup(createBackupPayload({ now }));
    const copied = await copyTextToClipboard(json);
    if (copied) {
      setBackupNotice('backupCopiedNotice');
    } else {
      setBackupError('backupCopyFailed');
    }
  }, [now]);

  const handleValidateBackupText = useCallback(
    (rawText: string) => {
      setBackupError(null);
      setBackupNotice(null);
      const parsed = parseBackupJson(
        rawText,
        now ? { todayKey: getLocalDateKey(now) } : undefined,
      );
      if (!parsed.ok) {
        setPendingBackup(null);
        setBackupError(BACKUP_ERROR_KEYS[parsed.error]);
        return;
      }
      setPendingBackup(parsed.payload);
    },
    [now],
  );

  const handleBackupFileChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) {
        return;
      }
      if (file.size > MAX_BACKUP_BYTES) {
        setPendingBackup(null);
        setBackupNotice(null);
        setBackupError('backupErrorTooLarge');
        return;
      }
      try {
        const text = await readFileAsText(file);
        handleValidateBackupText(text);
      } catch {
        setPendingBackup(null);
        setBackupNotice(null);
        setBackupError('backupFileReadError');
      }
    },
    [handleValidateBackupText],
  );

  const handleBackupPasteSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      handleValidateBackupText(backupPasteText);
    },
    [backupPasteText, handleValidateBackupText],
  );

  const handleCancelBackupRestore = useCallback(() => {
    setPendingBackup(null);
    setBackupError(null);
  }, []);

  const handleConfirmBackupRestore = useCallback(() => {
    if (!pendingBackup) {
      return;
    }
    const result = applyBackupToStorage(pendingBackup.data);
    if (!result.ok) {
      setBackupNotice(null);
      setBackupError('backupStorageError');
      return;
    }

    replaceWorshipState(pendingBackup.data.worship);
    replaceReadingState(pendingBackup.data.reading);
    replacePrefs(pendingBackup.data.prefs);
    replaceAudioPrefs(pendingBackup.data.audio);
    setNotifPrefs(pendingBackup.data.prayerNotif);
    setPrayerPrefsVersion((v) => v + 1);

    setPendingBackup(null);
    setBackupPasteText('');
    setBackupPasteOpen(false);
    setBackupError(null);
    setBackupNotice('backupRestoredNotice');
  }, [
    pendingBackup,
    replaceWorshipState,
    replaceReadingState,
    replacePrefs,
    replaceAudioPrefs,
  ]);

  const handleEnableNotifications = useCallback(async () => {
    setNotifError(null);
    setNotifEnabling(true);
    try {
      const permission = await bridge.requestPermission();
      setNotifPermission(permission);
      if (permission === 'granted') {
        const next: PrayerNotificationPrefs = {
          ...notifPrefs,
          enabled: true,
        };
        savePrayerNotifPrefs(next);
        setNotifPrefs(next);
      } else if (permission !== 'denied') {
        setNotifError('notifEnableFailed');
      }
    } catch {
      setNotifPermission('unsupported');
      setNotifError('notifEnableFailed');
    } finally {
      setNotifEnabling(false);
    }
  }, [bridge, notifPrefs]);

  const handleDisableNotifications = useCallback(() => {
    setNotifError(null);
    const next: PrayerNotificationPrefs = {
      ...notifPrefs,
      enabled: false,
    };
    savePrayerNotifPrefs(next);
    setNotifPrefs(next);
  }, [notifPrefs]);

  const handleToggleNotifPrayer = useCallback(
    (salat: SalatName) => {
      const next: PrayerNotificationPrefs = {
        ...notifPrefs,
        prayers: {
          ...notifPrefs.prayers,
          [salat]: !notifPrefs.prayers[salat],
        },
      };
      savePrayerNotifPrefs(next);
      setNotifPrefs(next);
    },
    [notifPrefs],
  );

  const handleSelectNotifLead = useCallback(
    (leadMinutes: PrayerLeadMinutes) => {
      const next: PrayerNotificationPrefs = {
        ...notifPrefs,
        leadMinutes,
      };
      savePrayerNotifPrefs(next);
      setNotifPrefs(next);
    },
    [notifPrefs],
  );

  const notifSupported = bridge.isSupported();
  const notifEffectivelyActive =
    notifSupported && notifPrefs.enabled && notifPermission === 'granted';
  const notifStatusKey: TranslationKey = !notifSupported
    ? 'notifStatusOff'
    : notifPermission === 'denied'
      ? 'notifStatusDenied'
      : notifEffectivelyActive
        ? 'notifStatusActive'
        : 'notifStatusOff';
  const notifBadgeSyncStatus: 'synced' | 'error' | 'local' =
    notifStatusKey === 'notifStatusActive'
      ? 'synced'
      : notifStatusKey === 'notifStatusDenied'
        ? 'error'
        : 'local';

  return (
    <div className={currentTrack !== null ? 'app-layout has-audio-bar' : 'app-layout'}>
      {showLaunchIntro && (
        <div
          className="launch-intro"
          data-ready={introLogoReady ? 'true' : 'false'}
          aria-hidden="true"
          role="presentation"
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) {
              setShowLaunchIntro(false);
            }
          }}
        >
          <div className="launch-intro-emblem">
            <span className="launch-intro-halo" />
            <img
              ref={introLogoRef}
              className="launch-intro-logo"
              src="./logo.png"
              alt=""
              width={96}
              height={96}
              loading="eager"
              decoding="sync"
              fetchPriority="high"
            />
          </div>
        </div>
      )}

      <header className="app-header">
        <div className="header-inner">
          <div className="brand">
            <img
              className="brand-logo"
              src="./logo.png"
              alt={t(prefs.lang, 'brandLogoAlt')}
              width={38}
              height={38}
            />
            <div className="brand-text">
              <span className="brand-title">{t(prefs.lang, 'appName')}</span>
              <span className="brand-tagline">{t(prefs.lang, 'appTagline')}</span>
            </div>
          </div>

          <nav className="desktop-nav" aria-label={t(prefs.lang, 'primaryNavAria')}>
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className="desktop-tab-btn"
                aria-current={activeTab === tab.id ? 'page' : undefined}
                onClick={() => navigateToTab(tab.id)}
              >
                <TabIcon tab={tab.id} />
                <span>{t(prefs.lang, tab.labelKey)}</span>
              </button>
            ))}
          </nav>

          <div className="header-actions">
            <button
              type="button"
              className="icon-btn"
              aria-label={t(prefs.lang, 'aiButtonAria')}
              aria-expanded={aiOpen}
              onClick={handleToggleAiDrawer}
            >
              {t(prefs.lang, 'aiButtonLabel')}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={t(prefs.lang, 'langToggleAria')}
              onClick={toggleLang}
            >
              {prefs.lang === 'en' ? t(prefs.lang, 'langBn') : t(prefs.lang, 'langEn')}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={t(prefs.lang, 'themeToggleAria')}
              onClick={toggleTheme}
            >
              <ThemeIcon isDark={prefs.theme === 'dark'} />
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        <div
          ref={viewportRef}
          className="tab-carousel-viewport"
          data-swipe-locked={swipeLocked ? 'true' : undefined}
          onTouchStart={handleViewportTouchStart}
          onScroll={handleViewportScroll}
        >
          {TABS.map((tabMeta, idx) => {
            const isActive = tabMeta.id === activeTab;
            const isOutgoing = !isActive && tabMeta.id === settlingTab;
            const isNeighbor = premountNeighbors && Math.abs(idx - activeTabIndex) === 1;

            return (
              <div
                key={tabMeta.id}
                className="tab-carousel-slide"
                aria-hidden={!isActive ? 'true' : undefined}
              >
                {isActive || isOutgoing || isNeighbor ? (
                  <section
                    className={isOutgoing ? 'content-card tab-slide-outgoing' : 'content-card'}
                    aria-labelledby={isActive ? 'active-tab-title' : undefined}
                  >
                      <div className="card-header">
                        {isActive ? (
                          <h1 id="active-tab-title" className="page-title">
                            {t(prefs.lang, tabMeta.labelKey)}
                          </h1>
                        ) : (
                          <span className="page-title">{t(prefs.lang, tabMeta.labelKey)}</span>
                        )}
                        <span className="status-badge">
                          <span className="status-dot" aria-hidden="true" />
                          {t(prefs.lang, 'offlineReady')}
                        </span>
                      </div>

                      <p className="page-description">{t(prefs.lang, tabMeta.descriptionKey)}</p>

                      {tabMeta.id === 'today' && (
                        <TodayView
                          onOpenSurah={handleSelectSurah}
                          onOpenQuran={() => navigateToTab('quran')}
                          onPrayerPrefsChange={handlePrayerPrefsChange}
                          fetchImpl={fetchImpl}
                          now={now}
                        />
                      )}

                      {tabMeta.id === 'quran' && (
                        <QuranView
                          selectedSurah={selectedSurah}
                          targetAyah={route.ayah}
                          navigationNonce={navigationNonce}
                          onSelectSurah={handleSelectSurah}
                          onOpenTafsir={handleOpenTafsir}
                          fetchImpl={fetchImpl}
                        />
                      )}

                      {tabMeta.id === 'hadith' && (
                        <HadithView
                          selectedCollection={selectedHadithCollection}
                          selectedSection={selectedHadithSection}
                          targetHadith={route.hadithNumber}
                          navigationNonce={navigationNonce}
                          onSelectCollection={handleSelectHadithCollection}
                          onSelectSection={handleSelectHadithSection}
                          fetchImpl={fetchImpl}
                        />
                      )}

                      {tabMeta.id === 'study' && (
                        <StudyView
                          onOpenSurah={handleSelectSurah}
                          onOpenHadith={handleSelectHadithSection}
                        />
                      )}

                      {tabMeta.id === 'settings' && (
            <div className="settings-stack">
              <div className="settings-group">
                <span className="settings-label">{t(prefs.lang, 'themeLabel')}</span>
                <div className="segmented-control" role="group" aria-label={t(prefs.lang, 'themeLabel')}>
                  <button
                    type="button"
                    className="segment-btn"
                    aria-pressed={prefs.theme === 'light'}
                    onClick={() => setTheme('light')}
                  >
                    {t(prefs.lang, 'themeLight')}
                  </button>
                  <button
                    type="button"
                    className="segment-btn"
                    aria-pressed={prefs.theme === 'dark'}
                    onClick={() => setTheme('dark')}
                  >
                    {t(prefs.lang, 'themeDark')}
                  </button>
                </div>
              </div>

              <div className="settings-group">
                <span className="settings-label">{t(prefs.lang, 'langLabel')}</span>
                <div className="segmented-control" role="group" aria-label={t(prefs.lang, 'langLabel')}>
                  <button
                    type="button"
                    className="segment-btn"
                    aria-pressed={prefs.lang === 'en'}
                    onClick={() => setLang('en')}
                  >
                    {t(prefs.lang, 'langEn')}
                  </button>
                  <button
                    type="button"
                    className="segment-btn"
                    aria-pressed={prefs.lang === 'bn'}
                    onClick={() => setLang('bn')}
                  >
                    {t(prefs.lang, 'langBn')}
                  </button>
                </div>
              </div>

              <div className="settings-group">
                <span className="settings-label">{t(prefs.lang, 'scriptLabel')}</span>
                <div className="segmented-control" role="group" aria-label={t(prefs.lang, 'scriptLabel')}>
                  <button
                    type="button"
                    className="segment-btn"
                    aria-pressed={prefs.arabicScript === 'indopak'}
                    onClick={() => setArabicScript('indopak')}
                  >
                    {t(prefs.lang, 'scriptIndopak')}
                  </button>
                  <button
                    type="button"
                    className="segment-btn"
                    aria-pressed={prefs.arabicScript === 'uthmani'}
                    onClick={() => setArabicScript('uthmani')}
                  >
                    {t(prefs.lang, 'scriptUthmani')}
                  </button>
                </div>
              </div>

              <div className="settings-group">
                <span className="settings-label">{t(prefs.lang, 'audioReciterLabel')}</span>
                <div className="reciter-grid" role="group" aria-label={t(prefs.lang, 'audioReciterLabel')}>
                  {AUDIO_RECITERS.map((reciter) => (
                    <button
                      key={reciter.id}
                      type="button"
                      className="segment-btn"
                      aria-pressed={reciterId === reciter.id}
                      onClick={() => setReciterId(reciter.id)}
                    >
                      {prefs.lang === 'bn' ? reciter.nameBn : reciter.nameEn}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-group">
                <span className="settings-label">{t(prefs.lang, 'audioAutoAdvanceLabel')}</span>
                <div className="segmented-control" role="group" aria-label={t(prefs.lang, 'audioAutoAdvanceLabel')}>
                  <button
                    type="button"
                    className="segment-btn"
                    aria-pressed={autoAdvance}
                    onClick={() => setAutoAdvance(true)}
                  >
                    {t(prefs.lang, 'audioAutoAdvanceOn')}
                  </button>
                  <button
                    type="button"
                    className="segment-btn"
                    aria-pressed={!autoAdvance}
                    onClick={() => setAutoAdvance(false)}
                  >
                    {t(prefs.lang, 'audioAutoAdvanceOff')}
                  </button>
                </div>
              </div>

              <div className="sync-card">
                <div className="sync-card-header">
                  <span className="sync-card-title">{t(prefs.lang, 'notifSettingsTitle')}</span>
                  <span
                    className="status-badge sync-status-badge"
                    data-sync-status={notifBadgeSyncStatus}
                  >
                    <span className="status-dot" aria-hidden="true" />
                    {t(prefs.lang, notifStatusKey)}
                  </span>
                </div>

                {!notifSupported ? (
                  <p className="sync-card-text">{t(prefs.lang, 'notifWebOnlyNote')}</p>
                ) : (
                  <>
                    <p className="sync-card-text">{t(prefs.lang, 'notifSettingsNote')}</p>

                    <div className="sync-actions">
                      {!notifEffectivelyActive ? (
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={notifEnabling}
                          onClick={() => void handleEnableNotifications()}
                        >
                          {t(prefs.lang, 'notifEnableCta')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={handleDisableNotifications}
                        >
                          {t(prefs.lang, 'notifDisableCta')}
                        </button>
                      )}
                    </div>

                    {notifPermission === 'denied' && (
                      <div className="sync-error" role="alert">
                        <span>{t(prefs.lang, 'notifDeniedHelp')}</span>
                      </div>
                    )}

                    {notifError !== null && (
                      <div className="sync-error" role="alert">
                        <span>{t(prefs.lang, notifError)}</span>
                      </div>
                    )}

                    {notifPrefs.enabled && (
                      <>
                        <div className="settings-group">
                          <span className="settings-label">
                            {t(prefs.lang, 'notifPrayersLabel')}
                          </span>
                          <div
                            className="salat-grid"
                            role="group"
                            aria-label={t(prefs.lang, 'notifPrayersLabel')}
                          >
                            {SALAT_NAMES.map((salat) => (
                              <button
                                key={salat}
                                type="button"
                                className="salat-btn"
                                aria-pressed={notifPrefs.prayers[salat]}
                                onClick={() => handleToggleNotifPrayer(salat)}
                              >
                                {t(prefs.lang, SALAT_LABEL_KEYS[salat])}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="settings-group">
                          <span className="settings-label">
                            {t(prefs.lang, 'notifLeadLabel')}
                          </span>
                          <div
                            className="segmented-control notif-lead-group"
                            role="group"
                            aria-label={t(prefs.lang, 'notifLeadLabel')}
                          >
                            {NOTIF_LEAD_OPTIONS.map((option) => (
                              <button
                                key={option.value}
                                type="button"
                                className="segment-btn"
                                aria-pressed={notifPrefs.leadMinutes === option.value}
                                onClick={() => handleSelectNotifLead(option.value)}
                              >
                                {t(prefs.lang, option.labelKey)}
                              </button>
                            ))}
                          </div>
                        </div>

                        <p
                          className="notif-summary-text"
                          aria-live="polite"
                          aria-busy={notifSyncing}
                        >
                          {t(prefs.lang, 'notifScheduledSummary')}: {notifScheduledCount}
                        </p>
                      </>
                    )}
                  </>
                )}
              </div>

              <div className="sync-card">
                <div className="sync-card-header">
                  <span className="sync-card-title">{t(prefs.lang, 'aiSettingsTitle')}</span>
                  {hasAiApiKey(aiPrefs) && (
                    <span className="status-badge">
                      <span className="status-dot" aria-hidden="true" />
                      {t(prefs.lang, 'aiKeySavedBadge')}
                    </span>
                  )}
                </div>
                <p className="sync-card-text">{t(prefs.lang, 'aiSettingsNote')}</p>

                <div className="settings-group">
                  <span className="settings-label">{t(prefs.lang, 'aiModelLabel')}</span>
                  <div className="ai-tier-grid" role="group" aria-label={t(prefs.lang, 'aiModelLabel')}>
                    {(aiPrefs.discoveredModels?.length
                      ? aiPrefs.discoveredModels
                      : DEFAULT_TIERED_MODELS
                    ).map((modelOption) => (
                      <button
                        key={modelOption.id}
                        type="button"
                        className="segment-btn ai-tier-btn"
                        aria-pressed={aiPrefs.model === modelOption.id}
                        onClick={() => {
                          const next: AiPrefs = { ...aiPrefs, model: modelOption.id };
                          setAiPrefs(next);
                          saveAiPrefs(next);
                        }}
                      >
                        <span className="ai-tier-badge">
                          {t(prefs.lang, AI_TIER_LABEL_KEYS[modelOption.tier])}
                        </span>
                        <span className="ai-tier-model">{modelOption.label}</span>
                      </button>
                    ))}
                  </div>
                  {aiModelsLoading && (
                    <p className="notif-summary-text" role="status">
                      {t(prefs.lang, 'aiDetectingModels')}
                    </p>
                  )}
                  {!aiModelsLoading && aiModelsNotice !== null && (
                    <p className="notif-summary-text" aria-live="polite">
                      {t(prefs.lang, aiModelsNotice)}
                    </p>
                  )}
                </div>

                <form className="ai-key-form" onSubmit={handleSaveAiKey}>
                  <label htmlFor="ai-api-key-input" className="settings-label">
                    {t(prefs.lang, 'aiApiKeyLabel')}
                  </label>
                  <input
                    id="ai-api-key-input"
                    type="password"
                    className="ai-key-input"
                    autoComplete="off"
                    value={aiKeyInput}
                    placeholder={t(prefs.lang, 'aiApiKeyPlaceholder')}
                    onChange={(event) => setAiKeyInput(event.target.value)}
                  />
                  <div className="sync-actions">
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={aiKeyInput.trim().length === 0}
                    >
                      {t(prefs.lang, 'aiSaveKey')}
                    </button>
                    {hasAiApiKey(aiPrefs) && (
                      <>
                        <button
                          type="button"
                          className="btn-ghost"
                          disabled={aiModelsLoading}
                          onClick={() => void refreshAiModels(aiPrefs.apiKey, aiPrefs)}
                        >
                          {t(prefs.lang, 'aiRefreshModelsCta')}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={handleClearAiKey}
                        >
                          {t(prefs.lang, 'aiClearKey')}
                        </button>
                      </>
                    )}
                  </div>
                </form>
              </div>

              <div className="sync-card">
                <div className="sync-card-header">
                  <span className="sync-card-title">{t(prefs.lang, 'backupSettingsTitle')}</span>
                </div>
                <p className="sync-card-text">{t(prefs.lang, 'backupSettingsNote')}</p>

                <div className="sync-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={handleDownloadBackup}
                  >
                    {t(prefs.lang, 'backupDownloadCta')}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void handleCopyBackup()}
                  >
                    {t(prefs.lang, 'backupCopyCta')}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => backupFileInputRef.current?.click()}
                  >
                    {t(prefs.lang, 'backupImportFileCta')}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    aria-expanded={backupPasteOpen}
                    onClick={() => {
                      setBackupPasteOpen((open) => !open);
                      setBackupError(null);
                      setBackupNotice(null);
                    }}
                  >
                    {t(prefs.lang, 'backupPasteToggleCta')}
                  </button>
                </div>

                <input
                  ref={backupFileInputRef}
                  type="file"
                  accept="application/json,.json"
                  hidden
                  onChange={(event) => void handleBackupFileChange(event)}
                />

                {backupPasteOpen && (
                  <form className="ai-key-form" onSubmit={handleBackupPasteSubmit}>
                    <label htmlFor="backup-json-textarea" className="settings-label">
                      {t(prefs.lang, 'backupPasteLabel')}
                    </label>
                    <textarea
                      id="backup-json-textarea"
                      className="backup-json-input"
                      value={backupPasteText}
                      placeholder={t(prefs.lang, 'backupPastePlaceholder')}
                      onChange={(event) => setBackupPasteText(event.target.value)}
                    />
                    <div className="sync-actions">
                      <button
                        type="submit"
                        className="btn-primary"
                        disabled={backupPasteText.trim().length === 0}
                      >
                        {t(prefs.lang, 'backupPasteApplyCta')}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          setBackupPasteOpen(false);
                          setBackupPasteText('');
                          setBackupError(null);
                        }}
                      >
                        {t(prefs.lang, 'backupCancelCta')}
                      </button>
                    </div>
                  </form>
                )}

                {pendingBackup !== null && (
                  <div
                    className="backup-confirm-box"
                    role="alertdialog"
                    aria-labelledby="backup-confirm-title"
                    aria-describedby="backup-confirm-message"
                  >
                    <span id="backup-confirm-title" className="sync-card-title">
                      {t(prefs.lang, 'backupConfirmTitle')}
                    </span>
                    <p id="backup-confirm-message" className="sync-card-text">
                      {t(prefs.lang, 'backupConfirmMessage')}
                    </p>
                    <div className="sync-actions">
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={handleConfirmBackupRestore}
                      >
                        {t(prefs.lang, 'backupConfirmCta')}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={handleCancelBackupRestore}
                      >
                        {t(prefs.lang, 'backupCancelCta')}
                      </button>
                    </div>
                  </div>
                )}

                {backupError !== null && (
                  <div className="sync-error" role="alert">
                    <span>{t(prefs.lang, backupError)}</span>
                  </div>
                )}

                {backupNotice !== null && (
                  <div className="backup-status" role="status">
                    <span>{t(prefs.lang, backupNotice)}</span>
                  </div>
                )}
              </div>
            </div>
          )}
                  </section>
                ) : (
                  <div className="content-card tab-slide-preview">
                    <div className="tab-preview-bar tab-preview-bar-title" />
                    <div className="tab-preview-bar tab-preview-bar-subtitle" />
                    <div className="tab-preview-block" />
                    <div className="tab-preview-block tab-preview-block-short" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </main>

      <nav className="bottom-nav" aria-label={t(prefs.lang, 'mobileNavAria')}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className="bottom-tab-btn"
            aria-current={activeTab === tab.id ? 'page' : undefined}
            onClick={() => navigateToTab(tab.id)}
          >
            <TabIcon tab={tab.id} />
            <span>{t(prefs.lang, tab.labelKey)}</span>
          </button>
        ))}
      </nav>

      <AudioPlayerBar />

      <TafsirDrawer
        target={tafsirTarget}
        onClose={handleCloseTafsir}
        onChangeAyah={handleChangeTafsirAyah}
        fetchImpl={fetchImpl}
      />

      <AiAssistantDrawer
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        onOpenSettings={() => {
          setAiOpen(false);
          navigateToTab('settings');
        }}
        onOpenSurah={(surah, ayah) => {
          setAiOpen(false);
          handleSelectSurah(surah, ayah ?? null);
        }}
        onOpenHadith={(col, sec, hadithNum) => {
          setAiOpen(false);
          handleSelectHadithSection(col, sec, hadithNum ?? null);
        }}
        aiPrefs={aiPrefs}
        fetchImpl={fetchImpl}
      />
    </div>
  );
}

export default App;
