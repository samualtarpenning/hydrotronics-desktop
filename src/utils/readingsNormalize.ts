import {
  CurrentReadingsDto,
  DashboardMetricDto,
  ReadingDto,
  SensorReadingDto,
} from "../types/api";

const METRIC_ALIASES: Record<string, string> = {
  temperature: "temperature",
  airtemp: "temperature",
  airtempc: "temperature",
  temp: "temperature",
  humidity: "humidity",
  humiditypct: "humidity",
  vpd: "vpd",
  vpdKpa: "vpd",
  ph: "ph",
  airquality: "airQuality",
  air_quality: "airQuality",
  mq135: "airQuality",
  ec: "ec",
  ecMsCm: "ec",
  watertemp: "waterTemp",
  watertempc: "waterTemp",
  solutiontemperature: "waterTemp",
  solutiontemp: "waterTemp",
};

export const LIVE_READINGS_SAMPLE: ReadingDto[] = [
  {
    deviceId: "2a9d...",
    metric: "airQuality",
    value: 21,
    unit: "counts",
    recordedAt: "2026-12-23T00:34:50.880Z",
    quality: "valid",
    derived: false,
    smoothedValue: 19.5,
    baseline24h: 19,
    percentOfBaseline: 102.6,
    advisoryState: "Normal",
  },
  {
    metric: "temperature",
    value: 24.5,
    unit: "C",
    recordedAt: "2026-12-23T00:34:50.880Z",
    quality: "valid",
    derived: false,
  },
  {
    metric: "humidity",
    value: 40.9,
    unit: "%",
    recordedAt: "2026-12-23T00:34:50.880Z",
    quality: "valid",
    derived: false,
  },
  {
    metric: "vpd",
    value: 1.817,
    unit: "kPa",
    recordedAt: "2026-12-23T00:34:50.880Z",
    quality: "valid",
    derived: true,
  },
];

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function canonicalMetric(metric: string | null | undefined): string | null {
  if (!metric) return null;
  const compact = metric.trim().replace(/[\s_-]/g, "");
  const lower = compact.toLowerCase();
  return METRIC_ALIASES[metric] ?? METRIC_ALIASES[lower] ?? METRIC_ALIASES[compact] ?? lower;
}

export function parseReading(raw: unknown): ReadingDto | null {
  const record = asRecord(raw);
  if (!record) return null;
  const metric = canonicalMetric(asString(record.metric) ?? asString(record.Metric));
  if (!metric) return null;
  return {
    deviceId: asString(record.deviceId) ?? asString(record.DeviceId),
    metric,
    value: asNumber(record.value ?? record.Value),
    unit: asString(record.unit) ?? asString(record.Unit),
    recordedAt:
      asString(record.recordedAt) ??
      asString(record.recordedAtUtc) ??
      asString(record.RecordedAt),
    recordedAtUtc: asString(record.recordedAtUtc) ?? asString(record.recordedAt),
    quality: asString(record.quality) ?? asString(record.Quality),
    derived: record.derived === true || record.Derived === true,
    installed:
      typeof record.installed === "boolean"
        ? record.installed
        : typeof record.Installed === "boolean"
          ? record.Installed
          : undefined,
    smoothedValue: asNumber(record.smoothedValue ?? record.SmoothedValue),
    baseline24h: asNumber(record.baseline24h ?? record.Baseline24h),
    percentOfBaseline: asNumber(record.percentOfBaseline ?? record.PercentOfBaseline),
    advisoryState: asString(record.advisoryState) ?? asString(record.AdvisoryState),
  };
}

export function parseReadingsPayload(payload: unknown): ReadingDto[] {
  if (Array.isArray(payload)) {
    return payload.map(parseReading).filter((item): item is ReadingDto => item != null);
  }
  const record = asRecord(payload);
  if (!record) return [];
  if (record.byMetric && typeof record.byMetric === "object" && !Array.isArray(record.byMetric)) {
    return parseReadingsPayload(Object.values(record.byMetric as Record<string, unknown>));
  }
  if (Array.isArray(record.readings)) return parseReadingsPayload(record.readings);
  if (Array.isArray(record.metrics)) {
    return record.metrics
      .map((item) => parseReading(item))
      .filter((item): item is ReadingDto => item != null);
  }
  if (typeof record.metric === "string") {
    const one = parseReading(record);
    return one ? [one] : [];
  }

  // Legacy flat object used by older desktop mocks.
  const legacy: ReadingDto[] = [];
  const push = (metric: string, value: unknown, extra?: Partial<ReadingDto>) => {
    const num = asNumber(value);
    if (num == null && extra?.smoothedValue == null) return;
    legacy.push({
      metric,
      value: num,
      recordedAt: asString(record.recordedAtUtc) ?? asString(record.recordedAt),
      ...extra,
    });
  };
  push("temperature", record.airTempC);
  push("humidity", record.humidityPct);
  push("vpd", record.vpdKpa, { derived: true });
  push("ph", record.ph);
  push("ec", record.ecMsCm);
  push("waterTemp", record.waterTempC);
  push("airQuality", record.airQualityRaw ?? record.airQualitySmoothed, {
    smoothedValue: asNumber(record.airQualitySmoothed),
    baseline24h: asNumber(record.airQualityBaseline24h),
    percentOfBaseline: asNumber(record.airQualityPercentOfBaseline),
    advisoryState: asString(record.airQualityAdvisoryState),
  });
  return legacy;
}

