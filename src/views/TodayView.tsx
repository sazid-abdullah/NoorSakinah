import { useEffect, useState } from 'react';
import { t, type Lang, type TranslationKey } from '../i18n/translations';
import {
  TASBIH_PRESETS,
  getAdhkarByCategory,
  getVerseOfTheDay,
  incrementDhikrProgress,
  incrementTasbih,
  loadTasbihState,
  resetDhikrProgress,
  resetTasbihCount,
  sanitizeTasbihState,
  saveTasbihState,
  selectTasbihPreset,
  setTasbihTarget,
  type AdhkarCategory,
  type TasbihState,
} from '../services/dailyContent';
import {
  BANGLADESH_CITY_PRESETS,
  type DailyPrayerSchedule,
  type PrayerLocationPrefs,
  type PrayerSchool,
  computeNextPrayer,
  fetchDailyPrayerTimes,
  formatCountdown,
  formatPrayerTime12h,
  loadPrayerPrefs,
  savePrayerPrefs,
} from '../services/prayerTimesApi';
import { useBookmarks } from '../store/bookmarks';
import { usePreferences } from '../store/preferences';
import {
  SALAT_NAMES,
  getLocalDateKey,
  useWorshipTracker,
  type SalatName,
} from '../store/worshipTracker';

export interface TodayViewProps {
  onOpenSurah: (surah: number) => void;
  onOpenQuran: () => void;
  onPrayerPrefsChange?: () => void;
  fetchImpl?: typeof fetch;
  now?: Date;
}

const SALAT_LABEL_KEYS: Record<SalatName, TranslationKey> = {
  fajr: 'salatFajr',
  dhuhr: 'salatDhuhr',
  asr: 'salatAsr',
  maghrib: 'salatMaghrib',
  isha: 'salatIsha',
};

type PrayerSlotKey = SalatName | 'sunrise';

interface PrayerSlotMeta {
  key: PrayerSlotKey;
  labelKey: TranslationKey;
  isFard: boolean;
}

const PRAYER_SLOTS: readonly PrayerSlotMeta[] = [
  { key: 'fajr', labelKey: 'salatFajr', isFard: true },
  { key: 'sunrise', labelKey: 'prayerSunrise', isFard: false },
  { key: 'dhuhr', labelKey: 'salatDhuhr', isFard: true },
  { key: 'asr', labelKey: 'salatAsr', isFard: true },
  { key: 'maghrib', labelKey: 'salatMaghrib', isFard: true },
  { key: 'isha', labelKey: 'salatIsha', isFard: true },
];

const TASBIH_QUICK_TARGETS = [33, 99, 100] as const;

const ADHKAR_CATEGORIES: readonly {
  id: AdhkarCategory;
  labelKey: TranslationKey;
}[] = [
  { id: 'morning', labelKey: 'adhkarCatMorning' },
  { id: 'evening', labelKey: 'adhkarCatEvening' },
  { id: 'after-salat', labelKey: 'adhkarCatAfterSalat' },
];

function formatGregorianHeaderDate(date: Date, lang: Lang): string {
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toDateString();
  }
}

