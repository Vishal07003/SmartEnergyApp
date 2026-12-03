import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';

jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual('react-native-safe-area-context');
  return {
    ...actual,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    SafeAreaProvider: ({ children }: any) => children,
  };
});

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: jest.fn() }),
}));

jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: {
    config: jest.fn(() => ({ fetch: jest.fn() })),
    fs: { dirs: { DocumentDir: '/mock', CacheDir: '/mock' }, unlink: jest.fn(), readFile: jest.fn(), stat: jest.fn() },
  },
}));

jest.mock('../src/services/api/aiReportPdf', () => ({
  downloadAIReportPdf: jest.fn(),
}));

import { AnalyticsScreen } from '../src/screens/analytics/AnalyticsScreen';
import { liveApi } from '../src/services/api';
import { downloadAIReportPdf } from '../src/services/api/aiReportPdf';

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

const baseAnalytics = {
  methodology: 'DETERMINISTIC_AGGREGATION',
  period: 'weekly',
  room_id: null,
  summaries: {
    daily: { start_date: '2026-12-03', end_date: '2026-12-03', days: 1, total_kwh: 2.5, average_power_watts: 104, peak_power_watts: 320, wasted_kwh_estimate: 0.2, saved_kwh_estimate: 0.1 },
    weekly: { start_date: '2026-11-27', end_date: '2026-12-03', days: 7, total_kwh: 12.0, average_power_watts: 71, peak_power_watts: 450, wasted_kwh_estimate: 1.5, saved_kwh_estimate: 0.75 },
    monthly: { start_date: '2026-11-04', end_date: '2026-12-03', days: 30, total_kwh: 48.0, average_power_watts: 67, peak_power_watts: 500, wasted_kwh_estimate: 3.0, saved_kwh_estimate: 1.5 },
    selected: { start_date: '2026-11-27', end_date: '2026-12-03', days: 7, total_kwh: 12.0, average_power_watts: 71, peak_power_watts: 450, wasted_kwh_estimate: 1.5, saved_kwh_estimate: 0.75 },
  },
  comparison: {
    current_period: { start_date: '2026-11-27', end_date: '2026-12-03', total_kwh: 12.0 },
    previous_period: { start_date: '2026-11-20', end_date: '2026-11-26', total_kwh: 10.0 },
    delta_kwh: 2.0,
    percentage_change: 20.0,
  },
  room_ranking: [
    { rank: 1, room_id: 9, room_number: 'ROOM101', room_name: 'Room 101', total_kwh: 12.0, peak_power_watts: 450, share_percent: 100.0 },
  ],
  peak_analysis: {
    peak_power_watts: 450.0,
    peak_power_timestamp: '2026-12-03T10:00:00Z',
    peak_room_number: 'ROOM101',
    peak_usage_hours: [{ hour: '10:00', total_kwh: 2.5, average_power_watts: 250, peak_power_watts: 450 }],
  },
  trends: {
    daily: [{ date: '2026-12-03', total_kwh: 2.5, peak_power_watts: 320, wasted_kwh_estimate: 0.2, saved_kwh_estimate: 0.1 }],
    bucket_minutes: 5,
    buckets: [],
  },
  data_quality: {
    status: 'GOOD' as const,
    energy_readings_count: 10,
    daily_days_with_data: 7,
    expected_days: 7,
    day_coverage_percent: 100,
    total_observed_buckets: 10,
    buckets_with_energy: 10,
    buckets_missing_energy: 0,
    note: 'Complete daily coverage.',
  },
};