export function readingsArrayToMap(readings: ReadingDto[]): Record<string, ReadingDto> {
  const map: Record<string, ReadingDto> = {};
  for (const reading of readings) {
    const key = canonicalMetric(reading.metric);
    if (!key) continue;
    map[key] = { ...reading, metric: key };
  }
  return map;
}

function latestRecordedAt(map: Record<string, ReadingDto>): string | undefined {
  let latest: string | undefined;
  let latestMs = -Infinity;
  for (const reading of Object.values(map)) {
    const stamp = reading.recordedAt ?? reading.recordedAtUtc;
    if (!stamp) continue;
    const ms = Date.parse(stamp);
    if (!Number.isNaN(ms) && ms >= latestMs) {
      latestMs = ms;
      latest = stamp;
    }
  }
  return latest;
}

function toSensor(reading: ReadingDto): SensorReadingDto {
  return {
    metric: reading.metric,
    value: reading.value,
    unit: reading.unit ?? undefined,
    status: reading.quality ?? undefined,
    installed: reading.installed,
    recordedAtUtc: reading.recordedAt ?? reading.recordedAtUtc ?? undefined,
    smoothedValue: reading.smoothedValue,
    baseline24h: reading.baseline24h,
    percentOfBaseline: reading.percentOfBaseline,
    advisoryState: reading.advisoryState,
  };
}

export function snapshotFromMetricMap(
  map: Record<string, ReadingDto>,
  installed?: Record<string, boolean>
): CurrentReadingsDto {
  const temperature = map.temperature;
  const humidity = map.humidity;
  const vpd = map.vpd;
  const ph = map.ph;
  const ec = map.ec;
  const waterTemp = map.waterTemp;
  const air = map.airQuality;
  return {
    recordedAtUtc: latestRecordedAt(map),
    airTempC: temperature?.value ?? null,
    humidityPct: humidity?.value ?? null,
    vpdKpa: vpd?.value ?? null,
    ph: ph?.value ?? null,
    ecMsCm: ec?.value ?? null,
    waterTempC: waterTemp?.value ?? null,
    airQualityRaw: air?.value ?? null,
    airQualitySmoothed: air?.smoothedValue ?? air?.value ?? null,
    airQualityBaseline24h: air?.baseline24h ?? null,
    airQualityPercentOfBaseline: air?.percentOfBaseline ?? null,
    airQualityAdvisoryState: air?.advisoryState ?? null,
    sensors: Object.values(map).map(toSensor),
    byMetric: map,
    installed,
  };
}

export function normalizeCurrentReadings(
  payload: unknown,
  previous?: CurrentReadingsDto | null
): CurrentReadingsDto {
  const incoming = readingsArrayToMap(parseReadingsPayload(payload));
  const merged = { ...(previous?.byMetric ?? {}), ...incoming };
  return snapshotFromMetricMap(merged, previous?.installed);
}

export function mergeReadings(
  previous: CurrentReadingsDto | null | undefined,
  incoming: unknown
): CurrentReadingsDto {
  return normalizeCurrentReadings(incoming, previous ?? undefined);
}

export function applyDashboardMetrics(
  readings: CurrentReadingsDto,
  metrics: DashboardMetricDto[] | undefined
): CurrentReadingsDto {
  if (!metrics || metrics.length === 0) return readings;
  const installed = { ...(readings.installed ?? {}) };
  const map = { ...(readings.byMetric ?? {}) };
  for (const metric of metrics) {
    const key = canonicalMetric(metric.metric);
    if (!key) continue;
    installed[key] = metric.installed;
    const existing = map[key];
    if (!existing && metric.value != null) {
      map[key] = {
        metric: key,
        value: metric.value,
        unit: metric.unit,
        recordedAt: metric.recordedAt,
        quality: metric.quality,
        derived: metric.derived,
        installed: metric.installed,
        smoothedValue: metric.smoothedValue,
        baseline24h: metric.baseline24h,
        percentOfBaseline: metric.percentOfBaseline,
        advisoryState: metric.advisoryState,
      };
    } else if (existing) {
      map[key] = {
        ...existing,
        installed: metric.installed,
        smoothedValue: existing.smoothedValue ?? metric.smoothedValue,
        baseline24h: existing.baseline24h ?? metric.baseline24h,
        percentOfBaseline: existing.percentOfBaseline ?? metric.percentOfBaseline,
        advisoryState: existing.advisoryState ?? metric.advisoryState,
      };
    }
  }
  return snapshotFromMetricMap(map, installed);
}

export function isMetricInstalled(
  readings: CurrentReadingsDto,
  metric: string,
  fallback = true
): boolean {
  const key = canonicalMetric(metric);
  if (!key) return fallback;
  if (readings.installed && key in readings.installed) return readings.installed[key] !== false;
  return fallback;
}
