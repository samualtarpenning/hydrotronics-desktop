import {
  ActuatorDto,
  ActuatorOverrideDto,
  AlertDto,
  CalibrationRecordDto,
  CameraConfigDto,
  CameraStillDto,
  DashboardMetricDto,
  DashboardResponse,
  ActuatorRunDto,
  HistoryPointDto,
  ProfileSetpointDto,
  ReadingDto,
  SystemDeviceDto,
  SystemStatusDto,
  SystemTimeDto,
} from "../types/api";
import { parseReadingsPayload } from "./readingsNormalize";
import { canonicalActuatorKind, sortActuatorsByRelayIndex } from "./actuators";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function asBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  return undefined;
}

function iso(value: unknown): string | null {
  const text = asString(value);
  if (!text) return null;
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? text : new Date(ms).toISOString();
}

export function normalizeSystemTime(payload: unknown): SystemTimeDto {
  const record = asRecord(payload) ?? {};
  const utcNow =
    iso(record.utcNow) ??
    iso(record.serverUtc) ??
    iso(record.ServerUtc) ??
    new Date().toISOString();
  const timezone =
    asString(record.timezone) ??
    asString(record.timeZoneId) ??
    asString(record.TimeZoneId) ??
    "America/Chicago";
  return {
    utcNow,
    localNow: asString(record.localNow) ?? undefined,
    timezone,
    ntpEnabled: asBoolean(record.ntpEnabled) ?? asBoolean(record.NtpEnabled) ?? true,
    ntpSynced: asBoolean(record.ntpSynced) ?? asBoolean(record.NtpSynced),
    timeSource: asString(record.timeSource) ?? asString(record.TimeSource) ?? undefined,
    serverUtc: iso(record.serverUtc) ?? utcNow,
    timeZoneId: timezone,
  };
}

export function toSystemTimeWrite(payload: Partial<SystemTimeDto>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (payload.ntpEnabled !== undefined) body.useNtp = payload.ntpEnabled;
  if (payload.timezone) body.timeZoneId = payload.timezone;
  if (payload.utcNow) body.utcTime = payload.utcNow;
  return body;
}

function normalizeDevice(raw: unknown): SystemDeviceDto | null {
  const record = asRecord(raw);
  if (!record) return null;
  return {
    nodeId: asString(record.nodeId) ?? asString(record.id) ?? asString(record.Id) ?? undefined,
    name: asString(record.name) ?? undefined,
    role: asString(record.role) ?? undefined,
    online: asBoolean(record.online),
    lastSeenUtc: iso(record.lastSeenUtc) ?? iso(record.lastSeenAt) ?? undefined,
    wifiSignalDbm: asNumber(record.wifiSignalDbm) ?? undefined,
    uptimeSeconds: asNumber(record.uptimeSeconds) ?? undefined,
    firmwareVersion: asString(record.firmwareVersion) ?? undefined,
    ipAddress: asString(record.ipAddress) ?? asString(record.host) ?? undefined,
  };
}

export function normalizeSystemStatus(payload: unknown): SystemStatusDto {
  const record = asRecord(payload) ?? {};
  const time = record.time ? normalizeSystemTime(record.time) : undefined;
  const version =
    asString(record.version) ??
    asString(record.serverVersion) ??
    asString(record.ServerVersion) ??
    "";
  const devices = Array.isArray(record.devices)
    ? record.devices.map(normalizeDevice).filter((item): item is SystemDeviceDto => item != null)
    : undefined;
  return {
    ...(record as unknown as SystemStatusDto),
    version,
    serverVersion: asString(record.serverVersion) ?? version,
    serverTimeUtc:
      iso(record.serverTimeUtc) ??
      time?.utcNow ??
      iso(record.serverStartedUtc) ??
      new Date().toISOString(),
    timezone: asString(record.timezone) ?? time?.timezone,
    time,
    devices,
    clockSynced: asBoolean(record.clockSynced) ?? time?.ntpSynced,
  };
}

function normalizeOverride(raw: unknown): ActuatorOverrideDto | null {
  if (raw == null) return null;
  const record = asRecord(raw);
  if (!record) return null;
  const endsAt = iso(record.endsAt) ?? iso(record.expiresAtUtc);
  return {
    on: asBoolean(record.on),
    endsAt,
    remainingSeconds: asNumber(record.remainingSeconds),
    untilAuto: asBoolean(record.untilAuto) ?? false,
    active: asBoolean(record.active) ?? true,
    expiresAtUtc: endsAt,
    reason: asString(record.reason),
  };
}

