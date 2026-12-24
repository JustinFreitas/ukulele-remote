import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { DiagnosticsModal, formatUptime } from '@/components/DiagnosticsModal';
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
    getDiagnostics: jest.fn(),
    runPlaybackCanary: jest.fn(),
  },
}));

describe('DiagnosticsModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('formats uptime durations cleanly', () => {
    expect(formatUptime(42000)).toBe('42s');
    expect(formatUptime(125000)).toBe('2m 5s');
    expect(formatUptime(3661000)).toBe('1h 1m 1s');
    expect(formatUptime(90060000)).toBe('1d 1h 1m');
  });

  it('fetches and displays diagnostics metrics when opened', async () => {
    (UkuleleApi.getDiagnostics as jest.Mock).mockResolvedValueOnce({
      version: '2.30.8',
      uptimeMs: 3661000,
      javaVersion: '25.0.2',
      jda: { shardsTotal: 1, shardsConnected: 1, averageGatewayPingMs: 45.5 },
      jvm: { heapUsedMb: 128.45, heapMaxMb: 1024.0 },
      cache: { enabled: true, usedMb: 12.5, maxMb: 64.0, entryCount: 3 },
    });

    const { getByText } = render(<DiagnosticsModal visible={true} onClose={jest.fn()} />);

    await waitFor(() => {
      expect(getByText('v2.30.8 (Java 25.0.2)')).toBeTruthy();
    });
    expect(getByText('1h 1m 1s')).toBeTruthy();
    expect(getByText(/1\/1 shards/)).toBeTruthy();
    expect(getByText('128.4 / 1024 MB')).toBeTruthy();
    expect(getByText('12.5 / 64 MB (3 entries)')).toBeTruthy();
  });

  it('displays error message when diagnostics fetch fails', async () => {
    (UkuleleApi.getDiagnostics as jest.Mock).mockRejectedValueOnce(new Error('Server unreachable'));

    const { getByText } = render(<DiagnosticsModal visible={true} onClose={jest.fn()} />);

    await waitFor(() => {
      expect(getByText('Server unreachable')).toBeTruthy();
    });
  });

  it('runs playback canary and renders PASS and FAIL results', async () => {
    (UkuleleApi.getDiagnostics as jest.Mock).mockResolvedValue({
      version: '2.30.8',
      uptimeMs: 10000,
      javaVersion: '25.0.2',
      jda: { shardsTotal: 1, shardsConnected: 1, averageGatewayPingMs: 50 },
      jvm: { heapUsedMb: 100, heapMaxMb: 1024 },
      cache: { enabled: false, usedMb: 0, maxMb: 0, entryCount: 0 },
    });

    let resolveCanary!: (v: any) => void;
    (UkuleleApi.runPlaybackCanary as jest.Mock).mockImplementationOnce(
      () => new Promise(resolve => { resolveCanary = resolve; })
    );

    const { getByTestId, getByText } = render(<DiagnosticsModal visible={true} onClose={jest.fn()} />);

    await waitFor(() => expect(getByText('Disabled')).toBeTruthy());

    fireEvent.press(getByTestId('run-canary-button'));
    expect(getByText('Running Canary...')).toBeTruthy();

    await act(async () => {
      resolveCanary({
        ok: true,
        latencyMs: 412,
        trackTitle: 'Me at the zoo',
        source: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
        error: null,
      });
    });

    expect(getByText('PASS')).toBeTruthy();
    expect(getByText('412 ms')).toBeTruthy();
    expect(getByText('Me at the zoo')).toBeTruthy();

    (UkuleleApi.runPlaybackCanary as jest.Mock).mockResolvedValueOnce({
      ok: false,
      latencyMs: 10002,
      trackTitle: null,
      source: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
      error: 'Timed out resolving track',
    });

    fireEvent.press(getByTestId('run-canary-button'));
    await waitFor(() => expect(getByText('FAIL')).toBeTruthy());
    expect(getByText('Timed out resolving track')).toBeTruthy();
  });

  it('renders cached lastCanary from diagnostics and invokes onDiagnosticsUpdated', async () => {
    const onDiagnosticsUpdated = jest.fn();
    const diagPayload = {
      version: '2.30.9',
      uptimeMs: 60000,
      javaVersion: '25.0.5.1',
      jda: { shardsTotal: 1, shardsConnected: 1, averageGatewayPingMs: 42 },
      jvm: { heapUsedMb: 120, heapMaxMb: 1024 },
      cache: { enabled: false, usedMb: 0, maxMb: 0, entryCount: 0 },
      lastCanary: {
        ok: false,
        latencyMs: 9999,
        trackTitle: null,
        source: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
        error: 'Scheduled probe failed',
        checkedAtEpochMs: 1700000000000,
      },
    };
    (UkuleleApi.getDiagnostics as jest.Mock).mockResolvedValueOnce(diagPayload);

    const { getByText } = render(
      <DiagnosticsModal
        visible={true}
        onClose={jest.fn()}
        onDiagnosticsUpdated={onDiagnosticsUpdated}
      />
    );

    await waitFor(() => expect(getByText('Scheduled probe failed')).toBeTruthy());
    expect(getByText('FAIL')).toBeTruthy();
    expect(onDiagnosticsUpdated).toHaveBeenCalledWith(diagPayload);
  });

  it('clears stale manual canaryResult when refreshed so newer lastCanary is displayed', async () => {
    (UkuleleApi.getDiagnostics as jest.Mock).mockResolvedValueOnce({
      version: '2.30.9',
      uptimeMs: 10000,
      javaVersion: '25.0.5.1',
      jda: { shardsTotal: 1, shardsConnected: 1, averageGatewayPingMs: 50 },
      jvm: { heapUsedMb: 100, heapMaxMb: 1024 },
      cache: { enabled: false, usedMb: 0, maxMb: 0, entryCount: 0 },
      lastCanary: null,
    });
    (UkuleleApi.runPlaybackCanary as jest.Mock).mockResolvedValueOnce({
      ok: true,
      latencyMs: 200,
      trackTitle: 'Me at the zoo',
      source: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
      error: null,
    });

    const { getByTestId, getByText } = render(<DiagnosticsModal visible={true} onClose={jest.fn()} />);
    await waitFor(() => expect(getByText('Disabled')).toBeTruthy());

    fireEvent.press(getByTestId('run-canary-button'));
    await waitFor(() => expect(getByText('PASS')).toBeTruthy());

    (UkuleleApi.getDiagnostics as jest.Mock).mockResolvedValueOnce({
      version: '2.30.9',
      uptimeMs: 20000,
      javaVersion: '25.0.5.1',
      jda: { shardsTotal: 1, shardsConnected: 1, averageGatewayPingMs: 50 },
      jvm: { heapUsedMb: 100, heapMaxMb: 1024 },
      cache: { enabled: false, usedMb: 0, maxMb: 0, entryCount: 0 },
      lastCanary: {
        ok: false,
        latencyMs: 10000,
        trackTitle: null,
        source: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
        error: 'Newer scheduled failure',
        checkedAtEpochMs: 1700000005000,
      },
    });

    fireEvent.press(getByTestId('diagnostics-refresh-button'));
    await waitFor(() => expect(getByText('Newer scheduled failure')).toBeTruthy());
    expect(getByText('FAIL')).toBeTruthy();
  });

  it('renders Cipher Health row only when cipher is configured', async () => {
    (UkuleleApi.getDiagnostics as jest.Mock).mockResolvedValueOnce({
      version: '2.30.9',
      uptimeMs: 10000,
      javaVersion: '25.0.5.1',
      jda: { shardsTotal: 1, shardsConnected: 1, averageGatewayPingMs: 50 },
      jvm: { heapUsedMb: 100, heapMaxMb: 1024 },
      cache: { enabled: false, usedMb: 0, maxMb: 0, entryCount: 0 },
      cipher: {
        configured: false,
        endpoint: null,
        ok: null,
        latencyMs: null,
        error: null,
      },
    });

    const { queryByTestId, rerender } = render(<DiagnosticsModal visible={true} onClose={jest.fn()} />);
    await waitFor(() => expect(UkuleleApi.getDiagnostics).toHaveBeenCalledTimes(1));
    expect(queryByTestId('cipher-health-row')).toBeNull();

    (UkuleleApi.getDiagnostics as jest.Mock).mockResolvedValueOnce({
      version: '2.30.9',
      uptimeMs: 10000,
      javaVersion: '25.0.5.1',
      jda: { shardsTotal: 1, shardsConnected: 1, averageGatewayPingMs: 50 },
      jvm: { heapUsedMb: 100, heapMaxMb: 1024 },
      cache: { enabled: false, usedMb: 0, maxMb: 0, entryCount: 0 },
      cipher: {
        configured: true,
        endpoint: 'https://cipher.example.com:8001',
        ok: true,
        latencyMs: 38,
        error: null,
      },
    });

    rerender(<DiagnosticsModal visible={false} onClose={jest.fn()} />);
    rerender(<DiagnosticsModal visible={true} onClose={jest.fn()} />);

    await waitFor(() => expect(queryByTestId('cipher-health-row')).toBeTruthy());
    expect(queryByTestId('cipher-health-row')).toBeTruthy();

    (UkuleleApi.getDiagnostics as jest.Mock).mockResolvedValueOnce({
      version: '2.30.9',
      uptimeMs: 10000,
      javaVersion: '25.0.5.1',
      jda: { shardsTotal: 1, shardsConnected: 1, averageGatewayPingMs: 50 },
      jvm: { heapUsedMb: 100, heapMaxMb: 1024 },
      cache: { enabled: false, usedMb: 0, maxMb: 0, entryCount: 0 },
      cipher: {
        configured: true,
        endpoint: 'https://cipher.example.com:8001',
        ok: false,
        latencyMs: 5000,
        error: 'Connection refused',
      },
    });

    rerender(<DiagnosticsModal visible={false} onClose={jest.fn()} />);
    const refreshed = render(<DiagnosticsModal visible={true} onClose={jest.fn()} />);
    await waitFor(() => expect(refreshed.getByText('Connection refused')).toBeTruthy());
    expect(refreshed.getByText('FAIL')).toBeTruthy();
    expect(refreshed.getByText('https://cipher.example.com:8001')).toBeTruthy();
  });
});
