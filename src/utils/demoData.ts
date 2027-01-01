import {
  ActuatorDto,
  AlertDto,
  CalibrationRecordDto,
  CameraConfigDto,
  CameraStillDto,
  CurrentReadingsDto,
  HistoryPointDto,
  ProfileSetpointDto,
  SettingsMap,
  SystemStatusDto,
  SystemTimeDto,
  TimerPreviewResponse,
  TimerRuleDto,
  DashboardMetricDto,
  ActuatorRunDto,
} from "../types/api";

export const DEMO_NOW_TIMERS = new Date(2026, 11, 22, 22, 15, 0);
export const DEMO_NOW_REFRESH = new Date("2026-12-31T22:05:00Z");
export const DEMO_NOW_LIVE7D = new Date("2026-12-31T23:58:00Z");
export const DEMO_NOW_VIDEO = new Date("2026-12-22T18:42:18-06:00");
export const DEMO_NOW_CONTROLS = new Date("2026-12-22T18:56:00-06:00");
export const DEMO_NOW_PENDING = new Date(2026, 11, 22, 19, 31, 0);
export const DEMO_NOW_TIMEOUT = new Date(2026, 11, 22, 19, 32, 0);
export const DEMO_LAST_CONNECTED = new Date("2026-12-22T18:52:00-06:00");

export const DEMO_SYSTEM_STATUS: SystemStatusDto = {
  version: "1.0.0+e24cf2bf",
  serverVersion: "4.5.2",
  serverTimeUtc: "2026-12-23T02:03:00Z",
  timezone: "America/Chicago",
  uptimeSeconds: 412890,
  activeAlertCount: 2,
  esp8266Online: true,
  relaysOnline: 4,
  relaysTotal: 4,
  timersServiceHealthy: true,
  overallHealth: "ok",
  serverStartedUtc: "2026-12-17T23:47:00Z",
  serverUptimeSeconds: 412890,
  hostUptimeSeconds: 518400,
  hostname: "hydrotronics-server",
  ipAddresses: ["192.168.1.112"],
  wifiSsid: "homeinternet",
  wifiSignalDbm: -52,
  cpuTempC: 48,
  cpuThrottled: false,
  cpuLoadPercent: 18,
  load1m: 0.42,
  memoryUsedPercent: 28.7,
  memoryTotalMb: 3789,
  diskFreeGb: 41.7,
  diskUsedPercent: 24.1,
  filesystemReadOnly: false,
  databaseSizeMb: 1.8,
  hostMetricsCollectedUtc: "2026-12-22T18:27:50Z",
  hostMetricsStale: false,
  clockSynced: true,
  lastSensorReadingUtc: "2026-12-22T18:27:48Z",
  devices: [
    {
      nodeId: "esp-01",
      name: "Garden Relays",
      role: "relay",
      online: true,
      lastSeenUtc: "2026-12-22T18:27:56Z",
      ipAddress: "192.168.1.50",
    },
    {
      nodeId: "esp-sensor",
      name: "Sensor Board",
      role: "sensor",
      online: true,
      lastSeenUtc: "2026-12-22T18:27:48Z",
      wifiSignalDbm: -58,
      ipAddress: "192.168.1.189",
    },
    {
      nodeId: "cam-01",
      name: "Camera",
      role: "camera",
      online: true,
      ipAddress: "192.168.1.135",
    },
  ],
  services: [
    {
      name: "TimersService",
      status: "running",
      lastRunUtc: "2026-12-22T18:27:58Z",
    },
  ],
};

export const DEMO_LATENCY_HISTORY = [76, 91, 68, 88, 73, 95, 80, 84];

export const DEMO_SYSTEM_TIME: SystemTimeDto = {
  utcNow: "2026-12-23T02:03:00Z",
  localNow: "2026-12-22T20:03:00-06:00",
  timezone: "America/Chicago",
  ntpEnabled: true,
  ntpSynced: true,
};

export const DEMO_READINGS: CurrentReadingsDto = {
  recordedAtUtc: "2026-12-22T18:42:00Z",
  airTempC: 22.44, // 72.4 °F
  humidityPct: 81,
  vpdKpa: 0.52,
  ph: 5.9,
  ecMsCm: null,
  waterTempC: null,
  airQualityRaw: 318,
  airQualitySmoothed: 312,
  airQualityBaseline24h: 305,
  airQualityPercentOfBaseline: 102.3,
  airQualityAdvisoryState: "Normal",
};

export const DEMO_PENDING_ACTUATORS: ActuatorDto[] = [
  {
    id: "act-lights",
    deviceId: "esp-01",
    kind: "lights",
    name: "Lights",
    relayIndex: 0,
    on: false,
    online: true,
    mode: "manual",
    source: "Override",
    reason: "Manual override.",
    turnedOnAt: null,
    override: { on: false, remainingSeconds: 1200, untilAuto: false },
  },
  {
    id: "act-pump",
    deviceId: "esp-01",
    kind: "pump",
    name: "Pumps",
    relayIndex: 1,
    on: false,
    online: true,
    mode: "manual",
    source: "Override",
    reason: "Manual override.",
    turnedOnAt: null,
    override: { on: false, remainingSeconds: 900, untilAuto: false },
  },
  {
    id: "act-fan",
    deviceId: "esp-01",
    kind: "fan",
    name: "Fans",
    relayIndex: 2,
    on: true,
    online: true,
    mode: "manual",
    source: "Override",
    reason: "Manual override.",
    turnedOnAt: "2026-12-22T18:10:00Z",
    override: { on: true, remainingSeconds: 1440, untilAuto: false },
  },
  {
    id: "act-exhaust",
    deviceId: "esp-01",
    kind: "exhaust",
    name: "Exhaust",
    relayIndex: 3,
    on: false,
    online: false,
    mode: "manual",
    source: "Override",
    reason: "Relay node is offline.",
    turnedOnAt: null,
    override: { on: false, remainingSeconds: 720, untilAuto: false },
  },
];

