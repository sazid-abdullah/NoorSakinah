import type {
  ActionHandler,
  MediaImage,
  MediaSessionAction as NativeMediaSessionAction,
  MediaSessionPlaybackState,
  MediaSessionPlugin,
  MetadataOptions,
} from '@capgo/capacitor-media-session';
import { isCapacitorNativeWebView } from './platform';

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

interface NativePluginBox {
  plugin: MediaSessionPlugin;
}

async function defaultLoadNativePluginBox(): Promise<NativePluginBox | null> {
  const globalPlugin = (
    globalThis as {
      Capacitor?: { Plugins?: { MediaSession?: MediaSessionPlugin } };
    }
  ).Capacitor?.Plugins?.MediaSession;
  if (globalPlugin) {
    return { plugin: globalPlugin };
  }
  const mod = await import('@capgo/capacitor-media-session');
  return mod.MediaSession ? { plugin: mod.MediaSession } : null;
}

/**
 * Creates a unified Media Session bridge that uses standard `navigator.mediaSession`
 * on web/jsdom and lazily loads `@capgo/capacitor-media-session` on Capacitor native WebViews.
 */
export function createMediaSessionBridge(
  options: CreateMediaSessionBridgeOptions = {},
): MediaSessionBridge {
  const isNative = options.isNative ?? (() => isCapacitorNativeWebView());
  const loadNativePluginBox: () => Promise<NativePluginBox | null> =
    options.loadNativePlugin
      ? async () => {
          const plugin = await options.loadNativePlugin!();
          return plugin ? { plugin } : null;
        }
      : defaultLoadNativePluginBox;
  const getWebMediaSession =
    options.getNavigatorMediaSession ?? defaultGetNavigatorMediaSession;

  let pluginBoxPromise: Promise<NativePluginBox | null> | null = null;
  let opQueue: Promise<void> = Promise.resolve();

  const getNativePluginBox = async (): Promise<NativePluginBox | null> => {
    if (!pluginBoxPromise) {
      pluginBoxPromise = loadNativePluginBox()
        .then((box) => {
          if (!box) {
            pluginBoxPromise = null;
          }
          return box;
        })
        .catch(() => {
          pluginBoxPromise = null;
          return null;
        });
    }
    return pluginBoxPromise;
  };

  const enqueueNative = (
    task: (plugin: MediaSessionPlugin) => Promise<void>,
  ): Promise<void> => {
    const run = opQueue.then(async () => {
      try {
        const box = await getNativePluginBox();
        if (!box) {
          return;
        }
        await task(box.plugin);
      } catch {
        // Safe no-op fallback if native plugin is unavailable or throws.
      }
    });
    opQueue = run;
    return run;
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

      return enqueueNative(async (plugin) => {
        const payload: MetadataOptions =
          metadata === null
            ? { title: '', artist: '', album: '', artwork: [] }
            : metadata;
        await plugin.setMetadata(payload);
      });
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

      return enqueueNative(async (plugin) => {
        await plugin.setPlaybackState({ playbackState: state });
      });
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

      return enqueueNative(async (plugin) => {
        const nativeAction: NativeMediaSessionAction = action;
        const nativeHandler: ActionHandler | null = handler
          ? () => handler()
          : null;
        await plugin.setActionHandler({ action: nativeAction }, nativeHandler);
      });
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

      return enqueueNative(async (plugin) => {
        await plugin.setMetadata({
          title: '',
          artist: '',
          album: '',
          artwork: [],
        });
        await plugin.setPlaybackState({ playbackState: 'none' });
      });
    },
  };
}
