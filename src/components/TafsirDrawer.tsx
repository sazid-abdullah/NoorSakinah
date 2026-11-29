import { useEffect, useState } from 'react';
import { t } from '../i18n/translations';
import { getDefaultTafsirSlug, TAFSIR_EDITIONS } from '../services/contentRegistry';
import {
  fetchSurahInfo,
  fetchSurahTafsir,
  type SurahInfo,
  type TafsirEntry,
} from '../services/quranApi';
import { usePreferences } from '../store/preferences';

export interface TafsirTarget {
  surah: number;
  ayah: number | null;
  surahName: string;
  totalAyahs?: number;
}

export interface TafsirDrawerProps {
  target: TafsirTarget | null;
  onClose: () => void;
  onChangeAyah?: (ayah: number) => void;
  fetchImpl?: typeof fetch;
}

export function TafsirDrawer({
  target,
  onClose,
  onChangeAyah,
  fetchImpl,
}: TafsirDrawerProps) {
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
  const [surahInfo, setSurahInfo] = useState<SurahInfo | null>(null);
  const [retryTick, setRetryTick] = useState<number>(0);

  const targetSurah = target?.surah ?? null;
  const isSurahMode = target !== null && target.ayah === null;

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
    if (targetSurah === null) {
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

    fetchSurahTafsir(targetSurah, activeSlug, { fetchImpl })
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
  }, [targetSurah, activeSlug, fetchImpl, retryTick]);

  useEffect(() => {
    if (targetSurah === null || !isSurahMode) {
      setSurahInfo(null);
      return;
    }

    let cancelled = false;
    fetchSurahInfo(targetSurah, prefs.lang, { fetchImpl })
      .then((result) => {
        if (!cancelled) {
          setSurahInfo(result.data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSurahInfo(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [targetSurah, isSurahMode, prefs.lang, fetchImpl, retryTick]);

  if (!target) {
    return null;
  }

  const nonEmptyEntries = entries.filter((entry) => entry.text.trim().length > 0);
  const maxEntryAyah = entries.reduce(
    (max, entry) => (entry.ayah > max ? entry.ayah : max),
    0,
  );
  const maxAyah = target.totalAyahs ?? maxEntryAyah;

  const matchedEntry =
    target.ayah !== null
      ? entries.find((entry) => entry.ayah === target.ayah)
      : undefined;
  const tafsirText = matchedEntry?.text.trim() ?? '';
  const precedingEntry =
    target.ayah !== null && tafsirText.length === 0
      ? nonEmptyEntries
          .filter((entry) => entry.ayah < target.ayah!)
          .sort((a, b) => b.ayah - a.ayah)[0] ?? null
      : null;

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
              {target.ayah === null
                ? `${target.surahName} — ${t(prefs.lang, 'tafsirSurahModeLabel')}`
                : `${target.surahName} (${target.surah}:${target.ayah})`}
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

        {target.ayah !== null && onChangeAyah && (
          <div className="tafsir-ayah-nav">
            <button
              type="button"
              className="btn-ghost"
              disabled={target.ayah <= 1}
              onClick={() => onChangeAyah(target.ayah! - 1)}
            >
              {t(prefs.lang, 'tafsirPrevAyah')}
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={target.ayah >= maxAyah}
              onClick={() => onChangeAyah(target.ayah! + 1)}
            >
              {t(prefs.lang, 'tafsirNextAyah')}
            </button>
          </div>
        )}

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

          {!loading && !error && target.ayah === null && (
            <>
              {surahInfo && (
                <div className="tafsir-surah-intro">
                  <h3 className="tafsir-surah-intro-title">
                    {t(prefs.lang, 'tafsirSurahOverviewTitle')}
                  </h3>
                  <p className="tafsir-text">{surahInfo.shortText || surahInfo.text}</p>
                  {surahInfo.source && (
                    <p className="tafsir-surah-source">
                      {t(prefs.lang, 'tafsirSourceLabel')}: {surahInfo.source}
                    </p>
                  )}
                </div>
              )}

              {nonEmptyEntries.length > 0 ? (
                <ol className="tafsir-surah-list">
                  {nonEmptyEntries.map((entry) => (
                    <li key={entry.verseKey} className="tafsir-surah-item">
                      <span className="ayah-verse-key">{entry.verseKey}</span>
                      <p className="tafsir-text">{entry.text.trim()}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="quran-empty-message">{t(prefs.lang, 'tafsirMissingAyah')}</p>
              )}
            </>
          )}

          {!loading && !error && target.ayah !== null && tafsirText.length > 0 && (
            <p className="tafsir-text">{tafsirText}</p>
          )}

          {!loading && !error && target.ayah !== null && tafsirText.length === 0 && (
            <div className="tafsir-missing-block">
              <p className="quran-empty-message">{t(prefs.lang, 'tafsirMissingAyah')}</p>
              {precedingEntry && onChangeAyah && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onChangeAyah(precedingEntry.ayah)}
                >
                  {t(prefs.lang, 'tafsirGroupedFallback')} ({target.surah}:{precedingEntry.ayah})
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default TafsirDrawer;
