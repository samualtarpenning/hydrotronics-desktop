export type ScreenId =
  | "home"
  | "trends"
  | "controls"
  | "timers"
  | "video"
  | "alarms"
  | "settings"
  | "system";

export type SignalRState = "Connected" | "Connecting" | "Reconnecting" | "Disconnected";

export type DeviceKind = "lights" | "pump" | "fan" | "exhaust";

export type DayCode = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface DesktopConfig {
  apiBaseUrl: string;
  signalrHubUrl: string;
  cameraStreamUrl: string;
  displayApiBaseUrl?: string;
  displaySignalrHubUrl?: string;
  displayCameraStreamUrl?: string;
  hasApiKey: boolean;
  apiKey?: string;
}

export interface SensorReadingDto {
  metric: string;
  value: number | null;
  unit?: string;
  status?: "ok" | "warning" | "critical" | "offline" | "not_installed" | string;
  installed?: boolean;
  recordedAtUtc?: string;
  // Additive MQ135 Air Quality fields
  smoothedValue?: number | null;
  baseline24h?: number | null;
  percentOfBaseline?: number | null;
  advisoryState?: "Calibrating" | "Normal" | "Elevated" | string | null;
}

export interface CurrentReadingsDto {
  recordedAtUtc?: string;
  airTempC?: number | null;
  humidityPct?: number | null;
  vpdKpa?: number | null;
  ph?: number | null;
  ecMsCm?: number | null;
  waterTempC?: number | null;
  airQualityRaw?: number | null;
  airQualitySmoothed?: number | null;
  airQualityBaseline24h?: number | null;
  airQualityPercentOfBaseline?: number | null;
  airQualityAdvisoryState?: "Calibrating" | "Normal" | "Elevated" | string | null;
  sensors?: SensorReadingDto[];
}

export interface ActuatorOverrideDto {
  active?: boolean;
  on?: boolean;
  expiresAtUtc?: string | null;
  remainingSeconds?: number | null;
  reason?: string | null;
}

export interface ActuatorDto {
  id: string;
  deviceId?: string;
  kind: DeviceKind | string;
  name: string;
  relayIndex: number;
  on: boolean;
  online?: boolean;
  source?: string;
  reason?: string;
  turnedOnAt?: string | null;
  maxRunSeconds?: number | null;
  timer?: { remainingSeconds?: number; expiresAtUtc?: string } | null;
  mode: "Auto" | "Manual" | string;
  override?: ActuatorOverrideDto | null;
  cycle?: { onMinutes?: number; offMinutes?: number } | null;
  held?: boolean;
  heldReason?: string | null;
}

export interface TimerRuleDto {
  id: string;
  actuatorId: string;
  deviceKind: DeviceKind;
  name: string;
  enabled: boolean;
  priority: number;
  mode: "Window" | "Interval";
  daysOfWeek: DayCode[] | null;
  startTime: string | null;
  endTime: string | null;
  desiredOn: boolean;
  onSeconds: number | null;
  offSeconds: number | null;
  windowStart: string | null;
  windowEnd: string | null;
  followPhotoperiod: boolean;
}

export interface TimerPreviewSegment {
  startSecond: number;
  endSecond: number;
  mode: "Window" | "Interval" | "OverrideOn" | "OverrideOff";
  ruleId?: string;
  label?: string;
  onSeconds?: number;
  offSeconds?: number;
}

export interface TimerDevicePreview {
  deviceKind: DeviceKind;
  actuatorId?: string;
  segments: TimerPreviewSegment[];
  nextChangeAtUtc?: string | null;
  nextChangeLabel?: string | null;
}

export interface TimerPreviewResponse {
  date: string;
  devices: TimerDevicePreview[];
}

export interface CameraConfigDto {
  enabled: boolean;
  localStreamUrl?: string | null;
  proxyStreamUrl: string;
  captureLocalTimes: string[];
  lastCapturedAtUtc?: string | null;
  totalStills: number;
  streamWidth?: number;
  streamHeight?: number;
  streamFps?: number;
  mp4ExportAvailable?: boolean;
}

