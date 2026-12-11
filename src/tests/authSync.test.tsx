import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const firebaseMocks = vi.hoisted(() => {
  const credentialMock = vi.fn((idToken: string) => ({
    providerId: 'google.com',
    idToken,
  }));
  class MockGoogleAuthProvider {
    static credential = credentialMock;
  }
  return {
    getAppsMock: vi.fn(() => []),
    getAppMock: vi.fn(() => ({ name: '[DEFAULT]' })),
    initializeAppMock: vi.fn(() => ({ name: '[DEFAULT]' })),
    getAuthMock: vi.fn(() => ({ currentUser: null })),
    getFirestoreMock: vi.fn(() => ({})),
    signInWithPopupMock: vi.fn(async () => ({})),
    signInWithRedirectMock: vi.fn(async () => {}),
    signInWithCredentialMock: vi.fn(async () => ({})),
    signOutMock: vi.fn(async () => {}),
    getRedirectResultMock: vi.fn(async () => null),
    onAuthStateChangedMock: vi.fn(() => () => {}),
    credentialMock,
    MockGoogleAuthProvider,
    socialLoginInitializeMock: vi.fn(async () => {}),
    socialLoginLoginMock: vi.fn<
      (...args: unknown[]) => Promise<{ provider: 'google'; result: { idToken?: string | null; responseType?: string } }>
    >(async () => ({
      provider: 'google',
      result: { idToken: 'mock-google-id-token', responseType: 'online' },
    })),
    socialLoginLogoutMock: vi.fn(async () => {}),
  };
});

vi.mock('firebase/app', () => ({
  getApps: firebaseMocks.getAppsMock,
  getApp: firebaseMocks.getAppMock,
  initializeApp: firebaseMocks.initializeAppMock,
}));

vi.mock('firebase/auth', () => ({
  getAuth: firebaseMocks.getAuthMock,
  GoogleAuthProvider: firebaseMocks.MockGoogleAuthProvider,
  signInWithPopup: firebaseMocks.signInWithPopupMock,
  signInWithRedirect: firebaseMocks.signInWithRedirectMock,
  signInWithCredential: firebaseMocks.signInWithCredentialMock,
  signOut: firebaseMocks.signOutMock,
  getRedirectResult: firebaseMocks.getRedirectResultMock,
  onAuthStateChanged: firebaseMocks.onAuthStateChangedMock,
}));

vi.mock('firebase/firestore/lite', () => ({
  getFirestore: firebaseMocks.getFirestoreMock,
  doc: vi.fn(),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
}));

vi.mock('@capgo/capacitor-social-login', () => ({
  SocialLogin: {
    initialize: firebaseMocks.socialLoginInitializeMock,
    login: firebaseMocks.socialLoginLoginMock,
    logout: firebaseMocks.socialLoginLogoutMock,
  },
}));

import {
  createFirebaseSyncAdapter,
  isCapacitorNativeWebView,
  isFirebaseConfigured,
  type AuthUserSummary,
  type CloudProgressPayload,
  type CloudSyncAdapter,
} from '../services/firebaseSync';
import { AuthSyncProvider, useAuthSync } from '../store/authSync';
import {
  BookmarksProvider,
  mergeReadingStates,
  useBookmarks,
  type ReadingState,
} from '../store/bookmarks';
import {
  WorshipTrackerProvider,
  useWorshipTracker,
} from '../store/worshipTracker';

interface MockAdapterController {
  adapter: CloudSyncAdapter;
  emitAuth: (user: AuthUserSummary | null) => void;
  loadProgressMock: ReturnType<typeof vi.fn>;
  saveProgressMock: ReturnType<typeof vi.fn>;
  signInMock: ReturnType<typeof vi.fn>;
  signOutMock: ReturnType<typeof vi.fn>;
  subscribeAuthMock: ReturnType<typeof vi.fn>;
}

