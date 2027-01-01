export type ScreenId =
  | "home"
  | "trends"
  | "reports"
  | "controls"
  | "timers"
  | "video"
  | "alarms"
  | "settings"
  | "updates"
  | "system";

export type SignalRState = "Connected" | "Connecting" | "Reconnecting" | "Disconnected";

export type DeviceKind = "lights" | "pump" | "fan" | "exhaust";

/** Full English day names. The live v4.5.2 server rejects abbreviations such as "mon". */
export type DayCode =
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday"
  | "Saturday"
  | "Sunday";

export type GrowthStage = "propagation" | "vegetative" | "fruiting";
export type GardenSystem = "nft" | "ebb" | "drip";
export type TimerReplaceScope = "none" | "all" | "devices" | "devicesAndDays";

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

/** Wire shape of GET /api/readings/current and SignalR ReadingsReceived. */
export interface ReadingDto {
  deviceId?: string | null;
  metric: string;
  value: number | null;
  unit?: string | null;
  recordedAt?: string | null;
  recordedAtUtc?: string | null;
  quality?: string | null;
  derived?: boolean;
  installed?: boolean;
  smoothedValue?: number | null;
  baseline24h?: number | null;
  percentOfBaseline?: number | null;
  advisoryState?: "Calibrating" | "Normal" | "Elevated" | string | null;
}

export interface SensorReadingDto {
  metric: string;
  value: number | null;
  unit?: string;
  status?: "ok" | "warning" | "critical" | "offline" | "not_installed" | string;
  installed?: boolean;
  recordedAtUtc?: string;
  smoothedValue?: number | null;
  baseline24h?: number | null;
  percentOfBaseline?: number | null;
  advisoryState?: "Calibrating" | "Normal" | "Elevated" | string | null;
}

export interface DashboardMetricDto {
  metric: string;
  installed: boolean;
  value?: number | null;
  unit?: string | null;
  displayUnit?: string | null;
  status?: string | null;
  direction?: string | null;
  target?: number | null;
  rangeLow?: number | null;
  rangeHigh?: number | null;
  warnLow?: number | null;
  warnHigh?: number | null;
  critLow?: number | null;
  critHigh?: number | null;
  recordedAt?: string | null;
  quality?: string | null;
  derived?: boolean;
  smoothedValue?: number | null;
  baseline24h?: number | null;
  percentOfBaseline?: number | null;
  advisoryState?: string | null;
  days?: DailyStatusDto[] | null;
}

export interface DailyStatusDto {
  date?: string | null;
  status?: string | null;
}

export interface DashboardResponse {
  generatedAt?: string;
  time?: SystemTimeDto | null;
  serverVersion?: string | null;
  activeStage?: string | null;
  dayPhase?: string | null;
  overallStatus?: string | null;
  overallStatusText?: string | null;
  metrics: DashboardMetricDto[];
  readings: ReadingDto[];
  actuators: ActuatorDto[];
  activeAlerts: AlertDto[];
}

/** UI-facing snapshot after normalizing the live readings array. */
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
  byMetric?: Record<string, ReadingDto>;
  installed?: Record<string, boolean>;
}

export interface ActuatorOverrideDto {
  on?: boolean;
  endsAt?: string | null;
  remainingSeconds?: number | null;
  untilAuto?: boolean;
  /** Legacy demo/compat fields. */
  active?: boolean;
  expiresAtUtc?: string | null;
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
  timer?: {
    remainingSeconds?: number;
    expiresAtUtc?: string;
    endsAt?: string | null;
    kind?: string;
    enabled?: boolean;
    untilAuto?: boolean;
  } | null;
  mode: "Auto" | "Manual" | "auto" | "manual" | string;
  override?: ActuatorOverrideDto | null;
  cycle?: {
    onMinutes?: number;
    offMinutes?: number;
    phase?: string | null;
    remainingSeconds?: number;
    nextChangeAt?: string | null;
  } | null;
  held?: boolean;
  heldReason?: string | null;
}

