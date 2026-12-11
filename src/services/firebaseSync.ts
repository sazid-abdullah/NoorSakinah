import type { FirebaseOptions } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore/lite';
import type { ReadingState } from '../store/bookmarks';
import type { WorshipState } from '../store/worshipTracker';

export interface AuthUserSummary {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface CloudProgressPayload {
  worship: WorshipState;
  reading: ReadingState;
  syncedAt: number;
}

export interface CloudSyncAdapter {
  readonly isConfigured: boolean;
  subscribeAuth: (listener: (user: AuthUserSummary | null) => void) => () => void;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  loadProgress: (uid: string) => Promise<Partial<CloudProgressPayload> | null>;
  saveProgress: (uid: string, payload: CloudProgressPayload) => Promise<void>;
}

export type FirebaseEnvInput = Record<string, string | boolean | undefined>;

function readEnvString(env: FirebaseEnvInput, key: string): string {
  const value = env[key];
  return typeof value === 'string' ? value.trim() : '';
}

function extractFirebaseConfig(env: FirebaseEnvInput): FirebaseOptions | null {
  const apiKey = readEnvString(env, 'VITE_FIREBASE_API_KEY');
  const authDomain = readEnvString(env, 'VITE_FIREBASE_AUTH_DOMAIN');
  const projectId = readEnvString(env, 'VITE_FIREBASE_PROJECT_ID');
  const appId = readEnvString(env, 'VITE_FIREBASE_APP_ID');

  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }

  const storageBucket = readEnvString(env, 'VITE_FIREBASE_STORAGE_BUCKET');
  const messagingSenderId = readEnvString(env, 'VITE_FIREBASE_MESSAGING_SENDER_ID');

  const config: FirebaseOptions = {
    apiKey,
    authDomain,
    projectId,
    appId,
  };
  if (storageBucket) {
    config.storageBucket = storageBucket;
  }
  if (messagingSenderId) {
    config.messagingSenderId = messagingSenderId;
  }
  return config;
}

function getDefaultViteEnv(): FirebaseEnvInput {
  return (import.meta as ImportMeta & { env?: FirebaseEnvInput }).env ?? {};
}

/**
 * Returns true when all required public VITE_FIREBASE_* environment variables are present.
 */
