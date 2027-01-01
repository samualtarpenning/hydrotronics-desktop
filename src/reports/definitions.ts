import { REPORT_BY_ID } from "./catalog";
import { WILL_SHOW } from "./filters";
import {
  alignedPairs,
  coverageInRange,
  coveragePct,
  cycleCount,
  dewPointC,
  expectedHourCount,
  hourlyCoveragePct,
  maxOf,
  mean,
  median,
  minOf,
  pearson,
  percentile,
  phaseOf,
  resolvedBand,
  rollingMedian,
  runtimeHours,
  sampleValue,
  seriesPoints,
  vpdKpa,
} from "./compute";
import {
  displayDeviceName,
  formatHours,
  formatKpa,
  formatPct,
  formatTempF,
  phDisplay,
  sanitizeUserText,
  tempFNumber,
} from "./display";
import { commandSourceLabel, ruleResultLabel } from "../api/reportSources";
import { metricInstalled, seriesHasPoints } from "./reportsClient";
import {
  enumerateDays,
  formatCsvTimestamp,
  formatZonedDate,
  formatZonedDateTime,
  formatZonedHour,
  hoursBetween,
  previousRange,
  zonedDateKey,
  zonedDayBounds,
  zonedParts,
} from "./time";
import {
  AvailabilityKind,
  HistorySample,
  KpiTile,
  ReportBundle,
  ReportChartModel,
  ReportFilters,
  ReportId,
  ReportRange,
  ReportTableModel,
  ReportViewModel,
} from "./types";

const RELAYS = [
  { kind: "lights", label: "Lights", color: "#FFD60A" },
  { kind: "pump", label: "Pump", color: "#32ADE6" },
  { kind: "fan", label: "Fan", color: "#30D158" },
  { kind: "exhaust", label: "Exhaust", color: "#BF5AF2" },
];

function formatHarvestWeight(grams: number): string {
  const oz = grams / 28.349523125;
  return `${grams.toFixed(0)} g / ${oz.toFixed(1)} oz`;
}

function emptyChart(title: string): ReportChartModel {
  return { kind: "empty", title, labels: [], series: [], legend: [] };
}

function emptyTable(title: string): ReportTableModel {
  return { title, columns: [], rows: [] };
}

function kpi(label: string, value: string, hint: string, tone?: KpiTile["tone"], unit?: string): KpiTile {
  return { label, value, hint, tone, unit };
}

function cell(text: string, tone?: "good" | "bad" | "mut") {
  return { text, tone };
}

function needsDataFilled(id: ReportId, bundle: ReportBundle): boolean {
  switch (id) {
    case "R08":
      return metricInstalled(bundle, "ppfd") || metricInstalled(bundle, "dli") || seriesHasPoints(bundle, "ppfd") || seriesHasPoints(bundle, "dli");
    case "R10":
      return (
        bundle.reportSources.includes("mq135History") &&
        (seriesHasPoints(bundle, "airQualityHourly") || seriesHasPoints(bundle, "airQuality"))
      );
    case "R15":
      return bundle.reportSources.includes("ruleHistory");
    case "R17":
      return bundle.reportSources.includes("relayWattage") || bundle.wattage !== null;
    case "R22":
      return bundle.reportSources.includes("rssiHistory");
    case "R24":
      return bundle.reportSources.includes("stages");
    case "R25":
      return metricInstalled(bundle, "ec") || seriesHasPoints(bundle, "ec") || seriesHasPoints(bundle, "drainEc");
    case "R26":
      return (
        metricInstalled(bundle, "solutionTemperature") ||
        metricInstalled(bundle, "dissolvedOxygen") ||
        seriesHasPoints(bundle, "solutionTemperature") ||
        seriesHasPoints(bundle, "dissolvedOxygen")
      );
    case "R27":
      return bundle.reportSources.includes("dosing");
    case "R28":
    case "R29":
      return bundle.reportSources.includes("harvests");
    default:
      return true;
  }
}

export function liveAvailability(id: ReportId, bundle: ReportBundle | null): AvailabilityKind {
  const entry = REPORT_BY_ID[id];
  if (entry.catalogAvailability === "available") return "available";
  if (!bundle) return "needs-data";
  return needsDataFilled(id, bundle) ? "available" : "needs-data";
}

function emptyState(id: ReportId, bundle: ReportBundle): ReportViewModel["empty"] {
  const entry = REPORT_BY_ID[id];
  if (liveAvailability(id, bundle) === "available") return null;
  return {
    heading: "Needs data",
    missing: entry.missing ?? "Required data is not available yet",
    detail: `${entry.title} will fill in automatically when the API returns that data. No placeholder readings are shown.`,
    willShow: WILL_SHOW[id],
  };
}

function selectedRelays(filters: ReportFilters) {
  const wanted = filters.relays.length ? filters.relays : RELAYS.map((relay) => relay.kind);
  return RELAYS.filter((relay) => wanted.includes(relay.kind));
}

function alertMatches(alert: { severity: string; category: string }, filters: ReportFilters): boolean {
  if (filters.severities.length && !filters.severities.includes(alert.severity)) return false;
  if (filters.categories.length && !filters.categories.includes(alert.category)) return false;
  return true;
}

function deviceMatches(device: { id: string; name: string; role: string }, filters: ReportFilters): boolean {
  if (!filters.devices.length) return true;
  return filters.devices.includes(device.id) || filters.devices.includes(device.role) || filters.devices.includes(device.name);
}

function pointsInRange(points: HistorySample[], range: ReportRange, filters: ReportFilters, bundle: ReportBundle): HistorySample[] {
  const from = new Date(range.fromUtc).getTime();
  const to = new Date(range.toUtc).getTime();
  return points.filter((point) => {
    const t = new Date(point.timestampUtc).getTime();
    if (t < from || t >= to) return false;
    if (filters.phase === "all") return true;
    return phaseOf(point.timestampUtc, bundle.runs, bundle.timezone, bundle.lightSchedule) === filters.phase;
  });
}

function valuesOf(points: HistorySample[]): number[] {
  return points.map(sampleValue).filter((value): value is number => value !== null);
}

function hourlyLabels(points: HistorySample[], timeZone: string): string[] {
  return points.map((point) => formatZonedHour(point.timestampUtc, timeZone));
}

function dayNightStats(bundle: ReportBundle, range: ReportRange, metric: string) {
  const points = seriesPoints(bundle.history[metric]).filter((point) => {
    const t = new Date(point.timestampUtc).getTime();
    return t >= new Date(range.fromUtc).getTime() && t < new Date(range.toUtc).getTime();
  });
  const day = points.filter((point) => phaseOf(point.timestampUtc, bundle.runs, bundle.timezone, bundle.lightSchedule) === "day");
  const night = points.filter((point) => phaseOf(point.timestampUtc, bundle.runs, bundle.timezone, bundle.lightSchedule) === "night");
  return { points, day, night };
}

function inRangePct(points: HistorySample[], low: number, high: number): number | null {
  const values = valuesOf(points);
  if (values.length === 0) return null;
  const hit = values.filter((value) => value >= low && value <= high).length;
  return (hit / values.length) * 100;
}

function lineChart(
  title: string,
  labels: string[],
  series: ReportChartModel["series"],
  left: ReportChartModel["leftAxis"],
  right?: ReportChartModel["rightAxis"],
  extra?: Partial<ReportChartModel>
): ReportChartModel {
  return {
    kind: "line",
    title,
    labels,
    series,
    leftAxis: left,
    rightAxis: right,
    legend: series.map((item) => ({ label: item.label, color: item.color, kind: "line" })),
    ...extra,
  };
}

function barChart(title: string, labels: string[], series: ReportChartModel["series"], left: ReportChartModel["leftAxis"]): ReportChartModel {
  return {
    kind: "bar",
    title,
    labels,
    series: series.map((item) => ({ ...item, kind: "bar" })),
    leftAxis: left,
    legend: series.map((item) => ({ label: item.label, color: item.color, kind: "line" })),
  };
}

function buildR01(bundle: ReportBundle, range: ReportRange, filters: ReportFilters): ReportViewModel {
  const temp = dayNightStats(bundle, range, "temperature");
  const hum = dayNightStats(bundle, range, "humidity");
  const vpd = dayNightStats(bundle, range, "vpd");
  const phPoints = pointsInRange(seriesPoints(bundle.history.ph), range, { ...filters, phase: "all" }, bundle);
  const phInstalled = metricInstalled(bundle, "ph") || bundle.history.ph?.sensorInstalled !== false;
  const phValid = valuesOf(phPoints);
  const tempVals = valuesOf(temp.points);
  const dayTemp = valuesOf(temp.day);
  const nightTemp = valuesOf(temp.night);
  const dayBandT = resolvedBand(bundle.setpoints, "temperature", "day");
  const nightBandT = resolvedBand(bundle.setpoints, "temperature", "night");
  const dayBandH = resolvedBand(bundle.setpoints, "humidity", "day");
  const nightBandH = resolvedBand(bundle.setpoints, "humidity", "night");
  const tempIn =
    temp.points.length === 0
      ? null
      : ((inRangePct(temp.day, dayBandT.low, dayBandT.high) ?? 0) * temp.day.length +
          (inRangePct(temp.night, nightBandT.low, nightBandT.high) ?? 0) * temp.night.length) /
        Math.max(1, temp.points.length);
  const humIn =
    hum.points.length === 0
      ? null
      : ((inRangePct(hum.day, dayBandH.low, dayBandH.high) ?? 0) * hum.day.length +
          (inRangePct(hum.night, nightBandH.low, nightBandH.high) ?? 0) * hum.night.length) /
        Math.max(1, hum.points.length);
  const coverage = coverageInRange(temp.points, expectedHourCount(range.fromUtc, range.toUtc));
  const alarms = bundle.alerts.filter((alert) => {
    const t = new Date(alert.createdAtUtc).getTime();
    return t >= new Date(range.fromUtc).getTime() && t < new Date(range.toUtc).getTime();
  });
  const showTemp = filters.metrics.length === 0 || filters.metrics.includes("temperature");
  const showHum = filters.metrics.length === 0 || filters.metrics.includes("humidity");
  const chartPoints = pointsInRange(seriesPoints(bundle.history.temperature), range, filters, bundle);
  const humByTime = new Map(seriesPoints(bundle.history.humidity).map((point) => [point.timestampUtc, sampleValue(point)]));
  const labels = hourlyLabels(chartPoints, bundle.timezone);
  const tempF = chartPoints.map((point) => tempFNumber(sampleValue(point)));
  const humVals = chartPoints.map((point) => humByTime.get(point.timestampUtc) ?? null);
  const nightRanges: Array<{ fromIndex: number; toIndex: number }> = [];
  let nightStart: number | null = null;
  chartPoints.forEach((point, index) => {
    const night = phaseOf(point.timestampUtc, bundle.runs, bundle.timezone, bundle.lightSchedule) === "night";
    if (night && nightStart === null) nightStart = index;
    if (!night && nightStart !== null) {
      nightRanges.push({ fromIndex: nightStart, toIndex: index });
      nightStart = null;
    }
  });
  if (nightStart !== null) nightRanges.push({ fromIndex: nightStart, toIndex: chartPoints.length - 1 });
  const markers = alarms
    .map((alert) => {
      const idx = chartPoints.findIndex((point) => Math.abs(new Date(point.timestampUtc).getTime() - new Date(alert.createdAtUtc).getTime()) < 3_600_000);
      return idx >= 0 ? { index: idx, color: alert.severity === "critical" ? "#FF453A" : "#FF9F0A" } : null;
    })
    .filter((item): item is { index: number; color: string } => item != null);

  const phaseRow = (label: string, tPoints: HistorySample[], hPoints: HistorySample[], vPoints: HistorySample[], phase: "day" | "night") => {
    const tBand = resolvedBand(bundle.setpoints, "temperature", phase);
    const hBand = resolvedBand(bundle.setpoints, "humidity", phase);
    const tVals = valuesOf(tPoints);
    const hVals = valuesOf(hPoints);
    const vVals = valuesOf(vPoints);
    const tPct = inRangePct(tPoints, tBand.low, tBand.high);
    const hPct = inRangePct(hPoints, hBand.low, hBand.high);
    return [
      cell(label),
      cell(String(tPoints.length)),
      cell(formatTempF(minOf(tVals))),
      cell(formatTempF(mean(tVals))),
      cell(formatTempF(maxOf(tVals))),
      cell(formatPct(tPct), tPct !== null && tPct >= 90 ? "good" : tPct !== null && tPct < 75 ? "bad" : undefined),
      cell(formatPct(minOf(hVals))),
      cell(formatPct(mean(hVals))),
      cell(formatPct(maxOf(hVals))),
      cell(formatPct(hPct), hPct !== null && hPct >= 90 ? "good" : hPct !== null && hPct < 75 ? "bad" : undefined),
      cell(formatKpa(mean(vVals))),
    ];
  };

  const tableRows = [
    phaseRow("Day · lights on", temp.day, hum.day, vpd.day, "day"),
    phaseRow("Night · lights off", temp.night, hum.night, vpd.night, "night"),
    [
      cell("pH"),
      cell("—", "mut"),
      cell(
        phValid.length === 0
          ? phInstalled
            ? "Fault · no valid reading from the pH probe in this period"
            : "Not installed"
          : phDisplay(mean(phValid), true),
        "mut"
      ),
    ],
  ];

  return {
    id: "R01",
    title: REPORT_BY_ID.R01.title,
    groupLabel: "Environment",
    availability: "available",
    limitation: REPORT_BY_ID.R01.limitation,
    empty: null,
    kpis: [
      kpi("24-h average temp", tempFNumber(mean(tempVals))?.toFixed(1) ?? "—", `Day ${formatTempF(mean(dayTemp))} · Night ${formatTempF(mean(nightTemp))}`, "neutral", "°F"),
      kpi("Humidity in range", humIn === null ? "—" : humIn.toFixed(0), `Day ${dayBandH.low}–${dayBandH.high} % · Night ${nightBandH.low}–${nightBandH.high} %`, humIn !== null && humIn < 80 ? "bad" : "good", "%"),
      kpi("Air temp in range", tempIn === null ? "—" : tempIn.toFixed(0), `Day ${formatTempF(dayBandT.low)}–${formatTempF(dayBandT.high)} · Night ${formatTempF(nightBandT.low)}–${formatTempF(nightBandT.high)}`, tempIn !== null && tempIn >= 85 ? "good" : "neutral", "%"),
      kpi("Data coverage", coverage === null ? "—" : coverage.toFixed(0), `Hourly aggregates · ${alarms.length} alarms`, "neutral", "%"),
    ],
    chart: lineChart(
      "Air temp and humidity · hourly means",
      labels,
      [
        ...(showTemp ? [{ id: "temp", label: "Air temp °F (left)", color: "#FF9F0A", axis: "left" as const, values: tempF }] : []),
        ...(showHum ? [{ id: "hum", label: "Humidity % (right)", color: "#5AC8FA", axis: "right" as const, values: humVals }] : []),
      ],
      { min: 55, max: 90, ticks: [55, 60, 65, 70, 75, 80, 85, 90], unit: "°F" },
      { min: 10, max: 90, ticks: [10, 20, 30, 40, 50, 60, 70, 80, 90], unit: "%", humidity: true },
      {
        nightRanges,
        markers,
        bands: [
          {
            fromIndex: 0,
            toIndex: Math.max(0, chartPoints.length - 1),
            low: tempFNumber(dayBandT.low) ?? 68,
            high: tempFNumber(dayBandT.high) ?? 75,
            axis: "left",
            color: "rgba(255,159,10,0.09)",
          },
        ],
        legend: [
          { label: "Air temp °F (left)", color: "#FF9F0A", kind: "line" },
          { label: "Humidity % (right)", color: "#5AC8FA", kind: "line" },
          { label: "Temp target band", color: "rgba(255,159,10,.35)", kind: "band" },
          { label: "Alarm", color: "#FF453A", kind: "marker" },
        ],
      }
    ),
    table: {
      title: "Day and night summary",
      columns: ["Phase", "Hours", "Temp min", "Temp mean", "Temp max", "Temp in range", "RH min", "RH mean", "RH max", "RH in range", "VPD mean"],
      rows: tableRows,
    },
    csvHeaders: ["timestamp", "airTempC", "airTempF", "humidityPct", "vpdKpa", "phase"],
    csvRows: chartPoints.map((point) => {
      const t = sampleValue(point);
      const h = humByTime.get(point.timestampUtc) ?? null;
      const v = seriesPoints(bundle.history.vpd).find((row) => row.timestampUtc === point.timestampUtc);
      return [
        formatCsvTimestamp(point.timestampUtc, bundle.timezone),
        t === null ? "" : t.toFixed(2),
        t === null ? "" : (tempFNumber(t) ?? 0).toFixed(2),
        h === null || h === undefined ? "" : h.toFixed(2),
        v ? String(sampleValue(v) ?? "") : "",
        phaseOf(point.timestampUtc, bundle.runs, bundle.timezone, bundle.lightSchedule),
      ];
    }),
    defaultMode: "day",
  };
}

