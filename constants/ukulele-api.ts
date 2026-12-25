import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const TOKEN_STORAGE_KEY = 'ukulele_api_token';
let inMemoryToken: string | undefined;
let tokenMutationVersion = 0;

export class UnauthorizedError extends Error {
    status = 401;
    constructor(message = 'Unauthorized (401)') {
        super(message);
        this.name = 'UnauthorizedError';
    }
}

export const hasStaticApiToken = (): boolean =>
    Boolean(process.env.EXPO_PUBLIC_UKULELE_API_TOKEN && process.env.EXPO_PUBLIC_UKULELE_API_TOKEN.trim().length > 0);

export const getApiBaseUrl = (): string => {
    const envUrl = process.env.EXPO_PUBLIC_UKULELE_API_URL?.trim();
    if (envUrl) return envUrl;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
        return `${window.location.origin}/api`;
    }
    return Platform.OS === 'android'
        ? 'http://10.0.2.2:8080/api'
        : 'http://localhost:8080/api';
};

export const API_BASE_URL = getApiBaseUrl();

export const getApiToken = (): string | undefined => {
    const staticToken = process.env.EXPO_PUBLIC_UKULELE_API_TOKEN?.trim();
    if (staticToken) return staticToken;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        try {
            const stored = window.localStorage.getItem(TOKEN_STORAGE_KEY)?.trim();
            if (stored) return stored;
        } catch {
            // Fall back to in-memory token when localStorage is restricted
        }
    }
    return inMemoryToken;
};

export const setApiToken = (token: string): void => {
    const trimmed = token.trim();
    if (!trimmed) {
        clearApiToken();
        return;
    }
    tokenMutationVersion += 1;
    inMemoryToken = trimmed;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        try {
            window.localStorage.setItem(TOKEN_STORAGE_KEY, trimmed);
        } catch {
            // Fall back to in-memory token when localStorage is restricted
        }
    } else if (Platform.OS !== 'web') {
        void AsyncStorage.setItem(TOKEN_STORAGE_KEY, trimmed).catch(() => {});
    }
};

export const clearApiToken = (): void => {
    tokenMutationVersion += 1;
    inMemoryToken = undefined;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        try {
            window.localStorage.removeItem(TOKEN_STORAGE_KEY);
        } catch {
            // Ignore restricted storage
        }
    } else if (Platform.OS !== 'web') {
        void AsyncStorage.removeItem(TOKEN_STORAGE_KEY).catch(() => {});
    }
};

export const hydrateApiToken = async (): Promise<string | undefined> => {
    if (hasStaticApiToken() || Platform.OS === 'web') {
        return getApiToken();
    }
    if (inMemoryToken !== undefined) {
        return inMemoryToken;
    }
    const startVersion = tokenMutationVersion;
    try {
        const stored = (await AsyncStorage.getItem(TOKEN_STORAGE_KEY))?.trim();
        if (startVersion === tokenMutationVersion && inMemoryToken === undefined && stored) {
            inMemoryToken = stored;
        }
    } catch {
        // Ignore AsyncStorage read failures and fall back to in-memory token
    }
    return getApiToken();
};

// Disable caching on every request so player/queue state never goes stale.
export const getHeaders = (): Record<string, string> => {
    const token = getApiToken();
    return {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache'
    };
};

export type TrackCacheState = 'MEMORY' | 'PREFETCHING' | 'DISK' | null;

export interface CacheStatsDto {
    enabled: boolean;
    pinnedBytes: number;
    lruBytes: number;
    totalBytes: number;
    maxBytes: number;
    pinnedCount: number;
    lruCount: number;
    queuedLocalCount: number;
    queuedInMemoryCount: number;
    prefetchingCount: number;
}

export interface GuildDto {
    id: string;
    name: string;
    isPlaying: boolean;
}

export interface TrackDto {
    title: string;
    author: string;
    uri: string;
    duration: number;
    position: number;
    isReplayGain: boolean;
    replayGainDb: number | null;
    cacheState?: TrackCacheState;
}

export interface PlayerEventDto {
    id: string;
    type: string;
    code: string;
    source?: string | null;
    message: string;
    timestampMs: number;
}

export interface PlayerStatusDto {
    guildId: string;
    isPaused: boolean;
    volume: number;
    repeatTrack: boolean;
    queueLooping: boolean;
    currentTrack: TrackDto | null;
    activeSfx?: TrackDto | null;
    remainingDuration: number;
    minVolume: number;
    maxVolume: number;
    isReplayGainEnabled: boolean;
    queueSize: number;
    channelId?: string;
    trackFade?: boolean;
    isFadedOut?: boolean;
    isDucked?: boolean;
    historySize?: number;
    canGoPrevious?: boolean;
    lastError?: PlayerEventDto | null;
    activePresetId?: number | null;
    cacheStats?: CacheStatsDto | null;
}

