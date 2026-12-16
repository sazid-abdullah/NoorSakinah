import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_RECITER_ID,
  buildEveryAyahUrl,
  getReciterById,
  isValidReciterId,
} from '../services/audioRegistry';
import {
  createMediaSessionBridge,
  type MediaSessionActionName,
} from '../services/nativeMediaSession';
import { assertValidSurahNumber } from '../services/quranApi';

export const AUDIO_STORAGE_KEY = 'noorsakinah_audio_v1';

export type AudioPlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export interface AudioTrack {
  surah: number;
  ayah: number;
  totalAyahs: number;
  surahName: string;
  url: string;
}

export interface PlayAyahInput {
  surah: number;
  ayah: number;
  totalAyahs: number;
  surahName: string;
}

export interface AudioElementLike {
  src: string;
  readonly paused: boolean;
  play: () => Promise<void> | void;
  pause: () => void;
  load: () => void;
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
}

interface StoredAudioPrefs {
  reciterId: string;
  autoAdvance: boolean;
}

const DEFAULT_AUDIO_PREFS: StoredAudioPrefs = {
  reciterId: DEFAULT_RECITER_ID,
  autoAdvance: true,
};

function sanitizeAudioPrefs(raw: unknown): StoredAudioPrefs {
  if (typeof raw !== 'object' || raw === null) {
    return DEFAULT_AUDIO_PREFS;
  }

  const candidate = raw as Record<string, unknown>;
  const reciterId =
    typeof candidate.reciterId === 'string' && isValidReciterId(candidate.reciterId)
      ? candidate.reciterId
      : DEFAULT_AUDIO_PREFS.reciterId;
  const autoAdvance =
    typeof candidate.autoAdvance === 'boolean'
      ? candidate.autoAdvance
      : DEFAULT_AUDIO_PREFS.autoAdvance;

  return { reciterId, autoAdvance };
}

function loadAudioPrefs(): StoredAudioPrefs {
  try {
    const stored = window.localStorage.getItem(AUDIO_STORAGE_KEY);
    if (!stored) {
      return DEFAULT_AUDIO_PREFS;
    }
    return sanitizeAudioPrefs(JSON.parse(stored));
  } catch {
    return DEFAULT_AUDIO_PREFS;
  }
}

function saveAudioPrefs(prefs: StoredAudioPrefs): void {
  try {
    window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  );
}

const MEDIA_SESSION_ACTIONS: readonly MediaSessionActionName[] = [
  'play',
  'pause',
  'previoustrack',
  'nexttrack',
  'stop',
];

export interface AudioPlayerContextValue {
  status: AudioPlaybackStatus;
  currentTrack: AudioTrack | null;
  reciterId: string;
  autoAdvance: boolean;
  isActiveAyah: (surah: number, ayah: number) => boolean;
  playAyah: (input: PlayAyahInput) => void;
  togglePlayPause: () => void;
  pause: () => void;
  stop: () => void;
  nextAyah: () => void;
  prevAyah: () => void;
  setReciterId: (id: string) => void;
  setAutoAdvance: (enabled: boolean) => void;
  replaceAudioPrefs: (next: { reciterId: string; autoAdvance: boolean }) => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

export interface AudioPlayerProviderProps {
  children: ReactNode;
  createAudio?: () => AudioElementLike;
}

export function AudioPlayerProvider({ children, createAudio }: AudioPlayerProviderProps) {
  const [audioPrefs, setAudioPrefs] = useState<StoredAudioPrefs>(loadAudioPrefs);
  const [status, setStatus] = useState<AudioPlaybackStatus>('idle');
  const [currentTrack, setCurrentTrack] = useState<AudioTrack | null>(null);

  const prefsRef = useRef<StoredAudioPrefs>(audioPrefs);
  const statusRef = useRef<AudioPlaybackStatus>(status);
  const trackRef = useRef<AudioTrack | null>(currentTrack);
  const audioRef = useRef<AudioElementLike | null>(null);
  const playSeqRef = useRef<number>(0);
  const createAudioRef = useRef(createAudio);
  createAudioRef.current = createAudio;
  const mediaSessionBridge = useMemo(() => createMediaSessionBridge(), []);

  useEffect(() => {
    prefsRef.current = audioPrefs;
    saveAudioPrefs(audioPrefs);
  }, [audioPrefs]);

  const getAudio = useCallback((): AudioElementLike => {
    if (!audioRef.current) {
      audioRef.current = createAudioRef.current
        ? createAudioRef.current()
        : new Audio();
    }
    return audioRef.current;
  }, []);

  const startPlayback = useCallback((audio: AudioElementLike) => {
    const seq = ++playSeqRef.current;
    const handlePlayError = (err: unknown) => {
      if (seq !== playSeqRef.current) {
        return;
      }
      if (isAbortError(err)) {
        if (statusRef.current === 'loading' && trackRef.current !== null) {
          statusRef.current = 'paused';
          setStatus('paused');
        }
        return;
      }
      statusRef.current = 'error';
      setStatus('error');
    };

    try {
      const result = audio.play();
      if (result && typeof (result as Promise<void>).then === 'function') {
        (result as Promise<void>).then(
          () => {
            if (seq !== playSeqRef.current) {
              return;
            }
            if (statusRef.current === 'loading') {
              statusRef.current = 'playing';
              setStatus('playing');
            }
          },
          handlePlayError,
        );
      }
    } catch (err: unknown) {
      handlePlayError(err);
    }
  }, []);

  const playAyah = useCallback(
    ({ surah, ayah, totalAyahs, surahName }: PlayAyahInput) => {
      assertValidSurahNumber(surah);
      if (!Number.isInteger(totalAyahs) || totalAyahs < 1) {
        throw new RangeError(
          `Invalid totalAyahs: ${totalAyahs}. Expected an integer >= 1.`,
        );
      }
      if (!Number.isInteger(ayah) || ayah < 1 || ayah > totalAyahs) {
        throw new RangeError(
          `Invalid ayah number: ${ayah}. Expected an integer between 1 and ${totalAyahs}.`,
        );
      }

      const url = buildEveryAyahUrl(prefsRef.current.reciterId, surah, ayah);
      const nextTrack: AudioTrack = { surah, ayah, totalAyahs, surahName, url };

      trackRef.current = nextTrack;
      setCurrentTrack(nextTrack);

      statusRef.current = 'loading';
      setStatus('loading');

      const audio = getAudio();
      audio.src = url;
      audio.load();
      startPlayback(audio);
    },
    [getAudio, startPlayback],
  );

  const pause = useCallback(() => {
    if (!trackRef.current) {
      return;
    }
    playSeqRef.current += 1;
    statusRef.current = 'paused';
    setStatus('paused');
    getAudio().pause();
  }, [getAudio]);

  const stop = useCallback(() => {
    playSeqRef.current += 1;
    statusRef.current = 'idle';
    setStatus('idle');
    trackRef.current = null;
    setCurrentTrack(null);

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }

    void mediaSessionBridge.clear();
  }, [mediaSessionBridge]);