function dailyPhaseMeans(bundle: ReportBundle, range: ReportRange, metric: string) {
  const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
  return days.map((day) => {
    const points = seriesPoints(bundle.history[metric]).filter((point) => zonedDateKey(point.timestampUtc, bundle.timezone) === day);
    const dayPts = points.filter((point) => phaseOf(point.timestampUtc, bundle.runs, bundle.timezone, bundle.lightSchedule) === "day");
    const nightPts = points.filter((point) => phaseOf(point.timestampUtc, bundle.runs, bundle.timezone, bundle.lightSchedule) === "night");
    return { day, dayPts, nightPts, points };
  });
}

function buildR02(bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const rows = dailyPhaseMeans(bundle, range, "temperature");
  return {
    id: "R02",
    title: REPORT_BY_ID.R02.title,
    groupLabel: "Environment",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [
      kpi("Days", String(rows.length), range.label),
      kpi("Day mean", formatTempF(mean(rows.flatMap((row) => valuesOf(row.dayPts)))), "Lights on"),
      kpi("Night mean", formatTempF(mean(rows.flatMap((row) => valuesOf(row.nightPts)))), "Lights off"),
      kpi("Coverage", formatPct(coveragePct(bundle.history.temperature, expectedHourCount(range.fromUtc, range.toUtc))), "Hourly temperature"),
    ],
    chart: lineChart(
      "Day and night air temperature",
      rows.map((row) => row.day.slice(5)),
      [
        { id: "day", label: "Day mean °F", color: "#FF9F0A", axis: "left", values: rows.map((row) => tempFNumber(mean(valuesOf(row.dayPts)))) },
        { id: "night", label: "Night mean °F", color: "#5AC8FA", axis: "left", values: rows.map((row) => tempFNumber(mean(valuesOf(row.nightPts)))) },
      ],
      { min: 45, max: 90, ticks: [45, 55, 65, 75, 85], unit: "°F" }
    ),
    table: {
      title: "Daily day / night temperature",
      columns: ["Day", "Day min", "Day mean", "Day max", "Night min", "Night mean", "Night max"],
      rows: rows.map((row) => [
        cell(row.day),
        cell(formatTempF(minOf(valuesOf(row.dayPts)))),
        cell(formatTempF(mean(valuesOf(row.dayPts)))),
        cell(formatTempF(maxOf(valuesOf(row.dayPts)))),
        cell(formatTempF(minOf(valuesOf(row.nightPts)))),
        cell(formatTempF(mean(valuesOf(row.nightPts)))),
        cell(formatTempF(maxOf(valuesOf(row.nightPts)))),
      ]),
    },
    csvHeaders: ["day", "dayMinC", "dayMeanC", "dayMaxC", "nightMinC", "nightMeanC", "nightMaxC"],
    csvRows: rows.map((row) => [
      row.day,
      String(minOf(valuesOf(row.dayPts)) ?? ""),
      String(mean(valuesOf(row.dayPts)) ?? ""),
      String(maxOf(valuesOf(row.dayPts)) ?? ""),
      String(minOf(valuesOf(row.nightPts)) ?? ""),
      String(mean(valuesOf(row.nightPts)) ?? ""),
      String(maxOf(valuesOf(row.nightPts)) ?? ""),
    ]),
    defaultMode: "week",
  };
}

function buildR03(bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
  const params: Array<{ key: string; metric: string; phase: "day" | "night"; label: string }> = [
    { key: "day-temp", metric: "temperature", phase: "day", label: "Day temp" },
    { key: "night-temp", metric: "temperature", phase: "night", label: "Night temp" },
    { key: "day-rh", metric: "humidity", phase: "day", label: "Day RH" },
    { key: "night-rh", metric: "humidity", phase: "night", label: "Night RH" },
    { key: "day-vpd", metric: "vpd", phase: "day", label: "Day VPD" },
  ];
  const cells = params.flatMap((param, row) =>
    days.map((day, col) => {
      const band = resolvedBand(bundle.setpoints, param.metric, param.phase);
      const points = seriesPoints(bundle.history[param.metric]).filter(
        (point) =>
          new Date(point.timestampUtc).getTime() >= new Date(range.fromUtc).getTime() &&
          new Date(point.timestampUtc).getTime() < new Date(range.toUtc).getTime() &&
          zonedDateKey(point.timestampUtc, bundle.timezone) === day &&
          phaseOf(point.timestampUtc, bundle.runs, bundle.timezone, bundle.lightSchedule) === param.phase
      );
      const pct = inRangePct(points, band.low, band.high);
      return { row, col, value: pct, label: pct === null ? "—" : `${pct.toFixed(0)}` };
    })
  );
  const week = params.map((param) => {
    const band = resolvedBand(bundle.setpoints, param.metric, param.phase);
    const points = seriesPoints(bundle.history[param.metric]).filter(
      (point) =>
        new Date(point.timestampUtc).getTime() >= new Date(range.fromUtc).getTime() &&
        new Date(point.timestampUtc).getTime() < new Date(range.toUtc).getTime() &&
        phaseOf(point.timestampUtc, bundle.runs, bundle.timezone, bundle.lightSchedule) === param.phase
    );
    return inRangePct(points, band.low, band.high);
  });
  return {
    id: "R03",
    title: REPORT_BY_ID.R03.title,
    groupLabel: "Environment",
    availability: "available",
    limitation: [REPORT_BY_ID.R03.limitation, bundle.phaseNote].filter(Boolean).join(" "),
    empty: null,
    kpis: params.slice(0, 4).map((param, index) => kpi(param.label, formatPct(week[index]), "Time in target")),
    chart: {
      kind: "heatmap",
      title: "Time in range by parameter and day",
      labels: days,
      series: [],
      legend: [
        { label: "100% in range", color: "#30D158", kind: "band" },
        { label: "Low", color: "#FF453A", kind: "band" },
        { label: "No samples", color: "#243040", kind: "band" },
      ],
      heat: { rows: params.map((param) => param.label), cols: days.map((day) => day.slice(5)), cells, min: 0, max: 100, scale: "range" },
    },
    table: {
      title: "Scorecard",
      columns: ["Parameter", ...days.map((day) => day.slice(5)), "Period"],
      rows: params.map((param, index) => [
        cell(param.label),
        ...days.map((day) => {
          const found = cells.find((item) => item.row === index && item.col === days.indexOf(day));
          return cell(found?.label ?? "—");
        }),
        cell(formatPct(week[index])),
      ]),
    },
    csvHeaders: ["parameter", ...days, "period"],
    csvRows: params.map((param, index) => [
      param.label,
      ...days.map((day) => {
        const found = cells.find((item) => item.row === index && item.col === days.indexOf(day));
        return found?.value === null || found?.value === undefined ? "" : found.value.toFixed(1);
      }),
      week[index] === null ? "" : week[index]!.toFixed(1),
    ]),
    defaultMode: "week",
  };
}

function hourlyMeanF(points: HistorySample[], day: string, hour: number, timeZone: string): number | null {
  const values = points
    .filter((item) => zonedDateKey(item.timestampUtc, timeZone) === day && zonedParts(item.timestampUtc, timeZone).hour === hour)
    .map((item) => tempFNumber(sampleValue(item)))
    .filter((value): value is number => value !== null);
  return mean(values);
}

function buildR04(bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
  const hours = Array.from({ length: 24 }, (_, hour) => hour);
  const points = seriesPoints(bundle.history.temperature).filter((item) => {
    const t = new Date(item.timestampUtc).getTime();
    return t >= new Date(range.fromUtc).getTime() && t < new Date(range.toUtc).getTime();
  });
  const cells = days.flatMap((day, row) =>
    hours.map((hour, col) => {
      const value = hourlyMeanF(points, day, hour, bundle.timezone);
      return { row, col, value, label: value === null ? "" : value.toFixed(0) };
    })
  );
  const vals = cells.map((item) => item.value).filter((value): value is number => value !== null);
  const coverage = hourlyCoveragePct(points, range.fromUtc, range.toUtc, bundle.nowUtc);
  if (vals.length === 0) {
    return {
      id: "R04",
      title: REPORT_BY_ID.R04.title,
      groupLabel: "Environment",
      availability: "available",
      limitation: null,
      empty: {
        heading: "No temperature history",
        missing: "No hourly temperature readings in this server-time range",
        detail: "The heatmap fills in when history returns readings for these hours.",
        willShow: "Hour-by-day temperature heatmap and table.",
      },
      kpis: [],
      chart: emptyChart("Hour × day air temperature"),
      table: emptyTable("Hourly mean"),
      csvHeaders: ["day"],
      csvRows: [],
      defaultMode: "week",
    };
  }
  return {
    id: "R04",
    title: REPORT_BY_ID.R04.title,
    groupLabel: "Environment",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [
      kpi("Min", vals.length ? `${Math.min(...vals).toFixed(1)} °F` : "—", "Hourly means"),
      kpi("Max", vals.length ? `${Math.max(...vals).toFixed(1)} °F` : "—", "Hourly means"),
      kpi("Days", String(days.length), range.label),
      kpi("Coverage", formatPct(coverage), "Temperature hours"),
    ],
    chart: {
      kind: "heatmap",
      title: "Hour × day air temperature",
      labels: hours.map(String),
      series: [],
      legend: [{ label: "Hourly mean °F", color: "#FF9F0A", kind: "band" }],
      heat: {
        rows: days.map((day) => day.slice(5)),
        cols: hours.map((hour) => String(hour).padStart(2, "0")),
        cells,
        min: vals.length ? Math.min(...vals) : 50,
        max: vals.length ? Math.max(...vals) : 90,
      },
    },
    table: {
      title: "Hourly mean °F at selected hours",
      columns: ["Day", "00", "06", "12", "18", "22"],
      rows: days.map((day, row) => [
        cell(day),
        ...[0, 6, 12, 18, 22].map((hour) => {
          const found = cells.find((item) => item.row === row && item.col === hour);
          return cell(found?.value === null || found?.value === undefined ? "—" : `${found.value.toFixed(1)} °F`);
        }),
      ]),
    },
    csvHeaders: ["day", ...hours.map((hour) => String(hour).padStart(2, "0"))],
    csvRows: days.map((day, row) => [
      day,
      ...hours.map((hour) => {
        const found = cells.find((item) => item.row === row && item.col === hour);
        return found?.value === null || found?.value === undefined ? "" : found.value.toFixed(2);
      }),
    ]),
    defaultMode: "week",
  };
}

