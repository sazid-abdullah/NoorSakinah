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

function getMediaSession(): MediaSession | null {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
    return null;
  }
  return navigator.mediaSession ?? null;
}

const MEDIA_SESSION_ACTIONS: readonly MediaSessionAction[] = [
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
          (err: unknown) => {
            if (seq !== playSeqRef.current) {
              return;
            }
            if (err instanceof Error && err.name === 'AbortError') {
              return;
            }
            statusRef.current = 'error';
            setStatus('error');
          },
        );
      }
    } catch (err: unknown) {
      if (seq !== playSeqRef.current) {
        return;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      statusRef.current = 'error';
      setStatus('error');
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
    }

    const mediaSession = getMediaSession();
    if (mediaSession) {
      try {
        mediaSession.metadata = null;
        mediaSession.playbackState = 'none';
      } catch {
        // Ignore Media Session errors in restricted environments.
      }
    }
  }, []);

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
          currentStatus === 'loading')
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
      statusRef.current = 'playing';
      setStatus('playing');
    };

    const onPause = () => {
      if (statusRef.current !== 'idle' && statusRef.current !== 'error') {
        statusRef.current = 'paused';
        setStatus('paused');
      }
    };

    const onWaiting = () => {
      if (trackRef.current) {
        statusRef.current = 'loading';
        setStatus('loading');
      }
    };

    const onError = () => {
      statusRef.current = 'error';
      setStatus('error');
    };

    const onEnded = () => {
      const track = trackRef.current;
      if (
        track &&
        prefsRef.current.autoAdvance &&
        track.ayah < track.totalAyahs
      ) {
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
    const mediaSession = getMediaSession();
    if (!mediaSession) {
      return;
    }

    try {
      if (currentTrack) {
        const reciter = getReciterById(audioPrefs.reciterId);
        const metaInit: MediaMetadataInit = {
          title: `${currentTrack.surahName} (${currentTrack.surah}:${currentTrack.ayah})`,
          artist: reciter.nameEn,
          album: 'NoorSakinah',
          artwork: [{ src: './logo.png', sizes: '512x512', type: 'image/png' }],
        };
        mediaSession.metadata =
          typeof MediaMetadata === 'function'
            ? new MediaMetadata(metaInit)
            : (metaInit as unknown as MediaMetadata);
        mediaSession.playbackState =
          status === 'playing' || status === 'loading'
            ? 'playing'
            : status === 'paused'
              ? 'paused'
              : 'none';
      } else {
        mediaSession.metadata = null;
        mediaSession.playbackState = 'none';
      }
    } catch {
      // Ignore Media Session errors in unsupported environments.
    }
  }, [currentTrack, status, audioPrefs.reciterId]);

  // Register Media Session action handlers.
  useEffect(() => {
    const mediaSession = getMediaSession();
    if (!mediaSession) {
      return;
    }

    const handlers: Partial<Record<MediaSessionAction, MediaSessionActionHandler>> = {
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
      try {
        mediaSession.setActionHandler(action, handlers[action] ?? null);
      } catch {
        // Ignore unsupported MediaSession actions.
      }
    }

    return () => {
      for (const action of MEDIA_SESSION_ACTIONS) {
        try {
          mediaSession.setActionHandler(action, null);
        } catch {
          // Ignore cleanup errors.
        }
      }
    };
  }, [togglePlayPause, pause, prevAyah, nextAyah, stop]);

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