export interface CameraStillDto {
  id: string;
  capturedAtUtc: string;
  slot: "morning" | "evening" | "manual";
  imageUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
  tempC?: number | null;
  humidityPct?: number | null;
  vpdKpa?: number | null;
  ph?: number | null;
  lightsOn?: boolean | null;
  missed?: boolean;
}

export interface AlertDto {
  id: string;
  severity: "info" | "warning" | "critical" | "sensorFault" | string;
  category?: string;
  title?: string;
  message: string;
  metric?: string;
  value?: number | null;
  threshold?: number | null;
  unit?: string;
  createdAtUtc: string;
  clearedAtUtc?: string | null;
  acknowledgedAtUtc?: string | null;
}

export interface HistoryPointDto {
  timestampUtc: string;
  average?: number | null;
  value?: number | null;
  min?: number | null;
  max?: number | null;
}

export interface SystemTimeDto {
  utcNow: string;
  localNow?: string;
  timezone: string;
  ntpEnabled: boolean;
  ntpSynced?: boolean;
}

export interface SystemDeviceDto {
  nodeId?: string;
  name?: string;
  role?: "sensor" | "relay" | "camera" | string;
  online?: boolean;
  lastSeenUtc?: string;
  wifiSignalDbm?: number;
  uptimeSeconds?: number;
  firmwareVersion?: string;
  ipAddress?: string;
}

export interface SystemServiceDto {
  name: string;
  status: "running" | "degraded" | "stopped" | string;
  lastRunUtc?: string;
  lastError?: string | null;
}

export interface SystemStatusDto {
  version: string;
  serverTimeUtc: string;
  timezone?: string;
  uptimeSeconds?: number;
  activeAlertCount?: number;
  esp8266Online?: boolean;
  relaysOnline?: number;
  relaysTotal?: number;
  timersServiceHealthy?: boolean;
  overallHealth?: "ok" | "warning" | "critical" | string;
  healthReasons?: string[];
  serverStartedUtc?: string;
  serverUptimeSeconds?: number;
  hostUptimeSeconds?: number;
  hostname?: string;
  ipAddresses?: string[];
  wifiSsid?: string;
  wifiSignalDbm?: number;
  cpuTempC?: number;
  cpuThrottled?: boolean;
  cpuLoadPercent?: number;
  load1m?: number;
  throttledFlags?: number | string;
  underVoltage?: boolean;
  underVoltageSinceBoot?: boolean;
  supplyVolts?: number;
  memoryUsedPercent?: number;
  memoryTotalMb?: number;
  diskFreeGb?: number;
  diskUsedPercent?: number;
  filesystemReadOnly?: boolean;
  databaseSizeMb?: number;
  hostMetricsCollectedUtc?: string;
  hostMetricsStale?: boolean;
  clockSynced?: boolean;
  time?: SystemTimeDto;
  devices?: SystemDeviceDto[];
  services?: SystemServiceDto[];
  lastSensorReadingUtc?: string;
  piModel?: string;
  osVersion?: string;
  fanRpm?: number;
}

export interface SettingsMap {
  general?: Record<string, unknown>;
  camera?: Record<string, unknown>;
  airQuality?: Record<string, unknown>;
  timers?: Record<string, unknown>;
  network?: Record<string, unknown>;
  [key: string]: Record<string, unknown> | undefined;
}

export interface ProfileSetpointDto {
  id: string;
  metric: string;
  label: string;
  unit: string;
  active: boolean;
  target: number | null;
  rangeLow: number | null;
  rangeHigh: number | null;
  warningLow?: number | null;
  warningHigh?: number | null;
  basis?: string;
}

export interface CalibrationRecordDto {
  id: string;
  sensor: string;
  lastCalibratedAtUtc?: string | null;
  dueAtUtc?: string | null;
  status: "ok" | "due" | "overdue" | "not_installed";
  notes?: string;
}

declare global {
  interface Window {
    hydrotronics?: {
      getConfig: () => Promise<DesktopConfig>;
      exportMp4: (
        url: string,
        defaultFilename: string
      ) => Promise<{ saved: boolean; filePath?: string; error?: string }>;
      onExportProgress: (callback: (percent: number) => void) => () => void;
    };
  }
}
