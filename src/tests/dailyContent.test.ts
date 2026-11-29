import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADHKAR_ITEMS,
  DAILY_VERSES,
  TASBIH_PRESETS,
  TASBIH_STORAGE_KEY,
  createDefaultTasbihState,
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

describe('dailyContent Verse of the Day', () => {
  it('contains 14 authentic verses with valid surah/ayah and multilingual text', () => {
    expect(DAILY_VERSES).toHaveLength(14);
    const ids = new Set<string>();

    for (const verse of DAILY_VERSES) {
      expect(verse.id).toBe(`${verse.surah}:${verse.ayah}`);
      expect(ids.has(verse.id)).toBe(false);
      ids.add(verse.id);

      expect(Number.isInteger(verse.surah)).toBe(true);
      expect(verse.surah).toBeGreaterThanOrEqual(1);
      expect(verse.surah).toBeLessThanOrEqual(114);
      expect(Number.isInteger(verse.ayah)).toBe(true);
      expect(verse.ayah).toBeGreaterThanOrEqual(1);

      expect(verse.surahNameEn.trim().length).toBeGreaterThan(0);
      expect(verse.surahNameBn.trim().length).toBeGreaterThan(0);
      expect(verse.arabic.trim().length).toBeGreaterThan(0);
      expect(verse.textEn.trim().length).toBeGreaterThan(0);
      expect(verse.textBn.trim().length).toBeGreaterThan(0);
    }
  });

  it('selects the same verse throughout a local calendar day and rotates across consecutive days', () => {
    const morning = new Date(2026, 10, 29, 5, 10, 0);
    const night = new Date(2026, 10, 29, 23, 55, 59);
    const vMorning = getVerseOfTheDay(morning);
    const vNight = getVerseOfTheDay(night);
    expect(vMorning.id).toBe(vNight.id);

    const seenIds = new Set<string>();
    for (let offset = 0; offset < DAILY_VERSES.length; offset += 1) {
      const day = new Date(2026, 10, 1 + offset, 12, 0, 0);
      seenIds.add(getVerseOfTheDay(day).id);
    }
    expect(seenIds.size).toBe(DAILY_VERSES.length);
  });
});

describe('dailyContent Adhkar items', () => {
  const categories: AdhkarCategory[] = ['morning', 'evening', 'after-salat'];

  it('provides at least 4 authentic items per category with valid fields', () => {
    expect(ADHKAR_ITEMS.length).toBeGreaterThanOrEqual(12);
    const ids = new Set<string>();

    for (const item of ADHKAR_ITEMS) {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      expect(categories).toContain(item.category);
      expect(item.arabic.trim().length).toBeGreaterThan(0);
      expect(item.transliteration.trim().length).toBeGreaterThan(0);
      expect(item.textEn.trim().length).toBeGreaterThan(0);
      expect(item.textBn.trim().length).toBeGreaterThan(0);
      expect(item.referenceEn.trim().length).toBeGreaterThan(0);
      expect(item.referenceBn.trim().length).toBeGreaterThan(0);
      expect(Number.isInteger(item.targetCount)).toBe(true);
      expect(item.targetCount).toBeGreaterThan(0);
    }

    for (const category of categories) {
      const items = getAdhkarByCategory(category);
      expect(items.length).toBeGreaterThanOrEqual(4);
      expect(items.every((item) => item.category === category)).toBe(true);
    }
  });
});