  const togglePlayPause = useCallback(() => {
    const track = trackRef.current;
    if (!track) {
      return;
    }

    if (statusRef.current === 'playing' || statusRef.current === 'loading') {
      pause();
      return;
    }

    const wasError = statusRef.current === 'error';
    statusRef.current = 'loading';
    setStatus('loading');
    const audio = getAudio();
    if (wasError) {
      audio.load();
    }
    startPlayback(audio);
  }, [getAudio, pause, startPlayback]);

  const nextAyah = useCallback(() => {
    const track = trackRef.current;
    if (!track || track.ayah >= track.totalAyahs) {
      return;
    }
    playAyah({
      surah: track.surah,
      ayah: track.ayah + 1,
      totalAyahs: track.totalAyahs,
      surahName: track.surahName,
    });
  }, [playAyah]);

  const prevAyah = useCallback(() => {
    const track = trackRef.current;
    if (!track || track.ayah <= 1) {
      return;
    }
    playAyah({
      surah: track.surah,
      ayah: track.ayah - 1,
      totalAyahs: track.totalAyahs,
      surahName: track.surahName,
    });
  }, [playAyah]);

  const setReciterId = useCallback(
    (id: string) => {
      if (!isValidReciterId(id)) {
        return;
      }

      const nextPrefs: StoredAudioPrefs = { ...prefsRef.current, reciterId: id };
      prefsRef.current = nextPrefs;
      setAudioPrefs(nextPrefs);

      const track = trackRef.current;
      const currentStatus = statusRef.current;
      if (
        track &&
        (currentStatus === 'playing' ||
          currentStatus === 'paused' ||
          currentStatus === 'loading' ||
          currentStatus === 'error')
      ) {
        const shouldAutoPlay =
          currentStatus === 'playing' || currentStatus === 'loading';
        const nextUrl = buildEveryAyahUrl(id, track.surah, track.ayah);
        const updatedTrack: AudioTrack = { ...track, url: nextUrl };

        trackRef.current = updatedTrack;
        setCurrentTrack(updatedTrack);

        const audio = getAudio();
        playSeqRef.current += 1;
        audio.src = nextUrl;
        audio.load();

        if (shouldAutoPlay) {
          statusRef.current = 'loading';
          setStatus('loading');
          startPlayback(audio);
        }
      }
    },
    [getAudio, startPlayback],
  );

  const setAutoAdvance = useCallback((enabled: boolean) => {
    const nextPrefs: StoredAudioPrefs = {
      ...prefsRef.current,
      autoAdvance: enabled,
    };
    prefsRef.current = nextPrefs;
    setAudioPrefs(nextPrefs);
  }, []);

  const replaceAudioPrefs = useCallback(
    (next: { reciterId: string; autoAdvance: boolean }) => {
      const prevReciterId = prefsRef.current.reciterId;
      const sanitized = sanitizeAudioPrefs(next);
      prefsRef.current = sanitized;
      setAudioPrefs(sanitized);

      const track = trackRef.current;
      if (track && sanitized.reciterId !== prevReciterId) {
        const nextUrl = buildEveryAyahUrl(
          sanitized.reciterId,
          track.surah,
          track.ayah,
        );
        const updatedTrack: AudioTrack = { ...track, url: nextUrl };
        trackRef.current = updatedTrack;
        setCurrentTrack(updatedTrack);
        if (audioRef.current) {
          audioRef.current.src = nextUrl;
        }
      }
    },
    [],
  );

