import { Platform } from 'react-native';

export type ApiUseMode = 'auto' | 'pc_ip' | 'local' | 'emulator';

export const API_CONFIG = {
  PC_IP: '192.168.31.9',
  LOCAL_HOST: '127.0.0.1',
  EMULATOR_HOST: '10.0.2.2',
  PORT: 8000,
  API_PREFIX: '/api/v1',
  TIMEOUT_MS: 15000,
  USE_MODE: 'auto' as ApiUseMode,
};

export function getLocalApiUrl(): string {
  return `http://${API_CONFIG.LOCAL_HOST}:${API_CONFIG.PORT}${API_CONFIG.API_PREFIX}`;
}

export function getPcIpApiUrl(): string {
  return `http://${API_CONFIG.PC_IP}:${API_CONFIG.PORT}${API_CONFIG.API_PREFIX}`;
}

export function getBaseApiUrl(): string {
  switch (API_CONFIG.USE_MODE) {
    case 'pc_ip':
      return getPcIpApiUrl();
    case 'local':
      return getLocalApiUrl();
    case 'emulator':
      return `http://${API_CONFIG.EMULATOR_HOST}:${API_CONFIG.PORT}${API_CONFIG.API_PREFIX}`;
    case 'auto':
    default:
      if (Platform.OS === 'android') {
        return getPcIpApiUrl();
      }
      return getLocalApiUrl();
  }
}

export const API_BASE_URL = getBaseApiUrl();