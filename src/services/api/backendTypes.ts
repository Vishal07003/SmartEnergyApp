/**
 * TypeScript Interfaces for Actual Django REST Framework API Responses
 */

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// 1. Auth Schemas
export interface BackendUser {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  is_staff: boolean;
  is_superuser: boolean;
  role: string;
  employee_id: string;
  department: string;
  assigned_block: string;
  notifications_enabled: boolean;
  alert_push_enabled: boolean;
}

export interface LoginResponse {
  refresh: string;
  access: string;
  user: BackendUser;
}

export interface UserProfileResponse {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  is_staff: boolean;
  is_superuser: boolean;
  profile?: {
    employee_id: string;
    department: string;
    phone_number: string;
    role: string;
    assigned_block: string;
    notifications_enabled: boolean;
    alert_push_enabled: boolean;
    created_at: string;
    updated_at: string;
  };
}

// 2. Devices Schemas
export interface BackendRelayChannel {
  id: number;
  channel_index: number;
  label: string;
  is_on: boolean;
  power_watts: number;
  is_controllable: boolean;
  safety_locked: boolean;
  updated_at: string;
}

export interface RelayChannelPayload {
  channel_index: number;
  label: string;
  is_controllable?: boolean;
  safety_locked?: boolean;
}

export interface BackendHeartbeat {
  id: number;
  voltage: number;
  current: number;
  power_watts: number;
  wifi_rssi: number;
  uptime_seconds: number;
  timestamp: string;
  calculated_status?: string;
}

export interface BackendDeviceListItem {
  id: number;
  name: string;
  hardware_id: string;
  device_type: string;
  status: 'ONLINE' | 'OFFLINE' | 'DEGRADED';
  calculated_status: 'ONLINE' | 'OFFLINE' | 'UNKNOWN';
  mac_address: string;
  ip_address: string;
  firmware_version: string;
  automation_enabled: boolean;
  uptime_hours: number;
  wifi_rssi: number;
  room: number | null;
  room_number: string | null;
  room_name: string | null;
  floor_level: number | null;
  building_code: string | null;
  building_name: string | null;
  channels_count: number;
  channels?: BackendRelayChannel[];
  last_heartbeat_timestamp: string | null;
  last_communication_time: string | null;
  created_at: string;
}

export interface BackendDeviceDetail extends BackendDeviceListItem {
  channels: BackendRelayChannel[];
  latest_heartbeat: BackendHeartbeat | null;
}

export interface DeviceCreatePayload {
  name: string;
  hardware_id: string;
  device_type: string;
  room: number;
  mac_address?: string;
  ip_address?: string;
  firmware_version?: string;
  automation_enabled?: boolean;
  channels?: Array<{
    channel_index: number;
    label: string;
    is_on?: boolean;
    is_controllable?: boolean;
    safety_locked?: boolean;
  }>;
}

export interface BackendFloor {
  id: number;
  building: number;
  building_name: string;
  building_code: string;
  level: number;
  name: string;
  rooms_count: number;
}

export interface RoomCreatePayload {
  name: string;
  room_number: string;
  floor?: number | null;
  room_type?: 'Classroom' | 'Computer Lab' | 'Seminar Hall' | 'Research Lab';
}

// 3. Rooms Schemas
export interface BackendRoomListItem {
  id: number;
  floor: number;
  floor_level: number;
  floor_name: string;
  building_id: number;
  building_name: string;
  building_code: string;
  name: string;
  room_number: string;
  room_type: 'Classroom' | 'Computer Lab' | 'Seminar Hall' | 'Research Lab';
  occupancy_state: 'EMPTY' | 'ACTIVE' | 'IDLE_TRANSITION';
  ml_confidence_score: number;
  idle_timer_minutes: number;
  is_active: boolean;
  devices_count: number;
  sensors_count: number;
  live_power_watts?: number | null;
  today_energy_kwh?: number;
  active_appliances_count?: number;
  last_state_change: string | null;
  created_at: string;
}

