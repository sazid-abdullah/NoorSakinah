import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUDIO_RECITERS,
  DEFAULT_RECITER_ID,
  EVERYAYAH_BASE_URL,
  buildEveryAyahUrl,
  getReciterById,
  isValidReciterId,
} from '../services/audioRegistry';
import {
  AUDIO_STORAGE_KEY,
  AudioPlayerProvider,
  useAudioPlayer,
  type AudioElementLike,
} from '../store/audioPlayer';

class FakeAudioElement implements AudioElementLike {
  src = '';
  paused = true;
  loadCalls = 0;
  playCalls = 0;
  pauseCalls = 0;
  nextPlayRejection: unknown = null;
  nextPlayPromise: Promise<void> | null = null;
  private listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

  play(): Promise<void> {
    this.playCalls += 1;
    if (this.nextPlayPromise) {
      const pending = this.nextPlayPromise;
      this.nextPlayPromise = null;
      return pending;
    }
    if (this.nextPlayRejection) {
      const err = this.nextPlayRejection;
      this.nextPlayRejection = null;
      return Promise.reject(err);
    }
    this.paused = false;
    return Promise.resolve();
  }

  pause(): void {
    this.pauseCalls += 1;
    this.paused = true;
  }

  load(): void {
    this.loadCalls += 1;
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: string): void {
    const set = this.listeners.get(type);
    if (!set) return;
    const event = new Event(type);
    for (const listener of set) {
      if (typeof listener === 'function') {
        listener(event);
      } else {
        listener.handleEvent(event);
      }
    }
  }
}

interface MockMediaSession {
  metadata: unknown;
  playbackState: 'none' | 'paused' | 'playing';
  handlers: Map<string, MediaSessionActionHandler | null>;
  setActionHandler: ReturnType<typeof vi.fn>;
}

function createMockMediaSession(): MockMediaSession {
  const handlers = new Map<string, MediaSessionActionHandler | null>();
  return {
    metadata: null,
    playbackState: 'none',
    handlers,
    setActionHandler: vi.fn((action: string, handler: MediaSessionActionHandler | null) => {
      handlers.set(action, handler);
    }),
  };
}

describe('audioRegistry', () => {
  it('builds exact zero-padded EveryAyah URLs for valid surah and ayah', () => {
    expect(buildEveryAyahUrl('alafasy', 1, 1)).toBe(
      `${EVERYAYAH_BASE_URL}/Alafasy_128kbps/001001.mp3`,
    );
    expect(buildEveryAyahUrl('abdulbasit', 114, 6)).toBe(
      `${EVERYAYAH_BASE_URL}/Abdul_Basit_Murattal_192kbps/114006.mp3`,
    );
  });

  it('looks up reciters and falls back safely to default reciter', () => {
    expect(AUDIO_RECITERS).toHaveLength(4);
    expect(isValidReciterId('husary')).toBe(true);
    expect(isValidReciterId('unknown')).toBe(false);

    expect(getReciterById('minshawy').folder).toBe('Minshawy_Murattal_128kbps');
    expect(getReciterById('unknown').id).toBe(DEFAULT_RECITER_ID);
  });

  it('throws RangeError on invalid surah or ayah numbers', () => {
    expect(() => buildEveryAyahUrl('alafasy', 0, 1)).toThrow(RangeError);
    expect(() => buildEveryAyahUrl('alafasy', 115, 1)).toThrow(RangeError);
    expect(() => buildEveryAyahUrl('alafasy', Number.NaN, 1)).toThrow(RangeError);

    expect(() => buildEveryAyahUrl('alafasy', 1, 0)).toThrow(RangeError);
    expect(() => buildEveryAyahUrl('alafasy', 1, -1)).toThrow(RangeError);
    expect(() => buildEveryAyahUrl('alafasy', 1, 1.5)).toThrow(RangeError);
  });
});