export function normalizeActuator(raw: unknown): ActuatorDto | null {
  const record = asRecord(raw);
  if (!record) return null;
  const id = asString(record.id);
  if (!id) return null;
  const timerRecord = asRecord(record.timer);
  return {
    id,
    deviceId: asString(record.deviceId) ?? undefined,
    kind: canonicalActuatorKind(asString(record.kind) ?? "relay"),
    name: asString(record.name) ?? id,
    relayIndex: asNumber(record.relayIndex) ?? 0,
    on: record.on === true,
    online: asBoolean(record.online),
    source: asString(record.source) ?? undefined,
    reason: asString(record.reason) ?? undefined,
    turnedOnAt: iso(record.turnedOnAt),
    maxRunSeconds: asNumber(record.maxRunSeconds),
    timer: timerRecord
      ? {
          remainingSeconds: asNumber(timerRecord.remainingSeconds) ?? undefined,
          expiresAtUtc: iso(timerRecord.expiresAtUtc) ?? iso(timerRecord.endsAt) ?? undefined,
          endsAt: iso(timerRecord.endsAt),
          kind: asString(timerRecord.kind) ?? undefined,
          enabled: asBoolean(timerRecord.enabled),
          untilAuto: asBoolean(timerRecord.untilAuto),
        }
      : null,
    mode: asString(record.mode) ?? "auto",
    override: normalizeOverride(record.override),
    cycle: asRecord(record.cycle)
      ? {
          onMinutes: asNumber((record.cycle as Record<string, unknown>).onMinutes) ?? undefined,
          offMinutes: asNumber((record.cycle as Record<string, unknown>).offMinutes) ?? undefined,
          phase: asString((record.cycle as Record<string, unknown>).phase),
          remainingSeconds:
            asNumber((record.cycle as Record<string, unknown>).remainingSeconds) ?? undefined,
          nextChangeAt: iso((record.cycle as Record<string, unknown>).nextChangeAt),
        }
      : null,
    held: asBoolean(record.held),
    heldReason: asString(record.heldReason),
  };
}

export function normalizeActuators(payload: unknown): ActuatorDto[] {
  if (!Array.isArray(payload)) return [];
  return sortActuatorsByRelayIndex(
    payload.map(normalizeActuator).filter((item): item is ActuatorDto => item != null)
  );
}

export function normalizeAlert(raw: unknown): AlertDto | null {
  const record = asRecord(raw);
  if (!record) return null;
  const id = asString(record.id);
  if (!id) return null;
  return {
    id,
    severity: asString(record.severity) ?? "info",
    category: asString(record.category) ?? undefined,
    title: asString(record.title) ?? undefined,
    message: asString(record.message) ?? asString(record.detail) ?? asString(record.title) ?? "",
    metric: asString(record.metric) ?? asString(record.parameterKey) ?? undefined,
    value: asNumber(record.value),
    threshold: asNumber(record.threshold),
    unit: asString(record.unit) ?? undefined,
    createdAtUtc: iso(record.createdAtUtc) ?? iso(record.createdAt) ?? new Date().toISOString(),
    clearedAtUtc: iso(record.clearedAtUtc) ?? iso(record.clearedAt),
    acknowledgedAtUtc: iso(record.acknowledgedAtUtc) ?? iso(record.acknowledgedAt),
  };
}

export function normalizeAlerts(payload: unknown): AlertDto[] {
  const record = asRecord(payload);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(record?.items)
      ? (record?.items as unknown[])
      : Array.isArray(record?.alerts)
        ? (record?.alerts as unknown[])
        : [];
  return list.map(normalizeAlert).filter((item): item is AlertDto => item != null);
}

export function backendMetricName(metric: string): string {
  const key = metric.trim();
  if (key === "airTempC" || key === "temperature") return "temperature";
  if (key === "humidityPct" || key === "humidity") return "humidity";
  if (key === "vpdKpa" || key === "vpd") return "vpd";
  if (key === "ph") return "ph";
  if (key === "airQuality") return "airQuality";
  if (key === "ecMsCm" || key === "ec") return "ec";
  return key;
}

