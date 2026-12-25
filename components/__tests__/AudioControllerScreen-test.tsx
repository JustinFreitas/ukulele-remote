import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert, AppState, Platform } from 'react-native';
import AudioControllerScreen from '@/app/index';
import { getApiBaseUrl, getApiToken, hasStaticApiToken, hydrateApiToken, setApiToken, UkuleleApi, UnauthorizedError } from '@/constants/ukulele-api';
import WebSocketService from '@/services/WebSocketService';

jest.setTimeout(15000);

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

jest.mock('@/hooks/use-theme-color', () => ({
  useThemeColor: () => '#000000',
}));

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
  };
});

jest.mock('@/constants/ukulele-api', () => {
  class MockUnauthorizedError extends Error {
    status = 401;
    constructor(message = 'Unauthorized (401)') {
      super(message);
      this.name = 'UnauthorizedError';
    }
  }
  return {
    API_BASE_URL: 'http://localhost:8080/api',
    UnauthorizedError: MockUnauthorizedError,
    getApiBaseUrl: jest.fn(() => 'http://localhost:8080/api'),
    getApiToken: jest.fn(() => 'test-token'),
    hydrateApiToken: jest.fn(async () => 'test-token'),
    setApiToken: jest.fn(),
    clearApiToken: jest.fn(),
    hasStaticApiToken: jest.fn(() => false),
    UkuleleApi: {
    getConfig: jest.fn(),
    getGuilds: jest.fn(),
    getChannels: jest.fn(),
    getPlayer: jest.fn(),
    getQueue: jest.fn(),
    getSecurityStats: jest.fn(),
    play: jest.fn(),
    playSfx: jest.fn(),
    stopSfx: jest.fn(),
    previous: jest.fn(),
    pause: jest.fn(),
    resume: jest.fn(),
    skip: jest.fn(),
    setDuck: jest.fn(),
    setVolume: jest.fn(),
    stop: jest.fn(),
    shuffle: jest.fn(),
    setRepeat: jest.fn(),
    setLoop: jest.fn(),
    setFade: jest.fn(),
    fadeOut: jest.fn(),
    fadeIn: jest.fn(),
    seek: jest.fn(),
    move: jest.fn(),
    removeTrack: jest.fn(),
    reorderQueue: jest.fn(),
    resetSecurityStats: jest.fn(),
    getDiagnostics: jest.fn(),
    runPlaybackCanary: jest.fn(),
    searchLibrary: jest.fn(),
    browseLibrary: jest.fn(),
    searchRemote: jest.fn(),
    getPresets: jest.fn(),
    savePreset: jest.fn(),
    updatePreset: jest.fn(),
    deletePreset: jest.fn(),
    activatePreset: jest.fn(),
  },
  };
});

jest.mock('@/services/WebSocketService', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
    disconnect: jest.fn(),
    isConnected: jest.fn(() => false),
    forceReconnect: jest.fn(),
  },
}));