function buildR05(bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const rows = dailyPhaseMeans(bundle, range, "temperature").map((row) => {
    const dayMean = mean(valuesOf(row.dayPts));
    const nightMean = mean(valuesOf(row.nightPts));
    const avg = mean(valuesOf(row.points));
    const dif = dayMean !== null && nightMean !== null ? dayMean - nightMean : null;
    return { ...row, dayMean, nightMean, avg, dif };
  });
  return {
    id: "R05",
    title: REPORT_BY_ID.R05.title,
    groupLabel: "Environment",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [
      kpi("Mean DIF", rows.length ? `${(mean(rows.map((row) => row.dif).filter((v): v is number => v !== null)) ?? 0).toFixed(1)} °C` : "—", "Day mean minus night mean"),
      kpi("24-h average", formatTempF(mean(rows.map((row) => row.avg).filter((v): v is number => v !== null))), "Photoperiod days"),
      kpi("Days", String(rows.length), range.label),
      kpi("Coverage", formatPct(coveragePct(bundle.history.temperature, expectedHourCount(range.fromUtc, range.toUtc))), "Temperature"),
    ],
    chart: lineChart(
      "DIF and 24-h average temperature",
      rows.map((row) => row.day.slice(5)),
      [
        { id: "avg", label: "24-h average °F", color: "#FF9F0A", axis: "left", values: rows.map((row) => tempFNumber(row.avg)) },
        { id: "dif", label: "DIF °C", color: "#5AC8FA", axis: "right", values: rows.map((row) => row.dif) },
      ],
      { min: 50, max: 85, ticks: [50, 60, 70, 80], unit: "°F" },
      { min: 0, max: 16, ticks: [0, 4, 8, 12, 16], unit: "°C" }
    ),
    table: {
      title: "Daily DIF",
      columns: ["Day", "Day mean", "Night mean", "DIF", "24-h avg", "Coverage"],
      rows: rows.map((row) => [
        cell(row.day),
        cell(formatTempF(row.dayMean)),
        cell(formatTempF(row.nightMean)),
        cell(row.dif === null ? "—" : `${row.dif.toFixed(2)} °C`),
        cell(formatTempF(row.avg)),
        cell(row.points.length ? formatPct((row.points.filter((p) => sampleValue(p) !== null).length / 24) * 100) : "—"),
      ]),
    },
    csvHeaders: ["day", "dayMeanC", "nightMeanC", "difC", "avgC"],
    csvRows: rows.map((row) => [row.day, String(row.dayMean ?? ""), String(row.nightMean ?? ""), String(row.dif ?? ""), String(row.avg ?? "")]),
    defaultMode: "week",
  };
}

function buildR06(bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const rows = dailyPhaseMeans(bundle, range, "vpd").map((row) => {
    const dayMean = mean(valuesOf(row.dayPts));
    const nightMean = mean(valuesOf(row.nightPts));
    const dayBand = resolvedBand(bundle.setpoints, "vpd", "day");
    const nightBand = resolvedBand(bundle.setpoints, "vpd", "night");
    const nightLow = valuesOf(row.nightPts).filter((value) => value <= 0.1).length;
    return {
      ...row,
      dayMean,
      nightMean,
      dayIn: inRangePct(row.dayPts, dayBand.low, dayBand.high),
      nightIn: inRangePct(row.nightPts, nightBand.low, nightBand.high),
      nightLowH: nightLow,
    };
  });
  return {
    id: "R06",
    title: REPORT_BY_ID.R06.title,
    groupLabel: "Environment",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [
      kpi("Day VPD mean", formatKpa(mean(rows.map((row) => row.dayMean).filter((v): v is number => v !== null))), "Lights on"),
      kpi("Night VPD mean", formatKpa(mean(rows.map((row) => row.nightMean).filter((v): v is number => v !== null))), "Lights off"),
      kpi("Day in range", formatPct(mean(rows.map((row) => row.dayIn).filter((v): v is number => v !== null))), "Fruiting day band"),
      kpi("Night in range", formatPct(mean(rows.map((row) => row.nightIn).filter((v): v is number => v !== null))), "Fruiting night band"),
    ],
    chart: lineChart(
      "Daily mean VPD, day and night",
      rows.map((row) => row.day.slice(5)),
      [
        { id: "day", label: "Day VPD", color: "#30D158", axis: "left", values: rows.map((row) => row.dayMean) },
        { id: "night", label: "Night VPD", color: "#5AC8FA", axis: "left", values: rows.map((row) => row.nightMean) },
      ],
      { min: 0, max: 1.8, ticks: [0, 0.4, 0.8, 1.2, 1.6], unit: "kPa" }
    ),
    table: {
      title: "VPD day and night",
      columns: ["Day", "Day mean", "Night mean", "Day in range", "Night in range", "Night hours ≤ 0.1 kPa"],
      rows: rows.map((row) => [
        cell(row.day),
        cell(formatKpa(row.dayMean)),
        cell(formatKpa(row.nightMean)),
        cell(formatPct(row.dayIn)),
        cell(formatPct(row.nightIn)),
        cell(String(row.nightLowH)),
      ]),
    },
    csvHeaders: ["day", "dayVpd", "nightVpd", "dayInRange", "nightInRange", "nightLowHours"],
    csvRows: rows.map((row) => [row.day, String(row.dayMean ?? ""), String(row.nightMean ?? ""), String(row.dayIn ?? ""), String(row.nightIn ?? ""), String(row.nightLowH)]),
    defaultMode: "week",
  };
}

function dayBounds(day: string, timeZone: string, _range?: ReportRange): { from: string; to: string } {
  return zonedDayBounds(day, timeZone);
}

function buildR07(bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
  const rows = days.map((day) => {
    const bounds = dayBounds(day, bundle.timezone, range);
    const hoursOn = runtimeHours(bundle.runs, bounds.from, bounds.to, "lights");
    const lightsRuns = bundle.runs.filter((run) => {
      const kind = run.actuatorKind.toLowerCase();
      return (kind === "lights" || kind === "light") && new Date(run.onFromUtc) < new Date(bounds.to) && new Date(run.toUtc) > new Date(bounds.from);
    });
    const first = lightsRuns.map((run) => run.onFromUtc).sort()[0];
    const last = lightsRuns.map((run) => run.toUtc).sort().at(-1);
    return { day, hoursOn, first, last, overrides: 0 };
  });
  return {
    id: "R07",
    title: REPORT_BY_ID.R07.title,
    groupLabel: "Light",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [
      kpi("Mean lights-on", formatHours(mean(rows.map((row) => row.hoursOn))), "Target 14–16 h"),
      kpi("Days in 14–16 h", String(rows.filter((row) => row.hoursOn >= 14 && row.hoursOn <= 16).length), `${rows.length} days`),
      kpi("Short days", String(rows.filter((row) => row.hoursOn < 14).length), "Below 14 h"),
      kpi("Long days", String(rows.filter((row) => row.hoursOn > 16).length), "Above 16 h"),
    ],
    chart: barChart(
      "Lights-on hours per day",
      rows.map((row) => row.day.slice(5)),
      [{ id: "on", label: "Lights on h", color: "#FFD60A", axis: "left", values: rows.map((row) => row.hoursOn) }],
      { min: 0, max: 24, ticks: [0, 8, 14, 16, 24], unit: "h" }
    ),
    table: {
      title: "Photoperiod",
      columns: ["Day", "Lights on h", "First on", "Last off", "In 14–16 h"],
      rows: rows.map((row) => [
        cell(row.day),
        cell(row.hoursOn.toFixed(1)),
        cell(row.first ? formatZonedHour(row.first, bundle.timezone) : "—"),
        cell(row.last ? formatZonedHour(row.last, bundle.timezone) : "—"),
        cell(row.hoursOn >= 14 && row.hoursOn <= 16 ? "Yes" : "No", row.hoursOn >= 14 && row.hoursOn <= 16 ? "good" : "bad"),
      ]),
    },
    csvHeaders: ["day", "lightsOnHours", "firstOnUtc", "lastOffUtc"],
    csvRows: rows.map((row) => [row.day, row.hoursOn.toFixed(2), row.first ?? "", row.last ?? ""]),
    defaultMode: "week",
  };
}

function buildAirQualityTrend(bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const points = seriesPoints(bundle.history.airQuality).filter((point) => {
    const t = new Date(point.timestampUtc).getTime();
    return t >= new Date(range.fromUtc).getTime() && t < new Date(range.toUtc).getTime();
  });
  const raw = points.map((point) => sampleValue(point));
  const numeric = raw.map((value) => value ?? 0);
  const smoothed = rollingMedian(numeric, 5);
  const baseline = median(numeric.filter((_, index) => raw[index] !== null));
  return {
    id: "R09",
    title: REPORT_BY_ID.R09.title,
    groupLabel: "Air quality",
    availability: "available",
    limitation: REPORT_BY_ID.R09.limitation,
    empty: null,
    kpis: [
      kpi("Latest raw", raw.at(-1) === null || raw.at(-1) === undefined ? "—" : String(Math.round(raw.at(-1)!)), "MQ135 counts"),
      kpi("Smoothed", smoothed.at(-1) === null || smoothed.at(-1) === undefined ? "—" : String(Math.round(smoothed.at(-1)!)), "Rolling median"),
      kpi("Baseline", baseline === null ? "—" : String(Math.round(baseline)), "Period median"),
      kpi("Samples", String(points.length), "Advisory counts, not CO₂"),
    ],
    chart: lineChart(
      "Air quality raw vs smoothed",
      hourlyLabels(points, bundle.timezone),
      [
        { id: "raw", label: "Raw counts", color: "#8A95A6", axis: "left", values: raw },
        { id: "smooth", label: "Smoothed", color: "#5AC8FA", axis: "left", values: smoothed },
      ],
      { min: 0, max: Math.max(50, ...(numeric.length ? numeric : [50])) * 1.2, ticks: [0, 100, 200, 300, 400], unit: "counts" }
    ),
    table: {
      title: "Air-quality samples",
      columns: ["Time", "Raw", "Smoothed"],
      rows: points.slice(-24).map((point, index, arr) => {
        const offset = points.length - arr.length + index;
        return [
          cell(formatZonedDateTime(point.timestampUtc, bundle.timezone)),
          cell(raw[offset] === null ? "—" : String(Math.round(raw[offset]!))),
          cell(smoothed[offset] === null ? "—" : String(Math.round(smoothed[offset]!))),
        ];
      }),
    },
    csvHeaders: ["timestampUtc", "raw", "smoothed"],
    csvRows: points.map((point, index) => [point.timestampUtc, raw[index] === null ? "" : String(raw[index]), smoothed[index] === null ? "" : String(smoothed[index])]),
    defaultMode: "day",
  };
}

function dayHasRuns(bundle: ReportBundle, fromUtc: string, toUtc: string): boolean {
  const start = new Date(fromUtc).getTime();
  const end = new Date(toUtc).getTime();
  return bundle.runs.some((run) => new Date(run.toUtc).getTime() > start && new Date(run.onFromUtc).getTime() < end);
}

function relayDayRows(bundle: ReportBundle, range: ReportRange) {
  const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
  return days.map((day) => {
    const bounds = dayBounds(day, bundle.timezone, range);
    const recorded = dayHasRuns(bundle, bounds.from, bounds.to);
    return {
      day,
      recorded,
      hours: RELAYS.map((relay) => (recorded ? runtimeHours(bundle.runs, bounds.from, bounds.to, relay.kind) : null)),
      cycles: RELAYS.map((relay) => (recorded ? cycleCount(bundle.runs, bounds.from, bounds.to, relay.kind) : null)),
    };
  });
}

function buildR11(bundle: ReportBundle, range: ReportRange, filters: ReportFilters): ReportViewModel {
  const relays = selectedRelays(filters);
  const rows = relayDayRows(bundle, range).map((row) => ({
    day: row.day,
    hours: relays.map((relay) => row.hours[RELAYS.findIndex((item) => item.kind === relay.kind)]),
  }));
  return {
    id: "R11",
    title: REPORT_BY_ID.R11.title,
    groupLabel: "Equipment",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: relays.map((relay, index) =>
      kpi(
        relay.label,
        formatHours(mean(rows.map((row) => row.hours[index]).filter((value): value is number => value !== null))),
        "Mean hours on / day"
      )
    ),
    chart: barChart(
      "Hours on per relay per day",
      rows.map((row) => row.day.slice(5)),
      relays.map((relay, index) => ({
        id: relay.kind,
        label: relay.label,
        color: relay.color,
        axis: "left" as const,
        values: rows.map((row) => row.hours[index]),
      })),
      { min: 0, max: 24, ticks: [0, 6, 12, 18, 24], unit: "h" }
    ),
    table: {
      title: "Runtime",
      columns: ["Day", ...relays.map((relay) => `${relay.label} h`)],
      rows: rows.map((row) => [cell(row.day), ...row.hours.map((value) => cell(value === null ? "—" : value.toFixed(2)))]),
    },
    csvHeaders: ["day", ...relays.map((relay) => `${relay.kind}H`)],
    csvRows: rows.map((row) => [row.day, ...row.hours.map((value) => (value === null ? "" : value.toFixed(3)))]),
    defaultMode: "week",
  };
}

