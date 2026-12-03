import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { CompositeScreenProps } from '@react-navigation/native';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  Search,
  ChevronRight,
  DoorOpen,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react-native';
import { MainTabParamList, RootStackParamList } from '../../navigation/types';
import { Colors, IconSizes, IconStroke, Typography, Spacing } from '../../constants/theme';
import {
  AppScreenContainer,
  Skeleton,
  AppHeader,
  FloatingActionButton,
  Button,
} from '../../components/common';
import { liveApi } from '../../services/api';
import { BackendAITelemetryIntelligenceResponse } from '../../services/api/backendTypes';
import { HardwareSensorSummaryBanner } from '../../components/rooms';
import { Room, IoTDevice } from '../../types';

type Props = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'RoomsTab'>,
  NativeStackScreenProps<RootStackParamList>
>;

const PRIMARY_GREEN = '#00845F';

export const RoomsScreen: React.FC<Props> = ({ navigation }) => {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [devices, setDevices] = useState<IoTDevice[]>([]);
  const [telemetry, setTelemetry] = useState<BackendAITelemetryIntelligenceResponse | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const loadRooms = useCallback(async () => {
    setErrorMsg(null);
    setTelemetryError(null);
    try {
      const [roomRes, deviceRes, telRes] = await Promise.allSettled([
        liveApi.getRooms(),
        liveApi.getDevices(),
        liveApi.getAITelemetryIntelligence(),
      ]);

      if (roomRes.status === 'fulfilled') {
        setRooms(roomRes.value);
      } else {
        throw roomRes.reason;
      }

      setDevices(deviceRes.status === 'fulfilled' ? deviceRes.value : []);

      if (telRes.status === 'fulfilled') {
        setTelemetry(telRes.value);
      } else {
        setTelemetry(null);
        setTelemetryError(telRes.reason?.message || 'Unable to load telemetry summary.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load rooms. Please check your connection.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      loadRooms();
    });
    loadRooms();
    return unsubscribe;
  }, [navigation, loadRooms]);

  const onRefresh = () => {
    setRefreshing(true);
    loadRooms();
  };

  const devicesByRoomId = useMemo(() => {
    const map: Record<string, IoTDevice[]> = {};
    devices.forEach(dev => {
      if (!dev.roomId) return;
      if (!map[dev.roomId]) map[dev.roomId] = [];
      map[dev.roomId].push(dev);
    });
    return map;
  }, [devices]);

  const telemetryByRoomId = useMemo(() => {
    const map: Record<string, BackendAITelemetryIntelligenceResponse['rooms'][number]> = {};
    (telemetry?.rooms || []).forEach(r => {
      map[String(r.room_id)] = r;
    });
    return map;
  }, [telemetry]);

  const filteredRooms = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return rooms;
    return rooms.filter(
      room =>
        room.name.toLowerCase().includes(query) ||
        room.roomNumber.toLowerCase().includes(query)
    );
  }, [rooms, searchQuery]);

  if (loading) {
    return (
      <AppScreenContainer applyTopInset applyBottomInset={false} backgroundColor={Colors.background}>
        <AppHeader title="Rooms" subtitle="Loading..." />
        <View style={styles.container}>
          <Skeleton width="100%" height={46} borderRadius={14} style={{ marginTop: Spacing.sm, marginBottom: Spacing.sm }} />
          <View style={{ gap: Spacing.sm }}>
            {[1, 2, 3].map(idx => (
              <Skeleton key={idx} width="100%" height={140} borderRadius={16} />
            ))}
          </View>
        </View>
      </AppScreenContainer>
    );
  }

  return (
    <AppScreenContainer applyTopInset applyBottomInset={false} backgroundColor={Colors.background}>
      <AppHeader
        title="Rooms"
        subtitle={`${filteredRooms.length} ${filteredRooms.length === 1 ? 'room' : 'rooms'}`}
      />

      <View style={styles.container}>
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[PRIMARY_GREEN]}
              tintColor={PRIMARY_GREEN}
            />
          }
        >
          {/* Search Input */}
          <View style={styles.searchBar}>
            <Search size={IconSizes.status} color={Colors.textMuted} strokeWidth={IconStroke.regular} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search rooms by name or number..."
              placeholderTextColor={Colors.textSubtle}
              value={searchQuery}
              onChangeText={setSearchQuery}
              clearButtonMode="while-editing"
            />
          </View>

          {/* Telemetry Intelligence Summary Banner */}
          <HardwareSensorSummaryBanner
            summary={telemetry?.summary ?? null}
            errorMessage={telemetryError}
            onRetry={loadRooms}
          />

          {/* Error Banner */}
          {errorMsg && (
            <View style={styles.errorCard}>
              <Text style={styles.errorTitle}>Connection Unavailable</Text>
              <Text style={styles.errorText}>{errorMsg}</Text>
              <Button title="Retry" onPress={loadRooms} style={{ marginTop: Spacing.sm }} />
            </View>
          )}

          {/* Room Cards */}
          {filteredRooms.map(room => {
            const roomDevices = devicesByRoomId[room.id] || [];
            const hasDevices = roomDevices.length > 0;
            const anyOnline = roomDevices.some(d => d.status === 'ONLINE');

            const connectionLabel = !hasDevices
              ? 'No Device'
              : anyOnline
                ? 'Device Online'
                : 'Device Offline';

            const powerDisplay =
              room.electrical.livePowerWatts !== null
                ? `${room.electrical.livePowerWatts} W`
                : 'Not available';

            return (
              <TouchableOpacity
                key={room.id}
                style={styles.roomCard}
                activeOpacity={0.85}
                onPress={() =>
                  navigation.navigate('RoomDetails', {
                    roomId: room.id,
                    roomName: room.name,
                  })
                }
              >
                <View style={styles.cardRow}>
                  <Text style={styles.roomName} numberOfLines={1}>
                    {room.name}
                  </Text>

                  <View
                    style={[
                      styles.connPill,
                      anyOnline
                        ? styles.connPillOnline
                        : hasDevices
                          ? styles.connPillOffline
                          : styles.connPillNone,
                    ]}
                  >
                    {anyOnline ? (
                      <Wifi size={IconSizes.support} color={PRIMARY_GREEN} strokeWidth={IconStroke.regular} />
                    ) : (
                      <WifiOff size={IconSizes.support} color={hasDevices ? Colors.danger : Colors.textMuted} strokeWidth={IconStroke.regular} />
                    )}
                    <Text
                      style={[
                        styles.connText,
                        {
                          color: anyOnline
                            ? PRIMARY_GREEN
                            : hasDevices
                              ? Colors.danger
                              : Colors.textMuted,
                        },
                      ]}
                    >
                      {connectionLabel}
                    </Text>
                  </View>
                </View>

                <View style={styles.powerRow}>
                  <View>
                    <Text style={styles.powerLabel}>CURRENT POWER</Text>
                    <View style={styles.powerValueRow}>
                      <Zap size={IconSizes.status} color={anyOnline ? PRIMARY_GREEN : Colors.textSubtle} strokeWidth={IconStroke.regular} />
                      <Text
                        style={[
                          styles.powerValue,
                          powerDisplay === 'Not available' && styles.powerMuted,
                        ]}
                      >
                        {powerDisplay}
                      </Text>
                    </View>
                  </View>
                  <ChevronRight size={IconSizes.card} color={Colors.textSubtle} strokeWidth={IconStroke.regular} />
                </View>

                {telemetryByRoomId[room.id] ? (() => {
                  const telSensors = telemetryByRoomId[room.id].sensors;
                  const total = telSensors.length;
                  const healthy = telSensors.filter(s => s.status === 'HEALTHY').length;
                  const needsAttention = telSensors.some(s => s.status === 'STALE' || s.status === 'ABNORMAL');
                  const statusLabel =
                    total === 0
                      ? 'No sensors connected'
                      : healthy === total
                        ? 'All sensors normal'
                        : needsAttention
                          ? 'Sensor attention needed'
                          : `${healthy} of ${total} sensors active`;
                  return (
                    <Text style={styles.telemetryHint} numberOfLines={1}>
                      {statusLabel}
                    </Text>
                  );
                })() : null}
              </TouchableOpacity>
            );
          })}

          {!errorMsg && filteredRooms.length === 0 && (
            <View style={styles.emptyCard}>
              <DoorOpen size={IconSizes.dialog} color={Colors.textSubtle} strokeWidth={IconStroke.regular} />
              <Text style={styles.emptyTitle}>
                {rooms.length === 0 ? 'No Rooms Configured' : 'No Matching Rooms'}
              </Text>
              <Text style={styles.emptyText}>
                {rooms.length === 0
                  ? 'Tap "Add Room" below to configure your first room.'
                  : 'Try a different room name or identifier.'}
              </Text>
            </View>
          )}
        </ScrollView>

        <FloatingActionButton
          label="Add Room"
          onPress={() => navigation.navigate('AddRoom')}
        />
      </View>
    </AppScreenContainer>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: Spacing.base,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingTop: Spacing.sm,
    paddingBottom: 100,
    gap: Spacing.sm,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    height: 46,
  },
  searchInput: {
    flex: 1,
    fontSize: Typography.sizes.sm,
    color: Colors.textMain,
    marginLeft: Spacing.xs,
    paddingVertical: 0,
  },
  errorCard: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.dangerLight,
    padding: Spacing.base,
    alignItems: 'center',
  },
  errorTitle: {
    fontSize: Typography.sizes.base,
    fontWeight: Typography.weights.bold,
    color: Colors.heroNavy,
    marginBottom: 4,
  },
  errorText: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    textAlign: 'center',
  },
  roomCard: {
    backgroundColor: Colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 20,
    minHeight: 112,
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  roomName: {
    flex: 1,
    fontSize: Typography.sizes.lg,
    fontWeight: Typography.weights.bold,
    color: Colors.heroNavy,
  },
  powerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  powerLabel: {
    fontSize: Typography.sizes.metadata,
    fontWeight: Typography.weights.semibold,
    color: Colors.textSubtle,
    letterSpacing: 0.4,
    marginBottom: 4,
  },
  powerValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  powerValue: {
    fontSize: Typography.sizes.md,
    fontWeight: Typography.weights.bold,
    color: Colors.heroNavy,
  },
  powerMuted: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.medium,
    color: Colors.textMuted,
  },
  connPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  connPillOnline: {
    backgroundColor: '#E6F4EA',
  },
  connPillOffline: {
    backgroundColor: '#FDEDEC',
  },
  connPillNone: {
    backgroundColor: Colors.surfaceSubtle,
  },
  connText: {
    fontSize: Typography.sizes.xxs,
    fontWeight: Typography.weights.semibold,
  },
  telemetryHint: {
    fontSize: Typography.sizes.xxs,
    color: Colors.textMuted,
    marginTop: 6,
  },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: Typography.sizes.base,
    fontWeight: Typography.weights.bold,
    color: Colors.heroNavy,
  },
  emptyText: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    textAlign: 'center',
  },
});