export interface LibraryItemDto {
    token: string;
    name: string;
    relativePath: string;
    isDirectory: boolean;
}

export interface LibrarySearchResponseDto {
    items: LibraryItemDto[];
    total: number;
    offset: number;
    limit: number;
    hasMore: boolean;
    indexedCount: number;
}

export interface LibraryBreadcrumbDto {
    token: string;
    name: string;
}

export interface LibraryBrowseResponseDto {
    parentToken: string;
    parentName: string;
    breadcrumbs: LibraryBreadcrumbDto[];
    items: LibraryItemDto[];
    indexedCount: number;
}

export interface SearchResultDto {
    title: string;
    author: string;
    uri: string;
    duration: number;
}

export interface ScenePresetDto {
    id: number;
    guildId: string;
    name: string;
    tracks: string;
    volume?: number | null;
    repeatTrack: boolean;
    queueLooping: boolean;
    trackFade: boolean;
    isDucked: boolean;
    updatedAt: number;
}

export interface ScenePresetRequest {
    name: string;
    tracks: string;
    volume?: number | null;
    repeatTrack?: boolean;
    queueLooping?: boolean;
    trackFade?: boolean;
    isDucked?: boolean;
}

export interface VoiceChannelDto {
    id: string;
    name: string;
    memberCount?: number;
    containsOwner?: boolean;
}

export interface JdaDiagnosticsDto {
    shardsTotal: number;
    shardsConnected: number;
    averageGatewayPingMs: number;
}

export interface JvmDiagnosticsDto {
    heapUsedMb: number;
    heapMaxMb: number;
}

export interface CacheDiagnosticsDto {
    enabled: boolean;
    usedMb: number;
    maxMb: number;
    entryCount: number;
}

export interface CipherHealthDto {
    configured: boolean;
    endpoint: string | null;
    ok: boolean | null;
    latencyMs: number | null;
    error: string | null;
    checkedAtEpochMs?: number | null;
}

export interface DiagnosticsDto {
    version: string;
    uptimeMs: number;
    javaVersion: string;
    jda: JdaDiagnosticsDto;
    jvm: JvmDiagnosticsDto;
    cache: CacheDiagnosticsDto;
    lastCanary?: PlaybackCanaryDto | null;
    cipher?: CipherHealthDto | null;
}

export interface PlaybackCanaryDto {
    ok: boolean;
    latencyMs: number;
    trackTitle: string | null;
    source: string;
    error: string | null;
    checkedAtEpochMs?: number;
}

const fetchWithTimeout = async (resource: string, options: RequestInit & { timeout?: number } = {}) => {
    const { timeout = 2000, ...fetchOptions } = options as any;

    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeout);

    try {
        const response = await fetch(resource, {
            ...fetchOptions,
            signal: controller.signal
        });
        clearTimeout(id);
        return response;
    } catch (e: any) {
        clearTimeout(id);
        if (e.name === 'AbortError') {
            throw new Error('Server unreachable (timeout)');
        }
        throw e;
    }
};

const ensureOk = async (res: Response, defaultMsg: string) => {
    if (!res.ok) {
        let errorText = '';
        try {
            errorText = await res.text();
            const json = JSON.parse(errorText);
            if (json.message) errorText = json.message;
        } catch {}
        if (res.status === 401) {
            throw new UnauthorizedError(errorText || `${defaultMsg} (401)`);
        }
        throw new Error(errorText || `${defaultMsg} (${res.status})`);
    }
    return res;
};

