import { liveApi, apiClient } from '../src/services/api';
import type { BackendManualControlResponse } from '../src/services/api/backendTypes';

jest.mock('../src/services/api/session', () => ({
  sessionStorage: {
    getAccessToken: jest.fn(() => 'mock-jwt-access'),
    getRefreshToken: jest.fn(() => 'mock-jwt-refresh'),
    setTokens: jest.fn(),
    clearTokens: jest.fn(),
    getCachedUser: jest.fn(() => null),
  },
}));

describe('Phase 3.1 HTTP IoT Mobile Integration', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('hydrates nested Light and Fan channels from GET /devices/ list response', async () => {
    jest.spyOn(apiClient, 'request').mockResolvedValueOnce({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: 10,
          name: 'Room 101 ESP32',
          hardware_id: 'ROOM101-ESP32',
          device_type: 'ESP32_NODE',
          status: 'ONLINE',
          calculated_status: 'ONLINE',
          mac_address: '',
          ip_address: '',
          firmware_version: 'v1.0.0',
          automation_enabled: true,
          uptime_hours: 1,
          wifi_rssi: -55,
          room: 1,
          room_number: 'ROOM101',
          room_name: 'Room 101',
          floor_level: 1,
          building_code: 'BLD-A',
          building_name: 'Main',
          channels_count: 2,
          channels: [
            {
              id: 101,
              channel_index: 1,
              label: 'Light',
              is_on: false,
              power_watts: 0,
              is_controllable: true,
              safety_locked: false,
              updated_at: '2026-12-02T12:00:00Z',
            },
            {
              id: 102,
              channel_index: 2,
              label: 'Fan',
              is_on: true,
              power_watts: 0,
              is_controllable: true,
              safety_locked: false,
              updated_at: '2026-12-02T12:00:00Z',
            },
          ],
          last_heartbeat_timestamp: '2026-12-02T12:00:00Z',
          last_communication_time: '2026-12-02T12:00:00Z',
          created_at: '2026-12-02T11:00:00Z',
        },
      ],
    });

    const devices = await liveApi.getDevices();
    expect(devices).toHaveLength(1);
    expect(devices[0].status).toBe('ONLINE');
    expect(devices[0].channels).toHaveLength(2);
    expect(devices[0].channels[0]).toMatchObject({
      channelId: 1,
      label: 'Light',
      isOn: false,
      isControllable: true,
    });
    expect(devices[0].channels[1]).toMatchObject({
      channelId: 2,
      label: 'Fan',
      isOn: true,
      isControllable: true,
    });
    expect(devices[0].telemetry.powerFactor).toBeNull();
    expect(devices[0].telemetry.frequency).toBeNull();
  });

  it('sends manual-control payload and matches BackendManualControlResponse', async () => {
    const backendResponse: BackendManualControlResponse = {
      command_id: 'cmd-1234',
      device_hardware_id: 'ROOM101-ESP32',
      channel_index: 1,
      requested_state: 'ON',
      current_reported_state: 'OFF',
      status: 'QUEUED_FOR_DEVICE',
      hardware_ack_received: false,
      message: 'Command validated and queued for ESP32 dispatch.',
      dispatched_by: 'staff1',
      timestamp: '2026-12-02T12:00:00Z',
    };

    const requestSpy = jest
      .spyOn(apiClient, 'request')
      .mockResolvedValueOnce(backendResponse);

    const result = await liveApi.toggleDeviceChannel('10', 1, true, 'App Toggle');

    expect(requestSpy).toHaveBeenCalledWith('/automation/manual-control/', {
      method: 'POST',
      body: JSON.stringify({
        device_id: 10,
        channel_index: 1,
        target_state: true,
        reason: 'App Toggle',
      }),
    });
    expect(result.status).toBe('QUEUED_FOR_DEVICE');
    expect(result.hardware_ack_received).toBe(false);
    expect(result.requested_state).toBe('ON');
    expect(result.current_reported_state).toBe('OFF');
  });

  it('preserves combined heartbeat powerWatts and keeps unmeasured fields null', async () => {
    jest.spyOn(apiClient, 'request').mockResolvedValueOnce({
      id: 10,
      name: 'Room 101 ESP32',
      hardware_id: 'ROOM101-ESP32',
      device_type: 'ESP32_NODE',
      status: 'ONLINE',
      calculated_status: 'ONLINE',
      mac_address: '',
      ip_address: '',
      firmware_version: 'v1.0.0',
      automation_enabled: true,
      uptime_hours: 2,
      wifi_rssi: -52,
      room: 1,
      room_number: 'ROOM101',
      room_name: 'Room 101',
      floor_level: 1,
      building_code: 'BLD-A',
      building_name: 'Main',
      channels_count: 2,
      channels: [],
      latest_heartbeat: {
        id: 55,
        voltage: 231.2,
        current: 0.42,
        power_watts: 97.1,
        wifi_rssi: -52,
        uptime_seconds: 180,
        timestamp: '2026-12-02T12:01:00Z',
      },
      last_heartbeat_timestamp: '2026-12-02T12:01:00Z',
      last_communication_time: '2026-12-02T12:01:00Z',
      created_at: '2026-12-02T11:00:00Z',
    });

    const detail = await liveApi.getDeviceById('10');
    expect(detail?.telemetry.powerWatts).toBe(97.1);
    expect(detail?.telemetry.voltage).toBe(231.2);
    expect(detail?.telemetry.current).toBe(0.42);
    expect(detail?.telemetry.powerFactor).toBeNull();
    expect(detail?.telemetry.frequency).toBeNull();
  });

  it('fetches historical daily energy records for a room via /energy/daily/', async () => {
    const requestSpy = jest.spyOn(apiClient, 'request').mockResolvedValueOnce({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: 1,
          event_id: 'evt-1',
          room: 9,
          room_number: 'ROOM101',
          building_code: null,
          date: '2026-12-02',
          total_kwh: 0.42,
          peak_power_watts: 112.5,
        },
      ],
    });

    const history = await liveApi.getRoomEnergyHistory('9');
    expect(requestSpy).toHaveBeenCalledWith('/energy/daily/', { params: { room: 9 } });
    expect(history).toHaveLength(1);
    expect(history[0].total_kwh).toBe(0.42);
    expect(history[0].peak_power_watts).toBe(112.5);
  });

  it('fetches active room sensors via /sensors/ without fabricating readings', async () => {
    const requestSpy = jest.spyOn(apiClient, 'request').mockResolvedValueOnce({
      count: 2,
      next: null,
      previous: null,
      results: [
        {
          id: 1,
          sensor_type: 'TEMPERATURE',
          sensor_model: 'DHT22',
          unit_of_measurement: '°C',
          is_active: true,
          room: 9,
          device: 9,
          latest_reading: { value: 26.4, timestamp: '2026-12-02T14:00:00Z' },
        },
        {
          id: 2,
          sensor_type: 'HUMIDITY',
          sensor_model: 'DHT22',
          unit_of_measurement: '%',
          is_active: false,
          room: 9,
          device: 9,
          latest_reading: null,
        },
      ],
    });

    const sensors = await liveApi.getRoomSensors('9');
    expect(requestSpy).toHaveBeenCalledWith('/sensors/', { params: { room: 9 } });
    expect(sensors).toHaveLength(1);
    expect(sensors[0].latest_reading?.value).toBe(26.4);
  });

  it('distinguishes null live_power_watts from genuine 0 W in getRooms()', async () => {
    jest.spyOn(apiClient, 'request').mockResolvedValueOnce({
      count: 2,
      next: null,
      previous: null,
      results: [
        {
          id: 9,
          floor: null,
          floor_level: null,
          floor_name: null,
          building_id: null,
          building_name: null,
          building_code: null,
          name: 'Room 101',
          room_number: 'ROOM101',
          room_type: 'Classroom',
          occupancy_state: 'EMPTY',
          ml_confidence_score: 0.95,
          idle_timer_minutes: 0,
          is_active: true,
          devices_count: 1,
          sensors_count: 0,
          live_power_watts: null,
          today_energy_kwh: 0,
          active_appliances_count: 0,
          last_state_change: null,
          created_at: '2026-12-02T13:00:00Z',
        },
        {
          id: 10,
          floor: null,
          floor_level: null,
          floor_name: null,
          building_id: null,
          building_name: null,
          building_code: null,
          name: 'Room 102',
          room_number: 'ROOM102',
          room_type: 'Classroom',
          occupancy_state: 'EMPTY',
          ml_confidence_score: 0.95,
          idle_timer_minutes: 0,
          is_active: true,
          devices_count: 1,
          sensors_count: 0,
          live_power_watts: 0,
          today_energy_kwh: 0,
          active_appliances_count: 0,
          last_state_change: null,
          created_at: '2026-12-02T13:00:00Z',
        },
      ],
    });

    const rooms = await liveApi.getRooms();
    expect(rooms[0].electrical.livePowerWatts).toBeNull();
    expect(rooms[1].electrical.livePowerWatts).toBe(0);
  });
});