function buildR12(bundle: ReportBundle, range: ReportRange, filters: ReportFilters): ReportViewModel {
  const relays = selectedRelays(filters);
  const raw = relayDayRows(bundle, range);
  const rows = raw.map((row) => ({
    day: row.day,
    cycles: relays.map((relay) => row.cycles[RELAYS.findIndex((item) => item.kind === relay.kind)]),
  }));
  const totals = relays.map((_, index) =>
    rows.reduce((sum, row) => sum + (row.cycles[index] ?? 0), 0)
  );
  return {
    id: "R12",
    title: REPORT_BY_ID.R12.title,
    groupLabel: "Equipment",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: relays.map((relay, index) => kpi(relay.label, String(totals[index]), "On transitions in range")),
    chart: barChart(
      "Relay switching cycles per day",
      rows.map((row) => row.day.slice(5)),
      relays.map((relay, index) => ({
        id: relay.kind,
        label: relay.label,
        color: relay.color,
        axis: "left" as const,
        values: rows.map((row) => row.cycles[index]),
      })),
      { min: 0, max: Math.max(10, ...rows.flatMap((row) => row.cycles.filter((value): value is number => value !== null))), ticks: [0, 2, 4, 6, 8, 10], unit: "cycles" }
    ),
    table: {
      title: "Cycles",
      columns: ["Relay", "Total cycles", "Cycles per day"],
      rows: relays.map((relay, index) => [
        cell(relay.label),
        cell(String(totals[index])),
        cell(rows.length ? (totals[index] / rows.length).toFixed(2) : "0"),
      ]),
    },
    csvHeaders: ["day", ...relays.map((relay) => relay.kind)],
    csvRows: rows.map((row) => [row.day, ...row.cycles.map((value) => (value === null ? "" : String(value)))]),
    defaultMode: "week",
  };
}

function pumpRuns(bundle: ReportBundle, range: ReportRange) {
  return bundle.runs.filter((run) => {
    const kind = run.actuatorKind.toLowerCase();
    const start = new Date(run.onFromUtc).getTime();
    return kind === "pump" && start >= new Date(range.fromUtc).getTime() && start < new Date(range.toUtc).getTime();
  });
}

function buildR13(bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
  const rows = days.map((day) => {
    const bounds = dayBounds(day, bundle.timezone, range);
    const runs = pumpRuns(bundle, { ...range, fromUtc: bounds.from, toUtc: bounds.to });
    const minutes = runs.reduce((sum, run) => sum + hoursBetween(run.onFromUtc, run.toUtc) * 60, 0);
    const planned = bundle.ruleHistory.filter((item) => item.date === day && item.result === "fired" && /pump/i.test(item.ruleName)).length;
    return { day, completed: runs.length, minutes, planned: bundle.ruleHistory.length ? planned : null };
  });
  return {
    id: "R13",
    title: REPORT_BY_ID.R13.title,
    groupLabel: "Equipment",
    availability: "available",
    limitation: REPORT_BY_ID.R13.limitation,
    empty: null,
    kpis: [
      kpi("Pump runs", String(rows.reduce((sum, row) => sum + row.completed, 0)), "Actual on intervals"),
      kpi("Pump minutes", rows.reduce((sum, row) => sum + row.minutes, 0).toFixed(0), "In range"),
      kpi("Planned counts", bundle.ruleHistory.length ? "From rule history" : "Unavailable", "Need rule-history snapshots"),
      kpi("Days", String(days.length), range.label),
    ],
    chart: barChart(
      "Pump runs per day",
      rows.map((row) => row.day.slice(5)),
      [{ id: "runs", label: "Completed runs", color: "#32ADE6", axis: "left", values: rows.map((row) => row.completed) }],
      { min: 0, max: Math.max(10, ...rows.map((row) => row.completed)), ticks: [0, 3, 6, 9, 12], unit: "runs" }
    ),
    table: {
      title: "Irrigation events",
      columns: ["Day", "Planned", "Completed", "Pump min"],
      rows: rows.map((row) => [
        cell(row.day),
        cell(row.planned === null ? "—" : String(row.planned), row.planned === null ? "mut" : undefined),
        cell(String(row.completed)),
        cell(row.minutes.toFixed(0)),
      ]),
      footnote: "Rule history records a decision change, not every control tick. Planned counts fired pump-rule changes.",
    },
    csvHeaders: ["day", "planned", "completed", "pumpMin"],
    csvRows: rows.map((row) => [row.day, row.planned === null ? "" : String(row.planned), String(row.completed), row.minutes.toFixed(1)]),
    defaultMode: "week",
  };
}

function buildR14(bundle: ReportBundle, range: ReportRange, filters: ReportFilters): ReportViewModel {
  const relays = selectedRelays(filters);
  const from = new Date(range.fromUtc).getTime();
  const to = new Date(range.toUtc).getTime();
  const span = Math.max(1, to - from);
  const lanes = relays.map((relay) => ({
    label: relay.label,
    segments: bundle.runs
      .filter((run) => {
        const kind = run.actuatorKind.toLowerCase();
        return kind === relay.kind || (relay.kind === "lights" && kind === "light");
      })
      .map((run) => {
        const start = Math.max(from, new Date(run.onFromUtc).getTime());
        const end = Math.min(to, new Date(run.toUtc).getTime());
        return {
          start: (start - from) / span,
          end: (end - from) / span,
          color: relay.color,
          title: `${relay.label} ${formatZonedDateTime(run.onFromUtc, bundle.timezone)} – ${formatZonedDateTime(run.toUtc, bundle.timezone)}`,
        };
      })
      .filter((segment) => segment.end > segment.start),
  }));
  const tableRuns = bundle.runs
    .filter((run) => {
      const kind = run.actuatorKind.toLowerCase();
      const relayOk = relays.some((relay) => kind === relay.kind || (relay.kind === "lights" && kind === "light"));
      return relayOk && new Date(run.toUtc).getTime() > from && new Date(run.onFromUtc).getTime() < to;
    })
    .slice(0, 40);
  return {
    id: "R14",
    title: REPORT_BY_ID.R14.title,
    groupLabel: "Equipment",
    availability: "available",
    limitation: REPORT_BY_ID.R14.limitation,
    empty: null,
    kpis: relays.map((relay) => kpi(relay.label, formatHours(runtimeHours(bundle.runs, range.fromUtc, range.toUtc, relay.kind)), "On time in range")),
    chart: {
      kind: "timeline",
      title: "Relay on intervals",
      labels: [],
      series: [],
      lanes,
      legend: relays.map((relay) => ({ label: relay.label, color: relay.color, kind: "line" })),
    },
    table: {
      title: "On intervals",
      columns: ["Relay", "On", "Off", "Minutes", "Source"],
      rows: tableRuns.map((run) => [
        cell(sanitizeUserText(run.actuatorKind)),
        cell(formatZonedDateTime(run.onFromUtc, bundle.timezone)),
        cell(formatZonedDateTime(run.toUtc, bundle.timezone)),
        cell((hoursBetween(run.onFromUtc, run.toUtc) * 60).toFixed(0)),
        cell(run.source ? sanitizeUserText(run.source) : "—", "mut"),
      ]),
      footnote: "Remaining time is not stored. Source is shown when the history payload includes it.",
    },
    csvHeaders: ["relay", "onUtc", "offUtc", "minutes", "source"],
    csvRows: tableRuns.map((run) => [
      run.actuatorKind,
      run.onFromUtc,
      run.toUtc,
      (hoursBetween(run.onFromUtc, run.toUtc) * 60).toFixed(1),
      run.source ?? "",
    ]),
    defaultMode: "day",
  };
}

function mismatchAlerts(bundle: ReportBundle, range: ReportRange) {
  return bundle.alerts.filter((alert) => {
    const t = new Date(alert.createdAtUtc).getTime();
    const inRange = t >= new Date(range.fromUtc).getTime() && t < new Date(range.toUtc).getTime();
    const text = `${alert.key} ${alert.title} ${alert.message}`.toLowerCase();
    return inRange && (text.includes("mismatch") || text.includes("command failed") || text.includes("gpio"));
  });
}

function buildR16(bundle: ReportBundle, range: ReportRange, filters: ReportFilters): ReportViewModel {
  const relays = selectedRelays(filters);
  const mismatches = mismatchAlerts(bundle, range);
  const rows = relays.map((relay) => {
    const commands = bundle.commands.filter((item) => item.actuatorKind.toLowerCase().includes(relay.kind === "lights" ? "light" : relay.kind));
    const failedAlerts = bundle.alerts.filter((alert) => {
      const text = `${alert.title} ${alert.message}`.toLowerCase();
      return text.includes(relay.label.toLowerCase()) && text.includes("fail");
    });
    const issued = commands.length || cycleCount(bundle.runs, range.fromUtc, range.toUtc, relay.kind);
    const failed = commands.filter((item) => !item.succeeded).length || failedAlerts.length;
    const sources = [...new Set(commands.map((item) => commandSourceLabel(item.source)))];
    return { relay: relay.label, issued, succeeded: Math.max(0, issued - failed), failed, sources };
  });
  return {
    id: "R16",
    title: REPORT_BY_ID.R16.title,
    groupLabel: "Equipment",
    availability: "available",
    limitation: REPORT_BY_ID.R16.limitation,
    empty: null,
    kpis: [
      kpi("Commands / cycles", String(rows.reduce((sum, row) => sum + row.issued, 0)), bundle.commands.length ? "From command history" : "From on intervals"),
      kpi("Failed", String(rows.reduce((sum, row) => sum + row.failed, 0)), "Failed commands or alerts"),
      kpi("Mismatches", String(mismatches.length), "From alert history"),
      kpi("Relays", "4", "Lights, Pump, Fan, Exhaust"),
    ],
    chart: barChart(
      "Issued and failed commands",
      rows.map((row) => row.relay),
      [
        { id: "issued", label: "Issued", color: "#5AC8FA", axis: "left", values: rows.map((row) => row.issued) },
        { id: "failed", label: "Failed", color: "#FF453A", axis: "left", values: rows.map((row) => row.failed) },
      ],
      { min: 0, max: Math.max(5, ...rows.map((row) => row.issued)), ticks: [0, 5, 10, 20], unit: "" }
    ),
    table: {
      title: "Commands and mismatches",
      columns: ["Relay", "Issued", "Succeeded", "Failed", "Source"],
      rows: rows.map((row) => [
        cell(row.relay),
        cell(String(row.issued)),
        cell(String(row.succeeded)),
        cell(String(row.failed), row.failed ? "bad" : "good"),
        cell(row.sources.length ? row.sources.join(", ") : "—", row.sources.length ? undefined : "mut"),
      ]),
      footnote: mismatches.length ? `${mismatches.length} mismatch or command-failure alerts in range.` : "No mismatch alerts in this range.",
    },
    csvHeaders: ["relay", "issued", "succeeded", "failed", "source"],
    csvRows: rows.map((row) => [row.relay, String(row.issued), String(row.succeeded), String(row.failed), row.sources.join(", ")]),
    defaultMode: "week",
  };
}

function alertsInRange(bundle: ReportBundle, range: ReportRange, filters?: ReportFilters) {
  return bundle.alerts.filter((alert) => {
    const t = new Date(alert.createdAtUtc).getTime();
    if (t < new Date(range.fromUtc).getTime() || t >= new Date(range.toUtc).getTime()) return false;
    return filters ? alertMatches(alert, filters) : true;
  });
}

function ackMinutes(alert: { createdAtUtc: string; acknowledgedAtUtc: string | null }): number | null {
  if (!alert.acknowledgedAtUtc) return null;
  return (new Date(alert.acknowledgedAtUtc).getTime() - new Date(alert.createdAtUtc).getTime()) / 60_000;
}

function buildR18(bundle: ReportBundle, range: ReportRange, filters: ReportFilters): ReportViewModel {
  const rows = alertsInRange(bundle, range, filters);
  const acked = rows.map(ackMinutes).filter((value): value is number => value !== null);
  return {
    id: "R18",
    title: REPORT_BY_ID.R18.title,
    groupLabel: "Alarms",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [
      kpi("Alerts", String(rows.length), range.label),
      kpi("Median ack", acked.length ? `${median(acked)!.toFixed(0)} min` : "—", "Time to acknowledge"),
      kpi("Unacked", String(rows.filter((row) => !row.acknowledgedAtUtc).length), "Still open or never acknowledged"),
      kpi("Critical", String(rows.filter((row) => row.severity === "critical").length), "Severity"),
    ],
    chart: barChart(
      "Time to acknowledge",
      rows.slice(0, 16).map((row) => formatZonedDate(row.createdAtUtc, bundle.timezone)),
      [{ id: "ack", label: "Minutes to ack", color: "#FF9F0A", axis: "left", values: rows.slice(0, 16).map((row) => ackMinutes(row)) }],
      { min: 0, max: Math.max(30, ...acked, 30), ticks: [0, 30, 60, 120], unit: "min" }
    ),
    table: {
      title: "Alarm log",
      columns: ["Raised", "Severity", "Category", "Alert", "Acked", "Min to ack", "Active min"],
      rows: rows.map((row) => [
        cell(formatZonedDateTime(row.createdAtUtc, bundle.timezone)),
        cell(sanitizeUserText(row.severity)),
        cell(sanitizeUserText(row.category)),
        cell(sanitizeUserText(row.title || row.message)),
        cell(row.acknowledgedAtUtc ? formatZonedDateTime(row.acknowledgedAtUtc, bundle.timezone) : "not acked"),
        cell(ackMinutes(row) === null ? "—" : ackMinutes(row)!.toFixed(0)),
        cell(row.durationSeconds === null ? "—" : (row.durationSeconds / 60).toFixed(0)),
      ]),
    },
    csvHeaders: ["createdAtUtc", "severity", "category", "title", "acknowledgedAtUtc", "ackMinutes", "durationSeconds"],
    csvRows: rows.map((row) => [
      row.createdAtUtc,
      row.severity,
      row.category,
      sanitizeUserText(row.title || row.message),
      row.acknowledgedAtUtc ?? "",
      ackMinutes(row) === null ? "" : ackMinutes(row)!.toFixed(1),
      row.durationSeconds === null ? "" : String(row.durationSeconds),
    ]),
    defaultMode: "week",
  };
}