export const DEMO_TIMEOUT_ACTUATORS: ActuatorDto[] = [
  { ...DEMO_PENDING_ACTUATORS[0] },
  { ...DEMO_PENDING_ACTUATORS[1] },
  { ...DEMO_PENDING_ACTUATORS[2], on: true, reason: "Manual override." },
  { ...DEMO_PENDING_ACTUATORS[3] },
];

export const DEMO_ACTUATORS: ActuatorDto[] = [
  {
    id: "act-lights",
    deviceId: "esp-01",
    kind: "lights",
    name: "Lights",
    relayIndex: 0,
    on: true,
    online: true,
    mode: "Auto",
    source: "TimerRule",
    reason: "Daylight window",
    turnedOnAt: "2026-12-22T12:00:00Z",
    override: null,
  },
  {
    id: "act-pump",
    deviceId: "esp-01",
    kind: "pump",
    name: "Pumps",
    relayIndex: 1,
    on: false,
    online: true,
    mode: "Auto",
    source: "TimerRule",
    reason: "Between pulses",
    turnedOnAt: "2026-12-22T18:28:00Z",
    override: null,
  },
  {
    id: "act-fan",
    deviceId: "esp-01",
    kind: "fan",
    name: "Fans",
    relayIndex: 2,
    on: true,
    online: true,
    mode: "Manual",
    source: "Override",
    reason: "Manual ON · until 12:52 PM",
    turnedOnAt: "2026-12-22T18:10:00Z",
    override: {
      on: true,
      endsAt: "2026-12-22T18:52:00Z",
      remainingSeconds: 1440,
      untilAuto: false,
      reason: "Manual ON · until 12:52 PM",
    },
  },
  {
    id: "act-exhaust",
    deviceId: "esp-01",
    kind: "exhaust",
    name: "Exhaust",
    relayIndex: 3,
    on: false,
    online: true,
    mode: "Manual",
    source: "Override",
    reason: "Manual OFF · 12 min left",
    turnedOnAt: null,
    override: {
      on: false,
      endsAt: "2026-12-22T18:40:00Z",
      remainingSeconds: 720,
      untilAuto: false,
      reason: "Manual OFF · 12 min left",
    },
  },
];

export const DEMO_TIMER_RULES: TimerRuleDto[] = [
  {
    id: "rule-lights-1",
    actuatorId: "act-lights",
    deviceKind: "lights",
    name: "Daylight",
    enabled: true,
    priority: 1,
    mode: "Window",
    daysOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    startTime: "06:00:00",
    endTime: "20:00:00",
    desiredOn: true,
    onSeconds: null,
    offSeconds: null,
    windowStart: null,
    windowEnd: null,
    followPhotoperiod: false,
  },
  {
    id: "rule-pump-1",
    actuatorId: "act-pump",
    deviceKind: "pump",
    name: "Day pulse",
    enabled: true,
    priority: 1,
    mode: "Interval",
    daysOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    startTime: null,
    endTime: null,
    desiredOn: true,
    onSeconds: 45,
    offSeconds: 855,
    windowStart: "06:00:00",
    windowEnd: "20:00:00",
    followPhotoperiod: false,
  },
  {
    id: "rule-pump-2",
    actuatorId: "act-pump",
    deviceKind: "pump",
    name: "Night pulse",
    enabled: true,
    priority: 2,
    mode: "Interval",
    daysOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    startTime: null,
    endTime: null,
    desiredOn: true,
    onSeconds: 30,
    offSeconds: 2670,
    windowStart: "20:00:00",
    windowEnd: "06:00:00",
    followPhotoperiod: false,
  },
  {
    id: "rule-fan-1",
    actuatorId: "act-fan",
    deviceKind: "fan",
    name: "Day circulation",
    enabled: true,
    priority: 1,
    mode: "Interval",
    daysOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    startTime: null,
    endTime: null,
    desiredOn: true,
    onSeconds: 300,
    offSeconds: 1500,
    windowStart: "06:00:00",
    windowEnd: "20:00:00",
    followPhotoperiod: false,
  },
  {
    id: "rule-exhaust-1",
    actuatorId: "act-exhaust",
    deviceKind: "exhaust",
    name: "Daytime exhaust",
    enabled: true,
    priority: 1,
    mode: "Window",
    daysOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    startTime: "07:00:00",
    endTime: "20:00:00",
    desiredOn: true,
    onSeconds: null,
    offSeconds: null,
    windowStart: null,
    windowEnd: null,
    followPhotoperiod: false,
  },
];