export interface BackendRoomDetail extends BackendRoomListItem {
  devices: Array<{
    id: number;
    name: string;
    hardware_id: string;
    device_type: string;
    status: string;
    wifi_rssi: number;
    uptime_hours: number;
  }>;
  sensors: Array<{
    id: number;
    sensor_type: string;
    sensor_model: string;
    unit_of_measurement: string;
    is_active: boolean;
  }>;
}

// 4. Energy & Analytics Schemas
export interface BackendCampusEnergySummary {
  start_date: string;
  end_date: string;
  days_evaluated: number;
  total_consumption_kwh: number;
  yesterday_consumption_kwh?: number;
  live_power_watts?: number;
  average_power_watts: number;
  peak_power_watts: number;
  wasted_kwh_estimate?: number;
  saved_kwh_estimate?: number;
  active_monitoring_rooms: number;
  hourly_trends?: Array<{
    hour: string;
    consumption_kwh: number;
    average_power_watts: number;
    is_peak: boolean;
  }>;
  daily_trends?: Array<{
    date: string;
    label: string;
    total_kwh: number;
    peak_power_watts: number;
    is_peak: boolean;
  }>;
  room_distribution: Array<{
    room_id?: number;
    room_number: string;
    room_name: string;
    total_kwh: number;
  }>;
  waste_estimate_notice: string;
}

export interface BackendBuildingComparison {
  period_days: number;
  since_date: string;
  buildings: Array<{
    building_id: number;
    building_name: string;
    building_code: string;
    total_kwh: number;
    peak_power_watts: number;
  }>;
}

export interface BackendEnergyReading {
  id: number;
  room: number;
  room_number: string;
  room_name: string;
  device: number | null;
  device_hardware_id: string | null;
  voltage_volts: number;
  current_amps: number;
  active_power_watts: number;
  power_factor: number;
  frequency_hz: number;
  energy_kwh: number;
  timestamp: string;
}

export interface BackendDailyEnergyRecord {
  id: number;
  event_id: string | null;
  room: number;
  room_number: string | null;
  building_code: string | null;
  date: string;
  total_kwh: number;
  peak_power_watts: number;
  average_power_watts?: number;
  readings_count?: number;
}

export interface BackendSensorItem {
  id: number;
  sensor_type:
    | 'PIR_MOTION'
    | 'TEMPERATURE'
    | 'HUMIDITY'
    | 'AMBIENT_LIGHT'
    | 'SOUND_ACOUSTIC'
    | 'CURRENT_POWER';
  sensor_model: string;
  unit_of_measurement: string;
  is_active: boolean;
  room: number | null;
  device: number | null;
  latest_reading: {
    value: number;
    timestamp: string;
  } | null;
}

// 5. Alerts Schemas
export interface BackendAlertListItem {
  id: number;
  title: string;
  description: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  category: string;
  room: number | null;
  room_number: string | null;
  room_name: string | null;
  device: number | null;
  device_hardware_id: string | null;
  is_acknowledged: boolean;
  is_resolved: boolean;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  power_wastage_estimate_watts: number;
  timestamp: string;
}

export interface BackendAlertDetail extends BackendAlertListItem {
  possible_causes: string[];
  recommended_actions: string[];
  diagnostic_payload: Record<string, any>;
}

export interface BackendAlertSummary {
  total_unresolved: number;
  critical_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  total_power_wastage_watts: number;
  category_breakdown: Record<string, number>;
}

// 6. Automation & Commands
export interface BackendManualControlResponse {
  command_id: string;
  device_hardware_id: string;
  channel_index: number;
  requested_state: 'ON' | 'OFF';
  current_reported_state: 'ON' | 'OFF';
  status: string;
  hardware_ack_received: boolean;
  message: string;
  dispatched_by: string;
  timestamp: string;
}

export interface BackendAutomationLog {
  id: number;
  device: number | null;
  device_hardware_id: string | null;
  room: number | null;
  room_number: string | null;
  action_taken: string;
  trigger_condition: string;
  execution_result: string;
  details: string;
  created_at: string;
}