function createMockSyncAdapter(configured = true): MockAdapterController {
  let listener: ((user: AuthUserSummary | null) => void) | null = null;
  const loadProgressMock = vi.fn<CloudSyncAdapter['loadProgress']>(async () => null);
  const saveProgressMock = vi.fn<CloudSyncAdapter['saveProgress']>(async () => {});
  const signInMock = vi.fn<CloudSyncAdapter['signInWithGoogle']>(async () => {});
  const signOutMock = vi.fn<CloudSyncAdapter['signOut']>(async () => {});
  const subscribeAuthMock = vi.fn<CloudSyncAdapter['subscribeAuth']>((cb) => {
    listener = cb;
    return () => {
      listener = null;
    };
  });

  return {
    adapter: {
      isConfigured: configured,
      subscribeAuth: subscribeAuthMock,
      signInWithGoogle: signInMock,
      signOut: signOutMock,
      loadProgress: loadProgressMock,
      saveProgress: saveProgressMock,
    },
    emitAuth: (user) => {
      listener?.(user);
    },
    loadProgressMock,
    saveProgressMock,
    signInMock,
    signOutMock,
    subscribeAuthMock,
  };
}

function useCombinedSyncHarness() {
  const authSync = useAuthSync();
  const worship = useWorshipTracker();
  const bookmarks = useBookmarks();
  return { authSync, worship, bookmarks };
}

function createWrapper(adapter?: CloudSyncAdapter) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <BookmarksProvider>
        <WorshipTrackerProvider>
          <AuthSyncProvider adapter={adapter}>{children}</AuthSyncProvider>
        </WorshipTrackerProvider>
      </BookmarksProvider>
    );
  };
}

describe('mergeReadingStates', () => {
  it('merges distinct bookmarks newest-first, resolves duplicates by savedAt, chooses newer lastRead, and sanitizes malformed entries', () => {
    const local: ReadingState = {
      bookmarks: [
        { verseKey: '1:1', surah: 1, ayah: 1, surahName: 'Al-Fatihah', savedAt: 1000 },
        { verseKey: '2:255', surah: 2, ayah: 255, surahName: 'Al-Baqarah', savedAt: 3000 },
      ],
      hadithBookmarks: [
        {
          hadithKey: 'bukhari:1',
          collectionId: 'bukhari',
          sectionNumber: 1,
          hadithNumber: 1,
          excerpt: 'Old local excerpt',
          savedAt: 1000,
        },
        {
          hadithKey: 'muslim:5',
          collectionId: 'muslim',
          sectionNumber: 1,
          hadithNumber: 5,
          excerpt: 'Local Muslim hadith',
          savedAt: 3500,
        },
      ],
      lastRead: { surah: 1, ayah: 2, surahName: 'Al-Fatihah', updatedAt: 1500 },
    };

    const remote = {
      bookmarks: [
        { verseKey: '1:1', surah: 1, ayah: 1, surahName: 'Al-Fatihah', savedAt: 5000 },
        { verseKey: '112:1', surah: 112, ayah: 1, surahName: 'Al-Ikhlas', savedAt: 2000 },
        { verseKey: '999:1', surah: 999, ayah: 1, surahName: 'Invalid', savedAt: 9999 },
      ],
      hadithBookmarks: [
        {
          hadithKey: 'bukhari:1',
          collectionId: 'bukhari',
          sectionNumber: 1,
          hadithNumber: 1,
          excerpt: 'Newer remote excerpt',
          savedAt: 6000,
        },
        {
          hadithKey: 'nawawi:2',
          collectionId: 'nawawi',
          sectionNumber: 1,
          hadithNumber: 2,
          excerpt: 'Nawawi hadith',
          savedAt: 2500,
        },
        {
          hadithKey: 'invalid:1',
          collectionId: 'unknown',
          sectionNumber: 1,
          hadithNumber: 1,
          excerpt: 'Invalid collection',
          savedAt: 9999,
        },
      ],
      lastRead: { surah: 2, ayah: 10, surahName: 'Al-Baqarah', updatedAt: 4000 },
    } as unknown as ReadingState;

    const merged = mergeReadingStates(local, remote);

    expect(merged.bookmarks.map((b) => b.verseKey)).toEqual(['1:1', '2:255', '112:1']);
    expect(merged.bookmarks[0]?.savedAt).toBe(5000);
    expect(merged.hadithBookmarks.map((b) => b.hadithKey)).toEqual([
      'bukhari:1',
      'muslim:5',
      'nawawi:2',
    ]);
    expect(merged.hadithBookmarks[0]?.excerpt).toBe('Newer remote excerpt');
    expect(merged.hadithBookmarks[0]?.savedAt).toBe(6000);
    expect(merged.lastRead).toEqual({
      surah: 2,
      ayah: 10,
      surahName: 'Al-Baqarah',
      updatedAt: 4000,
    });
  });

  it('tolerates legacy ReadingState payloads missing hadithBookmarks', () => {
    const legacyLocal = {
      bookmarks: [
        { verseKey: '1:1', surah: 1, ayah: 1, surahName: 'Al-Fatihah', savedAt: 1000 },
      ],
      lastRead: null,
    } as unknown as ReadingState;

    const legacyRemote = {
      bookmarks: [],
      lastRead: null,
    } as unknown as ReadingState;

    const merged = mergeReadingStates(legacyLocal, legacyRemote);
    expect(merged.hadithBookmarks).toEqual([]);
    expect(merged.bookmarks).toHaveLength(1);
  });
});

