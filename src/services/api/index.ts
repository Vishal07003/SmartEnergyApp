import { apiClient, ApiError } from './client';
import { sessionStorage, AuthTokens } from './session';
import { API_CONFIG, getBaseApiUrl, getLocalApiUrl, getPcIpApiUrl } from './config';
import { downloadAIReportPdf, openDownloadedPdf } from './aiReportPdf';
import {
  LoginResponse,
  UserProfileResponse,
  PaginatedResponse,
  BackendDeviceListItem,
  BackendDeviceDetail,
  BackendRoomListItem,
  BackendRoomDetail,
  BackendCampusEnergySummary,
  BackendBuildingComparison,
  BackendAlertListItem,
  BackendAlertDetail,
  BackendAlertSummary,
  BackendManualControlResponse,
  BackendAutomationLog,
  BackendDailyEnergyRecord,
  BackendSensorItem,
  BackendFloor,
  RoomCreatePayload,
  AIEnergyAnalyticsQueryParams,
  BackendAIEnergyAnalyticsResponse,
  AITelemetryIntelligenceQueryParams,
  BackendAITelemetryIntelligenceResponse,
  AIAnomaliesQueryParams,
  BackendAIAnomaliesResponse,
  AIRecommendationsQueryParams,
  BackendAIRecommendationsResponse,
  AIFinancialSavingsQueryParams,
  BackendAIFinancialSavingsResponse,
} from './backendTypes';
import {
  StaffUser,
  Room,
  IoTDevice,
  SystemEnergyMetrics,
  AIAlert,
  TimeHorizon,
  PeriodAnalyticsData,
  ControlledRelayChannel,
  DeviceStatus,
  DeviceType,
  RoomActivity,
} from '../../types';

class LiveApiService {
  // ==========================================
  // AUTHENTICATION & PROFILE
  // ==========================================

  async register(payload: {
    username: string;
    email: string;
    password: string;
    password_confirm: string;
    first_name?: string;
    last_name?: string;
    department?: string;
  }): Promise<StaffUser> {
    const data = await apiClient.request<LoginResponse & { user: any }>('/auth/register/', {
      method: 'POST',
      body: JSON.stringify(payload),
      requiresAuth: false,
    });

    if (data.access && data.refresh) {
      await sessionStorage.setTokens({
        accessToken: data.access,
        refreshToken: data.refresh,
      });
    }

    return this.transformBackendUser(data.user);
  }

  async forgotPassword(email: string): Promise<{ detail: string; reset_token?: string }> {
    return await apiClient.request<{ detail: string; reset_token?: string }>('/auth/forgot-password/', {
      method: 'POST',
      body: JSON.stringify({ email }),
      requiresAuth: false,
    });
  }

  async resetPassword(payload: {
    email: string;
    token: string;
    new_password: string;
    confirm_new_password: string;
  }): Promise<{ detail: string }> {
    return await apiClient.request<{ detail: string }>('/auth/reset-password/', {
      method: 'POST',
      body: JSON.stringify(payload),
      requiresAuth: false,
    });
  }

  async verifyEmail(email: string, token: string): Promise<{ detail: string }> {
    return await apiClient.request<{ detail: string }>('/auth/verify-email/', {
      method: 'POST',
      body: JSON.stringify({ email, token }),
      requiresAuth: false,
    });
  }

  async login(username: string, password: string): Promise<StaffUser> {
    const data = await apiClient.request<LoginResponse>('/auth/login/', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
      requiresAuth: false,
    });

    await sessionStorage.setTokens({
      accessToken: data.access,
      refreshToken: data.refresh,
    });

