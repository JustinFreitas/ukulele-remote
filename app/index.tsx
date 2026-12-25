import { Config } from '@/constants/Config';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Platform, StatusBar, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AudioPlayer } from '@/components/AudioPlayer';
import { DiagnosticsModal } from '@/components/DiagnosticsModal';
import { ErrorBanner, ErrorBannerData } from '@/components/ErrorBanner';
import { QueueList, Track } from '@/components/QueueList';
import { CurrentPresetCapture, ScenePresetsModal } from '@/components/ScenePresetsModal';
import { SearchModal } from '@/components/SearchModal';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TokenModal } from '@/components/TokenModal';
import { VoiceChannelSelector } from '@/components/VoiceChannelSelector';
import {
  CacheStatsDto,
  clearApiToken,
  DiagnosticsDto,
  getApiBaseUrl,
  getApiToken,
  hasStaticApiToken,
  hydrateApiToken,
  PlayerEventDto,
  ScenePresetDto,
  setApiToken,
  TrackCacheState,
  UkuleleApi,
  UnauthorizedError,
  VoiceChannelDto,
} from '@/constants/ukulele-api';
import { useThemeColor } from '@/hooks/use-theme-color';
import { useWebShortcuts } from '@/hooks/use-web-shortcuts';
import WebSocketService from '@/services/WebSocketService';
import { Ionicons } from '@expo/vector-icons';

if (Platform.OS === 'web') {
  Alert.alert = (title: string, message?: string, buttons?: any[]) => {
    const formattedMessage = message ? `${title}\n\n${message}` : title;
    if (!buttons || buttons.length === 0) {
      window.alert(formattedMessage);
      return;
    }

    const hasCancel = buttons.some(b => b.style === 'cancel' || b.text?.toLowerCase() === 'cancel');
    const cancelButton = buttons.find(b => b.style === 'cancel' || b.text?.toLowerCase() === 'cancel');
    const confirmButton = buttons.find(b => b.style !== 'cancel' && b.text?.toLowerCase() !== 'cancel');

    if (hasCancel && confirmButton) {
      const confirmed = window.confirm(formattedMessage);
      if (confirmed) {
        if (confirmButton.onPress) {
          confirmButton.onPress();
        }
      } else if (cancelButton && cancelButton.onPress) {
        cancelButton.onPress();
      }
    } else {
      window.alert(formattedMessage);
      const okButton = buttons[0];
      if (okButton && okButton.onPress) {
        okButton.onPress();
      }
    }
  };
}

