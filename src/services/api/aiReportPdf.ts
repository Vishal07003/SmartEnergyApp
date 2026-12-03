import { Platform } from 'react-native';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { apiClient, ApiError } from './client';
import { API_CONFIG, getBaseApiUrl } from './config';
import { sessionStorage } from './session';
import { AIReportDownloadResult, AIReportPDFParams } from './backendTypes';

function buildReportUrl(params: AIReportPDFParams = {}): string {
  const baseUrl = getBaseApiUrl();
  let url = `${baseUrl}/ai/reports/pdf/`;
  const searchParams = new URLSearchParams();

  if (params.period !== undefined) {
    searchParams.append('period', params.period);
  }
  if (params.room_id !== undefined) {
    searchParams.append('room_id', String(params.room_id));
  }
  if (params.start_date !== undefined) {
    searchParams.append('start_date', params.start_date);
  }
  if (params.end_date !== undefined) {
    searchParams.append('end_date', params.end_date);
  }
  if (params.tariff !== undefined) {
    searchParams.append('tariff', String(params.tariff));
  }

  const qs = searchParams.toString();
  if (qs) {
    url += `?${qs}`;
  }
  return url;
}

function extractFilename(headers: Record<string, string> | undefined, fallback: string): string {
  if (!headers) {
    return fallback;
  }
  const dispositionKey = Object.keys(headers).find(k => k.toLowerCase() === 'content-disposition');
  const disposition = dispositionKey ? headers[dispositionKey] : '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  return match && match[1] ? match[1] : fallback;
}

function getHeaderCaseInsensitive(headers: Record<string, string> | undefined, name: string): string {
  if (!headers) {
    return '';
  }
  const key = Object.keys(headers).find(k => k.toLowerCase() === name.toLowerCase());
  return key ? String(headers[key]) : '';
}

async function safeUnlink(filePath: string): Promise<void> {
  try {
    await ReactNativeBlobUtil.fs.unlink(filePath);
  } catch {
    // Ignore cleanup errors
  }
}

async function executePdfFetch(url: string, accessToken: string, destPath: string) {
  return ReactNativeBlobUtil.config({
    fileCache: true,
    path: destPath,
    timeout: API_CONFIG.TIMEOUT_MS,
  }).fetch('GET', url, {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/pdf, application/json;q=0.9, */*;q=0.8',
  });
}

/**
 * Download an authenticated AI energy PDF report using react-native-blob-util.
 * Automatically handles 401 token refresh via apiClient, timeouts, and invalid PDF payloads.
 * Never logs JWT tokens.
 */
export async function downloadAIReportPdf(
  params: AIReportPDFParams = {},
): Promise<AIReportDownloadResult> {
  const url = buildReportUrl(params);
  let token = sessionStorage.getAccessToken();
  if (!token) {
    throw new ApiError(401, 'Authentication required to download PDF report.');
  }

  const dirs = ReactNativeBlobUtil.fs.dirs;
  const baseDir = dirs.DocumentDir || dirs.CacheDir;
  const fallbackName = `smart_energy_report_${params.period || 'weekly'}_${Date.now()}.pdf`;
  const destPath = `${baseDir}/${fallbackName}`;

  try {
    let res = await executePdfFetch(url, token, destPath);
    let info = res.info();
    let filePath = res.path() || destPath;

    if (info.status === 401) {
      await safeUnlink(filePath);
      token = await apiClient.refreshAccessToken();
      res = await executePdfFetch(url, token, destPath);
      info = res.info();
      filePath = res.path() || destPath;
    }

    if (info.status < 200 || info.status >= 300) {
      let detail = `Failed to download PDF report (HTTP ${info.status}).`;
      try {
        const rawText = await ReactNativeBlobUtil.fs.readFile(filePath, 'utf8');
        const parsed = JSON.parse(rawText);
        if (parsed?.detail) {
          detail = parsed.detail;
        }
      } catch {
        // Non-JSON error body
      }
      await safeUnlink(filePath);
      throw new ApiError(info.status, detail);
    }

    const contentType = getHeaderCaseInsensitive(info.headers, 'content-type');
    if (!contentType.toLowerCase().includes('application/pdf')) {
      await safeUnlink(filePath);
      throw new ApiError(502, `Invalid PDF response content type: ${contentType || 'unknown'}`);
    }

    const stat = await ReactNativeBlobUtil.fs.stat(filePath);
    if (!stat || Number(stat.size) <= 0) {
      await safeUnlink(filePath);
      throw new ApiError(502, 'Downloaded PDF report is empty.');
    }

    const filename = extractFilename(info.headers, fallbackName);
    return {
      filePath,
      filename,
      contentType,
    };
  } catch (err: any) {
    if (err instanceof ApiError) {
      throw err;
    }
    const msg = String(err?.message || 'Network request failed while downloading PDF report.');
    if (msg.toLowerCase().includes('timeout')) {
      throw new ApiError(408, 'PDF download timed out. Please check your network connection.');
    }
    throw new ApiError(0, msg);
  }
}

/**
 * Open an already-downloaded PDF file using the platform's native viewer.
 * Never re-downloads the file.
 */
export async function openDownloadedPdf(filePath: string): Promise<void> {
  if (!filePath) {
    throw new Error('No downloaded PDF file path available.');
  }

  if (Platform.OS === 'android') {
    await ReactNativeBlobUtil.android.actionViewIntent(filePath, 'application/pdf');
    return;
  }

  await ReactNativeBlobUtil.ios.openDocument(filePath);
}
