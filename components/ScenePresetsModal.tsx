import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ScenePresetDto, ScenePresetRequest, UkuleleApi } from '@/constants/ukulele-api';
import { useThemeColor } from '@/hooks/use-theme-color';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, ScrollView, StyleSheet, Switch, TextInput, TouchableOpacity, View } from 'react-native';

export interface CurrentPresetCapture {
    tracks: string;
    volume: number;
    repeatTrack: boolean;
    queueLooping: boolean;
    trackFade: boolean;
    isDucked: boolean;
}

type Props = {
    visible: boolean;
    guildId: string | null;
    activePresetId?: number | null;
    onClose: () => void;
    onActivatePreset: (preset: ScenePresetDto, fade: boolean) => Promise<void>;
    onGetCurrentCapture?: () => CurrentPresetCapture;
    onError?: (title: string, message: string) => void;
};

export const ScenePresetsModal = React.memo(function ScenePresetsModal({
    visible,
    guildId,
    activePresetId = null,
    onClose,
    onActivatePreset,
    onGetCurrentCapture,
    onError,
}: Props) {
    const [presets, setPresets] = useState<ScenePresetDto[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fadeTransition, setFadeTransition] = useState(true);
    const [activatingId, setActivatingId] = useState<number | null>(null);

    const [showForm, setShowForm] = useState(false);
    const [nameInput, setNameInput] = useState('');
    const [tracksInput, setTracksInput] = useState('');
    const [capturedMeta, setCapturedMeta] = useState<Omit<CurrentPresetCapture, 'tracks'> | null>(null);
    const [saving, setSaving] = useState(false);

    const visibleRef = useRef(visible);
    visibleRef.current = visible;
    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;

    const iconColor = useThemeColor({}, 'icon');
    const tintColor = useThemeColor({}, 'tint');
    const textColor = useThemeColor({}, 'text');
    const backgroundColor = useThemeColor({ light: '#f4f4f6', dark: '#1c1c1e' }, 'background');
    const cardBg = useThemeColor({ light: '#ffffff', dark: '#2c2c2e' }, 'background');
    const inputBg = useThemeColor({ light: '#e8e8ec', dark: '#1c1c1e' }, 'background');

    const loadPresets = useCallback(async () => {
        if (!guildId) return;
        setLoading(true);
        setError(null);
        try {
            const list = await UkuleleApi.getPresets(guildId);
            if (visibleRef.current) {
                setPresets(list);
            }
        } catch (e: any) {
            if (visibleRef.current) {
                setError(e?.message || 'Failed to load presets');
            }
        } finally {
            if (visibleRef.current) {
                setLoading(false);
            }
        }
    }, [guildId]);

    useEffect(() => {
        if (visible && guildId) {
            void loadPresets();
        }
    }, [visible, guildId, loadPresets]);

    const handleCaptureCurrent = () => {
        if (!onGetCurrentCapture) return;
        const captured = onGetCurrentCapture();
        setTracksInput(captured.tracks);
        setCapturedMeta({
            volume: captured.volume,
            repeatTrack: captured.repeatTrack,
            queueLooping: captured.queueLooping,
            trackFade: captured.trackFade,
            isDucked: captured.isDucked,
        });
    };

    const handleSave = async () => {
        if (!guildId) return;
        const name = nameInput.trim();
        const tracks = tracksInput.trim();
        if (!name || !tracks) return;
        setSaving(true);
        setError(null);
        try {
            const req: ScenePresetRequest = {
                name,
                tracks,
                ...(capturedMeta ? capturedMeta : { repeatTrack: false, queueLooping: true, trackFade: true, isDucked: false }),
            };
            const saved = await UkuleleApi.savePreset(guildId, req);
            setPresets(prev => {
                const idx = prev.findIndex(p => p.id === saved.id || p.name === saved.name);
                if (idx >= 0) {
                    const next = [...prev];
                    next[idx] = saved;
                    return next;
                }
                return [...prev, saved];
            });
            setNameInput('');
            setTracksInput('');
            setCapturedMeta(null);
            setShowForm(false);
        } catch (e: any) {
            const msg = e?.message || 'Failed to save preset';
            setError(msg);
            onErrorRef.current?.('Save Preset Failed', msg);
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = (preset: ScenePresetDto) => {
        if (!guildId) return;
        Alert.alert(
            'Delete Preset?',
            `Delete "${preset.name}"?`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await UkuleleApi.deletePreset(guildId, preset.id);
                            setPresets(prev => prev.filter(p => p.id !== preset.id));
                        } catch (e: any) {
                            const msg = e?.message || 'Failed to delete preset';
                            setError(msg);
                            onErrorRef.current?.('Delete Preset Failed', msg);
                        }
                    },
                },
            ]
        );
    };

    const handleActivate = async (preset: ScenePresetDto) => {
        setActivatingId(preset.id);
        try {
            await onActivatePreset(preset, fadeTransition);
        } catch (e: any) {
            onErrorRef.current?.('Preset Activation Failed', e?.message || 'Failed to activate preset');
        } finally {
            setActivatingId(null);
        }
    };

    const countTracks = (tracks: string) =>
        tracks
            .split('|')
            .map(s => s.trim())
            .filter(Boolean).length;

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
                            <Ionicons name="albums-outline" size={20} color={tintColor} />
                            <ThemedText type="subtitle">Scene Presets</ThemedText>
                        </View>
                        <View style={styles.headerActions}>
                            <TouchableOpacity
                                style={styles.newBtn}
                                onPress={() => setShowForm(v => !v)}
                                testID="preset-new-button"
                            >
                                <Ionicons name={showForm ? 'close' : 'add'} size={16} color="#ffffff" />
                                <ThemedText style={styles.newBtnText}>
                                    {showForm ? 'Cancel' : 'Save Preset'}
                                </ThemedText>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={onClose}
                                accessibilityLabel="Close presets"
                                testID="presets-close-button"
                                style={styles.iconButton}
                            >
                                <Ionicons name="close" size={24} color={iconColor} />
                            </TouchableOpacity>
                        </View>
                    </View>

                    <View style={styles.fadeRow}>
                        <ThemedText style={styles.fadeLabel}>Fade transition</ThemedText>
                        <Switch
                            value={fadeTransition}
                            onValueChange={setFadeTransition}
                            testID="preset-fade-toggle"
                        />
                    </View>

                    {error && (
                        <ThemedText style={styles.errorText} testID="presets-error-text">
                            {error}
                        </ThemedText>
                    )}

                    <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
                        {showForm && (
                            <View style={[styles.formCard, { backgroundColor: cardBg }]} testID="preset-form">
                                <TextInput
                                    style={[styles.input, { backgroundColor: inputBg, color: textColor }]}
                                    placeholder="Preset name (e.g. Tavern)"
                                    placeholderTextColor="#888"
                                    value={nameInput}
                                    onChangeText={setNameInput}
                                    testID="preset-name-input"
                                />
                                <TextInput
                                    style={[styles.input, styles.tracksInput, { backgroundColor: inputBg, color: textColor }]}
                                    placeholder="Track URLs/paths separated by |"
                                    placeholderTextColor="#888"
                                    value={tracksInput}
                                    onChangeText={setTracksInput}
                                    multiline={true}
                                    testID="preset-tracks-input"
                                />
                                <View style={styles.formActions}>
                                    {onGetCurrentCapture && (
                                        <TouchableOpacity
                                            style={styles.captureBtn}
                                            onPress={handleCaptureCurrent}
                                            testID="preset-capture-button"
                                        >
                                            <Ionicons name="copy-outline" size={14} color="#0a7ea4" />
                                            <ThemedText style={styles.captureBtnText}>Capture Current</ThemedText>
                                        </TouchableOpacity>
                                    )}
                                    <TouchableOpacity
                                        style={[
                                            styles.saveBtn,
                                            (!nameInput.trim() || !tracksInput.trim() || saving) && { opacity: 0.5 },
                                        ]}
                                        onPress={() => void handleSave()}
                                        disabled={!nameInput.trim() || !tracksInput.trim() || saving}
                                        testID="preset-save-button"
                                    >
                                        {saving ? (
                                            <ActivityIndicator size="small" color="#ffffff" />
                                        ) : (
                                            <ThemedText style={styles.saveBtnText}>Save</ThemedText>
                                        )}
                                    </TouchableOpacity>
                                </View>
                            </View>
                        )}

                        {loading && presets.length === 0 ? (
                            <View style={styles.centerBox}>
                                <ActivityIndicator size="small" color={tintColor} />
                                <ThemedText style={styles.mutedText}>Loading presets...</ThemedText>
                            </View>
                        ) : presets.length === 0 ? (
                            <ThemedText style={styles.emptyText}>No saved scene presets yet.</ThemedText>
                        ) : (
                            presets.map(preset => {
                                const isActive = preset.id === activePresetId;
                                const isActivating = activatingId === preset.id;
                                const trackCount = countTracks(preset.tracks);
                                return (
                                    <View
                                        key={preset.id}
                                        style={[
                                            styles.presetRow,
                                            { backgroundColor: cardBg },
                                            isActive && styles.presetRowActive,
                                        ]}
                                    >
                                        <TouchableOpacity
                                            style={styles.presetMain}
                                            onPress={() => void handleActivate(preset)}
                                            disabled={activatingId !== null}
                                            accessibilityState={{ selected: isActive }}
                                            testID={`preset-item-${preset.id}`}
                                        >
                                            {isActivating ? (
                                                <ActivityIndicator size="small" color={tintColor} />
                                            ) : (
                                                <Ionicons
                                                    name={isActive ? 'radio-button-on' : 'play-circle-outline'}
                                                    size={22}
                                                    color={isActive ? '#0a7ea4' : iconColor}
                                                />
                                            )}
                                            <View style={styles.presetInfo}>
                                                <ThemedText type="defaultSemiBold" numberOfLines={1}>
                                                    {preset.name}
                                                </ThemedText>
                                                <ThemedText style={styles.presetMeta} numberOfLines={1}>
                                                    {trackCount} track{trackCount === 1 ? '' : 's'}
                                                    {preset.volume != null ? ` · Vol ${Math.round(preset.volume / 10)}%` : ''}
                                                    {preset.queueLooping ? ' · Loop' : ''}
                                                    {preset.repeatTrack ? ' · Repeat' : ''}
                                                    {preset.isDucked ? ' · Duck' : ''}
                                                </ThemedText>
                                            </View>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            onPress={() => handleDelete(preset)}
                                            accessibilityLabel={`Delete ${preset.name}`}
                                            testID={`preset-delete-${preset.id}`}
                                            style={styles.deleteBtn}
                                        >
                                            <Ionicons name="trash-outline" size={18} color="#d9534f" />
                                        </TouchableOpacity>
                                    </View>
                                );
                            })
                        )}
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
        marginBottom: 10,
    },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    headerActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    newBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#0a7ea4',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 8,
    },
    newBtnText: {
        color: '#ffffff',
        fontSize: 12,
        fontWeight: '600',
    },
    iconButton: {
        padding: 4,
    },
    fadeRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 10,
    },
    fadeLabel: {
        fontSize: 13,
        opacity: 0.85,
    },
    errorText: {
        color: '#d9534f',
        fontSize: 13,
        marginBottom: 8,
    },
    body: {
        maxHeight: 420,
    },
    centerBox: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        paddingVertical: 20,
    },
    mutedText: {
        fontSize: 13,
        opacity: 0.75,
    },
    emptyText: {
        textAlign: 'center',
        fontStyle: 'italic',
        opacity: 0.7,
        marginVertical: 20,
    },
    formCard: {
        borderRadius: 12,
        padding: 12,
        marginBottom: 12,
        gap: 8,
    },
    input: {
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 8,
        fontSize: 13,
    },
    tracksInput: {
        minHeight: 54,
        textAlignVertical: 'top',
    },
    formActions: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
    },
    captureBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingVertical: 7,
        paddingHorizontal: 10,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: '#0a7ea4',
    },
    captureBtnText: {
        color: '#0a7ea4',
        fontSize: 12,
        fontWeight: '600',
    },
    saveBtn: {
        backgroundColor: '#2e7d32',
        paddingVertical: 8,
        paddingHorizontal: 16,
        borderRadius: 8,
        marginLeft: 'auto',
    },
    saveBtnText: {
        color: '#ffffff',
        fontSize: 13,
        fontWeight: '600',
    },
    presetRow: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 12,
        paddingVertical: 10,
        paddingHorizontal: 12,
        marginBottom: 8,
        borderWidth: 1,
        borderColor: 'transparent',
    },
    presetRowActive: {
        borderColor: '#0a7ea4',
    },
    presetMain: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minWidth: 0,
    },
    presetInfo: {
        flex: 1,
        minWidth: 0,
    },
    presetMeta: {
        fontSize: 11,
        opacity: 0.65,
    },
    deleteBtn: {
        padding: 6,
    },
});
