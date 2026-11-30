import React, { useState, useEffect, useCallback } from 'react';
import { TouchableOpacity, View, Text, StyleSheet, ViewStyle } from 'react-native';
import { Bell } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { Colors, Typography, BorderRadius } from '../../constants/theme';
import { liveApi } from '../../services/api';

interface NotificationButtonProps {
  style?: ViewStyle;
  unreadCount?: number;
}

export const NotificationButton: React.FC<NotificationButtonProps> = ({
  style,
  unreadCount: propCount,
}) => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [internalCount, setInternalCount] = useState<number>(0);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const alerts = await liveApi.getAlerts();
      const unack = alerts.filter(a => !a.isAcknowledged).length;
      setInternalCount(unack);
    } catch {
      // Keep previous or fallback
    }
  }, []);

  useEffect(() => {
    if (propCount !== undefined) {
      setInternalCount(propCount);
      return;
    }

    fetchUnreadCount();
    const unsubscribe = navigation.addListener('focus', () => {
      fetchUnreadCount();
    });
    return unsubscribe;
  }, [navigation, propCount, fetchUnreadCount]);

  const count = propCount !== undefined ? propCount : internalCount;

  return (
    <TouchableOpacity
      style={[styles.button, style]}
      onPress={() => navigation.navigate('Alerts')}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`Notifications, ${count} unread`}
    >
      <Bell size={20} color={Colors.navy} strokeWidth={2} />
      {count > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>
            {count > 99 ? '99+' : count}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 16,
    height: 16,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: Colors.surface,
  },
  badgeText: {
    color: Colors.textInverse,
    fontSize: 9,
    fontWeight: Typography.weights.bold,
    textAlign: 'center',
    lineHeight: 11,
  },
});