function buildR19(bundle: ReportBundle, range: ReportRange, filters: ReportFilters): ReportViewModel {
  const rows = alertsInRange(bundle, range, filters);
  const categories = (filters.categories.length ? filters.categories : ["crop", "sensorFault", "device", "actuator", "interlock", "maintenance"]);
  const severities = filters.severities.length ? filters.severities : ["critical", "warning", "sensorFault", "maintenance", "info"];
  const counts = categories.map((category) => {
    const subset = rows.filter((row) => row.category === category);
    return {
      category,
      values: severities.map((severity) => subset.filter((row) => row.severity === severity).length),
      total: subset.length,
    };
  });
  return {
    id: "R19",
    title: REPORT_BY_ID.R19.title,
    groupLabel: "Alarms",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [
      kpi("Total", String(rows.length), range.label),
      kpi("Crop", String(counts.find((row) => row.category === "crop")?.total ?? 0), "Category"),
      kpi("Device", String(counts.find((row) => row.category === "device")?.total ?? 0), "Category"),
      kpi("Actuator", String(counts.find((row) => row.category === "actuator")?.total ?? 0), "Category"),
    ],
    chart: barChart(
      "Alarms by category",
      counts.map((row) => row.category),
      [{ id: "total", label: "Count", color: "#FF9F0A", axis: "left", values: counts.map((row) => row.total) }],
      { min: 0, max: Math.max(5, ...counts.map((row) => row.total)), ticks: [0, 2, 4, 6, 8], unit: "" }
    ),
    table: {
      title: "Category × severity",
      columns: ["Category", ...severities, "Total"],
      rows: counts.map((row) => [cell(row.category), ...row.values.map((value) => cell(String(value))), cell(String(row.total))]),
    },
    csvHeaders: ["category", ...severities, "total"],
    csvRows: counts.map((row) => [row.category, ...row.values.map(String), String(row.total)]),
    defaultMode: "week",
  };
}

function buildR20(bundle: ReportBundle, range: ReportRange, filters: ReportFilters): ReportViewModel {
  const rows = alertsInRange(bundle, range, filters);
  const acked = rows
    .map((row) => ({ row, minutes: ackMinutes(row) }))
    .filter((item): item is { row: (typeof rows)[number]; minutes: number } => item.minutes !== null);
  const minutes = acked.map((item) => item.minutes);
  return {
    id: "R20",
    title: REPORT_BY_ID.R20.title,
    groupLabel: "Alarms",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [
      kpi("Median", minutes.length ? `${median(minutes)!.toFixed(0)} min` : "—", "Acknowledged alerts"),
      kpi("P90", minutes.length ? `${percentile(minutes, 90)!.toFixed(0)} min` : "—", "Acknowledged alerts"),
      kpi("Unacked", String(rows.filter((row) => !row.acknowledgedAtUtc).length), "Left out of the trend"),
      kpi("Acked", String(acked.length), `${rows.length} alerts`),
    ],
    chart: barChart(
      "Minutes to acknowledge",
      acked.map((item) => formatZonedDate(item.row.createdAtUtc, bundle.timezone)),
      [{ id: "ack", label: "Minutes", color: "#5AC8FA", axis: "left", values: minutes }],
      { min: 0, max: Math.max(30, ...minutes, 30), ticks: [0, 30, 60, 120, 300], unit: "min" }
    ),
    table: {
      title: "Acknowledge times",
      columns: ["Raised", "Severity", "Alert", "Minutes to ack"],
      rows: acked.map((item) => [
        cell(formatZonedDateTime(item.row.createdAtUtc, bundle.timezone)),
        cell(item.row.severity),
        cell(sanitizeUserText(item.row.title || item.row.message)),
        cell(item.minutes.toFixed(0)),
      ]),
    },
    csvHeaders: ["createdAtUtc", "severity", "title", "ackMinutes"],
    csvRows: acked.map((item) => [item.row.createdAtUtc, item.row.severity, sanitizeUserText(item.row.title), item.minutes.toFixed(1)]),
    defaultMode: "week",
  };
}

function offlineAlerts(bundle: ReportBundle) {
  return bundle.alerts.filter((alert) => {
    const text = `${alert.category} ${alert.title} ${alert.message}`.toLowerCase();
    return alert.category === "device" || text.includes("offline");
  });
}

function buildR21(bundle: ReportBundle, range: ReportRange, filters: ReportFilters): ReportViewModel {
  const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
  const inventory = bundle.devices.length
    ? bundle.devices
    : [
        { id: "sensors", nodeId: "sensors", name: "Garden sensors", role: "sensor", online: true, lastSeenUtc: null, wifiSignalDbm: null },
        { id: "relays", nodeId: "relays", name: "Garden relays", role: "relay", online: true, lastSeenUtc: null, wifiSignalDbm: null },
      ];
  const devices = inventory.filter((device) => deviceMatches(device, filters));
  const gaps = offlineAlerts(bundle).filter((alert) => {
    const t = new Date(alert.createdAtUtc).getTime();
    return t >= new Date(range.fromUtc).getTime() && t < new Date(range.toUtc).getTime();
  });
  const series = devices.slice(0, 2).map((device, index) => ({
    id: device.id,
    label: `${displayDeviceName(device.name, device.role)} uptime %`,
    color: index === 0 ? "#5AC8FA" : "#FF9F0A",
    axis: "left" as const,
    values: days.map((day) => {
      const bounds = dayBounds(day, bundle.timezone, range);
      const offlineH = gaps
        .filter((alert) => sanitizeUserText(alert.title + alert.message).toLowerCase().includes(displayDeviceName(device.name, device.role).toLowerCase().split(" ")[1] ?? "garden"))
        .reduce((sum, alert) => {
          const end = alert.clearedAtUtc ?? bundle.nowUtc;
          const start = Math.max(new Date(alert.createdAtUtc).getTime(), new Date(bounds.from).getTime());
          const stop = Math.min(new Date(end).getTime(), new Date(bounds.to).getTime());
          return sum + Math.max(0, (stop - start) / 3_600_000);
        }, 0);
      return Math.max(0, 100 - (offlineH / 24) * 100);
    }),
  }));
  return {
    id: "R21",
    title: REPORT_BY_ID.R21.title,
    groupLabel: "Devices",
    availability: "available",
    limitation: REPORT_BY_ID.R21.limitation,
    empty: null,
    kpis: devices.slice(0, 2).map((device, index) =>
      kpi(displayDeviceName(device.name, device.role), formatPct(mean(series[index]?.values.filter((v): v is number => v !== null) ?? [])), device.online ? "Online now" : "Offline now")
    ).concat([
      kpi("Gaps", String(gaps.length), "From offline alerts"),
      kpi("Devices", String(bundle.devices.length || devices.length), "Current inventory"),
    ]),
    chart: lineChart("Daily uptime from offline alerts", days.map((day) => day.slice(5)), series, {
      min: 80,
      max: 100,
      ticks: [80, 85, 90, 95, 100],
      unit: "%",
    }),
    table: {
      title: "Offline gaps",
      columns: ["Device", "Start", "End", "Minutes"],
      rows: gaps.map((alert) => [
        cell(sanitizeUserText(alert.title || alert.message)),
        cell(formatZonedDateTime(alert.createdAtUtc, bundle.timezone)),
        cell(alert.clearedAtUtc ? formatZonedDateTime(alert.clearedAtUtc, bundle.timezone) : "open"),
        cell(alert.durationSeconds === null ? "—" : (alert.durationSeconds / 60).toFixed(0)),
      ]),
    },
    csvHeaders: ["device", "startUtc", "endUtc", "minutes"],
    csvRows: gaps.map((alert) => [
      sanitizeUserText(alert.title || alert.message),
      alert.createdAtUtc,
      alert.clearedAtUtc ?? "",
      alert.durationSeconds === null ? "" : (alert.durationSeconds / 60).toFixed(1),
    ]),
    defaultMode: "week",
  };
}

function buildR23(bundle: ReportBundle, range: ReportRange, filters: ReportFilters): ReportViewModel {
  const rows = bundle.restarts.filter((item) => {
    const t = new Date(item.occurredUtc).getTime();
    if (t < new Date(range.fromUtc).getTime() || t >= new Date(range.toUtc).getTime()) return false;
    if (!filters.devices.length) return true;
    return filters.devices.some((device) => item.component.toLowerCase().includes(device.toLowerCase()) || device.toLowerCase().includes(item.component.toLowerCase()));
  });
  const components = [...new Set(rows.map((row) => row.component))];
  return {
    id: "R23",
    title: REPORT_BY_ID.R23.title,
    groupLabel: "Devices",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [
      kpi("Restarts", String(rows.length), range.label),
      kpi("Longest downtime", rows.length ? `${Math.max(...rows.map((row) => row.downtimeSeconds ?? 0))} s` : "—", "Recorded"),
      kpi("Components", String(components.length || 0), "In range"),
      kpi("Server", String(rows.filter((row) => row.component === "server").length), "Server restarts"),
    ],
    chart: barChart(
      "Downtime by restart",
      rows.map((row) => formatZonedDate(row.occurredUtc, bundle.timezone)),
      [{ id: "down", label: "Downtime s", color: "#BF5AF2", axis: "left", values: rows.map((row) => row.downtimeSeconds) }],
      { min: 0, max: Math.max(60, ...rows.map((row) => row.downtimeSeconds ?? 0)), ticks: [0, 60, 120, 300], unit: "s" }
    ),
    table: {
      title: "Restart log",
      columns: ["Time", "Component", "Reason", "Downtime s"],
      rows: rows.map((row) => [
        cell(formatZonedDateTime(row.occurredUtc, bundle.timezone)),
        cell(sanitizeUserText(row.component)),
        cell(sanitizeUserText(row.reason)),
        cell(row.downtimeSeconds === null ? "—" : String(row.downtimeSeconds)),
      ]),
    },
    csvHeaders: ["occurredUtc", "component", "reason", "downtimeSeconds"],
    csvRows: rows.map((row) => [row.occurredUtc, row.component, row.reason, row.downtimeSeconds === null ? "" : String(row.downtimeSeconds)]),
    defaultMode: "week",
  };
}

function buildR30(bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const pairs = alignedPairs(bundle.history.temperature, bundle.history.humidity);
  const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
  const rows = days.map((day) => {
    const night = pairs.filter(
      (pair) =>
        zonedDateKey(pair.timestampUtc, bundle.timezone) === day &&
        phaseOf(pair.timestampUtc, bundle.runs, bundle.timezone, bundle.lightSchedule) === "night"
    );
    const wet = night.filter((pair) => pair.humidityPct >= 95 || pair.tempC - dewPointC(pair.tempC, pair.humidityPct) <= 1);
    return {
      day,
      wetH: wet.length,
      maxRh: maxOf(night.map((pair) => pair.humidityPct)),
      risk: wet.length >= 8 ? "high" : wet.length >= 4 ? "moderate" : "low",
    };
  });
  return {
    id: "R30",
    title: REPORT_BY_ID.R30.title,
    groupLabel: "Risk",
    availability: "available",
    limitation: REPORT_BY_ID.R30.limitation,
    empty: null,
    kpis: [
      kpi("Wet-proxy nights", String(rows.filter((row) => row.wetH > 0).length), "RH ≥ 95 % or near dew point"),
      kpi("Max night RH", formatPct(maxOf(rows.map((row) => row.maxRh).filter((v): v is number => v !== null))), "In range"),
      kpi("High-risk days", String(rows.filter((row) => row.risk === "high").length), "Proxy only"),
      kpi("Leaf wetness", "Not installed", "Validated model needs a leaf-wetness sensor"),
    ],
    chart: barChart(
      "Night wet-proxy hours",
      rows.map((row) => row.day.slice(5)),
      [{ id: "wet", label: "Wet-proxy h", color: "#5AC8FA", axis: "left", values: rows.map((row) => row.wetH) }],
      { min: 0, max: 12, ticks: [0, 4, 8, 12], unit: "h" }
    ),
    table: {
      title: "Botrytis proxy",
      columns: ["Day", "Wet-proxy h", "Max night RH", "Risk"],
      rows: rows.map((row) => [cell(row.day), cell(row.wetH.toFixed(1)), cell(formatPct(row.maxRh)), cell(row.risk)]),
    },
    csvHeaders: ["day", "wetProxyHours", "maxNightRh", "risk"],
    csvRows: rows.map((row) => [row.day, row.wetH.toFixed(2), row.maxRh === null ? "" : row.maxRh.toFixed(1), row.risk]),
    defaultMode: "week",
  };
}

function buildR31(bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const pairs = alignedPairs(bundle.history.temperature, bundle.history.humidity);
  const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
  const rows = days.map((day) => {
    const dayPairs = pairs.filter((pair) => zonedDateKey(pair.timestampUtc, bundle.timezone) === day);
    const favourable = dayPairs.filter((pair) => pair.humidityPct >= 60 && pair.tempC >= 18 && pair.tempC <= 22);
    const humid = dayPairs.filter((pair) => pair.humidityPct >= 60);
    return { day, fav: favourable.length, humid: humid.length, meanT: mean(dayPairs.map((pair) => pair.tempC)) };
  });
  return {
    id: "R31",
    title: REPORT_BY_ID.R31.title,
    groupLabel: "Risk",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [
      kpi("Mean favourable h", formatHours(mean(rows.map((row) => row.fav))), "RH ≥ 60 % and 18–22 °C"),
      kpi("Mean humid h", formatHours(mean(rows.map((row) => row.humid))), "RH ≥ 60 %"),
      kpi("Peak day", formatHours(maxOf(rows.map((row) => row.fav))), "Favourable hours"),
      kpi("Days", String(rows.length), range.label),
    ],
    chart: barChart(
      "Powdery mildew favourable hours",
      rows.map((row) => row.day.slice(5)),
      [
        { id: "fav", label: "Favourable h", color: "#30D158", axis: "left", values: rows.map((row) => row.fav) },
        { id: "humid", label: "RH ≥ 60 % h", color: "#5AC8FA", axis: "left", values: rows.map((row) => row.humid) },
      ],
      { min: 0, max: 24, ticks: [0, 6, 12, 18, 24], unit: "h" }
    ),
    table: {
      title: "Favourable hours",
      columns: ["Day", "Favourable h", "Hours RH ≥ 60 %", "Mean temp"],
      rows: rows.map((row) => [cell(row.day), cell(row.fav.toFixed(1)), cell(row.humid.toFixed(1)), cell(formatTempF(row.meanT))]),
    },
    csvHeaders: ["day", "favourableHours", "humidHours", "meanTempC"],
    csvRows: rows.map((row) => [row.day, row.fav.toFixed(2), row.humid.toFixed(2), row.meanT === null ? "" : row.meanT.toFixed(2)]),
    defaultMode: "week",
  };
}

