import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Switch,
  TouchableOpacity,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  User,
  Bell,
  TrendingUp,
  AlertTriangle,
  LogOut,
  ChevronRight,
  HelpCircle,
  KeyRound,
  UserCog,
  Zap,
} from 'lucide-react-native';
import { Colors, IconSizes, IconStroke, Typography, Spacing, BorderRadius, Shadows } from '../../constants/theme';
import { AppScreenContainer, AppHeader, useToast, useDialog } from '../../components/common';
import { liveApi } from '../../services/api';
import { StaffUser } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { RootStackParamList } from '../../navigation/types';

export const ProfileScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user: authUser, logout, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const { showDialog } = useDialog();

  const [user, setUser] = useState<StaffUser | null>(authUser);
  const [pushEnabled, setPushEnabled] = useState(authUser?.alertPushEnabled ?? true);
  const [savingPrefs, setSavingPrefs] = useState(false);

  useEffect(() => {
    if (authUser) {
      setUser(authUser);
      setPushEnabled(authUser.alertPushEnabled ?? true);
    } else {
      liveApi
        .getStaffProfile()
        .then(u => {
          setUser(u);
          setPushEnabled(u.alertPushEnabled ?? true);
        })
        .catch(() => {});
    }
  }, [authUser]);

  const handleTogglePush = async (val: boolean) => {
    setPushEnabled(val);
    setSavingPrefs(true);
    try {
      await liveApi.updateStaffProfile({
        profile: { alert_push_enabled: val },
      });
      await refreshProfile();
      showToast('Notification preference saved', 'success', 2500);
    } catch {
      setPushEnabled(!val);
      showToast('Failed to save preference', 'error', 3000);
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSignOut = () => {
    showDialog({
      type: 'warning',
      title: 'Sign Out',
      message: 'Are you sure you want to sign out of Smart Energy Manager?',
      actions: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            await logout();
          },
        },
      ],
    });
  };

  // Derive display values — neutral, no org-specific assumptions
  const displayName = user?.name || user?.email?.split('@')[0] || 'User';
  const displayEmail = user?.email || '';

  // Build avatar initials from name
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <AppScreenContainer applyTopInset applyBottomInset={false} backgroundColor={Colors.background}>
      <AppHeader
        title="More"
        showNotification
      />

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        {/* ── User Profile Card ───────────────────────────── */}
        <View style={[styles.profileCard, Shadows.card]}>
          {/* Avatar */}
          <View style={styles.avatarCircle}>
            {initials ? (
              <Text style={styles.avatarInitials}>{initials}</Text>
            ) : (
              <User size={IconSizes.section} color={Colors.primary} strokeWidth={IconStroke.regular} />
            )}
          </View>

          {/* Info */}
          <View style={styles.profileInfo}>
            <Text style={styles.profileName} numberOfLines={1}>
              {displayName}
            </Text>
            {displayEmail ? (
              <Text style={styles.profileEmail} numberOfLines={1}>
                {displayEmail}
              </Text>
            ) : null}
          </View>

          {/* Edit profile button */}
          <TouchableOpacity
            style={styles.editBtn}
            activeOpacity={0.7}
            onPress={() => navigation.navigate('PersonalInfo')}
          >
            <UserCog size={IconSizes.card} color={Colors.textMuted} strokeWidth={IconStroke.regular} />
          </TouchableOpacity>
        </View>

        {/* ── Section: Monitoring ─────────────────────────── */}
        <Text style={styles.sectionLabel}>MONITORING</Text>

        <View style={[styles.menuCard, Shadows.subtle]}>
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.75}
            onPress={() => navigation.navigate('Analytics')}
          >
            <View style={[styles.menuIcon, { backgroundColor: '#E0F2FE' }]}>
              <TrendingUp size={IconSizes.card} color="#0284C7" strokeWidth={IconStroke.regular} />
            </View>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Analytics & Telemetry</Text>
            </View>
            <ChevronRight size={IconSizes.status} color={Colors.textSubtle} strokeWidth={IconStroke.regular} />
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.75}
            onPress={() => navigation.navigate('Alerts')}
          >
            <View style={[styles.menuIcon, { backgroundColor: '#FEE2E2' }]}>
              <AlertTriangle size={IconSizes.card} color="#DC2626" strokeWidth={IconStroke.regular} />
            </View>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>AI Alerts</Text>
            </View>
            <ChevronRight size={IconSizes.status} color={Colors.textSubtle} strokeWidth={IconStroke.regular} />
          </TouchableOpacity>
        </View>

        {/* ── Section: Account & Preferences ─────────────── */}
        <Text style={styles.sectionLabel}>PREFERENCES</Text>

        <View style={[styles.menuCard, Shadows.subtle]}>
          {/* Push Notifications toggle */}
          <View style={styles.menuRow}>
            <View style={[styles.menuIcon, { backgroundColor: '#F0F9FF' }]}>
              <Bell size={IconSizes.card} color="#0369A1" strokeWidth={IconStroke.regular} />
            </View>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Push Notifications</Text>
            </View>
            <Switch
              value={pushEnabled}
              disabled={savingPrefs}
              onValueChange={handleTogglePush}
              trackColor={{ false: Colors.border, true: Colors.primaryLight }}
              thumbColor={pushEnabled ? Colors.primary : Colors.textSubtle}
            />
          </View>

          <View style={styles.divider} />

          {/* Security & Password */}
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.75}
            onPress={() => navigation.navigate('ChangePassword')}
          >
            <View style={[styles.menuIcon, { backgroundColor: '#FEF9C3' }]}>
              <KeyRound size={IconSizes.card} color="#A16207" strokeWidth={IconStroke.regular} />
            </View>
            <View style={styles.menuText}>
              <Text style={styles.menuTitle}>Security & Password</Text>
            </View>
            <ChevronRight size={IconSizes.status} color={Colors.textSubtle} strokeWidth={IconStroke.regular} />
          </TouchableOpacity>
        </View>

        {/* ── Sign Out ────────────────────────────────────── */}
        <TouchableOpacity
          style={styles.signOutBtn}
          activeOpacity={0.8}
          onPress={handleSignOut}
        >
          <LogOut size={IconSizes.status} color={Colors.danger} strokeWidth={IconStroke.regular} />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>

        <Text style={styles.versionText}>Smart Energy Manager</Text>
      </ScrollView>
    </AppScreenContainer>
  );
};

