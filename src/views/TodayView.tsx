import { t, type TranslationKey } from '../i18n/translations';
import { useBookmarks } from '../store/bookmarks';
import { usePreferences } from '../store/preferences';
import {
  SALAT_NAMES,
  useWorshipTracker,
  type SalatName,
} from '../store/worshipTracker';

export interface TodayViewProps {
  onOpenSurah: (surah: number) => void;
  onOpenQuran: () => void;
}

const SALAT_LABEL_KEYS: Record<SalatName, TranslationKey> = {
  fajr: 'salatFajr',
  dhuhr: 'salatDhuhr',
  asr: 'salatAsr',
  maghrib: 'salatMaghrib',
  isha: 'salatIsha',
};

export function TodayView({ onOpenSurah, onOpenQuran }: TodayViewProps) {
  const { prefs } = usePreferences();
  const {
    state,
    todayRecord,
    todaySalatCount,
    streak,
    toggleSalat,
    logAyahsRead,
    logStudyMinutes,
  } = useWorshipTracker();
  const { lastRead } = useBookmarks();

  const progressValue = Math.min(todayRecord.ayahsRead, state.dailyAyahGoal);

  return (
    <div className="today-stack">
      <section className="today-card" aria-labelledby="today-salat-heading">
        <div className="today-card-header">
          <h2 id="today-salat-heading" className="today-card-title">
            {t(prefs.lang, 'todaySalatHeading')}
          </h2>
          <span className="status-badge" aria-label={t(prefs.lang, 'todaySalatProgress')}>
            {todaySalatCount} / {SALAT_NAMES.length}
          </span>
        </div>

        <div className="salat-grid" role="group" aria-label={t(prefs.lang, 'todaySalatHeading')}>
          {SALAT_NAMES.map((salat) => {
            const prayed = todayRecord.prayers[salat];
            return (
              <button
                key={salat}
                type="button"
                className="salat-btn"
                aria-pressed={prayed}
                onClick={() => toggleSalat(salat)}
              >
                {t(prefs.lang, SALAT_LABEL_KEYS[salat])}
              </button>
            );
          })}
        </div>

        <div className="streak-row">
          <div className="streak-pill">
            <span className="streak-label">{t(prefs.lang, 'todayStreakCurrent')}</span>
            <span className="streak-value">
              {streak.current} {t(prefs.lang, 'todayDaysUnit')}
            </span>
          </div>
          <div className="streak-pill">
            <span className="streak-label">{t(prefs.lang, 'todayStreakBest')}</span>
            <span className="streak-value">
              {streak.best} {t(prefs.lang, 'todayDaysUnit')}
            </span>
          </div>
        </div>
      </section>

      <section className="today-card" aria-labelledby="today-study-heading">
        <div className="today-card-header">
          <h2 id="today-study-heading" className="today-card-title">
            {t(prefs.lang, 'todayStudyHeading')}
          </h2>
          <span className="today-goal-meta">
            {t(prefs.lang, 'todayGoalLabel')}: {todayRecord.ayahsRead} / {state.dailyAyahGoal}
          </span>
        </div>

        <progress
          className="study-progress-bar"
          value={progressValue}
          max={state.dailyAyahGoal}
          aria-valuenow={todayRecord.ayahsRead}
          aria-valuemax={state.dailyAyahGoal}
          aria-label={t(prefs.lang, 'todayAyahsReadLabel')}
        />

        <div className="today-study-stats">
          <span>
            {t(prefs.lang, 'todayAyahsReadLabel')}: <strong>{todayRecord.ayahsRead}</strong>
          </span>
          <span>
            {t(prefs.lang, 'todayStudyMinutesLabel')}:{' '}
            <strong>
              {todayRecord.studyMinutes} {t(prefs.lang, 'todayMinutesUnit')}
            </strong>
          </span>
        </div>

        <div className="quick-log-row">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => logAyahsRead(5)}
          >
            {t(prefs.lang, 'todayAddAyahs5')}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => logAyahsRead(10)}
          >
            {t(prefs.lang, 'todayAddAyahs10')}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => logStudyMinutes(10)}
          >
            {t(prefs.lang, 'todayAddMinutes10')}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => logStudyMinutes(15)}
          >
            {t(prefs.lang, 'todayAddMinutes15')}
          </button>
        </div>
      </section>

      <section className="today-card" aria-labelledby="today-continue-heading">
        <h2 id="today-continue-heading" className="today-card-title">
          {t(prefs.lang, 'todayContinueHeading')}
        </h2>

        {lastRead ? (
          <button
            type="button"
            className="btn-primary today-continue-btn"
            onClick={() => onOpenSurah(lastRead.surah)}
          >
            {lastRead.surahName} ({lastRead.surah}:{lastRead.ayah})
          </button>
        ) : (
          <button
            type="button"
            className="btn-primary today-continue-btn"
            onClick={onOpenQuran}
          >
            {t(prefs.lang, 'todayStartReadingCta')}
          </button>
        )}
      </section>
    </div>
  );
}