// 7. AI Backend Schemas (/api/v1/ai/*)
export type AIPeriodOption = 'daily' | 'weekly' | 'monthly';

export interface AIEnergyAnalyticsQueryParams {
  period?: AIPeriodOption;
  days?: number;
  start_date?: string;
  end_date?: string;
  room_id?: number;
  bucket_minutes?: number;
}

export interface BackendAIEnergyWindowSummary {
  start_date: string;
  end_date: string;
  days: number;
  total_kwh: number;
  average_power_watts: number;
  peak_power_watts: number;
  wasted_kwh_estimate: number;
  saved_kwh_estimate: number;
}

export interface BackendAIDataQuality {
  status: 'NO_DATA' | 'INSUFFICIENT_DATA' | 'PARTIAL' | 'GOOD';
  energy_readings_count: number;
  daily_days_with_data: number;
  expected_days: number;
  day_coverage_percent: number;
  total_observed_buckets: number;
  buckets_with_energy: number;
  buckets_missing_energy: number;
  note: string;
}

export interface BackendAIEnergyAnalyticsResponse {
  methodology: string;
  period: string;
  room_id: number | null;
  summaries: {
    daily: BackendAIEnergyWindowSummary;
    weekly: BackendAIEnergyWindowSummary;
    monthly: BackendAIEnergyWindowSummary;
    selected: BackendAIEnergyWindowSummary;
  };
  comparison: {
    current_period: {
      start_date: string;
      end_date: string;
      total_kwh: number;
    };
    previous_period: {
      start_date: string;
      end_date: string;
      total_kwh: number;
    };
    delta_kwh: number;
    percentage_change: number | null;
  };
  room_ranking: Array<{
    rank: number;
    room_id: number;
    room_number: string;
    room_name: string;
    total_kwh: number;
    peak_power_watts: number;
    share_percent: number;
  }>;
  peak_analysis: {
    peak_power_watts: number | null;
    peak_power_timestamp: string | null;
    peak_room_number: string | null;
    peak_usage_hours: Array<{
      hour: string;
      total_kwh: number;
      average_power_watts: number;
      peak_power_watts: number;
    }>;
  };
  trends: {
    daily: Array<{
      date: string;
      total_kwh: number;
      peak_power_watts: number;
      wasted_kwh_estimate: number;
      saved_kwh_estimate: number;
    }>;
    bucket_minutes: number;
    buckets: Array<{
      bucket_start: string;
      room_id: number;
      active_power_watts: number | null;
      energy_kwh: number | null;
    }>;
  };
  data_quality: BackendAIDataQuality;
}

export interface AITelemetryIntelligenceQueryParams {
  room_id?: number;
  stale_seconds?: number;
}

export interface BackendAITelemetryIntelligenceResponse {
  methodology: string;
  thresholds: {
    stale_seconds: number;
    temperature_min_c: number;
    temperature_max_c: number;
    humidity_min_pct: number;
    humidity_max_pct: number;
    ambient_light_min_lux: number;
    ambient_light_max_lux: number;
    voltage_min_v: number;
    voltage_max_v: number;
    current_max_a: number;
  };
  summary: {
    status: 'NO_DATA' | 'ATTENTION_REQUIRED' | 'PARTIAL' | 'HEALTHY';
    rooms_evaluated: number;
    total_sensors: number;
    active_sensors: number;
    healthy_sensors: number;
    stale_sensors: number;
    abnormal_sensors: number;
    no_data_sensors: number;
    offline_devices: number;
    sensor_availability_percent: number;
  };
  rooms: Array<{
    room_id: number;
    room_number: string;
    room_name: string;
    occupancy_state: string;
    sensors: Array<{
      sensor_id: number;
      sensor_type: string;
      sensor_model: string;
      unit: string;
      is_active: boolean;
      latest_value: number | null;
      timestamp: string | null;
      age_seconds: number | null;
      status: 'HEALTHY' | 'STALE' | 'ABNORMAL' | 'NO_DATA' | 'INACTIVE';
      attention_reason: string | null;
    }>;
    missing_sensor_types: string[];
    electrical: {
      source: 'ENERGY_READING' | 'DEVICE_HEARTBEAT' | 'NONE';
      voltage_volts: number | null;
      current_amps: number | null;
      timestamp: string | null;
      age_seconds: number | null;
      is_stale: boolean;
      voltage_status: 'NORMAL' | 'LOW' | 'HIGH' | 'NO_DATA';
      current_status: 'NORMAL' | 'HIGH' | 'NO_DATA';
    };
  }>;
  insights: Array<{
    room_number: string;
    target: string;
    severity: 'INFO' | 'WARNING' | 'HIGH';
    reason: string;
  }>;
}

