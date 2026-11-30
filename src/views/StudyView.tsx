import { t } from '../i18n/translations';
import {
  getHadithCollectionById,
  type HadithCollectionId,
} from '../services/hadithRegistry';
import { useBookmarks } from '../store/bookmarks';
import { usePreferences } from '../store/preferences';

export interface StudyViewProps {
  onOpenSurah: (surah: number) => void;
  onOpenHadith?: (collection: HadithCollectionId, section: number) => void;
}

export function StudyView({ onOpenSurah, onOpenHadith }: StudyViewProps) {
  const { prefs } = usePreferences();
  const { bookmarks, hadithBookmarks, toggleBookmark, toggleHadithBookmark } =
    useBookmarks();

  return (
    <div className="study-stack">
      <section className="study-card" aria-labelledby="study-bookmarks-heading">
        <div className="today-card-header">
          <h2 id="study-bookmarks-heading" className="today-card-title">
            {t(prefs.lang, 'studyBookmarksHeading')}
          </h2>
          <span className="status-badge">{bookmarks.length}</span>
        </div>

        {bookmarks.length === 0 ? (
          <p className="study-empty-message">{t(prefs.lang, 'studyBookmarksEmpty')}</p>
        ) : (
          <ul className="bookmark-list">
            {bookmarks.map((b) => (
              <li key={b.verseKey} className="bookmark-item">
                <div className="bookmark-item-info">
                  <span className="bookmark-surah-name">{b.surahName}</span>
                  <span className="ayah-verse-key">{b.verseKey}</span>
                </div>
                <div className="bookmark-item-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => onOpenSurah(b.surah)}
                  >
                    {t(prefs.lang, 'studyOpenAyah')}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() =>
                      toggleBookmark({
                        verseKey: b.verseKey,
                        surah: b.surah,
                        ayah: b.ayah,
                        surahName: b.surahName,
                      })
                    }
                  >
                    {t(prefs.lang, 'studyRemoveBookmark')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        className="study-card"
        aria-labelledby="study-hadith-bookmarks-heading"
      >
        <div className="today-card-header">
          <h2 id="study-hadith-bookmarks-heading" className="today-card-title">
            {t(prefs.lang, 'studyHadithBookmarksHeading')}
          </h2>
          <span className="status-badge">{hadithBookmarks.length}</span>
        </div>

        {hadithBookmarks.length === 0 ? (
          <p className="study-empty-message">
            {t(prefs.lang, 'studyHadithBookmarksEmpty')}
          </p>
        ) : (
          <ul className="bookmark-list">
            {hadithBookmarks.map((b) => {
              const collectionMeta = getHadithCollectionById(b.collectionId);
              const collectionName =
                prefs.lang === 'bn' ? collectionMeta.nameBn : collectionMeta.nameEn;

              return (
                <li key={b.hadithKey} className="bookmark-item">
                  <div className="bookmark-item-info">
                    <span className="bookmark-surah-name">{collectionName}</span>
                    <span className="ayah-verse-key">#{b.hadithNumber}</span>
                    {b.excerpt.trim().length > 0 && (
                      <p className="bookmark-excerpt">{b.excerpt}</p>
                    )}
                  </div>
                  <div className="bookmark-item-actions">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => onOpenHadith?.(b.collectionId, b.sectionNumber)}
                    >
                      {t(prefs.lang, 'studyOpenHadith')}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() =>
                        toggleHadithBookmark({
                          hadithKey: b.hadithKey,
                          collectionId: b.collectionId,
                          sectionNumber: b.sectionNumber,
                          hadithNumber: b.hadithNumber,
                          excerpt: b.excerpt,
                        })
                      }
                    >
                      {t(prefs.lang, 'studyRemoveBookmark')}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
