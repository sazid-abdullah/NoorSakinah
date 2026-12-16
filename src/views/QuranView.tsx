import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t, type Lang } from '../i18n/translations';
import {
  fetchSurahList,
  fetchSurahVerses,
  type AyahItem,
  type SurahMeta,
} from '../services/quranApi';
import { useAudioPlayer } from '../store/audioPlayer';
import { useBookmarks } from '../store/bookmarks';
import { usePreferences, type ArabicScript } from '../store/preferences';

export interface QuranViewProps {
  selectedSurah?: number | null;
  targetAyah?: number | null;
  navigationNonce?: number;
  onSelectSurah?: (surah: number | null) => void;
  onOpenTafsir?: (
    surah: number,
    ayah: number | null,
    surahName: string,
    totalAyahs?: number,
  ) => void;
  fetchImpl?: typeof fetch;
}

export function QuranView({
  selectedSurah,
  targetAyah = null,
  navigationNonce = 0,
  onSelectSurah,
  onOpenTafsir,
  fetchImpl,
}: QuranViewProps) {
  const { prefs } = usePreferences();
  const { bookmarks, lastRead, isBookmarked, toggleBookmark, setLastRead } =
    useBookmarks();
  const { status, isActiveAyah, playAyah, togglePlayPause } = useAudioPlayer();

  const isControlled = selectedSurah !== undefined;
  const [internalSurah, setInternalSurah] = useState<number | null>(null);
  const activeSurah = isControlled ? selectedSurah : internalSurah;

  const selectSurah = useCallback(
    (surah: number | null) => {
      if (!isControlled) {
        setInternalSurah(surah);
      }
      onSelectSurah?.(surah);
    },
    [isControlled, onSelectSurah],
  );

  const [surahs, setSurahs] = useState<SurahMeta[]>([]);
  const [surahsLoading, setSurahsLoading] = useState<boolean>(true);
  const [surahsError, setSurahsError] = useState<boolean>(false);
  const [surahsRetryTick, setSurahsRetryTick] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [verses, setVerses] = useState<AyahItem[]>([]);
  const [versesMeta, setVersesMeta] = useState<{
    surah: number;
    script: ArabicScript;
    lang: Lang;
  } | null>(null);
  const [versesLoading, setVersesLoading] = useState<boolean>(false);
  const [versesError, setVersesError] = useState<boolean>(false);
  const [versesFromCache, setVersesFromCache] = useState<boolean>(false);
  const [versesRetryTick, setVersesRetryTick] = useState<number>(0);
  const ayahListRef = useRef<HTMLOListElement | null>(null);
  const lastScrolledAyahKeyRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSurahsLoading(true);
    setSurahsError(false);

    fetchSurahList({ fetchImpl })
      .then((result) => {
        if (!cancelled) {
          setSurahs(result.data);
          setSurahsLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSurahsError(true);
          setSurahsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [fetchImpl, surahsRetryTick]);

  useEffect(() => {
    if (activeSurah === null) {
      setVerses([]);
      setVersesMeta(null);
      setVersesLoading(false);
      setVersesError(false);
      setVersesFromCache(false);
      return;
    }

    let cancelled = false;
    setVersesLoading(true);
    setVersesError(false);
    setVersesFromCache(false);

    fetchSurahVerses(activeSurah, prefs.arabicScript, prefs.lang, { fetchImpl })
      .then((result) => {
        if (!cancelled) {
          setVerses(result.data);
          setVersesMeta({
            surah: activeSurah,
            script: prefs.arabicScript,
            lang: prefs.lang,
          });
          setVersesFromCache(result.fromCache);
          setVersesLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setVersesError(true);
          setVersesLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeSurah, prefs.arabicScript, prefs.lang, fetchImpl, versesRetryTick]);

  useEffect(() => {
    if (activeSurah === null || targetAyah == null) {
      lastScrolledAyahKeyRef.current = null;
      return;
    }
    if (versesLoading || versesError || verses.length === 0 || !versesMeta) {
      return;
    }
    if (
      versesMeta.surah !== activeSurah ||
      versesMeta.script !== prefs.arabicScript ||
      versesMeta.lang !== prefs.lang
    ) {
      return;
    }
    const scrollKey = `${activeSurah}:${targetAyah}:${prefs.arabicScript}:${prefs.lang}:${navigationNonce}`;
    if (lastScrolledAyahKeyRef.current === scrollKey) {
      return;
    }
    if (!verses.some((v) => v.surah === activeSurah && v.ayah === targetAyah)) {
      return;
    }
    const el = ayahListRef.current?.querySelector<HTMLElement>(
      `li[data-ayah="${targetAyah}"]`,
    );
    if (el) {
      lastScrolledAyahKeyRef.current = scrollKey;
      el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    }
  }, [
    activeSurah,
    targetAyah,
    prefs.arabicScript,
    prefs.lang,
    navigationNonce,
    versesLoading,
    versesError,
    verses,
    versesMeta,
  ]);

  const filteredSurahs = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return surahs;
    }
    return surahs.filter(
      (surah) =>
        String(surah.id).includes(query) ||
        surah.nameSimple.toLowerCase().includes(query) ||
        surah.meaningEn.toLowerCase().includes(query) ||
        surah.nameArabic.toLowerCase().includes(query),
    );
  }, [surahs, searchQuery]);

  const activeMeta = useMemo(
    () =>
      activeSurah !== null
        ? surahs.find((s) => s.id === activeSurah) ?? null
        : null,
    [surahs, activeSurah],
  );

  const handleOpenSurah = useCallback(
    (meta: SurahMeta) => {
      setLastRead({
        surah: meta.id,
        ayah: 1,
        surahName: meta.nameSimple,
      });
      selectSurah(meta.id);
    },
    [selectSurah, setLastRead],
  );

  if (activeSurah !== null) {
    const activeSurahName =
      activeMeta?.nameSimple ?? `${t(prefs.lang, 'quranSurahLabel')} ${activeSurah}`;

    return (
      <section className="quran-reader" aria-label={activeSurahName}>
        <div className="quran-reader-toolbar">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => selectSurah(null)}
          >
            {t(prefs.lang, 'quranBackToSurahs')}
          </button>

          <div className="quran-reader-toolbar-actions">
            {versesFromCache && (
              <span className="status-badge">
                {t(prefs.lang, 'quranCachedBadge')}
              </span>
            )}
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                onOpenTafsir?.(
                  activeSurah,
                  null,
                  activeSurahName,
                  verses.length || activeMeta?.versesCount,
                )
              }
            >
              {t(prefs.lang, 'quranSurahTafsir')}
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={versesLoading || versesError || verses.length === 0}
              onClick={() =>
                playAyah({
                  surah: activeSurah,
                  ayah: 1,
                  totalAyahs: verses.length,
                  surahName: activeSurahName,
                })
              }
            >
              {t(prefs.lang, 'audioPlaySurah')}
            </button>
          </div>
        </div>

        <header className="quran-surah-header">
          <div className="quran-surah-titles">
            <h2 className="quran-surah-name">{activeSurahName}</h2>
            {activeMeta?.meaningEn && (
              <p className="quran-surah-meaning">{activeMeta.meaningEn}</p>
            )}
          </div>
          {activeMeta?.nameArabic && (
            <p className="quran-surah-arabic" dir="rtl" lang="ar">
              {activeMeta.nameArabic}
            </p>
          )}
        </header>

        {versesLoading && (
          <p className="quran-status-message" role="status">
            {t(prefs.lang, 'quranLoadingVerses')}
          </p>
        )}

        {!versesLoading && versesError && (
          <div className="quran-error-box" role="alert">
            <p>{t(prefs.lang, 'quranLoadError')}</p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setVersesRetryTick((tick) => tick + 1)}
            >
              {t(prefs.lang, 'quranRetry')}
            </button>
          </div>
        )}

        {!versesLoading && !versesError && (
          <ol className="ayah-list" ref={ayahListRef}>
            {verses.map((ayah) => {
              const bookmarked = isBookmarked(ayah.verseKey);
              const isActive = isActiveAyah(ayah.surah, ayah.ayah);
              const isHighlighted = targetAyah != null && ayah.ayah === targetAyah;
              const isPlayingOrLoading =
                isActive && (status === 'playing' || status === 'loading');

              return (
                <li
                  key={ayah.verseKey}
                  className={
                    isActive || isHighlighted
                      ? 'ayah-card ayah-card-active'
                      : 'ayah-card'
                  }
                  data-ayah={ayah.ayah}
                  data-active={isActive ? 'true' : undefined}
                  data-highlighted={isHighlighted ? 'true' : undefined}
                >
                  <div className="ayah-card-header">
                    <span className="ayah-verse-key">{ayah.verseKey}</span>
                    <div className="ayah-actions">
                      <button
                        type="button"
                        className="btn-ghost"
                        aria-pressed={isActive}
                        onClick={() => {
                          if (isActive) {
                            togglePlayPause();
                          } else {
                            playAyah({
                              surah: ayah.surah,
                              ayah: ayah.ayah,
                              totalAyahs: verses.length,
                              surahName: activeSurahName,
                            });
                          }
                        }}
                      >
                        {t(
                          prefs.lang,
                          isPlayingOrLoading ? 'audioPause' : 'audioPlay',
                        )}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        aria-pressed={bookmarked}
                        aria-label={t(
                          prefs.lang,
                          bookmarked
                            ? 'quranBookmarkRemoveAria'
                            : 'quranBookmarkAddAria',
                        )}
                        onClick={() =>
                          toggleBookmark({
                            verseKey: ayah.verseKey,
                            surah: ayah.surah,
                            ayah: ayah.ayah,
                            surahName: activeSurahName,
                          })
                        }
                      >
                        {t(
                          prefs.lang,
                          bookmarked ? 'quranBookmarkRemove' : 'quranBookmarkAdd',
                        )}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() =>
                          onOpenTafsir?.(
                            ayah.surah,
                            ayah.ayah,
                            activeSurahName,
                            verses.length,
                          )
                        }
                      >
                        {t(prefs.lang, 'quranOpenTafsir')}
                      </button>
                    </div>
                  </div>
                  <p className="ayah-arabic" dir="rtl" lang="ar">
                    {ayah.arabic}
                  </p>
                  <p className="ayah-translation">{ayah.translation}</p>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    );
  }

  return (
    <section className="quran-browser" aria-label={t(prefs.lang, 'tabQuran')}>
      <div className="quran-browser-meta">
        <span className="status-badge">
          {t(prefs.lang, 'quranBookmarksCountLabel')}: {bookmarks.length}
        </span>

        {lastRead && (
          <button
            type="button"
            className="btn-secondary quran-continue-btn"
            onClick={() => selectSurah(lastRead.surah)}
          >
            {t(prefs.lang, 'quranContinueReading')}: {lastRead.surahName} ({lastRead.surah}:
            {lastRead.ayah})
          </button>
        )}
      </div>

      <div className="quran-search-bar">
        <input
          type="search"
          className="quran-search-input"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t(prefs.lang, 'quranSearchPlaceholder')}
          aria-label={t(prefs.lang, 'quranSearchAria')}
        />
      </div>

      {surahsLoading && (
        <p className="quran-status-message" role="status">
          {t(prefs.lang, 'quranLoadingSurahs')}
        </p>
      )}

      {!surahsLoading && surahsError && (
        <div className="quran-error-box" role="alert">
          <p>{t(prefs.lang, 'quranLoadError')}</p>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setSurahsRetryTick((tick) => tick + 1)}
          >
            {t(prefs.lang, 'quranRetry')}
          </button>
        </div>
      )}

      {!surahsLoading && !surahsError && filteredSurahs.length === 0 && (
        <p className="quran-empty-message">{t(prefs.lang, 'quranNoSearchResults')}</p>
      )}

      {!surahsLoading && !surahsError && filteredSurahs.length > 0 && (
        <ul className="surah-list">
          {filteredSurahs.map((surah) => (
            <li key={surah.id} className="surah-list-item">
              <button
                type="button"
                className="surah-card-btn"
                onClick={() => handleOpenSurah(surah)}
              >
                <span className="surah-number">{surah.id}</span>
                <span className="surah-info">
                  <span className="surah-name-simple">{surah.nameSimple}</span>
                  <span className="surah-meaning">
                    {surah.meaningEn} · {surah.versesCount}{' '}
                    {t(prefs.lang, 'quranVersesCountLabel')}
                  </span>
                </span>
                <span className="surah-name-arabic" dir="rtl" lang="ar">
                  {surah.nameArabic}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
