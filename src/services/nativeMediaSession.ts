import type {
  ActionHandler,
  MediaImage,
  MediaSessionAction as NativeMediaSessionAction,
  MediaSessionPlaybackState,
  MediaSessionPlugin,
  MetadataOptions,
} from '@capgo/capacitor-media-session';
import { isCapacitorNativeWebView } from './firebaseSync';

export type MediaSessionActionName =
  | 'play'
  | 'pause'
  | 'previoustrack'
  | 'nexttrack'
  | 'stop';

export interface MediaSessionMetadataInput {
  title?: string;
  artist?: string;
  album?: string;
  artwork?: MediaImage[];
}

export interface MediaSessionBridge {
  setMetadata: (metadata: MediaSessionMetadataInput | null) => Promise<void>;
  setPlaybackState: (state: MediaSessionPlaybackState) => Promise<void>;
  setActionHandler: (
    action: MediaSessionActionName,
    handler: (() => void) | null,
  ) => Promise<void>;
  clear: () => Promise<void>;
}

export interface CreateMediaSessionBridgeOptions {
  isNative?: () => boolean;
  loadNativePlugin?: () => Promise<MediaSessionPlugin>;
  getNavigatorMediaSession?: () => MediaSession | null;
}

function defaultGetNavigatorMediaSession(): MediaSession | null {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
    return null;
  }
  return navigator.mediaSession ?? null;
}

async function defaultLoadNativePlugin(): Promise<MediaSessionPlugin> {
  const mod = await import('@capgo/capacitor-media-session');
  return mod.MediaSession;
}

/**
 * Creates a unified Media Session bridge that uses standard `navigator.mediaSession`
 * on web/jsdom and lazily loads `@capgo/capacitor-media-session` on Capacitor native WebViews.
 */
export function createMediaSessionBridge(
  options: CreateMediaSessionBridgeOptions = {},
): MediaSessionBridge {
  const isNative = options.isNative ?? (() => isCapacitorNativeWebView());
  const loadNativePlugin = options.loadNativePlugin ?? defaultLoadNativePlugin;
  const getWebMediaSession =
    options.getNavigatorMediaSession ?? defaultGetNavigatorMediaSession;

  let pluginPromise: Promise<MediaSessionPlugin | null> | null = null;

  const getNativePlugin = async (): Promise<MediaSessionPlugin | null> => {
    if (!pluginPromise) {
      pluginPromise = loadNativePlugin().catch(() => {
        pluginPromise = null;
        return null;
      });
    }
    return pluginPromise;
  };

  return {
    setMetadata(metadata) {
      if (!isNative()) {
        const ms = getWebMediaSession();
        if (ms) {
          try {
            if (metadata === null) {
              ms.metadata = null;
            } else {
              ms.metadata =
                typeof MediaMetadata === 'function'
                  ? new MediaMetadata(metadata)
                  : (metadata as unknown as MediaMetadata);
            }
          } catch {
            // Ignore Media Session errors in restricted environments.
          }
        }
        return Promise.resolve();
      }

      return (async () => {
        try {
          const plugin = await getNativePlugin();
          if (!plugin) {
            return;
          }
          const payload: MetadataOptions =
            metadata === null
              ? { title: '', artist: '', album: '', artwork: [] }
              : metadata;
          await plugin.setMetadata(payload);
        } catch {
          // Safe no-op fallback if native plugin is unavailable or throws.
        }
      })();
    },

    setPlaybackState(state) {
      if (!isNative()) {
        const ms = getWebMediaSession();
        if (ms) {
          try {
            ms.playbackState = state;
          } catch {
            // Ignore Media Session errors in restricted environments.
          }
        }
        return Promise.resolve();
      }

      return (async () => {
        try {
          const plugin = await getNativePlugin();
          if (!plugin) {
            return;
          }
          await plugin.setPlaybackState({ playbackState: state });
        } catch {
          // Safe no-op fallback if native plugin is unavailable or throws.
        }
      })();
    },

    setActionHandler(action, handler) {
      if (!isNative()) {
        const ms = getWebMediaSession();
        if (ms) {
          try {
            ms.setActionHandler(action, handler ? () => handler() : null);
          } catch {
            // Ignore unsupported MediaSession actions.
          }
        }
        return Promise.resolve();
      }

      return (async () => {
        try {
          const plugin = await getNativePlugin();
          if (!plugin) {
            return;
          }
          const nativeAction: NativeMediaSessionAction = action;
          const nativeHandler: ActionHandler | null = handler
            ? () => handler()
            : null;
          await plugin.setActionHandler({ action: nativeAction }, nativeHandler);
        } catch {
          // Safe no-op fallback if native plugin is unavailable or throws.
        }
      })();
    },

    clear() {
      if (!isNative()) {
        const ms = getWebMediaSession();
        if (ms) {
          try {
            ms.metadata = null;
            ms.playbackState = 'none';
          } catch {
            // Ignore Media Session errors in restricted environments.
          }
        }
        return Promise.resolve();
      }

      return (async () => {
        try {
          const plugin = await getNativePlugin();
          if (!plugin) {
            return;
          }
          await plugin.setMetadata({
            title: '',
            artist: '',
            album: '',
            artwork: [],
          });
          await plugin.setPlaybackState({ playbackState: 'none' });
        } catch {
          // Safe no-op fallback if native plugin is unavailable or throws.
        }
      })();
    },
  };
}