export function normalizeHistoryPoints(payload: unknown): HistoryPointDto[] {
  const record = asRecord(payload);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(record?.points)
      ? ((record?.points as unknown[]) ?? [])
      : Array.isArray(record?.items)
        ? ((record?.items as unknown[]) ?? [])
        : [];
  const points: HistoryPointDto[] = [];
  for (const item of list) {
    const record = asRecord(item);
    if (!record) continue;
    const timestampUtc = iso(record.timestampUtc) ?? iso(record.time) ?? iso(record.Time);
    if (!timestampUtc) continue;
    points.push({
      timestampUtc,
      average: asNumber(record.average),
      value: asNumber(record.value),
      min: asNumber(record.min),
      max: asNumber(record.max),
    });
  }
  return points;
}

function normalizeDashboardMetric(raw: unknown): DashboardMetricDto | null {
  const record = asRecord(raw);
  if (!record) return null;
  const metric = asString(record.metric);
  if (!metric) return null;
  return {
    metric,
    installed: record.installed !== false,
    value: asNumber(record.value),
    unit: asString(record.unit),
    displayUnit: asString(record.displayUnit),
    status: asString(record.status),
    direction: asString(record.direction),
    target: asNumber(record.target),
    rangeLow: asNumber(record.rangeLow),
    rangeHigh: asNumber(record.rangeHigh),
    warnLow: asNumber(record.warnLow),
    warnHigh: asNumber(record.warnHigh),
    critLow: asNumber(record.critLow),
    critHigh: asNumber(record.critHigh),
    recordedAt: iso(record.recordedAt),
    quality: asString(record.quality),
    derived: record.derived === true,
    smoothedValue: asNumber(record.smoothedValue),
    baseline24h: asNumber(record.baseline24h),
    percentOfBaseline: asNumber(record.percentOfBaseline),
    advisoryState: asString(record.advisoryState),
    days: Array.isArray(record.days)
      ? record.days
          .map((item) => {
            const day = asRecord(item);
            if (!day) return null;
            return { date: asString(day.date), status: asString(day.status) };
          })
          .filter((item): item is { date: string | null; status: string | null } => item != null)
      : null,
  };
}

export function normalizeActuatorRuns(payload: unknown, openEndedToUtc?: string): ActuatorRunDto[] {
  const record = asRecord(payload);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(record?.runs)
      ? (record?.runs as unknown[])
      : Array.isArray(record?.items)
        ? (record?.items as unknown[])
        : Array.isArray(record?.history)
          ? (record?.history as unknown[])
          : [];
  const runs: ActuatorRunDto[] = [];
  for (const item of list) {
    const row = asRecord(item);
    if (!row) continue;
    const onFromUtc = iso(row.onFromUtc) ?? iso(row.fromUtc) ?? iso(row.onFrom) ?? iso(row.startUtc);
    const toUtc =
      iso(row.toUtc) ?? iso(row.offAtUtc) ?? iso(row.to) ?? iso(row.endUtc) ?? iso(row.endedAtUtc) ?? openEndedToUtc ?? null;
    if (!onFromUtc || !toUtc) continue;
    runs.push({
      actuatorId: asString(row.actuatorId) ?? undefined,
      actuatorKind: asString(row.actuatorKind) ?? asString(row.kind),
      onFromUtc,
      toUtc,
    });
  }
  return runs;
}

export function normalizeDashboard(payload: unknown): DashboardResponse {
  const record = asRecord(payload) ?? {};
  const metrics = Array.isArray(record.metrics)
    ? record.metrics
        .map(normalizeDashboardMetric)
        .filter((item): item is DashboardMetricDto => item != null)
    : [];
  const readings: ReadingDto[] = parseReadingsPayload(record.readings ?? record.Readings ?? []);
  return {
    generatedAt: iso(record.generatedAt) ?? undefined,
    time: record.time ? normalizeSystemTime(record.time) : null,
    serverVersion: asString(record.serverVersion) ?? asString(record.ServerVersion),
    activeStage: asString(record.activeStage),
    dayPhase: asString(record.dayPhase),
    overallStatus: asString(record.overallStatus),
    overallStatusText: asString(record.overallStatusText),
    metrics,
    readings,
    actuators: normalizeActuators(record.actuators),
    activeAlerts: normalizeAlerts(record.activeAlerts),
  };
}

