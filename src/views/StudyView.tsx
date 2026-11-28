import { useCallback, useEffect, useState } from 'react';
import { t } from '../i18n/translations';
import {
  clearAllPacks,
  deletePack,
  listPacks,
  type OfflinePackSummary,
} from '../services/offlineDb';
import { useBookmarks } from '../store/bookmarks';
import { usePreferences } from '../store/preferences';

export interface StudyViewProps {
  onOpenSurah: (surah: number) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function StudyView({ onOpenSurah }: StudyViewProps) {
  const { prefs } = usePreferences();
  const { bookmarks, toggleBookmark } = useBookmarks();

  const [packs, setPacks] = useState<OfflinePackSummary[]>([]);
  const [totalBytes, setTotalBytes] = useState<number>(0);

  const loadOfflineSummary = useCallback(async () => {
    const nextPacks = await listPacks();
    const nextBytes = nextPacks.reduce((sum, p) => sum + p.byteSize, 0);
    return { nextPacks, nextBytes };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadOfflineSummary()
      .then(({ nextPacks, nextBytes }) => {
        if (!cancelled) {
          setPacks(nextPacks);
          setTotalBytes(nextBytes);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPacks([]);
          setTotalBytes(0);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [loadOfflineSummary]);

  const handleDeletePack = useCallback(
    async (id: string) => {
      try {
        await deletePack(id);
        const { nextPacks, nextBytes } = await loadOfflineSummary();
        setPacks(nextPacks);
        setTotalBytes(nextBytes);
      } catch {
        // Ignore transient IndexedDB failures
      }
    },
    [loadOfflineSummary],
  );

  const handleClearOffline = useCallback(async () => {
    try {
      await clearAllPacks();
      const { nextPacks, nextBytes } = await loadOfflineSummary();
      setPacks(nextPacks);
      setTotalBytes(nextBytes);
    } catch {
      // Ignore transient IndexedDB failures
    }
  }, [loadOfflineSummary]);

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

      <section className="study-card" aria-labelledby="study-offline-heading">
        <div className="today-card-header">
          <h2 id="study-offline-heading" className="today-card-title">
            {t(prefs.lang, 'studyOfflineHeading')}
          </h2>
          <span className="status-badge">
            {t(prefs.lang, 'studyStorageUsedLabel')}: {formatBytes(totalBytes)}
          </span>
        </div>

        {packs.length === 0 ? (
          <p className="study-empty-message">{t(prefs.lang, 'studyOfflineEmpty')}</p>
        ) : (
          <>
            <ul className="pack-list">
              {packs.map((pack) => (
                <li key={pack.id} className="pack-item">
                  <div className="pack-item-info">
                    <span className="pack-item-id">{pack.id}</span>
                    <div className="pack-item-meta">
                      <span className="pack-kind-pill">{pack.kind}</span>
                      <span>{formatBytes(pack.byteSize)}</span>
                      <code
                        className="pack-hash"
                        title={t(prefs.lang, 'studyPackVerified')}
                      >
                        {pack.sha256.slice(0, 8)}
                      </code>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => void handleDeletePack(pack.id)}
                  >
                    {t(prefs.lang, 'studyDeletePack')}
                  </button>
                </li>
              ))}
            </ul>

            <div className="pack-clear-row">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void handleClearOffline()}
              >
                {t(prefs.lang, 'studyClearOffline')}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