export const DEMO_TIMER_PREVIEW: TimerPreviewResponse = {
  date: "2026-12-22",
  devices: [
    {
      deviceKind: "lights",
      actuatorId: "act-lights",
      segments: [
        {
          startSecond: 6 * 3600,
          endSecond: 20 * 3600,
          on: true,
          mode: "Window",
          ruleId: "rule-lights-1",
          label: "ON 06:00 – 20:00",
        },
      ],
      nextChangeLabel: "OFF at 8:00 PM",
    },
    {
      deviceKind: "pump",
      actuatorId: "act-pump",
      segments: [
        {
          startSecond: 0,
          endSecond: 6 * 3600,
          on: true,
          mode: "Interval",
          ruleId: "rule-pump-2",
          onSeconds: 30,
          offSeconds: 2670,
        },
        {
          startSecond: 6 * 3600,
          endSecond: 20 * 3600,
          on: true,
          mode: "Interval",
          ruleId: "rule-pump-1",
          onSeconds: 45,
          offSeconds: 855,
        },
        {
          startSecond: 20 * 3600,
          endSecond: 24 * 3600,
          on: true,
          mode: "Interval",
          ruleId: "rule-pump-2",
          onSeconds: 30,
          offSeconds: 2670,
        },
      ],
      nextChangeLabel: "next pulse 12:30 PM",
    },
    {
      deviceKind: "fan",
      actuatorId: "act-fan",
      segments: [
        {
          startSecond: 6 * 3600,
          endSecond: 12 * 3600 + 28 * 60,
          on: true,
          mode: "Interval",
          ruleId: "rule-fan-1",
          onSeconds: 300,
          offSeconds: 1500,
        },
        {
          startSecond: 12 * 3600 + 28 * 60,
          endSecond: 24 * 3600,
          on: true,
          mode: "OverrideOn",
          label: "Manual ON · until 12:52 PM",
        },
      ],
      nextChangeLabel: "returns to Auto 12:52 PM",
    },
    {
      deviceKind: "exhaust",
      actuatorId: "act-exhaust",
      segments: [
        {
          startSecond: 7 * 3600,
          endSecond: 12 * 3600 + 28 * 60,
          on: true,
          mode: "Window",
          ruleId: "rule-exhaust-1",
          label: "ON 07:00 – 20:00",
        },
        {
          startSecond: 12 * 3600 + 28 * 60,
          endSecond: 24 * 3600,
          on: false,
          mode: "OverrideOff",
          label: "Manual OFF · 12 min left",
        },
      ],
      nextChangeLabel: "returns to Auto 12:40 PM",
    },
  ],
};

export const DEMO_CAMERA_CONFIG: CameraConfigDto = {
  enabled: true,
  localStreamUrl: "http://192.168.10.2:8080/api/camera/stream",
  proxyStreamUrl: "/api/camera/stream",
  captureLocalTimes: ["06:00", "18:00"],
  lastCapturedAtUtc: "2026-12-23T00:00:00Z",
  totalStills: 58,
  streamWidth: 1280,
  streamHeight: 720,
  streamFps: 10,
  mp4ExportAvailable: true,
};

function buildDemoStills(): CameraStillDto[] {
  const stills: CameraStillDto[] = [];
  // 14 days: Dec 9 to Dec 22 (28 slots, with Dec 13 evening missed)
  const dayImages = [
    "./demo/tent-day01.jpg",
    "./demo/stage-early.jpg",
    "./demo/stage-mid.jpg",
    "./demo/stage-late.jpg",
    "./demo/tent-live.jpg",
  ];

  let idx = 1;
  for (let day = 9; day <= 22; day++) {
    const stageImg = dayImages[Math.min(dayImages.length - 1, Math.floor(((day - 9) / 14) * dayImages.length))];
    const dateStr = `2026-12-${String(day).padStart(2, "0")}`;

    // Morning 6:00 AM CT -> 12:00Z
    stills.push({
      id: `still-${idx++}`,
      capturedAtUtc: `${dateStr}T12:00:00Z`,
      slot: "morning",
      imageUrl: stageImg,
      sizeBytes: 398 * 1024 + day * 1024,
      width: 1280,
      height: 720,
      tempC: 21.6 + (day % 3) * 0.3,
      humidityPct: 65 + (day % 5),
      vpdKpa: 0.78,
      ph: 5.8,
      lightsOn: true,
    });

    // Evening 6:00 PM CT -> next day 00:00Z
    const nextDayStr = `2026-12-${String(day + 1).padStart(2, "0")}`;
    const isMissed = day === 13;
    const isDec16 = day === 16;
    stills.push({
      id: `still-${idx++}`,
      capturedAtUtc: `${nextDayStr}T00:00:00Z`,
      slot: "evening",
      imageUrl: isDec16 ? "./demo/stage-mid.jpg" : "./demo/stage-evening.jpg",
      sizeBytes: isDec16 ? 412 * 1024 : 384 * 1024 + day * 1200,
      width: 1280,
      height: 720,
      tempC: isDec16 ? 22.11 : 22.0 + (day % 4) * 0.2, // 71.8 °F on Dec 16
      humidityPct: isDec16 ? 68 : 70 + (day % 6),
      vpdKpa: 0.72,
      ph: isDec16 ? 5.8 : 5.9,
      lightsOn: true,
      missed: isMissed,
    });
  }
  return stills;
}

export const DEMO_STILLS: CameraStillDto[] = buildDemoStills();

export const DEMO_ALERTS: AlertDto[] = [
  {
    id: "alert-1",
    severity: "warning",
    category: "crop",
    title: "Humidity high",
    message: "Garden humidity 81% exceeds fruiting target ceiling of 70%",
    metric: "humidity",
    value: 81,
    threshold: 70,
    unit: "%",
    createdAtUtc: "2026-12-22T18:14:00Z",
    acknowledgedAtUtc: null,
  },
  {
    id: "alert-2",
    severity: "warning",
    category: "maintenance",
    title: "pH calibration due soon",
    message: "Atlas pH probe last calibrated 26 days ago",
    metric: "ph",
    value: 26,
    threshold: 30,
    unit: "days",
    createdAtUtc: "2026-12-22T14:00:00Z",
    acknowledgedAtUtc: null,
  },
  {
    id: "alert-3",
    severity: "info",
    category: "actuator",
    title: "Manual override expired",
    message: "Exhaust returned to Auto schedule",
    createdAtUtc: "2026-12-21T21:00:00Z",
    clearedAtUtc: "2026-12-21T21:00:00Z",
    acknowledgedAtUtc: "2026-12-21T21:05:00Z",
  },
];

function historyAround(now: Date, hours: number, valueAt: (i: number, n: number) => number | null): HistoryPointDto[] {
  const n = hours;
  return Array.from({ length: n }, (_, i) => ({
    timestampUtc: new Date(now.getTime() - (n - 1 - i) * 3_600_000).toISOString(),
    average: valueAt(i, n),
  }));
}

