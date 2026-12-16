import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t, type Lang } from '../i18n/translations';
import {
  fetchHadithSection,
  fetchHadithSections,
  type HadithItem,
  type HadithSectionData,
  type HadithSectionMeta,
} from '../services/hadithApi';
import {
  HADITH_COLLECTIONS,
  getHadithCollectionById,
  localizeHadithSectionTitle,
  type HadithCollectionId,
} from '../services/hadithRegistry';
import { buildHadithBookmarkKey, useBookmarks } from '../store/bookmarks';
import { usePreferences } from '../store/preferences';

export interface HadithViewProps {
  selectedCollection?: HadithCollectionId | null;
  selectedSection?: number | null;
  targetHadith?: number | null;
  navigationNonce?: number;
  onSelectCollection?: (collection: HadithCollectionId | null) => void;
  onSelectSection?: (
    collection: HadithCollectionId,
    section: number | null,
    hadithNumber?: number | null,
    options?: { replaceHistory?: boolean },
  ) => void;
  fetchImpl?: typeof fetch;
}

function formatReferenceText(
  reference: HadithItem['reference'],
  lang: 'en' | 'bn',
): string | null {
  if (!reference) {
    return null;
  }
  const parts: string[] = [];
  if (reference.book !== undefined) {
    parts.push(`${t(lang, 'hadithBookLabel')} ${reference.book}`);
  }
  if (reference.hadith !== undefined) {
    parts.push(`${t(lang, 'hadithNumberLabel')} ${reference.hadith}`);
  }
  return parts.length > 0 ? parts.join(', ') : null;
}

