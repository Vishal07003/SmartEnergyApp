import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Switch,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Thermometer, Droplets, Sun, ChevronRight, Edit3, Trash2 } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { Colors, Typography, Spacing, BorderRadius } from '../../constants/theme';
import { AppScreenContainer, OccupancyBadge, Card, Skeleton, AppHeader, useToast, useDialog } from '../../components/common';
import { liveApi } from '../../services/api';
import { Room, IoTDevice, AIAlert } from '../../types';
import { formatDateTime } from '../../utils/date';

type Props = NativeStackScreenProps<RootStackParamList, 'RoomDetails'>;

export const RoomDetailsScreen: React.FC<Props> = ({ route, navigation }) => {
  const { roomId } = route.params;
  const { showToast } = useToast();
  const { showDialog } = useDialog();

  const [room, setRoom] = useState<Room | null>(null);
  const [devices, setDevices] = useState<IoTDevice[]>([]);
  const [alerts, setAlerts] = useState<AIAlert[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [deleting, setDeleting] = useState<boolean>(false);

  const fetchDetails = useCallback(async () => {
    try {
      const [foundRoom, allDevices, allAlerts] = await Promise.all([
        liveApi.getRoomById(roomId),
        liveApi.getDevices(),
        liveApi.getAlerts(),
      ]);
      if (foundRoom) {
        setRoom(foundRoom);
        setDevices(allDevices.filter(d => foundRoom.connectedDeviceIds.includes(d.id)));
        setAlerts(allAlerts.filter(a => a.roomId === roomId && !a.isAcknowledged));
      }
    } catch {
      // Handled via fallback
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      fetchDetails();
    });
    fetchDetails();
    return unsubscribe;
  }, [navigation, fetchDetails]);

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

    // Safety check: is a controller/device assigned?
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
      message: `Are you sure you want to delete room "${room.name}" (${room.roomNumber})? This operation will remove the room configuration while preserving historical energy and telemetry records.`,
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
    if (!targetDev || targetDev.status !== 'ONLINE') {
      return;
    }
    const ch = targetDev.channels.find(c => c.channelId === channelId);
    if (!ch || ch.safetyLocked) return;

    try {
      await liveApi.toggleDeviceChannel(deviceId, channelId, !ch.isOn);
      // Refresh devices after command dispatch
      const updatedDevices = await liveApi.getDevices();
      setDevices(updatedDevices.filter(d => (room?.connectedDeviceIds || []).includes(d.id)));
    } catch {
      // Retain existing state on failure
    }
  };

  if (loading || !room) {
    return (
      <AppScreenContainer applyTopInset applyBottomInset backgroundColor={Colors.background}>
        <AppHeader
          title="Room Details"
          onBack={() => navigation.goBack()}
        />
        <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* Room Status Card Skeleton */}
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: Spacing.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
              <View>
                <Skeleton width={160} height={22} borderRadius={4} style={{ marginBottom: 6 }} />
                <Skeleton width={100} height={14} borderRadius={4} />
              </View>
              <Skeleton width={80} height={26} borderRadius={13} />
            </View>
            <Skeleton width="100%" height={50} borderRadius={10} />
          </View>
        </ScrollView>
      </AppScreenContainer>
    );
  }

  const headerRightAction = (
    <View style={styles.headerActions}>
      <TouchableOpacity
        style={styles.headerBtn}
        onPress={handleEditRoom}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Edit room"
      >
        <Edit3 size={18} color={Colors.navy} />
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.headerBtn, styles.headerBtnDanger]}
        onPress={handleDeleteRoom}
        activeOpacity={0.7}
        disabled={deleting}
        accessibilityRole="button"
        accessibilityLabel="Delete room"
      >
        <Trash2 size={18} color={Colors.danger} />
      </TouchableOpacity>
    </View>
  );

  return (
    <AppScreenContainer applyTopInset applyBottomInset backgroundColor={Colors.background}>
      <AppHeader
        title={room.name}
        subtitle={`Room ${room.roomNumber}`}
        onBack={() => navigation.goBack()}
        rightAction={headerRightAction}
      />
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Room Status Card */}
        <View style={styles.statusCard}>
          <View style={styles.statusHeader}>
            <View>
              <Text style={styles.roomTitle}>{room.name}</Text>
              <Text style={styles.roomSubtitle}>Room {room.roomNumber}</Text>
            </View>
            <OccupancyBadge state={room.occupancy.state} />
          </View>

          <View style={styles.energyRow}>
            <View>
              <Text style={styles.statLabel}>LIVE DEMAND</Text>
              <Text style={styles.statValue}>{room.electrical.livePowerWatts} W</Text>
            </View>
            <View style={styles.statDivider} />
            <View>
              <Text style={styles.statLabel}>TODAY</Text>
              <Text style={styles.statValue}>{room.electrical.todayEnergyKwh.toFixed(1)} kWh</Text>
            </View>
            <View style={styles.statDivider} />
            <View>
              <Text style={styles.statLabel}>LOADS</Text>
              <Text style={styles.statValue}>{room.electrical.activeApplianceCount} On</Text>
            </View>
          </View>
        </View>

        {/* 2. Important Alerts */}
        {alerts.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Alerts ({alerts.length})</Text>
            {alerts.map(alert => (
              <TouchableOpacity
                key={alert.id}
                style={[styles.alertCard, alert.severity === 'CRITICAL' && styles.alertCrit]}
                activeOpacity={0.8}
                onPress={() => navigation.navigate('AlertDetails', { alertId: alert.id, alertTitle: alert.title })}
              >
                <View style={styles.alertLeft}>
                  <View
                    style={[
                      styles.alertDot,
                      { backgroundColor: alert.severity === 'CRITICAL' ? Colors.danger : Colors.warning },
                    ]}
                  />
                  <View style={styles.alertTextWrap}>
                    <Text style={styles.alertTitle} numberOfLines={1}>{alert.title}</Text>
                    <Text style={styles.alertMeta}>{formatDateTime(alert.timestamp)}</Text>
                  </View>
                </View>
                <ChevronRight size={16} color={Colors.textSubtle} />
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* 3. Sensor Overview */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Sensors</Text>
          <View style={styles.sensorGrid}>
            <View style={styles.sensorCard}>
              <Thermometer size={18} color={Colors.primary} />
              <Text style={styles.sensorValue}>
                {room.sensors.temperature != null ? `${room.sensors.temperature}°C` : '--'}
              </Text>
              <Text style={styles.sensorLabel}>Temperature</Text>
            </View>
            <View style={styles.sensorCard}>
              <Droplets size={18} color="#0284C7" />
              <Text style={styles.sensorValue}>
                {room.sensors.humidity != null ? `${room.sensors.humidity}%` : '--'}
              </Text>
              <Text style={styles.sensorLabel}>Humidity</Text>
            </View>
            <View style={styles.sensorCard}>
              <Sun size={18} color={Colors.warning} />
              <Text style={styles.sensorValue}>
                {room.sensors.ambientLight != null ? `${room.sensors.ambientLight} lx` : '--'}
              </Text>
              <Text style={styles.sensorLabel}>Light</Text>
            </View>
          </View>
        </View>

        {/* 4. Connected Devices / Relays */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Connected Controller & Relays ({devices.length})</Text>
          {devices.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Text style={styles.emptyText}>No controller assigned to this room.</Text>
            </Card>
          ) : (
            devices.map(dev => (
              <View key={dev.id} style={styles.deviceCard}>
                <View style={styles.deviceHeader}>
                  <View style={styles.deviceTitleRow}>
                    <View
                      style={[
                        styles.deviceDot,
                        { backgroundColor: dev.status === 'ONLINE' ? Colors.primary : Colors.textMuted },
                      ]}
                    />
                    <Text style={styles.deviceName}>{dev.name}</Text>
                  </View>
                  <Text style={[styles.statusText, { color: dev.status === 'ONLINE' ? Colors.primary : Colors.textMuted }]}>
                    {dev.status}
                  </Text>
                </View>

                {dev.channels.map(ch => (
                  <View key={ch.channelId} style={styles.channelRow}>
                    <View style={styles.channelInfo}>
                      <Text style={styles.channelLabel}>{ch.label}</Text>
                      <Text style={styles.channelSub}>{ch.powerWatts} W</Text>
                    </View>
                    <Switch
                      value={ch.isOn}
                      onValueChange={() => handleToggleChannel(dev.id, ch.channelId)}
                      disabled={dev.status !== 'ONLINE' || ch.safetyLocked}
                      trackColor={{ false: Colors.border, true: Colors.primaryLight }}
                      thumbColor={ch.isOn ? Colors.primary : Colors.textSubtle}
                    />
                  </View>
                ))}
              </View>
            ))
          )}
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
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBtnDanger: {
    backgroundColor: '#FEE2E2',
  },
  statusCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.base,
    marginBottom: Spacing.base,
  },
  statusHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  roomTitle: {
    fontSize: Typography.sizes.lg,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
  },
  roomSubtitle: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },
  energyRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
  statLabel: {
    fontSize: Typography.sizes.xxs,
    fontWeight: Typography.weights.semibold,
    color: Colors.textMuted,
    textAlign: 'center',
  },
  statValue: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
    textAlign: 'center',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: Colors.borderLight,
  },
  section: {
    marginBottom: Spacing.base,
  },
  sectionTitle: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
    marginBottom: Spacing.sm,
  },
  alertCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    marginBottom: Spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  alertCrit: {
    borderColor: Colors.danger,
    backgroundColor: '#FEF2F2',
  },
  alertLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  alertDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: Spacing.sm,
  },
  alertTextWrap: {
    flex: 1,
    marginRight: Spacing.sm,
  },
  alertTitle: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.semibold,
    color: Colors.navy,
  },
  alertMeta: {
    fontSize: Typography.sizes.xxs,
    color: Colors.textMuted,
    marginTop: 2,
  },
  sensorGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  sensorCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    alignItems: 'center',
  },
  sensorValue: {
    fontSize: Typography.sizes.base,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
    marginVertical: 4,
  },
  sensorLabel: {
    fontSize: Typography.sizes.xxs,
    color: Colors.textMuted,
  },
  deviceCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.base,
    marginBottom: Spacing.sm,
  },
  deviceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
    marginBottom: Spacing.sm,
  },
  deviceTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  deviceDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: Spacing.sm,
  },
  deviceName: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.semibold,
    color: Colors.navy,
  },
  statusText: {
    fontSize: Typography.sizes.xxs,
    fontWeight: Typography.weights.semibold,
  },
  channelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  },
  channelInfo: {
    flex: 1,
  },
  channelLabel: {
    fontSize: Typography.sizes.sm,
    color: Colors.textMain,
    fontWeight: Typography.weights.medium,
  },
  channelSub: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 1,
  },
  emptyCard: {
    padding: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
  },
});