export const UkuleleApi = {
    getGuilds: async (): Promise<GuildDto[]> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/guilds?_t=${Date.now()}`, { headers: getHeaders() });
        if (!res.ok) {
            if (res.status === 401) {
                throw new UnauthorizedError('Failed to fetch guilds (Status: 401)');
            }
            throw new Error(`Failed to fetch guilds (Status: ${res.status})`);
        }
        return res.json();
    },

    getChannels: async (guildId: string): Promise<VoiceChannelDto[]> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/channels`, { headers: getHeaders() });
        await ensureOk(res, 'Failed to fetch channels');
        return res.json();
    },

    getPlayer: async (guildId: string): Promise<PlayerStatusDto> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}`, { headers: getHeaders() });
        await ensureOk(res, 'Failed to fetch player status');
        return res.json();
    },

    play: async (guildId: string, url: string, channelId?: string, fadeIn?: boolean, allowEmptyChannel: boolean = true, playNext?: boolean) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/play`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({
                url,
                channelId,
                fadeIn: !!fadeIn,
                allowEmptyChannel,
                ...(playNext ? { playNext: true } : {}),
            }),
            timeout: 10000,
        });
        await ensureOk(res, 'Failed to play track');
    },

    previous: async (guildId: string, force?: boolean) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/previous`, {
            method: 'POST',
            headers: getHeaders(),
            ...(force !== undefined ? { body: JSON.stringify({ force }) } : {}),
        });
        await ensureOk(res, 'Failed to go to previous track');
    },

    pause: async (guildId: string) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/pause`, { method: 'POST', headers: getHeaders() });
        await ensureOk(res, 'Failed to pause');
    },

    resume: async (guildId: string, channelId?: string, allowEmptyChannel: boolean = true) => {
        const hasBody = channelId !== undefined || !allowEmptyChannel;
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/resume`, {
            method: 'POST',
            headers: getHeaders(),
            ...(hasBody ? { body: JSON.stringify({ channelId, allowEmptyChannel }) } : {}),
        });
        await ensureOk(res, 'Failed to resume');
    },

    skip: async (guildId: string, index?: number, fade?: boolean) => {
        const payload = {
            ...(index !== undefined ? { index } : {}),
            ...(fade ? { fade: true } : {}),
        };
        const hasBody = Object.keys(payload).length > 0;
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/skip`, {
            method: 'POST',
            headers: getHeaders(),
            body: hasBody ? JSON.stringify(payload) : undefined,
        });
        await ensureOk(res, 'Failed to skip');
    },

    setDuck: async (guildId: string, duck: boolean) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/duck`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ duck }),
        });
        await ensureOk(res, 'Failed to set duck');
    },

    setVolume: async (guildId: string, volume: number) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/volume`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ volume }),
        });
        await ensureOk(res, 'Failed to set volume');
    },

    stop: async (guildId: string) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/stop`, { method: 'POST', headers: getHeaders() });
        await ensureOk(res, 'Failed to stop');
    },

    shuffle: async (guildId: string) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/shuffle`, { method: 'POST', headers: getHeaders() });
        await ensureOk(res, 'Failed to shuffle');
    },

    setRepeat: async (guildId: string, repeat: boolean) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/repeat`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ repeat })
        });
        await ensureOk(res, 'Failed to set repeat');
    },

    setLoop: async (guildId: string, loop: boolean) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/loop`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ loop })
        });
        await ensureOk(res, 'Failed to set loop');
    },

    setFade: async (guildId: string, fade: boolean) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/fade`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ fade })
        });
        await ensureOk(res, 'Failed to set fade');
    },

    fadeOut: async (guildId: string) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/fade-out`, { method: 'POST', headers: getHeaders() });
        await ensureOk(res, 'Failed to fade out');
    },

    fadeIn: async (guildId: string) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/fade-in`, { method: 'POST', headers: getHeaders() });
        await ensureOk(res, 'Failed to fade in');
    },

    seek: async (guildId: string, position: number) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/seek`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ position })
        });
        await ensureOk(res, 'Failed to seek');
    },

    say: async (guildId: string, text: string) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/say`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ text })
        });
        await ensureOk(res, 'Failed to say');
    },

    move: async (guildId: string, channelId: string) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/move`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ channelId })
        });
        await ensureOk(res, 'Failed to move');
    },

    getQueue: async (guildId: string): Promise<TrackDto[]> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/queue`, { headers: getHeaders() });
        await ensureOk(res, 'Failed to fetch queue');
        return res.json();
    },

    removeTrack: async (guildId: string, index: number) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/remove`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ index })
        });
        await ensureOk(res, 'Failed to remove track');
    },

    reorderQueue: async (guildId: string, fromIndex: number, toIndex: number) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/reorder`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ fromIndex, toIndex })
        });
        await ensureOk(res, 'Failed to reorder queue');
    },

    getCacheStats: async (): Promise<CacheStatsDto> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/cache`, { headers: getHeaders() });
        await ensureOk(res, 'Failed to fetch cache stats');
        return res.json();
    },

    clearCache: async (): Promise<CacheStatsDto> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/cache/clear`, { method: 'POST', headers: getHeaders() });
        await ensureOk(res, 'Failed to clear LRU cache');
        return res.json();
    },

    getSecurityStats: async (): Promise<{ unauthorizedAttempts: number }> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/security/stats`, { headers: getHeaders() });
        await ensureOk(res, 'Failed to fetch security stats');
        return res.json();
    },

    resetSecurityStats: async () => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/security/reset`, { method: 'POST', headers: getHeaders() });
        await ensureOk(res, 'Failed to reset security stats');
    },

    getConfig: async (): Promise<{ useWebsockets: boolean; pollIntervalFast: number; pollIntervalSlow: number }> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/config`, { headers: getHeaders() });
        await ensureOk(res, 'Failed to fetch config');
        return res.json();
    },

    getDiagnostics: async (): Promise<DiagnosticsDto> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/diagnostics`, { headers: getHeaders(), timeout: 5000 });
        await ensureOk(res, 'Failed to fetch diagnostics');
        return res.json();
    },

    runPlaybackCanary: async (source?: string): Promise<PlaybackCanaryDto> => {
        const query = source ? `?source=${encodeURIComponent(source)}` : '';
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/diagnostics/canary${query}`, {
            method: 'POST',
            headers: getHeaders(),
            timeout: 15000,
        });
        await ensureOk(res, 'Failed to run playback canary');
        return res.json();
    },

    playSfx: async (
        guildId: string,
        url: string,
        opts?: { volume?: number; channelId?: string; allowEmptyChannel?: boolean }
    ) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/sfx`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({
                url,
                ...(opts?.volume !== undefined ? { volume: opts.volume } : {}),
                ...(opts?.channelId !== undefined ? { channelId: opts.channelId } : {}),
                allowEmptyChannel: opts?.allowEmptyChannel ?? true,
            }),
            timeout: 10000,
        });
        await ensureOk(res, 'Failed to play SFX');
    },

    stopSfx: async (guildId: string) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/sfx/stop`, {
            method: 'POST',
            headers: getHeaders(),
        });
        await ensureOk(res, 'Failed to stop SFX');
    },

    searchLibrary: async (q: string, offset: number = 0, limit: number = 50): Promise<LibrarySearchResponseDto> => {
        const params = new URLSearchParams({
            q,
            offset: String(offset),
            limit: String(limit),
        });
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/library/search?${params.toString()}`, {
            headers: getHeaders(),
            timeout: 5000,
        });
        await ensureOk(res, 'Failed to search library');
        return res.json();
    },

    browseLibrary: async (parent: string = ''): Promise<LibraryBrowseResponseDto> => {
        const params = new URLSearchParams({ parent });
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/library/browse?${params.toString()}`, {
            headers: getHeaders(),
            timeout: 5000,
        });
        await ensureOk(res, 'Failed to browse library');
        return res.json();
    },

    searchRemote: async (q: string, limit: number = 5): Promise<SearchResultDto[]> => {
        const params = new URLSearchParams({
            q,
            limit: String(limit),
        });
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/search?${params.toString()}`, {
            headers: getHeaders(),
            timeout: 10000,
        });
        await ensureOk(res, 'Failed to search YouTube');
        return res.json();
    },

    getPresets: async (guildId: string): Promise<ScenePresetDto[]> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/presets`, {
            headers: getHeaders(),
        });
        await ensureOk(res, 'Failed to fetch presets');
        return res.json();
    },

    savePreset: async (guildId: string, req: ScenePresetRequest): Promise<ScenePresetDto> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/presets`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(req),
        });
        await ensureOk(res, 'Failed to save preset');
        return res.json();
    },

    updatePreset: async (guildId: string, presetId: number, req: ScenePresetRequest): Promise<ScenePresetDto> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/presets/${presetId}`, {
            method: 'PUT',
            headers: getHeaders(),
            body: JSON.stringify(req),
        });
        await ensureOk(res, 'Failed to update preset');
        return res.json();
    },

    deletePreset: async (guildId: string, presetId: number): Promise<void> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/presets/${presetId}`, {
            method: 'DELETE',
            headers: getHeaders(),
        });
        await ensureOk(res, 'Failed to delete preset');
    },

    activatePreset: async (
        guildId: string,
        presetId: number,
        opts?: { channelId?: string; fade?: boolean; allowEmptyChannel?: boolean }
    ): Promise<void> => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/presets/${presetId}/activate`, {
            method: 'POST',
            headers: getHeaders(),
            ...(opts !== undefined ? { body: JSON.stringify(opts) } : {}),
            timeout: 10000,
        });
        await ensureOk(res, 'Failed to activate preset');
    },
};