export function TodayView({
  onOpenSurah,
  onOpenQuran,
  onPrayerPrefsChange,
  fetchImpl,
  now,
}: TodayViewProps) {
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

  const [prayerPrefs, setPrayerPrefs] = useState<PrayerLocationPrefs>(() =>
    loadPrayerPrefs(),
  );
  const [tickNow, setTickNow] = useState<Date>(() => now ?? new Date());
  const clockNow = now ?? tickNow;
  const prayerDateKey = getLocalDateKey(clockNow);

  const [schedule, setSchedule] = useState<DailyPrayerSchedule | null>(null);
  const [prayerFromCache, setPrayerFromCache] = useState<boolean>(false);
  const [prayerLoading, setPrayerLoading] = useState<boolean>(true);
  const [prayerError, setPrayerError] = useState<boolean>(false);
  const [prayerRetryTick, setPrayerRetryTick] = useState<number>(0);

  const [tasbihState, setTasbihState] = useState<TasbihState>(() =>
    loadTasbihState(prayerDateKey),
  );
  const [dhikrMode, setDhikrMode] = useState<'tasbih' | 'adhkar'>('tasbih');
  const [adhkarCategory, setAdhkarCategory] =
    useState<AdhkarCategory>('morning');

  useEffect(() => {
    setTasbihState((prev) =>
      prev.dateKey === prayerDateKey
        ? prev
        : sanitizeTasbihState(prev, prayerDateKey),
    );
  }, [prayerDateKey]);

  useEffect(() => {
    saveTasbihState(tasbihState);
  }, [tasbihState]);

  useEffect(() => {
    if (now !== undefined) {
      return;
    }
    const intervalId = window.setInterval(() => {
      setTickNow(new Date());
    }, 60_000);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [now]);

  useEffect(() => {
    let cancelled = false;
    setPrayerLoading(true);
    setPrayerError(false);

    const [yearNum, monthNum, dayNum] = prayerDateKey.split('-').map(Number);
    const requestDate = new Date(yearNum, monthNum - 1, dayNum);
    const activePrefs: PrayerLocationPrefs = {
      city: prayerPrefs.city,
      country: prayerPrefs.country,
      method: prayerPrefs.method,
      school: prayerPrefs.school,
    };

    fetchDailyPrayerTimes(requestDate, activePrefs, { fetchImpl })
      .then((result) => {
        if (!cancelled) {
          setSchedule(result.data);
          setPrayerFromCache(result.fromCache);
          setPrayerLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSchedule(null);
          setPrayerFromCache(false);
          setPrayerError(true);
          setPrayerLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    prayerDateKey,
    prayerPrefs.city,
    prayerPrefs.country,
    prayerPrefs.method,
    prayerPrefs.school,
    fetchImpl,
    prayerRetryTick,
  ]);

  const handleCityChange = (nextCityValue: string) => {
    const preset =
      BANGLADESH_CITY_PRESETS.find(
        (item) => item.id === nextCityValue || item.city === nextCityValue,
      ) ?? BANGLADESH_CITY_PRESETS[0];

    const next: PrayerLocationPrefs = {
      ...prayerPrefs,
      city: preset.city,
      country: preset.country,
    };
    savePrayerPrefs(next);
    setPrayerPrefs(next);
    onPrayerPrefsChange?.();
  };

  const handleSchoolChange = (school: PrayerSchool) => {
    if (prayerPrefs.school === school) {
      return;
    }
    const next: PrayerLocationPrefs = {
      ...prayerPrefs,
      school,
    };
    savePrayerPrefs(next);
    setPrayerPrefs(next);
    onPrayerPrefsChange?.();
  };

  const selectedCityId =
    BANGLADESH_CITY_PRESETS.find(
      (item) => item.city.toLowerCase() === prayerPrefs.city.toLowerCase(),
    )?.id ?? BANGLADESH_CITY_PRESETS[0].id;

  const nextPrayer = schedule ? computeNextPrayer(schedule, clockNow) : null;
  const gregorianText = formatGregorianHeaderDate(clockNow, prefs.lang);
  const hijriText =
    schedule &&
    (schedule.hijri.day || schedule.hijri.monthEn || schedule.hijri.year)
      ? `${schedule.hijri.day} ${schedule.hijri.monthEn} ${schedule.hijri.year} AH`.trim()
      : null;

  const progressValue = Math.min(todayRecord.ayahsRead, state.dailyAyahGoal);
  const dailyVerse = getVerseOfTheDay(clockNow);
  const activePreset =
    TASBIH_PRESETS.find((preset) => preset.id === tasbihState.activePresetId) ??
    TASBIH_PRESETS[0];
  const tasbihTargetReached = tasbihState.count >= tasbihState.target;
  const tasbihProgressPct = Math.min(
    100,
    Math.round((tasbihState.count / Math.max(1, tasbihState.target)) * 100),
  );
  const categoryAdhkar = getAdhkarByCategory(adhkarCategory);

  return (
    <div className="today-stack">
      <section
        className="today-card prayer-times-card"
        aria-labelledby="today-prayer-times-heading"
      >
        <div className="today-card-header">
          <h2 id="today-prayer-times-heading" className="today-card-title">
            {t(prefs.lang, 'todayPrayerTimesHeading')}
          </h2>
          <div className="prayer-header-meta">
            <span className="prayer-hijri-meta">
              <span>{gregorianText}</span>
              {hijriText && (
                <>
                  <span aria-hidden="true"> • </span>
                  <span>{hijriText}</span>
                </>
              )}
            </span>
            {!prayerLoading && prayerFromCache && (
              <span className="status-badge">{t(prefs.lang, 'quranCachedBadge')}</span>
            )}
          </div>
        </div>

        <div className="prayer-times-controls">
          <select
            className="prayer-city-select"
            aria-label={t(prefs.lang, 'prayerCityLabel')}
            value={selectedCityId}
            onChange={(e) => handleCityChange(e.target.value)}
          >
            {BANGLADESH_CITY_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {prefs.lang === 'bn' ? preset.labelBn : preset.labelEn}
              </option>
            ))}
          </select>

          <div
            className="segmented-control prayer-school-toggle"
            role="group"
            aria-label={t(prefs.lang, 'prayerSchoolLabel')}
          >
            <button
              type="button"
              className="segment-btn"
              aria-pressed={prayerPrefs.school === 1}
              onClick={() => handleSchoolChange(1)}
            >
              {t(prefs.lang, 'prayerSchoolHanafi')}
            </button>
            <button
              type="button"
              className="segment-btn"
              aria-pressed={prayerPrefs.school === 0}
              onClick={() => handleSchoolChange(0)}
            >
              {t(prefs.lang, 'prayerSchoolShafi')}
            </button>
          </div>
        </div>

        {prayerLoading && (
          <p className="prayer-status-message" role="status">
            {t(prefs.lang, 'prayerLoading')}
          </p>
        )}

        {!prayerLoading && prayerError && (
          <div className="prayer-error-box" role="alert">
            <p>{t(prefs.lang, 'prayerLoadError')}</p>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setPrayerRetryTick((tick) => tick + 1)}
            >
              {t(prefs.lang, 'quranRetry')}
            </button>
          </div>
        )}

        {!prayerLoading && !prayerError && schedule && nextPrayer && (
          <>
            <div className="prayer-next-banner">
              <div className="prayer-next-main">
                <span className="prayer-next-label">
                  {t(prefs.lang, 'prayerNextLabel')}
                </span>
                <strong className="prayer-next-name">
                  {t(prefs.lang, SALAT_LABEL_KEYS[nextPrayer.prayer])}
                  {nextPrayer.isTomorrow
                    ? ` (${t(prefs.lang, 'prayerTomorrowLabel')})`
                    : ''}
                </strong>
              </div>
              <div className="prayer-next-timing">
                <span className="prayer-next-clock">
                  {formatPrayerTime12h(nextPrayer.time24, prefs.lang)}
                </span>
                <span className="prayer-next-countdown">
                  {t(prefs.lang, 'prayerInLabel')}{' '}
                  {formatCountdown(nextPrayer.minutesRemaining, prefs.lang)}
                </span>
              </div>
            </div>

            <ul className="prayer-times-grid">
              {PRAYER_SLOTS.map((slot) => {
                const isNext = slot.isFard && nextPrayer.prayer === slot.key;
                const time24 = schedule.timings[slot.key];
                return (
                  <li
                    key={slot.key}
                    className={
                      isNext
                        ? 'prayer-time-tile prayer-time-tile-next'
                        : 'prayer-time-tile'
                    }
                    data-next={isNext ? 'true' : undefined}
                  >
                    <span className="prayer-time-name">
                      {t(prefs.lang, slot.labelKey)}
                    </span>
                    <span className="prayer-time-value">
                      {formatPrayerTime12h(time24, prefs.lang)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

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

      <section
        className="today-card verse-day-card"
        aria-labelledby="today-verse-heading"
      >
        <div className="today-card-header">
          <h2 id="today-verse-heading" className="today-card-title">
            {t(prefs.lang, 'todayVerseHeading')}
          </h2>
          <span className="status-badge">
            {prefs.lang === 'bn'
              ? dailyVerse.surahNameBn
              : dailyVerse.surahNameEn}{' '}
            {dailyVerse.surah}:{dailyVerse.ayah}
          </span>
        </div>

        <p className="verse-day-arabic" dir="rtl" lang="ar">
          {dailyVerse.arabic}
        </p>

        <p className="verse-day-text">
          {prefs.lang === 'bn' ? dailyVerse.textBn : dailyVerse.textEn}
        </p>

        <div className="verse-day-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onOpenSurah(dailyVerse.surah)}
          >
            {t(prefs.lang, 'todayVerseOpenSurah')}
          </button>
        </div>
      </section>

      <section
        className="today-card dhikr-card"
        aria-labelledby="today-dhikr-heading"
      >
        <div className="today-card-header">
          <h2 id="today-dhikr-heading" className="today-card-title">
            {t(prefs.lang, 'todayDhikrHeading')}
          </h2>
          <span className="status-badge">
            {t(prefs.lang, 'dhikrTotalTodayLabel')}: {tasbihState.totalToday}
          </span>
        </div>

        <div
          className="segmented-control dhikr-mode-toggle"
          role="group"
          aria-label={t(prefs.lang, 'todayDhikrHeading')}
        >
          <button
            type="button"
            className="segment-btn"
            aria-pressed={dhikrMode === 'tasbih'}
            onClick={() => setDhikrMode('tasbih')}
          >
            {t(prefs.lang, 'dhikrModeTasbih')}
          </button>
          <button
            type="button"
            className="segment-btn"
            aria-pressed={dhikrMode === 'adhkar'}
            onClick={() => setDhikrMode('adhkar')}
          >
            {t(prefs.lang, 'dhikrModeAdhkar')}
          </button>
        </div>

        {dhikrMode === 'tasbih' ? (
          <>
            <div
              className="tasbih-presets"
              role="group"
              aria-label={t(prefs.lang, 'dhikrModeTasbih')}
            >
              {TASBIH_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="tasbih-preset-chip"
                  aria-pressed={tasbihState.activePresetId === preset.id}
                  onClick={() =>
                    setTasbihState((prev) =>
                      selectTasbihPreset(prev, preset.id, prayerDateKey),
                    )
                  }
                >
                  {prefs.lang === 'bn' ? preset.labelBn : preset.labelEn}
                </button>
              ))}
            </div>

            <div className="tasbih-display">
              <p className="tasbih-arabic" dir="rtl" lang="ar">
                {activePreset.arabic}
              </p>
              <div className="tasbih-readout-row">
                <span className="tasbih-counter-value">
                  {tasbihState.count} / {tasbihState.target}
                </span>
                {tasbihTargetReached && (
                  <span className="status-badge tasbih-complete-badge">
                    {t(prefs.lang, 'tasbihCompleteBadge')}
                  </span>
                )}
              </div>
              <div className="tasbih-progress-track" aria-hidden="true">
                <div
                  className="tasbih-progress-fill"
                  style={{ width: `${tasbihProgressPct}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn-primary tasbih-tap-btn"
              onClick={() =>
                setTasbihState((prev) => incrementTasbih(prev, prayerDateKey))
              }
            >
              {t(prefs.lang, 'tasbihTapLabel')}
            </button>

            <div className="tasbih-controls-row">
              <div
                className="tasbih-target-group"
                role="group"
                aria-label={t(prefs.lang, 'tasbihTargetLabel')}
              >
                <span className="tasbih-target-label">
                  {t(prefs.lang, 'tasbihTargetLabel')}:
                </span>
                {TASBIH_QUICK_TARGETS.map((targetVal) => (
                  <button
                    key={targetVal}
                    type="button"
                    className="btn-ghost tasbih-target-btn"
                    aria-pressed={tasbihState.target === targetVal}
                    onClick={() =>
                      setTasbihState((prev) =>
                        setTasbihTarget(prev, targetVal, prayerDateKey),
                      )
                    }
                  >
                    {targetVal}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn-ghost"
                onClick={() =>
                  setTasbihState((prev) =>
                    resetTasbihCount(prev, prayerDateKey),
                  )
                }
              >
                {t(prefs.lang, 'tasbihResetLabel')}
              </button>
            </div>
          </>
        ) : (
          <>
            <div
              className="segmented-control adhkar-category-toggle"
              role="group"
              aria-label={t(prefs.lang, 'dhikrModeAdhkar')}
            >
              {ADHKAR_CATEGORIES.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className="segment-btn"
                  aria-pressed={adhkarCategory === category.id}
                  onClick={() => setAdhkarCategory(category.id)}
                >
                  {t(prefs.lang, category.labelKey)}
                </button>
              ))}
            </div>

            <ul className="adhkar-list">
              {categoryAdhkar.map((item) => {
                const done = tasbihState.adhkarProgress[item.id] ?? 0;
                const isDone = done >= item.targetCount;
                return (
                  <li key={item.id} className="adhkar-item-card">
                    <p className="adhkar-arabic" dir="rtl" lang="ar">
                      {item.arabic}
                    </p>
                    <p className="adhkar-translit">{item.transliteration}</p>
                    <p className="adhkar-meaning">
                      {prefs.lang === 'bn' ? item.textBn : item.textEn}
                    </p>
                    <div className="adhkar-footer">
                      <span className="adhkar-ref">
                        {prefs.lang === 'bn'
                          ? item.referenceBn
                          : item.referenceEn}
                      </span>
                      <div className="adhkar-actions">
                        <span className="status-badge">
                          {done} / {item.targetCount}
                        </span>
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={isDone}
                          onClick={() =>
                            setTasbihState((prev) =>
                              incrementDhikrProgress(
                                prev,
                                item.id,
                                item.targetCount,
                                prayerDateKey,
                              ),
                            )
                          }
                        >
                          {isDone
                            ? t(prefs.lang, 'adhkarCompletedLabel')
                            : t(prefs.lang, 'adhkarCountAction')}
                        </button>
                        {done > 0 && (
                          <button
                            type="button"
                            className="btn-ghost"
                            onClick={() =>
                              setTasbihState((prev) =>
                                resetDhikrProgress(prev, item.id, prayerDateKey),
                              )
                            }
                          >
                            {t(prefs.lang, 'tasbihResetLabel')}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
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
          aria-valuenow={progressValue}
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