function buildR32(bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const pairs = alignedPairs(bundle.history.temperature, bundle.history.humidity);
  const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
  const rows = days.map((day) => {
    const night = pairs.filter(
      (pair) =>
        zonedDateKey(pair.timestampUtc, bundle.timezone) === day &&
        phaseOf(pair.timestampUtc, bundle.runs, bundle.timezone, bundle.lightSchedule) === "night"
    );
    const highRh = night.filter((pair) => pair.humidityPct >= 93);
    const lowVpd = night.filter((pair) => vpdKpa(pair.tempC, pair.humidityPct) <= 0.1);
    return {
      day,
      highRh: highRh.length,
      lowVpd: lowVpd.length,
      minVpd: minOf(night.map((pair) => vpdKpa(pair.tempC, pair.humidityPct))),
      maxRh: maxOf(night.map((pair) => pair.humidityPct)),
    };
  });
  return {
    id: "R32",
    title: REPORT_BY_ID.R32.title,
    groupLabel: "Risk",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [
      kpi("Nights ≥ 3 h RH 93 %", String(rows.filter((row) => row.highRh >= 3).length), "Tipburn program proxy"),
      kpi("Max night RH", formatPct(maxOf(rows.map((row) => row.maxRh).filter((v): v is number => v !== null))), "In range"),
      kpi("Min night VPD", formatKpa(minOf(rows.map((row) => row.minVpd).filter((v): v is number => v !== null))), "In range"),
      kpi("Nights", String(rows.length), range.label),
    ],
    chart: barChart(
      "Night hours RH ≥ 93 %",
      rows.map((row) => row.day.slice(5)),
      [
        { id: "rh", label: "Hours RH ≥ 93 %", color: "#5AC8FA", axis: "left", values: rows.map((row) => row.highRh) },
        { id: "vpd", label: "Hours VPD ≤ 0.1", color: "#30D158", axis: "left", values: rows.map((row) => row.lowVpd) },
      ],
      { min: 0, max: 8, ticks: [0, 2, 3, 4, 6, 8], unit: "h" }
    ),
    table: {
      title: "Night humidity",
      columns: ["Night of", "Hours RH ≥ 93 %", "Hours VPD ≤ 0.1", "Min night VPD", "Max night RH"],
      rows: rows.map((row) => [
        cell(row.day),
        cell(row.highRh.toFixed(1)),
        cell(row.lowVpd.toFixed(1)),
        cell(formatKpa(row.minVpd)),
        cell(formatPct(row.maxRh)),
      ]),
    },
    csvHeaders: ["night", "hoursRh93", "hoursVpd01", "minVpd", "maxRh"],
    csvRows: rows.map((row) => [row.day, row.highRh.toFixed(2), row.lowVpd.toFixed(2), String(row.minVpd ?? ""), String(row.maxRh ?? "")]),
    defaultMode: "week",
  };
}

function longestUnchanged(points: HistorySample[]): number {
  let best = 0;
  let run = 1;
  for (let i = 1; i < points.length; i++) {
    const prev = sampleValue(points[i - 1]);
    const cur = sampleValue(points[i]);
    if (prev !== null && cur !== null && Math.abs(prev - cur) < 0.05) run += 1;
    else run = 1;
    best = Math.max(best, run);
  }
  return best;
}

function buildR33(bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
  const metrics = [
    { key: "temperature", label: "Air temperature" },
    { key: "humidity", label: "Humidity" },
    { key: "airQuality", label: "Air quality" },
  ];
  const rows = days.map((day) => {
    const coverage = coveragePct(
      {
        metric: "temperature",
        bucket: "hour",
        sensorInstalled: true,
        points: seriesPoints(bundle.history.temperature).filter((point) => zonedDateKey(point.timestampUtc, bundle.timezone) === day),
        timeInTargetHours: null,
        totalHours: null,
      },
      24
    );
    return {
      day,
      coverage,
      unchanged: metrics.map((metric) =>
        longestUnchanged(seriesPoints(bundle.history[metric.key]).filter((point) => zonedDateKey(point.timestampUtc, bundle.timezone) === day))
      ),
    };
  });
  const faults = bundle.alerts.filter((alert) => alert.severity === "sensorFault" || alert.category === "sensorFault");
  return {
    id: "R33",
    title: REPORT_BY_ID.R33.title,
    groupLabel: "Maintenance",
    availability: "available",
    limitation: REPORT_BY_ID.R33.limitation,
    empty: null,
    kpis: [
      kpi("Coverage", formatPct(mean(rows.map((row) => row.coverage).filter((v): v is number => v !== null))), "Temperature hours"),
      kpi("Sensor-fault alerts", String(faults.length), "History"),
      kpi("pH", metricInstalled(bundle, "ph") ? (seriesHasPoints(bundle, "ph") ? "Reading" : "Fault") : "Not installed", "Probe state"),
      kpi("Stuck check", "Hourly", "Full-resolution samples needed for a 60 min rule"),
    ],
    chart: barChart(
      "Longest unchanged run (hours, hourly buckets)",
      rows.map((row) => row.day.slice(5)),
      metrics.map((metric, index) => ({
        id: metric.key,
        label: metric.label,
        color: ["#FF9F0A", "#5AC8FA", "#30D158"][index],
        axis: "left" as const,
        values: rows.map((row) => row.unchanged[index]),
      })),
      { min: 0, max: 8, ticks: [0, 1, 2, 4, 8], unit: "h" }
    ),
    table: {
      title: "Sensor health",
      columns: ["Day", "Coverage", "Temp unchanged h", "RH unchanged h", "AQ unchanged h"],
      rows: rows.map((row) => [
        cell(row.day),
        cell(formatPct(row.coverage)),
        cell(String(row.unchanged[0])),
        cell(String(row.unchanged[1])),
        cell(String(row.unchanged[2])),
      ]),
    },
    csvHeaders: ["day", "coverage", "tempUnchangedH", "rhUnchangedH", "aqUnchangedH"],
    csvRows: rows.map((row) => [row.day, String(row.coverage ?? ""), ...row.unchanged.map(String)]),
    defaultMode: "week",
  };
}

function buildR34(bundle: ReportBundle): ReportViewModel {
  const now = new Date(bundle.nowUtc).getTime();
  const rows = bundle.calibrations.map((item) => {
    const due = item.dueAtUtc ? new Date(item.dueAtUtc).getTime() : null;
    const days = due === null ? null : Math.round((due - now) / 86_400_000);
    return { ...item, days };
  });
  return {
    id: "R34",
    title: REPORT_BY_ID.R34.title,
    groupLabel: "Maintenance",
    availability: "available",
    limitation: REPORT_BY_ID.R34.limitation,
    empty: null,
    kpis: [
      kpi("Records", String(rows.length), "Calibration history"),
      kpi("Overdue", String(rows.filter((row) => (row.days ?? 1) < 0 || row.status === "overdue").length), "Past due"),
      kpi("Due soon", String(rows.filter((row) => row.status === "due" || row.status === "dueSoon").length), "Within 7 days"),
      kpi("Not installed", String(rows.filter((row) => row.status === "not_installed").length), "Sensors"),
    ],
    chart: barChart(
      "Days until calibration due",
      rows.map((row) => sanitizeUserText(row.sensor)),
      [{ id: "due", label: "Days until due", color: "#FF9F0A", axis: "left", values: rows.map((row) => row.days) }],
      { min: -30, max: 90, ticks: [-30, 0, 30, 60, 90], unit: "d" }
    ),
    table: {
      title: "Calibration reminders",
      columns: ["Sensor", "Last done", "Next due", "Days until due", "Status"],
      rows: rows.map((row) => [
        cell(row.status === "not_installed" ? `${sanitizeUserText(row.sensor)} · Not installed` : sanitizeUserText(row.sensor)),
        cell(row.lastCalibratedAtUtc ? formatZonedDate(row.lastCalibratedAtUtc, bundle.timezone) : "—"),
        cell(row.dueAtUtc ? formatZonedDate(row.dueAtUtc, bundle.timezone) : "—"),
        cell(row.days === null ? "—" : String(row.days)),
        cell(row.status === "not_installed" ? "Not installed" : row.status),
      ]),
      footnote: "Non-calibration tasks such as filter cleaning need a maintenance task list from the backend.",
    },
    csvHeaders: ["sensor", "lastCalibratedAtUtc", "dueAtUtc", "daysUntilDue", "status"],
    csvRows: rows.map((row) => [row.sensor, row.lastCalibratedAtUtc ?? "", row.dueAtUtc ?? "", row.days === null ? "" : String(row.days), row.status]),
    defaultMode: "week",
  };
}

function buildR35(bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const rows = bundle.stills.filter((still) => {
    const t = new Date(still.capturedAtUtc).getTime();
    return t >= new Date(range.fromUtc).getTime() && t < new Date(range.toUtc).getTime();
  });
  return {
    id: "R35",
    title: REPORT_BY_ID.R35.title,
    groupLabel: "Maintenance",
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [
      kpi("Stills", String(rows.length), range.label),
      kpi("Missed", String(rows.filter((row) => row.missed).length), "Capture slots"),
      kpi("Mean temp", formatTempF(mean(rows.map((row) => row.tempC).filter((v): v is number => v !== null))), "At capture"),
      kpi("Mean RH", formatPct(mean(rows.map((row) => row.humidityPct).filter((v): v is number => v !== null))), "At capture"),
    ],
    chart: lineChart(
      "Conditions at each still",
      rows.map((row) => formatZonedDateTime(row.capturedAtUtc, bundle.timezone)),
      [
        { id: "temp", label: "Air temp °F", color: "#FF9F0A", axis: "left", values: rows.map((row) => tempFNumber(row.tempC)) },
        { id: "rh", label: "Humidity %", color: "#5AC8FA", axis: "right", values: rows.map((row) => row.humidityPct) },
      ],
      { min: 55, max: 90, ticks: [55, 65, 75, 85], unit: "°F" },
      { min: 10, max: 90, ticks: [10, 30, 50, 70, 90], unit: "%", humidity: true }
    ),
    table: {
      title: "Camera stills",
      columns: ["Captured", "Slot", "Temp", "RH", "VPD", "pH"],
      rows: rows.map((row) => [
        cell(formatZonedDateTime(row.capturedAtUtc, bundle.timezone)),
        cell(row.slot),
        cell(formatTempF(row.tempC)),
        cell(formatPct(row.humidityPct)),
        cell(formatKpa(row.vpdKpa)),
        cell(phDisplay(row.ph, true)),
      ]),
    },
    csvHeaders: ["capturedAtUtc", "slot", "tempC", "humidityPct", "vpdKpa", "ph"],
    csvRows: rows.map((row) => [
      row.capturedAtUtc,
      row.slot,
      row.tempC === null ? "" : String(row.tempC),
      row.humidityPct === null ? "" : String(row.humidityPct),
      row.vpdKpa === null ? "" : String(row.vpdKpa),
      row.ph === null ? "Fault" : String(row.ph),
    ]),
    defaultMode: "week",
  };
}

function buildR36(bundle: ReportBundle): ReportViewModel {
  const layers = [
    ["In-memory live samples (5–10 s)", "2", "full resolution"],
    ["Stored sensor readings (hourly snapshot)", "14", "hourly snapshot"],
    ["Hourly aggregates (min/max/avg)", "no purge", "hourly"],
    ["Actuator events / commands / alerts", "no purge", "events"],
    ["Camera stills", "365", "stills"],
  ];
  return {
    id: "R36",
    title: REPORT_BY_ID.R36.title,
    groupLabel: "Platform",
    availability: "available",
    limitation: REPORT_BY_ID.R36.limitation,
    empty: null,
    kpis: [
      kpi("CSV export", "Available", "Uses the values on this report"),
      kpi("PDF export", "Needs backend", "Not offered by the current API"),
      kpi("Scheduled reports", "Needs backend", "No schedule endpoint yet"),
      kpi("History points", String(seriesPoints(bundle.history.temperature).length), "Temperature in loaded window"),
    ],
    chart: barChart(
      "Retention by storage layer",
      layers.map((row) => row[0]),
      [{ id: "days", label: "Retention days", color: "#5AC8FA", axis: "left", values: [2, 14, 365, 365, 365] }],
      { min: 0, max: 400, ticks: [0, 14, 90, 365], unit: "d" }
    ),
    table: {
      title: "Stored data",
      columns: ["Storage layer", "Retention days", "Resolution"],
      rows: layers.map((row) => [cell(row[0]), cell(row[1]), cell(row[2])]),
      footnote: "CSV export works now. PDF export and scheduled delivery need backend work.",
    },
    csvHeaders: ["layer", "retentionDays", "resolution"],
    csvRows: layers,
    defaultMode: "week",
  };
}