describe('firebaseSync config & unconfigured adapter', () => {
  it('isFirebaseConfigured returns false when env vars are missing and true when required vars are present', () => {
    expect(isFirebaseConfigured({})).toBe(false);
    expect(
      isFirebaseConfigured({
        VITE_FIREBASE_API_KEY: 'key',
        VITE_FIREBASE_AUTH_DOMAIN: 'app.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'proj',
      }),
    ).toBe(false);
    expect(
      isFirebaseConfigured({
        VITE_FIREBASE_API_KEY: 'key',
        VITE_FIREBASE_AUTH_DOMAIN: 'app.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'proj',
        VITE_FIREBASE_APP_ID: '1:123:web:abc',
      }),
    ).toBe(true);
  });

  it('createFirebaseSyncAdapter returns safe no-op adapter when unconfigured', async () => {
    const adapter = createFirebaseSyncAdapter({});
    expect(adapter.isConfigured).toBe(false);
    const unsub = adapter.subscribeAuth(() => {});
    expect(typeof unsub).toBe('function');
    unsub();
    await expect(adapter.loadProgress('u1')).resolves.toBeNull();
    await expect(adapter.signInWithGoogle()).resolves.toBeUndefined();
    await expect(adapter.signOut()).resolves.toBeUndefined();
  });

  it('isCapacitorNativeWebView detects Capacitor native runtime safely', () => {
    expect(isCapacitorNativeWebView()).toBe(false);
    expect(
      isCapacitorNativeWebView({
        Capacitor: { isNativePlatform: () => false },
      } as unknown as Window),
    ).toBe(false);
    expect(
      isCapacitorNativeWebView({
        Capacitor: { isNativePlatform: () => true },
      } as unknown as Window),
    ).toBe(true);
  });
});

