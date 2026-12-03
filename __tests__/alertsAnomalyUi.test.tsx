import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual('react-native-safe-area-context');
  return {
    ...actual,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    SafeAreaProvider: ({ children }: any) => children,
  };
});

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: {
    config: jest.fn(() => ({ fetch: jest.fn() })),
    fs: { dirs: { DocumentDir: '/mock', CacheDir: '/mock' }, unlink: jest.fn(), readFile: jest.fn(), stat: jest.fn() },
  },
}));

import { AlertsScreen } from '../src/screens/alerts/AlertsScreen';
import { liveApi } from '../src/services/api';

jest.setTimeout(15000);

function collectText(node: any): string {
  const raw = (function walk(n: any): string {
    if (!n) return '';
    if (typeof n === 'string' || typeof n === 'number') return String(n);
    if (Array.isArray(n)) return n.map(walk).join(' ');
    if (n.children) return n.children.map(walk).join(' ');
    return '';
  })(node);
  return raw.replace(/\s+/g, ' ').trim();
}

const sampleAnomalyPayload = {
  methodology: 'HYBRID_RULE_AND_STATISTICAL_FALLBACK',
  ml_model_status: 'NOT_TRAINED',
  thresholds: { empty_wastage_watts: 300, critical_power_watts: 4000, voltage_min_v: 200, voltage_max_v: 250, current_max_a: 20 },
  rooms_evaluated: 1,
  summary: { total_anomalies: 1, by_severity: { MEDIUM: 1 }, by_detection_method: { RULE_BASED: 1 }, alerts_persisted: 0, alerts_deduplicated: 0 },
  anomalies: [
    {
      room_id: 9,
      room_number: 'ROOM101',
      category: 'ENERGY_WASTE',
      severity: 'MEDIUM',
      detection_method: 'RULE_BASED' as const,
      baseline_status: 'OCCUPANCY_RULE',
      title: 'Energy Wastage in Empty Room ROOM101',
      reason: 'Room ROOM101 is EMPTY while drawing 350.0W.',
      recommended_action: 'Verify idle appliances.',
      power_watts: 350,
      baseline_watts: null,
      timestamp: '2026-12-03T10:15:00Z',
    },
  ],
};

describe('Phase 4: AlertsScreen AI Anomaly Detection', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('displays read-only anomalies, NOT_TRAINED ML status, and runs POST scan with alert refresh', async () => {
    const getAlertsSpy = jest.spyOn(liveApi, 'getAlerts').mockResolvedValue([]);
    const getAnomSpy = jest.spyOn(liveApi, 'getAIAnomalies').mockResolvedValueOnce(sampleAnomalyPayload);
    const persistSpy = jest.spyOn(liveApi, 'persistAIAnomalies').mockResolvedValueOnce({
      ...sampleAnomalyPayload,
      summary: { ...sampleAnomalyPayload.summary, alerts_persisted: 1, alerts_deduplicated: 0 },
    });

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<AlertsScreen />);
    });

    expect(getAnomSpy).toHaveBeenCalledTimes(1);
    expect(persistSpy).not.toHaveBeenCalled();

    const text = collectText(tree.toJSON());
    expect(text).not.toContain('NOT_TRAINED');
    expect(text).not.toContain('RULE_BASED');
    expect(text).toContain('MEDIUM');
    expect(text).toContain('ENERGY WASTE');
    expect(text).toContain('Room: ROOM101');
    expect(text).toContain('Room ROOM101 is EMPTY while drawing 350.0W.');
    expect(text).toContain('Action: Verify idle appliances.');

    const scanBtn = tree.root.findByProps({ testID: 'scan-anomalies-btn' });
    await act(async () => {
      await scanBtn.props.onPress();
    });

    expect(persistSpy).toHaveBeenCalledTimes(1);
    expect(getAlertsSpy).toHaveBeenCalledTimes(2);
    const afterText = collectText(tree.toJSON());
    expect(afterText).toContain('Scan complete: 1 new alert saved.');
  });

  it('handles NO_DATA and API errors gracefully', async () => {
    jest.spyOn(liveApi, 'getAlerts').mockResolvedValueOnce([]);
    jest.spyOn(liveApi, 'getAIAnomalies').mockResolvedValueOnce({
      ...sampleAnomalyPayload,
      rooms_evaluated: 0,
      summary: { total_anomalies: 0, by_severity: {}, by_detection_method: {}, alerts_persisted: 0, alerts_deduplicated: 0 },
      anomalies: [],
    });

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<AlertsScreen />);
    });
    expect(collectText(tree.toJSON())).toContain('No active rooms or readings to scan yet.');

    jest.spyOn(liveApi, 'getAlerts').mockRejectedValueOnce(new Error('Alerts fetch failed'));
    jest.spyOn(liveApi, 'getAIAnomalies').mockRejectedValueOnce(new Error('Anomaly scan failed'));
    await act(async () => {
      tree = ReactTestRenderer.create(<AlertsScreen />);
    });
    const errText = collectText(tree.toJSON());
    expect(errText).toContain('Anomaly scan failed');
    expect(errText).toContain('Alerts fetch failed');
  });
});
