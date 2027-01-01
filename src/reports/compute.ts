import { ActuatorRun, HistorySample, HistorySeries, PhaseFilter, SetpointBand } from "./types";
import { zonedDateKey, zonedParts } from "./time";

export function sampleValue(point: HistorySample): number | null {
  if (point.average !== null && point.average !== undefined) return point.average;
  if (point.value !== null && point.value !== undefined) return point.value;
  return null;
}

export function seriesPoints(series: HistorySeries | undefined): HistorySample[] {
  return series?.points ?? [];
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function minOf(values: number[]): number | null {
  return values.length ? Math.min(...values) : null;
}

export function maxOf(values: number[]): number | null {
  return values.length ? Math.max(...values) : null;
}

export function inRange(value: number, low: number | null, high: number | null): boolean {
  if (low !== null && value < low) return false;
  if (high !== null && value > high) return false;
  return true;
}

export function coveragePct(series: HistorySeries | undefined, expectedHours: number): number | null {
  if (!series || expectedHours <= 0) return null;
  const present = distinctHourBuckets(series.points).size;
  return Math.max(0, Math.min(100, (present / expectedHours) * 100));
}

/** Distinct UTC hour starts that contain at least one reading. */
export function distinctHourBuckets(points: Array<{ timestampUtc: string; value?: number | null; average?: number | null }>): Set<number> {
  const buckets = new Set<number>();
  for (const point of points) {
    const value = point.average ?? point.value;
    if (value === null || value === undefined) continue;
    const ms = Date.parse(point.timestampUtc);
    if (Number.isNaN(ms)) continue;
    buckets.add(Math.floor(ms / 3_600_000));
  }
  return buckets;
}

/**
 * Hourly coverage up to now. Expected hours are the distinct hour buckets that
 * overlap [from, min(to, now)). Covered hours are distinct buckets with data.
 * The result is capped at 100.
 */
export function hourlyCoveragePct(
  points: Array<{ timestampUtc: string; value?: number | null; average?: number | null }>,
  fromUtc: string,
  toUtc: string,
  nowUtc: string
): number | null {
  const start = Date.parse(fromUtc);
  const end = Math.min(Date.parse(toUtc), Date.parse(nowUtc));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  const first = Math.floor(start / 3_600_000);
  const last = Math.floor((end - 1) / 3_600_000);
  const expected = last - first + 1;
  if (expected <= 0) return null;
  let covered = 0;
  for (const bucket of distinctHourBuckets(points)) {
    if (bucket >= first && bucket <= last) covered += 1;
  }
  return Math.max(0, Math.min(100, (covered / expected) * 100));
}

export function lightsOnAt(runs: ActuatorRun[], isoUtc: string): boolean | null {
  const lights = runs.filter((run) => {
    const kind = run.actuatorKind.toLowerCase();
    return kind === "lights" || kind === "light";
  });
  if (lights.length === 0) return null;
  const t = new Date(isoUtc).getTime();
  const spanFrom = Math.min(...lights.map((run) => new Date(run.onFromUtc).getTime()));
  const spanTo = Math.max(...lights.map((run) => new Date(run.toUtc).getTime()));
  if (t < spanFrom || t >= spanTo) return null;
  return lights.some((run) => t >= new Date(run.onFromUtc).getTime() && t < new Date(run.toUtc).getTime());
}

export function scheduleLightsOn(isoUtc: string, timeZone: string, schedule: { startMinutes: number; durationHours: number }): boolean {
  const parts = zonedParts(isoUtc, timeZone);
  const minute = parts.hour * 60 + parts.minute;
  const start = schedule.startMinutes;
  const duration = Math.max(0, Math.min(24, schedule.durationHours)) * 60;
  if (duration >= 24 * 60) return true;
  const end = start + duration;
  if (end <= 24 * 60) return minute >= start && minute < end;
  return minute >= start || minute < end - 24 * 60;
}

export function phaseOf(
  isoUtc: string,
  runs: ActuatorRun[],
  timeZone: string,
  schedule?: { startMinutes: number; durationHours: number } | null
): "day" | "night" {
  if (schedule) return scheduleLightsOn(isoUtc, timeZone, schedule) ? "day" : "night";
  const lights = lightsOnAt(runs, isoUtc);
  if (lights === true) return "day";
  if (lights === false) return "night";
  const hour = zonedParts(isoUtc, timeZone).hour;
  return hour >= 6 && hour < 22 ? "day" : "night";
}

export function coverageInRange(
  points: Array<{ timestampUtc: string }>,
  expectedHours: number
): number | null {
  if (expectedHours <= 0) return null;
  return Math.max(0, Math.min(100, (points.length / expectedHours) * 100));
}

export function matchesPhase(
  isoUtc: string,
  runs: ActuatorRun[],
  timeZone: string,
  phase: PhaseFilter
): boolean {
  if (phase === "all") return true;
  return phaseOf(isoUtc, runs, timeZone) === phase;
}

export function bandFor(
  setpoints: SetpointBand[],
  metric: string,
  phase: "day" | "night" | "always"
): { low: number | null; high: number | null } {
  const aliases: Record<string, string[]> = {
    temperature: ["temperature", "airTempC", "airtemp", "air_temp_day_c", "air_temp_night_c"],
    humidity: ["humidity", "humidityPct", "rh_day_pct", "rh_night_pct"],
    vpd: ["vpd", "vpdKpa", "vpd_day_kpa", "vpd_night_kpa"],
    ph: ["ph"],
  };
  const keys = aliases[metric] ?? [metric];
  const phaseKeys =
    metric === "temperature"
      ? phase === "night"
        ? ["air_temp_night_c"]
        : phase === "day"
          ? ["air_temp_day_c"]
          : keys
      : metric === "humidity"
        ? phase === "night"
          ? ["rh_night_pct"]
          : phase === "day"
            ? ["rh_day_pct"]
            : keys
        : metric === "vpd"
          ? phase === "night"
            ? ["vpd_night_kpa"]
            : phase === "day"
              ? ["vpd_day_kpa"]
              : keys
          : keys;
  const match =
    setpoints.find((row) => phaseKeys.includes(row.metric) && (row.applies === phase || row.applies === "always")) ??
    setpoints.find((row) => keys.includes(row.metric) && row.applies === phase) ??
    setpoints.find((row) => keys.includes(row.metric) && row.applies === "always") ??
    setpoints.find((row) => keys.includes(row.metric));
  return { low: match?.rangeLow ?? null, high: match?.rangeHigh ?? null };
}

export function defaultBand(metric: string, phase: "day" | "night"): { low: number; high: number } {
  if (metric === "temperature") return phase === "day" ? { low: 20, high: 24 } : { low: 20, high: 24 };
  if (metric === "humidity") return phase === "day" ? { low: 50, high: 70 } : { low: 70, high: 88 };
  if (metric === "vpd") return phase === "day" ? { low: 0.8, high: 1.2 } : { low: 0.15, high: 0.5 };
  if (metric === "ph") return { low: 5.5, high: 6.2 };
  return { low: 0, high: 100 };
}

export function resolvedBand(
  setpoints: SetpointBand[],
  metric: string,
  phase: "day" | "night"
): { low: number; high: number } {
  const found = bandFor(setpoints, metric, phase);
  const fallback = defaultBand(metric, phase);
  return {
    low: found.low ?? fallback.low,
    high: found.high ?? fallback.high,
  };
}

export function runtimeHours(runs: ActuatorRun[], fromUtc: string, toUtc: string, kind?: string): number {
  const start = new Date(fromUtc).getTime();
  const end = new Date(toUtc).getTime();
  let ms = 0;
  for (const run of runs) {
    if (kind) {
      const runKind = run.actuatorKind.toLowerCase();
      const wanted = kind.toLowerCase();
      if (runKind !== wanted && !(wanted === "lights" && runKind === "light")) continue;
    }
    const on = Math.max(start, new Date(run.onFromUtc).getTime());
    const off = Math.min(end, new Date(run.toUtc).getTime());
    if (off > on) ms += off - on;
  }
  return ms / 3_600_000;
}

export function cycleCount(runs: ActuatorRun[], fromUtc: string, toUtc: string, kind: string): number {
  const start = new Date(fromUtc).getTime();
  const end = new Date(toUtc).getTime();
  return runs.filter((run) => {
    const runKind = run.actuatorKind.toLowerCase();
    const wanted = kind.toLowerCase();
    const kindOk = runKind === wanted || (wanted === "lights" && runKind === "light");
    const on = new Date(run.onFromUtc).getTime();
    return kindOk && on >= start && on < end;
  }).length;
}

export function dewPointC(tempC: number, humidityPct: number): number {
  const rh = Math.max(1, Math.min(100, humidityPct));
  const gamma = Math.log(rh / 100) + (17.625 * tempC) / (243.04 + tempC);
  return (243.04 * gamma) / (17.625 - gamma);
}

export function vpdKpa(tempC: number, humidityPct: number): number {
  const svp = 0.6108 * Math.exp((17.27 * tempC) / (tempC + 237.3));
  return svp * (1 - humidityPct / 100);
}

export function alignedPairs(
  temp: HistorySeries | undefined,
  humidity: HistorySeries | undefined
): Array<{ timestampUtc: string; tempC: number; humidityPct: number }> {
  const humByTime = new Map(
    seriesPoints(humidity)
      .map((point) => [point.timestampUtc, sampleValue(point)] as const)
      .filter((entry): entry is readonly [string, number] => entry[1] !== null)
  );
  const out: Array<{ timestampUtc: string; tempC: number; humidityPct: number }> = [];
  for (const point of seriesPoints(temp)) {
    const t = sampleValue(point);
    const h = humByTime.get(point.timestampUtc);
    if (t === null || h === undefined) continue;
    out.push({ timestampUtc: point.timestampUtc, tempC: t, humidityPct: h });
  }
  return out;
}

export function groupByDay<T extends { timestampUtc: string }>(
  rows: T[],
  timeZone: string
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const key = zonedDateKey(row.timestampUtc, timeZone);
    const list = map.get(key) ?? [];
    list.push(row);
    map.set(key, list);
  }
  return map;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function overlapHours(aFrom: string, aTo: string, bFrom: string, bTo: string): number {
  const start = Math.max(new Date(aFrom).getTime(), new Date(bFrom).getTime());
  const end = Math.min(new Date(aTo).getTime(), new Date(bTo).getTime());
  return Math.max(0, (end - start) / 3_600_000);
}

export function expectedHourCount(fromUtc: string, toUtc: string, nowUtc = toUtc): number {
  const start = Date.parse(fromUtc);
  const end = Math.min(Date.parse(toUtc), Date.parse(nowUtc));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 1;
  const first = Math.floor(start / 3_600_000);
  const last = Math.floor((end - 1) / 3_600_000);
  return Math.max(1, last - first + 1);
}

export function rollingMedian(values: number[], window: number): Array<number | null> {
  return values.map((_, index) => {
    const slice = values.slice(Math.max(0, index - window + 1), index + 1);
    return median(slice);
  });
}

export function pearson(xs: number[], ys: number[]): number | null {
  if (xs.length < 2 || xs.length !== ys.length) return null;
  const mx = mean(xs);
  const my = mean(ys);
  if (mx === null || my === null) return null;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < xs.length; i++) {
    const vx = xs[i] - mx;
    const vy = ys[i] - my;
    num += vx * vy;
    dx += vx * vx;
    dy += vy * vy;
  }
  if (dx === 0 || dy === 0) return null;
  return num / Math.sqrt(dx * dy);
}
