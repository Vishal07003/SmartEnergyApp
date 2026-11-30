import { NavigatorScreenParams } from '@react-navigation/native';

export type AuthStackParamList = {
  Splash: undefined;
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
  ResetPassword: { email?: string };
};

export type MainTabParamList = {
  HomeTab: undefined;
  RoomsTab: undefined;
  DevicesTab: undefined;
  ProfileTab: undefined;
};

export type RootStackParamList = {
  Auth: NavigatorScreenParams<AuthStackParamList>;
  MainApp: NavigatorScreenParams<MainTabParamList>;
  RoomDetails: { roomId: string; roomName: string };
  AddRoom: { roomId?: string; initialName?: string; initialRoomNumber?: string } | undefined;
  DeviceDetails: { deviceId: string; deviceName: string };
  AddDevice: undefined;
  Analytics: undefined;
  Alerts: undefined;
  AlertDetails: { alertId: string; alertTitle: string };
  PersonalInfo: undefined;
  ChangePassword: undefined;
};
