import { emptyBundle } from "./reportsClient";
import { HistorySample, ReportBundle } from "./types";

/** Screenshot and unit-test fixture. Never used on the live production path. */
export const REPORT_FIXTURE_NOW = "2026-12-30T22:05:00.000Z";
export const REPORT_FIXTURE_TZ = "America/Chicago";

function hourPoints(
  startUtc: string,
  hours: number,
  valueAt: (index: number, hourUtc: number) => number | null
): HistorySample[] {
  const start = new Date(startUtc).getTime();
  return Array.from({ length: hours }, (_, index) => {
    const timestampUtc = new Date(start + index * 3_600_000).toISOString();
    const hourUtc = new Date(timestampUtc).getUTCHours();
    const value = valueAt(index, hourUtc);
    return {
      timestampUtc,
      value,
      min: value,
      max: value,
      average: value,
      sampleCount: value === null ? 0 : 12,
    };
  });
}

export function buildReportFixtureBundle(): ReportBundle {
  const bundle = emptyBundle(REPORT_FIXTURE_NOW, REPORT_FIXTURE_TZ);
  const from = "2026-12-16T12:00:00.000Z";
  bundle.metrics = [
    { metric: "temperature", installed: true, state: "ok", unit: "C" },
    { metric: "humidity", installed: true, state: "ok", unit: "%" },
    { metric: "vpd", installed: true, state: "ok", unit: "kPa" },
    { metric: "ph", installed: true, state: "fault", unit: "pH" },
    { metric: "airQuality", installed: true, state: "ok", unit: "counts" },
    { metric: "ec", installed: false, state: "notInstalled", unit: "mS/cm" },
    { metric: "solutionTemperature", installed: false, state: "notInstalled", unit: "C" },
    { metric: "dissolvedOxygen", installed: false, state: "notInstalled", unit: "mg/L" },
    { metric: "dli", installed: false, state: "notInstalled", unit: "mol" },
    { metric: "ppfd", installed: false, state: "notInstalled", unit: "umol" },
    { metric: "co2", installed: false, state: "notInstalled", unit: "ppm" },
  ];
  bundle.history.temperature = {
    metric: "temperature",
    bucket: "hour",
    sensorInstalled: true,
    timeInTargetHours: 20,
    totalHours: 24,
    points: hourPoints(from, 24 * 15, (index) => {
      const hour = (6 + (index % 24)) % 24;
      const day = hour >= 6 && hour < 22;
      const late = index > 24 * 14 + 18;
      if (late) return 24.8;
      return day ? 23.1 + Math.sin(index / 5) * 0.4 : 20.7 + Math.cos(index / 6) * 0.3;
    }),
  };
  bundle.history.humidity = {
    metric: "humidity",
    bucket: "hour",
    sensorInstalled: true,
    timeInTargetHours: 16,
    totalHours: 24,
    points: hourPoints(from, 24 * 15, (index) => {
      const hour = (6 + (index % 24)) % 24;
      const day = hour >= 6 && hour < 22;
      const late = index > 24 * 14 + 18;
      if (late) return 28;
      return day ? 52 + Math.sin(index / 4) * 4 : 63 + Math.cos(index / 5) * 2;
    }),
  };
  bundle.history.vpd = {
    metric: "vpd",
    bucket: "hour",
    sensorInstalled: true,
    timeInTargetHours: 18,
    totalHours: 24,
    points: hourPoints(from, 24 * 15, (index) => {
      const hour = (6 + (index % 24)) % 24;
      return hour >= 6 && hour < 22 ? 1.28 : 0.74;
    }),
  };
  bundle.history.ph = {
    metric: "ph",
    bucket: "hour",
    sensorInstalled: true,
    timeInTargetHours: 0,
    totalHours: 24,
    points: hourPoints(from, 24 * 15, () => null),
  };
  bundle.history.airQuality = {
    metric: "airQuality",
    bucket: "hour",
    sensorInstalled: true,
    timeInTargetHours: null,
    totalHours: 24,
    points: hourPoints(from, 48, (index) => 21 + (index % 5)),
  };
  bundle.actuators = [
    { id: "act-lights", kind: "lights", name: "Lights", relayIndex: 0 },
    { id: "act-pump", kind: "pump", name: "Pump", relayIndex: 1 },
    { id: "act-fan", kind: "fan", name: "Fan", relayIndex: 2 },
    { id: "act-exhaust", kind: "exhaust", name: "Exhaust", relayIndex: 3 },
  ];
  const runs = [];
  for (let day = 0; day < 15; day++) {
    const lightsOn = new Date(Date.parse("2026-12-16T12:00:00.000Z") + day * 86_400_000).toISOString();
    const lightsOff = new Date(Date.parse(lightsOn) + 16 * 3_600_000).toISOString();
    runs.push({ actuatorId: "act-lights", actuatorKind: "lights", onFromUtc: lightsOn, toUtc: lightsOff, source: "schedule" });
    runs.push({ actuatorId: "act-exhaust", actuatorKind: "exhaust", onFromUtc: lightsOn, toUtc: lightsOff, source: "schedule" });
    runs.push({
      actuatorId: "act-fan",
      actuatorKind: "fan",
      onFromUtc: lightsOn,
      toUtc: new Date(Date.parse(lightsOn) + 24 * 3_600_000).toISOString(),
      source: "automation",
    });
    for (let pulse = 0; pulse < 9; pulse++) {
      const on = new Date(Date.parse(lightsOn) + pulse * 90 * 60_000).toISOString();
      const off = new Date(Date.parse(on) + 3 * 60_000).toISOString();
      runs.push({ actuatorId: "act-pump", actuatorKind: "pump", onFromUtc: on, toUtc: off, source: "cycle" });
    }
  }
  bundle.runs = runs;
  bundle.alerts = [
    {
      id: "a1",
      severity: "critical",
      category: "crop",
      key: "humidity.low",
      title: "Humidity low",
      message: "Garden humidity below target",
      createdAtUtc: "2026-12-30T19:00:00.000Z",
      acknowledgedAtUtc: "2026-12-30T19:12:00.000Z",
      clearedAtUtc: "2026-12-30T21:00:00.000Z",
      durationSeconds: 7200,
    },
    {
      id: "a2",
      severity: "warning",
      category: "crop",
      key: "vpd.high",
      title: "VPD high",
      message: "VPD above fruiting band",
      createdAtUtc: "2026-12-30T21:55:00.000Z",
      acknowledgedAtUtc: null,
      clearedAtUtc: null,
      durationSeconds: 3600,
    },
    {
      id: "a3",
      severity: "warning",
      category: "actuator",
      key: "actuator:pump:gpio-mismatch",
      title: "Pump mismatch",
      message: "Pump reported off while commanded on",
      createdAtUtc: "2026-12-29T18:10:00.000Z",
      acknowledgedAtUtc: "2026-12-29T18:40:00.000Z",
      durationSeconds: 1800,
      clearedAtUtc: "2026-12-29T18:40:00.000Z",
    },
  ];
  bundle.devices = [
    { id: "climate-01", nodeId: "climate-01", name: "Garden sensors", role: "sensor", online: true, lastSeenUtc: REPORT_FIXTURE_NOW, wifiSignalDbm: -58 },
    { id: "actuator-01", nodeId: "actuator-01", name: "Garden relays", role: "relay", online: true, lastSeenUtc: REPORT_FIXTURE_NOW, wifiSignalDbm: -61 },
  ];
  bundle.restarts = [
    { id: "r1", component: "server", reason: "os_restart", downtimeSeconds: 95, occurredUtc: "2026-12-28T09:12:00.000Z" },
  ];
  bundle.calibrations = [
    { id: "cal-ph", sensor: "pH probe", metric: "ph", lastCalibratedAtUtc: "2026-11-26T18:00:00Z", dueAtUtc: "2026-12-26T18:00:00Z", status: "overdue" },
    { id: "cal-ec", sensor: "EC probe", metric: "ec", lastCalibratedAtUtc: null, dueAtUtc: null, status: "not_installed" },
  ];
  bundle.stills = [
    {
      id: "still-1",
      capturedAtUtc: "2026-12-30T14:00:00.000Z",
      slot: "morning",
      imageUrl: "",
      tempC: 22.4,
      humidityPct: 58,
      vpdKpa: 1.1,
      ph: null,
      lightsOn: true,
      missed: false,
    },
    {
      id: "still-2",
      capturedAtUtc: "2026-12-31T00:00:00.000Z",
      slot: "evening",
      imageUrl: "",
      tempC: 21.8,
      humidityPct: 61,
      vpdKpa: 0.9,
      ph: null,
      lightsOn: false,
      missed: false,
    },
  ];
  bundle.reportSources = [];
  bundle.lightSchedule = { startMinutes: 6 * 60, durationHours: 16 };
  bundle.phaseNote = "Day and night follow the light schedule.";
  bundle.setpoints = [
    { metric: "temperature", rangeLow: 20, rangeHigh: 24, applies: "day" },
    { metric: "temperature", rangeLow: 18, rangeHigh: 21, applies: "night" },
    { metric: "humidity", rangeLow: 50, rangeHigh: 70, applies: "day" },
    { metric: "humidity", rangeLow: 50, rangeHigh: 70, applies: "night" },
    { metric: "vpd", rangeLow: 0.8, rangeHigh: 1.2, applies: "day" },
    { metric: "vpd", rangeLow: 0.15, rangeHigh: 0.5, applies: "night" },
  ];
  return bundle;
}
