import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { TRANSLATIONS, t } from '../i18n/translations';
import {
  DEFAULT_PREFERENCES,
  PREFS_STORAGE_KEY,
  PreferencesProvider,
  usePreferences,
} from '../store/preferences';

function PrefsHarness() {
  const { prefs, toggleTheme, toggleLang, setArabicScript } = usePreferences();
  return (
    <div>
      <span data-testid="theme">{prefs.theme}</span>
      <span data-testid="lang">{prefs.lang}</span>
      <span data-testid="script">{prefs.arabicScript}</span>
      <button type="button" onClick={toggleTheme}>
        Toggle Theme
      </button>
      <button type="button" onClick={toggleLang}>
        Toggle Lang
      </button>
      <button type="button" onClick={() => setArabicScript('uthmani')}>
        Use Uthmani
      </button>
    </div>
  );
}

describe('i18n translations', () => {
  it('returns en and bn strings and falls back to en when bn is blank or missing', () => {
    expect(t('en', 'tabQuran')).toBe('Quran');
    expect(t('bn', 'tabQuran')).toBe('কুরআন');

    const partialDict = {
      en: { ...TRANSLATIONS.en },
      bn: {
        ...TRANSLATIONS.bn,
        appTagline: '   ',
        tabStudy: undefined,
      },
    };

    expect(t('bn', 'appTagline', partialDict)).toBe(TRANSLATIONS.en.appTagline);
    expect(t('bn', 'tabStudy', partialDict)).toBe(TRANSLATIONS.en.tabStudy);
  });
});

describe('PreferencesProvider', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.lang = '';
  });

  it('uses default preferences and syncs document attributes', () => {
    render(
      <PreferencesProvider>
        <PrefsHarness />
      </PreferencesProvider>,
    );

    expect(screen.getByTestId('theme').textContent).toBe(DEFAULT_PREFERENCES.theme);
    expect(screen.getByTestId('lang').textContent).toBe(DEFAULT_PREFERENCES.lang);
    expect(screen.getByTestId('script').textContent).toBe(DEFAULT_PREFERENCES.arabicScript);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.lang).toBe('en');
  });

  it('updates DOM attributes and localStorage when toggling theme, lang, and script', () => {
    render(
      <PreferencesProvider>
        <PrefsHarness />
      </PreferencesProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Toggle Theme' }));
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Lang' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use Uthmani' }));

    expect(screen.getByTestId('theme').textContent).toBe('dark');
    expect(screen.getByTestId('lang').textContent).toBe('bn');
    expect(screen.getByTestId('script').textContent).toBe('uthmani');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.lang).toBe('bn');

    const saved = JSON.parse(window.localStorage.getItem(PREFS_STORAGE_KEY) ?? '{}');
    expect(saved).toEqual({
      theme: 'dark',
      lang: 'bn',
      arabicScript: 'uthmani',
    });
  });

  it('falls back safely to defaults on corrupt JSON or invalid enum values in localStorage', () => {
    window.localStorage.setItem(PREFS_STORAGE_KEY, '{not-valid-json');

    const { unmount } = render(
      <PreferencesProvider>
        <PrefsHarness />
      </PreferencesProvider>,
    );

    expect(screen.getByTestId('theme').textContent).toBe('light');
    expect(screen.getByTestId('lang').textContent).toBe('en');
    expect(screen.getByTestId('script').textContent).toBe('indopak');
    unmount();

    window.localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({ theme: 'sepia', lang: 'fr', arabicScript: 'kufi' }),
    );

    render(
      <PreferencesProvider>
        <PrefsHarness />
      </PreferencesProvider>,
    );

    expect(screen.getByTestId('theme').textContent).toBe('light');
    expect(screen.getByTestId('lang').textContent).toBe('en');
    expect(screen.getByTestId('script').textContent).toBe('indopak');
  });

  it('replaces preferences via replacePrefs, syncs DOM and localStorage, and sanitizes invalid values', () => {
    const { result } = renderHook(() => usePreferences(), {
      wrapper: ({ children }) => <PreferencesProvider>{children}</PreferencesProvider>,
    });

    act(() => {
      result.current.replacePrefs({
        theme: 'dark',
        lang: 'bn',
        arabicScript: 'uthmani',
      });
    });

    expect(result.current.prefs).toEqual({
      theme: 'dark',
      lang: 'bn',
      arabicScript: 'uthmani',
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.lang).toBe('bn');
    expect(JSON.parse(window.localStorage.getItem(PREFS_STORAGE_KEY) ?? '{}')).toEqual({
      theme: 'dark',
      lang: 'bn',
      arabicScript: 'uthmani',
    });

    act(() => {
      result.current.replacePrefs({
        theme: 'sepia' as never,
        lang: 'fr' as never,
        arabicScript: 'kufi' as never,
      });
    });

    expect(result.current.prefs).toEqual(DEFAULT_PREFERENCES);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.lang).toBe('en');
    expect(JSON.parse(window.localStorage.getItem(PREFS_STORAGE_KEY) ?? '{}')).toEqual(
      DEFAULT_PREFERENCES,
    );
  });

  it('throws a clear error when usePreferences is called outside PreferencesProvider', () => {
    expect(() => render(<PrefsHarness />)).toThrow(
      'usePreferences must be used within a PreferencesProvider',
    );
  });
});