const styles = StyleSheet.create({
  /* ── Top Bar ──────────────────────────────────────── */
  topBar: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  topBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  screenTitle: {
    fontSize: Typography.sizes.lg,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
    letterSpacing: 0.2,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },

  /* ── Scroll Content ───────────────────────────────── */
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: Spacing.base,
    paddingBottom: Spacing.xxl,
  },

  /* ── Profile Card ─────────────────────────────────── */
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.lg,
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
    flexShrink: 0,
  },
  avatarInitials: {
    fontSize: Typography.sizes.base,
    fontWeight: Typography.weights.bold,
    color: Colors.primary,
    letterSpacing: 0.5,
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: Typography.sizes.base,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
    lineHeight: 20,
  },
  profileEmail: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 3,
  },
  editBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    marginLeft: Spacing.sm,
    flexShrink: 0,
  },

  /* ── Section Label ────────────────────────────────── */
  sectionLabel: {
    fontSize: Typography.sizes.xxs,
    fontWeight: Typography.weights.bold,
    color: Colors.textSubtle,
    letterSpacing: 1,
    marginBottom: Spacing.sm,
    marginTop: Spacing.xs,
    paddingHorizontal: Spacing.xs,
  },

  /* ── Menu Card ────────────────────────────────────── */
  menuCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.lg,
    overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.base,
    paddingVertical: 14,
  },
  menuIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
    flexShrink: 0,
  },
  menuText: {
    flex: 1,
  },
  menuTitle: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.semibold,
    color: Colors.navy,
    lineHeight: 18,
  },
  menuDesc: {
    fontSize: Typography.sizes.xxs,
    color: Colors.textMuted,
    marginTop: 2,
    lineHeight: 15,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginLeft: Spacing.base + 38 + Spacing.md, // skip icon column
  },

  /* ── Sign Out ─────────────────────────────────────── */
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: BorderRadius.card,
    paddingVertical: 15,
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  signOutText: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.bold,
    color: Colors.danger,
  },

  /* ── Version Footer ───────────────────────────────── */
  versionText: {
    fontSize: Typography.sizes.xxs,
    color: Colors.textSubtle,
    textAlign: 'center',
    marginTop: Spacing.lg,
    letterSpacing: 0.3,
  },
});
