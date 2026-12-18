import { Platform } from 'react-native';

const TOKEN_STORAGE_KEY = 'ukulele_api_token';
let inMemoryToken: string | undefined;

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
    inMemoryToken = trimmed;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        try {
            window.localStorage.setItem(TOKEN_STORAGE_KEY, trimmed);
        } catch {
            // Fall back to in-memory token when localStorage is restricted
        }
    }
};

export const clearApiToken = (): void => {
    inMemoryToken = undefined;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        try {
            window.localStorage.removeItem(TOKEN_STORAGE_KEY);
        } catch {
            // Ignore restricted storage
        }
    }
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

export interface PlayerStatusDto {
    guildId: string;
    isPaused: boolean;
    volume: number;
    repeatTrack: boolean;
    queueLooping: boolean;
    currentTrack: TrackDto | null;
    remainingDuration: number;
    minVolume: number;
    maxVolume: number;
    isReplayGainEnabled: boolean;
    queueSize: number;
    channelId?: string;
    trackFade?: boolean;
    isFadedOut?: boolean;
    cacheStats?: CacheStatsDto | null;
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

export interface DiagnosticsDto {
    version: string;
    uptimeMs: number;
    javaVersion: string;
    jda: JdaDiagnosticsDto;
    jvm: JvmDiagnosticsDto;
    cache: CacheDiagnosticsDto;
    lastCanary?: PlaybackCanaryDto | null;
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

    play: async (guildId: string, url: string, channelId?: string, fadeIn?: boolean, allowEmptyChannel: boolean = true) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/play`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ url, channelId, fadeIn: !!fadeIn, allowEmptyChannel }),
            timeout: 10000,
        });
        await ensureOk(res, 'Failed to play track');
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

    skip: async (guildId: string, index?: number) => {
        const res = await fetchWithTimeout(`${getApiBaseUrl()}/player/${guildId}/skip`, {
            method: 'POST',
            headers: getHeaders(),
            body: index !== undefined ? JSON.stringify({ index }) : undefined
        });
        await ensureOk(res, 'Failed to skip');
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
    }
};
