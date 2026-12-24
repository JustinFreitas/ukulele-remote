import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DiagnosticsDto, PlaybackCanaryDto, UkuleleApi } from '@/constants/ukulele-api';
import { useThemeColor } from '@/hooks/use-theme-color';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';

type Props = {
    visible: boolean;
    onClose: () => void;
    onDiagnosticsUpdated?: (diagnostics: DiagnosticsDto) => void;
};

export function formatUptime(ms: number): string {
    if (!Number.isFinite(ms) || ms < 0) return '0s';
    const totalSeconds = Math.floor(ms / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (days > 0) return `${days}d ${hours}h ${minutes}m`;
    if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
    if (minutes > 0) return `${minutes}m ${seconds}s`;
    return `${seconds}s`;
}

export const DiagnosticsModal = React.memo(function DiagnosticsModal({ visible, onClose, onDiagnosticsUpdated }: Props) {
    const [diagnostics, setDiagnostics] = useState<DiagnosticsDto | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [canaryLoading, setCanaryLoading] = useState(false);
    const [canaryResult, setCanaryResult] = useState<PlaybackCanaryDto | null>(null);
    const [canaryError, setCanaryError] = useState<string | null>(null);

    const visibleRef = useRef(visible);
    visibleRef.current = visible;
    const onDiagnosticsUpdatedRef = useRef(onDiagnosticsUpdated);
    onDiagnosticsUpdatedRef.current = onDiagnosticsUpdated;

    const iconColor = useThemeColor({}, 'icon');
    const tintColor = useThemeColor({}, 'tint');
    const backgroundColor = useThemeColor({ light: '#f4f4f6', dark: '#1c1c1e' }, 'background');
    const cardBg = useThemeColor({ light: '#ffffff', dark: '#2c2c2e' }, 'background');

    const loadDiagnostics = useCallback(async () => {
        setLoading(true);
        setError(null);
        setCanaryResult(null);
        setCanaryError(null);
        try {
            const data = await UkuleleApi.getDiagnostics();
            if (visibleRef.current) {
                setDiagnostics(data);
                onDiagnosticsUpdatedRef.current?.(data);
            }
        } catch (e: any) {
            if (visibleRef.current) {
                setError(e?.message || 'Failed to load diagnostics');
            }
        } finally {
            if (visibleRef.current) {
                setLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        if (visible) {
            loadDiagnostics();
        }
    }, [visible, loadDiagnostics]);

    const handleRunCanary = useCallback(async () => {
        setCanaryLoading(true);
        setCanaryError(null);
        setCanaryResult(null);
        try {
            const res = await UkuleleApi.runPlaybackCanary();
            if (visibleRef.current) {
                setCanaryResult(res);
                setDiagnostics(prev => {
                    if (!prev) return prev;
                    const updated = { ...prev, lastCanary: res };
                    onDiagnosticsUpdatedRef.current?.(updated);
                    return updated;
                });
            }
        } catch (e: any) {
            if (visibleRef.current) {
                setCanaryError(e?.message || 'Failed to run playback canary');
            }
        } finally {
            if (visibleRef.current) {
                setCanaryLoading(false);
            }
        }
    }, []);

    return (
        <Modal
            animationType="slide"
            transparent={true}
            visible={visible}
            onRequestClose={onClose}
        >
            <View style={styles.modalOverlay}>
                <ThemedView style={[styles.modalContent, { backgroundColor }]}>
                    <View style={styles.modalHeader}>
                        <View style={styles.titleRow}>
                            <Ionicons name="pulse" size={20} color={tintColor} />
                            <ThemedText type="subtitle">Bot Diagnostics</ThemedText>
                        </View>
                        <View style={styles.headerActions}>
                            <TouchableOpacity
                                onPress={loadDiagnostics}
                                disabled={loading}
                                accessibilityLabel="Refresh diagnostics"
                                testID="diagnostics-refresh-button"
                                style={styles.iconButton}
                            >
                                <Ionicons name="refresh" size={20} color={iconColor} />
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={onClose}
                                accessibilityLabel="Close diagnostics"
                                testID="diagnostics-close-button"
                                style={styles.iconButton}
                            >
                                <Ionicons name="close" size={24} color={iconColor} />
                            </TouchableOpacity>
                        </View>
                    </View>

                    <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
                        {loading && !diagnostics && (
                            <View style={styles.centerBox}>
                                <ActivityIndicator size="small" color={tintColor} />
                                <ThemedText style={styles.mutedText}>Loading diagnostics...</ThemedText>
                            </View>
                        )}

                        {error && (
                            <View style={[styles.card, { backgroundColor: cardBg, borderColor: '#d9534f', borderWidth: 1 }]}>
                                <ThemedText style={styles.errorText}>{error}</ThemedText>
                            </View>
                        )}

                        {diagnostics && (
                            <View style={[styles.card, { backgroundColor: cardBg }]}>
                                <View style={styles.metricRow}>
                                    <ThemedText style={styles.metricLabel}>Version</ThemedText>
                                    <ThemedText type="defaultSemiBold">
                                        v{diagnostics.version} (Java {diagnostics.javaVersion})
                                    </ThemedText>
                                </View>
                                <View style={styles.metricRow}>
                                    <ThemedText style={styles.metricLabel}>Uptime</ThemedText>
                                    <ThemedText type="defaultSemiBold">{formatUptime(diagnostics.uptimeMs)}</ThemedText>
                                </View>
                                <View style={styles.metricRow}>
                                    <ThemedText style={styles.metricLabel}>JDA Discord</ThemedText>
                                    <ThemedText type="defaultSemiBold">
                                        {diagnostics.jda.shardsConnected}/{diagnostics.jda.shardsTotal} shards ·{' '}
                                        {diagnostics.jda.averageGatewayPingMs.toFixed(0)} ms
                                    </ThemedText>
                                </View>
                                <View style={styles.metricRow}>
                                    <ThemedText style={styles.metricLabel}>JVM Heap</ThemedText>
                                    <ThemedText type="defaultSemiBold">
                                        {diagnostics.jvm.heapUsedMb.toFixed(1)} / {diagnostics.jvm.heapMaxMb.toFixed(0)} MB
                                    </ThemedText>
                                </View>
                                <View style={[styles.metricRow, !diagnostics.cipher?.configured && { borderBottomWidth: 0 }]}>
                                    <ThemedText style={styles.metricLabel}>Off-Heap Cache</ThemedText>
                                    <ThemedText type="defaultSemiBold">
                                        {diagnostics.cache.enabled
                                            ? `${diagnostics.cache.usedMb.toFixed(1)} / ${diagnostics.cache.maxMb.toFixed(0)} MB (${diagnostics.cache.entryCount} entries)`
                                            : 'Disabled'}
                                    </ThemedText>
                                </View>
                                {diagnostics.cipher?.configured && (
                                    <View style={[styles.metricRow, { borderBottomWidth: 0 }]} testID="cipher-health-row">
                                        <ThemedText style={styles.metricLabel}>Cipher Health</ThemedText>
                                        <View style={styles.cipherValue}>
                                            <View style={styles.cipherStatusLine}>
                                                <ThemedText
                                                    style={[
                                                        styles.badge,
                                                        {
                                                            backgroundColor:
                                                                diagnostics.cipher.ok === true
                                                                    ? '#2e7d32'
                                                                    : diagnostics.cipher.ok === false
                                                                        ? '#c62828'
                                                                        : '#616161',
                                                        },
                                                    ]}
                                                >
                                                    {diagnostics.cipher.ok === true
                                                        ? 'OK'
                                                        : diagnostics.cipher.ok === false
                                                            ? 'FAIL'
                                                            : 'PENDING'}
                                                </ThemedText>
                                                {diagnostics.cipher.latencyMs != null && (
                                                    <ThemedText style={styles.cipherDetail}>
                                                        {diagnostics.cipher.latencyMs} ms
                                                    </ThemedText>
                                                )}
                                            </View>
                                            {diagnostics.cipher.endpoint && (
                                                <ThemedText style={styles.cipherDetail} numberOfLines={1} ellipsizeMode="middle">
                                                    {diagnostics.cipher.endpoint}
                                                </ThemedText>
                                            )}
                                            {diagnostics.cipher.error && (
                                                <ThemedText style={styles.errorText} numberOfLines={2}>
                                                    {diagnostics.cipher.error}
                                                </ThemedText>
                                            )}
                                        </View>
                                    </View>
                                )}
                            </View>
                        )}

                        <View style={[styles.card, { backgroundColor: cardBg }]}>
                            <ThemedText type="defaultSemiBold" style={styles.sectionTitle}>
                                Playback Canary
                            </ThemedText>
                            <ThemedText style={styles.mutedText}>
                                Resolves a public YouTube track without joining voice or interrupting playback.
                            </ThemedText>

                            <TouchableOpacity
                                style={[
                                    styles.canaryButton,
                                    { backgroundColor: '#0a7ea4', opacity: canaryLoading ? 0.7 : 1 },
                                ]}
                                onPress={handleRunCanary}
                                disabled={canaryLoading}
                                testID="run-canary-button"
                            >
                                {canaryLoading ? (
                                    <ActivityIndicator size="small" color="#ffffff" />
                                ) : (
                                    <Ionicons name="play-circle-outline" size={18} color="#ffffff" />
                                )}
                                <ThemedText style={styles.canaryButtonText}>
                                    {canaryLoading ? 'Running Canary...' : 'Run Playback Canary'}
                                </ThemedText>
                            </TouchableOpacity>

                            {canaryError && (
                                <View style={styles.canaryResultBox}>
                                    <ThemedText style={styles.errorText}>FAIL: {canaryError}</ThemedText>
                                </View>
                            )}

                            {(() => {
                                const effectiveCanary = canaryResult ?? diagnostics?.lastCanary ?? null;
                                if (!effectiveCanary) return null;
                                return (
                                    <View style={styles.canaryResultBox} testID="canary-result">
                                        <View style={styles.canaryHeaderRow}>
                                            <ThemedText
                                                style={[
                                                    styles.badge,
                                                    { backgroundColor: effectiveCanary.ok ? '#2e7d32' : '#c62828' },
                                                ]}
                                            >
                                                {effectiveCanary.ok ? 'PASS' : 'FAIL'}
                                            </ThemedText>
                                            <ThemedText style={styles.mutedText}>
                                                {effectiveCanary.latencyMs} ms
                                                {effectiveCanary.checkedAtEpochMs
                                                    ? ` · ${new Date(effectiveCanary.checkedAtEpochMs).toLocaleTimeString()}`
                                                    : ''}
                                            </ThemedText>
                                        </View>
                                        {effectiveCanary.trackTitle && (
                                            <ThemedText type="defaultSemiBold" numberOfLines={2}>
                                                {effectiveCanary.trackTitle}
                                            </ThemedText>
                                        )}
                                        {effectiveCanary.error && (
                                            <ThemedText style={styles.errorText}>{effectiveCanary.error}</ThemedText>
                                        )}
                                    </View>
                                );
                            })()}
                        </View>
                    </ScrollView>
                </ThemedView>
            </View>
        </Modal>
    );
});

const styles = StyleSheet.create({
    modalOverlay: {
        flex: 1,
        justifyContent: 'flex-end',
        backgroundColor: 'rgba(0,0,0,0.5)',
    },
    modalContent: {
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        padding: 20,
        maxHeight: '80%',
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 14,
    },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    headerActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    iconButton: {
        padding: 4,
    },
    body: {
        maxHeight: 460,
    },
    centerBox: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 12,
    },
    card: {
        borderRadius: 12,
        padding: 14,
        marginBottom: 12,
    },
    metricRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 8,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: 'rgba(128,128,128,0.25)',
        gap: 12,
    },
    metricLabel: {
        opacity: 0.7,
        fontSize: 13,
    },
    cipherValue: {
        flex: 1,
        alignItems: 'flex-end',
        gap: 2,
    },
    cipherStatusLine: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    cipherDetail: {
        fontSize: 12,
        opacity: 0.75,
    },
    sectionTitle: {
        marginBottom: 4,
    },
    mutedText: {
        fontSize: 12,
        opacity: 0.75,
        marginBottom: 10,
    },
    errorText: {
        color: '#d9534f',
        fontSize: 13,
    },
    canaryButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 8,
    },
    canaryButtonText: {
        color: '#ffffff',
        fontWeight: '600',
        fontSize: 14,
    },
    canaryResultBox: {
        marginTop: 12,
        paddingTop: 10,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: 'rgba(128,128,128,0.25)',
        gap: 4,
    },
    canaryHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    badge: {
        color: '#ffffff',
        fontSize: 11,
        fontWeight: '700',
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 4,
        overflow: 'hidden',
    },
});
