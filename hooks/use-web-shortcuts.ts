import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

export interface WebShortcutHandlers {
    enabled: boolean;
    onPlayPause: () => void;
    onSeekBy: (deltaMs: number) => void;
    onVolumeBy: (delta: number) => void;
    onToggleDuck: () => void;
    onNext: () => void;
    onPrev: () => void;
}

export function isEditableTarget(target: EventTarget | null): boolean {
    if (!target || typeof target !== 'object') return false;
    const el = target as { tagName?: string; isContentEditable?: boolean };
    if (el.isContentEditable) return true;
    const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function useWebShortcuts(handlers: WebShortcutHandlers): void {
    const handlersRef = useRef<WebShortcutHandlers>(handlers);

    useEffect(() => {
        handlersRef.current = handlers;
    });

    useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
            return;
        }

        const onKeyDown = (event: KeyboardEvent) => {
            const current = handlersRef.current;
            if (!current.enabled) return;
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            if (isEditableTarget(event.target)) return;

            const key = typeof event.key === 'string' ? event.key : '';
            const code = typeof event.code === 'string' ? event.code : '';

            if (code === 'Space' || key === ' ') {
                event.preventDefault();
                current.onPlayPause();
                return;
            }

            switch (key) {
                case 'ArrowRight':
                    event.preventDefault();
                    current.onSeekBy(10000);
                    return;
                case 'ArrowLeft':
                    event.preventDefault();
                    current.onSeekBy(-10000);
                    return;
                case 'ArrowUp':
                    event.preventDefault();
                    current.onVolumeBy(0.05);
                    return;
                case 'ArrowDown':
                    event.preventDefault();
                    current.onVolumeBy(-0.05);
                    return;
                default:
                    break;
            }

            const lower = key.toLowerCase();
            if (lower === 'd') {
                current.onToggleDuck();
            } else if (lower === 'n') {
                current.onNext();
            } else if (lower === 'p') {
                current.onPrev();
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
        };
    }, []);
}