function buildNeedsDataReport(id: ReportId, bundle: ReportBundle, range: ReportRange): ReportViewModel {
  const entry = REPORT_BY_ID[id];
  const filled = needsDataFilled(id, bundle);
  if (!filled) {
    return {
      id,
      title: entry.title,
      groupLabel: entry.groupLabel,
      availability: "needs-data",
      limitation: null,
      empty: emptyState(id, bundle),
      kpis: [
        kpi("Status", "Needs data", entry.missing ?? ""),
        kpi("Range", range.label, "Server time"),
        kpi("Live values", "None", "No placeholder readings"),
        kpi("When data arrives", "Automatic", "This report fills in from the API"),
      ],
      chart: emptyChart(entry.title),
      table: emptyTable(entry.title),
      csvHeaders: ["status", "missing"],
      csvRows: [["needs-data", entry.missing ?? ""]],
      defaultMode: "week",
    };
  }
  if (id === "R08") {
    const series = bundle.history.dli?.points.length ? bundle.history.dli : bundle.history.ppfd;
    const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
    const values = days.map((day) => mean(valuesOf(seriesPoints(series).filter((point) => zonedDateKey(point.timestampUtc, bundle.timezone) === day))));
    return filledReport(id, bundle, range, "Light", days, values, "DLI", "mol");
  }
  if (id === "R10") {
    const series = bundle.history.airQualityHourly?.points.length ? bundle.history.airQualityHourly : bundle.history.airQuality;
    const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
    const values = days.map((day) =>
      mean(valuesOf(seriesPoints(series).filter((point) => zonedDateKey(point.timestampUtc, bundle.timezone) === day)))
    );
    const view = filledReport(id, bundle, range, "Air quality", days, values, "Daily mean counts", "counts");
    return { ...view, limitation: bundle.recordingNotes.find((note) => note.startsWith("Recording since")) ?? null };
  }
  if (id === "R22") {
    const devices = bundle.devices.length
      ? bundle.devices
      : [...new Map(bundle.rssiHistory.map((row) => [row.nodeId, { id: row.nodeId, name: row.name }])).values()].map((row) => ({
          id: row.id,
          nodeId: row.id,
          name: row.name,
          role: "sensor",
          online: true,
          lastSeenUtc: null,
          wifiSignalDbm: null,
        }));
    const rows = devices.map((device) => {
      const samples = bundle.rssiHistory.filter((row) => row.nodeId === device.id || row.nodeId === device.nodeId);
      const latest = samples.at(-1);
      return {
        name: displayDeviceName(device.name),
        samples: samples.length,
        latest: latest ? `${latest.dbm.toFixed(0)} dBm` : "No signal history",
        when: latest ? formatZonedDateTime(latest.timestampUtc, bundle.timezone) : "—",
      };
    });
    const plotted = bundle.rssiHistory;
    return {
      id,
      title: entry.title,
      groupLabel: "Devices",
      availability: "available",
      limitation: bundle.recordingNotes.find((note) => note.startsWith("Recording since")) ?? null,
      empty: null,
      kpis: [
        kpi("Boards", String(devices.length), "Signal is stored per board"),
        kpi("With history", String(rows.filter((row) => row.samples > 0).length), "Boards with samples"),
        kpi("No signal history", String(rows.filter((row) => row.samples === 0).length), "Board sent no RSSI"),
        kpi("Samples", String(plotted.length), range.label),
      ],
      chart: plotted.length
        ? lineChart(
            "RSSI",
            plotted.map((row) => formatZonedDateTime(row.timestampUtc, bundle.timezone)),
            [{ id: "rssi", label: "RSSI", color: "#5AC8FA", axis: "left", values: plotted.map((row) => row.dbm) }],
            { min: -90, max: -30, ticks: [-90, -75, -60, -45, -30], unit: "dBm" }
          )
        : emptyChart(entry.title),
      table: {
        title: "Signal by board",
        columns: ["Board", "Samples", "Latest", "When"],
        rows: rows.map((row) => [
          cell(row.name),
          cell(String(row.samples)),
          cell(row.latest, row.samples === 0 ? "mut" : undefined),
          cell(row.when, row.samples === 0 ? "mut" : undefined),
        ]),
      },
      csvHeaders: ["board", "samples", "latest", "when"],
      csvRows: rows.map((row) => [row.name, String(row.samples), row.latest, row.when]),
      defaultMode: "week",
    };
  }
  if (id === "R25") {
    const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
    const phInstalled = metricInstalled(bundle, "ph");
    return {
      id,
      title: entry.title,
      groupLabel: "Crop",
      availability: "available",
      limitation: null,
      empty: null,
      kpis: [
        kpi("pH", phInstalled ? (seriesHasPoints(bundle, "ph") ? "Reading" : "Fault") : "Not installed", "Probe"),
        kpi("EC", seriesHasPoints(bundle, "ec") ? "Reading" : "Not installed", "Feed EC"),
        kpi("Drain EC", seriesHasPoints(bundle, "drainEc") ? "Reading" : "Not installed", "Drain"),
        kpi("Days", String(days.length), range.label),
      ],
      chart: lineChart(
        "Nutrient log",
        days.map((day) => day.slice(5)),
        [
          {
            id: "ec",
            label: "EC",
            color: "#30D158",
            axis: "left",
            values: days.map((day) => mean(valuesOf(seriesPoints(bundle.history.ec).filter((point) => zonedDateKey(point.timestampUtc, bundle.timezone) === day)))),
          },
        ],
        { min: 0, max: 3, ticks: [0, 1, 2, 3], unit: "mS/cm" }
      ),
      table: {
        title: "Daily nutrient values",
        columns: ["Day", "pH", "EC", "Drain EC"],
        rows: days.map((day) => {
          const phVals = valuesOf(seriesPoints(bundle.history.ph).filter((point) => zonedDateKey(point.timestampUtc, bundle.timezone) === day));
          const ecVals = valuesOf(seriesPoints(bundle.history.ec).filter((point) => zonedDateKey(point.timestampUtc, bundle.timezone) === day));
          const drain = valuesOf(seriesPoints(bundle.history.drainEc).filter((point) => zonedDateKey(point.timestampUtc, bundle.timezone) === day));
          return [
            cell(day),
            cell(phVals.length ? mean(phVals)!.toFixed(2) : phInstalled ? "Fault" : "Not installed"),
            cell(ecVals.length ? mean(ecVals)!.toFixed(2) : "Not installed"),
            cell(drain.length ? mean(drain)!.toFixed(2) : "Not installed"),
          ];
        }),
      },
      csvHeaders: ["day", "ph", "ec", "drainEc"],
      csvRows: days.map((day) => [day, "", "", ""]),
      defaultMode: "week",
    };
  }
  if (id === "R26") {
    const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
    return filledReport(
      id,
      bundle,
      range,
      "Crop",
      days,
      days.map((day) => mean(valuesOf(seriesPoints(bundle.history.solutionTemperature).filter((point) => zonedDateKey(point.timestampUtc, bundle.timezone) === day)))),
      "Solution temperature °C",
      "°C"
    );
  }
  if (id === "R27") {
    return {
      id,
      title: entry.title,
      groupLabel: "Crop",
      availability: "available",
      limitation: bundle.recordingNotes[0] ?? null,
      empty: null,
      kpis: [
        kpi("Doses", String(bundle.doses.length), "Recorded"),
        kpi("Manual", String(bundle.doses.filter((dose) => dose.status !== "auto").length), "Logged by hand"),
        kpi("Total mL", String(bundle.doses.reduce((sum, dose) => sum + (dose.deliveredMl ?? 0), 0)), "Recorded amount"),
        kpi("Days", String(new Set(bundle.doses.map((dose) => formatZonedDate(dose.startedUtc, bundle.timezone))).size), range.label),
      ],
      chart: barChart(
        "Requested vs delivered",
        bundle.doses.map((dose) => formatZonedDate(dose.startedUtc, bundle.timezone)),
        [
          { id: "req", label: "Requested mL", color: "#5AC8FA", axis: "left", values: bundle.doses.map((dose) => dose.requestedMl) },
          { id: "del", label: "Delivered mL", color: "#30D158", axis: "left", values: bundle.doses.map((dose) => dose.deliveredMl) },
        ],
        { min: 0, max: 10, ticks: [0, 2, 4, 6, 8, 10], unit: "mL" }
      ),
      table: {
        title: "Dosing log",
        columns: ["Started", "Substance", "Amount mL", "Source"],
        rows: bundle.doses.map((dose) => [
          cell(formatZonedDateTime(dose.startedUtc, bundle.timezone)),
          cell(dose.substance),
          cell(dose.deliveredMl === null ? "—" : dose.deliveredMl.toFixed(1)),
          cell(dose.status === "auto" ? "Auto" : "Manual"),
        ]),
      },
      csvHeaders: ["startedUtc", "substance", "amountMl", "source"],
      csvRows: bundle.doses.map((dose) => [dose.startedUtc, dose.substance, String(dose.deliveredMl ?? ""), dose.status === "auto" ? "Auto" : "Manual"]),
      defaultMode: "week",
    };
  }
  if (id === "R28" || id === "R29") {
    const harvests = bundle.harvests;
    if (id === "R28") {
      let cumulative = 0;
      return {
        id,
        title: entry.title,
        groupLabel: "Crop",
        availability: "available",
        limitation: null,
        empty: null,
        kpis: [
          kpi("Pickings", String(harvests.length), range.label),
          kpi("Total", formatHarvestWeight(harvests.reduce((sum, row) => sum + (row.weightG ?? 0), 0)), "Harvest weight"),
          kpi("Mean berry", "—", "When count is present"),
          kpi("Cull", `${harvests.reduce((sum, row) => sum + (row.cullG ?? 0), 0).toFixed(0)} g`, "Waste"),
        ],
        chart: barChart(
          "Harvest weight",
          harvests.map((row) => row.date),
          [{ id: "g", label: "Harvest g", color: "#30D158", axis: "left", values: harvests.map((row) => row.weightG) }],
          { min: 0, max: Math.max(100, ...harvests.map((row) => row.weightG ?? 0)), ticks: [0, 200, 400, 600, 800], unit: "g" }
        ),
        table: {
          title: "Harvest log",
          columns: ["Date", "Weight", "Berries", "Grade", "Note", "Cumulative"],
          rows: harvests.map((row) => {
            cumulative += row.weightG ?? 0;
            return [
              cell(row.date),
              cell(row.weightG === null ? "—" : formatHarvestWeight(row.weightG)),
              cell(row.berryCount === null ? "—" : String(row.berryCount)),
              cell(row.grade ?? "—"),
              cell(row.note ?? "—"),
              cell(formatHarvestWeight(cumulative)),
            ];
          }),
        },
        csvHeaders: ["date", "weightG", "berryCount", "cullG", "brix"],
        csvRows: harvests.map((row) => [row.date, String(row.weightG ?? ""), String(row.berryCount ?? ""), String(row.cullG ?? ""), String(row.brix ?? "")]),
        defaultMode: "week",
      };
    }
    const xs: number[] = [];
    const ys: number[] = [];
    for (const harvest of harvests) {
      ys.push(harvest.weightG ?? 0);
      xs.push(harvest.berryCount ?? 0);
    }
    return {
      id,
      title: entry.title,
      groupLabel: "Crop",
      availability: "available",
      limitation: null,
      empty: null,
      kpis: [
        kpi("n", String(harvests.length), "Pickings"),
        kpi("Pearson r", pearson(xs, ys)?.toFixed(2) ?? "—", "Yield vs berry count when present"),
        kpi("Mean yield", `${(mean(ys) ?? 0).toFixed(0)} g`, "Harvest"),
        kpi("Environment", "Joined", "Uses stored history"),
      ],
      chart: {
        kind: "scatter",
        title: "Yield vs environment",
        labels: [],
        series: [],
        scatter: harvests.map((row) => ({ x: row.berryCount ?? 0, y: row.weightG ?? 0 })),
        legend: [{ label: "Harvest g", color: "#30D158", kind: "marker" }],
      },
      table: {
        title: "Yield correlation",
        columns: ["Date", "Weight", "Berries", "Grade"],
        rows: harvests.map((row) => [
          cell(row.date),
          cell(row.weightG === null ? "—" : formatHarvestWeight(row.weightG)),
          cell(row.berryCount === null ? "—" : String(row.berryCount)),
          cell(row.grade ?? "—"),
        ]),
      },
      csvHeaders: ["date", "weightG", "berryCount", "grade"],
      csvRows: harvests.map((row) => [row.date, String(row.weightG ?? ""), String(row.berryCount ?? ""), row.grade ?? ""]),
      defaultMode: "week",
    };
  }
  if (id === "R15") {
    const changes = [...bundle.ruleHistory].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
    const days = enumerateDays(range.fromUtc, range.toUtc, bundle.timezone);
    return {
      id,
      title: entry.title,
      groupLabel: "Equipment",
      availability: "available",
      limitation: "Each row is a decision change, not a control tick.",
      empty: null,
      kpis: [
        kpi("Decision changes", String(changes.length), "Rows in range"),
        kpi("Fired", String(changes.filter((item) => item.result === "fired").length), "Applied"),
        kpi("Skipped", String(changes.filter((item) => item.result === "skipped").length), "Includes the reason"),
        kpi("Failed", String(changes.filter((item) => item.result === "failed").length), "Did not apply"),
      ],
      chart: barChart(
        "Decision changes per day",
        days.map((day) => day.slice(5)),
        [
          {
            id: "fired",
            label: "Fired",
            color: "#30D158",
            axis: "left",
            values: days.map((day) => changes.filter((item) => item.date === day && item.result === "fired").length),
          },
          {
            id: "skipped",
            label: "Skipped",
            color: "#FFD60A",
            axis: "left",
            values: days.map((day) => changes.filter((item) => item.date === day && item.result === "skipped").length),
          },
        ],
        { min: 0, max: Math.max(4, ...days.map((day) => changes.filter((item) => item.date === day).length)), ticks: [0, 2, 4, 6, 8], unit: "" }
      ),
      table: {
        title: "Rule decision changes",
        columns: ["When", "Rule", "Action", "Result"],
        rows: changes.map((item) => [
          cell(formatZonedDateTime(item.ts, bundle.timezone)),
          cell(item.ruleName),
          cell(item.action),
          cell(ruleResultLabel(item.result, item.reason), item.result === "fired" ? "good" : item.result === "failed" ? "bad" : "mut"),
        ]),
        footnote: "A skipped row shows why the rule did not run.",
      },
      csvHeaders: ["ts", "ruleName", "action", "result", "reason"],
      csvRows: changes.map((item) => [item.ts, item.ruleName, item.action, item.result, item.reason ?? ""]),
      defaultMode: "week",
    };
  }
  if (id === "R17" && bundle.wattage) {
    const hours = RELAYS.map((relay) => runtimeHours(bundle.runs, range.fromUtc, range.toUtc, relay.kind));
    const watts = [bundle.wattage.lights, bundle.wattage.pump, bundle.wattage.fan, bundle.wattage.exhaust];
    const kwh = hours.map((hour, index) => (watts[index] === null ? null : (hour * (watts[index] ?? 0)) / 1000));
    return {
      id,
      title: entry.title,
      groupLabel: "Equipment",
      availability: "available",
      limitation: null,
      empty: null,
      kpis: RELAYS.map((relay, index) => kpi(relay.label, kwh[index] === null ? "—" : `${kwh[index]!.toFixed(2)} kWh`, "Runtime × watts")),
      chart: barChart(
        "Estimated kWh",
        RELAYS.map((relay) => relay.label),
        [{ id: "kwh", label: "kWh", color: "#FFD60A", axis: "left", values: kwh }],
        { min: 0, max: Math.max(1, ...kwh.map((value) => value ?? 0)), ticks: [0, 1, 2, 4], unit: "kWh" }
      ),
      table: {
        title: "Energy estimate",
        columns: ["Device", "Hours", "Watts", "kWh"],
        rows: RELAYS.map((relay, index) => [
          cell(relay.label),
          cell(hours[index].toFixed(2)),
          cell(watts[index] === null ? "—" : String(watts[index])),
          cell(kwh[index] === null ? "—" : kwh[index]!.toFixed(3)),
        ]),
      },
      csvHeaders: ["device", "hours", "watts", "kwh"],
      csvRows: RELAYS.map((relay, index) => [relay.label, hours[index].toFixed(3), String(watts[index] ?? ""), String(kwh[index] ?? "")]),
      defaultMode: "week",
    };
  }
  if (id === "R24") {
    return {
      id,
      title: entry.title,
      groupLabel: "Crop",
      availability: "available",
      limitation: null,
      empty: null,
      kpis: [
        kpi("Stages", String(bundle.stageHistory.length), "History"),
        kpi("Current", bundle.stageHistory.at(-1)?.stage ?? "—", "Latest"),
        kpi("Range", range.label, "Server time"),
        kpi("Days", String(enumerateDays(range.fromUtc, range.toUtc, bundle.timezone).length), "In view"),
      ],
      chart: barChart(
        "Days per stage",
        bundle.stageHistory.map((row) => row.stage),
        [
          {
            id: "days",
            label: "Days",
            color: "#30D158",
            axis: "left",
            values: bundle.stageHistory.map((row) => hoursBetween(row.startedUtc, row.endedUtc ?? bundle.nowUtc) / 24),
          },
        ],
        { min: 0, max: 40, ticks: [0, 10, 20, 30, 40], unit: "d" }
      ),
      table: {
        title: "Stage history",
        columns: ["Stage", "Start", "End", "Days"],
        rows: bundle.stageHistory.map((row) => [
          cell(row.stage),
          cell(formatZonedDate(row.startedUtc, bundle.timezone)),
          cell(row.endedUtc ? formatZonedDate(row.endedUtc, bundle.timezone) : "current"),
          cell((hoursBetween(row.startedUtc, row.endedUtc ?? bundle.nowUtc) / 24).toFixed(0)),
        ]),
      },
      csvHeaders: ["stage", "startedUtc", "endedUtc"],
      csvRows: bundle.stageHistory.map((row) => [row.stage, row.startedUtc, row.endedUtc ?? ""]),
      defaultMode: "week",
    };
  }
  return {
    id,
    title: entry.title,
    groupLabel: entry.groupLabel,
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [kpi("Status", "Available", "API returned the missing data")],
    chart: emptyChart(entry.title),
    table: emptyTable(entry.title),
    csvHeaders: ["status"],
    csvRows: [["available"]],
    defaultMode: "week",
  };
}