export interface AIAnomaliesQueryParams {
  room_id?: number;
  days?: number;
}

export interface BackendAIAnomaliesResponse {
  methodology: string;
  ml_model_status: string;
  thresholds: {
    empty_wastage_watts: number;
    critical_power_watts: number;
    voltage_min_v: number;
    voltage_max_v: number;
    current_max_a: number;
  };
  rooms_evaluated: number;
  summary: {
    total_anomalies: number;
    by_severity: Record<string, number>;
    by_detection_method: Record<string, number>;
    alerts_persisted: number;
    alerts_deduplicated: number;
  };
  anomalies: Array<{
    room_id: number;
    room_number: string;
    category: string;
    severity: string;
    detection_method: 'RULE_BASED' | 'ML_MODEL';
    baseline_status: string;
    title: string;
    reason: string;
    recommended_action: string;
    power_watts: number | null;
    baseline_watts: number | null;
    timestamp: string | null;
  }>;
}

export interface AIRecommendationsQueryParams {
  room_id?: number;
  days?: number;
}

export interface BackendAIRecommendationsResponse {
  methodology: string;
  status: 'OK' | 'NO_ISSUES_FOUND' | 'INSUFFICIENT_DATA';
  days: number;
  room_id: number | null;
  message?: string;
  summary: {
    total_recommendations: number;
    by_priority: Record<string, number>;
    by_category: Record<string, number>;
  };
  recommendations: Array<{
    recommendation_id: string;
    room_id: number | null;
    room_name: string;
    category: string;
    priority: 'HIGH' | 'MEDIUM' | 'LOW';
    title: string;
    explanation: string;
    suggested_action: string;
    supporting_data: Record<string, any>;
  }>;
}

export interface AIFinancialSavingsQueryParams {
  room_id?: number;
  days?: number;
  start_date?: string;
  end_date?: string;
  tariff?: number;
}

export interface BackendAIFinancialSavingsResponse {
  methodology: string;
  status: 'OK' | 'NO_DATA' | 'TARIFF_NOT_CONFIGURED';
  currency: 'INR';
  tariff_inr_per_kwh: number | null;
  days: number;
  start_date: string;
  end_date: string;
  room_id: number | null;
  message?: string;
  estimated_cost: {
    daily_inr: number;
    weekly_inr: number;
    monthly_inr: number;
    selected_period_inr: number;
    estimated_monthly_bill_inr: number | null;
    projection_basis: string;
  } | null;
  potential_savings: {
    wasted_kwh: number;
    estimated_wastage_cost_inr: number;
    note: string;
  } | null;
  realized_savings: {
    saved_kwh: number;
    realized_savings_inr: number;
    note: string;
  } | null;
  room_costs: Array<{
    room_id: number;
    room_number: string;
    room_name: string;
    total_kwh: number;
    estimated_cost_inr: number;
    share_percent: number;
  }>;
  data_coverage: BackendAIDataQuality;
}

export interface AIReportPDFParams {
  period?: AIPeriodOption;
  room_id?: number;
  start_date?: string;
  end_date?: string;
  tariff?: number;
}

export interface AIReportDownloadResult {
  filePath: string;
  filename: string;
  contentType: string;
}

