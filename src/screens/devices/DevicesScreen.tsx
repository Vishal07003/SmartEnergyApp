import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
  RefreshControl,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { CompositeScreenProps } from '@react-navigation/native';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Search, ChevronRight, Plus } from 'lucide-react-native';
import { MainTabParamList, RootStackParamList } from '../../navigation/types';
import { Colors, IconSizes, IconStroke, Typography, Spacing, BorderRadius } from '../../constants/theme';
import { AppScreenContainer, Skeleton, useToast, AppHeader, FloatingActionButton } from '../../components/common';
import { liveApi } from '../../services/api';
import { IoTDevice, Room } from '../../types';
import { useAuth } from '../../context/AuthContext';

type Props = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'DevicesTab'>,
  NativeStackScreenProps<RootStackParamList>
>;

export const DevicesScreen: React.FC<Props> = ({ navigation }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [devices, setDevices] = useState<IoTDevice[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedFilter, setSelectedFilter] = useState<'All' | 'Online' | 'Offline'>('All');

  const loadData = async () => {
    try {
      const [deviceData, roomData] = await Promise.all([
        liveApi.getDevices(),
        liveApi.getRooms(),
      ]);
      setDevices(deviceData);
      setRooms(roomData);
    } catch {
      // Resilient error handling
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      loadData();
    });
    loadData();
    return unsubscribe;
  }, [navigation]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const filteredDevices = useMemo(() => {
    return devices.filter(dev => {
      const query = searchQuery.toLowerCase();
      const matchesSearch =
        dev.name.toLowerCase().includes(query) ||
        dev.roomName.toLowerCase().includes(query) ||
        dev.hardwareId.toLowerCase().includes(query);

      let matchesStatus = true;
      if (selectedFilter === 'Online') matchesStatus = dev.status === 'ONLINE';
      if (selectedFilter === 'Offline') matchesStatus = dev.status !== 'ONLINE';

      return matchesSearch && matchesStatus;
    });
  }, [devices, searchQuery, selectedFilter]);

  const handleToggleMaster = async (device: IoTDevice, newState: boolean) => {
    if (device.status !== 'ONLINE') {
      showToast('Cannot send commands to an offline device.', 'warning', 3000, 'Device Offline');
      return;
    }

    const targets = device.channels.filter(ch => ch.isControllable && !ch.safetyLocked);
    if (targets.length === 0) {
      showToast('No controllable relays available on this device.', 'info', 2500);
      return;
    }

    try {
      await Promise.all(
        targets.map(ch => liveApi.toggleDeviceChannel(device.id, ch.channelId, newState, 'Master Switch'))
      );
      showToast(`Commands queued for ${device.name}.`, 'success', 2500, 'Commands Queued');
      await loadData();
    } catch (err: any) {
      showToast(err?.message || 'Unable to dispatch commands.', 'error', 3000, 'Control Error');
    }
  };

  if (loading) {
    return (
      <AppScreenContainer applyTopInset applyBottomInset={false} backgroundColor={Colors.background}>
        <View style={styles.container}>
          {/* Header Skeleton */}
          <View style={styles.header}>
            <View>
              <Skeleton width={130} height={26} borderRadius={6} style={{ marginBottom: 4 }} />
              <Skeleton width={80} height={14} borderRadius={4} />
            </View>
            <Skeleton width={116} height={38} borderRadius={10} />
          </View>

          {/* Search bar Skeleton */}
          <View style={{ paddingHorizontal: Spacing.base, marginBottom: Spacing.sm }}>
            <Skeleton width="100%" height={44} borderRadius={12} />
          </View>

          {/* Filter tabs Skeleton */}
          <View style={{ flexDirection: 'row', paddingHorizontal: Spacing.base, gap: 8, marginBottom: Spacing.md }}>
            <Skeleton width={64} height={32} borderRadius={16} />
            <Skeleton width={74} height={32} borderRadius={16} />
            <Skeleton width={74} height={32} borderRadius={16} />
          </View>

          {/* Device Cards Skeleton */}
          <View style={{ paddingHorizontal: Spacing.base, gap: Spacing.sm }}>
            {[1, 2, 3, 4].map(idx => (
              <View
                key={idx}
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 14,
                  padding: 16,
                  borderWidth: 1,
                  borderColor: '#E2E8F0',
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
                  <View>
                    <Skeleton width={150} height={16} borderRadius={4} style={{ marginBottom: 6 }} />
                    <Skeleton width={100} height={12} borderRadius={4} />
                  </View>
                  <Skeleton width={60} height={22} borderRadius={11} />
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Skeleton width={120} height={14} borderRadius={4} />
                  <Skeleton width={44} height={24} borderRadius={12} />
                </View>
              </View>
            ))}
          </View>
        </View>
      </AppScreenContainer>
    );
  }

  return (
    <AppScreenContainer applyTopInset applyBottomInset={false} backgroundColor={Colors.background}>
      <AppHeader
        title="Devices"
        subtitle={`${filteredDevices.length} devices`}
      />
      <View style={styles.container}>
        {/* Search */}
        <View style={styles.searchBar}>
          <Search size={IconSizes.status} color={Colors.textMuted} strokeWidth={IconStroke.regular} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search devices or rooms..."
            placeholderTextColor={Colors.textSubtle}
            value={searchQuery}
            onChangeText={setSearchQuery}
            clearButtonMode="while-editing"
          />
        </View>

        {/* Status Filters: All, Online, Offline */}
        <View style={styles.filterRow}>
          {(['All', 'Online', 'Offline'] as const).map(tab => {
            const isSelected = selectedFilter === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[styles.filterChip, isSelected && styles.filterChipActive]}
                onPress={() => setSelectedFilter(tab)}
                activeOpacity={0.8}
              >
                <Text style={[styles.filterChipText, isSelected && styles.filterChipTextActive]}>
                  {tab}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Devices List */}
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[Colors.primary]}
              tintColor={Colors.primary}
            />
          }
        >
          {filteredDevices.map(dev => {
            const isOnline = dev.status === 'ONLINE';
            const hasRelay = dev.channels.length > 0;
            const anyRelayOn = dev.channels.some(c => c.isOn);
            const totalWatts = dev.channels.reduce((s, c) => s + (c.isOn ? c.powerWatts : 0), 0);

            return (
              <TouchableOpacity
                key={dev.id}
                style={styles.deviceCard}
                activeOpacity={0.88}
                onPress={() => navigation.navigate('DeviceDetails', { deviceId: dev.id, deviceName: dev.name })}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.titleArea}>
                    <View style={styles.nameRow}>
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: isOnline ? Colors.primary : Colors.textMuted },
                        ]}
                      />
                      <Text style={styles.deviceName} numberOfLines={1}>
                        {dev.name.replace('ESP32 Node - ', '')}
                      </Text>
                    </View>
                    <Text style={styles.deviceRoom}>{dev.roomName}</Text>
                  </View>

                  {hasRelay && (
                    <View style={styles.switchArea}>
                      {isOnline ? (
                        <Switch
                          value={anyRelayOn}
                          onValueChange={val => handleToggleMaster(dev, val)}
                          trackColor={{ false: Colors.border, true: Colors.primaryLight }}
                          thumbColor={anyRelayOn ? Colors.primary : Colors.textSubtle}
                        />
                      ) : (
                        <View style={styles.unavailableBadge}>
                          <Text style={styles.unavailableText}>OFFLINE</Text>
                        </View>
                      )}
                    </View>
                  )}
                </View>

                <View style={styles.cardFooter}>
                  <Text style={styles.statusLabel}>
                    {isOnline ? 'Online' : 'Offline'}
                    {isOnline && totalWatts > 0 ? ` • ${totalWatts} W` : ''}
                  </Text>
                  <ChevronRight size={IconSizes.status} color={Colors.textSubtle} strokeWidth={IconStroke.regular} />
                </View>
              </TouchableOpacity>
            );
          })}

          {filteredDevices.length === 0 && (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>No devices match the criteria</Text>
            </View>
          )}
        </ScrollView>

        <FloatingActionButton
          label="Add Device"
          onPress={() => navigation.navigate('AddDevice')}
        />
      </View>
    </AppScreenContainer>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.sm,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
    paddingVertical: 4,
  },
  headerTitleContainer: {
    justifyContent: 'center',
  },
  addDeviceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: BorderRadius.md,
    gap: 6,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 2,
  },
  addDeviceBtnText: {
    color: Colors.surface,
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.semibold,
  },
  title: {
    fontSize: Typography.sizes.xxl,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
  },
  countText: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    height: 48,
    marginBottom: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: Typography.sizes.base,
    color: Colors.textMain,
    marginLeft: Spacing.xs,
    paddingVertical: 0,
  },
  filterRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  filterChip: {
    paddingHorizontal: 16,
    height: 38,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterChipActive: {
    backgroundColor: Colors.navy,
    borderColor: Colors.navy,
  },
  filterChipText: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.medium,
    color: Colors.textMuted,
  },
  filterChipTextActive: {
    color: Colors.textInverse,
    fontWeight: Typography.weights.semibold,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 96,
    gap: Spacing.sm,
  },
  deviceCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.base,
    minHeight: 80,
    justifyContent: 'center',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  titleArea: {
    flex: 1,
    marginRight: Spacing.sm,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: Spacing.sm,
  },
  deviceName: {
    fontSize: Typography.sizes.base,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
  },
  deviceRoom: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 2,
    marginLeft: 16,
  },
  switchArea: {
    transform: [{ scaleX: 0.9 }, { scaleY: 0.9 }],
  },
  unavailableBadge: {
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: BorderRadius.xs,
  },
  unavailableText: {
    fontSize: Typography.sizes.xxs,
    fontWeight: Typography.weights.bold,
    color: Colors.textMuted,
    letterSpacing: 0.5,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
  statusLabel: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
  },
  empty: {
    padding: Spacing.xl,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: Typography.sizes.sm,
    color: Colors.textMuted,
  },
});
