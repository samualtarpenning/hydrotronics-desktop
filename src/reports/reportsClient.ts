import { HydrotronicsApiClient } from "../services/apiClient";
import { normalizeActuators } from "../utils/apiNormalize";
import {
  ActuatorRun,
  CommandRecord,
  DoseRecord,
  HarvestEntry,
  HistorySeries,
  MetricInventoryItem,
  ReportAlert,
  ReportBundle,
  ReportCalibration,
  ReportDevice,
  ReportRestart,
  ReportStill,
  RssiSample,
  RuleHistorySnapshot,
  SetpointBand,
  StageChange,
  WattageMap,
} from "./types";
import { DEFAULT_TIMEZONE } from "./time";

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
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function iso(value: unknown): string | null {
  const text = asString(value);
  if (!text) return null;
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? text : new Date(ms).toISOString();
}

async function getJson(api: HydrotronicsApiClient, path: string): Promise<unknown> {
  const res = await fetch(api.buildUrl(path), { headers: api.buildHeaders() });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on GET ${path}`);
  }
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) return null;
  return res.json();
}

async function getJsonOptional(api: HydrotronicsApiClient, path: string): Promise<unknown> {
  try {
    return await getJson(api, path);
  } catch {
    return null;
  }
}

function normalizeHistory(metric: string, payload: unknown): HistorySeries {
  const record = asRecord(payload);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(record?.points)
      ? (record?.points as unknown[])
      : [];
  const points = list
    .map((item) => {
      const row = asRecord(item);
      if (!row) return null;
      const timestampUtc = iso(row.timestampUtc) ?? iso(row.time) ?? iso(row.Time);
      if (!timestampUtc) return null;
      return {
        timestampUtc,
        value: asNumber(row.value),
        min: asNumber(row.min),
        max: asNumber(row.max),
        average: asNumber(row.average),
        sampleCount: asNumber(row.sampleCount),
      };
    })
    .filter((item): item is HistorySeries["points"][number] => item != null);
  const summary = asRecord(record?.summary);
  return {
    metric,
    bucket: asString(record?.bucket) ?? "hour",
    sensorInstalled: record?.sensorInstalled !== false,
    points,
    timeInTargetHours: asNumber(summary?.timeInTargetHours),
    totalHours: asNumber(summary?.totalHours),
  };
}

function normalizeRuns(payload: unknown, fallbackKind: string, actuatorId: string): ActuatorRun[] {
  const list = Array.isArray(payload) ? payload : [];
  const runs: ActuatorRun[] = [];
  for (const item of list) {
    const row = asRecord(item);
    if (!row) continue;
    const onFromUtc = iso(row.onFromUtc) ?? iso(row.fromUtc) ?? iso(row.startUtc);
    const toUtc = iso(row.toUtc) ?? iso(row.offUtc) ?? iso(row.endUtc);
    if (!onFromUtc || !toUtc) continue;
    runs.push({
      actuatorId: asString(row.actuatorId) ?? actuatorId,
      actuatorKind: asString(row.actuatorKind) ?? asString(row.kind) ?? fallbackKind,
      onFromUtc,
      toUtc,
      source: asString(row.source),
    });
  }
  return runs;
}

function normalizeAlerts(payload: unknown): ReportAlert[] {
  const list = Array.isArray(payload) ? payload : [];
  const alerts: ReportAlert[] = [];
  for (const item of list) {
    const row = asRecord(item);
    if (!row) continue;
    const id = asString(row.id);
    if (!id) continue;
    alerts.push({
      id,
      severity: asString(row.severity) ?? "info",
      category: asString(row.category) ?? "crop",
      key: asString(row.key) ?? "",
      title: asString(row.title) ?? asString(row.message) ?? "Alert",
      message: asString(row.message) ?? asString(row.detail) ?? "",
      createdAtUtc: iso(row.createdAtUtc) ?? iso(row.createdAt) ?? new Date().toISOString(),
      acknowledgedAtUtc: iso(row.acknowledgedAtUtc) ?? iso(row.acknowledgedAt),
      clearedAtUtc: iso(row.clearedAtUtc) ?? iso(row.clearedAt),
      durationSeconds: asNumber(row.durationSeconds),
    });
  }
  return alerts;
}

function normalizeMetrics(payload: unknown): MetricInventoryItem[] {
  const list = Array.isArray(payload) ? payload : [];
  return list
    .map((item) => {
      const row = asRecord(item);
      if (!row) return null;
      const metric = asString(row.metric);
      if (!metric) return null;
      return {
        metric,
        installed: row.installed !== false,
        state: asString(row.state) ?? (row.installed === false ? "notInstalled" : "ok"),
        unit: asString(row.unit) ?? "",
      };
    })
    .filter((item): item is MetricInventoryItem => item != null);
}

function normalizeDevices(payload: unknown): ReportDevice[] {
  const list = Array.isArray(payload) ? payload : [];
  return list
    .map((item) => {
      const row = asRecord(item);
      if (!row) return null;
      const id = asString(row.id) ?? asString(row.nodeId);
      if (!id) return null;
      return {
        id,
        nodeId: asString(row.nodeId) ?? id,
        name: asString(row.name) ?? asString(row.nodeId) ?? id,
        role: asString(row.role) ?? asString(row.kind) ?? "",
        online: asBoolean(row.online) ?? asString(row.status)?.toLowerCase() === "online",
        lastSeenUtc: iso(row.lastSeenUtc) ?? iso(row.lastSeenAt),
        wifiSignalDbm: asNumber(row.wifiSignalDbm) ?? asNumber(row.rssi),
      };
    })
    .filter((item): item is ReportDevice => item != null);
}

function normalizeRestarts(payload: unknown): ReportRestart[] {
  const list = Array.isArray(payload) ? payload : [];
  return list
    .map((item) => {
      const row = asRecord(item);
      if (!row) return null;
      return {
        id: asString(row.id) ?? `${asString(row.component) ?? "server"}-${iso(row.occurredUtc) ?? ""}`,
        component: asString(row.component) ?? "server",
        reason: asString(row.reason) ?? "unknown",
        downtimeSeconds: asNumber(row.downtimeSeconds),
        occurredUtc: iso(row.occurredUtc) ?? iso(row.recordedUtc) ?? new Date().toISOString(),
      };
    })
    .filter((item): item is ReportRestart => item != null);
}

function normalizeCalibrations(payload: unknown): ReportCalibration[] {
  const list = Array.isArray(payload) ? payload : [];
  return list
    .map((item) => {
      const row = asRecord(item);
      if (!row) return null;
      return {
        id: asString(row.id) ?? asString(row.metric) ?? "cal",
        sensor: asString(row.sensor) ?? asString(row.sensorId) ?? asString(row.metric) ?? "sensor",
        metric: asString(row.metric) ?? "",
        lastCalibratedAtUtc: iso(row.lastCalibratedAtUtc) ?? iso(row.performedUtc),
        dueAtUtc: iso(row.dueAtUtc) ?? iso(row.nextDueUtc),
        status: asString(row.status) ?? asString(row.dueState) ?? "ok",
      };
    })
    .filter((item): item is ReportCalibration => item != null);
}

function normalizeStills(payload: unknown): ReportStill[] {
  const list = Array.isArray(payload) ? payload : [];
  return list
    .map((item) => {
      const row = asRecord(item);
      if (!row) return null;
      const id = asString(row.id);
      if (!id) return null;
      return {
        id,
        capturedAtUtc: iso(row.capturedAtUtc) ?? new Date().toISOString(),
        slot: asString(row.slot) ?? "manual",
        imageUrl: asString(row.imageUrl) ?? "",
        tempC: asNumber(row.tempC),
        humidityPct: asNumber(row.humidityPct),
        vpdKpa: asNumber(row.vpdKpa),
        ph: asNumber(row.ph),
        lightsOn: asBoolean(row.lightsOn) ?? null,
        missed: row.missed === true,
      };
    })
    .filter((item): item is ReportStill => item != null);
}

function normalizeSetpoints(payload: unknown): SetpointBand[] {
  const record = asRecord(payload);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(record?.setpoints)
      ? (record?.setpoints as unknown[])
      : [];
  const bands: SetpointBand[] = [];
  for (const item of list) {
    const row = asRecord(item);
    if (!row) continue;
    const metric = asString(row.metric) ?? asString(row.key) ?? asString(row.parameterKey);
    if (!metric) continue;
    const appliesRaw = (asString(row.applies) ?? "always").toLowerCase();
    const applies = appliesRaw === "day" || appliesRaw === "night" ? appliesRaw : "always";
    bands.push({
      metric,
      rangeLow: asNumber(row.rangeLow),
      rangeHigh: asNumber(row.rangeHigh),
      applies,
    });
  }
  return bands;
}

function historyHasAdvisory(series: HistorySeries | undefined): boolean {
  return Boolean(series?.points.some((point) => point.sampleCount !== null && point.sampleCount > 1));
}

export function emptyBundle(nowUtc: string, timezone = DEFAULT_TIMEZONE): ReportBundle {
  return {
    nowUtc,
    timezone,
    metrics: [],
    history: {},
    actuators: [],
    runs: [],
    alerts: [],
    devices: [],
    restarts: [],
    calibrations: [],
    stills: [],
    setpoints: [],
    doses: [],
    harvests: [],
    stageHistory: [],
    rssiHistory: [],
    ruleHistory: [],
    commands: [],
    wattage: null,
    dosingDelivered: false,
  };
}

export async function loadLiveBundle(
  api: HydrotronicsApiClient,
  fromUtc: string,
  toUtc: string,
  nowUtc: string,
  timezone: string
): Promise<ReportBundle> {
  const hours = Math.max(1, Math.round((new Date(toUtc).getTime() - new Date(fromUtc).getTime()) / 3_600_000));
  const recent = hours <= 48;
  const bucket = recent ? "raw" : "hour";
  const historyMetrics = [
    "temperature",
    "humidity",
    "vpd",
    "ph",
    "airQuality",
    "ec",
    "solutionTemperature",
    "dissolvedOxygen",
    "ppfd",
    "dli",
    "drainEc",
    "co2",
    "airQualityAdvisory",
  ];

  const qs = (metric: string, useBucket: string) => {
    const params = new URLSearchParams({
      metric,
      from: fromUtc,
      to: toUtc,
      bucket: useBucket,
    });
    return `/api/history?${params.toString()}`;
  };

  const [
    metricsPayload,
    actuatorsPayload,
    alertsPayload,
    devicesPayload,
    restartsPayload,
    calibrationsPayload,
    stillsPayload,
    profilePayload,
    dosingPayload,
    settingsPayload,
    dosesPayload,
    harvestPayload,
    stagePayload,
    rssiPayload,
    rulePayload,
    commandsPayload,
  ] = await Promise.all([
    getJsonOptional(api, "/api/metrics"),
    getJsonOptional(api, "/api/actuators"),
    getJsonOptional(api, "/api/alerts?activeOnly=false&status=history&pageSize=200"),
    getJsonOptional(api, "/api/devices"),
    getJsonOptional(api, "/api/system/restarts"),
    getJsonOptional(api, "/api/calibrations"),
    getJsonOptional(api, `/api/camera/stills?from=${encodeURIComponent(fromUtc)}&to=${encodeURIComponent(toUtc)}&limit=200`),
    getJsonOptional(api, "/api/profile"),
    getJsonOptional(api, "/api/dosing"),
    getJsonOptional(api, "/api/v2/settings"),
    getJsonOptional(api, "/api/dosing/records"),
    getJsonOptional(api, "/api/harvests"),
    getJsonOptional(api, "/api/stages/history"),
    getJsonOptional(api, "/api/devices/rssi-history"),
    getJsonOptional(api, "/api/v2/timers/rules/history"),
    getJsonOptional(api, "/api/actuators/commands"),
  ]);

  const historyEntries = await Promise.all(
    historyMetrics.map(async (metric) => {
      const payload = await getJsonOptional(api, qs(metric, metric === "airQuality" && recent ? "raw" : bucket));
      return [metric, payload ? normalizeHistory(metric, payload) : undefined] as const;
    })
  );

  const history: Record<string, HistorySeries> = {};
  for (const [metric, series] of historyEntries) {
    if (series) history[metric] = series;
  }

  const actuators = normalizeActuators(actuatorsPayload).map((item) => ({
    id: item.id,
    kind: String(item.kind),
    name: item.name,
    relayIndex: item.relayIndex,
  }));

  const runLists = await Promise.all(
    actuators.map(async (actuator) => {
      const payload = await getJsonOptional(
        api,
        `/api/actuators/${encodeURIComponent(actuator.id)}/history?from=${encodeURIComponent(fromUtc)}&to=${encodeURIComponent(toUtc)}`
      );
      return normalizeRuns(payload, actuator.kind, actuator.id);
    })
  );

  const dosing = asRecord(dosingPayload);
  const started = asNumber(dosing?.startedCount) ?? 0;
  const completed = asNumber(dosing?.completedCount) ?? 0;
  const aborted = asNumber(dosing?.abortedCount) ?? 0;

  const settings = asRecord(settingsPayload);
  const general = asRecord(settings?.general) ?? {};
  const wattage = readWattage(general);

  return {
    nowUtc,
    timezone,
    metrics: normalizeMetrics(metricsPayload),
    history,
    actuators,
    runs: runLists.flat(),
    alerts: normalizeAlerts(alertsPayload),
    devices: normalizeDevices(devicesPayload),
    restarts: normalizeRestarts(restartsPayload),
    calibrations: normalizeCalibrations(calibrationsPayload),
    stills: normalizeStills(stillsPayload),
    setpoints: normalizeSetpoints(profilePayload),
    doses: normalizeDoses(dosesPayload),
    harvests: normalizeHarvests(harvestPayload),
    stageHistory: normalizeStages(stagePayload),
    rssiHistory: normalizeRssi(rssiPayload),
    ruleHistory: normalizeRuleHistory(rulePayload),
    commands: normalizeCommands(commandsPayload),
    wattage,
    dosingDelivered: started + completed + aborted > 0 || normalizeDoses(dosesPayload).length > 0,
  };
}

function readWattage(general: Record<string, unknown>): WattageMap | null {
  const lights = asNumber(general.lightsWatts) ?? asNumber(general.wattageLights);
  const pump = asNumber(general.pumpWatts) ?? asNumber(general.wattagePump);
  const fan = asNumber(general.fanWatts) ?? asNumber(general.wattageFan);
  const exhaust = asNumber(general.exhaustWatts) ?? asNumber(general.wattageExhaust);
  const price = asNumber(general.energyPricePerKwh) ?? asNumber(general.pricePerKwh);
  if (lights === null && pump === null && fan === null && exhaust === null) return null;
  return { lights, pump, fan, exhaust, pricePerKwh: price };
}

function normalizeDoses(payload: unknown): DoseRecord[] {
  const list = Array.isArray(payload) ? payload : Array.isArray(asRecord(payload)?.records) ? (asRecord(payload)?.records as unknown[]) : [];
  return list
    .map((item) => {
      const row = asRecord(item);
      if (!row) return null;
      return {
        startedUtc: iso(row.startedUtc) ?? iso(row.startedAt) ?? new Date().toISOString(),
        substance: asString(row.substance) ?? "dose",
        requestedMl: asNumber(row.requestedMl),
        deliveredMl: asNumber(row.deliveredMl),
        status: asString(row.status) ?? "unknown",
      };
    })
    .filter((item): item is DoseRecord => item != null);
}

function normalizeHarvests(payload: unknown): HarvestEntry[] {
  const list = Array.isArray(payload) ? payload : [];
  return list
    .map((item) => {
      const row = asRecord(item);
      if (!row) return null;
      const date = asString(row.date) ?? iso(row.harvestedUtc)?.slice(0, 10);
      if (!date) return null;
      return {
        date,
        weightG: asNumber(row.weightG) ?? asNumber(row.weight),
        berryCount: asNumber(row.berryCount) ?? asNumber(row.count),
        cullG: asNumber(row.cullG),
        brix: asNumber(row.brix),
      };
    })
    .filter((item): item is HarvestEntry => item != null);
}

function normalizeStages(payload: unknown): StageChange[] {
  const list = Array.isArray(payload) ? payload : [];
  return list
    .map((item) => {
      const row = asRecord(item);
      if (!row) return null;
      const stage = asString(row.stage) ?? asString(row.stageKey);
      const startedUtc = iso(row.startedUtc) ?? iso(row.startUtc);
      if (!stage || !startedUtc) return null;
      return { stage, startedUtc, endedUtc: iso(row.endedUtc) ?? iso(row.endUtc) };
    })
    .filter((item): item is StageChange => item != null);
}

function normalizeRssi(payload: unknown): RssiSample[] {
  const list = Array.isArray(payload) ? payload : [];
  return list
    .map((item) => {
      const row = asRecord(item);
      if (!row) return null;
      const dbm = asNumber(row.dbm) ?? asNumber(row.wifiSignalDbm) ?? asNumber(row.rssi);
      const timestampUtc = iso(row.timestampUtc) ?? iso(row.atUtc);
      if (dbm === null || !timestampUtc) return null;
      return {
        nodeId: asString(row.nodeId) ?? asString(row.deviceId) ?? "device",
        name: asString(row.name) ?? asString(row.nodeId) ?? "device",
        timestampUtc,
        dbm,
      };
    })
    .filter((item): item is RssiSample => item != null);
}

function normalizeRuleHistory(payload: unknown): RuleHistorySnapshot[] {
  const list = Array.isArray(payload) ? payload : [];
  return list
    .map((item) => {
      const row = asRecord(item);
      if (!row) return null;
      const date = asString(row.date);
      const deviceKind = asString(row.deviceKind);
      const plannedOnSeconds = asNumber(row.plannedOnSeconds);
      if (!date || !deviceKind || plannedOnSeconds === null) return null;
      return { date, deviceKind, plannedOnSeconds };
    })
    .filter((item): item is RuleHistorySnapshot => item != null);
}

function normalizeCommands(payload: unknown): CommandRecord[] {
  const list = Array.isArray(payload) ? payload : [];
  return list
    .map((item) => {
      const row = asRecord(item);
      if (!row) return null;
      return {
        actuatorKind: asString(row.actuatorKind) ?? asString(row.kind) ?? "unknown",
        issuedAtUtc: iso(row.issuedAtUtc) ?? iso(row.issuedAt) ?? new Date().toISOString(),
        succeeded: row.succeeded !== false,
        source: asString(row.source),
        error: asString(row.error),
      };
    })
    .filter((item): item is CommandRecord => item != null);
}

export function metricInstalled(bundle: ReportBundle, metric: string): boolean {
  const aliases: Record<string, string[]> = {
    temperature: ["temperature", "airTempC"],
    humidity: ["humidity", "humidityPct"],
    vpd: ["vpd"],
    ph: ["ph"],
    airQuality: ["airQuality", "airquality"],
    ec: ["ec"],
    solutionTemperature: ["solutionTemperature", "waterTemp"],
    dissolvedOxygen: ["dissolvedOxygen", "do"],
    ppfd: ["ppfd"],
    dli: ["dli", "ppfd"],
    drainEc: ["drainEc"],
  };
  const keys = aliases[metric] ?? [metric];
  const row = bundle.metrics.find((item) => keys.includes(item.metric));
  if (row) return row.installed && row.state !== "notInstalled";
  const series = bundle.history[metric];
  if (series) return series.sensorInstalled;
  return false;
}

export function seriesHasPoints(bundle: ReportBundle, metric: string): boolean {
  return (bundle.history[metric]?.points ?? []).some(
    (point) => point.average !== null || point.value !== null
  );
}

export { historyHasAdvisory };