export interface TimerRuleDto {
  id: string;
  /** Present on responses; omitted on writes so the server fills it from deviceKind. */
  actuatorId?: string | null;
  deviceKind: DeviceKind;
  name: string;
  enabled: boolean;
  /** Server field kept for read compatibility. Not shown or sent by the desktop. */
  priority?: number;
  mode: "Window" | "Interval";
  daysOfWeek: DayCode[] | null;
  startTime: string | null;
  endTime: string | null;
  desiredOn: boolean | null;
  onSeconds: number | null;
  offSeconds: number | null;
  windowStart: string | null;
  windowEnd: string | null;
  followPhotoperiod: boolean;
}

/** Body for POST/PUT /api/v2/timers/rules. actuatorId and priority are omitted. */
export interface TimerRuleWrite {
  deviceKind: DeviceKind;
  name: string;
  enabled: boolean;
  mode: "Window" | "Interval";
  daysOfWeek: DayCode[] | null;
  startTime?: string | null;
  endTime?: string | null;
  desiredOn?: boolean | null;
  onSeconds?: number | null;
  offSeconds?: number | null;
  windowStart?: string | null;
  windowEnd?: string | null;
  followPhotoperiod?: boolean;
  id?: string;
}

/** Alias kept for the live-contract helpers already on main. */
export type TimerRuleWriteRequest = TimerRuleWrite;

export interface TimerPreviewInterval {
  startTime: string;
  endTime: string;
  ruleId?: string;
  ruleName?: string;
  mode?: "Window" | "Interval" | string;
  desiredOn?: boolean;
}

export interface TimerPreviewSegment {
  startSecond: number;
  endSecond: number;
  on?: boolean;
  source?: "rule" | "override" | "default" | string;
  mode: "Window" | "Interval" | "OverrideOn" | "OverrideOff";
  ruleId?: string;
  ruleName?: string;
  label?: string;
  onSeconds?: number;
  offSeconds?: number;
}

export interface TimerDevicePreview {
  deviceKind: DeviceKind;
  actuatorId?: string;
  /** Live v4.5.2 preview shape. */
  intervals?: TimerPreviewInterval[];
  /** Upcoming backend preview shape (PR #16). */
  segments: TimerPreviewSegment[];
  nextChangeAtUtc?: string | null;
  nextChangeLabel?: string | null;
}

export interface TimerPreviewResponse {
  date: string;
  timeZone?: string;
  devices: TimerDevicePreview[];
}

export interface TimerBatchRequest {
  rules: TimerRuleWrite[];
  replaceExisting: TimerReplaceScope;
  dryRun: boolean;
}

