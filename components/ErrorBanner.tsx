import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';

export interface ErrorBannerData {
    id: string;
    title: string;
    message: string;
}

type Props = {
    error: ErrorBannerData | null;
    onDismiss: () => void;
};

export const ErrorBanner = React.memo(function ErrorBanner({ error, onDismiss }: Props) {
    if (!error) return null;

    return (
        <TouchableOpacity
            style={styles.banner}
            onPress={onDismiss}
            activeOpacity={0.9}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            accessibilityLabel={`Dismiss error: ${error.title}. ${error.message}`}
            testID="error-banner"
        >
            <Ionicons name="alert-circle-outline" size={20} color="#ffffff" style={styles.icon} />
            <View style={styles.textContainer}>
                <ThemedText style={styles.title} numberOfLines={1} ellipsizeMode="middle">
                    {error.title}
                </ThemedText>
                <ThemedText style={styles.message} numberOfLines={3}>
                    {error.message}
                </ThemedText>
            </View>
            <Ionicons name="close" size={18} color="#ffffff" style={styles.closeIcon} />
        </TouchableOpacity>
    );
});

const styles = StyleSheet.create({
    banner: {
        position: 'absolute',
        top: 12,
        left: 16,
        right: 16,
        zIndex: 1000,
        elevation: 8,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#b71c1c',
        borderRadius: 10,
        paddingVertical: 10,
        paddingHorizontal: 12,
        gap: 10,
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.3,
        shadowRadius: 4,
    },
    icon: {
        flexShrink: 0,
    },
    textContainer: {
        flex: 1,
        minWidth: 0,
    },
    title: {
        color: '#ffffff',
        fontSize: 13,
        fontWeight: '700',
        lineHeight: 17,
    },
    message: {
        color: '#ffebee',
        fontSize: 12,
        lineHeight: 16,
    },
    closeIcon: {
        flexShrink: 0,
        opacity: 0.85,
    },
});
