import { t } from '../i18n/translations';
import { getReciterById } from '../services/audioRegistry';
import { useAudioPlayer } from '../store/audioPlayer';
import { usePreferences } from '../store/preferences';

export function AudioPlayerBar() {
  const { prefs } = usePreferences();
  const {
    status,
    currentTrack,
    reciterId,
    togglePlayPause,
    stop,
    nextAyah,
    prevAyah,
  } = useAudioPlayer();

  if (!currentTrack) {
    return null;
  }

  const reciter = getReciterById(reciterId);
  const reciterName = prefs.lang === 'bn' ? reciter.nameBn : reciter.nameEn;

  const playPauseLabel =
    status === 'playing' || status === 'loading'
      ? t(prefs.lang, 'audioPause')
      : status === 'error'
        ? t(prefs.lang, 'audioRetry')
        : t(prefs.lang, 'audioPlay');

  const statusText =
    status === 'loading'
      ? t(prefs.lang, 'audioLoading')
      : status === 'error'
        ? t(prefs.lang, 'audioError')
        : null;

  return (
    <aside
      className="audio-player-bar"
      role="region"
      aria-label={t(prefs.lang, 'audioPlayerAria')}
    >
      <div className="audio-player-inner">
        <div className="audio-player-info">
          <div className="audio-player-title">
            {currentTrack.surahName} ({currentTrack.surah}:{currentTrack.ayah})
          </div>
          <div className="audio-player-meta">
            <span className="audio-player-reciter">{reciterName}</span>
            {statusText && (
              <span
                className={
                  status === 'error'
                    ? 'audio-player-status audio-player-status-error'
                    : 'audio-player-status'
                }
                role={status === 'error' ? 'alert' : 'status'}
              >
                {statusText}
              </span>
            )}
          </div>
        </div>

        <div className="audio-player-controls">
          <button
            type="button"
            className="btn-ghost"
            aria-label={t(prefs.lang, 'audioPrevAyah')}
            disabled={currentTrack.ayah <= 1}
            onClick={prevAyah}
          >
            <svg
              className="audio-ctrl-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polygon points="19 20 9 12 19 4 19 20" />
              <line x1="5" y1="19" x2="5" y2="5" />
            </svg>
          </button>

          <button
            type="button"
            className="btn-primary audio-play-btn"
            onClick={togglePlayPause}
          >
            {playPauseLabel}
          </button>

          <button
            type="button"
            className="btn-ghost"
            aria-label={t(prefs.lang, 'audioNextAyah')}
            disabled={currentTrack.ayah >= currentTrack.totalAyahs}
            onClick={nextAyah}
          >
            <svg
              className="audio-ctrl-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polygon points="5 4 15 12 5 20 5 4" />
              <line x1="19" y1="5" x2="19" y2="19" />
            </svg>
          </button>

          <button
            type="button"
            className="btn-ghost"
            aria-label={t(prefs.lang, 'audioStop')}
            onClick={stop}
          >
            {t(prefs.lang, 'audioStop')}
          </button>
        </div>
      </div>
    </aside>
  );
}
