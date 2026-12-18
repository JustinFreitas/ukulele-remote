import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useThemeColor } from '@/hooks/use-theme-color';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';

type Props = {
    visible: boolean;
    required?: boolean;
    initialError?: string | null;
    onSave: (token: string) => void;
    onClear?: () => void;
    onClose?: () => void;
};

export const TokenModal = React.memo(function TokenModal({
    visible,
    required = false,
    initialError = null,
    onSave,
    onClear,
    onClose,
}: Props) {
    const [tokenInput, setTokenInput] = useState('');
    const iconColor = useThemeColor({}, 'icon');
    const tintColor = useThemeColor({}, 'tint');
    const textColor = useThemeColor({}, 'text');
    const backgroundColor = useThemeColor({ light: '#f4f4f6', dark: '#1c1c1e' }, 'background');
    const inputBg = useThemeColor({ light: '#ffffff', dark: '#2c2c2e' }, 'background');

    useEffect(() => {
        if (visible) {
            setTokenInput('');
        }
    }, [visible]);

    const handleSave = () => {
        const trimmed = tokenInput.trim();
        if (!trimmed) return;
        onSave(trimmed);
        setTokenInput('');
    };

    return (
        <Modal
            animationType="fade"
            transparent={true}
            visible={visible}
            onRequestClose={() => {
                if (!required) onClose?.();
            }}
        >
            <View style={styles.overlay}>
                <ThemedView style={[styles.card, { backgroundColor }]}>
                    <View style={styles.header}>
                        <View style={styles.titleRow}>
                            <Ionicons name="key-outline" size={20} color={tintColor} />
                            <ThemedText type="subtitle">API Token</ThemedText>
                        </View>
                        {!required && onClose && (
                            <TouchableOpacity
                                onPress={onClose}
                                accessibilityLabel="Close token modal"
                                testID="token-close-button"
                            >
                                <Ionicons name="close" size={22} color={iconColor} />
                            </TouchableOpacity>
                        )}
                    </View>

                    <ThemedText style={styles.description}>
                        Enter your Ukulele remote API token. It is stored locally in this browser.
                    </ThemedText>

                    {initialError && (
                        <ThemedText style={styles.errorText} testID="token-error-text">
                            {initialError}
                        </ThemedText>
                    )}

                    <TextInput
                        style={[styles.input, { backgroundColor: inputBg, color: textColor, borderColor: iconColor }]}
                        value={tokenInput}
                        onChangeText={setTokenInput}
                        placeholder="Paste API token..."
                        placeholderTextColor="#888"
                        secureTextEntry={true}
                        autoCapitalize="none"
                        autoCorrect={false}
                        testID="token-input"
                        onSubmitEditing={handleSave}
                    />

                    <View style={styles.actions}>
                        {onClear && (
                            <TouchableOpacity
                                style={[styles.button, styles.clearButton]}
                                onPress={onClear}
                                testID="token-clear-button"
                            >
                                <ThemedText style={styles.clearButtonText}>Clear</ThemedText>
                            </TouchableOpacity>
                        )}
                        <TouchableOpacity
                            style={[
                                styles.button,
                                styles.saveButton,
                                { opacity: tokenInput.trim() ? 1 : 0.5 },
                            ]}
                            onPress={handleSave}
                            disabled={!tokenInput.trim()}
                            testID="token-save-button"
                        >
                            <ThemedText style={styles.saveButtonText}>Save Token</ThemedText>
                        </TouchableOpacity>
                    </View>
                </ThemedView>
            </View>
        </Modal>
    );
});

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: 'rgba(0,0,0,0.55)',
        padding: 20,
    },
    card: {
        width: '100%',
        maxWidth: 420,
        borderRadius: 16,
        padding: 20,
        gap: 12,
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    description: {
        fontSize: 13,
        opacity: 0.8,
    },
    errorText: {
        color: '#d9534f',
        fontSize: 13,
    },
    input: {
        borderWidth: 1,
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 14,
    },
    actions: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        gap: 10,
        marginTop: 4,
    },
    button: {
        paddingVertical: 10,
        paddingHorizontal: 16,
        borderRadius: 8,
    },
    saveButton: {
        backgroundColor: '#0a7ea4',
    },
    saveButtonText: {
        color: '#ffffff',
        fontWeight: '600',
    },
    clearButton: {
        borderWidth: 1,
        borderColor: 'rgba(128,128,128,0.4)',
    },
    clearButtonText: {
        fontSize: 14,
    },
});
