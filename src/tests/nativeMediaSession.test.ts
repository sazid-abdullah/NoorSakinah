import type { MediaSessionPlugin } from '@capgo/capacitor-media-session';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMediaSessionBridge } from '../services/nativeMediaSession';

interface MockNavigatorMediaSession {
  metadata: unknown;
  playbackState: 'none' | 'paused' | 'playing';
  handlers: Map<string, (() => void) | null>;
  setActionHandler: ReturnType<typeof vi.fn>;
}

function createMockNavigatorMediaSession(): MockNavigatorMediaSession {
  const handlers = new Map<string, (() => void) | null>();
  return {
    metadata: null,
    playbackState: 'none',
    handlers,
    setActionHandler: vi.fn((action: string, handler: (() => void) | null) => {
      handlers.set(action, handler);
    }),
  };
}

function createMockNativePlugin(): MediaSessionPlugin {
  return {
    setMetadata: vi.fn(async () => {}),
    setPlaybackState: vi.fn(async () => {}),
    setActionHandler: vi.fn(async () => {}),
    setPositionState: vi.fn(async () => {}),
    getPluginVersion: vi.fn(async () => ({ version: '8.1.11' })),
  };
}

describe('createMediaSessionBridge', () => {
  let mockNavSession: MockNavigatorMediaSession;
  let originalMediaSessionDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    mockNavSession = createMockNavigatorMediaSession();
    originalMediaSessionDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'mediaSession',
    );
    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      writable: true,
      value: mockNavSession,
    });
  });

  afterEach(() => {
    if (originalMediaSessionDescriptor) {
      Object.defineProperty(
        navigator,
        'mediaSession',
        originalMediaSessionDescriptor,
      );
    } else {
      Reflect.deleteProperty(navigator, 'mediaSession');
    }
  });

  it('uses navigator.mediaSession on web without loading the native plugin', async () => {
    const loadNativePlugin = vi.fn(async () => createMockNativePlugin());
    const bridge = createMediaSessionBridge({
      isNative: () => false,
      loadNativePlugin,
    });

    await bridge.setMetadata({
      title: 'Al-Fatihah (1:1)',
      artist: 'Mishary Rashid Alafasy',
      album: 'NoorSakinah',
      artwork: [{ src: './logo.png', sizes: '512x512', type: 'image/png' }],
    });
    await bridge.setPlaybackState('playing');

    const playHandler = vi.fn();
    await bridge.setActionHandler('play', playHandler);

    expect(loadNativePlugin).not.toHaveBeenCalled();
    expect(mockNavSession.metadata).toMatchObject({
      title: 'Al-Fatihah (1:1)',
      artist: 'Mishary Rashid Alafasy',
      album: 'NoorSakinah',
    });
    expect(mockNavSession.playbackState).toBe('playing');

    const registered = mockNavSession.handlers.get('play');
    expect(typeof registered).toBe('function');
    registered?.();
    expect(playHandler).toHaveBeenCalledTimes(1);

    await bridge.clear();
    expect(mockNavSession.metadata).toBeNull();
    expect(mockNavSession.playbackState).toBe('none');
  });

  it('delegates to the native Capacitor MediaSession plugin when running in a native WebView', async () => {
    const plugin = createMockNativePlugin();
    const loadNativePlugin = vi.fn(async () => plugin);
    const bridge = createMediaSessionBridge({
      isNative: () => true,
      loadNativePlugin,
    });

    await bridge.setMetadata({
      title: 'Al-Ikhlas (112:1)',
      artist: 'Mahmoud Khalil Al-Husary',
      album: 'NoorSakinah',
      artwork: [{ src: './logo.png', sizes: '512x512', type: 'image/png' }],
    });
    await bridge.setPlaybackState('paused');

    const nextHandler = vi.fn();
    await bridge.setActionHandler('nexttrack', nextHandler);
    await bridge.setActionHandler('stop', null);
    await bridge.clear();

    expect(loadNativePlugin).toHaveBeenCalledTimes(1);
    expect(plugin.setMetadata).toHaveBeenNthCalledWith(1, {
      title: 'Al-Ikhlas (112:1)',
      artist: 'Mahmoud Khalil Al-Husary',
      album: 'NoorSakinah',
      artwork: [{ src: './logo.png', sizes: '512x512', type: 'image/png' }],
    });
    expect(plugin.setPlaybackState).toHaveBeenNthCalledWith(1, {
      playbackState: 'paused',
    });
    expect(plugin.setActionHandler).toHaveBeenNthCalledWith(
      1,
      { action: 'nexttrack' },
      expect.any(Function),
    );
    expect(plugin.setActionHandler).toHaveBeenNthCalledWith(
      2,
      { action: 'stop' },
      null,
    );
    expect(plugin.setMetadata).toHaveBeenNthCalledWith(2, {
      title: '',
      artist: '',
      album: '',
      artwork: [],
    });
    expect(plugin.setPlaybackState).toHaveBeenNthCalledWith(2, {
      playbackState: 'none',
    });
    expect(mockNavSession.playbackState).toBe('none');
  });

  it('fails silently when the native plugin loader or plugin methods throw', async () => {
    const failingLoaderBridge = createMediaSessionBridge({
      isNative: () => true,
      loadNativePlugin: async () => {
        throw new Error('Plugin unavailable');
      },
    });

    await expect(
      failingLoaderBridge.setMetadata({ title: 'Test' }),
    ).resolves.toBeUndefined();
    await expect(
      failingLoaderBridge.setPlaybackState('playing'),
    ).resolves.toBeUndefined();
    await expect(
      failingLoaderBridge.setActionHandler('play', () => {}),
    ).resolves.toBeUndefined();
    await expect(failingLoaderBridge.clear()).resolves.toBeUndefined();

    const throwingPlugin: MediaSessionPlugin = {
      setMetadata: vi.fn(async () => {
        throw new Error('Native error');
      }),
      setPlaybackState: vi.fn(async () => {
        throw new Error('Native error');
      }),
      setActionHandler: vi.fn(async () => {
        throw new Error('Native error');
      }),
      setPositionState: vi.fn(async () => {}),
      getPluginVersion: vi.fn(async () => ({ version: '8.1.11' })),
    };

    const throwingMethodBridge = createMediaSessionBridge({
      isNative: () => true,
      loadNativePlugin: async () => throwingPlugin,
    });

    await expect(
      throwingMethodBridge.setMetadata({ title: 'Test' }),
    ).resolves.toBeUndefined();
    await expect(
      throwingMethodBridge.setPlaybackState('playing'),
    ).resolves.toBeUndefined();
    await expect(
      throwingMethodBridge.setActionHandler('pause', () => {}),
    ).resolves.toBeUndefined();
    await expect(throwingMethodBridge.clear()).resolves.toBeUndefined();
  });

  it('resolves Capacitor Proxy plugin from globalThis.Capacitor.Plugins.MediaSession without accessing .then', async () => {
    const inner = createMockNativePlugin();
    let thenAccessed = false;
    const proxyPlugin = new Proxy(inner, {
      get(target, prop, receiver) {
        if (prop === 'then') {
          thenAccessed = true;
          throw new Error('Proxy.then must not be accessed');
        }
        return Reflect.get(target, prop, receiver);
      },
    }) as MediaSessionPlugin;

    const globalAny = globalThis as Record<string, unknown>;
    const previousCapacitor = globalAny.Capacitor;
    globalAny.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        MediaSession: proxyPlugin,
      },
    };

    try {
      const bridge = createMediaSessionBridge();
      await bridge.setMetadata({
        title: 'Al-Fatihah (1:1)',
        artist: 'Mishary Rashid Alafasy',
        album: 'NoorSakinah',
      });
      await bridge.setPlaybackState('playing');
      await bridge.clear();

      expect(thenAccessed).toBe(false);
      expect(inner.setMetadata).toHaveBeenCalledTimes(2);
      expect(inner.setPlaybackState).toHaveBeenNthCalledWith(1, {
        playbackState: 'playing',
      });
      expect(inner.setPlaybackState).toHaveBeenNthCalledWith(2, {
        playbackState: 'none',
      });
    } finally {
      if (previousCapacitor === undefined) {
        delete globalAny.Capacitor;
      } else {
        globalAny.Capacitor = previousCapacitor;
      }
    }
  });

  it('serializes native MediaSession operations in FIFO order so clear() runs after a slow setPlaybackState', async () => {
    const events: string[] = [];
    let markFirstStarted!: () => void;
    const firstStarted = new Promise<void>((resolve) => {
      markFirstStarted = resolve;
    });
    let finishFirstPlaybackState!: () => void;

    const plugin: MediaSessionPlugin = {
      setMetadata: vi.fn(async (opts) => {
        events.push(`setMetadata:${opts.title ?? ''}`);
      }),
      setPlaybackState: vi.fn((opts) => {
        events.push(`setPlaybackState:start:${opts.playbackState}`);
        if (opts.playbackState === 'playing') {
          markFirstStarted();
          return new Promise<void>((resolve) => {
            finishFirstPlaybackState = () => {
              events.push('setPlaybackState:end:playing');
              resolve();
            };
          });
        }
        events.push(`setPlaybackState:end:${opts.playbackState}`);
        return Promise.resolve();
      }),
      setActionHandler: vi.fn(async () => {}),
      setPositionState: vi.fn(async () => {}),
      getPluginVersion: vi.fn(async () => ({ version: '8.1.11' })),
    };

    const bridge = createMediaSessionBridge({
      isNative: () => true,
      loadNativePlugin: async () => plugin,
    });

    const playPromise = bridge.setPlaybackState('playing');
    const clearPromise = bridge.clear();

    await firstStarted;
    await Promise.resolve();

    expect(events).toEqual(['setPlaybackState:start:playing']);

    finishFirstPlaybackState();
    await Promise.all([playPromise, clearPromise]);

    expect(events).toEqual([
      'setPlaybackState:start:playing',
      'setPlaybackState:end:playing',
      'setMetadata:',
      'setPlaybackState:start:none',
      'setPlaybackState:end:none',
    ]);
  });
});
