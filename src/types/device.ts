export type DeviceType = 
  | 'ESP32_NODE' 
  | 'RELAY_MODULE' 
  | 'SMART_POWER_SOCKET' 
  | 'CURRENT_SENSOR' 
  | 'LIGHTING_BANK' 
  | 'HVAC_FAN_CONTROLLER';

export type DeviceStatus = 'ONLINE' | 'OFFLINE' | 'DEGRADED';

export interface DeviceTelemetry {
  voltage: number | null; // Volts
  current: number | null; // Amperes
  powerWatts: number | null; // Combined device-level Active Watts
  powerFactor: number | null;
  frequency: number | null; // Hz
  temperatureInternal?: number;
  wifiRssi: number | null; // dBm signal strength
  lastPacketReceived: string; // ISO 8601
}

export interface ControlledRelayChannel {
  id?: number; // Backend database ID
  channelId: number; // Channel index (1, 2, 3...)
  label: string; // e.g., "North Row Lights", "Ceiling Fan Array 1", "PC Power Rack"
  isOn: boolean;
  powerWatts: number;
  isControllable: boolean; // Hardware supports remote switching
  safetyLocked?: boolean; // Cannot be automatically cut off (e.g. servers/critical equipment)
}

export interface IoTDevice {
  id: string;
  name: string;
  hardwareId: string; // e.g., "ESP32-ENG-B1-R204"
  macAddress: string;
  ipAddress: string;
  roomId: string;
  roomName: string;
  type: DeviceType;
  status: DeviceStatus;
  telemetry: DeviceTelemetry;
  channels: ControlledRelayChannel[];
  firmwareVersion: string;
  automationEnabled: boolean;
  uptimeHours: number;
  lastCommunicationTime: string;
}