describe('AnalyticsScreen AI Integration', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => { });
  });

  it('renders error state when primary analytics request fails', async () => {
    jest.spyOn(liveApi, 'getAIEnergyAnalytics').mockRejectedValueOnce(new Error('Network down'));
    jest.spyOn(liveApi, 'getAIFinancialSavings').mockRejectedValueOnce(new Error('Network down'));
    jest.spyOn(liveApi, 'getAIRecommendations').mockRejectedValueOnce(new Error('Network down'));
    jest.spyOn(liveApi, 'getAIAnomalies').mockRejectedValueOnce(new Error('Network down'));

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<AnalyticsScreen />);
    });
    const text = collectText(tree.toJSON());
    expect(text).toContain('Analytics Unavailable');
    expect(text).toContain('Retry');
  });

  it('renders TARIFF_NOT_CONFIGURED and NO_DATA states honestly', async () => {
    jest.spyOn(liveApi, 'getAIEnergyAnalytics').mockResolvedValueOnce({
      ...baseAnalytics,
      summaries: {
        ...baseAnalytics.summaries,
        daily: { ...baseAnalytics.summaries.daily, total_kwh: 0 },
        weekly: { ...baseAnalytics.summaries.weekly, total_kwh: 0 },
        monthly: { ...baseAnalytics.summaries.monthly, total_kwh: 0 },
        selected: { ...baseAnalytics.summaries.selected, total_kwh: 0 },
      },
      comparison: { ...baseAnalytics.comparison, delta_kwh: 0, percentage_change: null },
      room_ranking: [],
      peak_analysis: { peak_power_watts: null, peak_power_timestamp: null, peak_room_number: null, peak_usage_hours: [] },
      trends: { daily: [], bucket_minutes: 5, buckets: [] },
      data_quality: { ...baseAnalytics.data_quality, status: 'NO_DATA', note: 'No readings recorded.' },
    });
    jest.spyOn(liveApi, 'getAIFinancialSavings').mockResolvedValueOnce({
      methodology: 'DETERMINISTIC_TARIFF_MULTIPLICATION',
      status: 'TARIFF_NOT_CONFIGURED',
      currency: 'INR',
      tariff_inr_per_kwh: null,
      days: 7,
      start_date: '2026-11-27',
      end_date: '2026-12-03',
      room_id: null,
      message: 'Tariff not configured.',
      estimated_cost: null,
      potential_savings: null,
      realized_savings: null,
      room_costs: [],
      data_coverage: baseAnalytics.data_quality,
    });
    jest.spyOn(liveApi, 'getAIRecommendations').mockResolvedValueOnce({
      methodology: 'DETERMINISTIC_RECOMMENDATIONS',
      status: 'INSUFFICIENT_DATA',
      days: 7,
      room_id: null,
      message: 'Insufficient real readings.',
      summary: { total_recommendations: 0, by_priority: {}, by_category: {} },
      recommendations: [],
    });
    jest.spyOn(liveApi, 'getAIAnomalies').mockResolvedValueOnce({
      methodology: 'HYBRID_RULE_AND_STATISTICAL_FALLBACK',
      ml_model_status: 'NOT_TRAINED',
      thresholds: { empty_wastage_watts: 300, critical_power_watts: 4000, voltage_min_v: 200, voltage_max_v: 250, current_max_a: 20 },
      rooms_evaluated: 1,
      summary: { total_anomalies: 0, by_severity: {}, by_detection_method: {}, alerts_persisted: 0, alerts_deduplicated: 0 },
      anomalies: [],
    });

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<AnalyticsScreen />);
    });
    const text = collectText(tree.toJSON());
    expect(text).toContain('No Energy Data Yet');
    expect(text).toContain('Tariff Not Configured');
    expect(text).toContain('Set your electricity tariff in system settings to view cost and savings.');
    expect(text).toContain('No prior baseline');
    expect(text).toContain('Not enough readings for recommendations yet.');
  });

  it('renders live energy, financial savings, recommendations, anomalies, and downloads PDF', async () => {
    jest.spyOn(liveApi, 'getAIEnergyAnalytics').mockResolvedValueOnce(baseAnalytics);
    jest.spyOn(liveApi, 'getAIFinancialSavings').mockResolvedValueOnce({
      methodology: 'DETERMINISTIC_TARIFF_MULTIPLICATION',
      status: 'OK',
      currency: 'INR',
      tariff_inr_per_kwh: 10.0,
      days: 7,
      start_date: '2026-11-27',
      end_date: '2026-12-03',
      room_id: null,
      estimated_cost: {
        daily_inr: 25.0,
        weekly_inr: 120.0,
        monthly_inr: 480.0,
        selected_period_inr: 120.0,
        estimated_monthly_bill_inr: 514.29,
        projection_basis: 'ACTUAL_DAILY_AVERAGE_OVER_7_ACTIVE_DAYS',
      },
      potential_savings: { wasted_kwh: 1.5, estimated_wastage_cost_inr: 15.0, note: 'Measured wastage' },
      realized_savings: { saved_kwh: 0.75, realized_savings_inr: 7.5, note: 'Measured savings' },
      room_costs: [],
      data_coverage: baseAnalytics.data_quality,
    });
    jest.spyOn(liveApi, 'getAIRecommendations').mockResolvedValueOnce({
      methodology: 'DETERMINISTIC_RECOMMENDATIONS',
      status: 'OK',
      days: 7,
      room_id: null,
      summary: { total_recommendations: 1, by_priority: { HIGH: 1 }, by_category: { EMPTY_ROOM_WASTAGE: 1 } },
      recommendations: [{
        recommendation_id: 'REC-1',
        room_id: 9,
        room_name: 'Room 101',
        category: 'EMPTY_ROOM_WASTAGE',
        priority: 'HIGH',
        title: 'Reduce empty-room energy wastage in ROOM101',
        explanation: 'Empty room drawing power.',
        suggested_action: 'Turn off idle appliances.',
        supporting_data: {},
      }],
    });
    jest.spyOn(liveApi, 'getAIAnomalies').mockResolvedValueOnce({
      methodology: 'HYBRID_RULE_AND_STATISTICAL_FALLBACK',
      ml_model_status: 'NOT_TRAINED',
      thresholds: { empty_wastage_watts: 300, critical_power_watts: 4000, voltage_min_v: 200, voltage_max_v: 250, current_max_a: 20 },
      rooms_evaluated: 1,
      summary: { total_anomalies: 1, by_severity: { MEDIUM: 1 }, by_detection_method: { RULE_BASED: 1 }, alerts_persisted: 0, alerts_deduplicated: 0 },
      anomalies: [{
        room_id: 9,
        room_number: 'ROOM101',
        category: 'ENERGY_WASTE',
        severity: 'MEDIUM',
        detection_method: 'RULE_BASED',
        baseline_status: 'OCCUPANCY_RULE',
        title: 'Energy Wastage in Empty Room ROOM101',
        reason: 'Empty room drawing 350W.',
        recommended_action: 'Shut off idle load.',
        power_watts: 350,
        baseline_watts: null,
        timestamp: '2026-12-03T10:00:00Z',
      }],
    });
    const pdfSpy = (downloadAIReportPdf as jest.Mock).mockResolvedValueOnce({
      filePath: '/mock/smart_energy_report_weekly.pdf',
      filename: 'smart_energy_report_weekly.pdf',
      contentType: 'application/pdf',
    });

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<AnalyticsScreen />);
    });

    const text = collectText(tree.toJSON());
    expect(text).toContain('12.00 kWh');
    expect(text).toContain('+20.0% vs prev');
    expect(text).toContain('450.0 W (ROOM101)');
    expect(text).toContain('Room 101');
    expect(text).toContain('ROOM101');
    expect(text).toContain('POTENTIAL SAVINGS');
    expect(text).toContain('REALIZED SAVINGS');
    expect(text).toContain('15.00');
    expect(text).toContain('7.50');
    expect(text).toContain('Reduce empty-room energy wastage in ROOM101');

    const pdfBtn = tree.root.findByProps({ testID: 'download-pdf-btn' });
    await act(async () => {
      await pdfBtn.props.onPress();
    });
    expect(pdfSpy).toHaveBeenCalledWith({ period: 'weekly' });
  });
});
