import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PreferencesProvider, PREFS_STORAGE_KEY } from '../store/preferences';
import App from '../App';

function renderApp() {
  return render(
    <PreferencesProvider>
      <App />
    </PreferencesProvider>,
  );
}

describe('App', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.location.hash = '';
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.lang = '';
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
});
