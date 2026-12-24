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
});
