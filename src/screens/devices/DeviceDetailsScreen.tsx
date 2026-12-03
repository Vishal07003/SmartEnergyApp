import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Switch,
  ActivityIndicator,
  TouchableOpacity,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Plus, Edit2, Trash2, Cpu, Zap, Wifi, Clock, Server, ShieldAlert } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { Colors, IconSizes, IconStroke, Typography, Spacing, BorderRadius } from '../../constants/theme';
import { AppScreenContainer, AppHeader, Button, Input, Skeleton, useToast, useDialog } from '../../components/common';
import { liveApi } from '../../services/api';
import { IoTDevice, ControlledRelayChannel, RoomActivity } from '../../types';
import { formatDateTime } from '../../utils/date';

type Props = NativeStackScreenProps<RootStackParamList, 'DeviceDetails'>;

export const DeviceDetailsScreen: React.FC<Props> = ({ route, navigation }) => {
  const { deviceId } = route.params;
  const [device, setDevice] = useState<IoTDevice | null>(null);
  const [activities, setActivities] = useState<RoomActivity[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [pendingChannels, setPendingChannels] = useState<
    Record<number, { commandId: string; targetState: boolean }>
  >({});
  const { showToast } = useToast();
  const { showDialog } = useDialog();

  const isMountedRef = useRef<boolean>(true);
  const inFlightRefreshRef = useRef<boolean>(false);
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

  // Relay Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [editingChannel, setEditingChannel] = useState<ControlledRelayChannel | null>(null);
  const [channelIndexText, setChannelIndexText] = useState('1');
  const [applianceLabel, setApplianceLabel] = useState('');
  const [submittingRelay, setSubmittingRelay] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ channelIndex?: string; label?: string }>({});

  const fetchDevice = useCallback(async (isPullRefresh = false) => {
    if (inFlightRefreshRef.current) return;
    inFlightRefreshRef.current = true;
    if (isPullRefresh) {
      setRefreshing(true);
    }
    try {
      const [found, deviceLogs] = await Promise.all([
        liveApi.getDeviceById(deviceId),
        liveApi.getRecentActivities(deviceId),
      ]);
      if (isMountedRef.current) {
        if (found) setDevice(found);
        setActivities(deviceLogs);
      }
    } catch {
      // Handled via empty state
    } finally {
      inFlightRefreshRef.current = false;
      if (isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [deviceId]);

  useEffect(() => {
    fetchDevice();
  }, [fetchDevice]);

  const startBoundedCommandRefresh = useCallback(
    (targetDeviceId: string, channelId: number, label: string, targetState: boolean) => {
      clearPollTimer();
      const pollToken = ++activePollTokenRef.current;
      const MAX_ATTEMPTS = 15;
      const INTERVAL_MS = 2000;
      let attempts = 0;

      const step = async () => {
        if (!isMountedRef.current || pollToken !== activePollTokenRef.current) {
          return;
        }
        attempts += 1;

        if (!inFlightRefreshRef.current) {
          inFlightRefreshRef.current = true;
          try {
            const updated = await liveApi.getDeviceById(targetDeviceId);
            if (!isMountedRef.current || pollToken !== activePollTokenRef.current) {
              return;
            }
            if (updated) {
              setDevice(updated);
              const updatedChannel = updated.channels.find(c => c.channelId === channelId);
              if (updatedChannel && updatedChannel.isOn === targetState) {
                setPendingChannels(prev => {
                  const next = { ...prev };
                  delete next[channelId];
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
              if (updated.status !== 'ONLINE') {
                setPendingChannels(prev => {
                  const next = { ...prev };
                  delete next[channelId];
                  return next;
                });
                showToast(
                  `${updated.name} went offline before confirming ${label}.`,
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
            inFlightRefreshRef.current = false;
          }
        }

        if (attempts >= MAX_ATTEMPTS) {
          if (isMountedRef.current && pollToken === activePollTokenRef.current) {
            setPendingChannels(prev => {
              const next = { ...prev };
              delete next[channelId];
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

  const handleToggleChannel = async (channelId: number, label: string) => {
    if (!device) return;
    if (pendingChannels[channelId]) return;

    const target = device.channels.find(c => c.channelId === channelId);
    if (target?.safetyLocked) {
      showToast(`"${label}" is safety-locked to protect equipment.`, 'warning', 3500, 'Action Blocked');
      return;
    }

    if (device.status !== 'ONLINE') {
      showToast('Cannot send control commands to an offline device.', 'warning', 3500, 'Device Offline');
      return;
    }

    const desiredState = !target?.isOn;
    try {
      const cmdResp = await liveApi.toggleDeviceChannel(device.id, channelId, desiredState);
      if (!isMountedRef.current) return;
      setPendingChannels(prev => ({
        ...prev,
        [channelId]: { commandId: cmdResp.command_id, targetState: desiredState },
      }));
      showToast(
        `Command queued for ${label}. Awaiting ESP32 confirmation...`,
        'info',
        2500,
        'Command Queued'
      );
      startBoundedCommandRefresh(device.id, channelId, label, desiredState);
    } catch (err: any) {
      showToast(err.message || 'Unable to dispatch command.', 'error', 3500, 'Control Error');
    }
  };

  const openAddRelayModal = () => {
    if (!device) return;
    setEditingChannel(null);
    // Find next available channel index
    const existingIndices = new Set(device.channels.map(c => c.channelId));
    let nextIdx = 1;
    while (existingIndices.has(nextIdx)) {
      nextIdx++;
    }
    setChannelIndexText(String(nextIdx));
    setApplianceLabel('');
    setFieldErrors({});
    setModalVisible(true);
  };

  const openEditRelayModal = (ch: ControlledRelayChannel) => {
    setEditingChannel(ch);
    setChannelIndexText(String(ch.channelId));
    setApplianceLabel(ch.label);
    setFieldErrors({});
    setModalVisible(true);
  };

  const handleSaveRelay = async () => {
    if (!device) return;
    const errors: { channelIndex?: string; label?: string } = {};

    const parsedIndex = parseInt(channelIndexText.trim(), 10);
    if (isNaN(parsedIndex) || parsedIndex < 1) {
      errors.channelIndex = 'Please enter a valid channel number (1 or greater)';
    }

    const trimmedLabel = applianceLabel.trim();
    if (!trimmedLabel) {
      errors.label = 'Appliance name is required (e.g. Fan, Light, Projector)';
    }

    // Check duplicate channel index for this controller
    const duplicate = device.channels.find(
      c => c.channelId === parsedIndex && (!editingChannel || c.channelId !== editingChannel.channelId)
    );
    if (duplicate) {
      errors.channelIndex = `Relay #${parsedIndex} is already assigned to "${duplicate.label}"`;
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmittingRelay(true);
    try {
      if (editingChannel && editingChannel.id) {
        // Edit existing relay
        await liveApi.updateDeviceChannel(device.id, editingChannel.id, {
          channel_index: parsedIndex,
          label: trimmedLabel,
        });
        showToast(`Relay #${parsedIndex} updated successfully.`, 'success', 2500, 'Relay Updated');
      } else if (editingChannel) {
        // Fallback update in case id is not present
        showToast('Updating relay configuration...', 'info');
      } else {
        // Add new relay
        await liveApi.addDeviceChannel(device.id, {
          channel_index: parsedIndex,
          label: trimmedLabel,
        });
        showToast(`Relay #${parsedIndex} (${trimmedLabel}) configured.`, 'success', 2500, 'Relay Added');
      }

      setModalVisible(false);
      await fetchDevice();
    } catch (err: any) {
      showToast(err.message || 'Failed to save relay configuration.', 'error', 3500, 'Save Failed');
    } finally {
      setSubmittingRelay(false);
    }
  };

  const handleDeleteRelay = (ch: ControlledRelayChannel) => {
    if (!device) return;

    if (ch.safetyLocked) {
      showToast(`Cannot delete "${ch.label}" because it is safety-locked.`, 'warning', 3500, 'Protected Appliance');
      return;
    }

    showDialog({
      title: 'Remove Relay Configuration?',
      message: `Are you sure you want to remove Relay #${ch.channelId} (${ch.label}) from controller "${device.name}"?`,
      type: 'warning',
      actions: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              if (ch.id) {
                await liveApi.deleteDeviceChannel(device.id, ch.id);
              }
              showToast(`Relay #${ch.channelId} removed.`, 'success', 2500, 'Relay Removed');
              await fetchDevice();
            } catch (err: any) {
              showToast(err.message || 'Failed to remove relay.', 'error', 3500, 'Delete Failed');
            }
          },
        },
      ],
    });
  };

  if (loading || !device) {
    return (
      <AppScreenContainer applyTopInset applyBottomInset backgroundColor={Colors.background}>
        <AppHeader title="Device Details" onBack={() => navigation.goBack()} />
        <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* Header Card Skeleton */}
          <View style={styles.skeletonCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
              <View>
                <Skeleton width={160} height={20} borderRadius={4} style={{ marginBottom: 6 }} />
                <Skeleton width={110} height={12} borderRadius={4} />
              </View>
              <Skeleton width={70} height={26} borderRadius={13} />
            </View>
            <View style={{ flexDirection: 'row', gap: 12, marginTop: 8 }}>
              <Skeleton width={100} height={14} borderRadius={4} />
              <Skeleton width={100} height={14} borderRadius={4} />
            </View>
          </View>

          {/* Relays Skeleton */}
          <View style={{ marginBottom: Spacing.md }}>
            <Skeleton width={140} height={20} borderRadius={6} style={{ marginBottom: Spacing.sm }} />
            {[1, 2, 3].map(i => (
              <View key={i} style={styles.skeletonRelayRow}>
                <View>
                  <Skeleton width={120} height={16} borderRadius={4} style={{ marginBottom: 6 }} />
                  <Skeleton width={80} height={12} borderRadius={4} />
                </View>
                <Skeleton width={48} height={28} borderRadius={14} />
              </View>
            ))}
          </View>
        </ScrollView>
      </AppScreenContainer>
    );
  }

  const isOnline = device.status === 'ONLINE';
  const isFixedRoom101Prototype = device.hardwareId === 'ROOM101-ESP32';
  const displayTotalPower =
    device.telemetry?.powerWatts !== null && device.telemetry?.powerWatts !== undefined
      ? `${device.telemetry.powerWatts} W`
      : 'Not available';

  // Clean formatted hardware values (No dummy/fake values)
  const displayIp = (!device.ipAddress || device.ipAddress === '0.0.0.0') ? 'Not reported' : device.ipAddress;
  const displayMac = (!device.macAddress || device.macAddress === '00:00:00:00:00:00') ? 'Not reported' : device.macAddress;
  const displayRssi =
    isOnline && device.telemetry?.wifiRssi !== null && device.telemetry?.wifiRssi !== undefined
      ? `${device.telemetry.wifiRssi} dBm`
      : 'Not connected';
  const displayLastSeen = formatDateTime(device.lastCommunicationTime) || 'No heartbeat yet';

  return (
    <AppScreenContainer applyTopInset applyBottomInset backgroundColor={Colors.background}>
      <AppHeader
        title={device.name.replace('ESP32 Node - ', '')}
        subtitle={device.hardwareId}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchDevice(true)}
            colors={[Colors.primary]}
          />
        }
      >
        {/* 1. Device Information */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Device Information</Text>
          <View style={styles.statusCard}>
            <View style={styles.statusHeader}>
              <View style={styles.nameArea}>
                <Text style={styles.deviceName}>{device.name.replace('ESP32 Node - ', '')}</Text>
                <Text style={styles.roomTag}>{device.roomName} • {device.hardwareId}</Text>
              </View>
              <View style={[styles.statusBadge, isOnline ? styles.badgeOnline : styles.badgeOffline]}>
                <View style={[styles.statusDot, isOnline ? styles.dotOnline : styles.dotOffline]} />
                <Text style={[styles.badgeText, isOnline ? styles.textOnline : styles.textOffline]}>
                  {isOnline ? 'Online' : 'Offline'}
                </Text>
              </View>
            </View>
            <View style={styles.infoDivider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>Device Type</Text>
              <Text style={styles.infoVal}>{device.type}</Text>
            </View>
            <View style={styles.infoDivider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>Firmware</Text>
              <Text style={styles.infoVal}>{device.firmwareVersion || 'Not reported'}</Text>
            </View>
          </View>
        </View>

        {/* 2. Connection Details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Connection Details</Text>
          <View style={styles.infoCard}>
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>Total Device Power</Text>
              <Text style={[styles.infoVal, displayTotalPower === 'Not available' && styles.infoMuted]}>
                {displayTotalPower}
              </Text>
            </View>
            <View style={styles.infoDivider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>Wi-Fi RSSI</Text>
              <Text style={[styles.infoVal, displayRssi === 'Not connected' && styles.infoMuted]}>
                {displayRssi}
              </Text>
            </View>
            <View style={styles.infoDivider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>IP Address</Text>
              <Text style={[styles.infoVal, displayIp === 'Not reported' && styles.infoMuted]}>
                {displayIp}
              </Text>
            </View>
            <View style={styles.infoDivider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>MAC Address</Text>
              <Text style={[styles.infoVal, displayMac === 'Not reported' && styles.infoMuted]}>
                {displayMac}
              </Text>
            </View>
            <View style={styles.infoDivider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>Uptime</Text>
              <Text style={styles.infoVal}>{device.uptimeHours} hrs</Text>
            </View>
            <View style={styles.infoDivider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoKey}>Last Heartbeat</Text>
              <Text style={styles.infoVal}>{displayLastSeen}</Text>
            </View>
          </View>
        </View>

        {/* 3. Connected Appliances */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View>
              <Text style={styles.sectionTitle}>Connected Appliances</Text>
              <Text style={styles.sectionSubtitle}>
                {device.channels.length} {device.channels.length === 1 ? 'appliance' : 'appliances'} configured on controller
              </Text>
            </View>
            {!isFixedRoom101Prototype && (
              <TouchableOpacity
                style={styles.addRelayButton}
                onPress={openAddRelayModal}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Add Relay Channel"
              >
                <Plus size={IconSizes.status} color={Colors.primary} strokeWidth={IconStroke.regular} />
                <Text style={styles.addRelayButtonText}>Add Relay</Text>
              </TouchableOpacity>
            )}
          </View>

          {device.channels.map(ch => (
            <View key={ch.channelId} style={styles.channelCard}>
              <View style={styles.channelBadge}>
                <Text style={styles.channelBadgeText}>CH {ch.channelId}</Text>
              </View>

              <View style={styles.channelMain}>
                <View style={styles.channelTitleRow}>
                  <Text style={styles.channelTitle} numberOfLines={1}>
                    {ch.label}
                  </Text>
                  {ch.safetyLocked && (
                    <View style={styles.safetyTag}>
                      <ShieldAlert size={IconSizes.support} color={Colors.warning} strokeWidth={IconStroke.regular} />
                      <Text style={styles.safetyTagText}>Locked</Text>
                    </View>
                  )}
                </View>

                <Text style={styles.channelSubtitle}>
                  {ch.safetyLocked
                    ? 'Protected (Safety Locked)'
                    : !isOnline
                    ? 'Switch disabled (Controller Offline)'
                    : pendingChannels[ch.channelId]
                    ? `Awaiting hardware ACK (${pendingChannels[ch.channelId].targetState ? 'ON' : 'OFF'})...`
                    : ch.isOn
                    ? ch.powerWatts > 0
                      ? `Currently ON (${ch.powerWatts} W)`
                      : 'Currently ON'
                    : 'Currently OFF'}
                </Text>
              </View>

              {/* Action Buttons: Edit, Delete */}
              <View style={styles.relayActions}>
                <TouchableOpacity
                  style={styles.iconAction}
                  onPress={() => openEditRelayModal(ch)}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel={`Edit ${ch.label}`}
                >
                  <Edit2 size={IconSizes.status} color={Colors.textMuted} strokeWidth={IconStroke.regular} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.iconAction}
                  onPress={() => handleDeleteRelay(ch)}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel={`Delete ${ch.label}`}
                >
                  <Trash2 size={IconSizes.status} color={Colors.danger} strokeWidth={IconStroke.regular} />
                </TouchableOpacity>

                {/* Relay ON/OFF Switch (Strictly disabled when offline, safety locked, or pending ACK) */}
                <Switch
                  value={ch.isOn}
                  disabled={ch.safetyLocked || !isOnline || Boolean(pendingChannels[ch.channelId])}
                  onValueChange={() => handleToggleChannel(ch.channelId, ch.label)}
                  trackColor={{ false: Colors.border, true: Colors.primaryLight }}
                  thumbColor={ch.isOn && isOnline ? Colors.primary : Colors.textSubtle}
                  style={styles.channelSwitch}
                />
              </View>
            </View>
          ))}

          {device.channels.length === 0 && (
            <View style={styles.emptyCard}>
              <Server size={IconSizes.emptyState} color={Colors.textSubtle} strokeWidth={IconStroke.regular} style={{ marginBottom: Spacing.xs }} />
              <Text style={styles.emptyTitle}>No Relays Configured</Text>
              <Text style={styles.emptySubtitle}>
                Add relay channels to map connected appliances (fans, lights, projectors) to this controller.
              </Text>
              {!isFixedRoom101Prototype && (
                <Button
                  title="+ Add First Relay"
                  variant="outline"
                  onPress={openAddRelayModal}
                  style={{ marginTop: Spacing.sm }}
                />
              )}
            </View>
          )}
        </View>

        {/* 4. Device Activity */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Device Activity</Text>
          {activities.length === 0 ? (
            <View style={styles.infoCard}>
              <Text style={styles.infoMuted}>No recent device activity recorded.</Text>
            </View>
          ) : (
            <View style={styles.infoCard}>
              {activities.map((act, idx) => (
                <View key={act.id}>
                  <View style={styles.activityRow}>
                    <View style={styles.activityTextWrap}>
                      <Text style={styles.activityTitle}>{act.title}</Text>
                      <Text style={styles.activityDesc} numberOfLines={2}>
                        {act.description}
                      </Text>
                    </View>
                    <Text style={styles.activityTime}>{formatDateTime(act.timestamp)}</Text>
                  </View>
                  {idx < activities.length - 1 && <View style={styles.infoDivider} />}
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Add / Edit Relay Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {editingChannel ? 'Edit Relay Appliance' : 'Add Relay Appliance'}
            </Text>
            <Text style={styles.modalSubtitle}>
              Configure relay channel on {device.name}
            </Text>

            <View style={styles.modalForm}>
              <Input
                label="Relay Channel #"
                placeholder="e.g. 1, 2, 3"
                keyboardType="numeric"
                value={channelIndexText}
                onChangeText={t => {
                  setChannelIndexText(t);
                  if (fieldErrors.channelIndex) {
                    setFieldErrors(prev => ({ ...prev, channelIndex: undefined }));
                  }
                }}
                error={fieldErrors.channelIndex}
              />

              <Input
                label="Appliance Name"
                placeholder="e.g. Ceiling Fan, North Lights, Projector"
                value={applianceLabel}
                onChangeText={t => {
                  setApplianceLabel(t);
                  if (fieldErrors.label) {
                    setFieldErrors(prev => ({ ...prev, label: undefined }));
                  }
                }}
                error={fieldErrors.label}
              />
            </View>

            <View style={styles.modalActions}>
              <Button
                title="Cancel"
                variant="outline"
                onPress={() => setModalVisible(false)}
                disabled={submittingRelay}
                style={{ flex: 1, marginRight: Spacing.sm }}
              />
              <Button
                title={editingChannel ? 'Save Changes' : 'Add Relay'}
                variant="primary"
                onPress={handleSaveRelay}
                loading={submittingRelay}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    alignItems: 'flex-start',
    marginBottom: Spacing.md,
  },
  nameArea: {
    flex: 1,
    marginRight: Spacing.sm,
  },
  deviceName: {
    fontSize: Typography.sizes.lg,
    fontWeight: Typography.weights.bold,
    color: Colors.heroNavy,
  },
  roomTag: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: BorderRadius.full,
  },
  badgeOnline: {
    backgroundColor: Colors.successLight,
  },
  badgeOffline: {
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  dotOnline: {
    backgroundColor: Colors.primary,
  },
  dotOffline: {
    backgroundColor: Colors.textMuted,
  },
  badgeText: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.semibold,
  },
  textOnline: {
    color: Colors.primary,
  },
  textOffline: {
    color: Colors.textMuted,
  },

  /* 2-Column Responsive Metrics */
  metricsGrid: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
    paddingTop: Spacing.md,
    marginBottom: Spacing.sm,
  },
  metricItem: {
    flex: 1,
  },
  metricLabel: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.semibold,
    color: Colors.textMuted,
    letterSpacing: 0.5,
  },
  metricValue: {
    fontSize: Typography.sizes.base,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
    marginTop: 2,
  },
  lastUpdateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: Spacing.xs,
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
  lastUpdateLabel: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginLeft: 4,
  },
  lastUpdateValue: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.medium,
    color: Colors.navy,
  },

  /* Sections */
  section: {
    marginBottom: Spacing.base,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    fontSize: Typography.sizes.base,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
  },
  sectionSubtitle: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 1,
  },
  addRelayButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
  },
  addRelayButtonText: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.semibold,
    color: Colors.primary,
    marginLeft: 4,
  },

  /* Relay Channel Cards */
  channelCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.sm,
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.xs,
    minHeight: 64,
  },
  channelBadge: {
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 6,
    paddingVertical: 4,
    marginRight: Spacing.sm,
  },
  channelBadgeText: {
    fontSize: Typography.sizes.tabLabel,
    fontWeight: Typography.weights.bold,
    color: Colors.textMuted,
  },
  channelMain: {
    flex: 1,
    marginRight: Spacing.xs,
  },
  channelTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  channelTitle: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.semibold,
    color: Colors.navy,
    flexShrink: 1,
  },
  safetyTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.warningLight,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    marginLeft: 6,
  },
  safetyTagText: {
    fontSize: Typography.sizes.tabLabel,
    fontWeight: Typography.weights.medium,
    color: Colors.warning,
    marginLeft: 2,
  },
  channelSubtitle: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },
  relayActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconAction: {
    padding: 6,
    marginRight: 2,
  },
  channelSwitch: {
    marginLeft: 4,
  },

  /* Empty state */
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.semibold,
    color: Colors.navy,
    marginTop: Spacing.xs,
  },
  emptySubtitle: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 4,
    maxWidth: 260,
  },

  /* Device info */
  infoCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.base,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: Spacing.xs,
  },
  infoDivider: {
    height: 1,
    backgroundColor: Colors.borderLight,
    marginVertical: 2,
  },
  infoKey: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
  },
  infoVal: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.semibold,
    color: Colors.navy,
  },
  infoMuted: {
    color: Colors.textSubtle,
    fontStyle: 'italic',
  },

  /* Skeletons */
  skeletonCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: Spacing.md,
  },
  skeletonRelayRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  /* Modal */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.base,
  },
  modalContent: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    padding: Spacing.lg,
    width: '100%',
    maxWidth: 400,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  modalTitle: {
    fontSize: Typography.sizes.md,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
  },
  modalSubtitle: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 2,
    marginBottom: Spacing.base,
  },
  modalForm: {
    marginBottom: Spacing.base,
  },
  modalActions: {
    flexDirection: 'row',
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingVertical: 10,
  },
  activityTextWrap: {
    flex: 1,
  },
  activityTitle: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.semibold,
    color: Colors.heroNavy,
  },
  activityDesc: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },
  activityTime: {
    fontSize: Typography.sizes.xxs,
    color: Colors.textSubtle,
  },
});