export const DEMO_HISTORY: Record<string, HistoryPointDto[]> = {
  airTempC: historyAround(DEMO_NOW_TIMERS, 24, (i) => 20.5 + Math.sin((i / 24) * Math.PI * 2 - 1.2) * 2.1),
  humidityPct: historyAround(DEMO_NOW_TIMERS, 24, (i) => 66 + Math.cos((i / 24) * Math.PI * 2) * 11),
  vpdKpa: historyAround(DEMO_NOW_TIMERS, 24, (i) => 0.72 + Math.sin((i / 24) * Math.PI * 2) * 0.18),
  ph: historyAround(DEMO_NOW_TIMERS, 24, (i) => 5.85 + Math.sin(i * 0.4) * 0.1),
};

export const DEMO_REFRESH_READINGS: CurrentReadingsDto = {
  recordedAtUtc: DEMO_NOW_REFRESH.toISOString(),
  airTempC: 24.777777, // 76.6 °F
  humidityPct: 28,
  vpdKpa: 2.26,
  ph: null,
  ecMsCm: null,
  waterTempC: null,
  airQualityRaw: 21,
  airQualitySmoothed: 21,
  airQualityBaseline24h: 12,
  airQualityPercentOfBaseline: 111,
  airQualityAdvisoryState: "Normal",
};

export const DEMO_REFRESH_ACTUATORS: ActuatorDto[] = [
  {
    id: "act-lights",
    deviceId: "esp-01",
    kind: "lights",
    name: "Lights",
    relayIndex: 0,
    on: true,
    online: true,
    mode: "Auto",
    source: "TimerRule",
    reason: "v2 timer Rule 1",
    turnedOnAt: "2026-12-31T12:00:00Z",
    override: null,
  },
  {
    id: "act-pump",
    deviceId: "esp-01",
    kind: "pump",
    name: "Pump",
    relayIndex: 1,
    on: false,
    online: true,
    mode: "Auto",
    source: "Safety",
    reason: "Max continuous run time of 900s exceeded.",
    turnedOnAt: null,
    override: null,
  },
  {
    id: "act-fan",
    deviceId: "esp-01",
    kind: "fan",
    name: "Fan",
    relayIndex: 2,
    on: false,
    online: true,
    mode: "Auto",
    source: "Override",
    reason: "Manual override.",
    turnedOnAt: null,
    override: null,
  },
  {
    id: "act-exhaust",
    deviceId: "esp-01",
    kind: "exhaust",
    name: "Exhaust",
    relayIndex: 3,
    on: false,
    online: true,
    mode: "Auto",
    source: "Override",
    reason: "Manual override.",
    turnedOnAt: null,
    override: null,
  },
];

export function demoPerfHistory(now: Date): Record<string, HistoryPointDto[]> {
  const points = 30 * 24 * 12;
  const step = 5 * 60_000;
  const build = (valueAt: (i: number) => number): HistoryPointDto[] =>
    Array.from({ length: points }, (_, i) => ({
      timestampUtc: new Date(now.getTime() - (points - 1 - i) * step).toISOString(),
      average: valueAt(i),
    }));
  return {
    airTempC: build((i) => 21.5 + Math.sin(i / 80) * 1.6),
    humidityPct: build((i) => 58 + Math.cos(i / 70) * 8),
    vpdKpa: build((i) => 1.05 + Math.sin(i / 90) * 0.18),
    ph: build((i) => 5.8 + Math.sin(i / 50) * 0.04),
  };
}

export const DEMO_REFRESH_HISTORY: Record<string, HistoryPointDto[]> = {
  airTempC: historyAround(DEMO_NOW_REFRESH, 24, (i, n) => {
    const t = i / (n - 1);
    return 21.2 + t * 3.4 + Math.sin(i * 0.7) * 0.35;
  }),
  humidityPct: historyAround(DEMO_NOW_REFRESH, 24, (i, n) => {
    const t = i / (n - 1);
    return 62 - t * 34 + Math.sin(i * 0.5) * 1.4;
  }),
  vpdKpa: historyAround(DEMO_NOW_REFRESH, 24, (i, n) => {
    const t = i / (n - 1);
    return 0.9 + t * 1.36 + Math.sin(i * 0.4) * 0.04;
  }),
  ph: historyAround(DEMO_NOW_REFRESH, 24, (i) => (i < 16 ? 5.8 + Math.sin(i * 0.3) * 0.05 : null)),
};

export const DEMO_REFRESH_RUNS: Record<string, ActuatorRunDto[]> = {
  "act-lights": [
    { actuatorId: "act-lights", actuatorKind: "lights", onFromUtc: "2026-12-30T22:05:00Z", toUtc: "2026-12-31T04:00:00Z" },
    { actuatorId: "act-lights", actuatorKind: "lights", onFromUtc: "2026-12-31T12:00:00Z", toUtc: "2026-12-31T22:05:00Z" },
  ],
  "act-pump": [
    { actuatorId: "act-pump", actuatorKind: "pump", onFromUtc: "2026-12-31T13:00:00Z", toUtc: "2026-12-31T13:04:00Z" },
    { actuatorId: "act-pump", actuatorKind: "pump", onFromUtc: "2026-12-31T16:00:00Z", toUtc: "2026-12-31T16:04:00Z" },
    { actuatorId: "act-pump", actuatorKind: "pump", onFromUtc: "2026-12-31T19:00:00Z", toUtc: "2026-12-31T19:04:00Z" },
  ],
  "act-fan": [
    { actuatorId: "act-fan", actuatorKind: "fan", onFromUtc: "2026-12-31T12:00:00Z", toUtc: "2026-12-31T22:05:00Z" },
  ],
  "act-exhaust": [
    { actuatorId: "act-exhaust", actuatorKind: "exhaust", onFromUtc: "2026-12-31T18:00:00Z", toUtc: "2026-12-31T22:05:00Z" },
  ],
};