describe('firebaseSync native Google Credential Manager & web auth flows', () => {
  const baseEnv = {
    VITE_FIREBASE_API_KEY: 'key',
    VITE_FIREBASE_AUTH_DOMAIN: 'app.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: 'proj',
    VITE_FIREBASE_APP_ID: '1:123:web:abc',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    firebaseMocks.socialLoginLoginMock.mockResolvedValue({
      provider: 'google',
      result: { idToken: 'mock-google-id-token', responseType: 'online' },
    });
    firebaseMocks.socialLoginLogoutMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    delete (window as Window & { Capacitor?: unknown }).Capacitor;
  });

  it('uses SocialLogin + signInWithCredential on Capacitor native and initializes SocialLogin only once', async () => {
    (window as Window & { Capacitor?: { isNativePlatform: () => boolean } }).Capacitor = {
      isNativePlatform: () => true,
    };

    const adapter = createFirebaseSyncAdapter({
      ...baseEnv,
      VITE_GOOGLE_WEB_CLIENT_ID: 'web-client-123.apps.googleusercontent.com',
    });

    await adapter.signInWithGoogle();
    await adapter.signInWithGoogle();

    expect(firebaseMocks.socialLoginInitializeMock).toHaveBeenCalledTimes(1);
    expect(firebaseMocks.socialLoginInitializeMock).toHaveBeenCalledWith({
      google: {
        webClientId: 'web-client-123.apps.googleusercontent.com',
        mode: 'online',
      },
    });
    expect(firebaseMocks.socialLoginLoginMock).toHaveBeenCalledTimes(2);
    expect(firebaseMocks.socialLoginLoginMock).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        scopes: ['email', 'profile'],
      },
    });
    expect(firebaseMocks.credentialMock).toHaveBeenCalledWith('mock-google-id-token');
    expect(firebaseMocks.signInWithCredentialMock).toHaveBeenCalledTimes(2);
    expect(firebaseMocks.signInWithRedirectMock).not.toHaveBeenCalled();
    expect(firebaseMocks.signInWithPopupMock).not.toHaveBeenCalled();
  });

  it('throws a clear user-visible error on native when VITE_GOOGLE_WEB_CLIENT_ID is missing', async () => {
    (window as Window & { Capacitor?: { isNativePlatform: () => boolean } }).Capacitor = {
      isNativePlatform: () => true,
    };

    const adapter = createFirebaseSyncAdapter(baseEnv);

    await expect(adapter.signInWithGoogle()).rejects.toThrow(
      'Google Sign-In on Android requires VITE_GOOGLE_WEB_CLIENT_ID to be configured.',
    );
    expect(firebaseMocks.socialLoginInitializeMock).not.toHaveBeenCalled();
    expect(firebaseMocks.signInWithRedirectMock).not.toHaveBeenCalled();
    expect(firebaseMocks.signInWithCredentialMock).not.toHaveBeenCalled();
  });

  it('throws a clear user-visible error on native when SocialLogin returns no idToken', async () => {
    (window as Window & { Capacitor?: { isNativePlatform: () => boolean } }).Capacitor = {
      isNativePlatform: () => true,
    };
    firebaseMocks.socialLoginLoginMock.mockResolvedValueOnce({
      provider: 'google',
      result: { idToken: null, responseType: 'online' },
    });

    const adapter = createFirebaseSyncAdapter({
      ...baseEnv,
      VITE_GOOGLE_WEB_CLIENT_ID: 'web-client-123.apps.googleusercontent.com',
    });

    await expect(adapter.signInWithGoogle()).rejects.toThrow(
      'Google Sign-In did not return an ID token.',
    );
    expect(firebaseMocks.signInWithCredentialMock).not.toHaveBeenCalled();
  });

  it('keeps web signInWithPopup unchanged when not running on Capacitor native', async () => {
    const adapter = createFirebaseSyncAdapter(baseEnv);

    await adapter.signInWithGoogle();

    expect(firebaseMocks.signInWithPopupMock).toHaveBeenCalledTimes(1);
    expect(firebaseMocks.socialLoginInitializeMock).not.toHaveBeenCalled();
    expect(firebaseMocks.socialLoginLoginMock).not.toHaveBeenCalled();
    expect(firebaseMocks.signInWithRedirectMock).not.toHaveBeenCalled();
  });

  it('signs out of Firebase and safely attempts SocialLogin.logout on native without throwing if logout fails', async () => {
    (window as Window & { Capacitor?: { isNativePlatform: () => boolean } }).Capacitor = {
      isNativePlatform: () => true,
    };
    firebaseMocks.socialLoginLogoutMock.mockRejectedValueOnce(
      new Error('Native logout failed'),
    );

    const adapter = createFirebaseSyncAdapter({
      ...baseEnv,
      VITE_GOOGLE_WEB_CLIENT_ID: 'web-client-123.apps.googleusercontent.com',
    });

    await expect(adapter.signOut()).resolves.toBeUndefined();
    expect(firebaseMocks.signOutMock).toHaveBeenCalledTimes(1);
    expect(firebaseMocks.socialLoginLogoutMock).toHaveBeenCalledWith({
      provider: 'google',
    });
  });
});

