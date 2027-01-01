import {
  clampRangeToEarliest,
  earliestTimestamp,
  fetchActuatorCommands,
  fetchDosingRecords,
  fetchHarvests,
  fetchRelayWattage,
  fetchRssiHistory,
  fetchRuleHistory,
  fetchStageHistory,
  loadCapabilities,
  recordingSinceNote,
  sourceAvailable,
  sourceEarliest,
} from "../api/reportSources";
import { zonedDateKey } from "./time";
import { HydrotronicsApiClient } from "../services/apiClient";
import { normalizeActuatorRuns, normalizeActuators } from "../utils/apiNormalize";
import { normalizeTimerRules } from "../utils/timerWrite";
import {
  HistorySeries,
  MetricInventoryItem,
  ReportAlert,
  ReportBundle,
  ReportCalibration,
  ReportDevice,
  ReportRestart,
  ReportStill,
  SetpointBand,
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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  let res: Response;
  try {
    res = await fetch(api.buildUrl(path), { headers: api.buildHeaders(), signal: controller.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error(`Timed out loading ${path}`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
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
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Timed out")) throw error;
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
    const appliesFromKey = metric.includes("night") ? "night" : metric.includes("day") ? "day" : null;
    const applies = appliesRaw === "day" || appliesRaw === "night" ? appliesRaw : appliesFromKey ?? "always";
    const unit = (asString(row.unit) ?? "").toLowerCase();
    let rangeLow = asNumber(row.rangeLow);
    let rangeHigh = asNumber(row.rangeHigh);
    const tempMetric = metric.includes("temp") || metric === "temperature" || metric === "airTempC";
    const fahrenheit = unit.includes("f") || (tempMetric && ((rangeLow ?? 0) > 45 || (rangeHigh ?? 0) > 45));
    if (tempMetric && fahrenheit) {
      if (rangeLow !== null) rangeLow = ((rangeLow - 32) * 5) / 9;
      if (rangeHigh !== null) rangeHigh = ((rangeHigh - 32) * 5) / 9;
    }
    bands.push({
      metric,
      rangeLow,
      rangeHigh,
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
    reportSources: [],
    lightSchedule: null,
    phaseNote: null,
    recordingNotes: [],
  };
}

export async function loadLiveBundle(
  api: HydrotronicsApiClient,
  fromUtc: string,
  toUtc: string,
  nowUtc: string,
  timezone: string
): Promise<ReportBundle> {
  const clamped = clampClientRange(fromUtc, toUtc, nowUtc);
  fromUtc = clamped.fromUtc;
  toUtc = clamped.toUtc;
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
    "drainEc",
    "co2",
  ];

  const capabilities = await loadCapabilities(api);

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
    rulesPayload,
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
    getJsonOptional(api, "/api/v2/timers/rules"),
  ]);

  const mq135Ready = sourceAvailable(capabilities, "mq135History");
  const mq135Earliest = sourceEarliest(capabilities, "mq135History");
  const airRange = clampRangeToEarliest(fromUtc, toUtc, mq135Earliest);
  const airSpanDays = (Date.parse(toUtc) - Date.parse(fromUtc)) / 86_400_000;
  const airLongBucket = airSpanDays > 60 ? "day" : "hour";

  const historyEntries = await Promise.all(
    historyMetrics.map(async (metric) => {
      if (metric === "airQuality" && !recent && !mq135Ready) {
        return [metric, undefined, null] as const;
      }
      const useBucket = metric === "airQuality" ? (recent ? "raw" : airLongBucket) : bucket;
      const rangeFrom = metric === "airQuality" ? airRange.fromUtc : fromUtc;
      const rangeTo = metric === "airQuality" ? airRange.toUtc : toUtc;
      const params = new URLSearchParams({ metric, from: rangeFrom, to: rangeTo, bucket: useBucket });
      const payload = await getJsonOptional(api, `/api/history?${params.toString()}`);
      return [metric, payload ? normalizeHistory(metric, payload) : undefined, payload] as const;
    })
  );

  const history: Record<string, HistorySeries> = {};
  for (const [metric, series] of historyEntries) {
    if (series) history[metric] = series;
  }
  if (mq135Ready && recent) {
    const hourly = await getJsonOptional(
      api,
      `/api/history?${new URLSearchParams({ metric: "airQuality", from: airRange.fromUtc, to: airRange.toUtc, bucket: "hour" }).toString()}`
    );
    if (hourly) history.airQualityHourly = normalizeHistory("airQuality", hourly);
  } else if (mq135Ready && history.airQuality) {
    history.airQualityHourly = history.airQuality;
  }

  const actuators = normalizeActuators(actuatorsPayload).map((item) => ({
    id: item.id,
    kind: String(item.kind),
    name: item.name,
    relayIndex: item.relayIndex,
  }));

  const runLists = await Promise.all(
    actuators.map(async (actuator) => {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(actuator.id)) return [];
      const payload = await getJsonOptional(
        api,
        `/api/actuators/${encodeURIComponent(actuator.id)}/history?from=${encodeURIComponent(fromUtc)}&to=${encodeURIComponent(toUtc)}`
      );
      return normalizeActuatorRuns(payload, toUtc).map((run) => ({
        actuatorId: run.actuatorId ?? actuator.id,
        actuatorKind: run.actuatorKind ?? actuator.kind,
        onFromUtc: run.onFromUtc,
        toUtc: run.toUtc,
      }));
    })
  );

  const dosing = asRecord(dosingPayload);
  const started = asNumber(dosing?.startedCount) ?? 0;
  const completed = asNumber(dosing?.completedCount) ?? 0;
  const aborted = asNumber(dosing?.abortedCount) ?? 0;

  const settings = asRecord(settingsPayload);
  const general = asRecord(settings?.general) ?? {};
  const schedule = lightScheduleFromRules(rulesPayload) ?? lightScheduleFromSettings(settings);
  const phaseNote = schedule
    ? "Day and night follow the light schedule."
    : runLists.flat().some((run) => run.actuatorKind.toLowerCase().includes("light"))
      ? "Day and night follow recorded light times."
      : "Day and night use 6:00 AM to 10:00 PM because no light schedule was available.";

  const commandRange = clampRangeToEarliest(fromUtc, toUtc, sourceEarliest(capabilities, "actuatorCommands"));
  const ruleRange = clampRangeToEarliest(fromUtc, toUtc, sourceEarliest(capabilities, "ruleHistory"));
  const rssiRange = clampRangeToEarliest(fromUtc, toUtc, sourceEarliest(capabilities, "rssiHistory"));
  const stageRange = clampRangeToEarliest(fromUtc, toUtc, sourceEarliest(capabilities, "stages"));
  const doseRange = clampRangeToEarliest(fromUtc, toUtc, sourceEarliest(capabilities, "dosing"));
  const harvestRange = clampRangeToEarliest(fromUtc, toUtc, sourceEarliest(capabilities, "harvests"));

  const [commands, ruleHistory, rssiHistory, stageHistory, doses, harvests, wattageRemote] = await Promise.all([
    sourceAvailable(capabilities, "actuatorCommands") ? fetchActuatorCommands(api, commandRange.fromUtc, commandRange.toUtc) : Promise.resolve([]),
    sourceAvailable(capabilities, "ruleHistory") ? fetchRuleHistory(api, ruleRange.fromUtc, ruleRange.toUtc) : Promise.resolve([]),
    sourceAvailable(capabilities, "rssiHistory") ? fetchRssiHistory(api, rssiRange.fromUtc, rssiRange.toUtc) : Promise.resolve([]),
    sourceAvailable(capabilities, "stages") ? fetchStageHistory(api, stageRange.fromUtc, stageRange.toUtc) : Promise.resolve([]),
    sourceAvailable(capabilities, "dosing") ? fetchDosingRecords(api, doseRange.fromUtc, doseRange.toUtc) : Promise.resolve([]),
    sourceAvailable(capabilities, "harvests") ? fetchHarvests(api, harvestRange.fromUtc, harvestRange.toUtc) : Promise.resolve([]),
    sourceAvailable(capabilities, "relayWattage") ? fetchRelayWattage(api) : Promise.resolve(null),
  ]);

  const noteFor = (id: Parameters<typeof sourceEarliest>[1], fallback: string | null) => {
    const earliest = sourceEarliest(capabilities, id) ?? fallback;
    return recordingSinceNote(fromUtc, earliest, formatNoteDate(earliest, timezone));
  };
  const recordingNotes = [
    noteFor("actuatorCommands", earliestTimestamp(commands.map((item) => item.ts))),
    noteFor("ruleHistory", earliestTimestamp(ruleHistory.map((item) => item.ts))),
    noteFor("rssiHistory", earliestTimestamp(rssiHistory.map((item) => item.ts))),
    noteFor("dosing", earliestTimestamp(doses.map((item) => item.ts))),
    noteFor("harvests", earliestTimestamp(harvests.map((item) => `${item.date}T00:00:00.000Z`))),
    noteFor("mq135History", earliestTimestamp((history.airQualityHourly ?? history.airQuality)?.points.map((point) => point.timestampUtc) ?? [])),
    noteFor("stages", earliestTimestamp(stageHistory.map((item) => item.startedAt))),
  ].filter((note): note is string => Boolean(note));

  const wattage = wattageRemote
    ? { lights: wattageRemote.lights, pump: wattageRemote.pump, fan: wattageRemote.fan, exhaust: wattageRemote.exhaust, pricePerKwh: asNumber(general.energyPricePerKwh) }
    : sourceAvailable(capabilities, "relayWattage")
      ? { lights: null, pump: null, fan: null, exhaust: null, pricePerKwh: null }
      : readWattage(general);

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
    doses: doses.map((dose) => ({
      id: dose.id,
      startedUtc: dose.ts,
      substance: dose.kind,
      requestedMl: dose.amountMl,
      deliveredMl: dose.amountMl,
      status: dose.source,
      note: dose.note ?? null,
    })),
    harvests: harvests.map((row) => ({
      id: row.id,
      date: row.date,
      weightG: row.weightGrams,
      berryCount: row.count ?? null,
      cullG: row.grade === "cull" ? row.weightGrams : null,
      brix: null,
      grade: row.grade ?? null,
      note: row.note ?? null,
    })),
    stageHistory: stageHistory.map((row) => ({
      id: row.id,
      stage: row.stage,
      startedUtc: row.startedAt,
      endedUtc: row.endedAt ?? null,
      note: row.note ?? null,
    })),
    rssiHistory: rssiHistory.map((row) => ({
      nodeId: row.deviceId,
      name: row.deviceName,
      timestampUtc: row.ts,
      dbm: row.rssiDbm,
    })),
    ruleHistory: ruleHistory.map((row) => ({
      id: row.id,
      ts: row.ts,
      ruleId: row.ruleId,
      ruleName: row.ruleName,
      action: row.action,
      result: row.result,
      reason: row.reason ?? null,
      date: zonedDateKey(row.ts, timezone),
      deviceKind: row.ruleName,
      plannedOnSeconds: null,
    })),
    commands: commands.map((row) => ({
      id: row.id,
      actuatorKind: row.actuator,
      issuedAtUtc: row.ts,
      succeeded: row.success !== false,
      source: row.source,
      error: row.error ?? null,
      state: row.state,
    })),
    wattage,
    dosingDelivered: started + completed + aborted > 0 || doses.length > 0,
    reportSources: capabilities.reportSources,
    lightSchedule: schedule,
    phaseNote,
    recordingNotes,
  };
}