describe('dailyContent Tasbih presets, storage & rollover', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('defines all 6 expected tasbih presets and default targets', () => {
    expect(TASBIH_PRESETS.map((p) => [p.id, p.defaultTarget])).toEqual([
      ['subhanallah', 33],
      ['alhamdulillah', 33],
      ['allahuakbar', 34],
      ['astaghfirullah', 100],
      ['tahlil', 100],
      ['salawat', 100],
    ]);
    for (const preset of TASBIH_PRESETS) {
      expect(preset.arabic.trim().length).toBeGreaterThan(0);
      expect(preset.labelEn.trim().length).toBeGreaterThan(0);
      expect(preset.labelBn.trim().length).toBeGreaterThan(0);
    }
  });

  it('sanitizes untrusted payloads and rolls over daily counts on date change while preserving preset and target', () => {
    const today = '2026-11-29';
    const yesterday = '2026-11-28';

    expect(sanitizeTasbihState(null, today)).toEqual(
      createDefaultTasbihState(today),
    );
    expect(sanitizeTasbihState('bad', today)).toEqual(
      createDefaultTasbihState(today),
    );

    const sameDay = sanitizeTasbihState(
      {
        dateKey: today,
        activePresetId: 'tahlil',
        count: 14.9,
        target: 2500,
        totalToday: 42,
        adhkarProgress: {
          'morning-ayat-al-kursi': 1,
          invalidNeg: -5,
          invalidStr: '3',
        },
      },
      today,
    );
    expect(sameDay).toEqual({
      dateKey: today,
      activePresetId: 'tahlil',
      count: 14,
      target: 1000,
      totalToday: 42,
      adhkarProgress: { 'morning-ayat-al-kursi': 1 },
    });

    const rolledOver = sanitizeTasbihState(
      {
        dateKey: yesterday,
        activePresetId: 'salawat',
        count: 55,
        target: 99,
        totalToday: 120,
        adhkarProgress: { 'morning-ayat-al-kursi': 1 },
      },
      today,
    );
    expect(rolledOver).toEqual({
      dateKey: today,
      activePresetId: 'salawat',
      count: 0,
      target: 99,
      totalToday: 0,
      adhkarProgress: {},
    });
  });

  it('loads and saves tasbih state resiliently across malformed JSON and throwing localStorage', () => {
    const today = '2026-11-29';
    const state: TasbihState = {
      dateKey: today,
      activePresetId: 'alhamdulillah',
      count: 12,
      target: 33,
      totalToday: 45,
      adhkarProgress: { 'after-salat-astaghfirullah': 2 },
    };

    saveTasbihState(state);
    expect(window.localStorage.getItem(TASBIH_STORAGE_KEY)).toBeTruthy();
    expect(loadTasbihState(today)).toEqual(state);

    // Next-day rollover on load
    expect(loadTasbihState('2026-11-30')).toEqual({
      dateKey: '2026-11-30',
      activePresetId: 'alhamdulillah',
      count: 0,
      target: 33,
      totalToday: 0,
      adhkarProgress: {},
    });

    // Malformed JSON
    window.localStorage.setItem(TASBIH_STORAGE_KEY, '{broken-json');
    expect(loadTasbihState(today)).toEqual(createDefaultTasbihState(today));

    // Throwing localStorage
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    expect(loadTasbihState(today)).toEqual(createDefaultTasbihState(today));
    expect(() => saveTasbihState(state)).not.toThrow();
  });
});

describe('dailyContent pure Tasbih & Adhkar reducers', () => {
  const today = '2026-11-29';
  const tomorrow = '2026-11-30';

  it('incrementTasbih and resetTasbihCount update count and preserve totalToday', () => {
    let state = createDefaultTasbihState(today);
    state = incrementTasbih(state, today);
    state = incrementTasbih(state, today);
    expect(state.count).toBe(2);
    expect(state.totalToday).toBe(2);

    state = resetTasbihCount(state, today);
    expect(state.count).toBe(0);
    expect(state.totalToday).toBe(2);

    // Normalizes day rollover before incrementing
    const nextDay = incrementTasbih(state, tomorrow);
    expect(nextDay).toEqual({
      dateKey: tomorrow,
      activePresetId: 'subhanallah',
      count: 1,
      target: 33,
      totalToday: 1,
      adhkarProgress: {},
    });
  });

  it('selectTasbihPreset switches preset, sets default target, resets count, and preserves totalToday', () => {
    let state = createDefaultTasbihState(today);
    state = incrementTasbih(state, today);
    state = incrementTasbih(state, today);

    state = selectTasbihPreset(state, 'allahuakbar', today);
    expect(state.activePresetId).toBe('allahuakbar');
    expect(state.target).toBe(34);
    expect(state.count).toBe(0);
    expect(state.totalToday).toBe(2);
  });

  it('setTasbihTarget clamps integer targets to 1..1000', () => {
    const base = createDefaultTasbihState(today);
    expect(setTasbihTarget(base, 0, today).target).toBe(1);
    expect(setTasbihTarget(base, -25, today).target).toBe(1);
    expect(setTasbihTarget(base, 1500, today).target).toBe(1000);
    expect(setTasbihTarget(base, 99.8, today).target).toBe(99);
    expect(setTasbihTarget(base, Number.NaN, today).target).toBe(33);
  });

  it('incrementDhikrProgress caps at maxCount without over-incrementing totalToday, and resetDhikrProgress zeroes item', () => {
    const id = 'evening-audhu-bi-kalimatillah';
    let state = createDefaultTasbihState(today);

    state = incrementDhikrProgress(state, id, 3, today);
    state = incrementDhikrProgress(state, id, 3, today);
    state = incrementDhikrProgress(state, id, 3, today);
    expect(state.adhkarProgress[id]).toBe(3);
    expect(state.totalToday).toBe(3);

    // At cap: should not increase adhkarProgress or totalToday
    state = incrementDhikrProgress(state, id, 3, today);
    expect(state.adhkarProgress[id]).toBe(3);
    expect(state.totalToday).toBe(3);

    state = resetDhikrProgress(state, id, today);
    expect(state.adhkarProgress[id]).toBe(0);
    expect(state.totalToday).toBe(3);
  });
});
