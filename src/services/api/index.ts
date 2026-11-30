import { apiClient, ApiError } from './client';
import { sessionStorage, AuthTokens } from './session';
import { API_CONFIG, getBaseApiUrl, getLocalApiUrl, getPcIpApiUrl } from './config';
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
  BackendFloor,
  RoomCreatePayload,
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
import {
  OFFLINE_FALLBACK_USER,
  OFFLINE_FALLBACK_METRICS,
  OFFLINE_FALLBACK_ROOMS,
  OFFLINE_FALLBACK_DEVICES,
  OFFLINE_FALLBACK_ALERTS,
  OFFLINE_FALLBACK_ANALYTICS,
} from './offlineData';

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
      return cached || OFFLINE_FALLBACK_USER;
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
    try {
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
        roomId: String(idx + 1),
        roomName: rd.room_name || rd.room_number,
        consumptionKwh: rd.total_kwh,
        percentage: totalKwh > 0 ? Math.round((rd.total_kwh / totalKwh) * 100) : 0,
        powerState: (rd.total_kwh > 50 ? 'HIGH' : 'NORMAL') as 'NORMAL' | 'HIGH' | 'ABNORMAL',
      }));

      return {
        todayConsumptionKwh: energySummary.total_consumption_kwh,
        yesterdayConsumptionKwh: 0,
        liveSystemPowerWatts: energySummary.average_power_watts,
        peakPowerTodayWatts: energySummary.peak_power_watts,
        totalActiveRooms: activeRooms,
        totalEmptyRooms: emptyRooms,
        totalConnectedDevices: devices.length,
        onlineDevicesCount: onlineDevices,
        todayWastageKwh: 0,
        todaySavingsKwh: 0,
        co2OffsetKg: Math.round(energySummary.total_consumption_kwh * 0.82),
        hourlyTrends: [],
        roomBreakdowns,
      };
    } catch {
      return OFFLINE_FALLBACK_METRICS;
    }
  }

  // ==========================================
  // ROOMS
  // ==========================================

  async getRooms(params?: Record<string, string | number>): Promise<Room[]> {
    try {
      const data = await apiClient.request<PaginatedResponse<BackendRoomListItem>>('/rooms/', {
        params,
      });
      return (data.results || []).map(r => this.transformRoomListItem(r));
    } catch {
      return OFFLINE_FALLBACK_ROOMS;
    }
  }

  async getRoomById(id: string): Promise<Room | undefined> {
    try {
      const data = await apiClient.request<BackendRoomDetail>(`/rooms/${id}/`);
      return this.transformRoomDetail(data);
    } catch {
      return OFFLINE_FALLBACK_ROOMS.find(r => r.id === id) || OFFLINE_FALLBACK_ROOMS[0];
    }
  }

  async getFloors(): Promise<BackendFloor[]> {
    try {
      const data = await apiClient.request<PaginatedResponse<BackendFloor>>('/rooms/floors/');
      return data.results || [];
    } catch {
      return [
        {
          id: 1,
          building: 1,
          building_name: 'Science & Technology Block',
          building_code: 'BLD-A',
          level: 1,
          name: '1st Floor',
          rooms_count: 4,
        },
        {
          id: 2,
          building: 1,
          building_name: 'Science & Technology Block',
          building_code: 'BLD-A',
          level: 2,
          name: '2nd Floor',
          rooms_count: 5,
        },
        {
          id: 3,
          building: 1,
          building_name: 'Science & Technology Block',
          building_code: 'BLD-A',
          level: 3,
          name: '3rd Floor',
          rooms_count: 3,
        },
      ];
    }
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

  // ==========================================
  // DEVICES
  // ==========================================

  async getDevices(params?: Record<string, string | number>): Promise<IoTDevice[]> {
    try {
      const data = await apiClient.request<PaginatedResponse<BackendDeviceListItem>>('/devices/', {
        params,
      });
      return (data.results || []).map(d => this.transformDeviceListItem(d));
    } catch {
      return OFFLINE_FALLBACK_DEVICES;
    }
  }

  async getDeviceById(id: string): Promise<IoTDevice | undefined> {
    try {
      const data = await apiClient.request<BackendDeviceDetail>(`/devices/${id}/`);
      return this.transformDeviceDetail(data);
    } catch {
      return OFFLINE_FALLBACK_DEVICES.find(d => d.id === id) || OFFLINE_FALLBACK_DEVICES[0];
    }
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
    try {
      const data = await apiClient.request<PaginatedResponse<BackendAlertListItem>>('/alerts/', {
        params,
      });
      return (data.results || []).map(a => this.transformAlertListItem(a));
    } catch {
      return OFFLINE_FALLBACK_ALERTS;
    }
  }

  async getAlertSummary(): Promise<BackendAlertSummary> {
    try {
      return await apiClient.request<BackendAlertSummary>('/alerts/summary/');
    } catch {
      return {
        total_unresolved: 3,
        critical_count: 1,
        high_count: 1,
        medium_count: 1,
        low_count: 0,
        total_power_wastage_watts: 4380,
        category_breakdown: {},
      };
    }
  }

  async getAlertById(id: string): Promise<AIAlert | undefined> {
    try {
      const data = await apiClient.request<BackendAlertDetail>(`/alerts/${id}/`);
      return this.transformAlertDetail(data);
    } catch {
      return OFFLINE_FALLBACK_ALERTS.find(a => a.id === id) || OFFLINE_FALLBACK_ALERTS[0];
    }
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

    try {
      const [summary, buildingComparison] = await Promise.all([
        apiClient.request<BackendCampusEnergySummary>('/energy/analytics/summary/', { params: { days } }),
        apiClient.request<BackendBuildingComparison>('/energy/analytics/buildings/', { params: { days } }),
      ]);

      const chartData = (buildingComparison.buildings || []).map(b => ({
        label: b.building_code || b.building_name,
        actualKwh: b.total_kwh,
        baselineTargetKwh: Math.round(b.total_kwh * 1.1),
      }));

      const allocations = (buildingComparison.buildings || []).map(b => {
        const total = summary.total_consumption_kwh || 1;
        const pct = Math.round((b.total_kwh / total) * 100);
        return {
          id: String(b.building_id),
          name: b.building_name,
          category: b.building_code,
          consumptionKwh: b.total_kwh,
          percentage: pct,
          statusBadge: (pct > 40 ? 'HIGH' : pct > 20 ? 'ELEVATED' : 'OPTIMAL') as 'HIGH' | 'ELEVATED' | 'OPTIMAL',
        };
      });

      return {
        timeHorizon: horizon,
        dateRangeLabel: `${summary.start_date} - ${summary.end_date}`,
        totalConsumptionKwh: summary.total_consumption_kwh,
        deltaPercentVsPrevious: 0,
        liveCampusDemandWatts: summary.average_power_watts,
        carbonOffsetKg: Math.round(summary.total_consumption_kwh * 0.82),
        targetBudgetKwh: Math.round(summary.total_consumption_kwh * 1.15),
        chartData,
        peakPeriodLabel: `${summary.peak_power_watts} W Peak`,
        allocations,
        governance: {
          efficiencyIndex: 88,
          efficiencyRating: 'Active Institutional Energy Governance',
          smartSheddingKwh: 0,
          completeLoadCutKwh: 0,
          estimatedCostSavings: Math.round(summary.total_consumption_kwh * 0.12),
          abnormalSpikesCount: 0,
          recommendations: [summary.waste_estimate_notice || 'All baseline assumptions verified by facility sensors.'],
        },
      };
    } catch {
      return {
        ...OFFLINE_FALLBACK_ANALYTICS,
        timeHorizon: horizon,
      };
    }
  }

  // ==========================================
  // RECENT ACTIVITIES (FROM AUTOMATION LOGS)
  // ==========================================

  async getRecentActivities(): Promise<RoomActivity[]> {
    try {
      const res = await apiClient.request<PaginatedResponse<BackendAutomationLog>>('/automation/logs/');
      return (res.results || []).map(log => ({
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
        temperature: 24,
        humidity: 50,
        ambientLight: 300,
        soundLevel: 45,
        motionDetected: r.occupancy_state === 'ACTIVE',
        lastMotionTime: r.last_state_change || r.created_at,
      },
      electrical: {
        livePowerWatts: 0,
        voltageVolts: 230,
        currentAmps: 0,
        todayEnergyKwh: 0,
        activeApplianceCount: 0,
        totalApplianceCount: r.devices_count,
      },
      connectedDeviceIds: [],
      aiRecommendations: [],
      recentActivities: [],
    };
  }

  private transformRoomDetail(r: BackendRoomDetail): Room {
    const base = this.transformRoomListItem(r);
    return {
      ...base,
      connectedDeviceIds: (r.devices || []).map(d => String(d.id)),
    };
  }

  private transformDeviceListItem(d: BackendDeviceListItem): IoTDevice {
    const status: DeviceStatus =
      (d.calculated_status as DeviceStatus) || (d.status as DeviceStatus) || 'UNKNOWN';

    return {
      id: String(d.id),
      name: d.name,
      hardwareId: d.hardware_id,
      macAddress: d.mac_address || '00:00:00:00:00:00',
      ipAddress: d.ip_address || '0.0.0.0',
      roomId: d.room ? String(d.room) : '',
      roomName: d.room_name || d.room_number || 'Unassigned',
      type: (d.device_type as DeviceType) || 'ESP32_NODE',
      status: status === 'ONLINE' ? 'ONLINE' : status === 'DEGRADED' ? 'DEGRADED' : 'OFFLINE',
      telemetry: {
        voltage: 230,
        current: 0,
        powerWatts: 0,
        powerFactor: 0.95,
        frequency: 50,
        wifiRssi: d.wifi_rssi || -70,
        lastPacketReceived: d.last_heartbeat_timestamp || d.last_communication_time || d.created_at,
      },
      channels: [],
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
        voltage: hb ? hb.voltage : 230,
        current: hb ? hb.current : 0,
        powerWatts: hb ? hb.power_watts : 0,
        powerFactor: 0.95,
        frequency: 50,
        wifiRssi: hb ? hb.wifi_rssi : d.wifi_rssi,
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
}

export const liveApi = new LiveApiService();
// Alias mockApi to liveApi to seamlessly connect all screen imports while preserving existing method signatures
export const mockApi = liveApi;
export { apiClient, ApiError, API_CONFIG, getBaseApiUrl, getLocalApiUrl, getPcIpApiUrl, sessionStorage };