function clampClientRange(fromUtc: string, toUtc: string, nowUtc: string): { fromUtc: string; toUtc: string } {
  let toMs = Math.min(Date.parse(toUtc), Date.parse(nowUtc));
  let fromMs = Date.parse(fromUtc);
  const max = 366 * 24 * 3_600_000;
  if (toMs - fromMs > max) fromMs = toMs - max;
  if (fromMs > Date.parse(nowUtc)) fromMs = Date.parse(nowUtc) - 60_000;
  return { fromUtc: new Date(fromMs).toISOString(), toUtc: new Date(toMs).toISOString() };
}

function formatNoteDate(iso: string | null, timeZone: string): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });
}

function lightScheduleFromRules(payload: unknown): { startMinutes: number; durationHours: number } | null {
  const rules = normalizeTimerRules(payload).filter((rule) => rule.enabled && String(rule.deviceKind).toLowerCase().includes("light") && rule.mode === "Window" && rule.desiredOn !== false);
  const rule = rules[0];
  if (!rule?.startTime || !rule.endTime) return null;
  const start = parseClockMinutes(rule.startTime);
  const end = parseClockMinutes(rule.endTime);
  if (start === null || end === null) return null;
  const durationHours = ((end - start + 24 * 60) % (24 * 60)) / 60 || 24;
  return { startMinutes: start, durationHours };
}

function lightScheduleFromSettings(settings: Record<string, unknown> | null): { startMinutes: number; durationHours: number } | null {
  const timers = asRecord(settings?.timers);
  const startText = asString(timers?.photoperiodStart) ?? asString(settings?.photoperiodStart);
  const hours = asNumber(timers?.photoperiodHours) ?? asNumber(settings?.photoperiodHours);
  const start = startText ? parseClockMinutes(startText) : null;
  if (start === null || hours === null) return null;
  return { startMinutes: start, durationHours: hours };
}

function parseClockMinutes(value: string): number | null {
  const match = value.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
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
