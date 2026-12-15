import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Lang } from '../i18n/translations';

export type ThemeMode = 'light' | 'dark';
export type ArabicScript = 'indopak' | 'uthmani';

export interface Preferences {
  theme: ThemeMode;
  lang: Lang;
  arabicScript: ArabicScript;
}

export const PREFS_STORAGE_KEY = 'noorsakinah_prefs_v1';

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'light',
  lang: 'en',
  arabicScript: 'indopak',
};

function sanitizePreferences(raw: unknown): Preferences {
  if (typeof raw !== 'object' || raw === null) {
    return DEFAULT_PREFERENCES;
  }

  const candidate = raw as Record<string, unknown>;
  const theme: ThemeMode =
    candidate.theme === 'light' || candidate.theme === 'dark'
      ? candidate.theme
      : DEFAULT_PREFERENCES.theme;
  const lang: Lang =
    candidate.lang === 'en' || candidate.lang === 'bn'
      ? candidate.lang
      : DEFAULT_PREFERENCES.lang;
  const arabicScript: ArabicScript =
    candidate.arabicScript === 'indopak' || candidate.arabicScript === 'uthmani'
      ? candidate.arabicScript
      : DEFAULT_PREFERENCES.arabicScript;

  return { theme, lang, arabicScript };
}

function loadPreferences(): Preferences {
  try {
    const stored = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!stored) {
      return DEFAULT_PREFERENCES;
    }
    return sanitizePreferences(JSON.parse(stored));
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function savePreferences(prefs: Preferences): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export interface PreferencesContextValue {
  prefs: Preferences;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
  setArabicScript: (arabicScript: ArabicScript) => void;
  replacePrefs: (next: Preferences) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Preferences>(loadPreferences);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', prefs.theme);
    document.documentElement.lang = prefs.lang;
    savePreferences(prefs);
  }, [prefs]);

  const setTheme = useCallback((theme: ThemeMode) => {
    setPrefs((prev) => ({ ...prev, theme }));
  }, []);

  const toggleTheme = useCallback(() => {
    setPrefs((prev) => ({
      ...prev,
      theme: prev.theme === 'light' ? 'dark' : 'light',
    }));
  }, []);

  const setLang = useCallback((lang: Lang) => {
    setPrefs((prev) => ({ ...prev, lang }));
  }, []);

  const toggleLang = useCallback(() => {
    setPrefs((prev) => ({
      ...prev,
      lang: prev.lang === 'en' ? 'bn' : 'en',
    }));
  }, []);

  const setArabicScript = useCallback((arabicScript: ArabicScript) => {
    setPrefs((prev) => ({ ...prev, arabicScript }));
  }, []);

  const replacePrefs = useCallback((next: Preferences) => {
    setPrefs(sanitizePreferences(next));
  }, []);

  const value = useMemo<PreferencesContextValue>(
    () => ({
      prefs,
      setTheme,
      toggleTheme,
      setLang,
      toggleLang,
      setArabicScript,
      replacePrefs,
    }),
    [prefs, setTheme, toggleTheme, setLang, toggleLang, setArabicScript, replacePrefs],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used within a PreferencesProvider');
  }
  return ctx;
}
