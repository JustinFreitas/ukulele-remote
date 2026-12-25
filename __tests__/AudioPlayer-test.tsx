import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { AudioPlayer } from '../components/AudioPlayer';

// Mock Expo icons
jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

// Mock hooks
jest.mock('@/hooks/use-theme-color', () => ({
  useThemeColor: () => '#000000',
}));

describe('AudioPlayer UI Interactions', () => {
  const mockProps = {
    isPlaying: false,
    onPlayPause: jest.fn(),
    onNext: jest.fn(),
    onPrev: jest.fn(),
    volume: 0.5,
    onVolumeChange: jest.fn(),
    currentTrack: 'Test Track',
    minVolume: 0,
    maxVolume: 100,
    position: 0,
    duration: 300,
    onSeek: jest.fn(),
    onFadeIn: jest.fn(),
    onFadeOut: jest.fn(),
    onStop: jest.fn(),
    onShuffle: jest.fn(),
    onToggleRepeat: jest.fn(),
    onToggleLoop: jest.fn(),
    repeat: false,
    loop: false,
    autoFadeIn: false,
  };

  it('renders correctly with track name', () => {
    const { getByText } = render(<AudioPlayer {...mockProps} />);
    expect(getByText('Test Track')).toBeTruthy();
  });

  it('calls onPlayPause when the play button is pressed', () => {
    const { getByTestId } = render(<AudioPlayer {...mockProps} />);
    
    const playButton = getByTestId('play-pause-button');
    fireEvent.press(playButton);
    expect(mockProps.onPlayPause).toHaveBeenCalled();
  });

  it('calls onVolumeChange with +5% when the +5 button is pressed', () => {
    const { getByText } = render(<AudioPlayer {...mockProps} />);
    // Config default VOL_STEP_MEDIUM is 5
    const plusFiveButton = getByText('+5');
    fireEvent.press(plusFiveButton);
    
    // 0.5 + 0.05 = 0.55
    expect(mockProps.onVolumeChange).toHaveBeenCalledWith(0.55);
  });

  it('preserves default small/medium/large steps (1/5/10) when range >= 100 (optimal <= 1)', () => {
    const onVolumeChange = jest.fn();
    const { getByText, queryByText } = render(
      <AudioPlayer {...mockProps} minVolume={0} maxVolume={800} onVolumeChange={onVolumeChange} />
    );

    expect(getByText('-10')).toBeTruthy();
    expect(getByText('-5')).toBeTruthy();
    expect(getByText('-1')).toBeTruthy();
    expect(getByText('+1')).toBeTruthy();
    expect(getByText('+5')).toBeTruthy();
    expect(getByText('+10')).toBeTruthy();
    // Ensure medium step was NOT overwritten to 3
    expect(queryByText('+3')).toBeNull();

    fireEvent.press(getByText('+10'));
    expect(onVolumeChange).toHaveBeenCalledWith(0.6);
  });

  it('scales volume steps dynamically when min/max range is narrow', () => {
    const onVolumeChange = jest.fn();
    // range = 30 -> optimal = ceil(100/30) = 4 -> medium = max(5, 12) = 12, large = max(10, 20) = 20
    const { getByText } = render(
      <AudioPlayer {...mockProps} minVolume={0} maxVolume={30} onVolumeChange={onVolumeChange} />
    );

    expect(getByText('+4')).toBeTruthy();
    expect(getByText('+12')).toBeTruthy();
    expect(getByText('+20')).toBeTruthy();
  });

  it('renders RAM cache badge when currentTrack has cacheState MEMORY', () => {
    const { getByTestId, getByText } = render(
      <AudioPlayer {...mockProps} cacheState="MEMORY" />
    );

    expect(getByTestId('cache-state-badge')).toBeTruthy();
    expect(getByText('RAM')).toBeTruthy();
  });

  it('disables prev-button when hasPrev is false and enables it when true', () => {
    const onPrev = jest.fn();
    const { getByTestId, rerender } = render(
      <AudioPlayer {...mockProps} onPrev={onPrev} hasPrev={false} />
    );

    expect(getByTestId('prev-button').props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(getByTestId('prev-button'));
    expect(onPrev).not.toHaveBeenCalled();

    rerender(<AudioPlayer {...mockProps} onPrev={onPrev} hasPrev={true} />);
    expect(getByTestId('prev-button').props.accessibilityState?.disabled).toBe(false);
    fireEvent.press(getByTestId('prev-button'));
    expect(onPrev).toHaveBeenCalledTimes(1);
  });

  it('renders Duck and Fade & Skip pills in secondary row and respects disabled states', () => {
    const onToggleDuck = jest.fn();
    const onFadeSkip = jest.fn();
    const { getByTestId, getByText, rerender } = render(
      <AudioPlayer
        {...mockProps}
        isPlaying={true}
        isDucked={false}
        isFadedOut={false}
        isFadeSkipping={false}
        onToggleDuck={onToggleDuck}
        onFadeSkip={onFadeSkip}
      />
    );

    expect(getByText('Duck')).toBeTruthy();
    expect(getByText('Fade & Skip')).toBeTruthy();

    fireEvent.press(getByTestId('duck-button'));
    expect(onToggleDuck).toHaveBeenCalledTimes(1);

    fireEvent.press(getByTestId('fade-skip-button'));
    expect(onFadeSkip).toHaveBeenCalledTimes(1);

    rerender(
      <AudioPlayer
        {...mockProps}
        isPlaying={true}
        isDucked={true}
        isFadedOut={true}
        onToggleDuck={onToggleDuck}
        onFadeSkip={onFadeSkip}
      />
    );

    expect(getByText('Ducked')).toBeTruthy();
    expect(getByTestId('duck-button').props.accessibilityState?.selected).toBe(true);
    expect(getByTestId('fade-skip-button').props.accessibilityState?.disabled).toBe(true);

    rerender(
      <AudioPlayer
        {...mockProps}
        isPlaying={false}
        onToggleDuck={onToggleDuck}
        onFadeSkip={onFadeSkip}
      />
    );
    expect(getByTestId('fade-skip-button').props.accessibilityState?.disabled).toBe(true);

    rerender(
      <AudioPlayer
        {...mockProps}
        isPlaying={true}
        isFadeSkipping={true}
        onToggleDuck={onToggleDuck}
        onFadeSkip={onFadeSkip}
      />
    );
    expect(getByText('Fading...')).toBeTruthy();
    expect(getByTestId('fade-skip-button').props.accessibilityState?.disabled).toBe(true);
  });

  it('renders active SFX chip with stop button when activeSfx is set and hides when null', () => {
    const onStopSfx = jest.fn();
    const { getByTestId, getByText, queryByTestId, rerender } = render(
      <AudioPlayer {...mockProps} activeSfx={null} onStopSfx={onStopSfx} />
    );

    expect(queryByTestId('active-sfx-chip')).toBeNull();
    expect(queryByTestId('stop-sfx-button')).toBeNull();

    rerender(
      <AudioPlayer {...mockProps} activeSfx="Dragon Roar" onStopSfx={onStopSfx} />
    );

    expect(getByTestId('active-sfx-chip')).toBeTruthy();
    expect(getByText('⚡ SFX: Dragon Roar')).toBeTruthy();

    fireEvent.press(getByTestId('stop-sfx-button'));
    expect(onStopSfx).toHaveBeenCalledTimes(1);
  });
});
