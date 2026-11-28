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
  createFirebaseSyncAdapter,
  type AuthUserSummary,
  type CloudSyncAdapter,
} from '../services/firebaseSync';
import { mergeReadingStates, useBookmarks, type ReadingState } from './bookmarks';
import { mergeWorshipStates, useWorshipTracker, type WorshipState } from './worshipTracker';

export type SyncStatus = 'unconfigured' | 'local' | 'syncing' | 'synced' | 'error';

const AUTO_SAVE_DEBOUNCE_MS = 600;

export interface AuthSyncContextValue {
  isConfigured: boolean;
  user: AuthUserSummary | null;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  errorMessage: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
}

const AuthSyncContext = createContext<AuthSyncContextValue | null>(null);

export interface AuthSyncProviderProps {
  children: ReactNode;
  adapter?: CloudSyncAdapter;
}

export function AuthSyncProvider({ children, adapter }: AuthSyncProviderProps) {
  const activeAdapter = useMemo(
    () => adapter ?? createFirebaseSyncAdapter(),
    [adapter],
  );

  const { state: worshipState, replaceState: replaceWorshipState } = useWorshipTracker();
  const { state: readingState, replaceState: replaceReadingState } = useBookmarks();

  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    activeAdapter.isConfigured ? 'local' : 'unconfigured',
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [initialMergeDoneUid, setInitialMergeDoneUid] = useState<string | null>(null);

  const worshipRef = useRef<WorshipState>(worshipState);
  worshipRef.current = worshipState;
  const readingRef = useRef<ReadingState>(readingState);
  readingRef.current = readingState;

  const replaceWorshipRef = useRef(replaceWorshipState);
  replaceWorshipRef.current = replaceWorshipState;
  const replaceReadingRef = useRef(replaceReadingState);
  replaceReadingRef.current = replaceReadingState;

  const activeUidRef = useRef<string | null>(null);
  const initialMergeDoneUidRef = useRef<string | null>(null);
  const syncSeqRef = useRef<number>(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPushedSnapshotRef = useRef<string | null>(null);

  const clearPendingDebounce = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const performSync = useCallback(
    async (uid: string) => {
      const seq = ++syncSeqRef.current;
      setSyncStatus('syncing');
      setErrorMessage(null);

      try {
        const remote = await activeAdapter.loadProgress(uid);
        if (seq !== syncSeqRef.current || activeUidRef.current !== uid) {
          return;
        }

        const mergedWorship = remote?.worship
          ? mergeWorshipStates(worshipRef.current, remote.worship)
          : worshipRef.current;
        const mergedReading = remote?.reading
          ? mergeReadingStates(readingRef.current, remote.reading)
          : readingRef.current;

        const snapshotJson = JSON.stringify({
          worship: mergedWorship,
          reading: mergedReading,
        });
        lastPushedSnapshotRef.current = snapshotJson;

        replaceWorshipRef.current(mergedWorship);
        replaceReadingRef.current(mergedReading);

        const syncedAt = Date.now();
        await activeAdapter.saveProgress(uid, {
          worship: mergedWorship,
          reading: mergedReading,
          syncedAt,
        });

        if (seq !== syncSeqRef.current || activeUidRef.current !== uid) {
          return;
        }

        initialMergeDoneUidRef.current = uid;
        setInitialMergeDoneUid(uid);
        setLastSyncedAt(syncedAt);
        setSyncStatus('synced');
      } catch (err: unknown) {
        if (seq !== syncSeqRef.current || activeUidRef.current !== uid) {
          return;
        }
        setSyncStatus('error');
        setErrorMessage(err instanceof Error ? err.message : 'Sync failed');
      }
    },
    [activeAdapter],
  );

  useEffect(() => {
    if (!activeAdapter.isConfigured) {
      clearPendingDebounce();
      activeUidRef.current = null;
      initialMergeDoneUidRef.current = null;
      syncSeqRef.current += 1;
      setUser(null);
      setInitialMergeDoneUid(null);
      setLastSyncedAt(null);
      setErrorMessage(null);
      setSyncStatus('unconfigured');
      return;
    }

    setSyncStatus('local');

    const unsubscribe = activeAdapter.subscribeAuth((nextUser) => {
      clearPendingDebounce();

      if (!nextUser) {
        syncSeqRef.current += 1;
        activeUidRef.current = null;
        initialMergeDoneUidRef.current = null;
        lastPushedSnapshotRef.current = null;
        setUser(null);
        setInitialMergeDoneUid(null);
        setLastSyncedAt(null);
        setErrorMessage(null);
        setSyncStatus('local');
        return;
      }

      if (nextUser.uid !== activeUidRef.current) {
        activeUidRef.current = nextUser.uid;
        initialMergeDoneUidRef.current = null;
        lastPushedSnapshotRef.current = null;
        setUser(nextUser);
        setInitialMergeDoneUid(null);
        setLastSyncedAt(null);
        setErrorMessage(null);
        void performSync(nextUser.uid);
      } else {
        setUser(nextUser);
      }
    });

    return () => {
      clearPendingDebounce();
      syncSeqRef.current += 1;
      unsubscribe();
    };
  }, [activeAdapter, clearPendingDebounce, performSync]);

  // Debounced auto-save on local changes while signed in and initial merge is complete.
  useEffect(() => {
    if (!activeAdapter.isConfigured || !user) {
      return;
    }
    const uid = user.uid;
    if (initialMergeDoneUid !== uid || initialMergeDoneUidRef.current !== uid) {
      return;
    }

    const snapshotJson = JSON.stringify({
      worship: worshipState,
      reading: readingState,
    });
    if (snapshotJson === lastPushedSnapshotRef.current) {
      return;
    }

    clearPendingDebounce();
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      if (activeUidRef.current !== uid || initialMergeDoneUidRef.current !== uid) {
        return;
      }

      const seq = ++syncSeqRef.current;
      const syncedAt = Date.now();
      const payload = {
        worship: worshipRef.current,
        reading: readingRef.current,
        syncedAt,
      };
      const pushedJson = JSON.stringify({
        worship: payload.worship,
        reading: payload.reading,
      });

      setSyncStatus('syncing');
      activeAdapter
        .saveProgress(uid, payload)
        .then(() => {
          if (seq !== syncSeqRef.current || activeUidRef.current !== uid) {
            return;
          }
          lastPushedSnapshotRef.current = pushedJson;
          setLastSyncedAt(syncedAt);
          setErrorMessage(null);
          setSyncStatus('synced');
        })
        .catch((err: unknown) => {
          if (seq !== syncSeqRef.current || activeUidRef.current !== uid) {
            return;
          }
          setSyncStatus('error');
          setErrorMessage(err instanceof Error ? err.message : 'Sync failed');
        });
    }, AUTO_SAVE_DEBOUNCE_MS);

    return () => {
      clearPendingDebounce();
    };
  }, [activeAdapter, user, initialMergeDoneUid, worshipState, readingState, clearPendingDebounce]);

  const signIn = useCallback(async () => {
    if (!activeAdapter.isConfigured) {
      return;
    }
    setErrorMessage(null);
    try {
      await activeAdapter.signInWithGoogle();
    } catch (err: unknown) {
      setSyncStatus('error');
      setErrorMessage(err instanceof Error ? err.message : 'Sign-in failed');
    }
  }, [activeAdapter]);

  const signOut = useCallback(async () => {
    if (!activeAdapter.isConfigured) {
      return;
    }
    clearPendingDebounce();
    setErrorMessage(null);
    try {
      await activeAdapter.signOut();
    } catch (err: unknown) {
      setSyncStatus('error');
      setErrorMessage(err instanceof Error ? err.message : 'Sign-out failed');
    }
  }, [activeAdapter, clearPendingDebounce]);

  const syncNow = useCallback(async () => {
    if (!activeAdapter.isConfigured || !activeUidRef.current) {
      return;
    }
    clearPendingDebounce();
    await performSync(activeUidRef.current);
  }, [activeAdapter, clearPendingDebounce, performSync]);

  const value = useMemo<AuthSyncContextValue>(
    () => ({
      isConfigured: activeAdapter.isConfigured,
      user,
      syncStatus,
      lastSyncedAt,
      errorMessage,
      signIn,
      signOut,
      syncNow,
    }),
    [
      activeAdapter.isConfigured,
      user,
      syncStatus,
      lastSyncedAt,
      errorMessage,
      signIn,
      signOut,
      syncNow,
    ],
  );

  return (
    <AuthSyncContext.Provider value={value}>
      {children}
    </AuthSyncContext.Provider>
  );
}

export function useAuthSync(): AuthSyncContextValue {
  const ctx = useContext(AuthSyncContext);
  if (!ctx) {
    throw new Error('useAuthSync must be used within an AuthSyncProvider');
  }
  return ctx;
}
