import React from 'react';
import { Platform } from 'react-native';
import { render } from '@testing-library/react-native';
import { isEditableTarget, useWebShortcuts, WebShortcutHandlers } from '@/hooks/use-web-shortcuts';

function Harness(props: WebShortcutHandlers) {
  useWebShortcuts(props);
  return null;
}

describe('useWebShortcuts', () => {
  const originalOS = Platform.OS;
  const originalWindow = (global as any).window;
  let listeners: Record<string, ((e: any) => void)[]>;
  let addEventListenerMock: jest.Mock;
  let removeEventListenerMock: jest.Mock;

  beforeEach(() => {
    listeners = {};
    addEventListenerMock = jest.fn((type: string, fn: (e: any) => void) => {
      listeners[type] = listeners[type] || [];
      listeners[type].push(fn);
    });
    removeEventListenerMock = jest.fn((type: string, fn: (e: any) => void) => {
      listeners[type] = (listeners[type] || []).filter(f => f !== fn);
    });
    (global as any).window = {
      addEventListener: addEventListenerMock,
      removeEventListener: removeEventListenerMock,
    };
    Platform.OS = 'web';
  });

  afterEach(() => {
    Platform.OS = originalOS;
    (global as any).window = originalWindow;
  });

  const dispatchKey = (event: Partial<KeyboardEvent> & { target?: any }) => {
    const preventDefault = jest.fn();
    (listeners['keydown'] || []).forEach(fn =>
      fn({
        key: '',
        code: '',
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        preventDefault,
        ...event,
      })
    );
    return preventDefault;
  };

  it('detects editable targets accurately', () => {
    expect(isEditableTarget({ tagName: 'INPUT' } as any)).toBe(true);
    expect(isEditableTarget({ tagName: 'textarea' } as any)).toBe(true);
    expect(isEditableTarget({ tagName: 'SELECT' } as any)).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: true } as any)).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV' } as any)).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });

  it('does not attach listener off web or when window is undefined', () => {
    Platform.OS = 'ios';
    const handlers = {
      enabled: true,
      onPlayPause: jest.fn(),
      onSeekBy: jest.fn(),
      onVolumeBy: jest.fn(),
      onToggleDuck: jest.fn(),
      onNext: jest.fn(),
      onPrev: jest.fn(),
    };
    const iosRender = render(<Harness {...handlers} />);
    expect(addEventListenerMock).not.toHaveBeenCalled();
    iosRender.unmount();

    Platform.OS = 'web';
    (global as any).window = undefined;
    const ssrRender = render(<Harness {...handlers} />);
    expect(addEventListenerMock).not.toHaveBeenCalled();
    ssrRender.unmount();
  });

  it('attaches one listener, handles all bindings, ignores modifiers/inputs/disabled, and updates refs without re-binding', () => {
    const h1: WebShortcutHandlers = {
      enabled: true,
      onPlayPause: jest.fn(),
      onSeekBy: jest.fn(),
      onVolumeBy: jest.fn(),
      onToggleDuck: jest.fn(),
      onNext: jest.fn(),
      onPrev: jest.fn(),
    };

    const { rerender, unmount } = render(<Harness {...h1} />);
    expect(addEventListenerMock).toHaveBeenCalledTimes(1);

    const preventSpace = dispatchKey({ code: 'Space', key: ' ' });
    expect(preventSpace).toHaveBeenCalled();
    expect(h1.onPlayPause).toHaveBeenCalledTimes(1);

    dispatchKey({ key: 'ArrowRight' });
    dispatchKey({ key: 'ArrowLeft' });
    expect(h1.onSeekBy).toHaveBeenNthCalledWith(1, 10000);
    expect(h1.onSeekBy).toHaveBeenNthCalledWith(2, -10000);

    dispatchKey({ key: 'ArrowUp' });
    dispatchKey({ key: 'ArrowDown' });
    expect(h1.onVolumeBy).toHaveBeenNthCalledWith(1, 0.05);
    expect(h1.onVolumeBy).toHaveBeenNthCalledWith(2, -0.05);

    dispatchKey({ key: 'd' });
    dispatchKey({ key: 'N' });
    dispatchKey({ key: 'p' });
    expect(h1.onToggleDuck).toHaveBeenCalledTimes(1);
    expect(h1.onNext).toHaveBeenCalledTimes(1);
    expect(h1.onPrev).toHaveBeenCalledTimes(1);

    // Ignore modifier combos & editable targets
    dispatchKey({ key: 'n', ctrlKey: true });
    dispatchKey({ key: 'd', metaKey: true });
    dispatchKey({ key: 'p', altKey: true });
    dispatchKey({ key: ' ', code: 'Space', target: { tagName: 'INPUT' } });
    expect(h1.onNext).toHaveBeenCalledTimes(1);
    expect(h1.onToggleDuck).toHaveBeenCalledTimes(1);
    expect(h1.onPrev).toHaveBeenCalledTimes(1);
    expect(h1.onPlayPause).toHaveBeenCalledTimes(1);

    // Updating handlers does NOT re-register listener
    const h2: WebShortcutHandlers = {
      ...h1,
      onPlayPause: jest.fn(),
    };
    rerender(<Harness {...h2} />);
    expect(addEventListenerMock).toHaveBeenCalledTimes(1);
    dispatchKey({ code: 'Space', key: ' ' });
    expect(h2.onPlayPause).toHaveBeenCalledTimes(1);

    // Disabled state suppresses shortcuts
    rerender(<Harness {...h2} enabled={false} />);
    dispatchKey({ key: 'd' });
    expect(h2.onToggleDuck).toHaveBeenCalledTimes(1);

    unmount();
    expect(removeEventListenerMock).toHaveBeenCalledTimes(1);
  });
});