const flushMicrotasks = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('AudioControllerScreen (WebSocket, Polling, AppState & Fade Fixes)', () => {
  let appStateListener: ((state: string) => void) | null = null;
  const originalPlatformOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    appStateListener = null;
    Platform.OS = 'ios';

    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type: any, handler: any) => {
      appStateListener = handler;
      return { remove: jest.fn() } as any;
    });

    (getApiBaseUrl as jest.Mock).mockReturnValue('http://localhost:8080/api');
    (getApiToken as jest.Mock).mockReturnValue('test-token');
    (hydrateApiToken as jest.Mock).mockResolvedValue('test-token');
    (hasStaticApiToken as jest.Mock).mockReturnValue(false);
    (UkuleleApi.getConfig as jest.Mock).mockResolvedValue({
      useWebsockets: true,
      pollIntervalFast: 2500,
      pollIntervalSlow: 5000,
    });
    (UkuleleApi.getGuilds as jest.Mock).mockResolvedValue([
      { id: 'guild-1', name: 'Test Guild', isPlaying: true },
    ]);
    (UkuleleApi.getChannels as jest.Mock).mockResolvedValue([
      { id: 'chan-1', name: 'General' },
    ]);
    (UkuleleApi.getPlayer as jest.Mock).mockResolvedValue({
      guildId: 'guild-1',
      isPaused: true,
      volume: 500,
      repeatTrack: false,
      queueLooping: false,
      currentTrack: null,
      remainingDuration: 0,
      minVolume: 0,
      maxVolume: 800,
      isReplayGainEnabled: true,
      queueSize: 0,
      channelId: 'chan-1',
      trackFade: true,
      isFadedOut: false,
    });
    (UkuleleApi.getQueue as jest.Mock).mockResolvedValue([]);
    (UkuleleApi.getSecurityStats as jest.Mock).mockResolvedValue({ unauthorizedAttempts: 0 });
    (UkuleleApi.getDiagnostics as jest.Mock).mockResolvedValue({
      version: '2.30.9',
      uptimeMs: 1000,
      javaVersion: '25.0.5.1',
      jda: { shardsTotal: 1, shardsConnected: 1, averageGatewayPingMs: 50 },
      jvm: { heapUsedMb: 100, heapMaxMb: 1024 },
      cache: { enabled: false, usedMb: 0, maxMb: 0, entryCount: 0 },
      lastCanary: null,
    });
    (UkuleleApi.play as jest.Mock).mockResolvedValue(undefined);
    (UkuleleApi.playSfx as jest.Mock).mockResolvedValue(undefined);
    (UkuleleApi.stopSfx as jest.Mock).mockResolvedValue(undefined);
    (UkuleleApi.previous as jest.Mock).mockResolvedValue(undefined);
    (UkuleleApi.setDuck as jest.Mock).mockResolvedValue(undefined);
    (UkuleleApi.skip as jest.Mock).mockResolvedValue(undefined);
    (UkuleleApi.resume as jest.Mock).mockResolvedValue(undefined);
    (UkuleleApi.searchLibrary as jest.Mock).mockResolvedValue({
      items: [],
      total: 0,
      offset: 0,
      limit: 50,
      hasMore: false,
      indexedCount: 0,
    });
    (UkuleleApi.browseLibrary as jest.Mock).mockResolvedValue({
      parentToken: '',
      parentName: 'Library',
      breadcrumbs: [{ token: '', name: 'Library' }],
      items: [],
      indexedCount: 0,
    });
    (UkuleleApi.searchRemote as jest.Mock).mockResolvedValue([]);
    (UkuleleApi.getPresets as jest.Mock).mockResolvedValue([]);
    (UkuleleApi.updatePreset as jest.Mock).mockResolvedValue(undefined);
    (UkuleleApi.activatePreset as jest.Mock).mockResolvedValue(undefined);
  });

  afterEach(() => {
    Platform.OS = originalPlatformOS;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('fetches config only once on startup, waits for STOMP before showing connected, and skips 5s HTTP player poll while connected', async () => {
    let wsOnConnect: (() => void) | undefined;
    let wsOnDisconnect: (() => void) | undefined;
    (WebSocketService.connect as jest.Mock).mockImplementation((_url, onConnect, onDisconnect) => {
      wsOnConnect = onConnect;
      wsOnDisconnect = onDisconnect;
    });

    const { getByText, unmount } = render(<AudioControllerScreen />);
    await flushMicrotasks();

    // Config fetched once despite guildId transitioning from null -> 'guild-1'
    expect(UkuleleApi.getConfig).toHaveBeenCalledTimes(1);
    expect(WebSocketService.connect).toHaveBeenCalledTimes(1);

    // Before STOMP connects, connectionStatus remains 'connecting'
    expect(getByText('⚡ WS (Connecting...)')).toBeTruthy();

    // Simulate STOMP connection established
    (WebSocketService.isConnected as jest.Mock).mockReturnValue(true);
    await act(async () => {
      wsOnConnect?.();
    });
    await flushMicrotasks();

    expect(getByText('⚡ WS')).toBeTruthy();

    // Clear initial player calls and advance slow queue loop (5000ms)
    (UkuleleApi.getPlayer as jest.Mock).mockClear();
    (UkuleleApi.getQueue as jest.Mock).mockClear();

    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    await flushMicrotasks();

    // Queue polls, but player HTTP polling is skipped because useWebsocketsRef is true & connected
    expect(UkuleleApi.getQueue).toHaveBeenCalledWith('guild-1');
    expect(UkuleleApi.getPlayer).not.toHaveBeenCalled();

    // Simulate STOMP disconnect -> HTTP fallback should resume on next slow poll
    (WebSocketService.isConnected as jest.Mock).mockReturnValue(false);
    await act(async () => {
      wsOnDisconnect?.();
    });
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    await flushMicrotasks();

    expect(UkuleleApi.getPlayer).toHaveBeenCalledWith('guild-1');
    unmount();
  });

  it('passes autoFadeIn as 4th argument to UkuleleApi.play in handleLoadDefault and handleAddTrack', async () => {
    const { getByText, getByPlaceholderText, unmount } = render(<AudioControllerScreen />);
    await flushMicrotasks();

    // Initial getPlayer returned trackFade: true -> autoFadeIn === true
    fireEvent.press(getByText('Load Default'));
    await flushMicrotasks();

    expect(UkuleleApi.play).toHaveBeenCalledWith('guild-1', '', 'chan-1', true, true);

    const input = getByPlaceholderText('Paste URL, file, or folder path...');
    fireEvent.changeText(input, 'https://youtube.com/watch?v=abc');
    await act(async () => {
      fireEvent(input, 'submitEditing');
    });
    await flushMicrotasks();

    expect(UkuleleApi.play).toHaveBeenCalledWith('guild-1', 'https://youtube.com/watch?v=abc', 'chan-1', true, true);
    unmount();
  });

  it('does not force-disconnect healthy WebSockets on web tab focus and only reconnects on native after >20s background or disconnect', async () => {
    // 1. Web platform: should not register force-disconnect on AppState focus
    Platform.OS = 'web';
    const webRender = render(<AudioControllerScreen />);
    await flushMicrotasks();
    expect(appStateListener).toBeNull();
    expect(WebSocketService.forceReconnect).not.toHaveBeenCalled();
    webRender.unmount();

    // 2. Native platform: only force-reconnect if disconnected or backgrounded > 20s
    Platform.OS = 'ios';
    (WebSocketService.isConnected as jest.Mock).mockReturnValue(true);
    const nativeRender = render(<AudioControllerScreen />);
    await flushMicrotasks();
    expect(appStateListener).not.toBeNull();

    // Brief 5s background -> should NOT force-disconnect healthy socket
    act(() => {
      appStateListener?.('background');
      jest.advanceTimersByTime(5000);
      appStateListener?.('active');
    });
    expect(WebSocketService.forceReconnect).not.toHaveBeenCalled();

    // Long 25s background -> SHOULD force-reconnect
    act(() => {
      appStateListener?.('background');
      jest.advanceTimersByTime(25000);
      appStateListener?.('active');
    });
    expect(WebSocketService.forceReconnect).toHaveBeenCalledTimes(1);

    // Disconnected socket on active -> SHOULD force-reconnect immediately
    (WebSocketService.isConnected as jest.Mock).mockReturnValue(false);
    act(() => {
      appStateListener?.('active');
    });
    expect(WebSocketService.forceReconnect).toHaveBeenCalledTimes(2);

    nativeRender.unmount();
  });

  it('shows warning badge when lastCanary failed, prompts on empty channel, and passes channelId on resume when disconnected', async () => {
    (UkuleleApi.getChannels as jest.Mock).mockResolvedValue([
      { id: 'chan-1', name: 'General', memberCount: 0, containsOwner: false },
    ]);
    (UkuleleApi.getPlayer as jest.Mock).mockResolvedValue({
      guildId: 'guild-1',
      isPaused: true,
      volume: 500,
      repeatTrack: false,
      queueLooping: false,
      currentTrack: {
        title: 'Restored Song',
        author: 'Artist',
        uri: 'http://example.com/song.mp3',
        duration: 180000,
        position: 30000,
        isReplayGain: false,
        replayGainDb: null,
      },
      remainingDuration: 150000,
      minVolume: 0,
      maxVolume: 800,
      isReplayGainEnabled: true,
      queueSize: 1,
      channelId: null,
      trackFade: false,
      isFadedOut: false,
    });
    (UkuleleApi.getDiagnostics as jest.Mock).mockResolvedValue({
      version: '2.30.9',
      uptimeMs: 1000,
      javaVersion: '25.0.5.1',
      jda: { shardsTotal: 1, shardsConnected: 1, averageGatewayPingMs: 50 },
      jvm: { heapUsedMb: 100, heapMaxMb: 1024 },
      cache: { enabled: false, usedMb: 0, maxMb: 0, entryCount: 0 },
      lastCanary: {
        ok: false,
        latencyMs: 5000,
        trackTitle: null,
        source: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
        error: 'Canary failed',
        checkedAtEpochMs: 1700000000000,
      },
    });

    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
      const confirmBtn = buttons?.find(b => b.style !== 'cancel');
      confirmBtn?.onPress?.();
    });

    const { getByTestId, getByText, unmount } = render(<AudioControllerScreen />);
    await flushMicrotasks();

    expect(getByTestId('diagnostics-warning-badge')).toBeTruthy();
    expect(getByText('Restored Song')).toBeTruthy();

    fireEvent.press(getByTestId('play-pause-button'));
    await flushMicrotasks();

    expect(alertSpy).toHaveBeenCalledWith(
      'Channel is Empty',
      expect.any(String),
      expect.any(Array),
      { cancelable: false }
    );
    expect(UkuleleApi.resume).toHaveBeenCalledWith('guild-1', 'chan-1', true);

    alertSpy.mockRestore();
    unmount();
  });

  it('pauses all API/WS traffic when token is missing and resumes after saving token', async () => {
    let storedToken: string | undefined;
    (getApiToken as jest.Mock).mockImplementation(() => storedToken);
    (hydrateApiToken as jest.Mock).mockImplementation(async () => storedToken);
    (setApiToken as jest.Mock).mockImplementation((t: string) => { storedToken = t; });

    const { getByTestId, unmount } = render(<AudioControllerScreen />);
    await flushMicrotasks();

    expect(UkuleleApi.getConfig).not.toHaveBeenCalled();
    expect(UkuleleApi.getGuilds).not.toHaveBeenCalled();
    expect(WebSocketService.connect).not.toHaveBeenCalled();

    fireEvent.changeText(getByTestId('token-input'), 'fresh-token');
    fireEvent.press(getByTestId('token-save-button'));
    await flushMicrotasks();

    expect(setApiToken).toHaveBeenCalledWith('fresh-token');
    expect(UkuleleApi.getGuilds).toHaveBeenCalled();
    expect(WebSocketService.connect).toHaveBeenCalledWith(
      'http://localhost:8080',
      expect.any(Function),
      expect.any(Function),
      expect.any(Function)
    );
    unmount();
  });

  it('halts polling and disconnects WebSocket on 401 UnauthorizedError', async () => {
    (UkuleleApi.getGuilds as jest.Mock).mockRejectedValueOnce(new UnauthorizedError('Bad token'));

    const { getByTestId, unmount } = render(<AudioControllerScreen />);
    await flushMicrotasks();

    expect(WebSocketService.disconnect).toHaveBeenCalled();
    expect(getByTestId('token-error-text')).toBeTruthy();
    unmount();
  });

  it('reconnects WebSocket when token is updated via header key button while already connected', async () => {
    const { getByTestId, unmount } = render(<AudioControllerScreen />);
    await flushMicrotasks();

    expect(WebSocketService.connect).toHaveBeenCalledTimes(1);

    fireEvent.press(getByTestId('token-settings-button'));
    fireEvent.changeText(getByTestId('token-input'), 'rotated-token');
    fireEvent.press(getByTestId('token-save-button'));
    await flushMicrotasks();

    expect(setApiToken).toHaveBeenCalledWith('rotated-token');
    expect(WebSocketService.disconnect).toHaveBeenCalled();
    expect(WebSocketService.connect).toHaveBeenCalledTimes(2);
    unmount();
  });

  it('subscribes to /events on connect and re-subscribes after tokenEpoch rotation, shows/auto-dismisses error banner, and ignores unknown event types', async () => {
    const callbacksByTopic: Record<string, (data: any) => void> = {};
    let wsOnConnect: (() => void) | undefined;
    (WebSocketService.connect as jest.Mock).mockImplementation((_url, onConnect) => {
      wsOnConnect = onConnect;
    });
    (WebSocketService.subscribe as jest.Mock).mockImplementation((topic: string, cb: (data: any) => void) => {
      callbacksByTopic[topic] = cb;
    });

    const { getByTestId, queryByTestId, getByText, unmount } = render(<AudioControllerScreen />);
    await flushMicrotasks();

    await act(async () => {
      wsOnConnect?.();
    });
    expect(WebSocketService.subscribe).toHaveBeenCalledWith('/topic/player/guild-1', expect.any(Function));
    expect(WebSocketService.subscribe).toHaveBeenCalledWith('/topic/player/guild-1/events', expect.any(Function));

    // Ignore unknown event types
    await act(async () => {
      callbacksByTopic['/topic/player/guild-1/events']({
        id: 'evt-info',
        type: 'INFO',
        code: 'NOTICE',
        source: 'Track',
        message: 'Should be ignored',
        timestampMs: Date.now(),
      });
    });
    expect(queryByTestId('error-banner')).toBeNull();

    // Show ERROR event in non-blocking banner
    await act(async () => {
      callbacksByTopic['/topic/player/guild-1/events']({
        id: 'evt-err-1',
        type: 'ERROR',
        code: 'LOAD_FAILED',
        source: 'https://youtu.be/bad',
        message: 'Video unavailable',
        timestampMs: Date.now(),
      });
    });
    expect(getByTestId('error-banner')).toBeTruthy();
    expect(getByText('Video unavailable')).toBeTruthy();

    // Auto-dismiss after 7s
    await act(async () => {
      jest.advanceTimersByTime(7000);
    });
    expect(queryByTestId('error-banner')).toBeNull();

    // Token rotation reconnects and re-subscribes to /events
    (WebSocketService.subscribe as jest.Mock).mockClear();
    fireEvent.press(getByTestId('token-settings-button'));
    fireEvent.changeText(getByTestId('token-input'), 'rotated-token-2');
    fireEvent.press(getByTestId('token-save-button'));
    await flushMicrotasks();

    await act(async () => {
      wsOnConnect?.();
    });
    expect(WebSocketService.subscribe).toHaveBeenCalledWith('/topic/player/guild-1/events', expect.any(Function));
    unmount();
  });

  it('dedupes polling status.lastError via lastSeenErrorIdRef and surfaces swallowed errors with rollback', async () => {
    (UkuleleApi.getConfig as jest.Mock).mockResolvedValue({
      useWebsockets: false,
      pollIntervalFast: 2500,
      pollIntervalSlow: 5000,
    });
    (UkuleleApi.getPlayer as jest.Mock).mockResolvedValue({
      guildId: 'guild-1',
      isPaused: false,
      volume: 500,
      repeatTrack: false,
      queueLooping: false,
      currentTrack: {
        title: 'Battle Theme',
        author: 'Composer',
        uri: 'http://example.com/battle.mp3',
        duration: 180000,
        position: 5000,
        isReplayGain: false,
        replayGainDb: null,
      },
      remainingDuration: 175000,
      minVolume: 0,
      maxVolume: 800,
      isReplayGainEnabled: true,
      queueSize: 2,
      channelId: 'chan-1',
      trackFade: false,
      isFadedOut: false,
      isDucked: false,
      historySize: 1,
      lastError: {
        id: 'poll-err-1',
        type: 'ERROR',
        code: 'TRACK_EXCEPTION',
        source: 'Battle Theme',
        message: 'Decoder error',
        timestampMs: 1700000000000,
      },
    });

    const { getByTestId, queryByTestId, getByText, unmount } = render(<AudioControllerScreen />);
    await flushMicrotasks();

    expect(getByTestId('error-banner')).toBeTruthy();
    expect(getByText('Decoder error')).toBeTruthy();

    // Tap to dismiss
    fireEvent.press(getByTestId('error-banner'));
    expect(queryByTestId('error-banner')).toBeNull();

    // Next poll returns the same error id -> must NOT reappear
    await act(async () => {
      jest.advanceTimersByTime(2500);
    });
    await flushMicrotasks();
    expect(queryByTestId('error-banner')).toBeNull();

    // setDuck failure reverts optimistic state and displays error banner
    (UkuleleApi.setDuck as jest.Mock).mockRejectedValueOnce(new Error('Duck rejected'));
    fireEvent.press(getByTestId('duck-button'));
    await flushMicrotasks();
    expect(getByTestId('duck-button').props.accessibilityState?.selected).toBe(false);
    expect(getByText('Duck rejected')).toBeTruthy();
    unmount();
  });

  it('handles previous track (with lastSeekTime reset), playNext, duck suppression, fade-skip in-flight guard, and cipher warning badge', async () => {
    let statusCallback: ((status: any) => void) | undefined;
    let wsOnConnect: (() => void) | undefined;
    (WebSocketService.connect as jest.Mock).mockImplementation((_url, onConnect) => {
      wsOnConnect = onConnect;
    });
    (WebSocketService.subscribe as jest.Mock).mockImplementation((topic: string, cb: (data: any) => void) => {
      if (topic === '/topic/player/guild-1') {
        statusCallback = cb;
      }
    });

    (UkuleleApi.getPlayer as jest.Mock).mockResolvedValue({
      guildId: 'guild-1',
      isPaused: false,
      volume: 500,
      repeatTrack: false,
      queueLooping: false,
      currentTrack: {
        title: 'Current Track',
        author: 'Artist',
        uri: 'http://example.com/current.mp3',
        duration: 180000,
        position: 45000,
        isReplayGain: false,
        replayGainDb: null,
      },
      remainingDuration: 135000,
      minVolume: 0,
      maxVolume: 800,
      isReplayGainEnabled: true,
      queueSize: 1,
      channelId: 'chan-1',
      trackFade: false,
      isFadedOut: false,
      isDucked: false,
      historySize: 2,
    });
    (UkuleleApi.getDiagnostics as jest.Mock).mockResolvedValue({
      version: '2.30.9',
      uptimeMs: 1000,
      javaVersion: '25.0.5.1',
      jda: { shardsTotal: 1, shardsConnected: 1, averageGatewayPingMs: 50 },
      jvm: { heapUsedMb: 100, heapMaxMb: 1024 },
      cache: { enabled: false, usedMb: 0, maxMb: 0, entryCount: 0 },
      lastCanary: null,
      cipher: {
        configured: true,
        endpoint: 'https://cipher.example.com:8001',
        ok: false,
        latencyMs: 5000,
        error: 'Timeout',
      },
    });

    const { getByTestId, getByPlaceholderText, getByLabelText, unmount } = render(<AudioControllerScreen />);
    await flushMicrotasks();

    await act(async () => {
      wsOnConnect?.();
    });
    await flushMicrotasks();

    // Header warning badge lights up for failed configured cipher
    expect(getByTestId('diagnostics-warning-badge')).toBeTruthy();

    // Play Next sends playNext=true as 6th arg
    const input = getByPlaceholderText('Paste URL, file, or folder path...');
    fireEvent.changeText(input, 'https://youtube.com/watch?v=next');
    await act(async () => {
      fireEvent.press(getByLabelText('Play next'));
    });
    await flushMicrotasks();
    expect(UkuleleApi.play).toHaveBeenCalledWith('guild-1', 'https://youtube.com/watch?v=next', 'chan-1', false, true, true);

    // Previous resets seek suppression and refetches player + queue
    (UkuleleApi.getPlayer as jest.Mock).mockClear();
    (UkuleleApi.getQueue as jest.Mock).mockClear();
    fireEvent.press(getByTestId('prev-button'));
    await flushMicrotasks();
    expect(UkuleleApi.previous).toHaveBeenCalledWith('guild-1');
    expect(UkuleleApi.getPlayer).toHaveBeenCalled();
    expect(UkuleleApi.getQueue).toHaveBeenCalled();

    // Duck toggle suppresses stale status.isDucked=false for 1.5s
    fireEvent.press(getByTestId('duck-button'));
    await flushMicrotasks();
    expect(UkuleleApi.setDuck).toHaveBeenCalledWith('guild-1', true);
    expect(getByTestId('duck-button').props.accessibilityState?.selected).toBe(true);

    await act(async () => {
      statusCallback?.({
        guildId: 'guild-1',
        isPaused: false,
        volume: 500,
        repeatTrack: false,
        queueLooping: false,
        currentTrack: {
          title: 'Current Track',
          author: 'Artist',
          uri: 'http://example.com/current.mp3',
          duration: 180000,
          position: 46000,
          isReplayGain: false,
          replayGainDb: null,
        },
        remainingDuration: 134000,
        minVolume: 0,
        maxVolume: 800,
        isReplayGainEnabled: true,
        queueSize: 1,
        channelId: 'chan-1',
        trackFade: false,
        isFadedOut: false,
        isDucked: false,
        historySize: 2,
      });
    });
    expect(getByTestId('duck-button').props.accessibilityState?.selected).toBe(true);

    // Fade & Skip sends fade=true and guards against double-click while in flight
    let resolveSkip!: () => void;
    (UkuleleApi.skip as jest.Mock).mockImplementationOnce(() => new Promise<void>(r => { resolveSkip = r; }));
    fireEvent.press(getByTestId('fade-skip-button'));
    fireEvent.press(getByTestId('fade-skip-button'));
    expect(UkuleleApi.skip).toHaveBeenCalledTimes(1);
    expect(UkuleleApi.skip).toHaveBeenCalledWith('guild-1', undefined, true);
    await act(async () => {
      resolveSkip();
    });
    await flushMicrotasks();
    unmount();
  });

  it('opens SearchModal from QueueList and ScenePresetsModal from header to activate preset', async () => {
    (UkuleleApi.getPresets as jest.Mock).mockResolvedValueOnce([
      {
        id: 42,
        guildId: 'guild-1',
        name: 'Campfire',
        tracks: 'local:fire1',
        volume: 350,
        repeatTrack: false,
        queueLooping: true,
        trackFade: true,
        isDucked: false,
        updatedAt: 1700000000000,
      },
    ]);

    const { getByTestId, getByText, unmount } = render(<AudioControllerScreen />);
    await flushMicrotasks();

    // Open SearchModal via QueueList button
    fireEvent.press(getByTestId('open-search-button'));
    expect(getByTestId('search-tab-local')).toBeTruthy();
    fireEvent.press(getByTestId('search-close-button'));

    // Open ScenePresetsModal via header button and activate Campfire
    fireEvent.press(getByTestId('presets-button'));
    await flushMicrotasks();
    expect(getByText('Campfire')).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByTestId('preset-item-42'));
    });
    await flushMicrotasks();

    expect(UkuleleApi.activatePreset).toHaveBeenCalledWith('guild-1', 42, {
      channelId: undefined,
      fade: true,
      allowEmptyChannel: true,
    });
    unmount();
  });

  it('gates TokenModal and API/WS traffic until AsyncStorage token hydration completes on native', async () => {
    (getApiToken as jest.Mock).mockReturnValue(undefined);
    let resolveHydrate!: (token: string | undefined) => void;
    (hydrateApiToken as jest.Mock).mockImplementationOnce(
      () => new Promise<string | undefined>((resolve) => { resolveHydrate = resolve; })
    );

    const { queryByTestId, unmount } = render(<AudioControllerScreen />);
    await flushMicrotasks();

    // Neither API/WS nor TokenModal should fire before hydration resolves
    expect(UkuleleApi.getConfig).not.toHaveBeenCalled();
    expect(UkuleleApi.getGuilds).not.toHaveBeenCalled();
    expect(WebSocketService.connect).not.toHaveBeenCalled();
    expect(queryByTestId('token-input')).toBeNull();

    // Hydrate with a persisted token -> connects cleanly without showing TokenModal
    await act(async () => {
      resolveHydrate('persisted-native-token');
    });
    await flushMicrotasks();

    expect(queryByTestId('token-input')).toBeNull();
    expect(UkuleleApi.getGuilds).toHaveBeenCalled();
    expect(WebSocketService.connect).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('plays SFX from SearchModal without closing it, shows active SFX chip, and stops SFX', async () => {
    (UkuleleApi.getPlayer as jest.Mock).mockResolvedValue({
      guildId: 'guild-1',
      isPaused: false,
      volume: 500,
      repeatTrack: false,
      queueLooping: false,
      currentTrack: {
        title: 'Forest Loop',
        author: 'Ambience',
        uri: 'local:forest',
        duration: 120000,
        position: 5000,
        isReplayGain: false,
        replayGainDb: null,
      },
      activeSfx: {
        title: 'Wolf Howl',
        author: 'SFX',
        uri: 'local:howl',
        duration: 3000,
        position: 500,
        isReplayGain: false,
        replayGainDb: null,
      },
      remainingDuration: 115000,
      minVolume: 0,
      maxVolume: 800,
      isReplayGainEnabled: true,
      queueSize: 0,
      channelId: 'chan-1',
      trackFade: false,
      isFadedOut: false,
    });
    (UkuleleApi.searchLibrary as jest.Mock).mockResolvedValueOnce({
      items: [
        { token: 'local:howl', name: 'Wolf Howl.wav', relativePath: 'SFX/Wolf Howl.wav', isDirectory: false },
      ],
      total: 1,
      offset: 0,
      limit: 50,
      hasMore: false,
      indexedCount: 10,
    });

    const { getByTestId, getByText, queryByTestId, unmount } = render(<AudioControllerScreen />);
    await flushMicrotasks();

    expect(getByTestId('active-sfx-chip')).toBeTruthy();
    expect(getByText('⚡ SFX: Wolf Howl')).toBeTruthy();

    // Open SearchModal and trigger SFX without closing modal
    fireEvent.press(getByTestId('open-search-button'));
    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.press(getByTestId('search-sfx-local:howl'));
      await Promise.resolve();
    });
    expect(UkuleleApi.playSfx).toHaveBeenCalledWith('guild-1', 'local:howl', {
      channelId: undefined,
      allowEmptyChannel: true,
    });
    expect(getByTestId('search-tab-local')).toBeTruthy();

    fireEvent.press(getByTestId('search-close-button'));

    // Stop active SFX from chip
    (UkuleleApi.getPlayer as jest.Mock).mockResolvedValueOnce({
      guildId: 'guild-1',
      isPaused: false,
      volume: 500,
      repeatTrack: false,
      queueLooping: false,
      currentTrack: null,
      activeSfx: null,
      remainingDuration: 0,
      minVolume: 0,
      maxVolume: 800,
      isReplayGainEnabled: true,
      queueSize: 0,
      channelId: 'chan-1',
      trackFade: false,
      isFadedOut: false,
    });
    await act(async () => {
      fireEvent.press(getByTestId('stop-sfx-button'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(UkuleleApi.stopSfx).toHaveBeenCalledWith('guild-1');
    expect(queryByTestId('active-sfx-chip')).toBeNull();
    unmount();
  });
});
