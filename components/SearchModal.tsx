import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { LibraryBreadcrumbDto, LibraryItemDto, SearchResultDto, UkuleleApi } from '@/constants/ukulele-api';
import { useThemeColor } from '@/hooks/use-theme-color';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';

type SearchTab = 'local' | 'browse' | 'youtube';

const LOCAL_PAGE_SIZE = 50;
const DEBOUNCE_MS = 300;

function formatDuration(ms: number): string {
    if (!Number.isFinite(ms) || ms <= 0) return '0:00';
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (hours > 0) {
        return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

type Props = {
    visible: boolean;
    onClose: () => void;
    onQueueItem: (source: string, playNext?: boolean) => Promise<boolean>;
    onPlaySfx?: (source: string) => Promise<void>;
    onError?: (title: string, message: string) => void;
};

export const SearchModal = React.memo(function SearchModal({
    visible,
    onClose,
    onQueueItem,
    onPlaySfx,
    onError,
}: Props) {
    const [activeTab, setActiveTab] = useState<SearchTab>('local');
    const [query, setQuery] = useState('');
    const [localItems, setLocalItems] = useState<LibraryItemDto[]>([]);
    const [localTotal, setLocalTotal] = useState(0);
    const [localIndexedCount, setLocalIndexedCount] = useState(0);
    const [localHasMore, setLocalHasMore] = useState(false);
    const [currentFolderToken, setCurrentFolderToken] = useState('');
    const [browseItems, setBrowseItems] = useState<LibraryItemDto[]>([]);
    const [browseBreadcrumbs, setBrowseBreadcrumbs] = useState<LibraryBreadcrumbDto[]>([]);
    const [browseIndexedCount, setBrowseIndexedCount] = useState(0);
    const [youtubeItems, setYoutubeItems] = useState<SearchResultDto[]>([]);
    const [loading, setLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [busyKey, setBusyKey] = useState<string | null>(null);

    const visibleRef = useRef(visible);
    visibleRef.current = visible;
    const requestSeqRef = useRef(0);
    const debounceRef = useRef<any>(null);
    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;

    const iconColor = useThemeColor({}, 'icon');
    const tintColor = useThemeColor({}, 'tint');
    const textColor = useThemeColor({}, 'text');
    const backgroundColor = useThemeColor({ light: '#f4f4f6', dark: '#1c1c1e' }, 'background');
    const cardBg = useThemeColor({ light: '#ffffff', dark: '#2c2c2e' }, 'background');
    const inputBg = useThemeColor({ light: '#e8e8ec', dark: '#2c2c2e' }, 'background');

    const runLocalSearch = useCallback(async (q: string, offset: number, append: boolean) => {
        const seq = ++requestSeqRef.current;
        if (append) {
            setLoadingMore(true);
        } else {
            setLoading(true);
        }
        setError(null);
        try {
            const res = await UkuleleApi.searchLibrary(q, offset, LOCAL_PAGE_SIZE);
            if (!visibleRef.current || seq !== requestSeqRef.current) return;
            setLocalItems(prev => (append ? [...prev, ...res.items] : res.items));
            setLocalTotal(res.total);
            setLocalIndexedCount(res.indexedCount);
            setLocalHasMore(res.hasMore);
        } catch (e: any) {
            if (!visibleRef.current || seq !== requestSeqRef.current) return;
            const msg = e?.message || 'Failed to search local library';
            setError(msg);
            onErrorRef.current?.('Library Search Failed', msg);
        } finally {
            if (seq === requestSeqRef.current) {
                setLoading(false);
                setLoadingMore(false);
            }
        }
    }, []);

    const runYoutubeSearch = useCallback(async (q: string) => {
        const trimmed = q.trim();
        const seq = ++requestSeqRef.current;
        if (!trimmed) {
            setYoutubeItems([]);
            setLoading(false);
            setError(null);
            return;
        }
        setLoading(true);
        setError(null);
        try {
            const res = await UkuleleApi.searchRemote(trimmed, 5);
            if (!visibleRef.current || seq !== requestSeqRef.current) return;
            setYoutubeItems(res);
        } catch (e: any) {
            if (!visibleRef.current || seq !== requestSeqRef.current) return;
            const msg = e?.message || 'Failed to search YouTube';
            setError(msg);
            onErrorRef.current?.('YouTube Search Failed', msg);
        } finally {
            if (seq === requestSeqRef.current) {
                setLoading(false);
            }
        }
    }, []);

    const runBrowse = useCallback(async (parent: string) => {
        const seq = ++requestSeqRef.current;
        setLoading(true);
        setError(null);
        try {
            const res = await UkuleleApi.browseLibrary(parent);
            if (!visibleRef.current || seq !== requestSeqRef.current) return;
            setBrowseItems(res.items);
            setBrowseBreadcrumbs(res.breadcrumbs);
            setBrowseIndexedCount(res.indexedCount);
        } catch (e: any) {
            if (!visibleRef.current || seq !== requestSeqRef.current) return;
            const msg = e?.message || 'Failed to browse library';
            setError(msg);
            onErrorRef.current?.('Browse Library Failed', msg);
        } finally {
            if (seq === requestSeqRef.current) {
                setLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        if (!visible) {
            if (debounceRef.current) {
                clearTimeout(debounceRef.current);
                debounceRef.current = null;
            }
            return;
        }

        if (debounceRef.current) {
            clearTimeout(debounceRef.current);
            debounceRef.current = null;
        }

        if (activeTab === 'browse') {
            void runBrowse(currentFolderToken);
            return;
        }

        debounceRef.current = setTimeout(() => {
            debounceRef.current = null;
            if (activeTab === 'local') {
                void runLocalSearch(query.trim(), 0, false);
            } else {
                void runYoutubeSearch(query);
            }
        }, DEBOUNCE_MS);

        return () => {
            if (debounceRef.current) {
                clearTimeout(debounceRef.current);
                debounceRef.current = null;
            }
        };
    }, [visible, activeTab, query, currentFolderToken, runLocalSearch, runYoutubeSearch, runBrowse]);

    const handleQueue = useCallback(async (source: string, playNext: boolean, rowKey: string) => {
        setBusyKey(`${rowKey}:${playNext ? 'next' : 'add'}`);
        try {
            await onQueueItem(source, playNext);
        } catch (e: any) {
            onErrorRef.current?.('Failed to Queue', e?.message || 'Failed to add track');
        } finally {
            setBusyKey(null);
        }
    }, [onQueueItem]);

    const handlePlaySfx = useCallback(async (source: string, rowKey: string) => {
        if (!onPlaySfx) return;
        setBusyKey(`${rowKey}:sfx`);
        try {
            await onPlaySfx(source);
        } catch (e: any) {
            onErrorRef.current?.('SFX Failed', e?.message || 'Failed to play SFX');
        } finally {
            setBusyKey(null);
        }
    }, [onPlaySfx]);

    const handleLoadMore = useCallback(() => {
        if (activeTab !== 'local' || !localHasMore || loading || loadingMore) return;
        void runLocalSearch(query.trim(), localItems.length, true);
    }, [activeTab, localHasMore, loading, loadingMore, query, localItems.length, runLocalSearch]);

    const handleSwitchTab = (tab: SearchTab) => {
        if (tab === activeTab) return;
        requestSeqRef.current += 1;
        setError(null);
        setLoading(false);
        setLoadingMore(false);
        setActiveTab(tab);
    };

    const handleOpenFolder = useCallback((token: string) => {
        requestSeqRef.current += 1;
        setError(null);
        setLoading(false);
        setLoadingMore(false);
        setCurrentFolderToken(token);
        setActiveTab('browse');
    }, []);

    const handleNavigateUp = useCallback(() => {
        if (browseBreadcrumbs.length >= 2) {
            setCurrentFolderToken(browseBreadcrumbs[browseBreadcrumbs.length - 2].token);
        } else {
            setCurrentFolderToken('');
        }
    }, [browseBreadcrumbs]);

    const canNavigateUp = browseBreadcrumbs.length > 1 || currentFolderToken.length > 0;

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
                            <Ionicons name="search" size={20} color={tintColor} />
                            <ThemedText type="subtitle">Search</ThemedText>
                        </View>
                        <TouchableOpacity
                            onPress={onClose}
                            accessibilityLabel="Close search"
                            testID="search-close-button"
                            style={styles.iconButton}
                        >
                            <Ionicons name="close" size={24} color={iconColor} />
                        </TouchableOpacity>
                    </View>

                    <View style={styles.tabRow}>
                        <TouchableOpacity
                            style={[styles.tabBtn, activeTab === 'local' && styles.tabBtnActive]}
                            onPress={() => handleSwitchTab('local')}
                            testID="search-tab-local"
                        >
                            <ThemedText style={[styles.tabText, activeTab === 'local' && styles.tabTextActive]}>
                                Local Library
                            </ThemedText>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.tabBtn, activeTab === 'browse' && styles.tabBtnActive]}
                            onPress={() => handleSwitchTab('browse')}
                            testID="search-tab-browse"
                        >
                            <ThemedText style={[styles.tabText, activeTab === 'browse' && styles.tabTextActive]}>
                                Folders
                            </ThemedText>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.tabBtn, activeTab === 'youtube' && styles.tabBtnActive]}
                            onPress={() => handleSwitchTab('youtube')}
                            testID="search-tab-youtube"
                        >
                            <ThemedText style={[styles.tabText, activeTab === 'youtube' && styles.tabTextActive]}>
                                YouTube
                            </ThemedText>
                        </TouchableOpacity>
                    </View>

                    {activeTab === 'browse' ? (
                        <View style={styles.breadcrumbBar}>
                            <TouchableOpacity
                                style={[
                                    styles.upBtn,
                                    { backgroundColor: inputBg },
                                    !canNavigateUp && { opacity: 0.4 },
                                ]}
                                onPress={handleNavigateUp}
                                disabled={!canNavigateUp}
                                accessibilityLabel="Parent folder"
                                testID="browse-up-button"
                            >
                                <Ionicons name="arrow-up" size={16} color={iconColor} />
                            </TouchableOpacity>
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={styles.breadcrumbScroll}
                            >
                                {browseBreadcrumbs.map((crumb, idx) => {
                                    const isLast = idx === browseBreadcrumbs.length - 1;
                                    return (
                                        <React.Fragment key={`${crumb.token || 'root'}-${idx}`}>
                                            {idx > 0 && (
                                                <ThemedText style={styles.breadcrumbSep}>/</ThemedText>
                                            )}
                                            <TouchableOpacity
                                                onPress={() => setCurrentFolderToken(crumb.token)}
                                                disabled={isLast}
                                                testID={`browse-breadcrumb-${crumb.token || 'root'}`}
                                                style={styles.breadcrumbChip}
                                            >
                                                <ThemedText
                                                    style={[
                                                        styles.breadcrumbText,
                                                        isLast && styles.breadcrumbTextActive,
                                                    ]}
                                                >
                                                    {crumb.name}
                                                </ThemedText>
                                            </TouchableOpacity>
                                        </React.Fragment>
                                    );
                                })}
                            </ScrollView>
                        </View>
                    ) : (
                        <View style={[styles.searchBox, { backgroundColor: inputBg }]}>
                            <Ionicons name="search-outline" size={18} color={iconColor} />
                            <TextInput
                                style={[styles.searchInput, { color: textColor }]}
                                placeholder={activeTab === 'local' ? 'Search local files & folders...' : 'Search YouTube...'}
                                placeholderTextColor="#888"
                                value={query}
                                onChangeText={setQuery}
                                autoCapitalize="none"
                                autoCorrect={false}
                                testID="search-input"
                            />
                            {query.length > 0 && (
                                <TouchableOpacity
                                    onPress={() => setQuery('')}
                                    accessibilityLabel="Clear search"
                                    testID="search-clear-button"
                                >
                                    <Ionicons name="close-circle" size={18} color={iconColor} />
                                </TouchableOpacity>
                            )}
                        </View>
                    )}

                    {activeTab === 'local' && !loading && localIndexedCount > 0 && (
                        <ThemedText style={styles.countHint}>
                            {localTotal} match{localTotal === 1 ? '' : 'es'} ({localIndexedCount} indexed)
                        </ThemedText>
                    )}

                    {error && (
                        <ThemedText style={styles.errorText} testID="search-error-text">
                            {error}
                        </ThemedText>
                    )}

                    {loading ? (
                        <View style={styles.centerBox}>
                            <ActivityIndicator size="small" color={tintColor} />
                            <ThemedText style={styles.mutedText}>
                                {activeTab === 'browse' ? 'Loading folder...' : 'Searching...'}
                            </ThemedText>
                        </View>
                    ) : activeTab === 'local' ? (
                        <FlatList
                            data={localItems}
                            keyExtractor={(item) => item.token}
                            style={styles.list}
                            onEndReached={handleLoadMore}
                            onEndReachedThreshold={0.4}
                            ListEmptyComponent={
                                <ThemedText style={styles.emptyText} testID="search-local-empty-text">
                                    {!error && localIndexedCount === 0
                                        ? 'No local library folders indexed. Configure allowedLocalPaths in ukulele.yml.'
                                        : 'No local items found'}
                                </ThemedText>
                            }
                            ListFooterComponent={
                                localHasMore ? (
                                    <TouchableOpacity
                                        style={[styles.loadMoreBtn, { backgroundColor: cardBg }]}
                                        onPress={handleLoadMore}
                                        disabled={loadingMore}
                                        testID="search-load-more-button"
                                    >
                                        {loadingMore ? (
                                            <ActivityIndicator size="small" color={tintColor} />
                                        ) : (
                                            <ThemedText style={styles.loadMoreText}>Load more</ThemedText>
                                        )}
                                    </TouchableOpacity>
                                ) : null
                            }
                            renderItem={({ item }) => (
                                <View style={[styles.resultRow, { backgroundColor: cardBg }]}>
                                    <Ionicons
                                        name={item.isDirectory ? 'folder-outline' : 'musical-note-outline'}
                                        size={20}
                                        color={item.isDirectory ? '#F57C00' : iconColor}
                                        style={styles.rowIcon}
                                    />
                                    {item.isDirectory ? (
                                        <TouchableOpacity
                                            style={styles.rowInfo}
                                            onPress={() => handleOpenFolder(item.token)}
                                            accessibilityLabel={`Open folder ${item.name}`}
                                            testID={`search-open-folder-${item.token}`}
                                        >
                                            <View style={styles.rowTitleLine}>
                                                <ThemedText type="defaultSemiBold" style={styles.rowTitle} numberOfLines={1}>
                                                    {item.name}
                                                </ThemedText>
                                                <View style={styles.dirBadge}>
                                                    <ThemedText style={styles.dirBadgeText}>DIR</ThemedText>
                                                </View>
                                            </View>
                                            <ThemedText style={styles.rowSubtitle} numberOfLines={1} ellipsizeMode="middle">
                                                {item.relativePath}
                                            </ThemedText>
                                        </TouchableOpacity>
                                    ) : (
                                        <View style={styles.rowInfo}>
                                            <View style={styles.rowTitleLine}>
                                                <ThemedText type="defaultSemiBold" style={styles.rowTitle} numberOfLines={1}>
                                                    {item.name}
                                                </ThemedText>
                                            </View>
                                            <ThemedText style={styles.rowSubtitle} numberOfLines={1} ellipsizeMode="middle">
                                                {item.relativePath}
                                            </ThemedText>
                                        </View>
                                    )}
                                    {!item.isDirectory && onPlaySfx && (
                                        <TouchableOpacity
                                            style={styles.rowSfxBtn}
                                            onPress={() => void handlePlaySfx(item.token, item.token)}
                                            disabled={busyKey !== null}
                                            accessibilityLabel="Play as SFX"
                                            testID={`search-sfx-${item.token}`}
                                        >
                                            {busyKey === `${item.token}:sfx` ? (
                                                <ActivityIndicator size="small" color="#ffffff" />
                                            ) : (
                                                <Ionicons name="flash-outline" size={16} color="#ffffff" />
                                            )}
                                        </TouchableOpacity>
                                    )}
                                    <TouchableOpacity
                                        style={styles.rowNextBtn}
                                        onPress={() => void handleQueue(item.token, true, item.token)}
                                        disabled={busyKey !== null}
                                        accessibilityLabel="Play next"
                                        testID={`search-play-next-${item.token}`}
                                    >
                                        {busyKey === `${item.token}:next` ? (
                                            <ActivityIndicator size="small" color="#ffffff" />
                                        ) : (
                                            <Ionicons name="play-skip-forward-outline" size={16} color="#ffffff" />
                                        )}
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={styles.rowAddBtn}
                                        onPress={() => void handleQueue(item.token, false, item.token)}
                                        disabled={busyKey !== null}
                                        accessibilityLabel="Add to queue"
                                        testID={`search-queue-${item.token}`}
                                    >
                                        {busyKey === `${item.token}:add` ? (
                                            <ActivityIndicator size="small" color="#ffffff" />
                                        ) : (
                                            <Ionicons name="add" size={18} color="#ffffff" />
                                        )}
                                    </TouchableOpacity>
                                </View>
                            )}
                        />
                    ) : activeTab === 'browse' ? (
                        <FlatList
                            data={browseItems}
                            keyExtractor={(item) => item.token}
                            style={styles.list}
                            ListEmptyComponent={
                                <ThemedText style={styles.emptyText} testID="browse-empty-text">
                                    {!error && browseIndexedCount === 0
                                        ? 'No local library folders indexed. Configure allowedLocalPaths in ukulele.yml.'
                                        : 'This folder is empty'}
                                </ThemedText>
                            }
                            renderItem={({ item }) => (
                                <View style={[styles.resultRow, { backgroundColor: cardBg }]}>
                                    {item.isDirectory ? (
                                        <TouchableOpacity
                                            style={styles.browseFolderTap}
                                            onPress={() => setCurrentFolderToken(item.token)}
                                            accessibilityLabel={`Open folder ${item.name}`}
                                            testID={`browse-folder-${item.token}`}
                                        >
                                            <Ionicons
                                                name="folder-outline"
                                                size={20}
                                                color="#F57C00"
                                                style={styles.rowIcon}
                                            />
                                            <View style={styles.rowInfo}>
                                                <View style={styles.rowTitleLine}>
                                                    <ThemedText type="defaultSemiBold" style={styles.rowTitle} numberOfLines={1}>
                                                        {item.name}
                                                    </ThemedText>
                                                    <View style={styles.dirBadge}>
                                                        <ThemedText style={styles.dirBadgeText}>DIR</ThemedText>
                                                    </View>
                                                </View>
                                                <ThemedText style={styles.rowSubtitle} numberOfLines={1} ellipsizeMode="middle">
                                                    {item.relativePath}
                                                </ThemedText>
                                            </View>
                                        </TouchableOpacity>
                                    ) : (
                                        <>
                                            <Ionicons
                                                name="musical-note-outline"
                                                size={20}
                                                color={iconColor}
                                                style={styles.rowIcon}
                                            />
                                            <View style={styles.rowInfo}>
                                                <View style={styles.rowTitleLine}>
                                                    <ThemedText type="defaultSemiBold" style={styles.rowTitle} numberOfLines={1}>
                                                        {item.name}
                                                    </ThemedText>
                                                </View>
                                                <ThemedText style={styles.rowSubtitle} numberOfLines={1} ellipsizeMode="middle">
                                                    {item.relativePath}
                                                </ThemedText>
                                            </View>
                                        </>
                                    )}
                                    {!item.isDirectory && onPlaySfx && (
                                        <TouchableOpacity
                                            style={styles.rowSfxBtn}
                                            onPress={() => void handlePlaySfx(item.token, item.token)}
                                            disabled={busyKey !== null}
                                            accessibilityLabel="Play as SFX"
                                            testID={`search-sfx-${item.token}`}
                                        >
                                            {busyKey === `${item.token}:sfx` ? (
                                                <ActivityIndicator size="small" color="#ffffff" />
                                            ) : (
                                                <Ionicons name="flash-outline" size={16} color="#ffffff" />
                                            )}
                                        </TouchableOpacity>
                                    )}
                                    <TouchableOpacity
                                        style={styles.rowNextBtn}
                                        onPress={() => void handleQueue(item.token, true, item.token)}
                                        disabled={busyKey !== null}
                                        accessibilityLabel="Play next"
                                        testID={`search-play-next-${item.token}`}
                                    >
                                        {busyKey === `${item.token}:next` ? (
                                            <ActivityIndicator size="small" color="#ffffff" />
                                        ) : (
                                            <Ionicons name="play-skip-forward-outline" size={16} color="#ffffff" />
                                        )}
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={styles.rowAddBtn}
                                        onPress={() => void handleQueue(item.token, false, item.token)}
                                        disabled={busyKey !== null}
                                        accessibilityLabel="Add to queue"
                                        testID={`search-queue-${item.token}`}
                                    >
                                        {busyKey === `${item.token}:add` ? (
                                            <ActivityIndicator size="small" color="#ffffff" />
                                        ) : (
                                            <Ionicons name="add" size={18} color="#ffffff" />
                                        )}
                                    </TouchableOpacity>
                                </View>
                            )}
                        />
                    ) : (
                        <FlatList
                            data={youtubeItems}
                            keyExtractor={(item, idx) => `${item.uri}#${idx}`}
                            style={styles.list}
                            ListEmptyComponent={
                                <ThemedText style={styles.emptyText}>
                                    {query.trim() ? 'No YouTube results found' : 'Type to search YouTube...'}
                                </ThemedText>
                            }
                            renderItem={({ item, index }) => {
                                const rowKey = `yt-${index}`;
                                return (
                                    <View style={[styles.resultRow, { backgroundColor: cardBg }]}>
                                        <Ionicons name="logo-youtube" size={18} color="#d9534f" style={styles.rowIcon} />
                                        <View style={styles.rowInfo}>
                                            <ThemedText type="defaultSemiBold" style={styles.rowTitle} numberOfLines={1}>
                                                {item.title}
                                            </ThemedText>
                                            <ThemedText style={styles.rowSubtitle} numberOfLines={1}>
                                                {item.author} · {formatDuration(item.duration)}
                                            </ThemedText>
                                        </View>
                                        {onPlaySfx && (
                                            <TouchableOpacity
                                                style={styles.rowSfxBtn}
                                                onPress={() => void handlePlaySfx(item.uri, rowKey)}
                                                disabled={busyKey !== null}
                                                accessibilityLabel="Play as SFX"
                                                testID={`search-sfx-yt-${index}`}
                                            >
                                                {busyKey === `${rowKey}:sfx` ? (
                                                    <ActivityIndicator size="small" color="#ffffff" />
                                                ) : (
                                                    <Ionicons name="flash-outline" size={16} color="#ffffff" />
                                                )}
                                            </TouchableOpacity>
                                        )}
                                        <TouchableOpacity
                                            style={styles.rowNextBtn}
                                            onPress={() => void handleQueue(item.uri, true, rowKey)}
                                            disabled={busyKey !== null}
                                            accessibilityLabel="Play next"
                                            testID={`search-play-next-yt-${index}`}
                                        >
                                            {busyKey === `${rowKey}:next` ? (
                                                <ActivityIndicator size="small" color="#ffffff" />
                                            ) : (
                                                <Ionicons name="play-skip-forward-outline" size={16} color="#ffffff" />
                                            )}
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={styles.rowAddBtn}
                                            onPress={() => void handleQueue(item.uri, false, rowKey)}
                                            disabled={busyKey !== null}
                                            accessibilityLabel="Add to queue"
                                            testID={`search-queue-yt-${index}`}
                                        >
                                            {busyKey === `${rowKey}:add` ? (
                                                <ActivityIndicator size="small" color="#ffffff" />
                                            ) : (
                                                <Ionicons name="add" size={18} color="#ffffff" />
                                            )}
                                        </TouchableOpacity>
                                    </View>
                                );
                            }}
                        />
                    )}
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
        height: '82%',
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
    },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    iconButton: {
        padding: 4,
    },
    tabRow: {
        flexDirection: 'row',
        gap: 8,
        marginBottom: 12,
    },
    tabBtn: {
        flex: 1,
        paddingVertical: 8,
        borderRadius: 8,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(128,128,128,0.35)',
    },
    tabBtnActive: {
        backgroundColor: '#0a7ea4',
        borderColor: '#0a7ea4',
    },
    tabText: {
        fontSize: 13,
        fontWeight: '600',
    },
    tabTextActive: {
        color: '#ffffff',
    },
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 6,
        gap: 8,
        marginBottom: 8,
    },
    breadcrumbBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 8,
    },
    upBtn: {
        width: 32,
        height: 32,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
    },
    breadcrumbScroll: {
        alignItems: 'center',
        gap: 4,
    },
    breadcrumbChip: {
        paddingHorizontal: 6,
        paddingVertical: 4,
        borderRadius: 6,
    },
    breadcrumbSep: {
        fontSize: 12,
        opacity: 0.45,
    },
    breadcrumbText: {
        fontSize: 12,
        color: '#0a7ea4',
        fontWeight: '600',
    },
    breadcrumbTextActive: {
        color: undefined,
        opacity: 0.85,
    },
    browseFolderTap: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minWidth: 0,
    },
    searchInput: {
        flex: 1,
        minWidth: 0,
        fontSize: 14,
        paddingVertical: 4,
    },
    countHint: {
        fontSize: 11,
        opacity: 0.7,
        marginBottom: 6,
    },
    errorText: {
        color: '#d9534f',
        fontSize: 13,
        marginBottom: 8,
    },
    centerBox: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        paddingVertical: 24,
    },
    mutedText: {
        fontSize: 13,
        opacity: 0.75,
    },
    emptyText: {
        textAlign: 'center',
        fontStyle: 'italic',
        opacity: 0.7,
        marginTop: 24,
    },
    list: {
        flex: 1,
    },
    resultRow: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 10,
        padding: 10,
        marginBottom: 8,
        gap: 8,
    },
    rowIcon: {
        flexShrink: 0,
    },
    rowInfo: {
        flex: 1,
        minWidth: 0,
    },
    rowTitleLine: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    rowTitle: {
        fontSize: 13,
        flexShrink: 1,
    },
    rowSubtitle: {
        fontSize: 11,
        opacity: 0.65,
    },
    dirBadge: {
        backgroundColor: '#F57C00',
        paddingHorizontal: 5,
        paddingVertical: 1,
        borderRadius: 4,
    },
    dirBadgeText: {
        color: '#ffffff',
        fontSize: 9,
        fontWeight: '700',
    },
    rowSfxBtn: {
        backgroundColor: '#7B1FA2',
        width: 32,
        height: 32,
        borderRadius: 6,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rowNextBtn: {
        backgroundColor: '#0a7ea4',
        width: 32,
        height: 32,
        borderRadius: 6,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rowAddBtn: {
        backgroundColor: '#2196F3',
        width: 32,
        height: 32,
        borderRadius: 6,
        alignItems: 'center',
        justifyContent: 'center',
    },
    loadMoreBtn: {
        paddingVertical: 10,
        borderRadius: 8,
        alignItems: 'center',
        marginTop: 4,
        marginBottom: 12,
    },
    loadMoreText: {
        fontSize: 13,
        fontWeight: '600',
        color: '#0a7ea4',
    },
});
