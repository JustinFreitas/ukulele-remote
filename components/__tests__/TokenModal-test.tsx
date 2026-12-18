import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { TokenModal } from '@/components/TokenModal';

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

jest.mock('@/hooks/use-theme-color', () => ({
  useThemeColor: () => '#888888',
}));

describe('TokenModal', () => {
  it('saves trimmed token and supports clearing and error display', () => {
    const onSave = jest.fn();
    const onClear = jest.fn();
    const { getByTestId, getByText } = render(
      <TokenModal
        visible={true}
        required={true}
        initialError="Invalid token (401)"
        onSave={onSave}
        onClear={onClear}
      />
    );

    expect(getByText('Invalid token (401)')).toBeTruthy();

    fireEvent.press(getByTestId('token-save-button'));
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.changeText(getByTestId('token-input'), '  abc-123  ');
    fireEvent.press(getByTestId('token-save-button'));
    expect(onSave).toHaveBeenCalledWith('abc-123');

    fireEvent.press(getByTestId('token-clear-button'));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