export function HadithView({
  selectedCollection,
  selectedSection,
  targetHadith = null,
  navigationNonce = 0,
  onSelectCollection,
  onSelectSection,
  fetchImpl,
}: HadithViewProps) {
  const { prefs } = usePreferences();
  const { isHadithBookmarked, toggleHadithBookmark } = useBookmarks();

  const isCollectionControlled = selectedCollection !== undefined;
  const isSectionControlled = selectedSection !== undefined;

  const [internalCollection, setInternalCollection] =
    useState<HadithCollectionId | null>(null);
  const [internalSection, setInternalSection] = useState<number | null>(null);

  const activeCollection = isCollectionControlled
    ? selectedCollection
    : internalCollection;
  const activeSection =
    activeCollection !== null
      ? isSectionControlled
        ? selectedSection
        : internalSection
      : null;

  const selectCollection = useCallback(
    (collection: HadithCollectionId | null) => {
      if (!isCollectionControlled) {
        setInternalCollection(collection);
      }
      if (!isSectionControlled) {
        setInternalSection(null);
      }
      onSelectCollection?.(collection);
    },
    [isCollectionControlled, isSectionControlled, onSelectCollection],
  );

  const selectSection = useCallback(
    (
      collection: HadithCollectionId,
      section: number | null,
      hadithNumber?: number | null,
      options?: { replaceHistory?: boolean },
    ) => {
      if (!isCollectionControlled) {
        setInternalCollection(collection);
      }
      if (!isSectionControlled) {
        if (section === null && hadithNumber === null && targetHadith != null) {
          autoResolvedKeyRef.current = `${collection}:${targetHadith}:${navigationNonce}`;
        }
        setInternalSection(section);
      }
      if (options !== undefined) {
        onSelectSection?.(collection, section, hadithNumber, options);
      } else {
        onSelectSection?.(collection, section, hadithNumber);
      }
    },
    [
      isCollectionControlled,
      isSectionControlled,
      navigationNonce,
      onSelectSection,
      targetHadith,
    ],
  );

  const [sections, setSections] = useState<HadithSectionMeta[]>([]);
  const [sectionsCollection, setSectionsCollection] =
    useState<HadithCollectionId | null>(null);
  const [sectionsLoading, setSectionsLoading] = useState<boolean>(false);
  const [sectionsError, setSectionsError] = useState<boolean>(false);
  const [sectionsFromCache, setSectionsFromCache] = useState<boolean>(false);
  const [sectionsRetryTick, setSectionsRetryTick] = useState<number>(0);
  const [sectionSearchQuery, setSectionSearchQuery] = useState<string>('');

  const [sectionData, setSectionData] = useState<HadithSectionData | null>(null);
  const [sectionDataMeta, setSectionDataMeta] = useState<{
    collectionId: HadithCollectionId;
    sectionNumber: number;
    lang: Lang;
  } | null>(null);
  const [sectionLoading, setSectionLoading] = useState<boolean>(false);
  const [sectionError, setSectionError] = useState<boolean>(false);
  const [sectionFromCache, setSectionFromCache] = useState<boolean>(false);
  const [sectionRetryTick, setSectionRetryTick] = useState<number>(0);
  const [hadithSearchQuery, setHadithSearchQuery] = useState<string>('');
  const autoResolvedKeyRef = useRef<string | null>(null);
  const hadithListRef = useRef<HTMLOListElement | null>(null);
  const lastScrolledHadithKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setSectionSearchQuery('');
  }, [activeCollection]);

  useEffect(() => {
    setHadithSearchQuery('');
  }, [activeCollection, activeSection, targetHadith, navigationNonce]);

  useEffect(() => {
    if (activeCollection === null) {
      setSections([]);
      setSectionsCollection(null);
      setSectionsLoading(false);
      setSectionsError(false);
      setSectionsFromCache(false);
      return;
    }

    let cancelled = false;
    setSectionsLoading(true);
    setSectionsError(false);
    setSectionsFromCache(false);

    fetchHadithSections(activeCollection, { fetchImpl })
      .then((result) => {
        if (!cancelled) {
          setSections(result.data);
          setSectionsCollection(activeCollection);
          setSectionsFromCache(result.fromCache);
          setSectionsLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSectionsError(true);
          setSectionsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeCollection, fetchImpl, sectionsRetryTick]);

  useEffect(() => {
    if (activeCollection === null || targetHadith == null || activeSection !== null) {
      autoResolvedKeyRef.current = null;
      return;
    }
    if (
      sectionsLoading ||
      sectionsError ||
      sectionsCollection !== activeCollection
    ) {
      return;
    }
    const resolveKey = `${activeCollection}:${targetHadith}:${navigationNonce}`;
    if (autoResolvedKeyRef.current === resolveKey) {
      return;
    }
    const matched = sections.find(
      (sec) =>
        sec.hadithFirst !== undefined &&
        sec.hadithLast !== undefined &&
        targetHadith >= sec.hadithFirst &&
        targetHadith <= sec.hadithLast,
    );
    if (matched) {
      autoResolvedKeyRef.current = resolveKey;
      selectSection(activeCollection, matched.number, targetHadith, {
        replaceHistory: true,
      });
    }
  }, [
    activeCollection,
    activeSection,
    targetHadith,
    navigationNonce,
    sections,
    sectionsLoading,
    sectionsError,
    sectionsCollection,
    selectSection,
  ]);

  useEffect(() => {
    if (activeCollection === null || activeSection === null) {
      setSectionData(null);
      setSectionDataMeta(null);
      setSectionLoading(false);
      setSectionError(false);
      setSectionFromCache(false);
      return;
    }

    let cancelled = false;
    setSectionLoading(true);
    setSectionError(false);
    setSectionFromCache(false);

    fetchHadithSection(activeCollection, activeSection, prefs.lang, { fetchImpl })
      .then((result) => {
        if (!cancelled) {
          setSectionData(result.data);
          setSectionDataMeta({
            collectionId: activeCollection,
            sectionNumber: activeSection,
            lang: prefs.lang,
          });
          setSectionFromCache(result.fromCache);
          setSectionLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSectionError(true);
          setSectionLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeCollection, activeSection, prefs.lang, fetchImpl, sectionRetryTick]);

  useEffect(() => {
    if (activeCollection === null || activeSection === null || targetHadith == null) {
      lastScrolledHadithKeyRef.current = null;
      return;
    }
    if (sectionLoading || sectionError || !sectionData || !sectionDataMeta) {
      return;
    }
    if (
      sectionDataMeta.collectionId !== activeCollection ||
      sectionDataMeta.sectionNumber !== activeSection ||
      sectionDataMeta.lang !== prefs.lang
    ) {
      return;
    }
    const scrollKey = `${activeCollection}:${activeSection}:${targetHadith}:${prefs.lang}:${navigationNonce}`;
    if (lastScrolledHadithKeyRef.current === scrollKey) {
      return;
    }
    const el = hadithListRef.current?.querySelector<HTMLElement>(
      `li[data-hadith-number="${targetHadith}"]`,
    );
    if (el) {
      lastScrolledHadithKeyRef.current = scrollKey;
      el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    }
  }, [
    activeCollection,
    activeSection,
    targetHadith,
    prefs.lang,
    navigationNonce,
    hadithSearchQuery,
    sectionLoading,
    sectionError,
    sectionData,
    sectionDataMeta,
  ]);

  const filteredSections = useMemo(() => {
    const query = sectionSearchQuery.trim().toLowerCase();
    if (!query || activeCollection === null) {
      return sections;
    }
    return sections.filter((sec) => {
      const localized = localizeHadithSectionTitle(
        activeCollection,
        sec.number,
        sec.title,
        prefs.lang,
      );
      return (
        String(sec.number).includes(query) ||
        sec.title.toLowerCase().includes(query) ||
        localized.toLowerCase().includes(query)
      );
    });
  }, [sections, sectionSearchQuery, activeCollection, prefs.lang]);

  const filteredHadiths = useMemo(() => {
    const rows = sectionData?.hadiths ?? [];
    const query = hadithSearchQuery.trim().toLowerCase();
    if (!query) {
      return rows;
    }
    return rows.filter(
      (item) =>
        String(item.hadithNumber).includes(query) ||
        item.arabic.toLowerCase().includes(query) ||
        item.text.toLowerCase().includes(query),
    );
  }, [sectionData, hadithSearchQuery]);

  if (activeCollection !== null && activeSection !== null) {
    const collectionMeta = getHadithCollectionById(activeCollection);
    const collectionTitle =
      prefs.lang === 'bn' ? collectionMeta.nameBn : collectionMeta.nameEn;
    const activeSectionMeta =
      sections.find((sec) => sec.number === activeSection) ?? null;
    const rawSectionTitle =
      sectionData?.sectionTitle || activeSectionMeta?.title || '';
    const localizedSectionTitle = rawSectionTitle
      ? localizeHadithSectionTitle(
          activeCollection,
          activeSection,
          rawSectionTitle,
          prefs.lang,
        )
      : '';
    const sectionTitle =
      localizedSectionTitle ||
      `${t(prefs.lang, 'hadithSectionLabel')} ${activeSection}`;

    const currentSectionIndex = sections.findIndex(
      (sec) => sec.number === activeSection,
    );
    const prevSection =
      currentSectionIndex > 0 ? sections[currentSectionIndex - 1] : null;
    const nextSection =
      currentSectionIndex >= 0 && currentSectionIndex < sections.length - 1
        ? sections[currentSectionIndex + 1]
        : null;

    return (
      <section className="hadith-reader" aria-label={sectionTitle}>
        <div className="hadith-toolbar">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => selectSection(activeCollection, null, null)}
          >
            {t(prefs.lang, 'hadithBackToSections')}
          </button>

          <div className="hadith-toolbar-actions">
            {sectionFromCache && (
              <span className="status-badge">
                {t(prefs.lang, 'quranCachedBadge')}
              </span>
            )}
            <button
              type="button"
              className="btn-secondary"
              disabled={!prevSection}
              onClick={() => {
                if (prevSection) {
                  selectSection(activeCollection, prevSection.number, null);
                }
              }}
            >
              {t(prefs.lang, 'hadithPrevSection')}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={!nextSection}
              onClick={() => {
                if (nextSection) {
                  selectSection(activeCollection, nextSection.number, null);
                }
              }}
            >
              {t(prefs.lang, 'hadithNextSection')}
            </button>
          </div>
        </div>

        <header className="hadith-reader-header">
          <div className="hadith-header-titles">
            <h2 className="hadith-header-title">{sectionTitle}</h2>
            <p className="hadith-header-subtitle">
              {collectionTitle} · {t(prefs.lang, 'hadithSectionLabel')} {activeSection}
            </p>
          </div>
          <p className="hadith-header-arabic" dir="rtl" lang="ar">
            {collectionMeta.nameAr}
          </p>
        </header>

        <div className="hadith-search-bar">
          <input
            type="search"
            className="hadith-search-input"
            value={hadithSearchQuery}
            onChange={(e) => setHadithSearchQuery(e.target.value)}
            placeholder={t(prefs.lang, 'hadithSearchHadithsPlaceholder')}
            aria-label={t(prefs.lang, 'hadithSearchHadithsAria')}
          />
        </div>

        {sectionLoading && (
          <p className="hadith-status-message" role="status">
            {t(prefs.lang, 'hadithLoadingHadiths')}
          </p>
        )}

        {!sectionLoading && sectionError && (
          <div className="hadith-error-box" role="alert">
            <p>{t(prefs.lang, 'hadithLoadError')}</p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setSectionRetryTick((tick) => tick + 1)}
            >
              {t(prefs.lang, 'quranRetry')}
            </button>
          </div>
        )}

        {!sectionLoading && !sectionError && filteredHadiths.length === 0 && (
          <p className="hadith-empty-message">
            {t(prefs.lang, 'hadithNoSearchResults')}
          </p>
        )}

        {!sectionLoading && !sectionError && filteredHadiths.length > 0 && (
          <ol className="hadith-list" ref={hadithListRef}>
            {filteredHadiths.map((item, idx) => {
              const referenceText = formatReferenceText(item.reference, prefs.lang);
              const hadithKey = buildHadithBookmarkKey(
                activeCollection,
                item.hadithNumber,
              );
              const bookmarked = isHadithBookmarked(hadithKey);
              const isHighlighted =
                targetHadith != null && item.hadithNumber === targetHadith;

              return (
                <li
                  key={`${item.hadithNumber}-${item.arabicNumber}-${idx}`}
                  className="hadith-card"
                  data-hadith-number={item.hadithNumber}
                  data-highlighted={isHighlighted ? 'true' : undefined}
                >
                  <div className="hadith-card-header">
                    <span className="hadith-number-badge">
                      {t(prefs.lang, 'hadithNumberLabel')} #{item.hadithNumber}
                    </span>
                    <div className="hadith-card-actions">
                      {referenceText && (
                        <span className="hadith-reference-meta">
                          {t(prefs.lang, 'hadithReferenceLabel')}: {referenceText}
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn-ghost"
                        aria-pressed={bookmarked}
                        aria-label={
                          bookmarked
                            ? t(prefs.lang, 'hadithBookmarkRemoveAria')
                            : t(prefs.lang, 'hadithBookmarkAddAria')
                        }
                        onClick={() =>
                          toggleHadithBookmark({
                            hadithKey,
                            collectionId: activeCollection,
                            sectionNumber: activeSection,
                            hadithNumber: item.hadithNumber,
                            excerpt: item.text || item.arabic,
                          })
                        }
                      >
                        {bookmarked
                          ? t(prefs.lang, 'hadithBookmarkRemove')
                          : t(prefs.lang, 'hadithBookmarkAdd')}
                      </button>
                    </div>
                  </div>

                  {item.arabic.trim().length > 0 && (
                    <p className="hadith-arabic" dir="rtl" lang="ar">
                      {item.arabic}
                    </p>
                  )}

                  <p className="hadith-text">{item.text}</p>

                  {item.grades.length > 0 && (
                    <div
                      className="hadith-grades"
                      aria-label={t(prefs.lang, 'hadithGradesLabel')}
                    >
                      {item.grades.map((grade, gIdx) => (
                        <span
                          key={`${grade.name}-${grade.grade}-${gIdx}`}
                          className="hadith-grade-pill"
                        >
                          {grade.name ? `${grade.name}: ${grade.grade}` : grade.grade}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    );
  }

  if (activeCollection !== null) {
    const collectionMeta = getHadithCollectionById(activeCollection);
    const collectionTitle =
      prefs.lang === 'bn' ? collectionMeta.nameBn : collectionMeta.nameEn;

    return (
      <section className="hadith-browser" aria-label={collectionTitle}>
        <div className="hadith-toolbar">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => selectCollection(null)}
          >
            {t(prefs.lang, 'hadithBackToCollections')}
          </button>

          {sectionsFromCache && (
            <span className="status-badge">
              {t(prefs.lang, 'quranCachedBadge')}
            </span>
          )}
        </div>

        <header className="hadith-reader-header">
          <div className="hadith-header-titles">
            <h2 className="hadith-header-title">{collectionTitle}</h2>
            {prefs.lang === 'bn' && (
              <p className="hadith-header-subtitle">{collectionMeta.nameEn}</p>
            )}
          </div>
          <p className="hadith-header-arabic" dir="rtl" lang="ar">
            {collectionMeta.nameAr}
          </p>
        </header>

        <div className="hadith-search-bar">
          <input
            type="search"
            className="hadith-search-input"
            value={sectionSearchQuery}
            onChange={(e) => setSectionSearchQuery(e.target.value)}
            placeholder={t(prefs.lang, 'hadithSearchSectionsPlaceholder')}
            aria-label={t(prefs.lang, 'hadithSearchSectionsAria')}
          />
        </div>

        {sectionsLoading && (
          <p className="hadith-status-message" role="status">
            {t(prefs.lang, 'hadithLoadingSections')}
          </p>
        )}

        {!sectionsLoading && sectionsError && (
          <div className="hadith-error-box" role="alert">
            <p>{t(prefs.lang, 'hadithLoadError')}</p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setSectionsRetryTick((tick) => tick + 1)}
            >
              {t(prefs.lang, 'quranRetry')}
            </button>
          </div>
        )}

        {!sectionsLoading && !sectionsError && filteredSections.length === 0 && (
          <p className="hadith-empty-message">
            {t(prefs.lang, 'hadithNoSearchResults')}
          </p>
        )}

        {!sectionsLoading && !sectionsError && filteredSections.length > 0 && (
          <ul className="hadith-section-list">
            {filteredSections.map((sec) => {
              const localizedTitle = sec.title
                ? localizeHadithSectionTitle(
                    activeCollection,
                    sec.number,
                    sec.title,
                    prefs.lang,
                  )
                : '';
              const title =
                localizedTitle ||
                `${t(prefs.lang, 'hadithSectionLabel')} ${sec.number}`;
              const hasRange =
                sec.hadithFirst !== undefined && sec.hadithLast !== undefined;

              return (
                <li key={sec.number} className="hadith-section-item">
                  <button
                    type="button"
                    className="hadith-section-btn"
                    onClick={() => selectSection(activeCollection, sec.number, null)}
                  >
                    <span className="hadith-section-number">{sec.number}</span>
                    <span className="hadith-section-info">
                      <span className="hadith-section-title">{title}</span>
                      {hasRange && (
                        <span className="hadith-section-range">
                          #{sec.hadithFirst}–{sec.hadithLast}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }

  return (
    <section
      className="hadith-browser"
      aria-label={t(prefs.lang, 'hadithCollectionsHeading')}
    >
      <h2 className="hadith-collections-heading">
        {t(prefs.lang, 'hadithCollectionsHeading')}
      </h2>
      <ul className="hadith-collection-grid">
        {HADITH_COLLECTIONS.map((col) => {
          const localizedTitle = prefs.lang === 'bn' ? col.nameBn : col.nameEn;

          return (
            <li key={col.id} className="hadith-collection-item">
              <button
                type="button"
                className="hadith-collection-btn"
                onClick={() => selectCollection(col.id)}
              >
                <span className="hadith-collection-titles">
                  <span className="hadith-collection-name">{localizedTitle}</span>
                  {prefs.lang === 'bn' && (
                    <span className="hadith-collection-subtitle">{col.nameEn}</span>
                  )}
                </span>
                <span className="hadith-collection-arabic" dir="rtl" lang="ar">
                  {col.nameAr}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
