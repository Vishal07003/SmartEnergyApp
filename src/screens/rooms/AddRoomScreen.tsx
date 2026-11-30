import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { Colors, Typography, Spacing, BorderRadius } from '../../constants/theme';
import { AppScreenContainer, AppKeyboardAwareView, Card, Input, Button, useToast, AppHeader } from '../../components/common';
import { liveApi } from '../../services/api';
import { RoomCreatePayload } from '../../services/api/backendTypes';

type Props = NativeStackScreenProps<RootStackParamList, 'AddRoom'>;

export const AddRoomScreen: React.FC<Props> = ({ route, navigation }) => {
  const { showToast } = useToast();
  const params = route.params;
  const isEditing = Boolean(params?.roomId);
  const roomId = params?.roomId;

  // Form State: strictly 2 fields (Room Name, Room Number)
  const [name, setName] = useState(params?.initialName || '');
  const [roomNumber, setRoomNumber] = useState(params?.initialRoomNumber || '');
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const validate = (): boolean => {
    const errors: Record<string, string> = {};

    const trimmedName = name.trim();
    if (!trimmedName) {
      errors.name = 'Room name is required.';
    } else if (trimmedName.length > 128) {
      errors.name = 'Room name cannot exceed 128 characters.';
    }

    const trimmedRoomNumber = roomNumber.trim();
    if (!trimmedRoomNumber) {
      errors.room_number = 'Room number is required (e.g. 101, CS-204).';
    } else if (trimmedRoomNumber.length > 32) {
      errors.room_number = 'Room number cannot exceed 32 characters.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSave = async () => {
    if (submitting) return;

    if (!validate()) {
      showToast('Please check the form for errors.', 'warning', 3000);
      return;
    }

    setSubmitting(true);
    setFieldErrors({});

    const payload: RoomCreatePayload = {
      name: name.trim(),
      room_number: roomNumber.trim().toUpperCase(),
    };

    try {
      if (isEditing && roomId) {
        await liveApi.updateRoom(roomId, payload);
        showToast(`Room "${payload.name}" updated successfully.`, 'success', 3000);
      } else {
        await liveApi.createRoom(payload);
        showToast(`Room "${payload.name}" created successfully.`, 'success', 3000);
      }
      navigation.goBack();
    } catch (err: any) {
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
        const nonField = err.data?.non_field_errors;
        if (nonField) {
          showToast(String(Array.isArray(nonField) ? nonField[0] : nonField), 'error', 3500);
        } else if (err.data?.room_number) {
          showToast(String(err.data.room_number), 'error', 3500);
        } else {
          showToast('Validation failed. Check entered details.', 'error', 3500);
        }
      } else if (status === 401) {
        showToast('Session expired. Please re-authenticate.', 'error', 3500);
      } else if (status === 403) {
        showToast('Permission denied. Cannot modify rooms.', 'error', 3500);
      } else if (status === 409) {
        showToast('A room with this number already exists.', 'error', 3500);
      } else {
        showToast(err.message || 'Unable to save room. Check connection.', 'error', 3500);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const screenTitle = isEditing ? 'Edit Room' : 'Add Room';
  const buttonTitle = submitting
    ? isEditing
      ? 'Saving Changes...'
      : 'Creating Room...'
    : isEditing
    ? 'Save Changes'
    : 'Create Room';

  return (
    <AppScreenContainer applyTopInset applyBottomInset backgroundColor={Colors.background}>
      <AppHeader
        title={screenTitle}
        onBack={() => navigation.goBack()}
      />

      <AppKeyboardAwareView contentContainerStyle={styles.scrollContent}>
        <Card style={styles.formCard}>
          {/* 1. Room Name */}
          <Input
            label="Room Name *"
            placeholder="e.g. Embedded Systems Lab"
            value={name}
            onChangeText={text => {
              setName(text);
              if (fieldErrors.name) setFieldErrors(prev => ({ ...prev, name: '' }));
            }}
            error={fieldErrors.name}
            maxLength={128}
            editable={!submitting}
            autoCapitalize="words"
            containerStyle={styles.inputContainer}
          />

          {/* 2. Room Number */}
          <Input
            label="Room Number *"
            placeholder="e.g. 101 or CS-302"
            value={roomNumber}
            onChangeText={text => {
              setRoomNumber(text.toUpperCase());
              if (fieldErrors.room_number) setFieldErrors(prev => ({ ...prev, room_number: '' }));
            }}
            error={fieldErrors.room_number}
            maxLength={32}
            editable={!submitting}
            autoCapitalize="characters"
            containerStyle={styles.inputContainer}
          />

          {/* Submit Action */}
          <View style={styles.submitContainer}>
            <Button
              title={buttonTitle}
              onPress={handleSave}
              loading={submitting}
              disabled={submitting}
            />
          </View>
        </Card>
      </AppKeyboardAwareView>
    </AppScreenContainer>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    padding: Spacing.base,
    paddingBottom: Spacing.xxl,
  },
  formCard: {
    padding: Spacing.base,
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  inputContainer: {
    marginBottom: Spacing.md,
  },
  submitContainer: {
    marginTop: Spacing.md,
  },
});