export const DEMO_REFRESH_ALERTS: AlertDto[] = [
  {
    id: "alert-r1",
    severity: "critical",
    category: "crop",
    title: "VPD critical high",
    message: "VPD is above the fruiting ceiling",
    metric: "vpd",
    createdAtUtc: "2026-12-31T21:55:00Z",
    acknowledgedAtUtc: null,
  },
  {
    id: "alert-r2",
    severity: "critical",
    category: "crop",
    title: "Humidity critical low",
    message: "Garden humidity 28% is below the fruiting floor",
    metric: "humidity",
    createdAtUtc: "2026-12-31T19:05:00Z",
    acknowledgedAtUtc: null,
  },
  {
    id: "alert-r3",
    severity: "critical",
    category: "sensor",
    title: "pH probe fault",
    message: "pH probe has no valid reading",
    metric: "ph",
    createdAtUtc: "2026-12-31T14:12:00Z",
    acknowledgedAtUtc: null,
  },
  {
    id: "alert-r4",
    severity: "warning",
    category: "crop",
    title: "Air temp high warning",
    message: "Air temp is above the fruiting target",
    metric: "temperature",
    createdAtUtc: "2026-12-31T01:30:00Z",
    clearedAtUtc: "2026-12-31T02:10:00Z",
    acknowledgedAtUtc: "2026-12-31T02:12:00Z",
  },
];

export const DEMO_SETTINGS: SettingsMap = {
  general: {
    tentName: "Strawberry Garden 1",
    temperatureUnit: "F",
    activeStage: "Fruiting",
    cultivar: "Day-neutral (Albion)",
  },
  camera: {
    enabled: true,
    captureMorning: "06:00",
    captureEvening: "18:00",
    jpegQuality: 85,
    retentionDays: 90,
  },
  airQuality: {
    smoothingWindowMinutes: 5,
    baselineHours: 24,
    elevatedThresholdPct: 110,
    normalReturnPct: 107,
    holdMinutes: 3,
  },
  timers: {
    servicePort: 8081,
    maxRulesPerDevice: 8,
    failSafeMaxPumpSeconds: 180,
  },
  network: {
    cloudflareHostname: "api.hydrotronicspro.com",
    apiKeyStatus: "Saved",
    localLanSubnet: "192.168.10.0/24",
  },
};

export const DEMO_REFRESH_METRICS: DashboardMetricDto[] = [
  {
    metric: "temperature",
    installed: true,
    value: 24.777777,
    unit: "C",
    status: "ok",
    rangeLow: 20,
    rangeHigh: 23.888888,
    days: [
      { date: "2026-12-18", status: "ok" },
      { date: "2026-12-19", status: "ok" },
      { date: "2026-12-20", status: "ok" },
      { date: "2026-12-21", status: "ok" },
      { date: "2026-12-22", status: "ok" },
      { date: "2026-12-23", status: "ok" },
      { date: "2026-12-24", status: "ok" },
      { date: "2026-12-25", status: "ok" },
      { date: "2026-12-26", status: "ok" },
      { date: "2026-12-27", status: "ok" },
      { date: "2026-12-28", status: "ok" },
      { date: "2026-12-29", status: "ok" },
      { date: "2026-12-30", status: "warning" },
      { date: "2026-12-31", status: "warning" },
    ],
  },
  {
    metric: "humidity",
    installed: true,
    value: 28,
    unit: "%",
    status: "critical",
    rangeLow: 50,
    rangeHigh: 70,
    days: [
      { date: "2026-12-18", status: "ok" },
      { date: "2026-12-19", status: "ok" },
      { date: "2026-12-20", status: "ok" },
      { date: "2026-12-21", status: "ok" },
      { date: "2026-12-22", status: "ok" },
      { date: "2026-12-23", status: "warning" },
      { date: "2026-12-24", status: "warning" },
      { date: "2026-12-25", status: "warning" },
      { date: "2026-12-26", status: "warning" },
      { date: "2026-12-27", status: "ok" },
      { date: "2026-12-28", status: "ok" },
      { date: "2026-12-29", status: "ok" },
      { date: "2026-12-30", status: "warning" },
      { date: "2026-12-31", status: "critical" },
    ],
  },
  {
    metric: "vpd",
    installed: true,
    value: 2.26,
    unit: "kPa",
    status: "critical",
    rangeLow: 0.8,
    rangeHigh: 1.2,
    days: [
      { date: "2026-12-18", status: "ok" },
      { date: "2026-12-19", status: "ok" },
      { date: "2026-12-20", status: "ok" },
      { date: "2026-12-21", status: "ok" },
      { date: "2026-12-22", status: "ok" },
      { date: "2026-12-23", status: "ok" },
      { date: "2026-12-24", status: "ok" },
      { date: "2026-12-25", status: "warning" },
      { date: "2026-12-26", status: "warning" },
      { date: "2026-12-27", status: "ok" },
      { date: "2026-12-28", status: "ok" },
      { date: "2026-12-29", status: "ok" },
      { date: "2026-12-30", status: "warning" },
      { date: "2026-12-31", status: "critical" },
    ],
  },
  {
    metric: "ph",
    installed: true,
    value: null,
    unit: "pH",
    status: "fault",
    rangeLow: 5.5,
    rangeHigh: 6.0,
    days: [
      { date: "2026-12-18", status: "ok" },
      { date: "2026-12-19", status: "ok" },
      { date: "2026-12-20", status: "ok" },
      { date: "2026-12-21", status: "warning" },
      { date: "2026-12-22", status: "ok" },
      { date: "2026-12-23", status: "ok" },
      { date: "2026-12-24", status: "ok" },
      { date: "2026-12-25", status: "ok" },
      { date: "2026-12-26", status: "ok" },
      { date: "2026-12-27", status: "ok" },
      { date: "2026-12-28", status: "ok" },
      { date: "2026-12-29", status: "none" },
      { date: "2026-12-30", status: "none" },
      { date: "2026-12-31", status: "none" },
    ],
  },
  {
    metric: "airQuality",
    installed: true,
    value: 21,
    status: "normal",
    advisoryState: "Normal",
    percentOfBaseline: 111,
    baseline24h: 12,
  },
  { metric: "ec", installed: false, value: null },
];

