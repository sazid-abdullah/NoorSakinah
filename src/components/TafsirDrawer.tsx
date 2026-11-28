import { useEffect, useState } from 'react';
import { t } from '../i18n/translations';
import { getDefaultTafsirSlug, TAFSIR_EDITIONS } from '../services/contentRegistry';
import { fetchSurahTafsir, type TafsirEntry } from '../services/quranApi';
import { usePreferences } from '../store/preferences';

export interface TafsirTarget {
  surah: number;
  ayah: number;
  surahName: string;
}

export interface TafsirDrawerProps {
  target: TafsirTarget | null;
  onClose: () => void;
  fetchImpl?: typeof fetch;
}

export function TafsirDrawer({ target, onClose, fetchImpl }: TafsirDrawerProps) {
  const { prefs } = usePreferences();
  const editions = TAFSIR_EDITIONS[prefs.lang];
  const [selectedSlug, setSelectedSlug] = useState<string>(() =>
    getDefaultTafsirSlug(prefs.lang),
  );

  const activeSlug = editions.some((edition) => edition.slug === selectedSlug)
    ? selectedSlug
    : getDefaultTafsirSlug(prefs.lang);

  const [entries, setEntries] = useState<TafsirEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<boolean>(false);
  const [fromCache, setFromCache] = useState<boolean>(false);
  const [retryTick, setRetryTick] = useState<number>(0);

  useEffect(() => {
    setSelectedSlug(getDefaultTafsirSlug(prefs.lang));
  }, [prefs.lang]);

  useEffect(() => {
    if (!target) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [target, onClose]);

  useEffect(() => {
    if (!target) {
      setEntries([]);
      setLoading(false);
      setError(false);
      setFromCache(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(false);
    setFromCache(false);

    fetchSurahTafsir(target.surah, activeSlug, { fetchImpl })
      .then((result) => {
        if (!cancelled) {
          setEntries(result.data);
          setFromCache(result.fromCache);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [target, activeSlug, fetchImpl, retryTick]);

  if (!target) {
    return null;
  }

  const matchedEntry = entries.find((entry) => entry.ayah === target.ayah);
  const tafsirText = matchedEntry?.text.trim() ?? '';

  return (
    <div
      className="drawer-backdrop"
      data-testid="tafsir-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="tafsir-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tafsir-drawer-title"
      >
        <div className="tafsir-drawer-header">
          <div className="tafsir-drawer-title-group">
            <h2 id="tafsir-drawer-title" className="tafsir-drawer-title">
              {t(prefs.lang, 'tafsirDrawerTitle')}
            </h2>
            <p className="tafsir-drawer-subtitle">
              {target.surahName} ({target.surah}:{target.ayah})
            </p>
          </div>

          <div className="tafsir-drawer-header-actions">
            {fromCache && !loading && !error && (
              <span className="status-badge">{t(prefs.lang, 'quranCachedBadge')}</span>
            )}
            <button
              type="button"
              className="btn-secondary tafsir-drawer-close"
              aria-label={t(prefs.lang, 'tafsirCloseAria')}
              onClick={onClose}
            >
              {t(prefs.lang, 'tafsirCloseLabel')}
            </button>
          </div>
        </div>

        <div className="tafsir-edition-bar">
          <span className="tafsir-edition-label">{t(prefs.lang, 'tafsirEditionLabel')}</span>
          <div
            className="tafsir-edition-pills"
            role="group"
            aria-label={t(prefs.lang, 'tafsirEditionLabel')}
          >
            {editions.map((edition) => (
              <button
                key={edition.slug}
                type="button"
                className="tafsir-edition-pill"
                aria-pressed={activeSlug === edition.slug}
                onClick={() => setSelectedSlug(edition.slug)}
              >
                {edition.label}
              </button>
            ))}
          </div>
        </div>

        <div className="tafsir-drawer-body">
          {loading && (
            <p className="quran-status-message" role="status">
              {t(prefs.lang, 'tafsirLoading')}
            </p>
          )}

          {!loading && error && (
            <div className="quran-error-box" role="alert">
              <p>{t(prefs.lang, 'tafsirLoadError')}</p>
              <button
                type="button"
                className="btn-primary"
                onClick={() => setRetryTick((tick) => tick + 1)}
              >
                {t(prefs.lang, 'quranRetry')}
              </button>
            </div>
          )}

          {!loading && !error && tafsirText.length > 0 && (
            <p className="tafsir-text">{tafsirText}</p>
          )}

          {!loading && !error && tafsirText.length === 0 && (
            <p className="quran-empty-message">{t(prefs.lang, 'tafsirMissingAyah')}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default TafsirDrawer;
