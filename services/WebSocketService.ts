import { getApiToken } from '@/constants/ukulele-api';
import { Client } from '@stomp/stompjs';
import { TextDecoder as PolyfillTextDecoder, TextEncoder as PolyfillTextEncoder } from 'text-encoding';

// Polyfill for React Native if needed
if (typeof global.TextEncoder === 'undefined') {
    (global as any).TextEncoder = PolyfillTextEncoder;
}
if (typeof global.TextDecoder === 'undefined') {
    (global as any).TextDecoder = PolyfillTextDecoder;
}

class WebSocketService {
    private client: Client | null = null;
    private subscriptions: { [key: string]: any } = {};

    connect(
        url: string,
        onConnect: () => void,
        onDisconnect: () => void,
        onError: (err: any) => void
    ) {
        if (this.client && this.client.active) {
            // console.log('[WS] Already connected, skipping init');
            if (this.client.connected) {
                onConnect();
            }
            return;
        }

        // Replace http/https with ws/wss and strip trailing slashes before /ws
        const wsUrl = url.replace(/\/+$/, '').replace(/^http/, 'ws') + '/ws';
        // console.log('[WS] Connecting to:', wsUrl);

        const token = getApiToken();
        const connectHeaders: Record<string, string> = {};
        if (token) {
            connectHeaders['Authorization'] = `Bearer ${token}`;
        }

        this.client = new Client({
            brokerURL: wsUrl,
            connectHeaders,
            beforeConnect: () => {
                const liveToken = getApiToken();
                if (this.client) {
                    this.client.connectHeaders = liveToken
                        ? { Authorization: `Bearer ${liveToken}` }
                        : {};
                }
            },
            reconnectDelay: 5000,
            heartbeatIncoming: 20000,
            heartbeatOutgoing: 20000,
            // For React Native, we force WebSocket implementation if needed, 
            // but stompjs handles it well with standard API.
            // If we needed SockJS we would use webSocketFactory
            onConnect: () => {
                // console.log('[WS] Connected');
                onConnect();
            },
            onDisconnect: () => {
                this.subscriptions = {};
                onDisconnect();
            },
            onStompError: (frame) => {
                console.error('[WS] Broker reported error: ' + frame.headers['message']);
                this.subscriptions = {};
                onError(frame.headers['message']);
            },
            onWebSocketError: (event) => {
                console.error('[WS] WebSocket error:', event);
                this.subscriptions = {};
                onError(event);
            },
            onWebSocketClose: (event) => {
                console.log('[WS] WebSocket closed:', event);
                this.subscriptions = {};
                onDisconnect();
            }
        });

        this.client.activate();
    }

    subscribe(topic: string, callback: (data: any) => void) {
        if (!this.client || !this.client.active) {
            console.warn('[WS] Cannot subscribe, client not active');
            return;
        }

        if (this.subscriptions[topic]) {
            // Already subscribed
            return;
        }

        // console.log('[WS] Subscribing to:', topic);
        this.subscriptions[topic] = this.client.subscribe(topic, (message) => {
            try {
                const body = JSON.parse(message.body);
                callback(body);
            } catch (e) {
                console.error('[WS] Failed to parse message:', e);
            }
        });
    }

    unsubscribe(topic: string) {
        if (this.subscriptions[topic]) {
            this.subscriptions[topic].unsubscribe();
            delete this.subscriptions[topic];
        }
    }

    disconnect() {
        if (this.client) {
            this.client.deactivate();
            this.client = null;
            this.subscriptions = {};
        }
    }

    /**
     * Returns true if the STOMP client believes it has a live connection.
     * After OS suspension the socket can be dead while still reporting active,
     * so callers should treat this as a hint, not a guarantee.
     */
    isConnected(): boolean {
        return !!this.client && this.client.connected;
    }

    /**
     * Force the underlying socket to drop and reconnect. Useful when the app
     * returns to the foreground and we suspect the socket died while suspended.
     * stompjs re-establishes the connection (and fires onConnect) via its
     * configured reconnectDelay.
     */
    forceReconnect() {
        if (this.client && this.client.active) {
            this.client.forceDisconnect();
        }
    }
}

export default new WebSocketService();