export const DEMO_SETPOINTS: ProfileSetpointDto[] = [
  { id: "sp-temp", metric: "airTempC", label: "Air temp", unit: "°F", active: true, target: 70.0, rangeLow: 65.0, rangeHigh: 75.0, basis: "Source" },
  { id: "sp-hum", metric: "humidityPct", label: "Humidity", unit: "%", active: true, target: 62, rangeLow: 50, rangeHigh: 70, basis: "Source" },
  { id: "sp-vpd", metric: "vpdKpa", label: "VPD", unit: "kPa", active: true, target: 0.8, rangeLow: 0.5, rangeHigh: 1.1, basis: "Derived" },
  { id: "sp-ph", metric: "ph", label: "pH", unit: "pH", active: true, target: 5.8, rangeLow: 5.5, rangeHigh: 6.2, basis: "Source" },
  { id: "sp-ec", metric: "ecMsCm", label: "EC", unit: "mS/cm", active: false, target: 1.4, rangeLow: 1.2, rangeHigh: 1.6, basis: "Adapted" },
];

export const DEMO_CALIBRATIONS: CalibrationRecordDto[] = [
  { id: "cal-ph", sensor: "pH Probe (Atlas EZO)", lastCalibratedAtUtc: "2026-11-26T18:00:00Z", dueAtUtc: "2026-12-26T18:00:00Z", status: "due", notes: "3-point buffer (4.0, 7.0, 10.0)" },
  { id: "cal-air", sensor: "MQ135 Air Quality", lastCalibratedAtUtc: "2026-12-15T12:00:00Z", dueAtUtc: "2027-01-15T12:00:00Z", status: "ok", notes: "Rolling 24h baseline active" },
  { id: "cal-ec", sensor: "EC Probe", lastCalibratedAtUtc: null, dueAtUtc: null, status: "not_installed", notes: "Sensor not installed" },
];

const ALL_WEEK: TimerRuleDto["daysOfWeek"] = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export type TimersShot = "empty" | "preview" | "editor" | "week" | "canvas" | "drag" | "inspector" | "presets";

export const DEMO_TIMERS_ACTUATORS_EMPTY: ActuatorDto[] = [
  { id: "act-lights", kind: "lights", name: "Lights", relayIndex: 0, on: false, online: true, mode: "Auto", override: null },
  { id: "act-pump", kind: "pump", name: "Pumps", relayIndex: 1, on: false, online: true, mode: "Auto", override: null },
  { id: "act-fan", kind: "fan", name: "Fans", relayIndex: 2, on: false, online: true, mode: "Auto", override: null },
  { id: "act-exhaust", kind: "exhaust", name: "Exhaust", relayIndex: 3, on: false, online: true, mode: "Auto", override: null },
];

export const DEMO_TIMERS_ACTUATORS_RULES: ActuatorDto[] = [
  { id: "act-lights", kind: "light", name: "Lights", relayIndex: 0, on: true, online: true, mode: "Auto", override: null },
  { id: "act-pump", kind: "pump", name: "Pumps", relayIndex: 1, on: true, online: true, mode: "Auto", override: null },
  { id: "act-fan", kind: "fan", name: "Fans", relayIndex: 2, on: true, online: true, mode: "Manual", override: { on: true, remainingSeconds: 3600, untilAuto: false } },
  { id: "act-exhaust", kind: "exhaust", name: "Exhaust", relayIndex: 3, on: false, online: true, mode: "Auto", override: null },
];

export const DEMO_TIMERS_ACTUATORS_PRESETS: ActuatorDto[] = [
  { id: "act-lights", kind: "light", name: "Lights", relayIndex: 0, on: true, online: true, mode: "Auto", override: null },
  { id: "act-pump", kind: "pump", name: "Pumps", relayIndex: 1, on: false, online: true, mode: "Auto", override: null },
  { id: "act-fan", kind: "fan", name: "Fans", relayIndex: 2, on: true, online: true, mode: "Manual", override: { on: true, remainingSeconds: 3600, untilAuto: false } },
  { id: "act-exhaust", kind: "exhaust", name: "Exhaust", relayIndex: 3, on: false, online: true, mode: "Auto", override: null },
];

export const DEMO_FRUITING_RULES: TimerRuleDto[] = [
  {
    id: "rule-lights-day",
    deviceKind: "lights",
    name: "Daylight window",
    enabled: true,
    mode: "Window",
    daysOfWeek: ALL_WEEK,
    startTime: "06:00:00",
    endTime: "22:00:00",
    desiredOn: true,
    onSeconds: null,
    offSeconds: null,
    windowStart: null,
    windowEnd: null,
    followPhotoperiod: false,
  },
  {
    id: "rule-pump-film",
    deviceKind: "pump",
    name: "Continuous film",
    enabled: true,
    mode: "Interval",
    daysOfWeek: ALL_WEEK,
    startTime: null,
    endTime: null,
    desiredOn: null,
    onSeconds: 840,
    offSeconds: 30,
    windowStart: null,
    windowEnd: null,
    followPhotoperiod: false,
  },
  {
    id: "rule-fan-all",
    deviceKind: "fan",
    name: "24 h circulation",
    enabled: true,
    mode: "Window",
    daysOfWeek: ALL_WEEK,
    startTime: "00:00:00",
    endTime: "24:00:00",
    desiredOn: true,
    onSeconds: null,
    offSeconds: null,
    windowStart: null,
    windowEnd: null,
    followPhotoperiod: false,
  },
  {
    id: "rule-exhaust-lights",
    deviceKind: "exhaust",
    name: "Lights-on window",
    enabled: true,
    mode: "Window",
    daysOfWeek: ALL_WEEK,
    startTime: "06:00:00",
    endTime: "22:00:00",
    desiredOn: true,
    onSeconds: null,
    offSeconds: null,
    windowStart: null,
    windowEnd: null,
    followPhotoperiod: false,
  },
];

