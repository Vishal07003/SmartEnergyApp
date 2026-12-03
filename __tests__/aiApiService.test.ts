jest.mock('react-native-blob-util', () => {
  const mockFetch = jest.fn();
  const mockConfig = jest.fn(() => ({ fetch: mockFetch }));
  const mockUnlink = jest.fn().mockResolvedValue(undefined);
  const mockReadFile = jest.fn().mockResolvedValue('');
  const mockStat = jest.fn().mockResolvedValue({ size: 2048 });
  return {
    __esModule: true,
    default: {
      config: mockConfig,
      fs: {
        dirs: { DocumentDir: '/mock/docs', CacheDir: '/mock/cache' },
        unlink: mockUnlink,
        readFile: mockReadFile,
        stat: mockStat,
      },
      __mockFetch: mockFetch,
      __mockConfig: mockConfig,
      __mockUnlink: mockUnlink,
      __mockReadFile: mockReadFile,
      __mockStat: mockStat,
    },
  };
});

import ReactNativeBlobUtil from 'react-native-blob-util';
import { ApiError, downloadAIReportPdf, liveApi, sessionStorage } from '../src/services/api';

const blobMock = ReactNativeBlobUtil as any;

describe('AI API Service & Authenticated PDF Download', () => {
  const mockFetch = jest.fn();

  beforeEach(async () => {
    jest.clearAllMocks();
    (globalThis as any).fetch = mockFetch;
    await sessionStorage.setTokens({
      accessToken: 'test-access-jwt',
      refreshToken: 'test-refresh-jwt',
    });
  });

  it('calls all six liveApi AI endpoints with Bearer JWT and parameters', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ status: 'OK' }),
    });

    await liveApi.getAIEnergyAnalytics({
      period: 'weekly',
      room_id: 9,
      start_date: '2026-11-01',
      end_date: '2026-11-07',
    });
    expect(mockFetch).toHaveBeenLastCalledWith(
      expect.stringContaining('/ai/energy-analytics/?period=weekly&start_date=2026-11-01&end_date=2026-11-07&room_id=9'),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer test-access-jwt' }),
      }),
    );

    await liveApi.getAITelemetryIntelligence({ room_id: 9, stale_seconds: 300 });
    expect(mockFetch).toHaveBeenLastCalledWith(
      expect.stringContaining('/ai/telemetry-intelligence/?room_id=9&stale_seconds=300'),
      expect.anything(),
    );

    await liveApi.getAIAnomalies({ room_id: 9, days: 7 });
    expect(mockFetch).toHaveBeenLastCalledWith(
      expect.stringContaining('/ai/anomalies/?room_id=9&days=7'),
      expect.anything(),
    );

    await liveApi.persistAIAnomalies({ room_id: 9, days: 7 });
    expect(mockFetch).toHaveBeenLastCalledWith(
      expect.stringContaining('/ai/anomalies/'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ room_id: 9, days: 7 }),
      }),
    );

    await liveApi.getAIRecommendations({ room_id: 9, days: 14 });
    expect(mockFetch).toHaveBeenLastCalledWith(
      expect.stringContaining('/ai/recommendations/?room_id=9&days=14'),
      expect.anything(),
    );

    await liveApi.getAIFinancialSavings({
      room_id: 9,
      days: 30,
      start_date: '2026-11-01',
      end_date: '2026-11-30',
      tariff: 8.5,
    });
    expect(mockFetch).toHaveBeenLastCalledWith(
      expect.stringContaining('/ai/financial-savings/?room_id=9&days=30&start_date=2026-11-01&end_date=2026-11-30&tariff=8.5'),
      expect.anything(),
    );
  });

  it('downloads authenticated PDF report and extracts filename', async () => {
    blobMock.__mockFetch.mockResolvedValueOnce({
      path: () => '/mock/docs/smart_energy_report_weekly_1.pdf',
      info: () => ({
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="smart_energy_report_weekly.pdf"',
        },
      }),
    });

    const result = await downloadAIReportPdf({ period: 'weekly', room_id: 9, tariff: 8.5 });
    expect(result.filename).toBe('smart_energy_report_weekly.pdf');
    expect(result.contentType).toBe('application/pdf');
    expect(blobMock.__mockFetch).toHaveBeenCalledWith(
      'GET',
      expect.stringContaining('/ai/reports/pdf/?period=weekly&room_id=9&tariff=8.5'),
      expect.objectContaining({ Authorization: 'Bearer test-access-jwt' }),
    );
  });

  it('refreshes JWT token on 401 and retries PDF download', async () => {
    blobMock.__mockFetch
      .mockResolvedValueOnce({
        path: () => '/mock/docs/unauth.pdf',
        info: () => ({ status: 401, headers: {} }),
      })
      .mockResolvedValueOnce({
        path: () => '/mock/docs/refreshed.pdf',
        info: () => ({
          status: 200,
          headers: { 'content-type': 'application/pdf' },
        }),
      });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ access: 'fresh-access-jwt', refresh: 'fresh-refresh-jwt' }),
    });

    const result = await downloadAIReportPdf({ period: 'daily' });
    expect(result.filePath).toBe('/mock/docs/refreshed.pdf');
    expect(blobMock.__mockUnlink).toHaveBeenCalledWith('/mock/docs/unauth.pdf');
    expect(blobMock.__mockFetch).toHaveBeenLastCalledWith(
      'GET',
      expect.stringContaining('/ai/reports/pdf/?period=daily'),
      expect.objectContaining({ Authorization: 'Bearer fresh-access-jwt' }),
    );
  });

  it('rejects non-PDF content types, timeouts, and missing tokens safely', async () => {
    blobMock.__mockFetch.mockResolvedValueOnce({
      path: () => '/mock/docs/bad.pdf',
      info: () => ({
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    });
    await expect(downloadAIReportPdf()).rejects.toMatchObject({ status: 502 });
    expect(blobMock.__mockUnlink).toHaveBeenCalledWith('/mock/docs/bad.pdf');

    blobMock.__mockFetch.mockRejectedValueOnce(new Error('Request timeout'));
    await expect(downloadAIReportPdf()).rejects.toMatchObject({ status: 408 });

    await sessionStorage.clearTokens();
    await expect(downloadAIReportPdf()).rejects.toBeInstanceOf(ApiError);
  });
});