describe('AuthSyncProvider', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('stays unconfigured without calling subscribeAuth when adapter is unconfigured', () => {
    const mock = createMockSyncAdapter(false);
    const { result } = renderHook(() => useAuthSync(), {
      wrapper: createWrapper(mock.adapter),
    });

    expect(result.current.isConfigured).toBe(false);
    expect(result.current.syncStatus).toBe('unconfigured');
    expect(result.current.user).toBeNull();
    expect(mock.subscribeAuthMock).not.toHaveBeenCalled();
  });

  it('merges remote progress with local Salat & Bookmarks on sign-in and pushes merged snapshot', async () => {
    const mock = createMockSyncAdapter(true);
    mock.loadProgressMock.mockResolvedValue({
      worship: {
        dailyAyahGoal: 20,
        days: {
          '2026-11-27': {
            date: '2026-11-27',
            prayers: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },
            ayahsRead: 12,
            studyMinutes: 20,
            updatedAt: 2000,
          },
        },
      },
      reading: {
        bookmarks: [
          { verseKey: '112:1', surah: 112, ayah: 1, surahName: 'Al-Ikhlas', savedAt: 5000 },
        ],
        hadithBookmarks: [],
        lastRead: { surah: 112, ayah: 1, surahName: 'Al-Ikhlas', updatedAt: 5000 },
      },
      syncedAt: 5000,
    });

    const { result } = renderHook(() => useCombinedSyncHarness(), {
      wrapper: createWrapper(mock.adapter),
    });

    // Seed local data before sign-in
    act(() => {
      result.current.worship.toggleSalat('fajr');
      result.current.bookmarks.toggleBookmark({
        verseKey: '1:1',
        surah: 1,
        ayah: 1,
        surahName: 'Al-Fatihah',
      });
    });

    await act(async () => {
      mock.emitAuth({ uid: 'user-1', email: 'a@example.com', displayName: 'Amina' });
      await Promise.resolve();
    });

    expect(result.current.authSync.syncStatus).toBe('synced');
    expect(result.current.authSync.user?.uid).toBe('user-1');
    expect(result.current.authSync.lastSyncedAt).not.toBeNull();

    // Both local and remote data preserved after merge
    expect(result.current.worship.todayRecord.prayers.fajr).toBe(true);
    expect(result.current.worship.getDayRecord('2026-11-27').ayahsRead).toBe(12);
    expect(result.current.bookmarks.bookmarks.map((b) => b.verseKey)).toEqual([
      '1:1',
      '112:1',
    ]);
    expect(mock.saveProgressMock).toHaveBeenCalledTimes(1);
  });

  it('debounces saveProgress on local toggleSalat while signed in', async () => {
    vi.useFakeTimers();
    const mock = createMockSyncAdapter(true);

    const { result } = renderHook(() => useCombinedSyncHarness(), {
      wrapper: createWrapper(mock.adapter),
    });

    await act(async () => {
      mock.emitAuth({ uid: 'user-1', email: null, displayName: 'Amina' });
      await Promise.resolve();
    });

    expect(mock.saveProgressMock).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.worship.toggleSalat('dhuhr');
    });

    expect(mock.saveProgressMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(650);
    });

    expect(mock.saveProgressMock).toHaveBeenCalledTimes(2);
    expect(result.current.authSync.syncStatus).toBe('synced');
  });

  it('cancels in-flight sync on sign-out, clears user & lastSyncedAt, and keeps local data intact', async () => {
    let resolveLoad!: (val: Partial<CloudProgressPayload> | null) => void;
    const mock = createMockSyncAdapter(true);
    mock.loadProgressMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLoad = resolve;
        }),
    );

    const { result } = renderHook(() => useCombinedSyncHarness(), {
      wrapper: createWrapper(mock.adapter),
    });

    act(() => {
      result.current.worship.toggleSalat('fajr');
    });

    act(() => {
      mock.emitAuth({ uid: 'user-1', email: null, displayName: 'Amina' });
    });

    expect(result.current.authSync.syncStatus).toBe('syncing');

    // Sign out before loadProgress resolves
    act(() => {
      mock.emitAuth(null);
    });

    expect(result.current.authSync.user).toBeNull();
    expect(result.current.authSync.lastSyncedAt).toBeNull();
    expect(result.current.authSync.syncStatus).toBe('local');

    // Resolving stale loadProgress must not overwrite or push
    await act(async () => {
      resolveLoad({
        reading: {
          bookmarks: [
            { verseKey: '114:1', surah: 114, ayah: 1, surahName: 'An-Nas', savedAt: 9999 },
          ],
          hadithBookmarks: [],
          lastRead: null,
        },
      });
      await Promise.resolve();
    });

    expect(mock.saveProgressMock).not.toHaveBeenCalled();
    expect(result.current.worship.todayRecord.prayers.fajr).toBe(true);
    expect(result.current.bookmarks.bookmarks).toEqual([]);
  });

  it('transitions cleanly to error on remote failure and recovers via syncNow()', async () => {
    const mock = createMockSyncAdapter(true);
    mock.loadProgressMock.mockRejectedValueOnce(new Error('Network offline'));

    const { result } = renderHook(() => useCombinedSyncHarness(), {
      wrapper: createWrapper(mock.adapter),
    });

    await act(async () => {
      mock.emitAuth({ uid: 'user-1', email: null, displayName: 'Amina' });
      await Promise.resolve();
    });

    expect(result.current.authSync.syncStatus).toBe('error');
    expect(result.current.authSync.errorMessage).toBe('Network offline');

    mock.loadProgressMock.mockResolvedValueOnce(null);
    await act(async () => {
      await result.current.authSync.syncNow();
    });

    expect(result.current.authSync.syncStatus).toBe('synced');
    expect(result.current.authSync.errorMessage).toBeNull();
  });

  it('throws a clear error when useAuthSync is called outside AuthSyncProvider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useAuthSync())).toThrow(
      'useAuthSync must be used within an AuthSyncProvider',
    );
    spy.mockRestore();
  });

  it('preserves and auto-saves local toggleSalat made while initial saveProgress is in flight', async () => {
    vi.useFakeTimers();
    let resolveInitialSave!: () => void;
    const mock = createMockSyncAdapter(true);
    mock.saveProgressMock.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveInitialSave = resolve;
        }),
    );

    const { result } = renderHook(() => useCombinedSyncHarness(), {
      wrapper: createWrapper(mock.adapter),
    });

    await act(async () => {
      mock.emitAuth({ uid: 'user-1', email: null, displayName: 'Amina' });
      await Promise.resolve();
    });

    expect(mock.saveProgressMock).toHaveBeenCalledTimes(1);

    // Modify local Salat state while initial saveProgress is still pending
    act(() => {
      result.current.worship.toggleSalat('dhuhr');
    });

    await act(async () => {
      resolveInitialSave();
      await Promise.resolve();
    });

    expect(result.current.authSync.syncStatus).toBe('synced');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(650);
    });

    expect(mock.saveProgressMock).toHaveBeenCalledTimes(2);
    const secondPayload = mock.saveProgressMock.mock.calls[1]?.[1] as CloudProgressPayload;
    const todayKey = result.current.worship.todayKey;
    expect(secondPayload.worship.days[todayKey]?.prayers.dhuhr).toBe(true);
  });
});