export const DEMO_PRESET_PUMP_RULES: TimerRuleDto[] = [
  DEMO_FRUITING_RULES[0],
  {
    id: "rule-pump-day",
    deviceKind: "pump",
    name: "Day pump",
    enabled: true,
    mode: "Window",
    daysOfWeek: ALL_WEEK,
    startTime: "08:00:00",
    endTime: "18:00:00",
    desiredOn: true,
    onSeconds: null,
    offSeconds: null,
    windowStart: null,
    windowEnd: null,
    followPhotoperiod: false,
  },
  DEMO_FRUITING_RULES[2],
  DEMO_FRUITING_RULES[3],
];

export const DEMO_INSPECTOR_RULES: TimerRuleDto[] = [
  ...DEMO_FRUITING_RULES,
  {
    id: "rule-lights-dusk",
    deviceKind: "lights",
    name: "Dusk check",
    enabled: false,
    mode: "Window",
    daysOfWeek: ALL_WEEK,
    startTime: "22:00:00",
    endTime: "22:30:00",
    desiredOn: true,
    onSeconds: null,
    offSeconds: null,
    windowStart: null,
    windowEnd: null,
    followPhotoperiod: false,
  },
];

export const DEMO_DRAG_RULES: TimerRuleDto[] = [
  DEMO_FRUITING_RULES[0],
  {
    id: "rule-fan-circ",
    deviceKind: "fan",
    name: "Air circulation",
    enabled: true,
    mode: "Window",
    daysOfWeek: ALL_WEEK,
    startTime: "08:00:00",
    endTime: "21:30:00",
    desiredOn: true,
    onSeconds: null,
    offSeconds: null,
    windowStart: null,
    windowEnd: null,
    followPhotoperiod: false,
  },
  {
    id: "rule-exhaust-eve",
    deviceKind: "exhaust",
    name: "Evening vent",
    enabled: true,
    mode: "Window",
    daysOfWeek: ALL_WEEK,
    startTime: "18:00:00",
    endTime: "22:00:00",
    desiredOn: true,
    onSeconds: null,
    offSeconds: null,
    windowStart: null,
    windowEnd: null,
    followPhotoperiod: false,
  },
];

export function demoTimersForShot(shot: TimersShot | null): {
  actuators: ActuatorDto[];
  rules: TimerRuleDto[];
} {
  if (shot === "empty") {
    return { actuators: DEMO_TIMERS_ACTUATORS_EMPTY, rules: [] };
  }
  if (shot === "presets" || shot === "preview") {
    return { actuators: DEMO_TIMERS_ACTUATORS_PRESETS, rules: DEMO_PRESET_PUMP_RULES };
  }
  if (shot === "inspector" || shot === "editor") {
    return { actuators: DEMO_TIMERS_ACTUATORS_RULES, rules: DEMO_INSPECTOR_RULES };
  }
  if (shot === "drag") {
    return {
      actuators: [
        { id: "act-lights", kind: "light", name: "Lights", relayIndex: 0, on: true, online: true, mode: "Auto", override: null },
        { id: "act-pump", kind: "pump", name: "Pumps", relayIndex: 1, on: false, online: true, mode: "Auto", override: null },
        { id: "act-fan", kind: "fan", name: "Fans", relayIndex: 2, on: true, online: true, mode: "Auto", override: null },
        { id: "act-exhaust", kind: "exhaust", name: "Exhaust", relayIndex: 3, on: true, online: true, mode: "Auto", override: null },
      ],
      rules: DEMO_DRAG_RULES,
    };
  }
  return { actuators: DEMO_TIMERS_ACTUATORS_RULES, rules: DEMO_FRUITING_RULES };
}

export const DEMO_LIVE7D_ACTUATORS: ActuatorDto[] = DEMO_REFRESH_ACTUATORS.map((actuator) => ({
  ...actuator,
  name:
    actuator.kind === "lights"
      ? "Lights"
      : actuator.kind === "pump"
        ? "pump"
        : actuator.kind === "fan"
          ? "fan"
          : "exhaust",
  on: false,
}));

export const DEMO_LIVE7D_HISTORY: Record<string, HistoryPointDto[]> = {
  airTempC: historyAround(DEMO_NOW_LIVE7D, 168, (i, n) => {
    const t = i / (n - 1);
    return 22.4 + Math.sin(i / 9) * 1.1 + t * 0.6;
  }),
  humidityPct: historyAround(DEMO_NOW_LIVE7D, 168, (i) => 42 + Math.cos(i / 11) * 6),
  vpdKpa: historyAround(DEMO_NOW_LIVE7D, 168, (i) => 1.7 + Math.sin(i / 13) * 0.2),
  ph: historyAround(DEMO_NOW_LIVE7D, 168, () => null),
};

function live7dRun(id: string, kind: string, fromUtc: string, toUtc: string): ActuatorRunDto {
  return { actuatorId: id, actuatorKind: kind, onFromUtc: fromUtc, toUtc };
}