export function normalizeCameraStill(raw: unknown): CameraStillDto | null {
  const record = asRecord(raw);
  if (!record) return null;
  const id = asString(record.id);
  if (!id) return null;
  const slotRaw = asString(record.slot) ?? "manual";
  const slot = slotRaw === "morning" || slotRaw === "evening" ? slotRaw : "manual";
  return {
    id,
    capturedAtUtc: iso(record.capturedAtUtc) ?? new Date().toISOString(),
    slot,
    imageUrl: asString(record.imageUrl) ?? "",
    sizeBytes: asNumber(record.sizeBytes) ?? 0,
    width: asNumber(record.width) ?? 0,
    height: asNumber(record.height) ?? 0,
    tempC: asNumber(record.tempC),
    humidityPct: asNumber(record.humidityPct),
    vpdKpa: asNumber(record.vpdKpa),
    ph: asNumber(record.ph),
    lightsOn: asBoolean(record.lightsOn) ?? null,
    missed: record.missed === true,
  };
}

export function normalizeCameraStills(payload: unknown): CameraStillDto[] {
  if (!Array.isArray(payload)) return [];
  return payload.map(normalizeCameraStill).filter((item): item is CameraStillDto => item != null);
}

export function normalizeCameraConfig(payload: unknown): CameraConfigDto {
  const record = asRecord(payload) ?? {};
  return {
    enabled: record.enabled === true,
    localStreamUrl: asString(record.localStreamUrl),
    proxyStreamUrl: asString(record.proxyStreamUrl) ?? "/api/camera/stream",
    captureLocalTimes: Array.isArray(record.captureLocalTimes)
      ? record.captureLocalTimes.map((item) => String(item))
      : [],
    lastCapturedAtUtc: iso(record.lastCapturedAtUtc),
    totalStills: asNumber(record.totalStills) ?? 0,
    streamWidth: asNumber(record.streamWidth) ?? undefined,
    streamHeight: asNumber(record.streamHeight) ?? undefined,
    streamFps: asNumber(record.streamFps) ?? undefined,
    mp4ExportAvailable: asBoolean(record.mp4ExportAvailable),
  };
}

function setpointMetric(raw: Record<string, unknown>): string {
  return asString(raw.metric) ?? asString(raw.key) ?? asString(raw.sensorBinding) ?? "unknown";
}

export function normalizeSetpoint(raw: unknown): ProfileSetpointDto | null {
  const record = asRecord(raw);
  if (!record) return null;
  const metric = setpointMetric(record);
  return {
    id: asString(record.id) ?? metric,
    metric,
    label: asString(record.label) ?? metric,
    unit: asString(record.unit) ?? "",
    active: record.active !== false,
    target: asNumber(record.target),
    rangeLow: asNumber(record.rangeLow),
    rangeHigh: asNumber(record.rangeHigh),
    warningLow: asNumber(record.warningLow) ?? asNumber(record.warnLow),
    warningHigh: asNumber(record.warningHigh) ?? asNumber(record.warnHigh),
    basis: asString(record.basis) ?? asString(record.basisBadge) ?? undefined,
  };
}

export function normalizeSetpoints(payload: unknown): ProfileSetpointDto[] {
  if (Array.isArray(payload)) {
    return payload.map(normalizeSetpoint).filter((item): item is ProfileSetpointDto => item != null);
  }
  const record = asRecord(payload);
  if (record && Array.isArray(record.setpoints)) return normalizeSetpoints(record.setpoints);
  return [];
}

function calibrationStatus(raw: Record<string, unknown>): CalibrationRecordDto["status"] {
  const status = (asString(raw.status) ?? asString(raw.dueState) ?? "").toLowerCase();
  if (status === "not_installed" || status === "notinstalled") return "not_installed";
  if (status === "overdue") return "overdue";
  if (status === "due" || status === "duesoon" || status === "due_soon") return "due";
  return "ok";
}

export function normalizeCalibration(raw: unknown): CalibrationRecordDto | null {
  const record = asRecord(raw);
  if (!record) return null;
  const metric = asString(record.metric) ?? asString(record.sensor) ?? "sensor";
  return {
    id: asString(record.id) ?? metric,
    sensor: asString(record.sensor) ?? metric,
    lastCalibratedAtUtc: iso(record.lastCalibratedAtUtc) ?? iso(record.performedUtc),
    dueAtUtc: iso(record.dueAtUtc) ?? iso(record.nextDueUtc),
    status: calibrationStatus(record),
    notes: asString(record.notes) ?? undefined,
  };
}

export function normalizeCalibrations(payload: unknown): CalibrationRecordDto[] {
  if (!Array.isArray(payload)) return [];
  return payload
    .map(normalizeCalibration)
    .filter((item): item is CalibrationRecordDto => item != null);
}
