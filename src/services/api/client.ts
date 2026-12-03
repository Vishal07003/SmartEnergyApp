import { getBaseApiUrl, API_CONFIG } from './config';
import { sessionStorage } from './session';

export interface ApiErrorResponse {
  detail?: string;
  message?: string;
  [key: string]: any;
}

export class ApiError extends Error {
  status: number;
  data: ApiErrorResponse;

  constructor(status: number, message: string, data: ApiErrorResponse = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

interface RequestOptions extends RequestInit {
  requiresAuth?: boolean;
  params?: Record<string, string | number | boolean | undefined>;
}

enum RefreshResult {
  SUCCESS = 'SUCCESS',
  NETWORK_FAILURE = 'NETWORK_FAILURE',
  AUTH_REVOKED = 'AUTH_REVOKED',
}

class ApiClient {
  private isRefreshing = false;
  private refreshSubscribers: Array<(result: { status: RefreshResult; token?: string }) => void> = [];

  private subscribeTokenRefresh(cb: (result: { status: RefreshResult; token?: string }) => void) {
    this.refreshSubscribers.push(cb);
  }

  private onRefreshed(result: { status: RefreshResult; token?: string }) {
    this.refreshSubscribers.forEach(cb => cb(result));
    this.refreshSubscribers = [];
  }

  async request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
    const { requiresAuth = true, params, ...customConfig } = options;
    const baseUrl = getBaseApiUrl();

    let fullUrl = `${baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
    if (params) {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, val]) => {
        if (val !== undefined && val !== null) {
          searchParams.append(key, String(val));
        }
      });
      const queryString = searchParams.toString();
      if (queryString) {
        fullUrl += (fullUrl.includes('?') ? '&' : '?') + queryString;
      }
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(customConfig.headers as Record<string, string>),
    };

    if (requiresAuth) {
      const token = sessionStorage.getAccessToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), API_CONFIG.TIMEOUT_MS);

    try {
      const response = await fetch(fullUrl, {
        ...customConfig,
        headers,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      // 401 Unauthorized handling & single-flight automatic token refresh
      if (response.status === 401 && requiresAuth) {
        const refreshResult = await this.handleTokenRefresh();
        
        if (refreshResult.status === RefreshResult.SUCCESS && refreshResult.token) {
          // Retry the original request with the fresh token
          headers['Authorization'] = `Bearer ${refreshResult.token}`;
          const retryResponse = await fetch(fullUrl, {
            ...customConfig,
            headers,
          });
          return await this.handleResponse<T>(retryResponse);
        } else if (refreshResult.status === RefreshResult.NETWORK_FAILURE) {
          // Temporary network failure during refresh: NEVER purge tokens
          throw new ApiError(0, 'Network unavailable while refreshing session. Please check your connection.');
        } else {
          // Refresh token explicitly revoked or blacklisted: wipe stored credentials
          await sessionStorage.clearTokens();
          throw new ApiError(401, 'Your session has expired or been revoked. Please sign in again.');
        }
      }

      return await this.handleResponse<T>(response);
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (err.name === 'AbortError') {
        throw new ApiError(408, 'Request timed out. Please check your network connection.');
      }
      if (err instanceof ApiError) {
        throw err;
      }
      throw new ApiError(0, err.message || 'Network request failed. Is the Django server running?');
    }
  }

  /**
   * Public wrapper around single-flight token refresh for binary download helpers
   * (such as authenticated PDF reports) so refresh logic is never duplicated.
   */
  async refreshAccessToken(): Promise<string> {
    const result = await this.handleTokenRefresh();
    if (result.status === RefreshResult.SUCCESS && result.token) {
      return result.token;
    }
    if (result.status === RefreshResult.NETWORK_FAILURE) {
      throw new ApiError(0, 'Network unavailable while refreshing session. Please check your connection.');
    }
    await sessionStorage.clearTokens();
    throw new ApiError(401, 'Your session has expired or been revoked. Please sign in again.');
  }

  /**
   * Single-flight token refresh mutex.
   * If concurrent requests fail with 401 simultaneously, only one refresh call is dispatched.
   * The others await the single in-flight resolution.
   */
  private async handleTokenRefresh(): Promise<{ status: RefreshResult; token?: string }> {
    const refreshToken = sessionStorage.getRefreshToken();
    if (!refreshToken) {
      return { status: RefreshResult.AUTH_REVOKED };
    }

    if (this.isRefreshing) {
      return new Promise(resolve => {
        this.subscribeTokenRefresh(res => resolve(res));
      });
    }

    this.isRefreshing = true;

    try {
      const baseUrl = getBaseApiUrl();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const res = await fetch(`${baseUrl}/auth/token/refresh/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh: refreshToken }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (res.status === 401 || res.status === 400) {
        // Refresh token is expired, blacklisted or invalid
        const outcome = { status: RefreshResult.AUTH_REVOKED };
        this.onRefreshed(outcome);
        return outcome;
      }

      if (!res.ok) {
        // Server 5xx or temporary failure: do not revoke
        const outcome = { status: RefreshResult.NETWORK_FAILURE };
        this.onRefreshed(outcome);
        return outcome;
      }

      const data = await res.json();
      const newAccessToken = data.access;
      // Handle refresh-token rotation: backend returns new refresh token
      const newRefreshToken = data.refresh || refreshToken;

      await sessionStorage.setTokens({
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
      });

      const outcome = { status: RefreshResult.SUCCESS, token: newAccessToken };
      this.onRefreshed(outcome);
      return outcome;
    } catch {
      // Network failure, DNS issue, or timeout during refresh call: retain tokens!
      const outcome = { status: RefreshResult.NETWORK_FAILURE };
      this.onRefreshed(outcome);
      return outcome;
    } finally {
      this.isRefreshing = false;
    }
  }

  private async handleResponse<T>(response: Response): Promise<T> {
    const text = await response.text();
    let data: any = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { detail: text };
      }
    }

    if (!response.ok) {
      const errorMessage =
        data.detail ||
        data.message ||
        (data.non_field_errors && data.non_field_errors[0]) ||
        (Array.isArray(data) && data[0]) ||
        `Request failed with status ${response.status}`;
      throw new ApiError(response.status, errorMessage, data);
    }

    return data as T;
  }
}

export const apiClient = new ApiClient();