export const DEMO_LIVE7D_RUNS: Record<string, ActuatorRunDto[]> = {
  "act-lights": [
    live7dRun("act-lights", "lights", "2026-12-24T12:00:00Z", "2026-12-24T22:00:00Z"),
    live7dRun("act-lights", "lights", "2026-12-25T12:00:00Z", "2026-12-25T22:00:00Z"),
    live7dRun("act-lights", "lights", "2026-12-26T12:00:00Z", "2026-12-26T22:00:00Z"),
    live7dRun("act-lights", "lights", "2026-12-27T12:00:00Z", "2026-12-27T22:00:00Z"),
    live7dRun("act-lights", "lights", "2026-12-28T12:00:00Z", "2026-12-28T22:00:00Z"),
    live7dRun("act-lights", "lights", "2026-12-29T12:00:00Z", "2026-12-29T22:00:00Z"),
    live7dRun("act-lights", "lights", "2026-12-30T12:00:00Z", "2026-12-30T22:00:00Z"),
    live7dRun("act-lights", "lights", "2026-12-31T12:00:00Z", "2026-12-31T22:00:00Z"),
  ],
  "act-pump": [
    live7dRun("act-pump", "pump", "2026-12-24T18:00:00Z", "2026-12-24T18:04:00Z"),
    live7dRun("act-pump", "pump", "2026-12-27T18:00:00Z", "2026-12-27T18:04:00Z"),
    live7dRun("act-pump", "pump", "2026-12-31T16:00:00Z", "2026-12-31T16:04:00Z"),
    live7dRun("act-pump", "pump", "2026-12-31T21:00:00Z", "2026-12-31T21:04:00Z"),
  ],
  "act-fan": [
    live7dRun("act-fan", "fan", "2026-12-24T12:00:00Z", "2026-12-24T22:00:00Z"),
    live7dRun("act-fan", "fan", "2026-12-28T12:00:00Z", "2026-12-28T22:00:00Z"),
    live7dRun("act-fan", "fan", "2026-12-31T12:00:00Z", "2026-12-31T22:00:00Z"),
  ],
  "act-exhaust": [
    live7dRun("act-exhaust", "exhaust", "2026-12-24T16:00:00Z", "2026-12-24T18:00:00Z"),
    live7dRun("act-exhaust", "exhaust", "2026-12-26T18:00:00Z", "2026-12-26T20:00:00Z"),
    live7dRun("act-exhaust", "exhaust", "2026-12-31T18:00:00Z", "2026-12-31T22:00:00Z"),
  ],
};

function live7dAlerts(): AlertDto[] {
  const alerts: AlertDto[] = [];
  const faultStart = Date.parse("2026-12-30T19:13:00Z");
  const faultEnd = DEMO_NOW_LIVE7D.getTime();
  const faultCount = 180;
  for (let i = 0; i < faultCount; i++) {
    const t = faultStart + Math.round(((faultEnd - faultStart) * i) / (faultCount - 1));
    alerts.push({
      id: `live-fault-${i}`,
      severity: "warning",
      category: "sensor",
      title: "Temperature sensor fault",
      message: "Temperature sensor fault",
      metric: "temperature",
      createdAtUtc: new Date(t).toISOString(),
      acknowledgedAtUtc: null,
    });
  }
  for (let i = 0; i < 24; i++) {
    const t = Date.parse("2026-12-31T13:11:00Z") + i * 20 * 60_000;
    alerts.push({
      id: `live-vpd-${i}`,
      severity: "critical",
      category: "crop",
      title: "VPD high",
      message: "VPD high",
      metric: "vpd",
      createdAtUtc: new Date(Math.min(t, faultEnd)).toISOString(),
      acknowledgedAtUtc: null,
    });
  }
  return alerts;
}

export const DEMO_LIVE7D_ALERTS: AlertDto[] = live7dAlerts();

export function demoTrendHistory(
  now: Date,
  hours: number,
  resolution: "raw" | "hourly" | "daily"
): Record<string, HistoryPointDto[]> {
  const step = resolution === "raw" ? 5 * 60_000 : resolution === "daily" ? 24 * 3_600_000 : 3_600_000;
  const count = Math.max(2, Math.ceil((hours * 3_600_000) / step) + 1);
  const build = (valueAt: (i: number) => number | null): HistoryPointDto[] =>
    Array.from({ length: count }, (_, i) => ({
      timestampUtc: new Date(now.getTime() - (count - 1 - i) * step).toISOString(),
      average: valueAt(i),
    }));
  return {
    airTempC: build((i) => 22.2 + Math.sin(i / 5) * 1.3),
    humidityPct: build((i) => 58 + Math.cos(i / 6) * 8),
    vpdKpa: build((i) => 1.05 + Math.sin(i / 7) * 0.18),
    ph: build((i) => (i % 17 === 0 ? null : 5.8 + Math.sin(i / 8) * 0.04)),
  };
}

export function demoTrendRuns(now: Date, hours: number): Record<string, ActuatorRunDto[]> {
  const from = now.getTime() - hours * 3_600_000;
  const runs: Record<string, ActuatorRunDto[]> = {
    "act-lights": [],
    "act-pump": [],
    "act-fan": [],
    "act-exhaust": [],
  };
  const push = (id: string, kind: string, start: number, end: number) => {
    runs[id].push({
      actuatorId: id,
      actuatorKind: kind,
      onFromUtc: new Date(start).toISOString(),
      toUtc: new Date(Math.min(end, now.getTime())).toISOString(),
    });
  };
  for (let day = 0; day <= Math.ceil(hours / 24) + 1; day++) {
    const dayStart = from - 12 * 3_600_000 + day * 24 * 3_600_000;
    push("act-lights", "lights", dayStart, dayStart + 10 * 3_600_000);
    push("act-fan", "fan", dayStart, dayStart + 10 * 3_600_000);
  }
  for (let t = from - 6 * 3_600_000; t < now.getTime(); t += 3 * 3_600_000) {
    push("act-pump", "pump", t, t + 4 * 60_000);
  }
  for (let t = from - 4 * 3_600_000; t < now.getTime(); t += 6 * 3_600_000) {
    push("act-exhaust", "exhaust", t, t + 40 * 60_000);
  }
  return runs;
}
