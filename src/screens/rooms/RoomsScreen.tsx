import React, { useState, useEffect, useMemo } from 'react';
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
import { Search, ChevronRight } from 'lucide-react-native';
import { MainTabParamList, RootStackParamList } from '../../navigation/types';
import { Colors, Typography, Spacing, BorderRadius } from '../../constants/theme';
import { AppScreenContainer, OccupancyBadge, Skeleton, AppHeader, FloatingActionButton } from '../../components/common';
import { liveApi } from '../../services/api';
import { Room } from '../../types';

type Props = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'RoomsTab'>,
  NativeStackScreenProps<RootStackParamList>
>;

export const RoomsScreen: React.FC<Props> = ({ navigation }) => {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const loadRooms = async () => {
    try {
      const data = await liveApi.getRooms();
      setRooms(data);
    } catch {
      // Keep UI resilient
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      loadRooms();
    });
    loadRooms();
    return unsubscribe;
  }, [navigation]);

  const onRefresh = () => {
    setRefreshing(true);
    loadRooms();
  };

  const filteredRooms = useMemo(() => {
    return rooms.filter(room => {
      const query = searchQuery.toLowerCase();
      return (
        room.name.toLowerCase().includes(query) ||
        room.roomNumber.toLowerCase().includes(query)
      );
    });
  }, [rooms, searchQuery]);

  if (loading) {
    return (
      <AppScreenContainer applyTopInset applyBottomInset={false} backgroundColor={Colors.background}>
        <View style={styles.container}>
          {/* Header Skeleton */}
          <View style={styles.header}>
            <Skeleton width={120} height={26} borderRadius={6} style={{ marginBottom: 4 }} />
            <Skeleton width={80} height={14} borderRadius={4} />
          </View>

          {/* Search Bar Skeleton */}
          <View style={{ paddingHorizontal: Spacing.base, marginBottom: Spacing.sm }}>
            <Skeleton width="100%" height={44} borderRadius={12} />
          </View>

          {/* Room Cards Skeleton */}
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
                    <Skeleton width={140} height={18} borderRadius={4} style={{ marginBottom: 6 }} />
                    <Skeleton width={90} height={12} borderRadius={4} />
                  </View>
                  <Skeleton width={70} height={24} borderRadius={12} />
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Skeleton width={100} height={14} borderRadius={4} />
                  <Skeleton width={60} height={16} borderRadius={4} />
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
        title="Rooms"
        subtitle={`${filteredRooms.length} rooms`}
      />
      <View style={styles.container}>
        {/* Search Input */}
        <View style={styles.searchBar}>
          <Search size={16} color={Colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search rooms..."
            placeholderTextColor={Colors.textSubtle}
            value={searchQuery}
            onChangeText={setSearchQuery}
            clearButtonMode="while-editing"
          />
        </View>

        {/* Rooms List */}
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
          {filteredRooms.map(room => (
            <TouchableOpacity
              key={room.id}
              style={styles.roomCard}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('RoomDetails', { roomId: room.id, roomName: room.name })}
            >
              <View style={styles.cardMain}>
                <View style={styles.nameRow}>
                  <Text style={styles.roomName}>{room.name}</Text>
                  <OccupancyBadge state={room.occupancy.state} />
                </View>

                <View style={styles.cardFooter}>
                  <Text style={styles.roomMeta}>
                    Room {room.roomNumber}
                  </Text>
                  <View style={styles.energyWrap}>
                    <Text style={styles.energyValue}>{room.electrical.livePowerWatts} W</Text>
                    <ChevronRight size={16} color={Colors.textSubtle} />
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          ))}

          {filteredRooms.length === 0 && (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>No matching rooms found</Text>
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
    alignItems: 'baseline',
    marginBottom: Spacing.sm,
  },
  title: {
    fontSize: Typography.sizes.xl,
    fontWeight: Typography.weights.bold,
    color: Colors.heroNavy,
  },
  countText: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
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
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 96,
    gap: Spacing.sm,
  },
  roomCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.base,
    minHeight: 76,
    justifyContent: 'center',
  },
  cardMain: {
    gap: Spacing.xs,
  },
  nameRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  roomName: {
    fontSize: Typography.sizes.base,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
    flex: 1,
    marginRight: Spacing.sm,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  roomMeta: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
  },
  energyWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  energyValue: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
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
