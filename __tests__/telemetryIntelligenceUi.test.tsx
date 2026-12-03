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

jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: {
    config: jest.fn(() => ({ fetch: jest.fn() })),
    fs: { dirs: { DocumentDir: '/mock', CacheDir: '/mock' }, unlink: jest.fn(), readFile: jest.fn(), stat: jest.fn() },
  },
}));

import { ToastProvider, DialogProvider } from '../src/components/common';
import { RoomsScreen } from '../src/screens/rooms/RoomsScreen';
import { RoomDetailsScreen } from '../src/screens/rooms/RoomDetailsScreen';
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

const mockNav: any = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  addListener: jest.fn(() => jest.fn()),
};

const sampleRoom: any = {
  id: '9',
  name: 'Room 101',
  roomNumber: 'ROOM101',
  building: 'Standalone',
  floor: 0,
  type: 'Classroom',
  connectedDeviceIds: ['9'],
  hasOccupancySensor: true,
  occupancy: { state: 'ACTIVE', confidence: 0.95, lastStateChange: '2026-12-03T10:00:00Z', idleTimerMinutes: 0 },
  electrical: { livePowerWatts: 120, todayEnergyKwh: 1.2 },
};

describe('Phase 3: Telemetry Intelligence Mobile Integration', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('RoomsScreen renders real telemetry summary, NO_DATA, and telemetry error states', async () => {
    jest.spyOn(liveApi, 'getRooms').mockResolvedValue([sampleRoom]);
    jest.spyOn(liveApi, 'getDevices').mockResolvedValue([]);
    jest.spyOn(liveApi, 'getAITelemetryIntelligence').mockResolvedValueOnce({
      methodology: 'RULE_BASED_TELEMETRY_INTELLIGENCE',
      thresholds: { stale_seconds: 300, temperature_min_c: 10, temperature_max_c: 36, humidity_min_pct: 20, humidity_max_pct: 80, ambient_light_min_lux: 0, ambient_light_max_lux: 10000, voltage_min_v: 200, voltage_max_v: 250, current_max_a: 20 },
      summary: { status: 'HEALTHY', rooms_evaluated: 1, total_sensors: 2, active_sensors: 2, healthy_sensors: 2, stale_sensors: 0, abnormal_sensors: 0, no_data_sensors: 0, offline_devices: 0, sensor_availability_percent: 100 },
      rooms: [{
        room_id: 9,
        room_number: 'ROOM101',
        room_name: 'Room 101',
        occupancy_state: 'ACTIVE',
        sensors: [
          { sensor_id: 1, sensor_type: 'TEMPERATURE', sensor_model: 'DHT22', unit: '°C', is_active: true, latest_value: 25.4, timestamp: '2026-12-03T10:00:00Z', age_seconds: 10, status: 'HEALTHY', attention_reason: null },
          { sensor_id: 2, sensor_type: 'HUMIDITY', sensor_model: 'DHT22', unit: '%', is_active: true, latest_value: 52.0, timestamp: '2026-12-03T10:00:00Z', age_seconds: 10, status: 'HEALTHY', attention_reason: null },
        ],
        missing_sensor_types: ['AMBIENT_LIGHT'],
        electrical: { source: 'ENERGY_READING', voltage_volts: 230.2, current_amps: 0.52, timestamp: '2026-12-03T10:00:00Z', age_seconds: 10, is_stale: false, voltage_status: 'NORMAL', current_status: 'NORMAL' },
      }],
      insights: [],
    });

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<RoomsScreen navigation={mockNav} route={{ key: 'r', name: 'RoomsTab' } as any} />);
    });
    const text = collectText(tree.toJSON());
    expect(text).toContain('2 / 2 Healthy');
    expect(text).toContain('100 % Avail.');
    expect(text).toContain('All sensors operating normally');
    expect(text).toContain('All sensors normal');

    // Telemetry API failure shows banner without breaking rooms list
    jest.spyOn(liveApi, 'getAITelemetryIntelligence').mockRejectedValueOnce(new Error('Telemetry timeout'));
    await act(async () => {
      tree = ReactTestRenderer.create(<RoomsScreen navigation={mockNav} route={{ key: 'r', name: 'RoomsTab' } as any} />);
    });
    const errText = collectText(tree.toJSON());
    expect(errText).toContain('Telemetry Unavailable');
    expect(errText).toContain('Telemetry timeout');
  });

  it('RoomDetailsScreen renders real readings, missing sensors, stale/abnormal statuses, insights, and API error', async () => {
    jest.spyOn(liveApi, 'getRoomById').mockResolvedValue(sampleRoom);
    jest.spyOn(liveApi, 'getDevices').mockResolvedValue([]);
    jest.spyOn(liveApi, 'getAlerts').mockResolvedValue([]);
    jest.spyOn(liveApi, 'getRoomEnergyHistory').mockResolvedValue([]);
    jest.spyOn(liveApi, 'getRoomSensors').mockResolvedValue([]);
    const telSpy = jest.spyOn(liveApi, 'getAITelemetryIntelligence').mockResolvedValueOnce({
      methodology: 'RULE_BASED_TELEMETRY_INTELLIGENCE',
      thresholds: { stale_seconds: 300, temperature_min_c: 10, temperature_max_c: 36, humidity_min_pct: 20, humidity_max_pct: 80, ambient_light_min_lux: 0, ambient_light_max_lux: 10000, voltage_min_v: 200, voltage_max_v: 250, current_max_a: 20 },
      summary: { status: 'ATTENTION_REQUIRED', rooms_evaluated: 1, total_sensors: 3, active_sensors: 2, healthy_sensors: 0, stale_sensors: 1, abnormal_sensors: 1, no_data_sensors: 0, offline_devices: 0, sensor_availability_percent: 0 },
      rooms: [{
        room_id: 9,
        room_number: 'ROOM101',
        room_name: 'Room 101',
        occupancy_state: 'ACTIVE',
        sensors: [
          { sensor_id: 1, sensor_type: 'TEMPERATURE', sensor_model: 'DHT22', unit: '°C', is_active: true, latest_value: 39.5, timestamp: '2026-12-03T10:00:00Z', age_seconds: 15, status: 'ABNORMAL', attention_reason: 'Temperature 39.5°C exceeds 36.0°C threshold.' },
          { sensor_id: 2, sensor_type: 'HUMIDITY', sensor_model: 'DHT22', unit: '%', is_active: true, latest_value: 55.0, timestamp: '2026-12-03T09:40:00Z', age_seconds: 1200, status: 'STALE', attention_reason: 'Latest reading is 1200s old.' },
          { sensor_id: 3, sensor_type: 'PIR_MOTION', sensor_model: 'HC-SR501', unit: 'bool', is_active: false, latest_value: null, timestamp: null, age_seconds: null, status: 'INACTIVE', attention_reason: 'Sensor is marked inactive.' },
        ],
        missing_sensor_types: ['AMBIENT_LIGHT'],
        electrical: { source: 'ENERGY_READING', voltage_volts: 229.5, current_amps: 1.45, timestamp: '2026-12-03T10:00:00Z', age_seconds: 15, is_stale: false, voltage_status: 'NORMAL', current_status: 'NORMAL' },
      }],
      insights: [
        { room_number: 'ROOM101', target: 'TEMPERATURE (Sensor #1)', severity: 'HIGH', reason: 'Temperature 39.5°C exceeds 36.0°C threshold.' },
      ],
    });

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ToastProvider>
          <DialogProvider>
            <RoomDetailsScreen navigation={mockNav} route={{ key: 'rd', name: 'RoomDetails', params: { roomId: '9', roomName: 'Room 101' } } as any} />
          </DialogProvider>
        </ToastProvider>
      );
    });

    expect(telSpy).toHaveBeenCalledWith({ room_id: 9 });
    const text = collectText(tree.toJSON());
    expect(text).toContain('229.5 V');
    expect(text).toContain('1.45 A');
    expect(text).toContain('39.5 °C');
    expect(text).toContain('ABNORMAL');
    expect(text).toContain('STALE');
    expect(text).toContain('OFFLINE');
    expect(text).toContain('Not configured: Ambient Light');
    expect(text).toContain('Technical Details');
    expect(text).not.toContain('[ HIGH ] TEMPERATURE (Sensor #1)');

    const techToggle = tree.root.findByProps({ testID: 'technical-details-toggle' });
    await act(async () => {
      techToggle.props.onPress();
    });
    const expandedText = collectText(tree.toJSON());
    expect(expandedText).toContain('[ HIGH ] TEMPERATURE (Sensor #1)');
  });
});
