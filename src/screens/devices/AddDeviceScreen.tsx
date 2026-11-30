import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ArrowLeft, Check, ChevronDown } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { Colors, Typography, Spacing, BorderRadius } from '../../constants/theme';
import { AppScreenContainer, AppKeyboardAwareView, Card, Input, Button, useToast, AppHeader } from '../../components/common';
import { liveApi } from '../../services/api';
import { Room } from '../../types';
import { DeviceCreatePayload } from '../../services/api/backendTypes';

type Props = NativeStackScreenProps<RootStackParamList, 'AddDevice'>;

const SUPPORTED_DEVICE_TYPES = [
  { key: 'ESP32_NODE', label: 'ESP32 Node' },
  { key: 'RELAY_MODULE', label: 'Relay Module' },
  { key: 'SMART_POWER_SOCKET', label: 'Smart Socket' },
  { key: 'CURRENT_SENSOR', label: 'Current Sensor' },
  { key: 'LIGHTING_BANK', label: 'Lighting Bank' },
  { key: 'HVAC_FAN_CONTROLLER', label: 'HVAC Controller' },
] as const;

export const AddDeviceScreen: React.FC<Props> = ({ navigation }) => {
  const { showToast } = useToast();

  // Form State: 4 required fields
  const [name, setName] = useState('');
  const [hardwareId, setHardwareId] = useState('');
  const [deviceType, setDeviceType] = useState<string>('ESP32_NODE');
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);

  // Room picker and UI state
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const loadRooms = async () => {
    setLoadingRooms(true);
    setRoomsError(null);
    try {
      const roomList = await liveApi.getRooms();
      setRooms(roomList);
      if (roomList.length > 0 && selectedRoomId === null) {
        setSelectedRoomId(parseInt(roomList[0].id, 10));
      }
    } catch (err: any) {
      setRoomsError('Failed to load campus rooms. Please retry.');
    } finally {
      setLoadingRooms(false);
    }
  };

  useEffect(() => {
    loadRooms();
  }, []);

  const validate = (): boolean => {
    const errors: Record<string, string> = {};

    const trimmedName = name.trim();
    if (!trimmedName) {
      errors.name = 'Device name is required.';
    } else if (trimmedName.length > 128) {
      errors.name = 'Device name cannot exceed 128 characters.';
    }

    const trimmedHardwareId = hardwareId.trim();
    if (!trimmedHardwareId) {
      errors.hardware_id = 'Hardware ID is required (e.g. ESP32-CS-101-01).';
    } else if (trimmedHardwareId.length > 64) {
      errors.hardware_id = 'Hardware ID cannot exceed 64 characters.';
    }

    if (!selectedRoomId) {
      errors.room = 'Please select an assigned room.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleRegister = async () => {
    if (submitting) return;

    if (!validate()) {
      showToast('Please check the form for errors.', 'warning', 3000);
      return;
    }

    setSubmitting(true);
    setFieldErrors({});

    const payload: DeviceCreatePayload = {
      name: name.trim(),
      hardware_id: hardwareId.trim().toUpperCase(),
      device_type: deviceType,
      room: selectedRoomId!,
    };

    try {
      await liveApi.registerDevice(payload);
      showToast(`Device "${payload.name}" registered successfully.`, 'success', 3000);
      navigation.goBack();
    } catch (err: any) {
      // Map backend validation errors if present
      if (err.data && typeof err.data === 'object') {
        const beErrors: Record<string, string> = {};
        Object.entries(err.data).forEach(([key, val]) => {
          if (Array.isArray(val) && val.length > 0) {
            beErrors[key] = String(val[0]);
          } else if (typeof val === 'string') {
            beErrors[key] = val;
          }
        });
        setFieldErrors(beErrors);
      }

      const status = err.status;
      if (status === 400) {
        showToast(
          err.data?.hardware_id
            ? String(err.data.hardware_id)
            : 'Validation failed. Check entered details.',
          'error',
          3500
        );
      } else if (status === 401) {
        showToast('Session expired. Please re-authenticate.', 'error', 3500);
      } else if (status === 403) {
        showToast('Permission denied. Cannot register devices.', 'error', 3500);
      } else if (status === 404) {
        showToast('Selected room not found.', 'error', 3500);
      } else if (status === 409) {
        showToast('A device with this Hardware ID already exists.', 'error', 3500);
      } else {
        showToast(err.message || 'Unable to register device. Check connection.', 'error', 3500);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppScreenContainer applyTopInset applyBottomInset backgroundColor={Colors.background}>
      <AppHeader
        title="Add Device"
        onBack={() => navigation.goBack()}
      />

      <AppKeyboardAwareView contentContainerStyle={styles.scrollContent}>
        {/* Single Minimal Form Card */}
        <Card style={styles.formCard}>
          {/* 1. Device Name */}
          <Input
            label="Device Name *"
            value={name}
            onChangeText={val => {
              setName(val);
              if (fieldErrors.name) setFieldErrors(prev => ({ ...prev, name: '' }));
            }}
            placeholder="e.g. Lab 101 Main Lighting Bank"
            maxLength={128}
            editable={!submitting}
            error={fieldErrors.name}
          />

          {/* 2. Hardware ID */}
          <Input
            label="Hardware ID *"
            value={hardwareId}
            onChangeText={val => {
              setHardwareId(val.toUpperCase());
              if (fieldErrors.hardware_id) setFieldErrors(prev => ({ ...prev, hardware_id: '' }));
            }}
            placeholder="e.g. ESP32-CS-101-01"
            autoCapitalize="characters"
            maxLength={64}
            editable={!submitting}
            error={fieldErrors.hardware_id}
          />

          {/* 3. Device Type */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Device Type *</Text>
            <View style={styles.typeGrid}>
              {SUPPORTED_DEVICE_TYPES.map(type => {
                const isSelected = deviceType === type.key;
                return (
                  <TouchableOpacity
                    key={type.key}
                    style={[styles.typeChip, isSelected && styles.typeChipSelected]}
                    onPress={() => setDeviceType(type.key)}
                    activeOpacity={0.75}
                    disabled={submitting}
                  >
                    <Text style={[styles.typeChipText, isSelected && styles.typeChipTextSelected]}>
                      {type.label}
                    </Text>
                    {isSelected && <Check size={14} color={Colors.surface} style={styles.chipCheck} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* 4. Assigned Room */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Assigned Room *</Text>
            {loadingRooms ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={Colors.primary} />
                <Text style={styles.loadingText}>Loading rooms...</Text>
              </View>
            ) : roomsError ? (
              <View style={styles.errorRow}>
                <Text style={styles.errorText}>{roomsError}</Text>
                <TouchableOpacity onPress={loadRooms} activeOpacity={0.7}>
                  <Text style={styles.retryText}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : rooms.length === 0 ? (
              <Text style={styles.emptyText}>No available rooms found.</Text>
            ) : (
              <View style={styles.roomsList}>
                {rooms.map(room => {
                  const rId = parseInt(room.id, 10);
                  const isSelected = selectedRoomId === rId;
                  return (
                    <TouchableOpacity
                      key={room.id}
                      style={[styles.roomItem, isSelected && styles.roomItemSelected]}
                      onPress={() => {
                        setSelectedRoomId(rId);
                        if (fieldErrors.room) setFieldErrors(prev => ({ ...prev, room: '' }));
                      }}
                      activeOpacity={0.75}
                      disabled={submitting}
                    >
                      <View style={[styles.radioCircle, isSelected && styles.radioCircleSelected]}>
                        {isSelected && <View style={styles.radioDot} />}
                      </View>
                      <View style={styles.roomMeta}>
                        <Text style={[styles.roomName, isSelected && styles.roomNameSelected]}>
                          {room.name}
                        </Text>
                        <Text style={styles.roomDetail}>
                          Room {room.roomNumber}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
            {fieldErrors.room ? <Text style={styles.errorText}>{fieldErrors.room}</Text> : null}
          </View>

          {/* Submit Action Button inside Card */}
          <Button
            title={submitting ? 'Registering...' : 'Register Device'}
            onPress={handleRegister}
            disabled={submitting}
            loading={submitting}
            variant="primary"
            style={styles.submitBtn}
          />
        </Card>
      </AppKeyboardAwareView>
    </AppScreenContainer>
  );
};

const styles = StyleSheet.create({
  topHeader: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    fontSize: Typography.sizes.base,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
  },
  spacer: {
    width: 36,
  },
  scrollContent: {
    padding: Spacing.base,
    paddingBottom: Spacing.xl,
  },
  formCard: {
    padding: Spacing.base,
  },
  fieldGroup: {
    marginBottom: Spacing.base,
  },
  fieldLabel: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.medium,
    color: Colors.textMain,
    marginBottom: Spacing.xs,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 9,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  typeChipSelected: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  typeChipText: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.medium,
    color: Colors.textMain,
  },
  typeChipTextSelected: {
    color: Colors.textInverse,
    fontWeight: Typography.weights.bold,
  },
  chipCheck: {
    marginLeft: 6,
  },
  roomsList: {
    gap: Spacing.xs,
  },
  roomItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.sm,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  roomItemSelected: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryLight,
  },
  radioCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: Colors.borderDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.sm,
  },
  radioCircleSelected: {
    borderColor: Colors.primary,
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
  },
  roomMeta: {
    flex: 1,
  },
  roomName: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.semibold,
    color: Colors.navy,
  },
  roomNameSelected: {
    color: Colors.primaryDark,
  },
  roomDetail: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    marginTop: 1,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  loadingText: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.xs,
  },
  errorText: {
    fontSize: Typography.sizes.xs,
    color: Colors.danger,
    marginTop: 4,
  },
  retryText: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.bold,
    color: Colors.primary,
  },
  emptyText: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    paddingVertical: Spacing.xs,
  },
  submitBtn: {
    marginTop: Spacing.sm,
    minHeight: 48,
  },
});
