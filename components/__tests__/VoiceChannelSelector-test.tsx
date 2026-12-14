import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { VoiceChannelSelector } from '@/components/VoiceChannelSelector';

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

jest.mock('@/hooks/use-theme-color', () => ({
  useThemeColor: () => '#888888',
}));

describe('VoiceChannelSelector', () => {
  const channels = [
    { id: 'c1', name: 'General', memberCount: 3, containsOwner: true },
    { id: 'c2', name: 'AFK', memberCount: 0, containsOwner: false },
  ];

  it('displays Follow My Channel when owner is selected', () => {
    const { getByText } = render(
      <VoiceChannelSelector
        channels={channels}
        selectedChannelId="owner"
        onSelectChannel={jest.fn()}
      />
    );
    expect(getByText('Follow My Channel')).toBeTruthy();
  });

  it('renders member counts and calls onOpen when opened', () => {
    const onOpen = jest.fn();
    const { getByTestId, getByText } = render(
      <VoiceChannelSelector
        channels={channels}
        selectedChannelId="c1"
        onSelectChannel={jest.fn()}
        onOpen={onOpen}
      />
    );

    fireEvent.press(getByTestId('voice-channel-selector-button'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(getByText('General (3)')).toBeTruthy();
    expect(getByText('AFK (0)')).toBeTruthy();
  });
});
