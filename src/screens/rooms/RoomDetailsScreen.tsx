import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Switch,
  TouchableOpacity,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  ChevronRight,
  Edit3,
  Trash2,
  Zap,
  Wifi,
  WifiOff,
  Lightbulb,
  Fan,
  Power,
  Activity,
  Calendar,
  ShieldAlert,
} from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { Colors, IconSizes, IconStroke, Typography, Spacing } from '../../constants/theme';
import {
  AppScreenContainer,
  OccupancyBadge,
  Card,
  Skeleton,
  AppHeader,
  Button,
  useToast,
  useDialog,
} from '../../components/common';
import { liveApi } from '../../services/api';
import {
  BackendAITelemetryIntelligenceResponse,
  BackendDailyEnergyRecord,
  BackendSensorItem,
} from '../../services/api/backendTypes';
import { Room, IoTDevice, AIAlert } from '../../types';
import { formatDateTime } from '../../utils/date';

type Props = NativeStackScreenProps<RootStackParamList, 'RoomDetails'>;

const PRIMARY_GREEN = '#00845F';

export const RoomDetailsScreen: React.FC<Props> = ({ route, navigation }) => {
  const { roomId } = route.params;
  const { showToast } = useToast();
  const { showDialog } = useDialog();

  const [room, setRoom] = useState<Room | null>(null);
  const [devices, setDevices] = useState<IoTDevice[]>([]);
  const [alerts, setAlerts] = useState<AIAlert[]>([]);
  const [energyHistory, setEnergyHistory] = useState<BackendDailyEnergyRecord[]>([]);
  const [sensors, setSensors] = useState<BackendSensorItem[]>([]);
  const [telemetryIntel, setTelemetryIntel] = useState<BackendAITelemetryIntelligenceResponse | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [showTechDetails, setShowTechDetails] = useState<boolean>(false);
  const [pendingChannels, setPendingChannels] = useState<
    Record<string, { commandId: string; targetState: boolean }>
  >({});

  const isMountedRef = useRef<boolean>(true);
  const inFlightPollRef = useRef<boolean>(false);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activePollTokenRef = useRef<number>(0);

  const clearPollTimer = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      activePollTokenRef.current += 1;
      clearPollTimer();
    };
  }, [clearPollTimer]);

  const fetchDetails = useCallback(
    async (isPullRefresh = false) => {
      if (isPullRefresh) setRefreshing(true);
      setErrorMsg(null);
      setTelemetryError(null);
      try {
        const numericRoomId = Number(roomId);
        const [foundRoom, allDevices, allAlerts, history, roomSensors, telRes] = await Promise.all([
          liveApi.getRoomById(roomId),
          liveApi.getDevices(),
          liveApi.getAlerts().catch(() => [] as AIAlert[]),
          liveApi.getRoomEnergyHistory(roomId).catch(() => [] as BackendDailyEnergyRecord[]),
          liveApi.getRoomSensors(roomId).catch(() => [] as BackendSensorItem[]),
          numericRoomId > 0
            ? liveApi.getAITelemetryIntelligence({ room_id: numericRoomId }).catch((err: any) => {
                setTelemetryError(err?.message || 'Unable to load telemetry intelligence.');
                return null;
              })
            : Promise.resolve(null),
        ]);
        if (!isMountedRef.current) return;
        if (foundRoom) {
          setRoom(foundRoom);
          setDevices(allDevices.filter(d => foundRoom.connectedDeviceIds.includes(d.id)));
          setAlerts(allAlerts.filter(a => a.roomId === roomId && !a.isAcknowledged));
          setEnergyHistory(history);
          setSensors(roomSensors);
          setTelemetryIntel(telRes);
        } else {
          setRoom(null);
        }
      } catch (err: any) {
        if (isMountedRef.current) {
          setErrorMsg(err?.message || 'Unable to load room details.');
        }
      } finally {
        if (isMountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [roomId]
  );

  useEffect(() => {
    const unsubscribeFocus = navigation.addListener('focus', () => {
      fetchDetails();
    });
    const unsubscribeBlur = navigation.addListener('blur', () => {
      activePollTokenRef.current += 1;
      clearPollTimer();
    });
    fetchDetails();
    return () => {
      unsubscribeFocus();
      unsubscribeBlur();
    };
  }, [navigation, fetchDetails, clearPollTimer]);

  const startBoundedAckPoll = useCallback(
    (deviceId: string, channelId: number, label: string, targetState: boolean) => {
      clearPollTimer();
      const pollToken = ++activePollTokenRef.current;
      const pendingKey = `${deviceId}:${channelId}`;
      const MAX_ATTEMPTS = 15;
      const INTERVAL_MS = 2000;
      let attempts = 0;

      const step = async () => {
        if (!isMountedRef.current || pollToken !== activePollTokenRef.current) return;
        attempts += 1;

        if (!inFlightPollRef.current) {
          inFlightPollRef.current = true;
          try {
            const updatedDev = await liveApi.getDeviceById(deviceId);
            if (!isMountedRef.current || pollToken !== activePollTokenRef.current) return;
            if (updatedDev) {
              setDevices(prev => prev.map(d => (d.id === deviceId ? updatedDev : d)));
              const updatedCh = updatedDev.channels.find(c => c.channelId === channelId);
              if (updatedCh && updatedCh.isOn === targetState) {
                setPendingChannels(prev => {
                  const next = { ...prev };
                  delete next[pendingKey];
                  return next;
                });
                showToast(
                  `${label} confirmed ${targetState ? 'ON' : 'OFF'}.`,
                  'success',
                  2500,
                  'Hardware Confirmed'
                );
                return;
              }
              if (updatedDev.status !== 'ONLINE') {
                setPendingChannels(prev => {
                  const next = { ...prev };
                  delete next[pendingKey];
                  return next;
                });
                showToast(
                  `${updatedDev.name} went offline before confirming ${label}.`,
                  'warning',
                  3500,
                  'Device Offline'
                );
                return;
              }
            }
          } catch {
            // Keep polling up to MAX_ATTEMPTS on transient errors
          } finally {
            inFlightPollRef.current = false;
          }
        }

        if (attempts >= MAX_ATTEMPTS) {
          if (isMountedRef.current && pollToken === activePollTokenRef.current) {
            setPendingChannels(prev => {
              const next = { ...prev };
              delete next[pendingKey];
              return next;
            });
            showToast(
              `Hardware confirmation timed out for ${label}. Pull to refresh for latest state.`,
              'warning',
              3500,
              'Confirmation Pending'
            );
          }
          return;
        }

        pollTimerRef.current = setTimeout(step, INTERVAL_MS);
      };

      pollTimerRef.current = setTimeout(step, INTERVAL_MS);
    },
    [clearPollTimer, showToast]
  );

  const handleEditRoom = () => {
    if (!room) return;
    navigation.navigate('AddRoom', {
      roomId: room.id,
      initialName: room.name,
      initialRoomNumber: room.roomNumber,
    });
  };

  const handleDeleteRoom = () => {
    if (!room || deleting) return;
    const hasAssignedController = room.connectedDeviceIds.length > 0 || devices.length > 0;

    if (hasAssignedController) {
      showDialog({
        type: 'warning',
        title: 'Cannot Delete Room',
        message: `Room "${room.name}" (${room.roomNumber}) has an assigned controller. To protect your equipment, please unassign or decommission the controller before deleting the room.`,
        actions: [{ text: 'Understood', style: 'default' }],
      });
      return;
    }

    showDialog({
      type: 'error',
      title: 'Delete Room',
      message: `Are you sure you want to delete room "${room.name}" (${room.roomNumber})? Historical energy and telemetry records are preserved.`,
      actions: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await liveApi.deleteRoom(room.id);
              showToast(`Room "${room.name}" deleted successfully.`, 'success', 3000);
              navigation.goBack();
            } catch (err: any) {
              const msg = err.data?.detail || err.message || 'Failed to delete room.';
              showToast(msg, 'error', 3500);
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    });
  };

  const handleToggleChannel = async (deviceId: string, channelId: number) => {
    const targetDev = devices.find(d => d.id === deviceId);
    if (!targetDev) return;

    const pendingKey = `${deviceId}:${channelId}`;
    if (pendingChannels[pendingKey]) return;

    if (targetDev.status !== 'ONLINE') {
      showToast('Cannot send control commands to an offline device.', 'warning', 3500, 'Device Offline');
      return;
    }
    const ch = targetDev.channels.find(c => c.channelId === channelId);
    if (!ch) return;
    if (ch.safetyLocked) {
      showToast(`"${ch.label}" is safety-locked to protect equipment.`, 'warning', 3500, 'Action Blocked');
      return;
    }
    if (!ch.isControllable) {
      showToast(`"${ch.label}" is not remotely controllable.`, 'warning', 3000, 'Not Controllable');
      return;
    }

    const desiredState = !ch.isOn;
    try {
      const cmdResp = await liveApi.toggleDeviceChannel(deviceId, channelId, desiredState);
      if (!isMountedRef.current) return;
      setPendingChannels(prev => ({
        ...prev,
        [pendingKey]: { commandId: cmdResp.command_id, targetState: desiredState },
      }));
      showToast(
        `Command queued for ${ch.label}. Awaiting hardware confirmation...`,
        'info',
        2500,
        'Command Queued'
      );
      startBoundedAckPoll(deviceId, channelId, ch.label, desiredState);
    } catch (err: any) {
      showToast(
        err?.message || `Unable to dispatch command for ${ch.label}.`,
        'error',
        3500,
        'Control Error'
      );
    }
  };

  const renderApplianceIcon = (label: string, isOn: boolean) => {
    const lower = label.toLowerCase();
    const color = isOn ? PRIMARY_GREEN : Colors.textMuted;
    if (lower.includes('light') || lower.includes('lamp')) {
      return <Lightbulb size={IconSizes.card} color={color} strokeWidth={IconStroke.regular} />;
    }
    if (lower.includes('fan')) {
      return <Fan size={IconSizes.card} color={color} strokeWidth={IconStroke.regular} />;
    }
    return <Power size={IconSizes.card} color={color} strokeWidth={IconStroke.regular} />;
  };

  if (loading) {
    return (
      <AppScreenContainer applyTopInset applyBottomInset backgroundColor={Colors.background}>
        <AppHeader title="Room Details" onBack={() => navigation.goBack()} />
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
          <Skeleton width="100%" height={140} borderRadius={18} style={{ marginBottom: Spacing.md }} />
          <Skeleton width="100%" height={120} borderRadius={18} style={{ marginBottom: Spacing.md }} />
          <Skeleton width="100%" height={90} borderRadius={18} />
        </ScrollView>
      </AppScreenContainer>
    );
  }

  if (errorMsg || !room) {
    return (
      <AppScreenContainer applyTopInset applyBottomInset backgroundColor={Colors.background}>
        <AppHeader title="Room Details" onBack={() => navigation.goBack()} />
        <View style={styles.errorCenter}>
          <Text style={styles.errorTitle}>
            {errorMsg ? 'Unable to Load Room' : 'Room Not Found'}
          </Text>
          <Text style={styles.emptyText}>
            {errorMsg || 'This room is unavailable or has been removed.'}
          </Text>
          <Button title="Retry" onPress={() => fetchDetails()} style={{ marginTop: Spacing.md }} />
        </View>
      </AppScreenContainer>
    );
  }

  const anyDeviceOnline = devices.some(d => d.status === 'ONLINE');
  const deviceConnLabel =
    devices.length === 0
      ? 'No Device'
      : anyDeviceOnline
      ? 'Device Online'
      : 'Device Offline';

  const currentPowerDisplay =
    room.electrical.livePowerWatts !== null
      ? `${room.electrical.livePowerWatts} W`
      : 'Not available';

  const todayEnergyDisplay =
    energyHistory.length > 0 || room.electrical.todayEnergyKwh > 0
      ? `${room.electrical.todayEnergyKwh.toFixed(2)} kWh`
      : 'Not available';

  const activeLoadsDisplay =
    anyDeviceOnline
      ? `${room.electrical.activeApplianceCount} On`
      : devices.length > 0
      ? 'Not available'
      : '0 On';

  const headerRightAction = (
    <View style={styles.headerActions}>
      <TouchableOpacity
        style={styles.headerBtn}
        onPress={handleEditRoom}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Edit room"
      >
        <Edit3 size={IconSizes.card} color={Colors.heroNavy} strokeWidth={IconStroke.regular} />
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.headerBtn, styles.headerBtnDanger]}
        onPress={handleDeleteRoom}
        activeOpacity={0.7}
        disabled={deleting}
        accessibilityRole="button"
        accessibilityLabel="Delete room"
      >
        <Trash2 size={IconSizes.card} color={Colors.danger} strokeWidth={IconStroke.regular} />
      </TouchableOpacity>
    </View>
  );

  return (
    <AppScreenContainer applyTopInset applyBottomInset backgroundColor={Colors.background}>
      <AppHeader
        title={room.name}
        subtitle={`${room.roomNumber} • ${deviceConnLabel}`}
        onBack={() => navigation.goBack()}
        rightAction={headerRightAction}
      />

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchDetails(true)}
            colors={[PRIMARY_GREEN]}
            tintColor={PRIMARY_GREEN}
          />
        }
      >
        {/* 1. Energy & Status Overview Card */}
        <View style={styles.overviewCard}>
          <View style={styles.overviewTop}>
            <View style={{ flex: 1, marginRight: Spacing.sm }}>
              <Text style={styles.roomTitle}>{room.name}</Text>
              <Text style={styles.roomSub}>Identifier: {room.roomNumber}</Text>
            </View>
            <View
              style={[
                styles.connPill,
                anyDeviceOnline
                  ? styles.connOnline
                  : devices.length > 0
                  ? styles.connOffline
                  : styles.connNone,
              ]}
            >
              {anyDeviceOnline ? (
                <Wifi size={IconSizes.support} color={PRIMARY_GREEN} strokeWidth={IconStroke.regular} />
              ) : (
                <WifiOff size={IconSizes.support} color={devices.length > 0 ? Colors.danger : Colors.textMuted} strokeWidth={IconStroke.regular} />
              )}
              <Text
                style={[
                  styles.connPillText,
                  {
                    color: anyDeviceOnline
                      ? PRIMARY_GREEN
                      : devices.length > 0
                      ? Colors.danger
                      : Colors.textMuted,
                  },
                ]}
              >
                {deviceConnLabel}
              </Text>
            </View>
          </View>

          <View style={styles.energyRow}>
            <View style={styles.energyMetric}>
              <Text style={styles.statLabel}>CURRENT POWER</Text>
              <View style={styles.statValueRow}>
                <Zap size={IconSizes.support} color={anyDeviceOnline ? PRIMARY_GREEN : Colors.textSubtle} strokeWidth={IconStroke.regular} />
                <Text
                  style={[
                    styles.statValue,
                    currentPowerDisplay === 'Not available' && styles.statMuted,
                  ]}
                >
                  {currentPowerDisplay}
                </Text>
              </View>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.energyMetric}>
              <Text style={styles.statLabel}>TODAY'S ENERGY</Text>
              <Text
                style={[
                  styles.statValue,
                  todayEnergyDisplay === 'Not available' && styles.statMuted,
                ]}
              >
                {todayEnergyDisplay}
              </Text>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.energyMetric}>
              <Text style={styles.statLabel}>ACTIVE LOADS</Text>
              <Text
                style={[
                  styles.statValue,
                  activeLoadsDisplay === 'Not available' && styles.statMuted,
                ]}
              >
                {activeLoadsDisplay}
              </Text>
            </View>
          </View>
        </View>

        {/* 3. Appliance Controls (Light, Fan, etc.) */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Appliance Controls</Text>
          {devices.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Text style={styles.emptyText}>No controller assigned to this room.</Text>
            </Card>
          ) : (
            devices.map(dev => {
              const isDevOnline = dev.status === 'ONLINE';
              return (
                <View key={dev.id} style={styles.deviceCard}>
                  <TouchableOpacity
                    style={styles.deviceHeader}
                    activeOpacity={0.75}
                    onPress={() =>
                      navigation.navigate('DeviceDetails', {
                        deviceId: dev.id,
                        deviceName: dev.name,
                      })
                    }
                  >
                    <View style={styles.deviceTitleRow}>
                      <View
                        style={[
                          styles.deviceDot,
                          { backgroundColor: isDevOnline ? PRIMARY_GREEN : Colors.danger },
                        ]}
                      />
                      <View>
                        <Text style={styles.deviceName}>{dev.name}</Text>
                        <Text style={styles.deviceHardware}>{dev.hardwareId}</Text>
                      </View>
                    </View>
                    <View style={styles.deviceRightMeta}>
                      <Text
                        style={[
                          styles.statusText,
                          { color: isDevOnline ? PRIMARY_GREEN : Colors.danger },
                        ]}
                      >
                        {dev.status}
                      </Text>
                      <ChevronRight size={IconSizes.status} color={Colors.textSubtle} strokeWidth={IconStroke.regular} />
                    </View>
                  </TouchableOpacity>

                  {!isDevOnline && (
                    <View style={styles.offlineBanner}>
                      <WifiOff size={IconSizes.support} color={Colors.danger} strokeWidth={IconStroke.regular} />
                      <Text style={styles.offlineBannerText}>
                        Device offline — controls unavailable.
                      </Text>
                    </View>
                  )}

                  {dev.channels.length === 0 ? (
                    <Text style={styles.emptyText}>No relay channels configured on this device.</Text>
                  ) : (
                    dev.channels.map(ch => {
                      const pendingKey = `${dev.id}:${ch.channelId}`;
                      const pending = pendingChannels[pendingKey];
                      const switchDisabled =
                        !isDevOnline ||
                        ch.safetyLocked ||
                        !ch.isControllable ||
                        Boolean(pending);

                      return (
                        <View key={ch.channelId} style={styles.applianceRow}>
                          <View style={styles.applianceIconWrap}>
                            {renderApplianceIcon(ch.label, ch.isOn)}
                          </View>
                          <View style={styles.channelInfo}>
                            <View style={styles.channelTitleRow}>
                              <Text style={styles.channelLabel}>{ch.label}</Text>
                              <Text style={styles.channelIndexTag}>CH {ch.channelId}</Text>
                              {ch.safetyLocked && (
                                <View style={styles.lockedTag}>
                                  <ShieldAlert size={IconSizes.support} color={Colors.warning} strokeWidth={IconStroke.regular} />
                                  <Text style={styles.lockedTagText}>Locked</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.channelSub}>
                              {pending
                                ? `Awaiting hardware ACK (${pending.targetState ? 'ON' : 'OFF'})...`
                                : ch.safetyLocked
                                ? 'Safety-locked'
                                : !isDevOnline
                                ? `Last reported: ${ch.isOn ? 'ON' : 'OFF'} (Device offline)`
                                : ch.isOn
                                ? 'Currently ON'
                                : 'Currently OFF'}
                            </Text>
                          </View>
                          <Switch
                            value={ch.isOn}
                            onValueChange={() => handleToggleChannel(dev.id, ch.channelId)}
                            disabled={switchDisabled}
                            trackColor={{ false: Colors.border, true: Colors.primaryLight }}
                            thumbColor={ch.isOn && isDevOnline ? PRIMARY_GREEN : Colors.textSubtle}
                          />
                        </View>
                      );
                    })
                  )}
                </View>
              );
            })
          )}
        </View>

        {/* Sensor Readings & AI Telemetry Intelligence (Actual Backend Data Only) */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Telemetry Intelligence</Text>
          {telemetryError ? (
            <View style={[styles.compactCard, { marginBottom: Spacing.sm }]}>
              <Text style={styles.historyEmptyText}>{telemetryError}</Text>
              <Button title="Retry Telemetry" onPress={() => fetchDetails(true)} style={{ marginTop: Spacing.xs }} />
            </View>
          ) : null}

          {(() => {
            const telRoom = telemetryIntel?.rooms?.[0] ?? null;
            const telSensors = telRoom ? telRoom.sensors : [];
            const labelMap: Record<string, string> = {
              PIR_MOTION: 'Motion',
              TEMPERATURE: 'Temperature',
              HUMIDITY: 'Humidity',
              AMBIENT_LIGHT: 'Ambient Light',
              SOUND_ACOUSTIC: 'Acoustic Level',
              CURRENT_POWER: 'Power Sensor',
            };
            const elec = telRoom?.electrical;

            return (
              <View style={styles.compactCard}>
                {/* Electrical Telemetry */}
                {elec ? (
                  <View style={[styles.historyRow, styles.historyBorder]}>
                    <View>
                      <Text style={styles.historyDate}>Voltage / Current</Text>
                      <Text style={styles.historySub}>
                        {elec.is_stale ? 'Stale reading' : 'Live electrical'}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.historyKwh}>
                        {elec.voltage_volts !== null ? `${elec.voltage_volts.toFixed(1)} V` : 'Not available'}
                        {' · '}
                        {elec.current_amps !== null ? `${elec.current_amps.toFixed(2)} A` : 'Not available'}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {/* Configured Sensors */}
                {telSensors.length === 0 && sensors.length === 0 ? (
                  <View style={styles.historyEmptyRow}>
                    <Activity size={IconSizes.status} color={Colors.textSubtle} strokeWidth={IconStroke.regular} />
                    <Text style={styles.historyEmptyText}>No sensors connected</Text>
                  </View>
                ) : telSensors.length > 0 ? (
                  telSensors.map((s, index) => {
                    const statusLabel = s.status === 'INACTIVE' ? 'OFFLINE' : s.status;
                    const readingText =
                      s.latest_value !== null ? `${s.latest_value} ${s.unit}`.trim() : 'Not available';
                    const badgeColor =
                      s.status === 'HEALTHY'
                        ? PRIMARY_GREEN
                        : s.status === 'ABNORMAL' || s.status === 'STALE'
                        ? Colors.warning
                        : Colors.textMuted;

                    return (
                      <View
                        key={s.sensor_id}
                        style={[
                          styles.historyRow,
                          index < telSensors.length - 1 && styles.historyBorder,
                        ]}
                      >
                        <View style={{ flex: 1, marginRight: Spacing.sm }}>
                          <Text style={styles.historyDate}>{labelMap[s.sensor_type] || s.sensor_type}</Text>
                          <Text style={[styles.historySub, { color: badgeColor }]}>
                            {statusLabel}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.historyKwh,
                            s.latest_value === null && { color: Colors.textMuted, fontWeight: Typography.weights.medium },
                          ]}
                        >
                          {readingText}
                        </Text>
                      </View>
                    );
                  })
                ) : (
                  sensors.map((sensor, index) => {
                    const readingText = sensor.latest_reading
                      ? `${sensor.latest_reading.value} ${sensor.unit_of_measurement}`.trim()
                      : 'Not available';
                    return (
                      <View
                        key={sensor.id}
                        style={[
                          styles.historyRow,
                          index < sensors.length - 1 && styles.historyBorder,
                        ]}
                      >
                        <Text style={styles.historyDate}>{labelMap[sensor.sensor_type] || sensor.sensor_type}</Text>
                        <Text
                          style={[
                            styles.historyKwh,
                            !sensor.latest_reading && { color: Colors.textMuted, fontWeight: Typography.weights.medium },
                          ]}
                        >
                          {readingText}
                        </Text>
                      </View>
                    );
                  })
                )}

                {/* Compact Sensor Availability */}
                {telRoom && telRoom.missing_sensor_types.length > 0 ? (
                  <View style={[styles.missingBox, { marginTop: Spacing.xs }]}>
                    <Text style={styles.missingText}>
                      Not configured:{' '}
                      {telRoom.missing_sensor_types.map(t => labelMap[t] || t).join(', ')}
                    </Text>
                  </View>
                ) : null}

                {/* Collapsible Technical Details */}
                {(elec || telSensors.some(s => s.attention_reason) || (telemetryIntel && telemetryIntel.insights.length > 0)) ? (
                  <View style={[styles.missingBox, { marginTop: Spacing.xs }]}>
                    <TouchableOpacity
                      testID="technical-details-toggle"
                      style={styles.techToggleRow}
                      onPress={() => setShowTechDetails(prev => !prev)}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.techToggleText}>Technical Details</Text>
                      <Text style={styles.techToggleAction}>{showTechDetails ? 'Hide' : 'Show'}</Text>
                    </TouchableOpacity>
                    {showTechDetails ? (
                      <View style={{ marginTop: Spacing.xs }}>
                        {elec ? (
                          <Text style={styles.insightLine}>
                            Source: {elec.source} · V: {elec.voltage_status} · I: {elec.current_status}
                            {elec.is_stale ? ' · STALE' : ''}
                          </Text>
                        ) : null}
                        {telSensors
                          .filter(s => Boolean(s.attention_reason))
                          .map(s => (
                            <Text key={`diag-${s.sensor_id}`} style={styles.insightLine}>
                              {labelMap[s.sensor_type] || s.sensor_type}: {s.attention_reason}
                            </Text>
                          ))}
                        {telemetryIntel?.insights.map((ins, i) => (
                          <Text key={`${ins.target}-${i}`} style={styles.insightLine}>
                            [{ins.severity}] {ins.target}: {ins.reason}
                          </Text>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })()}
        </View>

        {/* 4. Occupancy Monitoring (Actual Room / Sensor Data Only) */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Occupancy Monitoring</Text>
          <View style={styles.compactCard}>
            <View style={styles.occupancyRow}>
              <View style={styles.occupancyLeft}>
                <View style={styles.occupancyIcon}>
                  <Activity size={IconSizes.status} color={Colors.heroNavy} strokeWidth={IconStroke.regular} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.occupancyLabel}>Occupancy State</Text>
                  <Text style={styles.occupancySub}>
                    {room.hasOccupancySensor
                      ? `Updated ${formatDateTime(room.occupancy.lastStateChange)}`
                      : 'No occupancy sensor connected'}
                  </Text>
                </View>
              </View>
              {room.hasOccupancySensor ? (
                <OccupancyBadge state={room.occupancy.state} />
              ) : (
                <Text style={styles.unavailableTag}>Not available</Text>
              )}
            </View>
          </View>
        </View>

        {/* 5. Energy History (Existing Historical API Data) */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Energy History</Text>
          <View style={styles.compactCard}>
            {energyHistory.length === 0 ? (
              <View style={styles.historyEmptyRow}>
                <Calendar size={IconSizes.status} color={Colors.textSubtle} strokeWidth={IconStroke.regular} />
                <Text style={styles.historyEmptyText}>Not available — no energy history yet</Text>
              </View>
            ) : (
              energyHistory.map((item, index) => (
                <View
                  key={item.id}
                  style={[
                    styles.historyRow,
                    index < energyHistory.length - 1 && styles.historyBorder,
                  ]}
                >
                  <Text style={styles.historyDate}>{item.date}</Text>
                  <Text style={styles.historySub}>Peak {item.peak_power_watts} W</Text>
                  <Text style={styles.historyKwh}>{item.total_kwh.toFixed(2)} kWh</Text>
                </View>
              ))
            )}
          </View>
        </View>
      </ScrollView>
    </AppScreenContainer>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: Spacing.base,
    paddingBottom: Spacing.xxl,
    gap: Spacing.md,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBtnDanger: {
    backgroundColor: Colors.dangerLight,
    borderColor: '#FADBD8',
  },
  errorCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  errorTitle: {
    fontSize: Typography.sizes.md,
    fontWeight: Typography.weights.bold,
    color: Colors.heroNavy,
    marginBottom: 4,
  },
  overviewCard: {
    backgroundColor: Colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.base,
    gap: Spacing.md,
  },
  overviewTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  roomTitle: {
    fontSize: Typography.sizes.lg,
    fontWeight: Typography.weights.bold,
    color: Colors.heroNavy,
  },
  roomSub: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },
  connPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  connOnline: {
    backgroundColor: '#E6F4EA',
  },
  connOffline: {
    backgroundColor: '#FDEDEC',
  },
  connNone: {
    backgroundColor: Colors.surfaceSubtle,
  },
  connPillText: {
    fontSize: Typography.sizes.xxs,
    fontWeight: Typography.weights.semibold,
  },
  energyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  energyMetric: {
    flex: 1,
  },
  statLabel: {
    fontSize: Typography.sizes.tabLabel,
    fontWeight: Typography.weights.semibold,
    color: Colors.textSubtle,
    letterSpacing: 0.4,
    marginBottom: 3,
  },
  statValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statValue: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.bold,
    color: Colors.heroNavy,
  },
  statMuted: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.medium,
    color: Colors.textMuted,
  },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: Colors.border,
    marginHorizontal: Spacing.sm,
  },
  section: {
    gap: Spacing.xs,
  },
  sectionTitle: {
    fontSize: Typography.sizes.base,
    fontWeight: Typography.weights.bold,
    color: Colors.heroNavy,
  },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
  },
  alertCrit: {
    borderColor: '#FADBD8',
  },
  alertLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: Spacing.sm,
  },
  alertDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  alertTextWrap: {
    flex: 1,
  },
  alertTitle: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.semibold,
    color: Colors.heroNavy,
  },
  alertMeta: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
  },
  deviceCard: {
    backgroundColor: Colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.base,
    gap: Spacing.sm,
  },
  deviceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  deviceTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  deviceDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  deviceName: {
    fontSize: Typography.sizes.base,
    fontWeight: Typography.weights.bold,
    color: Colors.heroNavy,
  },
  deviceHardware: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
  },
  deviceRightMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusText: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.bold,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FDEDEC',
    borderRadius: 12,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
  },
  offlineBannerText: {
    flex: 1,
    fontSize: Typography.sizes.xs,
    color: Colors.danger,
  },
  applianceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    gap: Spacing.sm,
  },
  applianceIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  channelInfo: {
    flex: 1,
  },
  channelTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  channelLabel: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.bold,
    color: Colors.heroNavy,
  },
  channelIndexTag: {
    fontSize: Typography.sizes.tabLabel,
    fontWeight: Typography.weights.semibold,
    color: Colors.textMuted,
    backgroundColor: Colors.surfaceSubtle,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  lockedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Colors.warningLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  lockedTagText: {
    fontSize: Typography.sizes.tabLabel,
    fontWeight: Typography.weights.semibold,
    color: Colors.warning,
  },
  channelSub: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },
  compactCard: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
  },
  unavailableTag: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.medium,
    color: Colors.textMuted,
    backgroundColor: Colors.surfaceSubtle,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  historyEmptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  historyEmptyText: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
  },
  occupancyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  occupancyLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  occupancyIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#EBF3FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  occupancyLabel: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.semibold,
    color: Colors.heroNavy,
  },
  occupancySub: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },
  historyEmpty: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: Spacing.sm,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
  },
  historyBorder: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  historyDate: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.semibold,
    color: Colors.heroNavy,
  },
  historySub: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
  },
  historyKwh: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.bold,
    color: PRIMARY_GREEN,
  },
  emptyCard: {
    padding: Spacing.base,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: Typography.sizes.sm,
    color: Colors.textMuted,
    textAlign: 'center',
  },
  missingBox: {
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: Spacing.xs,
  },
  missingText: {
    fontSize: Typography.sizes.xxs,
    color: Colors.textMuted,
  },
  insightLine: {
    fontSize: Typography.sizes.xxs,
    color: Colors.navy,
    marginTop: 2,
  },
  techToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  techToggleText: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.semibold,
    color: Colors.navy,
  },
  techToggleAction: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.semibold,
    color: Colors.primary,
  },
});