export interface TimerBatchResponse {
  created: TimerRuleDto[];
  updated: TimerRuleDto[];
  deleted: string[];
  dryRun: boolean;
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

export interface ActuatorRunDto {
  actuatorId?: string;
  actuatorKind?: string | null;
  onFromUtc: string;
  toUtc: string;
}

export interface HistoryResponseDto {
  metric?: string;
  bucket?: string;
  sensorInstalled?: boolean;
  range?: string;
  points?: HistoryPointDto[];
}

export interface SystemTimeDto {
  utcNow: string;
  localNow?: string;
  timezone: string;
  ntpEnabled: boolean;
  ntpSynced?: boolean;
  timeSource?: string;
  serverUtc?: string;
  timeZoneId?: string;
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
  serverVersion?: string;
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
  updates?: Record<string, unknown>;
  [key: string]: Record<string, unknown> | undefined;
}

export type UpdateTargetId = string;

export type UpdateState =
  | "up-to-date"
  | "available"
  | "updating"
  | "failed"
  | "rolled-back"
  | "blocked"
  | "unknown";

export type UpdateStage =
  | "queued"
  | "downloading"
  | "verifying"
  | "pushing"
  | "waiting-safe-state"
  | "installing"
  | "restarting"
  | "health-check"
  | "done"
  | "failed"
  | "rolled-back"
  | "skipped";

export type UpdateJobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "partial"
  | "failed"
  | "cancelled";

export interface UpdateTargetDto {
  target: UpdateTargetId;
  displayName: string;
  installMethod?: string;
  currentVersion: string | null;
  availableVersion: string | null;
  releaseNotes: string | null;
  releaseUrl?: string | null;
  releasedUtc: string | null;
  sizeBytes: number | null;
  sha256?: string | null;
  restartRequired: boolean;
  online: boolean;
  lastCheckedUtc: string | null;
  updateState: UpdateState;
  blockedReason: string | null;
  managedByServer: boolean;
}

export interface UpdateInventoryDto {
  lastCheckedUtc: string | null;
  checkInProgress: boolean;
  activeJobId: string | null;
  serverHasInternet: boolean;
  targets: UpdateTargetDto[];
}

export interface UpdateJobTargetDto {
  target: UpdateTargetId;
  order: number;
  fromVersion: string | null;
  toVersion: string | null;
  stage: UpdateStage;
  percent: number | null;
  message?: string | null;
  errorCode: string | null;
  attempts?: number;
  startedUtc?: string | null;
  finishedUtc: string | null;
  rolledBackTo: string | null;
  seq?: number;
}

export interface UpdateJobDto {
  jobId: string;
  kind?: string;
  status: UpdateJobStatus;
  trigger?: string;
  force?: boolean;
  createdUtc?: string;
  startedUtc?: string | null;
  finishedUtc: string | null;
  cancelRequested: boolean;
  seq?: number;
  serverRestart?: {
    expected: boolean;
    startedUtc: string | null;
    backOnlineUtc: string | null;
  };
  targets: UpdateJobTargetDto[];
}

export interface UpdateJobListItemDto {
  jobId: string;
  kind?: string;
  status: UpdateJobStatus;
  trigger?: string;
  createdUtc?: string;
  finishedUtc?: string | null;
  summary?: { done: number; failed: number; rolledBack: number; skipped: number };
}

export interface UpdateInstallAcceptedDto {
  jobId: string;
  status?: string;
  createdUtc?: string;
  targets?: string[];
  statusUrl?: string;
  retryOf?: string;
}

export interface UpdateCheckAcceptedDto {
  jobId: string;
  kind: "check";
  status: string;
  startedUtc?: string;
}

export interface UpdateProgressDto {
  jobId: string;
  target: string;
  stage: UpdateStage | string;
  percent: number | null;
  error: { code: string; message?: string } | null;
  seq: number;
  timestampUtc: string;
}

export interface UpdateJobCompletedDto {
  jobId: string;
  status: UpdateJobStatus | string;
  finishedUtc?: string;
  targets?: Array<{
    target: string;
    stage: string;
    fromVersion?: string | null;
    toVersion?: string | null;
    errorCode?: string | null;
  }>;
  serverVersion?: string | null;
}

export interface UpdatesAvailableDto {
  checkedUtc?: string;
  targets: Array<{
    target: string;
    currentVersion?: string | null;
    availableVersion?: string | null;
  }>;
}

export type UpdateAutoCheck = "off" | "hourly" | "daily" | "weekly";
export type UpdateBusyPolicy = "wait" | "skip" | "proceed";

export interface UpdateInstallWindowDto {
  start: string;
  end: string;
  timeZone: string;
}

export interface UpdateSettingsDto {
  autoCheck: UpdateAutoCheck;
  installWindow: UpdateInstallWindowDto | null;
  autoInstall: boolean;
  skipWhileActuatorsBusy: boolean;
  busyPolicy: UpdateBusyPolicy;
  busyWaitMaxMinutes: number;
  channel: "stable";
}

export interface DesktopUpdateStatus {
  state: "idle" | "checking" | "available" | "downloading" | "ready" | "error" | "unsupported";
  currentVersion: string;
  availableVersion: string | null;
  percent: number | null;
  releaseNotes: string | null;
  errorCode: string | null;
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
      getAppVersion?: () => Promise<string>;
      splashPainted?: () => void;
      checkDesktopUpdate?: () => Promise<DesktopUpdateStatus>;
      downloadDesktopUpdate?: () => Promise<DesktopUpdateStatus>;
      installDesktopUpdate?: () => Promise<void>;
      getDesktopUpdateStatus?: () => Promise<DesktopUpdateStatus>;
      onDesktopUpdateStatus?: (callback: (status: DesktopUpdateStatus) => void) => () => void;
    };
  }
}