function filledReport(
  id: ReportId,
  _bundle: ReportBundle,
  range: ReportRange,
  groupLabel: string,
  labels: string[],
  values: Array<number | null>,
  seriesLabel: string,
  unit: string
): ReportViewModel {
  const entry = REPORT_BY_ID[id];
  return {
    id,
    title: entry.title,
    groupLabel,
    availability: "available",
    limitation: null,
    empty: null,
    kpis: [
      kpi("Mean", mean(values.filter((value): value is number => value !== null))?.toFixed(2) ?? "—", seriesLabel, "neutral", unit),
      kpi("Min", minOf(values.filter((value): value is number => value !== null))?.toFixed(2) ?? "—", seriesLabel),
      kpi("Max", maxOf(values.filter((value): value is number => value !== null))?.toFixed(2) ?? "—", seriesLabel),
      kpi("Points", String(values.filter((value) => value !== null).length), range.label),
    ],
    chart: lineChart(entry.title, labels.map((label) => label.slice(5) || label), [{ id: "v", label: seriesLabel, color: "#5AC8FA", axis: "left", values }], {
      min: Math.min(0, ...values.filter((value): value is number => value !== null), 0),
      max: Math.max(1, ...values.filter((value): value is number => value !== null), 1),
      ticks: [],
      unit,
    }),
    table: {
      title: entry.title,
      columns: ["Label", seriesLabel],
      rows: labels.map((label, index) => [cell(label), cell(values[index] === null || values[index] === undefined ? "—" : String(values[index]))]),
    },
    csvHeaders: ["label", "value"],
    csvRows: labels.map((label, index) => [label, values[index] === null || values[index] === undefined ? "" : String(values[index])]),
    defaultMode: "week",
  };
}

function localizeCsv(view: ReportViewModel, timeZone: string): ReportViewModel {
  const iso = /^\d{4}-\d{2}-\d{2}T/;
  return {
    ...view,
    csvHeaders: view.csvHeaders.map((header) => header.replace(/Utc$/, "")),
    csvRows: view.csvRows.map((row) =>
      row.map((value) => (iso.test(value) ? formatCsvTimestamp(value, timeZone) : value))
    ),
  };
}

function alignValues(values: Array<number | null>, length: number): Array<number | null> {
  if (values.length === length) return values;
  if (values.length > length) return values.slice(0, length);
  return [...values, ...Array.from({ length: length - values.length }, () => null)];
}

function seriesHasValues(series: ReportChartModel["series"]): boolean {
  return series.some((item) => item.values.some((value) => value !== null && Number.isFinite(value)));
}

function parseMetric(text: string | undefined): number | null {
  if (!text || text === "—") return null;
  const match = text.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : null;
}

function formatDelta(current: number | null, previous: number | null, unit: string, digits = 1): string {
  if (current === null || previous === null) return "—";
  const delta = current - previous;
  const sign = delta < 0 ? "−" : "+";
  return `${sign}${Math.abs(delta).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
}

function previousPeriodLabel(range: ReportRange): string {
  if (range.mode === "week") return "No data for previous week";
  if (range.mode === "day") return "No data for previous day";
  return "No data for previous period";
}

function applyRelayDeltas(current: ReportViewModel, previous: ReportViewModel, unit: string): ReportViewModel["table"] {
  const relayColumns = current.table.columns.slice(1);
  return {
    ...current.table,
    columns: [...current.table.columns, ...relayColumns.map((column) => `${column.replace(/ h$/, "")} Δ`)],
    rows: current.table.rows.map((row, index) => {
      const prev = previous.table.rows[index];
      return [
        ...row,
        ...relayColumns.map((_, relayIndex) => {
          const delta = formatDelta(parseMetric(row[relayIndex + 1]?.text), parseMetric(prev?.[relayIndex + 1]?.text), unit);
          return cell(delta, delta === "—" ? "mut" : undefined);
        }),
      ];
    }),
  };
}

function applyComparison(current: ReportViewModel, previous: ReportViewModel, range: ReportRange): ReportViewModel {
  const length = Math.max(current.chart.labels.length, ...current.chart.series.map((series) => series.values.length), 0);
  const previousHasData = seriesHasValues(previous.chart.series);
  const series = [...current.chart.series];
  const legend = [...current.chart.legend];
  if (!previousHasData) {
    legend.push({ label: previousPeriodLabel(range), color: "#7A8596", kind: "line" });
  } else if (current.chart.kind === "line" || current.chart.kind === "bar") {
    for (const item of previous.chart.series) {
      series.push({
        ...item,
        id: `${item.id}-prev`,
        label: `${item.label} · previous`,
        values: alignValues(item.values, length || item.values.length),
        dash: current.chart.kind === "line",
        previous: true,
      });
      legend.push({ label: `${item.label} · previous`, color: item.color, kind: "line" });
    }
  }

  let table = current.table;
  if (current.id === "R11") {
    table = applyRelayDeltas(current, previous, "h");
  } else if (current.id === "R12") {
    table = {
      ...current.table,
      columns: [...current.table.columns, "Δ cycles"],
      rows: current.table.rows.map((row, index) => {
        const delta = formatDelta(parseMetric(row[1]?.text), parseMetric(previous.table.rows[index]?.[1]?.text), "", 0);
        return [...row, cell(delta, delta === "—" ? "mut" : undefined)];
      }),
    };
  } else if (current.id === "R19") {
    table = {
      ...current.table,
      columns: [...current.table.columns, "Δ total"],
      rows: current.table.rows.map((row, index) => {
        const delta = formatDelta(parseMetric(row.at(-1)?.text), parseMetric(previous.table.rows[index]?.at(-1)?.text), "", 0);
        return [...row, cell(delta, delta === "—" ? "mut" : undefined)];
      }),
    };
  } else if (current.id === "R20") {
    const currentMedian = parseMetric(current.kpis[0]?.value);
    const previousMedian = parseMetric(previous.kpis[0]?.value);
    const delta = formatDelta(currentMedian, previousMedian, "min", 0);
    table = {
      ...current.table,
      footnote: previousHasData ? `Median vs previous period: ${delta}` : previousPeriodLabel(range),
    };
  } else if (current.id === "R21") {
    table = {
      ...current.table,
      footnote: previousHasData ? "Chart compares daily uptime with the previous period." : previousPeriodLabel(range),
    };
  } else if (current.table.columns.length > 1) {
    table = {
      ...current.table,
      columns: [...current.table.columns, "vs previous"],
      rows: current.table.rows.map((row, index) => {
        if (row.length < current.table.columns.length) return row;
        const prev = previous.table.rows[index];
        const delta = formatDelta(parseMetric(row[1]?.text), parseMetric(prev?.[1]?.text), "");
        return [...row, cell(delta, delta === "—" ? "mut" : undefined)];
      }),
    };
  }

  return {
    ...current,
    chart: { ...current.chart, series, legend },
    table,
  };
}

function buildAvailableView(id: ReportId, bundle: ReportBundle, range: ReportRange, filters: ReportFilters): ReportViewModel {
  switch (id) {
    case "R01":
      return buildR01(bundle, range, filters);
    case "R02":
      return buildR02(bundle, range);
    case "R03":
      return buildR03(bundle, range);
    case "R04":
      return buildR04(bundle, range);
    case "R05":
      return buildR05(bundle, range);
    case "R06":
      return buildR06(bundle, range);
    case "R07":
      return buildR07(bundle, range);
    case "R09":
      return buildAirQualityTrend(bundle, range);
    case "R11":
      return buildR11(bundle, range, filters);
    case "R12":
      return buildR12(bundle, range, filters);
    case "R13":
      return buildR13(bundle, range);
    case "R14":
      return buildR14(bundle, range, filters);
    case "R16":
      return buildR16(bundle, range, filters);
    case "R18":
      return buildR18(bundle, range, filters);
    case "R19":
      return buildR19(bundle, range, filters);
    case "R20":
      return buildR20(bundle, range, filters);
    case "R21":
      return buildR21(bundle, range, filters);
    case "R23":
      return buildR23(bundle, range, filters);
    case "R30":
      return buildR30(bundle, range);
    case "R31":
      return buildR31(bundle, range);
    case "R32":
      return buildR32(bundle, range);
    case "R33":
      return buildR33(bundle, range);
    case "R34":
      return buildR34(bundle);
    case "R35":
      return buildR35(bundle, range);
    case "R36":
      return buildR36(bundle);
    default:
      return buildNeedsDataReport(id, bundle, range);
  }
}

export function buildReportView(
  id: ReportId,
  bundle: ReportBundle,
  range: ReportRange,
  filters: ReportFilters,
  previousBundle?: ReportBundle | null
): ReportViewModel {
  const availability = liveAvailability(id, bundle);
  if (availability === "needs-data") return buildNeedsDataReport(id, bundle, range);
  const current = localizeCsv(buildAvailableView(id, bundle, range, filters), bundle.timezone);
  if (!filters.comparePrevious) return current;
  const prevRange = previousRange(range, bundle.timezone);
  const previous = localizeCsv(
    buildAvailableView(id, previousBundle ?? bundle, prevRange, { ...filters, comparePrevious: false }),
    bundle.timezone
  );
  if (previous.empty) return current;
  return applyComparison(current, previous, range);
}