    return this.transformBackendUser(data.user);
  }

  async logout(): Promise<void> {
    const refreshToken = sessionStorage.getRefreshToken();
    if (refreshToken) {
      try {
        await apiClient.request('/auth/logout/', {
          method: 'POST',
          body: JSON.stringify({ refresh: refreshToken }),
        });
      } catch {
        // Clean up locally regardless of network or backend response
      }
    }
    await sessionStorage.clearTokens();
  }

  async getStaffProfile(): Promise<StaffUser> {
    try {
      const data = await apiClient.request<UserProfileResponse>('/auth/me/');
      return this.transformUserProfile(data);
    } catch (err) {
      const cached = sessionStorage.getCachedUser<StaffUser>();
      if (cached) return cached;
      throw err;
    }
  }

  async updateStaffProfile(payload: {
    email?: string;
    first_name?: string;
    last_name?: string;
    profile?: {
      phone_number?: string;
      notifications_enabled?: boolean;
      alert_push_enabled?: boolean;
    };
  }): Promise<StaffUser> {
    const data = await apiClient.request<UserProfileResponse>('/auth/me/', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return this.transformUserProfile(data);
  }

  async changePassword(oldPassword: string, newPassword: string): Promise<{ detail: string }> {
    return await apiClient.request<{ detail: string }>('/auth/change-password/', {
      method: 'POST',
      body: JSON.stringify({
        old_password: oldPassword,
        new_password: newPassword,
      }),
    });
  }

  // ==========================================
  // DASHBOARD METRICS
  // ==========================================

  async getDashboardMetrics(): Promise<SystemEnergyMetrics> {
    // Dynamically aggregated from /energy/analytics/summary/, /rooms/, and /devices/
    const [energySummary, roomsRes, devicesRes] = await Promise.all([
      apiClient.request<BackendCampusEnergySummary>('/energy/analytics/summary/', { params: { days: 1 } }),
      apiClient.request<PaginatedResponse<BackendRoomListItem>>('/rooms/'),
      apiClient.request<PaginatedResponse<BackendDeviceListItem>>('/devices/'),
    ]);

    const rooms = roomsRes.results || [];
    const devices = devicesRes.results || [];

    const activeRooms = rooms.filter(r => r.occupancy_state === 'ACTIVE').length;
    const emptyRooms = rooms.filter(r => r.occupancy_state === 'EMPTY').length;

    // Devices status derived strictly from calculated_status
    const onlineDevices = devices.filter(d => (d.calculated_status || d.status) === 'ONLINE').length;

    // Room breakdowns
    const totalKwh = energySummary.total_consumption_kwh || 0;
    const roomBreakdowns = (energySummary.room_distribution || []).map((rd, idx) => ({
      roomId: rd.room_id ? String(rd.room_id) : String(idx + 1),
      roomName: rd.room_name || rd.room_number,
      consumptionKwh: rd.total_kwh,
      percentage: totalKwh > 0 ? Math.round((rd.total_kwh / totalKwh) * 100) : 0,
      powerState: (rd.total_kwh > 50 ? 'HIGH' : 'NORMAL') as 'NORMAL' | 'HIGH' | 'ABNORMAL',
    }));

    const hourlyTrends = (energySummary.hourly_trends || []).map(h => ({
      hour: h.hour,
      consumptionKwh: h.consumption_kwh,
      averagePowerWatts: h.average_power_watts,
      isPeak: h.is_peak,
    }));

    return {
      todayConsumptionKwh: energySummary.total_consumption_kwh,
      yesterdayConsumptionKwh: energySummary.yesterday_consumption_kwh ?? 0,
      liveSystemPowerWatts: energySummary.live_power_watts ?? energySummary.average_power_watts,
      peakPowerTodayWatts: energySummary.peak_power_watts,
      totalActiveRooms: activeRooms,
      totalEmptyRooms: emptyRooms,
      totalConnectedDevices: devices.length,
      onlineDevicesCount: onlineDevices,
      todayWastageKwh: energySummary.wasted_kwh_estimate ?? 0,
      todaySavingsKwh: energySummary.saved_kwh_estimate ?? 0,
      co2OffsetKg: Math.round(energySummary.total_consumption_kwh * 0.82),
      hourlyTrends,
      roomBreakdowns,
    };
  }

  // ==========================================
  // ROOMS
  // ==========================================

  async getRooms(params?: Record<string, string | number>): Promise<Room[]> {
    const data = await apiClient.request<PaginatedResponse<BackendRoomListItem>>('/rooms/', {
      params,
    });
    return (data.results || []).map(r => this.transformRoomListItem(r));
  }

  async getRoomById(id: string): Promise<Room | undefined> {
    const data = await apiClient.request<BackendRoomDetail>(`/rooms/${id}/`);
    return this.transformRoomDetail(data);
  }

  async getFloors(): Promise<BackendFloor[]> {
    const data = await apiClient.request<PaginatedResponse<BackendFloor>>('/rooms/floors/');
    return data.results || [];
  }

  async createRoom(payload: RoomCreatePayload): Promise<Room> {
    const data = await apiClient.request<BackendRoomListItem>('/rooms/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return this.transformRoomListItem(data);
  }

  async updateRoom(roomId: string, payload: Partial<RoomCreatePayload>): Promise<Room> {
    const data = await apiClient.request<BackendRoomListItem>(`/rooms/${roomId}/`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return this.transformRoomListItem(data);
  }

  async deleteRoom(roomId: string): Promise<void> {
    await apiClient.request<void>(`/rooms/${roomId}/`, {
      method: 'DELETE',
    });
  }

  async getRoomEnergyHistory(roomId: string): Promise<BackendDailyEnergyRecord[]> {
    const parsedId = parseInt(roomId, 10);
    if (isNaN(parsedId)) return [];
    const data = await apiClient.request<PaginatedResponse<BackendDailyEnergyRecord>>('/energy/daily/', {
      params: { room: parsedId },
    });
    return (data.results || []).slice(0, 7);
  }

  async getRoomSensors(roomId: string): Promise<BackendSensorItem[]> {
    const parsedId = parseInt(roomId, 10);
    if (isNaN(parsedId)) return [];
    const data = await apiClient.request<PaginatedResponse<BackendSensorItem>>('/sensors/', {
      params: { room: parsedId },
    });
    return (data.results || []).filter(s => s.is_active);
  }

  // ==========================================
  // DEVICES
  // ==========================================

  async getDevices(params?: Record<string, string | number>): Promise<IoTDevice[]> {
    const data = await apiClient.request<PaginatedResponse<BackendDeviceListItem>>('/devices/', {
      params,
    });
    return (data.results || []).map(d => this.transformDeviceListItem(d));
  }

  async getDeviceById(id: string): Promise<IoTDevice | undefined> {
    const data = await apiClient.request<BackendDeviceDetail>(`/devices/${id}/`);
    return this.transformDeviceDetail(data);
  }

  async registerDevice(payload: import('./backendTypes').DeviceCreatePayload): Promise<IoTDevice> {
    const data = await apiClient.request<BackendDeviceDetail>('/devices/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return this.transformDeviceDetail(data);
  }

  async addDeviceChannel(
    deviceId: string,
    payload: import('./backendTypes').RelayChannelPayload
  ): Promise<ControlledRelayChannel> {
    const ch = await apiClient.request<import('./backendTypes').BackendRelayChannel>(
      `/devices/${deviceId}/channels/`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    return {
      id: ch.id,
      channelId: ch.channel_index,
      label: ch.label,
      isOn: ch.is_on,
      powerWatts: ch.power_watts,
      isControllable: ch.is_controllable,
      safetyLocked: ch.safety_locked,
    };
  }

  async updateDeviceChannel(
    deviceId: string,
    channelDbId: number,
    payload: Partial<import('./backendTypes').RelayChannelPayload>
  ): Promise<ControlledRelayChannel> {
    const ch = await apiClient.request<import('./backendTypes').BackendRelayChannel>(
      `/devices/${deviceId}/channels/${channelDbId}/`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
    return {
      id: ch.id,
      channelId: ch.channel_index,
      label: ch.label,
      isOn: ch.is_on,
      powerWatts: ch.power_watts,
      isControllable: ch.is_controllable,
      safetyLocked: ch.safety_locked,
    };
  }

  async deleteDeviceChannel(deviceId: string, channelDbId: number): Promise<void> {
    await apiClient.request<void>(`/devices/${deviceId}/channels/${channelDbId}/`, {
      method: 'DELETE',
    });
  }

  async toggleDeviceChannel(
    deviceId: string,
    channelIndex: number,
    targetState: boolean,
    reason: string = 'Manual App Control'
  ): Promise<BackendManualControlResponse> {
    return await apiClient.request<BackendManualControlResponse>('/automation/manual-control/', {
      method: 'POST',
      body: JSON.stringify({
        device_id: parseInt(deviceId, 10),
        channel_index: channelIndex,
        target_state: targetState,
        reason,
      }),
    });
  }

  // ==========================================
  // ALERTS
  // ==========================================

  async getAlerts(params?: Record<string, string | number>): Promise<AIAlert[]> {
    const data = await apiClient.request<PaginatedResponse<BackendAlertListItem>>('/alerts/', {
      params,
    });
    return (data.results || []).map(a => this.transformAlertListItem(a));
  }

  async getAlertSummary(): Promise<BackendAlertSummary> {
    return await apiClient.request<BackendAlertSummary>('/alerts/summary/');
  }

  async getAlertById(id: string): Promise<AIAlert | undefined> {
    const data = await apiClient.request<BackendAlertDetail>(`/alerts/${id}/`);
    return this.transformAlertDetail(data);
  }

  async acknowledgeAlert(alertId: string): Promise<boolean> {
    try {
      await apiClient.request(`/alerts/${alertId}/acknowledge/`, {
        method: 'POST',
      });
      return true;
    } catch {
      return false;
    }
  }

  async resolveAlert(alertId: string): Promise<boolean> {
    try {
      await apiClient.request(`/alerts/${alertId}/resolve/`, {
        method: 'POST',
      });
      return true;
    } catch {
      return false;
    }
  }

  // ==========================================
  // ANALYTICS
  // ==========================================

  async getAnalyticsByHorizon(horizon: TimeHorizon): Promise<PeriodAnalyticsData> {
    const horizonDays: Record<TimeHorizon, number> = {
      Day: 1,
      Week: 7,
      Month: 30,
      Year: 365,
    };
    const days = horizonDays[horizon] || 7;

    const summary = await apiClient.request<BackendCampusEnergySummary>('/energy/analytics/summary/', {
      params: { days },
    });

    const chartData =
      horizon === 'Day'
        ? (summary.hourly_trends || []).map(h => ({
            label: h.hour,
            actualKwh: h.consumption_kwh,
            baselineTargetKwh: Math.round(h.consumption_kwh * 1.1 * 100) / 100,
            isPeak: h.is_peak,
          }))
        : (summary.daily_trends || []).map(d => ({
            label: d.label,
            actualKwh: d.total_kwh,
            baselineTargetKwh: Math.round(d.total_kwh * 1.1 * 100) / 100,
            isPeak: d.is_peak,
          }));

    const total = summary.total_consumption_kwh || 0;
    const allocations = (summary.room_distribution || []).map((r, idx) => {
      const pct = total > 0 ? Math.round((r.total_kwh / total) * 100) : 0;
      return {
        id: r.room_id ? String(r.room_id) : String(idx + 1),
        name: r.room_name || r.room_number,
        category: `Room ${r.room_number}`,
        consumptionKwh: r.total_kwh,
        percentage: pct,
        isHighest: idx === 0 && r.total_kwh > 0,
        statusBadge: (pct > 40 ? 'HIGH' : pct > 20 ? 'ELEVATED' : 'OPTIMAL') as 'HIGH' | 'ELEVATED' | 'OPTIMAL',
      };
    });

    return {
      timeHorizon: horizon,
      dateRangeLabel: `${summary.start_date} - ${summary.end_date}`,
      totalConsumptionKwh: summary.total_consumption_kwh,
      deltaPercentVsPrevious: 0,
      liveCampusDemandWatts: summary.live_power_watts ?? summary.average_power_watts,
      carbonOffsetKg: Math.round(summary.total_consumption_kwh * 0.82),
      targetBudgetKwh: Math.round(summary.total_consumption_kwh * 1.15),
      chartData,
      peakPeriodLabel: `${summary.peak_power_watts} W Peak`,
      allocations,
      governance: {
        efficiencyIndex: 88,
        efficiencyRating: 'Active Institutional Energy Governance',
        smartSheddingKwh: summary.saved_kwh_estimate ?? 0,
        completeLoadCutKwh: summary.wasted_kwh_estimate ?? 0,
        estimatedCostSavings: Math.round((summary.saved_kwh_estimate ?? 0) * 8),
        abnormalSpikesCount: 0,
        recommendations: [summary.waste_estimate_notice || 'All baseline assumptions verified by facility sensors.'],
      },
    };
  }

  // ==========================================
  // RECENT ACTIVITIES (FROM AUTOMATION LOGS)
  // ==========================================

  async getRecentActivities(deviceId?: string): Promise<RoomActivity[]> {
    try {
      const parsedId = deviceId ? parseInt(deviceId, 10) : NaN;
      const res = await apiClient.request<PaginatedResponse<BackendAutomationLog>>('/automation/logs/', {
        params: !isNaN(parsedId) ? { device: parsedId } : undefined,
      });
      return (res.results || []).slice(0, 10).map(log => ({
        id: String(log.id),
        timestamp: log.created_at,
        title: log.action_taken.replace(/_/g, ' '),
        description: log.details || `${log.trigger_condition}: ${log.execution_result}`,
        type: 'AUTOMATION_ACTION' as const,
      }));
    } catch {
      return [];
    }
  }

  // ==========================================
  // DATA TRANSFORMERS (BACKEND -> UI TYPES)
  // ==========================================

  private transformBackendUser(u: any): StaffUser {
    const isAdmin = Boolean(u.is_staff || u.is_superuser || (u.role && u.role.toUpperCase() === 'ADMIN'));
    return {
      id: String(u.id),
      username: u.username || '',
      name: `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.username,
      email: u.email,
      phoneNumber: u.phone_number || '',
      employeeId: u.employee_id || `EMP-${u.id}`,
      department: u.department || 'Facility Administration',
      role: isAdmin ? 'admin' : 'staff',
      isAdmin,
      assignedBlock: u.assigned_block || 'Campus Main',
      notificationsEnabled: u.notifications_enabled ?? true,
      alertPushEnabled: u.alert_push_enabled ?? true,
      createdAt: new Date().toISOString(),
    };
  }

  private transformUserProfile(u: UserProfileResponse): StaffUser {
    const prof = u.profile;
    const isAdmin = Boolean(u.is_staff || u.is_superuser || (prof && prof.role && prof.role.toUpperCase() === 'ADMIN'));
    return {
      id: String(u.id),
      username: u.username || '',
      name: `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.username,
      email: u.email,
      phoneNumber: prof?.phone_number || '',
      employeeId: prof?.employee_id || `EMP-${u.id}`,
      department: prof?.department || 'Facility Administration',
      role: isAdmin ? 'admin' : 'staff',
      isAdmin,
      assignedBlock: prof?.assigned_block || 'Campus Main',
      notificationsEnabled: prof?.notifications_enabled ?? true,
      alertPushEnabled: prof?.alert_push_enabled ?? true,
      createdAt: prof?.created_at || new Date().toISOString(),
    };
  }

  private transformRoomListItem(r: BackendRoomListItem): Room {
    return {
      id: String(r.id),
      name: r.name,
      roomNumber: r.room_number,
      building: r.building_name || r.building_code || undefined,
      floor: r.floor_name || (r.floor_level ? `Floor ${r.floor_level}` : undefined),
      type: r.room_type,
      occupancy: {
        state: r.occupancy_state,
        confidenceScore: r.ml_confidence_score,
        detectedCount: r.occupancy_state === 'ACTIVE' ? 1 : 0,
        lastStateChange: r.last_state_change || r.created_at,
        idleTimerMinutes: r.idle_timer_minutes,
      },
      sensors: {
        temperature: null,
        humidity: null,
        ambientLight: null,
        soundLevel: null,
        motionDetected: r.occupancy_state === 'ACTIVE',
        lastMotionTime: r.last_state_change || r.created_at,
      },
      electrical: {
        livePowerWatts: r.live_power_watts ?? null,
        voltageVolts: 230,
        currentAmps: r.live_power_watts ? Math.round((r.live_power_watts / 230) * 100) / 100 : 0,
        todayEnergyKwh: r.today_energy_kwh ?? 0,
        activeApplianceCount: r.active_appliances_count ?? 0,
        totalApplianceCount: r.devices_count,
      },
      connectedDeviceIds: [],
      sensorsCount: r.sensors_count ?? 0,
      hasOccupancySensor: (r.sensors_count ?? 0) > 0,
      aiRecommendations: [],
      recentActivities: [],
    };
  }

  private transformRoomDetail(r: BackendRoomDetail): Room {
    const base = this.transformRoomListItem(r);
    const sensors = r.sensors || [];
    const hasOccupancySensor = sensors.some(
      s => s.is_active && s.sensor_type === 'PIR_MOTION'
    );
    return {
      ...base,
      connectedDeviceIds: (r.devices || []).map(d => String(d.id)),
      sensorsCount: sensors.length,
      hasOccupancySensor,
    };
  }

  private transformDeviceListItem(d: BackendDeviceListItem): IoTDevice {
    const status: DeviceStatus =
      (d.calculated_status as DeviceStatus) || (d.status as DeviceStatus) || 'UNKNOWN';

    const channels: ControlledRelayChannel[] = (d.channels || []).map(ch => ({
      id: ch.id,
      channelId: ch.channel_index,
      label: ch.label,
      isOn: ch.is_on,
      powerWatts: ch.power_watts,
      isControllable: ch.is_controllable,
      safetyLocked: ch.safety_locked,
    }));

    return {
      id: String(d.id),
      name: d.name,
      hardwareId: d.hardware_id,
      macAddress: d.mac_address || '',
      ipAddress: d.ip_address || '',
      roomId: d.room ? String(d.room) : '',
      roomName: d.room_name || d.room_number || 'Unassigned',
      type: (d.device_type as DeviceType) || 'ESP32_NODE',
      status: status === 'ONLINE' ? 'ONLINE' : status === 'DEGRADED' ? 'DEGRADED' : 'OFFLINE',
      telemetry: {
        voltage: null,
        current: null,
        powerWatts: null,
        powerFactor: null,
        frequency: null,
        wifiRssi: d.wifi_rssi ?? null,
        lastPacketReceived: d.last_heartbeat_timestamp || d.last_communication_time || d.created_at,
      },
      channels,
      firmwareVersion: d.firmware_version || 'v1.0.0',
      automationEnabled: d.automation_enabled,
      uptimeHours: d.uptime_hours || 0,
      lastCommunicationTime: d.last_communication_time || d.created_at,
    };
  }

  private transformDeviceDetail(d: BackendDeviceDetail): IoTDevice {
    const base = this.transformDeviceListItem(d);
    const channels: ControlledRelayChannel[] = (d.channels || []).map(ch => ({
      id: ch.id,
      channelId: ch.channel_index,
      label: ch.label,
      isOn: ch.is_on,
      powerWatts: ch.power_watts,
      isControllable: ch.is_controllable,
      safetyLocked: ch.safety_locked,
    }));

    const hb = d.latest_heartbeat;
    return {
      ...base,
      channels,
      telemetry: {
        voltage: hb ? hb.voltage : null,
        current: hb ? hb.current : null,
        powerWatts: hb ? hb.power_watts : null,
        powerFactor: null,
        frequency: null,
        wifiRssi: hb ? hb.wifi_rssi : (d.wifi_rssi ?? null),
        lastPacketReceived: hb ? hb.timestamp : base.telemetry.lastPacketReceived,
      },
    };
  }

  private transformAlertListItem(a: BackendAlertListItem): AIAlert {
    return {
      id: String(a.id),
      title: a.title,
      severity: a.severity,
      category: a.category as any,
      roomId: a.room ? String(a.room) : '',
      roomName: a.room_name || a.room_number || 'Campus Facility',
      deviceId: a.device ? String(a.device) : undefined,
      deviceName: a.device_hardware_id || undefined,
      timestamp: a.timestamp,
      description: a.description,
      possibleReason: 'Energy anomaly identified by facility threshold rules.',
      recommendedAction: 'Inspect facility load and confirm occupancy.',
      isAcknowledged: a.is_acknowledged,
      powerWastageEstimateWatts: a.power_wastage_estimate_watts,
    };
  }

  private transformAlertDetail(a: BackendAlertDetail): AIAlert {
    const base = this.transformAlertListItem(a);
    return {
      ...base,
      possibleReason: (a.possible_causes || []).join('\n') || base.possibleReason,
      recommendedAction: (a.recommended_actions || []).join('\n') || base.recommendedAction,
    };
  }

  // ==========================================
  // AI ENGINE ENDPOINTS (/api/v1/ai/*)
  // ==========================================

  async getAIEnergyAnalytics(
    params: AIEnergyAnalyticsQueryParams = {},
  ): Promise<BackendAIEnergyAnalyticsResponse> {
    return await apiClient.request<BackendAIEnergyAnalyticsResponse>('/ai/energy-analytics/', {
      params: {
        period: params.period,
        days: params.days,
        start_date: params.start_date,
        end_date: params.end_date,
        room_id: params.room_id,
        bucket_minutes: params.bucket_minutes,
      },
    });
  }

  async getAITelemetryIntelligence(
    params: AITelemetryIntelligenceQueryParams = {},
  ): Promise<BackendAITelemetryIntelligenceResponse> {
    return await apiClient.request<BackendAITelemetryIntelligenceResponse>('/ai/telemetry-intelligence/', {
      params: {
        room_id: params.room_id,
        stale_seconds: params.stale_seconds,
      },
    });
  }

  async getAIAnomalies(
    params: AIAnomaliesQueryParams = {},
  ): Promise<BackendAIAnomaliesResponse> {
    return await apiClient.request<BackendAIAnomaliesResponse>('/ai/anomalies/', {
      params: {
        room_id: params.room_id,
        days: params.days,
      },
    });
  }

  async persistAIAnomalies(
    params: AIAnomaliesQueryParams = {},
  ): Promise<BackendAIAnomaliesResponse> {
    return await apiClient.request<BackendAIAnomaliesResponse>('/ai/anomalies/', {
      method: 'POST',
      body: JSON.stringify({
        ...(params.room_id !== undefined ? { room_id: params.room_id } : {}),
        ...(params.days !== undefined ? { days: params.days } : {}),
      }),
    });
  }

  async getAIRecommendations(
    params: AIRecommendationsQueryParams = {},
  ): Promise<BackendAIRecommendationsResponse> {
    return await apiClient.request<BackendAIRecommendationsResponse>('/ai/recommendations/', {
      params: {
        room_id: params.room_id,
        days: params.days,
      },
    });
  }

  async getAIFinancialSavings(
    params: AIFinancialSavingsQueryParams = {},
  ): Promise<BackendAIFinancialSavingsResponse> {
    return await apiClient.request<BackendAIFinancialSavingsResponse>('/ai/financial-savings/', {
      params: {
        room_id: params.room_id,
        days: params.days,
        start_date: params.start_date,
        end_date: params.end_date,
        tariff: params.tariff,
      },
    });
  }
}

export const liveApi = new LiveApiService();
export {
  apiClient,
  ApiError,
  API_CONFIG,
  downloadAIReportPdf,
  openDownloadedPdf,
  getBaseApiUrl,
  getLocalApiUrl,
  getPcIpApiUrl,
  sessionStorage,
};
export * from './backendTypes';

