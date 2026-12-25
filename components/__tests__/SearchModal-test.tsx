import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SearchModal } from '@/components/SearchModal';
import { UkuleleApi } from '@/constants/ukulele-api';

jest.setTimeout(15000);

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

jest.mock('@/hooks/use-theme-color', () => ({
  useThemeColor: () => '#888888',
}));

jest.mock('@/constants/ukulele-api', () => ({
  UkuleleApi: {
    searchLibrary: jest.fn(),
    browseLibrary: jest.fn(),
    searchRemote: jest.fn(),
  },
}));

describe('SearchModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('debounces local library search, supports pagination, shows DIR badge, and queues or plays next', async () => {
    const onQueueItem = jest.fn().mockResolvedValue(true);
    (UkuleleApi.searchLibrary as jest.Mock)
      .mockResolvedValueOnce({
        items: [
          { token: 'local:aaa', name: 'Tavern Ambience', relativePath: 'Fantasy/Tavern Ambience', isDirectory: true },
        ],
        total: 2,
        offset: 0,
        limit: 50,
        hasMore: true,
        indexedCount: 120,
      })
      .mockResolvedValueOnce({
        items: [
          { token: 'local:bbb', name: 'Rain.flac', relativePath: 'Weather/Rain.flac', isDirectory: false },
        ],
        total: 2,
        offset: 1,
        limit: 50,
        hasMore: false,
        indexedCount: 120,
      });

    const { getByTestId, getByText } = render(
      <SearchModal visible={true} onClose={jest.fn()} onQueueItem={onQueueItem} />
    );

    expect(UkuleleApi.searchLibrary).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(UkuleleApi.searchLibrary).toHaveBeenCalledWith('', 0, 50);
    expect(getByText('Tavern Ambience')).toBeTruthy();
    expect(getByText('DIR')).toBeTruthy();
    expect(getByText('2 matches (120 indexed)')).toBeTruthy();

    // Load more page
    await act(async () => {
      fireEvent.press(getByTestId('search-load-more-button'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(UkuleleApi.searchLibrary).toHaveBeenLastCalledWith('', 1, 50);
    expect(getByText('Rain.flac')).toBeTruthy();

    // Play Next and Queue buttons send local token
    await act(async () => {
      fireEvent.press(getByTestId('search-play-next-local:bbb'));
      await Promise.resolve();
    });
    expect(onQueueItem).toHaveBeenCalledWith('local:bbb', true);

    await act(async () => {
      fireEvent.press(getByTestId('search-queue-local:aaa'));
      await Promise.resolve();
    });
    expect(onQueueItem).toHaveBeenCalledWith('local:aaa', false);
  });

  it('switches to YouTube tab, skips blank query, debounces search, and queues URI', async () => {
    const onQueueItem = jest.fn().mockResolvedValue(true);
    (UkuleleApi.searchRemote as jest.Mock).mockResolvedValueOnce([
      {
        title: 'Epic Battle Music',
        author: 'Composer',
        uri: 'https://www.youtube.com/watch?v=battle1',
        duration: 185000,
      },
    ]);

    const { getByTestId, getByText } = render(
      <SearchModal visible={true} onClose={jest.fn()} onQueueItem={onQueueItem} />
    );

    fireEvent.press(getByTestId('search-tab-youtube'));
    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
    });
    expect(UkuleleApi.searchRemote).not.toHaveBeenCalled();
    expect(getByText('Type to search YouTube...')).toBeTruthy();

    fireEvent.changeText(getByTestId('search-input'), 'epic battle');
    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(UkuleleApi.searchRemote).toHaveBeenCalledWith('epic battle', 5);
    expect(getByText('Epic Battle Music')).toBeTruthy();
    expect(getByText('Composer · 3:05')).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByTestId('search-play-next-yt-0'));
      await Promise.resolve();
    });
    expect(onQueueItem).toHaveBeenCalledWith('https://www.youtube.com/watch?v=battle1', true);
  });

  it('shows helpful config hint when no local library folders are indexed', async () => {
    (UkuleleApi.searchLibrary as jest.Mock).mockResolvedValueOnce({
      items: [],
      total: 0,
      offset: 0,
      limit: 50,
      hasMore: false,
      indexedCount: 0,
    });

    const { getByText, queryByText } = render(
      <SearchModal visible={true} onClose={jest.fn()} onQueueItem={jest.fn()} />
    );

    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      getByText('No local library folders indexed. Configure allowedLocalPaths in ukulele.yml.')
    ).toBeTruthy();
    expect(queryByText('No local items found')).toBeNull();
  });

  it('shows generic empty message when local library is indexed but query has no matches', async () => {
    (UkuleleApi.searchLibrary as jest.Mock).mockResolvedValueOnce({
      items: [],
      total: 0,
      offset: 0,
      limit: 50,
      hasMore: false,
      indexedCount: 42,
    });

    const { getByText } = render(
      <SearchModal visible={true} onClose={jest.fn()} onQueueItem={jest.fn()} />
    );

    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(getByText('No local items found')).toBeTruthy();
  });

  it('reports search errors through onError and renders inline error text', async () => {
    jest.useRealTimers();
    const onError = jest.fn();
    (UkuleleApi.searchLibrary as jest.Mock).mockRejectedValueOnce(new Error('Index offline'));

    const { getByTestId, queryByText } = render(
      <SearchModal
        visible={true}
        onClose={jest.fn()}
        onQueueItem={jest.fn()}
        onError={onError}
      />
    );

    await waitFor(() => expect(getByTestId('search-error-text')).toBeTruthy());
    expect(onError).toHaveBeenCalledWith('Library Search Failed', 'Index offline');
    expect(
      queryByText('No local library folders indexed. Configure allowedLocalPaths in ukulele.yml.')
    ).toBeNull();
  });

  it('triggers SFX on non-directory rows in Local Library and YouTube without closing modal', async () => {
    const onClose = jest.fn();
    const onPlaySfx = jest.fn().mockResolvedValue(undefined);
    (UkuleleApi.searchLibrary as jest.Mock).mockResolvedValueOnce({
      items: [
        { token: 'local:dir1', name: 'Combat', relativePath: 'Audio/Combat', isDirectory: true },
        { token: 'local:sfx1', name: 'Thunder.wav', relativePath: 'SFX/Thunder.wav', isDirectory: false },
      ],
      total: 2,
      offset: 0,
      limit: 50,
      hasMore: false,
      indexedCount: 10,
    });
    (UkuleleApi.searchRemote as jest.Mock).mockResolvedValueOnce([
      {
        title: 'Airhorn',
        author: 'SFX',
        uri: 'https://www.youtube.com/watch?v=horn1',
        duration: 4000,
      },
    ]);

    const { getByTestId, queryByTestId } = render(
      <SearchModal
        visible={true}
        onClose={onClose}
        onQueueItem={jest.fn()}
        onPlaySfx={onPlaySfx}
      />
    );

    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
      await Promise.resolve();
    });

    // No SFX button on directory row
    expect(queryByTestId('search-sfx-local:dir1')).toBeNull();
    expect(getByTestId('search-sfx-local:sfx1')).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByTestId('search-sfx-local:sfx1'));
      await Promise.resolve();
    });
    expect(onPlaySfx).toHaveBeenCalledWith('local:sfx1');
    expect(onClose).not.toHaveBeenCalled();

    // Switch to YouTube and trigger SFX
    fireEvent.press(getByTestId('search-tab-youtube'));
    fireEvent.changeText(getByTestId('search-input'), 'airhorn');
    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.press(getByTestId('search-sfx-yt-0'));
      await Promise.resolve();
    });
    expect(onPlaySfx).toHaveBeenCalledWith('https://www.youtube.com/watch?v=horn1');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('browses folders with drill-down, breadcrumbs, Up button, SFX, and DIR jump from Local Library', async () => {
    const onQueueItem = jest.fn().mockResolvedValue(true);
    const onPlaySfx = jest.fn().mockResolvedValue(undefined);
    (UkuleleApi.searchLibrary as jest.Mock).mockResolvedValueOnce({
      items: [
        { token: 'local:fantasy', name: 'Fantasy', relativePath: 'Fantasy', isDirectory: true },
      ],
      total: 1,
      offset: 0,
      limit: 50,
      hasMore: false,
      indexedCount: 25,
    });
    (UkuleleApi.browseLibrary as jest.Mock)
      .mockResolvedValueOnce({
        parentToken: 'local:fantasy',
        parentName: 'Fantasy',
        breadcrumbs: [
          { token: '', name: 'Library' },
          { token: 'local:fantasy', name: 'Fantasy' },
        ],
        items: [
          { token: 'local:tavern', name: 'Tavern', relativePath: 'Fantasy/Tavern', isDirectory: true },
          { token: 'local:lute', name: 'Lute.flac', relativePath: 'Fantasy/Lute.flac', isDirectory: false },
        ],
        indexedCount: 25,
      })
      .mockResolvedValueOnce({
        parentToken: 'local:tavern',
        parentName: 'Tavern',
        breadcrumbs: [
          { token: '', name: 'Library' },
          { token: 'local:fantasy', name: 'Fantasy' },
          { token: 'local:tavern', name: 'Tavern' },
        ],
        items: [
          { token: 'local:fire', name: 'Hearth.ogg', relativePath: 'Fantasy/Tavern/Hearth.ogg', isDirectory: false },
        ],
        indexedCount: 25,
      })
      .mockResolvedValueOnce({
        parentToken: 'local:fantasy',
        parentName: 'Fantasy',
        breadcrumbs: [
          { token: '', name: 'Library' },
          { token: 'local:fantasy', name: 'Fantasy' },
        ],
        items: [
          { token: 'local:tavern', name: 'Tavern', relativePath: 'Fantasy/Tavern', isDirectory: true },
        ],
        indexedCount: 25,
      })
      .mockResolvedValueOnce({
        parentToken: '',
        parentName: 'Library',
        breadcrumbs: [{ token: '', name: 'Library' }],
        items: [
          { token: 'local:fantasy', name: 'Fantasy', relativePath: 'Fantasy', isDirectory: true },
        ],
        indexedCount: 25,
      });

    const { getByTestId, getByText } = render(
      <SearchModal
        visible={true}
        onClose={jest.fn()}
        onQueueItem={onQueueItem}
        onPlaySfx={onPlaySfx}
      />
    );

    // Wait for initial Local Library search
    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
      await Promise.resolve();
    });

    // Tapping DIR row title in Local Library jumps directly to Folders tab at that folder
    await act(async () => {
      fireEvent.press(getByTestId('search-open-folder-local:fantasy'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(UkuleleApi.browseLibrary).toHaveBeenCalledWith('local:fantasy');
    expect(getByText('Tavern')).toBeTruthy();
    expect(getByText('Lute.flac')).toBeTruthy();

    // SFX works on non-directory browse items
    await act(async () => {
      fireEvent.press(getByTestId('search-sfx-local:lute'));
      await Promise.resolve();
    });
    expect(onPlaySfx).toHaveBeenCalledWith('local:lute');

    // Queue entire folder with + button
    await act(async () => {
      fireEvent.press(getByTestId('search-queue-local:tavern'));
      await Promise.resolve();
    });
    expect(onQueueItem).toHaveBeenCalledWith('local:tavern', false);

    // Drill down into Tavern
    await act(async () => {
      fireEvent.press(getByTestId('browse-folder-local:tavern'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(UkuleleApi.browseLibrary).toHaveBeenLastCalledWith('local:tavern');
    expect(getByText('Hearth.ogg')).toBeTruthy();

    // Navigate up one level
    await act(async () => {
      fireEvent.press(getByTestId('browse-up-button'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(UkuleleApi.browseLibrary).toHaveBeenLastCalledWith('local:fantasy');

    // Click root breadcrumb
    await act(async () => {
      fireEvent.press(getByTestId('browse-breadcrumb-root'));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(UkuleleApi.browseLibrary).toHaveBeenLastCalledWith('');
    expect(getByTestId('browse-up-button').props.accessibilityState?.disabled).toBe(true);
  });
});
