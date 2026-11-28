import { getApp, getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getFirestore,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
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
 * Creates a Firebase Auth + Firestore adapter when configured via VITE_FIREBASE_* env vars,
 * or a safe no-op adapter with `isConfigured: false` when unconfigured.
 */
export function createFirebaseSyncAdapter(
  env: FirebaseEnvInput = getDefaultViteEnv(),
): CloudSyncAdapter {
  const config = extractFirebaseConfig(env);
  if (!config) {
    return createNoopAdapter();
  }

  let authInstance: Auth | null = null;
  let dbInstance: Firestore | null = null;

  try {
    const app = getApps().length > 0 ? getApp() : initializeApp(config);
    authInstance = getAuth(app);
    dbInstance = getFirestore(app);
  } catch {
    return createNoopAdapter();
  }

  const auth = authInstance;
  const db = dbInstance;

  return {
    isConfigured: true,

    subscribeAuth(listener) {
      return onAuthStateChanged(auth, (firebaseUser) => {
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
    },

    async signInWithGoogle() {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    },

    async signOut() {
      await firebaseSignOut(auth);
    },

    async loadProgress(uid: string) {
      const ref = doc(db, 'users', uid, 'noorSakinah', 'progress');
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        return null;
      }
      return snap.data() as Partial<CloudProgressPayload>;
    },

    async saveProgress(uid: string, payload: CloudProgressPayload) {
      const ref = doc(db, 'users', uid, 'noorSakinah', 'progress');
      await setDoc(ref, stripUndefined(payload), { merge: true });
    },
  };
}