export function isFirebaseConfigured(
  env: FirebaseEnvInput = getDefaultViteEnv(),
): boolean {
  return extractFirebaseConfig(env) !== null;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function createNoopAdapter(): CloudSyncAdapter {
  return {
    isConfigured: false,
    subscribeAuth: () => () => {},
    signInWithGoogle: async () => {},
    signOut: async () => {},
    loadProgress: async () => null,
    saveProgress: async () => {},
  };
}

/**
 * Returns true when running inside a Capacitor native WebView shell.
 */
export function isCapacitorNativeWebView(
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined,
): boolean {
  return (
    (
      win as
        | (Window & { Capacitor?: { isNativePlatform?: () => boolean } })
        | undefined
    )?.Capacitor?.isNativePlatform?.() === true
  );
}

interface FirebaseRuntime {
  auth: Auth;
  db: Firestore;
  authMod: typeof import('firebase/auth');
  firestoreMod: typeof import('firebase/firestore/lite');
}

/**
 * Creates a Firebase Auth + Firestore adapter when configured via VITE_FIREBASE_* env vars,
 * or a safe no-op adapter with `isConfigured: false` when unconfigured.
 * Firebase SDK modules are dynamically imported only when configured.
 */
export function createFirebaseSyncAdapter(
  env: FirebaseEnvInput = getDefaultViteEnv(),
): CloudSyncAdapter {
  const config = extractFirebaseConfig(env);
  if (!config) {
    return createNoopAdapter();
  }

  let runtimePromise: Promise<FirebaseRuntime> | null = null;
  let socialLoginInitPromise: Promise<
    typeof import('@capgo/capacitor-social-login')
  > | null = null;
  let redirectChecked = false;

  const ensureNativeGoogleLogin = (): Promise<
    typeof import('@capgo/capacitor-social-login')
  > => {
    const googleWebClientId = readEnvString(env, 'VITE_GOOGLE_WEB_CLIENT_ID');
    if (!googleWebClientId) {
      return Promise.reject(
        new Error(
          'Google Sign-In on Android requires VITE_GOOGLE_WEB_CLIENT_ID to be configured.',
        ),
      );
    }
    if (!socialLoginInitPromise) {
      socialLoginInitPromise = (async () => {
        const mod = await import('@capgo/capacitor-social-login');
        await mod.SocialLogin.initialize({
          google: {
            webClientId: googleWebClientId,
            mode: 'online',
          },
        });
        return mod;
      })().catch((err: unknown) => {
        socialLoginInitPromise = null;
        throw err;
      });
    }
    return socialLoginInitPromise;
  };

  const loadFirebaseRuntime = (): Promise<FirebaseRuntime> => {
    if (!runtimePromise) {
      runtimePromise = (async () => {
        const [appMod, authMod, firestoreMod] = await Promise.all([
          import('firebase/app'),
          import('firebase/auth'),
          import('firebase/firestore/lite'),
        ]);
        const app =
          appMod.getApps().length > 0
            ? appMod.getApp()
            : appMod.initializeApp(config);
        const auth = authMod.getAuth(app);
        const db = firestoreMod.getFirestore(app);
        return { auth, db, authMod, firestoreMod };
      })().catch((err: unknown) => {
        runtimePromise = null;
        throw err;
      });
    }
    return runtimePromise;
  };

  return {
    isConfigured: true,

    subscribeAuth(listener) {
      let disposed = false;
      let innerUnsubscribe: (() => void) | null = null;

      void loadFirebaseRuntime()
        .then(({ auth, authMod }) => {
          if (disposed) {
            return;
          }
          if (!redirectChecked && !isCapacitorNativeWebView()) {
            redirectChecked = true;
            void authMod.getRedirectResult(auth).catch(() => {});
          }
          if (disposed) {
            return;
          }
          innerUnsubscribe = authMod.onAuthStateChanged(auth, (firebaseUser) => {
            if (disposed) {
              return;
            }
            if (!firebaseUser) {
              listener(null);
              return;
            }
            listener({
              uid: firebaseUser.uid,
              email: firebaseUser.email ?? null,
              displayName: firebaseUser.displayName ?? null,
            });
          });
        })
        .catch(() => {
          // Keep local-only behavior if lazy Firebase initialization fails.
        });

      return () => {
        disposed = true;
        if (innerUnsubscribe) {
          innerUnsubscribe();
          innerUnsubscribe = null;
        }
      };
    },

    async signInWithGoogle() {
      const { auth, authMod } = await loadFirebaseRuntime();
      if (isCapacitorNativeWebView()) {
        const { SocialLogin } = await ensureNativeGoogleLogin();
        const loginResponse = await SocialLogin.login({
          provider: 'google',
          options: {
            scopes: ['email', 'profile'],
          },
        });
        const result = loginResponse?.result;
        const idToken =
          result && 'idToken' in result && typeof result.idToken === 'string'
            ? result.idToken.trim()
            : '';
        if (!idToken) {
          throw new Error('Google Sign-In did not return an ID token.');
        }
        const credential = authMod.GoogleAuthProvider.credential(idToken);
        await authMod.signInWithCredential(auth, credential);
        return;
      }
      const provider = new authMod.GoogleAuthProvider();
      await authMod.signInWithPopup(auth, provider);
    },

    async signOut() {
      const { auth, authMod } = await loadFirebaseRuntime();
      await authMod.signOut(auth);
      if (isCapacitorNativeWebView()) {
        try {
          const { SocialLogin } = await import('@capgo/capacitor-social-login');
          await SocialLogin.logout({ provider: 'google' });
        } catch {
          // Ignore native logout failures so Firebase sign-out always completes cleanly.
        }
      }
    },

    async loadProgress(uid: string) {
      const { db, firestoreMod } = await loadFirebaseRuntime();
      const ref = firestoreMod.doc(db, 'users', uid, 'noorSakinah', 'progress');
      const snap = await firestoreMod.getDoc(ref);
      if (!snap.exists()) {
        return null;
      }
      return snap.data() as Partial<CloudProgressPayload>;
    },

    async saveProgress(uid: string, payload: CloudProgressPayload) {
      const { db, firestoreMod } = await loadFirebaseRuntime();
      const ref = firestoreMod.doc(db, 'users', uid, 'noorSakinah', 'progress');
      await firestoreMod.setDoc(ref, stripUndefined(payload), { merge: true });
    },
  };
}