export default function AudioControllerScreen() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.5);
  const [queue, setQueue] = useState<Track[]>([]);
  const [currentTrack, setCurrentTrack] = useState<string | null>(null);
  const [activeSfx, setActiveSfx] = useState<string | null>(null);
  const [currentTrackUri, setCurrentTrackUri] = useState<string | null>(null);
  const [currentTrackCacheState, setCurrentTrackCacheState] = useState<TrackCacheState>(null);
  const [cacheStats, setCacheStats] = useState<CacheStatsDto | null>(null);
  const [serverStats, setServerStats] = useState({ minVolume: 0, maxVolume: 80, isReplayGain: false, replayGainDb: null as number | null, isReplayGainEnabled: false, queueSize: 0 });
  const [useWebsockets, setUseWebsockets] = useState(false);
  const [guildId, setGuildId] = useState<string | null>(null);
  const [repeat, setRepeat] = useState(false);
  const [loop, setLoop] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [unauthorizedAttempts, setUnauthorizedAttempts] = useState(0);
  const [diagnosticsVisible, setDiagnosticsVisible] = useState(false);
  const [searchVisible, setSearchVisible] = useState(false);
  const [presetsVisible, setPresetsVisible] = useState(false);
  const [activePresetId, setActivePresetId] = useState<number | null>(null);
  const [lastDiagnostics, setLastDiagnostics] = useState<DiagnosticsDto | null>(null);
  const [bannerError, setBannerError] = useState<ErrorBannerData | null>(null);
  const lastSeenErrorIdRef = useRef<string | null>(null);
  const [historySize, setHistorySize] = useState(0);
  const [isDucked, setIsDucked] = useState(false);
  const lastDuckUpdate = useRef<number>(0);
  const [isFadeSkipping, setIsFadeSkipping] = useState(false);
  const fadeSkipInFlightRef = useRef<boolean>(false);
  const [tokenHydrated, setTokenHydrated] = useState<boolean>(() => Platform.OS === 'web' || Boolean(getApiToken()));
  const [authRequired, setAuthRequired] = useState<boolean>(() => !getApiToken());
  const [tokenModalVisible, setTokenModalVisible] = useState<boolean>(() => !getApiToken());
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [tokenEpoch, setTokenEpoch] = useState(0);
  const tokenHydratedRef = useRef<boolean>(tokenHydrated);
  const authRequiredRef = useRef<boolean>(authRequired);
  const headerIconColor = useThemeColor({}, 'icon');

  // Seek bar state
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const lastVolumeUpdate = useRef(0);
  const lastSeekTime = useRef(0);

  // Polling intervals (overridden by server config when available)
  const pollIntervalFast = useRef(Config.POLL_INTERVAL_FAST);
  const pollIntervalSlow = useRef(Config.POLL_INTERVAL_SLOW);

  // Mirror connectionStatus and useWebsockets into refs so polling loops and
  // callbacks can read live values without stale closures or effect churn.
  const connectionStatusRef = useRef(connectionStatus);
  const useWebsocketsRef = useRef(useWebsockets);
  const guildIdRef = useRef(guildId);

  const configLoadedRef = useRef(false);
  const configPromiseRef = useRef<Promise<{ useWebsockets: boolean; pollIntervalFast: number; pollIntervalSlow: number }> | null>(null);
  const backgroundedAtRef = useRef<number | null>(null);

  // Ref to hold the latest player status & event handlers to avoid stale closures
  const statusUpdateRef = useRef<(status: any) => void>(() => {});
  const playerEventRef = useRef<(event: PlayerEventDto) => void>(() => {});

  // Fade state
  const [autoFadeIn, setAutoFadeIn] = useState(false);
  const [isFadedOut, setIsFadedOut] = useState(false);
  const lastFadeUpdate = useRef<number>(0);
  const lastTrackId = useRef<string | null>(null);
  const lastQueueSize = useRef<number>(0);
  const lastQueuedInMemoryCount = useRef<number>(-1);
  const lastPrefetchingCount = useRef<number>(-1);
  const cacheQueueRefreshTimeout = useRef<any>(null);
  const queueRef = useRef<Track[]>(queue);
  const autoFadeInRef = useRef<boolean>(autoFadeIn);
  const isMountedRef = useRef<boolean>(true);
  const actionTimeouts = useRef<any[]>([]);
  const scheduleTimeout = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      actionTimeouts.current = actionTimeouts.current.filter(t => t !== id);
      if (isMountedRef.current) fn();
    }, ms);
    actionTimeouts.current.push(id);
  };
  
  // Volume throttling refs
  const lastVolumeApiCall = useRef<number>(0);
  const volumeDebounceTimeout = useRef<any>(null);
  const pendingVolumeInt = useRef<number | null>(null);

  // Channels
  const [channels, setChannels] = useState<VoiceChannelDto[]>([]);
  const channelsRef = useRef<VoiceChannelDto[]>(channels);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const selectedChannelIdRef = useRef<string | null>(selectedChannelId);
  const [connectedChannelId, setConnectedChannelId] = useState<string | null>(null);
  const connectedChannelIdRef = useRef<string | null>(connectedChannelId);

  useEffect(() => {
    tokenHydratedRef.current = tokenHydrated;
    authRequiredRef.current = authRequired;
    connectionStatusRef.current = connectionStatus;
    useWebsocketsRef.current = useWebsockets;
    guildIdRef.current = guildId;
    queueRef.current = queue;
    autoFadeInRef.current = autoFadeIn;
    channelsRef.current = channels;
    selectedChannelIdRef.current = selectedChannelId;
    connectedChannelIdRef.current = connectedChannelId;
  });

  // Component mount lifecycle cleanup
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      actionTimeouts.current.forEach(clearTimeout);
      actionTimeouts.current = [];
      if (volumeDebounceTimeout.current) {
        clearTimeout(volumeDebounceTimeout.current);
      }
      if (cacheQueueRefreshTimeout.current) {
        clearTimeout(cacheQueueRefreshTimeout.current);
      }
    };
  }, []);

  useEffect(() => {
    if (tokenHydrated) return;
    let active = true;
    void hydrateApiToken().then(token => {
      if (!active || !isMountedRef.current) return;
      const missing = !token;
      tokenHydratedRef.current = true;
      authRequiredRef.current = missing;
      setAuthRequired(missing);
      setTokenModalVisible(missing);
      setTokenHydrated(true);
    });
    return () => {
      active = false;
    };
  }, [tokenHydrated]);

  const ensureConfig = async (): Promise<{ useWebsockets: boolean; pollIntervalFast: number; pollIntervalSlow: number }> => {
    if (configLoadedRef.current) {
      return {
        useWebsockets: useWebsocketsRef.current,
        pollIntervalFast: pollIntervalFast.current,
        pollIntervalSlow: pollIntervalSlow.current,
      };
    }
    if (!configPromiseRef.current) {
      configPromiseRef.current = UkuleleApi.getConfig()
        .then(config => {
          configLoadedRef.current = true;
          useWebsocketsRef.current = config.useWebsockets;
          if (isMountedRef.current) {
            setUseWebsockets(config.useWebsockets);
          }
          if (config.pollIntervalFast > 0) pollIntervalFast.current = config.pollIntervalFast;
          if (config.pollIntervalSlow > 0) pollIntervalSlow.current = config.pollIntervalSlow;
          return config;
        })
        .finally(() => {
          configPromiseRef.current = null;
        });
    }
    return configPromiseRef.current;
  };

  // Dead Reckoning Effect
  useEffect(() => {
    let interval: any;
    if (isPlaying && duration > 0) {
      interval = setInterval(() => {
        setPosition(p => Math.min(p + 100, duration));
      }, 100);
    }
    return () => clearInterval(interval);
  }, [isPlaying, duration]);

  const fetchChannels = async (gid: string) => {
    try {
      const chans = await UkuleleApi.getChannels(gid);
      setChannels(chans);
      if (chans.length > 0 && !selectedChannelIdRef.current) {
        setSelectedChannelId(chans[0].id); // Select the first channel by default
      }
    } catch (e) { console.error("Failed to fetch channels", e); }
  };

  const dismissErrorBanner = useCallback(() => {
    setBannerError(null);
  }, []);

  const showErrorBanner = useCallback((title: string, message: string, dedupeId?: string) => {
    if (dedupeId) {
      if (lastSeenErrorIdRef.current === dedupeId) {
        return;
      }
      lastSeenErrorIdRef.current = dedupeId;
    }
    const id = dedupeId || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    if (!isMountedRef.current) return;
    setBannerError({ id, title, message });
    scheduleTimeout(() => {
      setBannerError(prev => (prev?.id === id ? null : prev));
    }, 7000);
  }, []);

  const handlePlayerEvent = (event: PlayerEventDto) => {
    if (!event || typeof event !== 'object') return;
    if (event.type !== 'ERROR') return;
    const title = event.source ? `Playback Error · ${event.source}` : 'Playback Error';
    showErrorBanner(title, event.message || 'Unknown playback error', event.id);
  };

  const handleDiagnosticsUpdated = useCallback((diag: DiagnosticsDto) => {
    setLastDiagnostics(diag);
  }, []);

  const fetchDiagnosticsSummary = useCallback(async () => {
    try {
      const diag = await UkuleleApi.getDiagnostics();
      if (isMountedRef.current) {
        setLastDiagnostics(diag);
      }
    } catch {
      // Non-blocking background check for header warning badge
    }
  }, []);

  const handleUnauthorized = (message?: string) => {
    if (hasStaticApiToken()) {
      setConnectionStatus('error');
      setErrorMessage(message || 'Unauthorized (401)');
      return;
    }
    authRequiredRef.current = true;
    setAuthRequired(true);
    setTokenError(message || 'API token required or invalid (401).');
    setTokenModalVisible(true);
    WebSocketService.disconnect();
    setConnectionStatus('error');
    setErrorMessage('Authentication required');
  };

  const handleSaveToken = (token: string) => {
    WebSocketService.disconnect();
    setApiToken(token);
    setTokenError(null);
    tokenHydratedRef.current = true;
    setTokenHydrated(true);
    authRequiredRef.current = false;
    setAuthRequired(false);
    setTokenModalVisible(false);
    setConnectionStatus('connecting');
    setErrorMessage(null);
    configLoadedRef.current = false;
    setTokenEpoch(e => e + 1);
  };

  const handleClearToken = () => {
    WebSocketService.disconnect();
    clearApiToken();
    authRequiredRef.current = true;
    setAuthRequired(true);
    guildIdRef.current = null;
    setGuildId(null);
    setTokenError(null);
    setTokenModalVisible(true);
    setConnectionStatus('error');
    setErrorMessage('Authentication required');
  };

  const loadGuilds = async () => {
    try {
      const guilds = await UkuleleApi.getGuilds();
      if (!isMountedRef.current) return;
      if (guilds.length > 0) {
        try {
          await ensureConfig();
        } catch {
          // Server is reachable (getGuilds succeeded) so fall back to polling without re-fetching config
          configLoadedRef.current = true;
          useWebsocketsRef.current = false;
        }
        if (!isMountedRef.current) return;
        // Find a guild that is playing, or default to the first one
        const activeGuild = guilds.find(g => g.isPlaying) || guilds[0];
        guildIdRef.current = activeGuild.id;
        setGuildId(activeGuild.id);
        void fetchChannels(activeGuild.id); // Fetch channels for the selected guild
        if (!useWebsocketsRef.current) {
          setConnectionStatus('connected');
        }
        void fetchPlayerState(activeGuild.id);
        void fetchQueue(activeGuild.id);
        void fetchSecurityStats();
      }

    } catch (e: any) {
      if (!isMountedRef.current) return;
      if (e instanceof UnauthorizedError || e?.status === 401) {
        handleUnauthorized(e.message);
        return;
      }
      console.error('Failed to load guilds', e);
      setConnectionStatus('error');
      setErrorMessage(e.message || "Failed to connect to server");
    }
  };

  const fetchPlayerState = async (overrideGuildId?: string) => {
    const targetId = overrideGuildId || guildId;
    if (!targetId) return;
    try {
      const status = await UkuleleApi.getPlayer(targetId);
      // console.log("DEBUG: fetchPlayerState status:", JSON.stringify(status));
      statusUpdateRef.current(status);
    } catch (e: any) {
      if (e instanceof UnauthorizedError || e?.status === 401) {
        handleUnauthorized(e.message);
        return;
      }
      console.error("fetchPlayerState error:", e);
      setConnectionStatus('error');
      let msg = e.message || "Unknown error";
      if (msg.includes("Network request failed") || msg.includes("timeout")) {
        msg = "Server unreachable or offline";
      }
      setErrorMessage(msg);
    }
  };

  const handlePlayerStatusUpdate = (status: any) => {
    // console.log("DEBUG: Handling status update", status);
    if (connectionStatusRef.current === 'error' && (!useWebsocketsRef.current || WebSocketService.isConnected())) {
      setConnectionStatus('connected');
      setErrorMessage(null);
    }

    setIsPlaying(!status.isPaused);

    // Position Sync
    // Only sync if difference is significant (>2s) to avoid jitter fighting local interpolation.
    // Also ignore updates for 3s after a user seek to prevent optimistic state fightback.
    if (status.currentTrack) {
      setDuration(status.currentTrack.duration);
      // eslint-disable-next-line react-hooks/purity
      if (Date.now() - lastSeekTime.current > 3000) {
        if (Math.abs(status.currentTrack.position - position) > 2000) {
          setPosition(status.currentTrack.position);
        }
      }
    } else {
      setDuration(0);
      setPosition(0);
    }

    // Volume Sync
    // eslint-disable-next-line react-hooks/purity
    if (Date.now() - lastVolumeUpdate.current > 2000) {
      setVolume(status.volume / 1000);
    }

    setRepeat(status.repeatTrack);
    setLoop(status.queueLooping);

    // Track change, Queue Size, & Background Prefetch State Sync
    const newTrackId = status.currentTrack?.uri || null;
    const nextCacheStats: CacheStatsDto | null = status.cacheStats ?? null;
    const nextInMem = nextCacheStats?.queuedInMemoryCount ?? -1;
    const nextPrefetching = nextCacheStats?.prefetchingCount ?? -1;

    if (newTrackId !== lastTrackId.current) {
      lastFadeUpdate.current = 0;
      lastTrackId.current = newTrackId;
      if (status.queueSize !== undefined) {
        lastQueueSize.current = status.queueSize;
      }
      lastQueuedInMemoryCount.current = nextInMem;
      lastPrefetchingCount.current = nextPrefetching;
      if (cacheQueueRefreshTimeout.current) {
        clearTimeout(cacheQueueRefreshTimeout.current);
        cacheQueueRefreshTimeout.current = null;
      }
      void fetchQueue(status.guildId);
    } else if (status.queueSize !== undefined && status.queueSize !== lastQueueSize.current) {
      lastQueueSize.current = status.queueSize;
      lastQueuedInMemoryCount.current = nextInMem;
      lastPrefetchingCount.current = nextPrefetching;
      if (cacheQueueRefreshTimeout.current) {
        clearTimeout(cacheQueueRefreshTimeout.current);
        cacheQueueRefreshTimeout.current = null;
      }
      void fetchQueue(status.guildId);
    } else if (
      nextInMem !== lastQueuedInMemoryCount.current ||
      nextPrefetching !== lastPrefetchingCount.current
    ) {
      lastQueuedInMemoryCount.current = nextInMem;
      lastPrefetchingCount.current = nextPrefetching;
      if (!cacheQueueRefreshTimeout.current) {
        const targetGuildId = status.guildId;
        cacheQueueRefreshTimeout.current = setTimeout(() => {
          cacheQueueRefreshTimeout.current = null;
          if (isMountedRef.current) {
            void fetchQueue(targetGuildId);
          }
        }, 1500);
      }
    }

    // eslint-disable-next-line react-hooks/purity
    if (Date.now() - lastFadeUpdate.current > 1500) {
      if (status.trackFade !== undefined) {
        setAutoFadeIn(status.trackFade);
      }
      if (status.isFadedOut !== undefined) {
        setIsFadedOut(status.isFadedOut);
      }
    }
    // eslint-disable-next-line react-hooks/purity
    if (Date.now() - lastDuckUpdate.current > 1500 && status.isDucked !== undefined) {
      setIsDucked(status.isDucked);
    }
    if (status.historySize !== undefined) {
      setHistorySize(status.historySize);
    } else if (status.canGoPrevious !== undefined) {
      setHistorySize(status.canGoPrevious ? 1 : 0);
    }
    if (status.lastError && status.lastError.id) {
      handlePlayerEvent(status.lastError);
    }
    if (status.activePresetId !== undefined) {
      setActivePresetId(status.activePresetId ?? null);
    }
    if (status.activeSfx !== undefined) {
      setActiveSfx(status.activeSfx?.title ?? null);
    }
    setCurrentTrack(status.currentTrack?.title || null);
    setCurrentTrackUri(status.currentTrack?.uri || null);
    setCurrentTrackCacheState(status.currentTrack?.cacheState ?? null);
    setCacheStats(nextCacheStats);
    if (status.minVolume !== undefined) {
      setServerStats({
        minVolume: status.minVolume,
        maxVolume: status.maxVolume,
        isReplayGain: status.currentTrack?.isReplayGain || false,
        replayGainDb: status.currentTrack?.replayGainDb ?? null,
        isReplayGainEnabled: status.isReplayGainEnabled,
        queueSize: status.queueSize || 0
      });
    }

    // Sync Connected & Selected Channel IDs
    const nextConnected = status.channelId ?? null;
    connectedChannelIdRef.current = nextConnected;
    setConnectedChannelId((prev) => (prev !== nextConnected ? nextConnected : prev));
    if (status.channelId) {
      setSelectedChannelId((prev) => (prev !== status.channelId ? status.channelId : prev));
    }
  };

  const fetchSecurityStats = async () => {
    try {
      const stats = await UkuleleApi.getSecurityStats();
      setUnauthorizedAttempts(stats.unauthorizedAttempts);
    } catch {
      // console.warn("Failed to fetch security stats");
    }
  };

  const fetchQueue = useCallback(async (overrideGuildId?: string) => {
    const targetId = overrideGuildId || guildIdRef.current;
    if (!targetId) return;
    try {
      const tracks = await UkuleleApi.getQueue(targetId);
      if (!isMountedRef.current) return;
      const counts = new Map<string, number>();
      setQueue(tracks.map((t) => {
        const occ = counts.get(t.uri) || 0;
        counts.set(t.uri, occ + 1);
        return {
          id: `${t.uri}#${occ}`,
          title: t.title,
          artist: t.author,
          uri: t.uri,
          cacheState: t.cacheState ?? null,
        };
      }));
    } catch {
      // console.warn("Failed to fetch queue");
    }
  }, []);

  useEffect(() => {
    statusUpdateRef.current = handlePlayerStatusUpdate;
    playerEventRef.current = handlePlayerEvent;
  });

  // AppState Reconnection
  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }

    const subscription = AppState.addEventListener('change', nextAppState => {
      if (nextAppState === 'background' || nextAppState === 'inactive') {
        if (backgroundedAtRef.current === null) {
          backgroundedAtRef.current = Date.now();
        }
      } else if (nextAppState === 'active') {
        if (!tokenHydratedRef.current || authRequiredRef.current) return;
        const backgroundedAt = backgroundedAtRef.current;
        backgroundedAtRef.current = null;
        const wasBackgroundedLong = backgroundedAt !== null && Date.now() - backgroundedAt > 20000;
        if (useWebsocketsRef.current && (!WebSocketService.isConnected() || wasBackgroundedLong)) {
          WebSocketService.forceReconnect();
        }
        if (guildIdRef.current) {
          void fetchChannels(guildIdRef.current);
        }
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!guildId || !tokenHydrated || authRequired) return;
    const pollDiag = () => {
      void UkuleleApi.getDiagnostics()
        .then(diag => {
          if (isMountedRef.current) {
            setLastDiagnostics(diag);
          }
        })
        .catch(() => {});
    };
    pollDiag();
    const diagInterval = setInterval(pollDiag, 300000);
    return () => clearInterval(diagInterval);
  }, [guildId, tokenHydrated, authRequired, tokenEpoch]);

  useEffect(() => {
    let isMounted = true;
    let statusTimeout: any;
    let queueTimeout: any;

    if (!tokenHydrated || authRequired) {
      clearTimeout(statusTimeout);
      clearTimeout(queueTimeout);
      WebSocketService.disconnect();
      return () => {
        isMounted = false;
        clearTimeout(statusTimeout);
        clearTimeout(queueTimeout);
      };
    }

    const runStatusLoop = async () => {
      if (!isMounted || authRequiredRef.current) return;

      try {
        if (guildId) {
          await fetchPlayerState();
        } else {
          await loadGuilds();
        }
      } catch (e) {
        console.warn("Polling error:", e);
      }

      if (isMounted && !authRequiredRef.current && (!guildId ? !guildIdRef.current : true)) {
        statusTimeout = setTimeout(runStatusLoop, pollIntervalFast.current);
      }
    };

    const runQueueLoop = async () => {
      if (!isMounted || authRequiredRef.current) return;

      try {
        if (guildId) {
          await fetchQueue(guildId);
          await fetchSecurityStats();
          // Always fetch player state over HTTP if WebSocket is disabled, disconnected, or in error
          if (!useWebsocketsRef.current || connectionStatusRef.current !== 'connected') {
            await fetchPlayerState();
          }
        }
      } catch (e) {
        console.warn("Queue polling error:", e);
      }

      if (isMounted && !authRequiredRef.current) {
        queueTimeout = setTimeout(runQueueLoop, pollIntervalSlow.current);
      }
    };

    if (!guildId) {
      void ensureConfig().catch(e => {
        if (e instanceof UnauthorizedError || e?.status === 401) {
          handleUnauthorized(e.message);
          return;
        }
        console.warn("Failed to fetch config, defaulting to polling", e);
      });
      void (async () => {
        await loadGuilds();
        if (isMounted && !authRequiredRef.current && !guildIdRef.current) {
          statusTimeout = setTimeout(runStatusLoop, pollIntervalFast.current);
        }
      })();

      return () => {
        isMounted = false;
        clearTimeout(statusTimeout);
        clearTimeout(queueTimeout);
      };
    }

    const setupConnection = async () => {
      try {
        const config = await ensureConfig();
        if (!isMounted) return;

        if (config.useWebsockets) {
          console.log("Switching to WebSocket mode");
          const wsBase = getApiBaseUrl().replace(/\/api\/?$/, '');
          WebSocketService.connect(
            wsBase,
            () => {
              if (isMounted) {
                setConnectionStatus('connected');
                setErrorMessage(null);
                void fetchPlayerState();
                void fetchQueue(guildId);
                WebSocketService.subscribe(`/topic/player/${guildId}`, (status: any) => {
                  statusUpdateRef.current(status);
                });
                WebSocketService.subscribe(`/topic/player/${guildId}/events`, (event: any) => {
                  playerEventRef.current(event);
                });
              }
            },
            () => {
              if (isMounted) {
                setConnectionStatus('connecting');
              }
            },
            (err: any) => {
              if (isMounted) {
                console.error("WS Error", err);
                const msg = typeof err === 'string' ? err : err?.message || "WebSocket connection failed";
                if (typeof msg === 'string' && msg.toLowerCase().includes('unauthorized')) {
                  handleUnauthorized(msg);
                  return;
                }
                setConnectionStatus('error');
                setErrorMessage(msg);
              }
            }
          );
        } else {
          console.log("Switching to Polling mode");
          statusTimeout = setTimeout(runStatusLoop, pollIntervalFast.current);
        }
      } catch (e) {
        if (!isMounted) return;
        console.warn("Failed to fetch config, defaulting to polling", e);
        statusTimeout = setTimeout(runStatusLoop, pollIntervalFast.current);
      }

      queueTimeout = setTimeout(() => {
        void runQueueLoop();
      }, pollIntervalSlow.current);
    };

    void setupConnection();

    return () => {
      isMounted = false;
      clearTimeout(statusTimeout);
      clearTimeout(queueTimeout);
      WebSocketService.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guildId, tokenHydrated, authRequired, tokenEpoch]);

  const confirmAsync = (title: string, message: string, confirmText: string): Promise<boolean> =>
    new Promise((resolve) => {
      Alert.alert(
        title,
        message,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: confirmText, onPress: () => resolve(true) },
        ],
        { cancelable: false }
      );
    });

  const isEmptyChannelConflict = (e: any) =>
    typeof e?.message === 'string' && e.message.toLowerCase().includes('no human listeners');

  const confirmVoiceTargetIfDisconnected = async (): Promise<{ proceed: boolean; allowEmptyChannel: boolean }> => {
    if (connectedChannelIdRef.current !== null) {
      return { proceed: true, allowEmptyChannel: true };
    }
    const targetId = selectedChannelIdRef.current;
    if (targetId === 'owner') {
      const hasOwnerMetadata = channelsRef.current.some(c => c.containsOwner !== undefined);
      if (hasOwnerMetadata && !channelsRef.current.some(c => c.containsOwner)) {
        Alert.alert('Owner Not in Voice', 'Join a voice channel first or select a channel manually.');
        return { proceed: false, allowEmptyChannel: false };
      }
      return { proceed: true, allowEmptyChannel: false };
    }
    if (targetId) {
      const ch = channelsRef.current.find(c => c.id === targetId);
      if (ch && ch.memberCount === 0) {
        const confirmed = await confirmAsync(
          'Channel is Empty',
          'No human listeners are in this voice channel. Join anyway?',
          'Join & Play'
        );
        return confirmed ? { proceed: true, allowEmptyChannel: true } : { proceed: false, allowEmptyChannel: false };
      }
    }
    return { proceed: true, allowEmptyChannel: false };
  };

  const handlePlayPause = async () => {
    if (!guildId) return;
    try {
      if (isPlaying) {
        await UkuleleApi.pause(guildId);
      } else {
        const guard = await confirmVoiceTargetIfDisconnected();
        if (!guard.proceed) return;
        const targetChannel = connectedChannelIdRef.current ? undefined : (selectedChannelIdRef.current || undefined);
        try {
          await UkuleleApi.resume(guildId, targetChannel, guard.allowEmptyChannel);
        } catch (e: any) {
          if (isEmptyChannelConflict(e)) {
            const confirmed = await confirmAsync(
              'Channel is Empty',
              'No human listeners are in this voice channel. Join anyway?',
              'Join & Play'
            );
            if (!confirmed) return;
            await UkuleleApi.resume(guildId, targetChannel, true);
          } else {
            throw e;
          }
        }
      }
      setIsPlaying(!isPlaying);
    } catch (e: any) {
      console.error(e);
      Alert.alert('Playback Error', e.message);
    }
  };

  const handleNext = async () => {
    if (!guildId) return;
    try {
      await UkuleleApi.skip(guildId);
      await fetchPlayerState();
    } catch (e: any) {
      console.error(e);
      showErrorBanner('Skip Failed', e?.message || 'Failed to skip track');
    }
  };

  const handlePrev = async () => {
    if (!guildId) return;
    lastSeekTime.current = 0;
    try {
      await UkuleleApi.previous(guildId);
      lastSeekTime.current = 0;
      await fetchPlayerState();
      await fetchQueue();
    } catch (e: any) {
      console.error(e);
      showErrorBanner('Previous Track Failed', e?.message || 'Failed to go to previous track');
    }
  };

  const handleVolumeChange = async (newVol: number) => {
    if (!guildId) return;
    const clampedVol = Math.max(0, Math.min(1, newVol));
    if (clampedVol > 0 && isFadedOut) {
      setIsFadedOut(false);
    }
    const volInt = Math.round(clampedVol * 1000);
    
    // Update local UI immediately for smooth sliding
    lastVolumeUpdate.current = Date.now();
    setVolume(clampedVol);

    // Throttle API requests: send immediately if it has been > 300ms since the last call,
    // otherwise debounce and send the final value after the user stops sliding.
    pendingVolumeInt.current = volInt;

    if (volumeDebounceTimeout.current) {
      clearTimeout(volumeDebounceTimeout.current);
      volumeDebounceTimeout.current = null;
    }

    const now = Date.now();
    if (now - lastVolumeApiCall.current > 300) {
      // Send immediately
      lastVolumeApiCall.current = now;
      pendingVolumeInt.current = null;
      try {
        await UkuleleApi.setVolume(guildId, volInt);
      } catch (e: any) {
        console.error("Volume API error:", e);
      }
    } else {
      // Debounce and send the last value
      volumeDebounceTimeout.current = setTimeout(async () => {
        if (pendingVolumeInt.current !== null && guildId) {
          const finalVol = pendingVolumeInt.current;
          pendingVolumeInt.current = null;
          lastVolumeApiCall.current = Date.now();
          try {
            await UkuleleApi.setVolume(guildId, finalVol);
          } catch (e: any) {
            console.error("Volume API error (debounced):", e);
          }
        }
      }, 300);
    }
  };

  const handleFadeOut = async () => {
    if (!guildId) return;
    const prevFadedOut = isFadedOut;
    lastFadeUpdate.current = Date.now();
    setIsFadedOut(true);
    try {
      await UkuleleApi.fadeOut(guildId);
    } catch (e: any) {
      console.error(e);
      lastFadeUpdate.current = 0;
      setIsFadedOut(prevFadedOut);
      showErrorBanner('Fade Out Failed', e?.message || 'Failed to fade out');
    }
  };

  const handleFadeIn = async () => {
    if (!guildId) return;
    lastFadeUpdate.current = Date.now();
    if (isFadedOut) {
      const prevFadedOut = isFadedOut;
      setIsFadedOut(false);
      try {
        await UkuleleApi.fadeIn(guildId);
      } catch (e: any) {
        console.error(e);
        lastFadeUpdate.current = 0;
        setIsFadedOut(prevFadedOut);
        showErrorBanner('Fade In Failed', e?.message || 'Failed to fade in');
      }
    } else {
      const prevAutoFade = autoFadeIn;
      const nextFade = !prevAutoFade;
      setAutoFadeIn(nextFade);
      try {
        await UkuleleApi.setFade(guildId, nextFade);
      } catch (e: any) {
        console.error(e);
        lastFadeUpdate.current = 0;
        setAutoFadeIn(prevAutoFade);
        showErrorBanner('Fade Toggle Failed', e?.message || 'Failed to update fade setting');
      }
    }
  };

  const handleToggleDuck = async () => {
    if (!guildId) return;
    const prevDucked = isDucked;
    const nextDucked = !prevDucked;
    lastDuckUpdate.current = Date.now();
    setIsDucked(nextDucked);
    try {
      await UkuleleApi.setDuck(guildId, nextDucked);
    } catch (e: any) {
      console.error(e);
      lastDuckUpdate.current = 0;
      setIsDucked(prevDucked);
      showErrorBanner('Duck Failed', e?.message || 'Failed to toggle duck');
    }
  };

  const handleFadeSkip = async () => {
    if (!guildId || fadeSkipInFlightRef.current) return;
    fadeSkipInFlightRef.current = true;
    setIsFadeSkipping(true);
    try {
      await UkuleleApi.skip(guildId, undefined, true);
      await fetchPlayerState();
      await fetchQueue();
    } catch (e: any) {
      console.error(e);
      showErrorBanner('Fade & Skip Failed', e?.message || 'Failed to fade and skip track');
    } finally {
      fadeSkipInFlightRef.current = false;
      if (isMountedRef.current) {
        setIsFadeSkipping(false);
      }
    }
  };

  const handleSeek = async (pos: number) => {
    if (!guildId) return;
    setPosition(pos); // Optimistic update
    lastSeekTime.current = Date.now();
    try {
      await UkuleleApi.seek(guildId, pos);
    } catch (e: any) {
      console.error(e);
    }
  };

  const handleRemoveTrack = useCallback(async (id: string) => {
    const gid = guildIdRef.current;
    if (!gid) return;
    const index = queueRef.current.findIndex(t => t.id === id);
    if (index === -1) return;
    try {
      await UkuleleApi.removeTrack(gid, index);
      // Let the socket status update update the queue size and trigger fetchQueue, or fetch now
      await fetchQueue(gid);
    } catch (e: any) {
      Alert.alert("Failed to remove track", e.message);
    }
  }, [fetchQueue]);

  const handlePlayTrack = useCallback((_id: string, index: number) => {
    const gid = guildIdRef.current;
    if (!gid) return;
    Alert.alert(
      "Jump to Track?",
      `Skip to track #${index + 1}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Jump",
          onPress: async () => {
            try {
              await UkuleleApi.skip(gid, index);
              scheduleTimeout(() => {
                void fetchPlayerState(gid);
                void fetchQueue(gid);
              }, 500);
            } catch (e: any) {
              Alert.alert("Failed to jump to track", e.message);
            }
          }
        }
      ]
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchQueue]);

  const handleReorder = useCallback(async (fromIndex: number, toIndex: number) => {
    const gid = guildIdRef.current;
    if (!gid) return;
    try {
      await UkuleleApi.reorderQueue(gid, fromIndex, toIndex);
      await fetchQueue(gid);
    } catch (e: any) {
      Alert.alert("Failed to reorder queue", e.message);
    }
  }, [fetchQueue]);

  const handleStop = async () => {
    if (!guildId) return;
    Alert.alert(
      "Stop Player?",
      "This will clear the queue and disconnect the bot.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Stop",
          style: "destructive",
          onPress: async () => {
            try {
              await UkuleleApi.stop(guildId);
              await fetchPlayerState();
            } catch (e: any) {
              console.error(e);
            }
          }
        }
      ]
    );
  };

  const handleShuffle = async () => {
    if (!guildId) return;
    try {
      await UkuleleApi.shuffle(guildId);
      await fetchPlayerState();
    } catch (e: any) {
      console.error(e);
      showErrorBanner('Shuffle Failed', e?.message || 'Failed to shuffle queue');
    }
  };

  const toggleRepeat = async () => {
    if (!guildId) return;
    const prevRepeat = repeat;
    const nextRepeat = !prevRepeat;
    setRepeat(nextRepeat);
    try {
      await UkuleleApi.setRepeat(guildId, nextRepeat);
    } catch (e: any) {
      console.error(e);
      setRepeat(prevRepeat);
      showErrorBanner('Repeat Toggle Failed', e?.message || 'Failed to update repeat mode');
    }
  };

  const toggleLoop = async () => {
    if (!guildId) return;
    const prevLoop = loop;
    const nextLoop = !prevLoop;
    setLoop(nextLoop);
    try {
      await UkuleleApi.setLoop(guildId, nextLoop);
    } catch (e: any) {
      console.error(e);
      setLoop(prevLoop);
      showErrorBanner('Loop Toggle Failed', e?.message || 'Failed to update loop mode');
    }
  };

  const handleChannelSelect = async (channelId: string) => {
    setSelectedChannelId(channelId);
    if (!guildId) return;
    if (connectedChannelIdRef.current !== null) {
      try {
        await UkuleleApi.move(guildId, channelId);
      } catch (e: any) {
        console.error("Failed to move bot", e);
        Alert.alert("Failed to move bot", e.message);
      }
    }
  };

  const handleLoadDefault = useCallback(async () => {
    const gid = guildIdRef.current;
    if (!gid) return;
    try {
      const guard = await confirmVoiceTargetIfDisconnected();
      if (!guard.proceed) return;
      const targetChannel = selectedChannelIdRef.current || undefined;
      try {
        await UkuleleApi.play(gid, "", targetChannel, autoFadeInRef.current, guard.allowEmptyChannel);
      } catch (e: any) {
        if (isEmptyChannelConflict(e)) {
          const confirmed = await confirmAsync(
            'Channel is Empty',
            'No human listeners are in this voice channel. Join anyway?',
            'Join & Play'
          );
          if (!confirmed) return;
          await UkuleleApi.play(gid, "", targetChannel, autoFadeInRef.current, true);
        } else {
          throw e;
        }
      }
      await fetchPlayerState(gid);
      scheduleTimeout(() => { void fetchQueue(gid); }, 500); // Give it a moment to load
      scheduleTimeout(() => { void fetchPlayerState(gid); }, 1000); // Check again once loaded
    } catch (e: any) {
      console.error(e);
      Alert.alert("Failed to load default playlist", e.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchQueue]);

  const handleAddTrack = useCallback(async (url: string, playNext?: boolean): Promise<boolean> => {
    const gid = guildIdRef.current;
    if (!gid) return false;
    const guard = await confirmVoiceTargetIfDisconnected();
    if (!guard.proceed) return false;
    const targetChannel = selectedChannelIdRef.current || undefined;
    const invokePlay = (allowEmpty: boolean) =>
      playNext
        ? UkuleleApi.play(gid, url, targetChannel, autoFadeInRef.current, allowEmpty, true)
        : UkuleleApi.play(gid, url, targetChannel, autoFadeInRef.current, allowEmpty);
    try {
      await invokePlay(guard.allowEmptyChannel);
    } catch (e: any) {
      if (isEmptyChannelConflict(e)) {
        const confirmed = await confirmAsync(
          'Channel is Empty',
          'No human listeners are in this voice channel. Join anyway?',
          'Join & Play'
        );
        if (!confirmed) return false;
        await invokePlay(true);
      } else {
        throw e;
      }
    }
    await fetchPlayerState(gid);
    scheduleTimeout(() => { void fetchQueue(gid); }, 500);
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchQueue]);

  const handlePlaySfx = useCallback(async (source: string): Promise<void> => {
    const gid = guildIdRef.current;
    if (!gid) return;
    const guard = await confirmVoiceTargetIfDisconnected();
    if (!guard.proceed) return;
    const targetChannel = connectedChannelIdRef.current ? undefined : (selectedChannelIdRef.current || undefined);
    const invokePlaySfx = (allowEmptyChannel: boolean) =>
      UkuleleApi.playSfx(gid, source, { channelId: targetChannel, allowEmptyChannel });
    try {
      await invokePlaySfx(guard.allowEmptyChannel);
    } catch (e: any) {
      if (isEmptyChannelConflict(e)) {
        const confirmed = await confirmAsync(
          'Channel is Empty',
          'No human listeners are in this voice channel. Join anyway?',
          'Join & Play'
        );
        if (!confirmed) return;
        await invokePlaySfx(true);
      } else {
        throw e;
      }
    }
    await fetchPlayerState(gid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleStopSfx = useCallback(async (): Promise<void> => {
    const gid = guildIdRef.current;
    if (!gid) return;
    try {
      await UkuleleApi.stopSfx(gid);
      if (isMountedRef.current) {
        setActiveSfx(null);
      }
      await fetchPlayerState(gid);
    } catch (e: any) {
      console.error(e);
      showErrorBanner('Stop SFX Failed', e?.message || 'Failed to stop SFX');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleClearCache = useCallback(async () => {
    try {
      const updated = await UkuleleApi.clearCache();
      if (isMountedRef.current) {
        setCacheStats(updated);
      }
    } catch (e: any) {
      Alert.alert("Failed to clear LRU cache", e.message);
    }
  }, []);

  const handleOpenSearch = useCallback(() => setSearchVisible(true), []);
  const handleCloseSearch = useCallback(() => setSearchVisible(false), []);
  const handleClosePresets = useCallback(() => setPresetsVisible(false), []);

  const handleBannerError = useCallback((title: string, message: string) => {
    showErrorBanner(title, message);
  }, [showErrorBanner]);

  const currentCaptureRef = useRef<CurrentPresetCapture>({
    tracks: '',
    volume: 500,
    repeatTrack: false,
    queueLooping: true,
    trackFade: false,
    isDucked: false,
  });
  useEffect(() => {
    const parts = [currentTrackUri, ...queue.map(t => t.uri)].filter((v): v is string => Boolean(v));
    currentCaptureRef.current = {
      tracks: parts.join('|'),
      volume: Math.round(volume * 1000),
      repeatTrack: repeat,
      queueLooping: loop,
      trackFade: autoFadeIn,
      isDucked,
    };
  });

  const handleGetCurrentCapture = useCallback((): CurrentPresetCapture => currentCaptureRef.current, []);

  const handleActivatePreset = useCallback(async (preset: ScenePresetDto, fade: boolean) => {
    const gid = guildIdRef.current;
    if (!gid) return;
    const guard = await confirmVoiceTargetIfDisconnected();
    if (!guard.proceed) return;
    const targetChannel = connectedChannelIdRef.current ? undefined : (selectedChannelIdRef.current || undefined);
    const invokeActivate = (allowEmptyChannel: boolean) =>
      UkuleleApi.activatePreset(gid, preset.id, {
        channelId: targetChannel,
        fade,
        allowEmptyChannel,
      });
    try {
      await invokeActivate(guard.allowEmptyChannel);
    } catch (e: any) {
      if (isEmptyChannelConflict(e)) {
        const confirmed = await confirmAsync(
          'Channel is Empty',
          'No human listeners are in this voice channel. Join anyway?',
          'Join & Play'
        );
        if (!confirmed) return;
        await invokeActivate(true);
      } else {
        throw e;
      }
    }
    lastSeekTime.current = 0;
    lastDuckUpdate.current = 0;
    lastFadeUpdate.current = 0;
    setActivePresetId(preset.id);
    setPresetsVisible(false);
    await fetchPlayerState(gid);
    await fetchQueue(gid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchQueue]);

  useWebShortcuts({
    enabled:
      tokenHydrated &&
      !authRequired &&
      !tokenModalVisible &&
      !diagnosticsVisible &&
      !searchVisible &&
      !presetsVisible &&
      Boolean(guildId),
    onPlayPause: () => {
      void handlePlayPause();
    },
    onSeekBy: (deltaMs) => {
      if (duration <= 0) return;
      const nextPos = Math.max(0, Math.min(duration, position + deltaMs));
      void handleSeek(nextPos);
    },
    onVolumeBy: (delta) => {
      void handleVolumeChange(volume + delta);
    },
    onToggleDuck: () => {
      void handleToggleDuck();
    },
    onNext: () => {
      void handleNext();
    },
    onPrev: () => {
      void handlePrev();
    },
  });


  const hasPrev = historySize > 0 || (currentTrack != null && position > 3000);
  const hasDiagnosticsWarning =
    lastDiagnostics?.lastCanary?.ok === false ||
    (Boolean(lastDiagnostics?.cipher?.configured) && lastDiagnostics?.cipher?.ok === false);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ThemedView style={styles.container}>
        <ErrorBanner error={bannerError} onDismiss={dismissErrorBanner} />
        <View style={styles.headerContainer}>
          <ThemedText type="title" style={styles.pageTitle}>Ukulele</ThemedText>
          <TouchableOpacity onPress={() => {
            if (connectionStatus === 'error' && errorMessage) {
              Alert.alert("Connection Error", errorMessage);
            }
          }}>
            <View style={[
              styles.statusBubble,
              { backgroundColor: connectionStatus === 'connected' ? 'green' : connectionStatus === 'connecting' ? 'orange' : 'red' }
            ]} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setPresetsVisible(true)}
            accessibilityLabel="Scene presets"
            testID="presets-button"
            style={styles.diagnosticsButton}
          >
            <Ionicons name="albums-outline" size={20} color={headerIconColor} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setDiagnosticsVisible(true)}
            accessibilityLabel="Diagnostics"
            testID="diagnostics-button"
            style={styles.diagnosticsButton}
          >
            <Ionicons name="pulse-outline" size={20} color={headerIconColor} />
            {hasDiagnosticsWarning && (
              <View style={styles.warningBadge} testID="diagnostics-warning-badge" />
            )}
          </TouchableOpacity>
          {!hasStaticApiToken() && (
            <TouchableOpacity
              onPress={() => setTokenModalVisible(true)}
              accessibilityLabel="API Token Settings"
              testID="token-settings-button"
              style={styles.diagnosticsButton}
            >
              <Ionicons name="key-outline" size={18} color={headerIconColor} />
            </TouchableOpacity>
          )}
          {unauthorizedAttempts > 0 && (
            <TouchableOpacity onPress={() => {
              Alert.alert(
                "Reset Counter?",
                "Reset unauthorized attempts count to 0?",
                [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Reset",
                    style: "destructive",
                    onPress: async () => {
                      try {
                        await UkuleleApi.resetSecurityStats();
                        await fetchSecurityStats();
                      } catch (e: any) {
                        Alert.alert("Failed to reset counter", e.message);
                      }
                    }
                  }
                ]
              );
            }}>
              <ThemedText style={{ color: 'red', marginLeft: 5, fontSize: 24, fontWeight: 'bold' }}>
                ({unauthorizedAttempts})
              </ThemedText>
            </TouchableOpacity>
          )}
        </View>

        {/* Voice Channel Selector */}
        <VoiceChannelSelector
          channels={channels}
          selectedChannelId={selectedChannelId}
          onSelectChannel={handleChannelSelect}
          onOpen={() => { if (guildId) void fetchChannels(guildId); }}
        />

        {connectionStatus === 'connecting' && (
          <ThemedText style={styles.statusText}>Connecting to Ukulele...</ThemedText>
        )}

        <AudioPlayer
          isPlaying={isPlaying}
          onPlayPause={handlePlayPause}
          onNext={handleNext}
          onPrev={handlePrev}
          volume={volume}
          onVolumeChange={handleVolumeChange}
          currentTrack={currentTrack}
          activeSfx={activeSfx}
          onStopSfx={handleStopSfx}
          minVolume={serverStats.minVolume}
          maxVolume={serverStats.maxVolume}
          position={position}
          duration={duration}
          onSeek={handleSeek}
          isReplayGain={serverStats.isReplayGain} // We need to store this in state
          replayGainDb={serverStats.replayGainDb}
          isReplayGainEnabled={serverStats.isReplayGainEnabled}
          cacheState={currentTrackCacheState}
          hasNext={serverStats.queueSize > 0 || repeat || loop}
          hasPrev={hasPrev}
          isDucked={isDucked}
          isFadedOut={isFadedOut}
          isFadeSkipping={isFadeSkipping}
          onToggleDuck={handleToggleDuck}
          onFadeSkip={handleFadeSkip}
          onFadeIn={handleFadeIn}
          onFadeOut={handleFadeOut}
          onStop={handleStop}
          onShuffle={handleShuffle}
          onToggleRepeat={toggleRepeat}
          onToggleLoop={toggleLoop}
          repeat={repeat}
          loop={loop}
          autoFadeIn={autoFadeIn}
        />

        <QueueList
          queue={queue}
          onRemove={handleRemoveTrack}
          onPlay={handlePlayTrack}
          onReorder={handleReorder}
          onLoadDefault={handleLoadDefault}
          onAddTrack={handleAddTrack}
          onOpenSearch={handleOpenSearch}
          cacheStats={cacheStats}
          onClearCache={handleClearCache}
        />

        <SearchModal
          visible={searchVisible}
          onClose={handleCloseSearch}
          onQueueItem={handleAddTrack}
          onPlaySfx={handlePlaySfx}
          onError={handleBannerError}
        />

        <ScenePresetsModal
          visible={presetsVisible}
          guildId={guildId}
          activePresetId={activePresetId}
          onClose={handleClosePresets}
          onActivatePreset={handleActivatePreset}
          onGetCurrentCapture={handleGetCurrentCapture}
          onError={handleBannerError}
        />

        <DiagnosticsModal
          visible={diagnosticsVisible}
          onClose={() => {
            setDiagnosticsVisible(false);
            void fetchDiagnosticsSummary();
          }}
          onDiagnosticsUpdated={handleDiagnosticsUpdated}
        />

        <TokenModal
          visible={tokenHydrated && tokenModalVisible}
          required={authRequired}
          initialError={tokenError}
          onSave={handleSaveToken}
          onClear={handleClearToken}
          onClose={() => setTokenModalVisible(false)}
        />
      </ThemedView>
      <View style={{ position: 'absolute', bottom: 20, right: 20, opacity: 0.5 }}>
        <ThemedText type="defaultSemiBold" style={{ fontSize: 10 }}>
          {useWebsockets ? (connectionStatus === 'connected' ? '⚡ WS' : '⚡ WS (Connecting...)') : '🔄 POLL'}
        </ThemedText>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  container: {
    flex: 1,
    padding: 16,
    alignItems: 'center',
  },
  headerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 5,
    gap: 10,
  },
  pageTitle: {
    marginBottom: 0,
  },
  statusBubble: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  statusText: {
    marginBottom: 10,
    fontStyle: 'italic',
  },
  diagnosticsButton: {
    position: 'relative',
    padding: 2,
  },
  warningBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#d9534f',
  },
});