  const isActiveAyah = useCallback(
    (surah: number, ayah: number) =>
      currentTrack !== null &&
      currentTrack.surah === surah &&
      currentTrack.ayah === ayah,
    [currentTrack],
  );

  // Attach audio element event listeners and clean up on unmount.
  useEffect(() => {
    const audio = getAudio();

    const onPlaying = () => {
      if (!trackRef.current || statusRef.current === 'idle') {
        return;
      }
      statusRef.current = 'playing';
      setStatus('playing');
    };

    const onPause = () => {
      if (
        statusRef.current !== 'idle' &&
        statusRef.current !== 'error' &&
        statusRef.current !== 'loading'
      ) {
        statusRef.current = 'paused';
        setStatus('paused');
      }
    };

    const onWaiting = () => {
      if (!trackRef.current || statusRef.current === 'idle') {
        return;
      }
      statusRef.current = 'loading';
      setStatus('loading');
    };

    const onError = () => {
      if (!trackRef.current || statusRef.current === 'idle') {
        return;
      }
      statusRef.current = 'error';
      setStatus('error');
    };

    const onEnded = () => {
      const track = trackRef.current;
      if (
        !track ||
        statusRef.current === 'idle' ||
        statusRef.current === 'error' ||
        statusRef.current === 'loading'
      ) {
        return;
      }
      if (prefsRef.current.autoAdvance && track.ayah < track.totalAyahs) {
        playAyah({
          surah: track.surah,
          ayah: track.ayah + 1,
          totalAyahs: track.totalAyahs,
          surahName: track.surahName,
        });
      } else {
        trackRef.current = null;
        setCurrentTrack(null);
        statusRef.current = 'idle';
        setStatus('idle');
      }
    };

    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('error', onError);
    audio.addEventListener('ended', onEnded);

    return () => {
      playSeqRef.current += 1;
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('error', onError);
      audio.removeEventListener('ended', onEnded);
      audio.pause();
    };
  }, [getAudio, playAyah]);

  // Sync Media Session metadata and playbackState.
  useEffect(() => {
    if (currentTrack) {
      const reciter = getReciterById(audioPrefs.reciterId);
      void mediaSessionBridge.setMetadata({
        title: `${currentTrack.surahName} (${currentTrack.surah}:${currentTrack.ayah})`,
        artist: reciter.nameEn,
        album: 'NoorSakinah',
        artwork: [{ src: './logo.png', sizes: '512x512', type: 'image/png' }],
      });
      void mediaSessionBridge.setPlaybackState(
        status === 'playing' || status === 'loading'
          ? 'playing'
          : status === 'paused'
            ? 'paused'
            : 'none',
      );
    } else {
      void mediaSessionBridge.clear();
    }
  }, [currentTrack, status, audioPrefs.reciterId, mediaSessionBridge]);

  // Register Media Session action handlers.
  useEffect(() => {
    const handlers: Partial<Record<MediaSessionActionName, () => void>> = {
      play: () => {
        if (
          trackRef.current &&
          statusRef.current !== 'playing' &&
          statusRef.current !== 'loading'
        ) {
          togglePlayPause();
        }
      },
      pause: () => pause(),
      previoustrack: () => prevAyah(),
      nexttrack: () => nextAyah(),
      stop: () => stop(),
    };

    for (const action of MEDIA_SESSION_ACTIONS) {
      void mediaSessionBridge.setActionHandler(action, handlers[action] ?? null);
    }

    return () => {
      for (const action of MEDIA_SESSION_ACTIONS) {
        void mediaSessionBridge.setActionHandler(action, null);
      }
    };
  }, [togglePlayPause, pause, prevAyah, nextAyah, stop, mediaSessionBridge]);

  const value = useMemo<AudioPlayerContextValue>(
    () => ({
      status,
      currentTrack,
      reciterId: audioPrefs.reciterId,
      autoAdvance: audioPrefs.autoAdvance,
      isActiveAyah,
      playAyah,
      togglePlayPause,
      pause,
      stop,
      nextAyah,
      prevAyah,
      setReciterId,
      setAutoAdvance,
      replaceAudioPrefs,
    }),
    [
      status,
      currentTrack,
      audioPrefs.reciterId,
      audioPrefs.autoAdvance,
      isActiveAyah,
      playAyah,
      togglePlayPause,
      pause,
      stop,
      nextAyah,
      prevAyah,
      setReciterId,
      setAutoAdvance,
      replaceAudioPrefs,
    ],
  );

  return (
    <AudioPlayerContext.Provider value={value}>
      {children}
    </AudioPlayerContext.Provider>
  );
}

export function useAudioPlayer(): AudioPlayerContextValue {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) {
    throw new Error('useAudioPlayer must be used within an AudioPlayerProvider');
  }
  return ctx;
}
