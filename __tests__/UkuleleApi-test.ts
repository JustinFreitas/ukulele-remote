import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
  API_BASE_URL,
  clearApiToken,
  getApiBaseUrl,
  getApiToken,
  getHeaders,
  hydrateApiToken,
  setApiToken,
  UkuleleApi,
  UnauthorizedError,
} from '../constants/ukulele-api';

describe('UkuleleApi Constants', () => {
  it('should have a valid base URL', () => {
    expect(API_BASE_URL).toBeDefined();
    expect(API_BASE_URL).toMatch(/^http/);
  });

  it('should use the configured or fallback URL', () => {
    if (process.env.EXPO_PUBLIC_UKULELE_API_URL) {
      expect(API_BASE_URL).toBe(process.env.EXPO_PUBLIC_UKULELE_API_URL);
    } else {
      expect(API_BASE_URL).toMatch(/localhost|10\.0\.2\.2|8080/);
    }
  });
});

describe('UkuleleApi Methods', () => {
  const globalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    global.fetch = globalFetch;
  });

  it('getGuilds fetches list of guilds', async () => {
    const mockGuilds = [{ id: '123', name: 'Test Guild', isPlaying: true }];
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockGuilds,
    });

    const guilds = await UkuleleApi.getGuilds();
    expect(guilds).toEqual(mockGuilds);
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining(`${API_BASE_URL}/guilds`),
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  it('getPlayer fetches player status DTO', async () => {
    const mockStatus = {
      guildId: '123',
      isPaused: false,
      volume: 500,
      repeatTrack: false,
      queueLooping: false,
      currentTrack: {
        title: 'Song',
        author: 'Artist',
        uri: 'http://example.com/song.mp3',
        duration: 180000,
        position: 10000,
        isReplayGain: true,
        replayGainDb: -2.5,
      },
      remainingDuration: 170000,
      minVolume: 0,
      maxVolume: 800,
      isReplayGainEnabled: true,
      queueSize: 3,
      channelId: '999',
    };
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockStatus,
    });

    const status = await UkuleleApi.getPlayer('123');
    expect(status).toEqual(mockStatus);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123`,
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  it('getQueue fetches track list', async () => {
    const mockQueue = [
      {
        title: 'Track 1',
        author: 'Artist 1',
        uri: 'http://example.com/1',
        duration: 1000,
        position: 0,
        isReplayGain: false,
        replayGainDb: null,
      },
    ];
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockQueue,
    });

    const queue = await UkuleleApi.getQueue('123');
    expect(queue).toEqual(mockQueue);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123/queue`,
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  it('play sends POST request with URL and channelId', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      text: async () => '',
    });

    await UkuleleApi.play('123', 'http://example.com/song', 'channel-456', true);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123/play`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ url: 'http://example.com/song', channelId: 'channel-456', fadeIn: true, allowEmptyChannel: true }),
      })
    );
  });

  it('pause sends POST request', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.pause('123');
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123/pause`,
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('resume sends POST request', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.resume('123');
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123/resume`,
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('skip sends POST request with index', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.skip('123', 2);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123/skip`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ index: 2 }),
      })
    );
  });

  it('setVolume sends POST request with volume integer', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.setVolume('123', 600);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123/volume`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ volume: 600 }),
      })
    );
  });

  it('seek sends POST request with position', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.seek('123', 45000);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123/seek`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ position: 45000 }),
      })
    );
  });

  it('removeTrack sends POST request with track index', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.removeTrack('123', 1);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123/remove`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ index: 1 }),
      })
    );
  });

  it('reorderQueue sends POST request with fromIndex and toIndex', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.reorderQueue('123', 0, 3);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123/reorder`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ fromIndex: 0, toIndex: 3 }),
      })
    );
  });

  it('getConfig fetches server config', async () => {
    const mockConfig = { useWebsockets: true, pollIntervalFast: 1000, pollIntervalSlow: 5000 };
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockConfig,
    });
    const config = await UkuleleApi.getConfig();
    expect(config).toEqual(mockConfig);
  });

  it('getSecurityStats fetches unauthorized attempts count', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ unauthorizedAttempts: 4 }),
    });
    const stats = await UkuleleApi.getSecurityStats();
    expect(stats).toEqual({ unauthorizedAttempts: 4 });
  });

  it('resetSecurityStats posts to security reset endpoint', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.resetSecurityStats();
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/security/reset`,
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('setFade sends POST request with fade boolean', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.setFade('123', true);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123/fade`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ fade: true }),
      })
    );
  });

  it('fadeOut sends POST request', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.fadeOut('123');
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123/fade-out`,
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('fadeIn sends POST request', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.fadeIn('123');
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123/fade-in`,
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('getCacheStats fetches RAM cache telemetry', async () => {
    const mockCacheStats = {
      enabled: true,
      pinnedBytes: 10485760,
      lruBytes: 5242880,
      totalBytes: 15728640,
      maxBytes: 8589934592,
      pinnedCount: 2,
      lruCount: 1,
      queuedLocalCount: 2,
      queuedInMemoryCount: 2,
      prefetchingCount: 0,
    };
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockCacheStats,
    });
    const stats = await UkuleleApi.getCacheStats();
    expect(stats).toEqual(mockCacheStats);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/cache`,
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  it('clearCache posts to cache clear endpoint and returns updated stats', async () => {
    const updatedStats = {
      enabled: true,
      pinnedBytes: 10485760,
      lruBytes: 0,
      totalBytes: 10485760,
      maxBytes: 8589934592,
      pinnedCount: 2,
      lruCount: 0,
      queuedLocalCount: 2,
      queuedInMemoryCount: 2,
      prefetchingCount: 0,
    };
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => updatedStats,
    });
    const result = await UkuleleApi.clearCache();
    expect(result).toEqual(updatedStats);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/cache/clear`,
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('getDiagnostics fetches diagnostics DTO', async () => {
    const mockDiag = {
      version: '2.30.7',
      uptimeMs: 123456,
      javaVersion: '25.0.2',
      jda: { shardsTotal: 1, shardsConnected: 1, averageGatewayPingMs: 45.5 },
      jvm: { heapUsedMb: 128.45, heapMaxMb: 1024.0 },
      cache: { enabled: true, usedMb: 12.5, maxMb: 64.0, entryCount: 3 },
    };
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockDiag,
    });

    const diag = await UkuleleApi.getDiagnostics();
    expect(diag).toEqual(mockDiag);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/diagnostics`,
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  it('runPlaybackCanary posts to canary endpoint with optional source', async () => {
    const mockCanary = {
      ok: true,
      latencyMs: 412,
      trackTitle: 'Me at the zoo',
      source: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
      error: null,
    };
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockCanary,
    });

    const resDefault = await UkuleleApi.runPlaybackCanary();
    expect(resDefault).toEqual(mockCanary);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/diagnostics/canary`,
      expect.objectContaining({ method: 'POST' })
    );

    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockCanary,
    });
    await UkuleleApi.runPlaybackCanary('https://youtu.be/test');
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/diagnostics/canary?source=https%3A%2F%2Fyoutu.be%2Ftest`,
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('play sends allowEmptyChannel and resume sends optional channelId/allowEmptyChannel', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => ({}) });

    await UkuleleApi.play('g1', 'https://youtu.be/1', 'c1', true, false);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/g1/play`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ url: 'https://youtu.be/1', channelId: 'c1', fadeIn: true, allowEmptyChannel: false }),
      })
    );

    await UkuleleApi.play('g1', 'https://youtu.be/2', 'c1', false, true, true);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/g1/play`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ url: 'https://youtu.be/2', channelId: 'c1', fadeIn: false, allowEmptyChannel: true, playNext: true }),
      })
    );

    await UkuleleApi.resume('g1', 'c1', false);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/g1/resume`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ channelId: 'c1', allowEmptyChannel: false }),
      })
    );
  });

  it('previous sends POST request with optional force flag', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true });

    await UkuleleApi.previous('123');
    expect(global.fetch).toHaveBeenLastCalledWith(
      `${API_BASE_URL}/player/123/previous`,
      expect.objectContaining({ method: 'POST' })
    );
    expect((global.fetch as jest.Mock).mock.calls[0][1].body).toBeUndefined();

    await UkuleleApi.previous('123', true);
    expect(global.fetch).toHaveBeenLastCalledWith(
      `${API_BASE_URL}/player/123/previous`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ force: true }),
      })
    );
  });

  it('skip sends fade flag when requested and omits body when empty', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true });

    await UkuleleApi.skip('123');
    expect((global.fetch as jest.Mock).mock.calls[0][1].body).toBeUndefined();

    await UkuleleApi.skip('123', undefined, true);
    expect(global.fetch).toHaveBeenLastCalledWith(
      `${API_BASE_URL}/player/123/skip`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ fade: true }),
      })
    );

    await UkuleleApi.skip('123', 1, true);
    expect(global.fetch).toHaveBeenLastCalledWith(
      `${API_BASE_URL}/player/123/skip`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ index: 1, fade: true }),
      })
    );
  });

  it('setDuck sends POST request with duck boolean', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.setDuck('123', true);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/player/123/duck`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ duck: true }),
      })
    );
  });

  it('searchLibrary and searchRemote encode query params properly', async () => {
    const libResp = { items: [], total: 0, offset: 10, limit: 25, hasMore: false, indexedCount: 50 };
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => libResp,
    });
    expect(await UkuleleApi.searchLibrary('tavern & inn', 10, 25)).toEqual(libResp);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/library/search?q=tavern+%26+inn&offset=10&limit=25`,
      expect.objectContaining({ headers: expect.any(Object) })
    );

    const ytResp = [{ title: 'Song', author: 'Artist', uri: 'https://youtu.be/x', duration: 1000 }];
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ytResp,
    });
    expect(await UkuleleApi.searchRemote('boss theme', 3)).toEqual(ytResp);
    expect(global.fetch).toHaveBeenCalledWith(
      `${API_BASE_URL}/search?q=boss+theme&limit=3`,
      expect.objectContaining({ headers: expect.any(Object) })
    );
  });

  it('manages scene presets CRUD and activate endpoints', async () => {
    const preset = {
      id: 7,
      guildId: '123',
      name: 'Tavern',
      tracks: 'local:a|local:b',
      volume: 450,
      repeatTrack: false,
      queueLooping: true,
      trackFade: true,
      isDucked: false,
      updatedAt: 1700000000000,
    };

    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true, json: async () => [preset] });
    expect(await UkuleleApi.getPresets('123')).toEqual([preset]);

    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true, json: async () => preset });
    const saved = await UkuleleApi.savePreset('123', { name: 'Tavern', tracks: 'local:a|local:b', volume: 450 });
    expect(saved).toEqual(preset);
    expect(global.fetch).toHaveBeenLastCalledWith(
      `${API_BASE_URL}/player/123/presets`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ name: 'Tavern', tracks: 'local:a|local:b', volume: 450 }),
      })
    );

    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.deletePreset('123', 7);
    expect(global.fetch).toHaveBeenLastCalledWith(
      `${API_BASE_URL}/player/123/presets/7`,
      expect.objectContaining({ method: 'DELETE' })
    );

    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.activatePreset('123', 7, { channelId: 'c1', fade: false, allowEmptyChannel: true });
    expect(global.fetch).toHaveBeenLastCalledWith(
      `${API_BASE_URL}/player/123/presets/7/activate`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ channelId: 'c1', fade: false, allowEmptyChannel: true }),
      })
    );
  });

  it('throws UnauthorizedError on HTTP 401 in getGuilds and ensureOk', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 401 });
    await expect(UkuleleApi.getGuilds()).rejects.toBeInstanceOf(UnauthorizedError);

    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ message: 'Invalid token' }),
    });
    await expect(UkuleleApi.getPlayer('123')).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('resolves dynamic token and lazy web origin fallback when env vars are unset', () => {
    const origUrl = process.env.EXPO_PUBLIC_UKULELE_API_URL;
    const origToken = process.env.EXPO_PUBLIC_UKULELE_API_TOKEN;
    const origOS = Platform.OS;
    const origWindow = (global as any).window;

    try {
      delete process.env.EXPO_PUBLIC_UKULELE_API_URL;
      delete process.env.EXPO_PUBLIC_UKULELE_API_TOKEN;
      Platform.OS = 'web';
      const storage: Record<string, string> = {};
      (global as any).window = {
        location: { origin: 'https://ukulele.example.com:11111' },
        localStorage: {
          getItem: (k: string) => storage[k] ?? null,
          setItem: (k: string, v: string) => { storage[k] = v; },
          removeItem: (k: string) => { delete storage[k]; },
        },
      };

      expect(getApiBaseUrl()).toBe('https://ukulele.example.com:11111/api');
      expect(getApiToken()).toBeUndefined();
      expect(getHeaders()['Authorization']).toBeUndefined();

      setApiToken('  my-secret-token  ');
      expect(getApiToken()).toBe('my-secret-token');
      expect(getHeaders()['Authorization']).toBe('Bearer my-secret-token');

      clearApiToken();
      expect(getApiToken()).toBeUndefined();
    } finally {
      if (origUrl !== undefined) process.env.EXPO_PUBLIC_UKULELE_API_URL = origUrl;
      if (origToken !== undefined) process.env.EXPO_PUBLIC_UKULELE_API_TOKEN = origToken;
      Platform.OS = origOS;
      (global as any).window = origWindow;
    }
  });

  it('sends playSfx, stopSfx, browseLibrary, and updatePreset requests accurately', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.playSfx('123', 'local:horn');
    expect(global.fetch).toHaveBeenLastCalledWith(
      `${API_BASE_URL}/player/123/sfx`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ url: 'local:horn', allowEmptyChannel: true }),
      })
    );

    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.playSfx('123', 'local:bell', { volume: 90, channelId: 'vc-1', allowEmptyChannel: false });
    expect(global.fetch).toHaveBeenLastCalledWith(
      `${API_BASE_URL}/player/123/sfx`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ url: 'local:bell', volume: 90, channelId: 'vc-1', allowEmptyChannel: false }),
      })
    );

    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true });
    await UkuleleApi.stopSfx('123');
    expect(global.fetch).toHaveBeenLastCalledWith(
      `${API_BASE_URL}/player/123/sfx/stop`,
      expect.objectContaining({ method: 'POST' })
    );

    const browseResp = {
      parentToken: 'local:dir1',
      parentName: 'Tavern',
      breadcrumbs: [
        { token: '', name: 'Library' },
        { token: 'local:dir1', name: 'Tavern' },
      ],
      items: [],
      indexedCount: 42,
    };
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => browseResp,
    });
    expect(await UkuleleApi.browseLibrary('local:dir1')).toEqual(browseResp);
    expect(global.fetch).toHaveBeenLastCalledWith(
      `${API_BASE_URL}/library/browse?parent=local%3Adir1`,
      expect.objectContaining({ headers: expect.any(Object) })
    );

    const updatedPreset = {
      id: 7,
      guildId: '123',
      name: 'Tavern Night',
      tracks: 'local:a|local:c',
      volume: null,
      repeatTrack: true,
      queueLooping: false,
      trackFade: true,
      isDucked: true,
      updatedAt: 1700000005000,
    };
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => updatedPreset,
    });
    expect(
      await UkuleleApi.updatePreset('123', 7, {
        name: 'Tavern Night',
        tracks: 'local:a|local:c',
        volume: null,
        repeatTrack: true,
        queueLooping: false,
        trackFade: true,
        isDucked: true,
      })
    ).toEqual(updatedPreset);
    expect(global.fetch).toHaveBeenLastCalledWith(
      `${API_BASE_URL}/player/123/presets/7`,
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          name: 'Tavern Night',
          tracks: 'local:a|local:c',
          volume: null,
          repeatTrack: true,
          queueLooping: false,
          trackFade: true,
          isDucked: true,
        }),
      })
    );
  });

  it('persists and hydrates API token via AsyncStorage on native without clobbering concurrent updates', async () => {
    const origToken = process.env.EXPO_PUBLIC_UKULELE_API_TOKEN;
    const origOS = Platform.OS;

    try {
      delete process.env.EXPO_PUBLIC_UKULELE_API_TOKEN;
      Platform.OS = 'ios';
      clearApiToken();
      await Promise.resolve();
      jest.clearAllMocks();

      setApiToken('  native-token-1  ');
      expect(getApiToken()).toBe('native-token-1');
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('ukulele_api_token', 'native-token-1');

      clearApiToken();
      expect(getApiToken()).toBeUndefined();
      expect(AsyncStorage.removeItem).toHaveBeenCalledWith('ukulele_api_token');

      // Hydrate from AsyncStorage when in-memory token is empty
      (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce('  hydrated-token  ');
      expect(await hydrateApiToken()).toBe('hydrated-token');
      expect(getApiToken()).toBe('hydrated-token');

      // Do not clobber a concurrent setApiToken while AsyncStorage.getItem is pending
      clearApiToken();
      let resolveRead!: (value: string | null) => void;
      (AsyncStorage.getItem as jest.Mock).mockImplementationOnce(
        () => new Promise<string | null>((resolve) => { resolveRead = resolve; })
      );
      const pendingHydration = hydrateApiToken();
      setApiToken('user-override-token');
      resolveRead('stale-stored-token');
      expect(await pendingHydration).toBe('user-override-token');
      expect(getApiToken()).toBe('user-override-token');

      // Do not resurrect token if clearApiToken happens while AsyncStorage.getItem is pending
      clearApiToken();
      let resolveRead2!: (value: string | null) => void;
      (AsyncStorage.getItem as jest.Mock).mockImplementationOnce(
        () => new Promise<string | null>((resolve) => { resolveRead2 = resolve; })
      );
      const pendingHydration2 = hydrateApiToken();
      clearApiToken();
      resolveRead2('stale-stored-token-2');
      expect(await pendingHydration2).toBeUndefined();
      expect(getApiToken()).toBeUndefined();

      // Web returns current token without calling AsyncStorage
      jest.clearAllMocks();
      Platform.OS = 'web';
      await hydrateApiToken();
      expect(AsyncStorage.getItem).not.toHaveBeenCalled();
    } finally {
      if (origToken !== undefined) process.env.EXPO_PUBLIC_UKULELE_API_TOKEN = origToken;
      Platform.OS = origOS;
      clearApiToken();
    }
  });
});

