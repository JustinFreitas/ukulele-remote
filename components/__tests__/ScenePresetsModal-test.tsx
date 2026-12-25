import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { ScenePresetsModal } from '@/components/ScenePresetsModal';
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
    getPresets: jest.fn(),
    savePreset: jest.fn(),
    updatePreset: jest.fn(),
    deletePreset: jest.fn(),
  },
}));

describe('ScenePresetsModal', () => {
  const samplePresets = [
    {
      id: 1,
      guildId: 'guild-1',
      name: 'Tavern',
      tracks: 'local:tavern1|local:tavern2',
      volume: 400,
      repeatTrack: false,
      queueLooping: true,
      trackFade: true,
      isDucked: false,
      updatedAt: 1700000000000,
    },
    {
      id: 2,
      guildId: 'guild-1',
      name: 'Boss Fight',
      tracks: 'https://youtu.be/boss',
      volume: 750,
      repeatTrack: true,
      queueLooping: false,
      trackFade: true,
      isDucked: true,
      updatedAt: 1700000001000,
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    (UkuleleApi.getPresets as jest.Mock).mockResolvedValue(samplePresets);
    (UkuleleApi.deletePreset as jest.Mock).mockResolvedValue(undefined);
  });

  it('loads presets, highlights activePresetId, and activates with fade toggle value', async () => {
    const onActivatePreset = jest.fn().mockResolvedValue(undefined);
    const { getByTestId, getByText } = render(
      <ScenePresetsModal
        visible={true}
        guildId="guild-1"
        activePresetId={1}
        onClose={jest.fn()}
        onActivatePreset={onActivatePreset}
      />
    );

    await waitFor(() => expect(getByText('Tavern')).toBeTruthy());
    expect(getByTestId('preset-item-1').props.accessibilityState?.selected).toBe(true);
    expect(getByTestId('preset-item-2').props.accessibilityState?.selected).toBe(false);

    // Toggle fade off and activate Boss Fight
    fireEvent(getByTestId('preset-fade-toggle'), 'valueChange', false);
    await act(async () => {
      fireEvent.press(getByTestId('preset-item-2'));
    });

    expect(onActivatePreset).toHaveBeenCalledWith(samplePresets[1], false);
  });

  it('captures current playback state and saves a new preset', async () => {
    const saved = {
      id: 3,
      guildId: 'guild-1',
      name: 'Dungeon',
      tracks: 'local:curr|local:next',
      volume: 600,
      repeatTrack: false,
      queueLooping: true,
      trackFade: true,
      isDucked: false,
      updatedAt: 1700000002000,
    };
    (UkuleleApi.savePreset as jest.Mock).mockResolvedValueOnce(saved);

    const { getByTestId, getByText } = render(
      <ScenePresetsModal
        visible={true}
        guildId="guild-1"
        onClose={jest.fn()}
        onActivatePreset={jest.fn()}
        onGetCurrentCapture={() => ({
          tracks: 'local:curr|local:next',
          volume: 600,
          repeatTrack: false,
          queueLooping: true,
          trackFade: true,
          isDucked: false,
        })}
      />
    );

    await waitFor(() => expect(getByText('Tavern')).toBeTruthy());

    fireEvent.press(getByTestId('preset-new-button'));
    fireEvent.changeText(getByTestId('preset-name-input'), 'Dungeon');
    fireEvent.press(getByTestId('preset-capture-button'));
    expect(getByTestId('preset-tracks-input').props.value).toBe('local:curr|local:next');

    await act(async () => {
      fireEvent.press(getByTestId('preset-save-button'));
    });

    expect(UkuleleApi.savePreset).toHaveBeenCalledWith('guild-1', {
      name: 'Dungeon',
      tracks: 'local:curr|local:next',
      volume: 600,
      repeatTrack: false,
      queueLooping: true,
      trackFade: true,
      isDucked: false,
    });
    expect(getByText('Dungeon')).toBeTruthy();
  });

  it('confirms before deleting a preset and removes it from list', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      const del = buttons?.find(b => b.style === 'destructive');
      void del?.onPress?.();
    });

    const { getByTestId, queryByText, getByText } = render(
      <ScenePresetsModal
        visible={true}
        guildId="guild-1"
        onClose={jest.fn()}
        onActivatePreset={jest.fn()}
      />
    );

    await waitFor(() => expect(getByText('Tavern')).toBeTruthy());

    await act(async () => {
      fireEvent.press(getByTestId('preset-delete-1'));
    });

    expect(alertSpy).toHaveBeenCalled();
    expect(UkuleleApi.deletePreset).toHaveBeenCalledWith('guild-1', 1);
    await waitFor(() => expect(queryByText('Tavern')).toBeNull());
    alertSpy.mockRestore();
  });

  it('edits and renames an existing preset in place via updatePreset including clearing volume and toggling switches', async () => {
    const updated = {
      id: 1,
      guildId: 'guild-1',
      name: 'Tavern Night',
      tracks: 'local:tavern1|local:bard',
      volume: null,
      repeatTrack: true,
      queueLooping: false,
      trackFade: false,
      isDucked: true,
      updatedAt: 1700000009000,
    };
    (UkuleleApi.updatePreset as jest.Mock).mockResolvedValueOnce(updated);

    const { getByTestId, getByText, queryByText } = render(
      <ScenePresetsModal
        visible={true}
        guildId="guild-1"
        onClose={jest.fn()}
        onActivatePreset={jest.fn()}
      />
    );

    await waitFor(() => expect(getByText('Tavern')).toBeTruthy());

    fireEvent.press(getByTestId('preset-edit-1'));
    expect(getByTestId('preset-form')).toBeTruthy();
    expect(getByTestId('preset-name-input').props.value).toBe('Tavern');
    expect(getByTestId('preset-tracks-input').props.value).toBe('local:tavern1|local:tavern2');
    expect(getByText('Saved Volume: 40%')).toBeTruthy();
    expect(getByText('Update')).toBeTruthy();

    fireEvent.changeText(getByTestId('preset-name-input'), 'Tavern Night');
    fireEvent.changeText(getByTestId('preset-tracks-input'), 'local:tavern1|local:bard');
    fireEvent.press(getByTestId('preset-form-clear-volume'));
    fireEvent(getByTestId('preset-form-loop-switch'), 'valueChange', false);
    fireEvent(getByTestId('preset-form-repeat-switch'), 'valueChange', true);
    fireEvent(getByTestId('preset-form-fade-switch'), 'valueChange', false);
    fireEvent(getByTestId('preset-form-duck-switch'), 'valueChange', true);

    await act(async () => {
      fireEvent.press(getByTestId('preset-save-button'));
    });

    expect(UkuleleApi.updatePreset).toHaveBeenCalledWith('guild-1', 1, {
      name: 'Tavern Night',
      tracks: 'local:tavern1|local:bard',
      volume: null,
      repeatTrack: true,
      queueLooping: false,
      trackFade: false,
      isDucked: true,
    });
    expect(UkuleleApi.savePreset).not.toHaveBeenCalled();
    expect(queryByText('Tavern')).toBeNull();
    expect(getByText('Tavern Night')).toBeTruthy();
    expect(queryByText('preset-form')).toBeNull();
  });

  it('surfaces update errors through onError and inline error text', async () => {
    const onError = jest.fn();
    (UkuleleApi.updatePreset as jest.Mock).mockRejectedValueOnce(new Error('Preset conflict'));

    const { getByTestId, getByText } = render(
      <ScenePresetsModal
        visible={true}
        guildId="guild-1"
        onClose={jest.fn()}
        onActivatePreset={jest.fn()}
        onError={onError}
      />
    );

    await waitFor(() => expect(getByText('Tavern')).toBeTruthy());
    fireEvent.press(getByTestId('preset-edit-1'));
    await act(async () => {
      fireEvent.press(getByTestId('preset-save-button'));
    });

    expect(onError).toHaveBeenCalledWith('Update Preset Failed', 'Preset conflict');
    expect(getByTestId('presets-error-text')).toBeTruthy();
    expect(getByText('Preset conflict')).toBeTruthy();
  });
});