describe('AudioPlayerProvider & useAudioPlayer', () => {
  let fakeAudio: FakeAudioElement;
  let mockMediaSession: MockMediaSession;
  let originalMediaSessionDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    window.localStorage.clear();
    fakeAudio = new FakeAudioElement();
    mockMediaSession = createMockMediaSession();
    originalMediaSessionDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'mediaSession',
    );
    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      writable: true,
      value: mockMediaSession,
    });
  });

  afterEach(() => {
    if (originalMediaSessionDescriptor) {
      Object.defineProperty(navigator, 'mediaSession', originalMediaSessionDescriptor);
    } else {
      Reflect.deleteProperty(navigator, 'mediaSession');
    }
  });

  function wrapper({ children }: { children: ReactNode }) {
    return (
      <AudioPlayerProvider createAudio={() => fakeAudio}>
        {children}
      </AudioPlayerProvider>
    );
  }

  it('throws a clear error when useAudioPlayer is called outside AudioPlayerProvider', () => {
    expect(() => renderHook(() => useAudioPlayer())).toThrow(
      'useAudioPlayer must be used within an AudioPlayerProvider',
    );
  });

  it('plays an ayah, updates status & isActiveAyah, and syncs Media Session metadata', async () => {
    const { result } = renderHook(() => useAudioPlayer(), { wrapper });

    expect(result.current.status).toBe('idle');
    expect(result.current.currentTrack).toBeNull();

    await act(async () => {
      result.current.playAyah({
        surah: 1,
        ayah: 2,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });

    expect(fakeAudio.src).toBe(`${EVERYAYAH_BASE_URL}/Alafasy_128kbps/001002.mp3`);
    expect(fakeAudio.loadCalls).toBe(1);
    expect(fakeAudio.playCalls).toBe(1);
    expect(result.current.status).toBe('playing');
    expect(result.current.isActiveAyah(1, 2)).toBe(true);
    expect(result.current.isActiveAyah(1, 3)).toBe(false);

    expect(mockMediaSession.playbackState).toBe('playing');
    expect(mockMediaSession.metadata).toMatchObject({
      title: 'Al-Fatihah (1:2)',
      artist: 'Mishary Rashid Alafasy',
      album: 'NoorSakinah',
    });
  });

  it('supports togglePlayPause, nextAyah, prevAyah boundary clamping, and stop', async () => {
    const { result } = renderHook(() => useAudioPlayer(), { wrapper });

    await act(async () => {
      result.current.playAyah({
        surah: 112,
        ayah: 1,
        totalAyahs: 4,
        surahName: 'Al-Ikhlas',
      });
    });

    // Clamped at ayah 1
    await act(async () => {
      result.current.prevAyah();
    });
    expect(result.current.currentTrack?.ayah).toBe(1);

    // Advance to ayah 2, then pause & resume
    await act(async () => {
      result.current.nextAyah();
    });
    expect(result.current.currentTrack?.ayah).toBe(2);

    act(() => {
      result.current.togglePlayPause();
    });
    expect(result.current.status).toBe('paused');
    expect(mockMediaSession.playbackState).toBe('paused');

    await act(async () => {
      result.current.togglePlayPause();
    });
    expect(result.current.status).toBe('playing');

    // Advance to ayah 4 and verify upper bound clamping
    await act(async () => {
      result.current.playAyah({
        surah: 112,
        ayah: 4,
        totalAyahs: 4,
        surahName: 'Al-Ikhlas',
      });
    });
    await act(async () => {
      result.current.nextAyah();
    });
    expect(result.current.currentTrack?.ayah).toBe(4);

    act(() => {
      result.current.stop();
    });
    expect(result.current.status).toBe('idle');
    expect(result.current.currentTrack).toBeNull();
    expect(mockMediaSession.playbackState).toBe('none');
  });

  it('auto-advances on ended when enabled, stops at totalAyahs, and respects autoAdvance=false', async () => {
    const { result } = renderHook(() => useAudioPlayer(), { wrapper });

    await act(async () => {
      result.current.playAyah({
        surah: 1,
        ayah: 6,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });

    await act(async () => {
      fakeAudio.emit('ended');
    });
    expect(result.current.currentTrack?.ayah).toBe(7);
    expect(result.current.status).toBe('playing');

    // At final ayah, ended stops cleanly to idle
    await act(async () => {
      fakeAudio.emit('ended');
    });
    expect(result.current.currentTrack).toBeNull();
    expect(result.current.status).toBe('idle');

    // Disable autoAdvance
    act(() => {
      result.current.setAutoAdvance(false);
    });
    await act(async () => {
      result.current.playAyah({
        surah: 1,
        ayah: 1,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });
    await act(async () => {
      fakeAudio.emit('ended');
    });
    expect(result.current.currentTrack).toBeNull();
    expect(result.current.status).toBe('idle');
  });

  it('persists reciterId to localStorage, reloads active track URL, and recovers from corrupt storage', async () => {
    window.localStorage.setItem(AUDIO_STORAGE_KEY, '{not-valid-json');
    const { result } = renderHook(() => useAudioPlayer(), { wrapper });

    expect(result.current.reciterId).toBe(DEFAULT_RECITER_ID);
    expect(result.current.autoAdvance).toBe(true);

    await act(async () => {
      result.current.playAyah({
        surah: 1,
        ayah: 1,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });

    await act(async () => {
      result.current.setReciterId('husary');
    });

    expect(result.current.reciterId).toBe('husary');
    expect(fakeAudio.src).toBe(`${EVERYAYAH_BASE_URL}/Husary_128kbps/001001.mp3`);
    expect(JSON.parse(window.localStorage.getItem(AUDIO_STORAGE_KEY) ?? '{}')).toEqual({
      reciterId: 'husary',
      autoAdvance: true,
    });
  });

  it('transitions cleanly to error on rejected play() or audio error event', async () => {
    const { result } = renderHook(() => useAudioPlayer(), { wrapper });

    fakeAudio.nextPlayRejection = new Error('Autoplay blocked');
    await act(async () => {
      result.current.playAyah({
        surah: 1,
        ayah: 1,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });
    expect(result.current.status).toBe('error');

    // Retry via togglePlayPause reloads audio before playing
    const loadsBeforeRetry = fakeAudio.loadCalls;
    await act(async () => {
      result.current.togglePlayPause();
    });
    expect(fakeAudio.loadCalls).toBe(loadsBeforeRetry + 1);
    expect(result.current.status).toBe('playing');

    act(() => {
      fakeAudio.emit('error');
    });
    expect(result.current.status).toBe('error');
  });

  it('ignores stale or AbortError play() rejections after nextAyah or stop', async () => {
    const { result } = renderHook(() => useAudioPlayer(), { wrapper });

    let rejectFirst!: (reason?: unknown) => void;
    fakeAudio.nextPlayPromise = new Promise<void>((_, reject) => {
      rejectFirst = reject;
    });

    act(() => {
      result.current.playAyah({
        surah: 1,
        ayah: 1,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });

    // Stop while first play() promise is still pending
    act(() => {
      result.current.stop();
    });
    expect(result.current.status).toBe('idle');
    expect(result.current.currentTrack).toBeNull();

    await act(async () => {
      rejectFirst(new Error('Stale rejection after stop'));
    });
    expect(result.current.status).toBe('idle');
    expect(result.current.currentTrack).toBeNull();

    // Advance via nextAyah() while first play() promise is still pending
    let rejectPending!: (reason?: unknown) => void;
    fakeAudio.nextPlayPromise = new Promise<void>((_, reject) => {
      rejectPending = reject;
    });

    act(() => {
      result.current.playAyah({
        surah: 1,
        ayah: 1,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });

    await act(async () => {
      result.current.nextAyah();
    });
    expect(result.current.currentTrack?.ayah).toBe(2);
    expect(result.current.status).toBe('playing');

    await act(async () => {
      rejectPending(new Error('Stale rejection after nextAyah'));
    });
    expect(result.current.currentTrack?.ayah).toBe(2);
    expect(result.current.status).toBe('playing');

    // AbortError on active play() transitions loading -> paused instead of error or stuck loading
    const abortErr = new Error('The play() request was interrupted');
    abortErr.name = 'AbortError';
    fakeAudio.nextPlayRejection = abortErr;
    await act(async () => {
      result.current.playAyah({
        surah: 1,
        ayah: 3,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });
    expect(result.current.status).toBe('paused');
  });

  it('drives player actions from Media Session handlers and cleans up on unmount', async () => {
    const { result, unmount } = renderHook(() => useAudioPlayer(), { wrapper });

    await act(async () => {
      result.current.playAyah({
        surah: 1,
        ayah: 1,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });

    act(() => {
      mockMediaSession.handlers.get('pause')?.({ action: 'pause' });
    });
    expect(result.current.status).toBe('paused');

    await act(async () => {
      mockMediaSession.handlers.get('nexttrack')?.({ action: 'nexttrack' });
    });
    expect(result.current.currentTrack?.ayah).toBe(2);

    act(() => {
      mockMediaSession.handlers.get('stop')?.({ action: 'stop' });
    });
    expect(result.current.status).toBe('idle');
    expect(result.current.currentTrack).toBeNull();

    unmount();
    expect(mockMediaSession.handlers.get('play')).toBeNull();
    expect(mockMediaSession.handlers.get('pause')).toBeNull();
    expect(mockMediaSession.handlers.get('stop')).toBeNull();
  });

  it('replaces audio preferences via replaceAudioPrefs, persists to localStorage, and sanitizes invalid values without starting playback', () => {
    const { result } = renderHook(() => useAudioPlayer(), { wrapper });

    act(() => {
      result.current.replaceAudioPrefs({
        reciterId: 'husary',
        autoAdvance: false,
      });
    });

    expect(result.current.reciterId).toBe('husary');
    expect(result.current.autoAdvance).toBe(false);
    expect(result.current.status).toBe('idle');
    expect(result.current.currentTrack).toBeNull();
    expect(fakeAudio.playCalls).toBe(0);
    expect(fakeAudio.loadCalls).toBe(0);
    expect(JSON.parse(window.localStorage.getItem(AUDIO_STORAGE_KEY) ?? '{}')).toEqual({
      reciterId: 'husary',
      autoAdvance: false,
    });

    act(() => {
      result.current.replaceAudioPrefs({
        reciterId: 'unknown-reciter',
        autoAdvance: 'nope' as unknown as boolean,
      });
    });

    expect(result.current.reciterId).toBe(DEFAULT_RECITER_ID);
    expect(result.current.autoAdvance).toBe(true);
    expect(result.current.status).toBe('idle');
    expect(result.current.currentTrack).toBeNull();
    expect(fakeAudio.playCalls).toBe(0);
    expect(fakeAudio.loadCalls).toBe(0);
    expect(JSON.parse(window.localStorage.getItem(AUDIO_STORAGE_KEY) ?? '{}')).toEqual({
      reciterId: DEFAULT_RECITER_ID,
      autoAdvance: true,
    });
  });

  it('ignores pause events emitted while loading so play() resolves cleanly to playing', async () => {
    const { result } = renderHook(() => useAudioPlayer(), { wrapper });

    let resolvePlay!: () => void;
    fakeAudio.nextPlayPromise = new Promise<void>((resolve) => {
      resolvePlay = resolve;
    });

    act(() => {
      result.current.playAyah({
        surah: 1,
        ayah: 1,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });

    expect(result.current.status).toBe('loading');

    // Simulate audio.load()-induced pause while still loading
    act(() => {
      fakeAudio.emit('pause');
    });
    expect(result.current.status).toBe('loading');

    await act(async () => {
      resolvePlay();
    });
    expect(result.current.status).toBe('playing');
  });

  it('clears audio.src on stop() and ignores subsequent error events while idle', async () => {
    const { result } = renderHook(() => useAudioPlayer(), { wrapper });

    await act(async () => {
      result.current.playAyah({
        surah: 1,
        ayah: 1,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });
    expect(fakeAudio.src).not.toBe('');

    act(() => {
      result.current.stop();
    });
    expect(result.current.status).toBe('idle');
    expect(fakeAudio.src).toBe('');

    act(() => {
      fakeAudio.emit('error');
    });
    expect(result.current.status).toBe('idle');
    expect(result.current.currentTrack).toBeNull();
  });

  it('ignores stale ended events emitted while status is loading to prevent double-advancing', async () => {
    const { result } = renderHook(() => useAudioPlayer(), { wrapper });

    await act(async () => {
      result.current.playAyah({
        surah: 1,
        ayah: 1,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });

    let resolveNext!: () => void;
    fakeAudio.nextPlayPromise = new Promise<void>((resolve) => {
      resolveNext = resolve;
    });

    act(() => {
      result.current.nextAyah();
    });
    expect(result.current.currentTrack?.ayah).toBe(2);
    expect(result.current.status).toBe('loading');

    // Stale ended event from ayah 1 arrives while ayah 2 is loading
    act(() => {
      fakeAudio.emit('ended');
    });
    expect(result.current.currentTrack?.ayah).toBe(2);
    expect(result.current.status).toBe('loading');

    await act(async () => {
      resolveNext();
    });
    expect(result.current.currentTrack?.ayah).toBe(2);
    expect(result.current.status).toBe('playing');
  });

  it('transitions loading to paused on a non-Error AbortError object from active play()', async () => {
    const { result } = renderHook(() => useAudioPlayer(), { wrapper });

    fakeAudio.nextPlayRejection = { name: 'AbortError' };
    await act(async () => {
      result.current.playAyah({
        surah: 1,
        ayah: 1,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });

    expect(result.current.status).toBe('paused');
    expect(result.current.currentTrack?.ayah).toBe(1);
  });

  it('updates currentTrack.url and audio.src when switching reciter during error state so Retry uses the new reciter', async () => {
    const { result } = renderHook(() => useAudioPlayer(), { wrapper });

    fakeAudio.nextPlayRejection = new Error('Network failure');
    await act(async () => {
      result.current.playAyah({
        surah: 1,
        ayah: 2,
        totalAyahs: 7,
        surahName: 'Al-Fatihah',
      });
    });
    expect(result.current.status).toBe('error');

    const playCallsBeforeSwitch = fakeAudio.playCalls;
    act(() => {
      result.current.setReciterId('husary');
    });

    const expectedHusaryUrl = `${EVERYAYAH_BASE_URL}/Husary_128kbps/001002.mp3`;
    expect(result.current.status).toBe('error');
    expect(result.current.currentTrack?.url).toBe(expectedHusaryUrl);
    expect(fakeAudio.src).toBe(expectedHusaryUrl);
    expect(fakeAudio.playCalls).toBe(playCallsBeforeSwitch);

    // Retry via togglePlayPause plays the newly selected reciter
    await act(async () => {
      result.current.togglePlayPause();
    });
    expect(result.current.status).toBe('playing');
    expect(fakeAudio.src).toBe(expectedHusaryUrl);
  });
});
