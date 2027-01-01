import { describe, expect, it } from "vitest";
import { AVAILABLE_REPORT_IDS, NEEDS_DATA_REPORT_IDS, REPORT_CATALOG, REPORT_GROUPS } from "../src/reports/catalog";
import { phaseOf } from "../src/reports/compute";
import { buildReportView, liveAvailability } from "../src/reports/definitions";
import { phDisplay, sanitizeUserText, toCsv } from "../src/reports/display";
import { reportSupports } from "../src/reports/filters";
import { buildReportFixtureBundle } from "../src/reports/fixtures";
import { buildRange, canShiftForward, clampRangeToNow, formatCsvTimestamp, formatZonedHour } from "../src/reports/time";
import { withTimeout } from "../src/reports/loadTimeout";
import { emptyBundle } from "../src/reports/reportsClient";
import { groupedBarLayout, lastGroupRight } from "../src/reports/barLayout";
import { downsampleAligned, downsampleMinMax } from "../src/reports/downsample";
import { ReportFilters } from "../src/reports/types";
import { formatClock } from "../src/utils/format";

const filters: ReportFilters = {
  phase: "all",
  metrics: ["temperature", "humidity", "vpd"],
  comparePrevious: false,
  relays: ["lights", "pump", "fan", "exhaust"],
  severities: [],
  categories: [],
  devices: [],
};

describe("reports catalog", () => {
  it("lists all 36 reports in the mockup groups", () => {
    expect(REPORT_CATALOG).toHaveLength(36);
    expect(REPORT_GROUPS.map((group) => group.label)).toEqual([
      "Environment",
      "Light",
      "Air quality",
      "Equipment",
      "Platform",
      "Alarms",
      "Devices",
      "Crop",
      "Risk",
      "Maintenance",
    ]);
    expect(AVAILABLE_REPORT_IDS).toHaveLength(25);
    expect(NEEDS_DATA_REPORT_IDS).toEqual(["R08", "R10", "R15", "R17", "R22", "R24", "R25", "R26", "R27", "R28", "R29"]);
  });
});

describe("report viewer models", () => {
  const bundle = buildReportFixtureBundle();
  const day = buildRange("day", "2026-12-30T22:05:00.000Z", "America/Chicago");
  const week = buildRange("week", "2026-12-30T22:05:00.000Z", "America/Chicago");

  it("keeps day, week, and month presets from starting in the future at the UTC date edge", () => {
    const now = "2027-01-01T00:11:00.000Z"; // 2026-12-31 18:11 America/Chicago
    const dayRange = clampRangeToNow(buildRange("day", now, "America/Chicago"), now, "America/Chicago");
    const weekRange = clampRangeToNow(buildRange("week", now, "America/Chicago"), now, "America/Chicago");
    const monthRange = clampRangeToNow(buildRange("month", now, "America/Chicago"), now, "America/Chicago");
    for (const range of [dayRange, weekRange, monthRange]) {
      expect(new Date(range.fromUtc).getTime()).toBeLessThanOrEqual(new Date(now).getTime());
      expect(new Date(range.toUtc).getTime()).toBeLessThanOrEqual(new Date(now).getTime());
    }
    expect(dayRange.fromUtc).toBe("2026-12-31T06:00:00.000Z");
    expect(weekRange.fromUtc).toBe("2026-12-25T06:00:00.000Z");
    expect(weekRange.label).toContain("Dec 31, 2026");
    expect(monthRange.fromUtc).toBe("2026-12-01T06:00:00.000Z");
    expect(canShiftForward(now, "week", now, "America/Chicago")).toBe(false);
    expect(canShiftForward(now, "day", now, "America/Chicago")).toBe(false);
  });

  it("uses midnight server-zone day bounds, not a 6 AM photoperiod", () => {
    expect(day.fromUtc).toBe("2026-12-30T06:00:00.000Z");
    expect(day.toUtc).toBe("2026-12-31T06:00:00.000Z");
    expect(week.fromUtc).toBe("2026-12-24T06:00:00.000Z");
    expect(week.toUtc).toBe("2026-12-31T06:00:00.000Z");
  });

  it("formats report clocks in the server zone even when the process is UTC", () => {
    expect(formatClock(new Date("2026-12-31T22:05:00Z"), false, "America/Chicago")).toBe("4:05 PM");
    expect(formatZonedHour("2026-12-30T22:00:00.000Z", "America/Chicago")).toBe("4:00 PM");
    expect(formatCsvTimestamp("2026-12-30T22:05:00.000Z", "America/Chicago")).toMatch(/2026-12-30T16:05:00-06:00/);
  });

  it("builds R01 from fixture history and shows pH as Fault", () => {
    const view = buildReportView("R01", bundle, day, filters);
    expect(view.empty).toBeNull();
    expect(view.kpis).toHaveLength(4);
    expect(view.chart.rightAxis?.min).toBe(10);
    expect(view.chart.rightAxis?.max).toBe(90);
    expect(view.table.rows.at(-1)?.[2]?.text).toMatch(/Fault/);
    expect(view.csvRows.length).toBeGreaterThan(0);
    expect(view.kpis[0].unit).toBe("°F");
    expect(view.csvRows[0][0]).toMatch(/-06:00$/);
  });

  it("computes R01 humidity-in-range and day/night rows from lights history", () => {
    const view = buildReportView("R01", bundle, day, filters);
    const humidity = view.kpis.find((item) => item.label === "Humidity in range");
    expect(humidity?.value).not.toBe("—");
    expect(Number(humidity?.value)).toBeGreaterThan(0);
    const dayRow = view.table.rows[0];
    const nightRow = view.table.rows[1];
    expect(dayRow[0].text).toBe("Day · lights on");
    expect(nightRow[0].text).toBe("Night · lights off");
    expect(Number(dayRow[1].text)).toBeGreaterThan(0);
    expect(Number(nightRow[1].text)).toBeGreaterThan(0);
    expect(phaseOf("2026-12-30T18:00:00.000Z", bundle.runs, bundle.timezone)).toBe("day");
    expect(phaseOf("2026-12-30T08:00:00.000Z", bundle.runs, bundle.timezone)).toBe("night");
  });

  it("builds two more available reports from fixture data", () => {
    const runtime = buildReportView("R11", bundle, week, filters);
    const alarms = buildReportView("R18", bundle, week, filters);
    expect(runtime.table.rows.length).toBeGreaterThan(0);
    expect(alarms.table.rows.length).toBeGreaterThan(0);
    expect(runtime.csvHeaders[0]).toBe("day");
    expect(runtime.chart.kind).toBe("bar");
    expect(runtime.chart.series).toHaveLength(4);
    expect(runtime.chart.series.every((series) => series.values.length === runtime.chart.labels.length)).toBe(true);
  });

  it("offers equipment filters for R11 and alarm filters for R18", () => {
    expect(reportSupports("R11", "relays")).toBe(true);
    expect(reportSupports("R11", "metrics")).toBe(false);
    expect(reportSupports("R18", "severity")).toBe(true);
    expect(reportSupports("R18", "category")).toBe(true);
    expect(reportSupports("R21", "devices")).toBe(true);
    expect(reportSupports("R08", "compare")).toBe(false);
    const lightsOnly = buildReportView("R11", bundle, week, { ...filters, relays: ["lights"] });
    expect(lightsOnly.chart.series).toHaveLength(1);
    expect(lightsOnly.chart.series[0].id).toBe("lights");
  });

  it("renders a previous-period comparison when the toggle is on", () => {
    const compared = buildReportView("R01", bundle, day, { ...filters, comparePrevious: true });
    expect(compared.chart.series.some((series) => series.dash && series.label.includes("previous"))).toBe(true);
    expect(compared.table.columns.at(-1)).toBe("vs previous");
    const runtime = buildReportView("R11", bundle, week, { ...filters, comparePrevious: true });
    expect(runtime.chart.series.some((series) => series.id.endsWith("-prev") && series.previous)).toBe(true);
    expect(runtime.table.columns).toEqual(expect.arrayContaining(["Lights Δ", "Pump Δ", "Fan Δ", "Exhaust Δ"]));
    expect(runtime.table.rows[0].slice(-4).every((item) => /h$/.test(item.text))).toBe(true);
    expect(runtime.table.rows.at(-1)?.at(-4)?.text).toMatch(/h$/);
  });

  it("says when the previous period has no data instead of listing empty series", () => {
    const emptyPrev = { ...bundle, runs: bundle.runs.filter((run) => run.onFromUtc >= "2026-12-24T06:00:00.000Z") };
    const runtime = buildReportView("R11", emptyPrev, week, { ...filters, comparePrevious: true });
    expect(runtime.chart.series.some((series) => series.id.endsWith("-prev"))).toBe(false);
    expect(runtime.chart.legend.some((item) => item.label === "No data for previous week")).toBe(true);
    expect(runtime.table.rows.every((row) => row.slice(-4).every((item) => item.text === "—"))).toBe(true);
  });

  it("keeps grouped bar groups inside the plot after half-group padding", () => {
    const layout = groupedBarLayout(48, 800, 7, 8);
    expect(layout.groupLeft(0)).toBeGreaterThan(48);
    expect(lastGroupRight(layout, 7)).toBeLessThan(48 + 800);
    expect(layout.groupCenter(6)).toBeLessThan(48 + 800);
  });

  it("uses signed compare deltas on the other grouped reports", () => {
    const cycles = buildReportView("R12", bundle, week, { ...filters, comparePrevious: true });
    const categories = buildReportView("R19", bundle, week, { ...filters, comparePrevious: true });
    const ack = buildReportView("R20", bundle, week, { ...filters, comparePrevious: true });
    const uptime = buildReportView("R21", bundle, week, { ...filters, comparePrevious: true });
    expect(cycles.table.columns.at(-1)).toBe("Δ cycles");
    expect(categories.table.columns.at(-1)).toBe("Δ total");
    expect(ack.table.footnote).toMatch(/previous/i);
    expect(uptime.chart.series.some((series) => series.dash && series.label.includes("previous"))).toBe(true);
  });

  it("opens needs-data reports to the catalog missing reason", () => {
    const view = buildReportView("R08", bundle, week, filters);
    expect(view.availability).toBe("needs-data");
    expect(view.empty?.missing).toBe("PPFD sensor not installed");
    expect(view.empty?.willShow).toMatch(/DLI/);
    expect(liveAvailability("R08", bundle)).toBe("needs-data");
  });

  it("fills a needs-data report when the API later returns that data", () => {
    const filled = {
      ...bundle,
      history: {
        ...bundle.history,
        ppfd: {
          metric: "ppfd",
          bucket: "hour",
          sensorInstalled: true,
          points: [{ timestampUtc: "2026-12-30T18:00:00.000Z", value: 320, min: 320, max: 320, average: 320, sampleCount: 12 }],
          timeInTargetHours: null,
          totalHours: null,
        },
      },
      metrics: bundle.metrics.map((item) => (item.metric === "ppfd" ? { ...item, installed: true, state: "ok" } : item)),
    };
    expect(liveAvailability("R08", filled)).toBe("available");
    expect(buildReportView("R08", filled, week, filters).empty).toBeNull();
  });

  it("renders R04 cells for hours that have readings and leaves the rest blank", () => {
    const sparse = {
      ...bundle,
      history: {
        ...bundle.history,
        temperature: {
          ...bundle.history.temperature!,
          points: [
            { timestampUtc: "2026-12-30T18:00:00.000Z", value: 22.2, min: 22.2, max: 22.2, average: 22.2, sampleCount: 12 },
          ],
        },
      },
    };
    const view = buildReportView("R04", sparse, week, filters);
    expect(view.empty).toBeNull();
    const filled = view.chart.heat?.cells.filter((cell) => cell.value !== null) ?? [];
    const blank = view.chart.heat?.cells.filter((cell) => cell.value === null) ?? [];
    expect(filled.length).toBe(1);
    expect(blank.length).toBeGreaterThan(0);
    expect(view.kpis[0].value).not.toBe("—");
  });

  it("caps R04 coverage at 100 when the current hour is still in progress", () => {
    const now = "2027-01-01T00:16:00.000Z";
    const range = {
      mode: "week" as const,
      fromUtc: "2026-12-25T06:00:00.000Z",
      toUtc: now,
      label: "Dec 25, 2026 – Dec 31, 2026 · week",
    };
    const points = [];
    for (let t = Date.parse(range.fromUtc); t <= Date.parse("2027-01-01T00:00:00.000Z"); t += 3_600_000) {
      const timestampUtc = new Date(t).toISOString();
      points.push({ timestampUtc, value: 22.2, min: 22.2, max: 22.2, average: 22.2, sampleCount: 12 });
      points.push({ timestampUtc, value: 22.4, min: 22.4, max: 22.4, average: 22.4, sampleCount: 4 });
    }
    const live = {
      ...emptyBundle(now, "America/Chicago"),
      history: {
        temperature: {
          metric: "temperature",
          bucket: "hour",
          sensorInstalled: true,
          points,
          timeInTargetHours: null,
          totalHours: null,
        },
      },
    };
    const view = buildReportView("R04", live, range, filters);
    const coverage = view.kpis.find((item) => item.label === "Coverage");
    expect(coverage?.value).toBe("100 %");
    expect(Number.parseFloat(coverage?.value ?? "")).toBeLessThanOrEqual(100);
  });

  it("shows the R04 empty state only when the range has no temperature readings", () => {
    const empty = buildReportView("R04", emptyBundle("2026-12-30T22:05:00.000Z"), week, filters);
    expect(empty.empty?.heading).toMatch(/No temperature history/);
  });

  it("scores a week of hourly readings near 72 °F as mostly in range for day and night", () => {
    const live = emptyBundle("2027-01-01T00:16:00.000Z", "America/Chicago");
    const weekRange = buildRange("week", "2026-12-31T18:16:00.000Z", "America/Chicago");
    const points = [];
    for (let t = Date.parse("2026-12-25T06:00:00.000Z"); t < Date.parse("2027-01-01T00:16:00.000Z"); t += 3_600_000) {
      const timestampUtc = new Date(t).toISOString();
      points.push({ timestampUtc, value: 22.2, min: 22.2, max: 22.2, average: 22.2, sampleCount: 12 });
    }
    live.history.temperature = {
      metric: "temperature",
      bucket: "hour",
      sensorInstalled: true,
      points,
      timeInTargetHours: null,
      totalHours: null,
    };
    live.history.humidity = { ...live.history.temperature, metric: "humidity", points: points.map((point) => ({ ...point, value: 62, min: 62, max: 62, average: 62 })) };
    live.history.vpd = { ...live.history.temperature, metric: "vpd", points: points.map((point) => ({ ...point, value: 1, min: 1, max: 1, average: 1 })) };
    live.lightSchedule = { startMinutes: 6 * 60, durationHours: 16 };
    live.setpoints = [
      { metric: "air_temp_day_c", rangeLow: 20, rangeHigh: 24, applies: "day" },
      { metric: "air_temp_night_c", rangeLow: 18, rangeHigh: 24, applies: "night" },
      { metric: "rh_day_pct", rangeLow: 50, rangeHigh: 70, applies: "day" },
      { metric: "rh_night_pct", rangeLow: 50, rangeHigh: 75, applies: "night" },
      { metric: "vpd_day_kpa", rangeLow: 0.8, rangeHigh: 1.2, applies: "day" },
      { metric: "vpd_night_kpa", rangeLow: 0.6, rangeHigh: 1.2, applies: "night" },
    ];
    live.runs = [
      {
        actuatorId: "lights",
        actuatorKind: "lights",
        onFromUtc: "2026-12-31T12:00:00.000Z",
        toUtc: "2026-12-31T22:00:00.000Z",
      },
    ];
    const view = buildReportView("R03", live, weekRange, filters);
    for (const label of ["Day temp", "Night temp", "Day RH", "Night RH"]) {
      const kpi = view.kpis.find((item) => item.label === label);
      expect(Number.parseFloat(kpi?.value ?? "")).toBeGreaterThanOrEqual(90);
    }
    expect(view.table.rows.every((row) => row.slice(1, -1).every((cell) => cell.text !== "0"))).toBe(true);
  });

  it("shows an em dash when a scorecard day has no samples", () => {
    const live = emptyBundle("2026-12-31T18:00:00.000Z", "America/Chicago");
    live.lightSchedule = { startMinutes: 6 * 60, durationHours: 16 };
    live.setpoints = [{ metric: "temperature", rangeLow: 20, rangeHigh: 24, applies: "day" }];
    const view = buildReportView("R03", live, buildRange("week", "2026-12-31T18:00:00.000Z", "America/Chicago"), filters);
    expect(view.kpis[0]?.value).toBe("—");
    expect(view.table.rows[0]?.[1]?.text).toBe("—");
  });

  it("does not invent live values when the bundle is empty", () => {
    const view = buildReportView("R01", emptyBundle("2026-12-30T22:05:00.000Z"), day, filters);
    expect(view.kpis[0].value).toBe("—");
    expect(view.csvRows.every((row) => row[1] === "")).toBe(true);
  });
});

describe("report display rules", () => {
  it("shows Fault for pH with no valid reading and sanitizes banned words", () => {
    expect(phDisplay(null, true)).toBe("Fault");
    expect(phDisplay(null, false)).toBe("Not installed");
    const banned = ["T", "ent", " Sensor"].join("");
    expect(sanitizeUserText(banned)).toBe("garden Sensor");
  });

  it("exports CSV with escaped cells", () => {
    expect(toCsv(["a", "b"], [["1", "x,y"]])).toContain('"x,y"');
  });

  it("fills R10 from hourly air-quality history when mq135History is listed", () => {
    const live = buildReportFixtureBundle();
    live.reportSources = ["mq135History"];
    live.history.airQualityHourly = {
      metric: "airQuality",
      bucket: "hour",
      sensorInstalled: true,
      timeInTargetHours: null,
      totalHours: null,
      points: [
        { timestampUtc: "2026-12-30T18:00:00.000Z", value: null, min: 18, max: 26, average: 21, sampleCount: 12 },
      ],
    };
    expect(liveAvailability("R10", live)).toBe("available");
    const week = buildRange("week", "2026-12-30T22:05:00.000Z", "America/Chicago");
    const view = buildReportView("R10", live, week, filters);
    expect(view.availability).toBe("available");
    expect(view.kpis[0]?.value).not.toBe("—");
  });

  it("renders rule history as decision changes and shows a skipped reason", () => {
    const live = buildReportFixtureBundle();
    live.reportSources = ["ruleHistory"];
    live.ruleHistory = [
      {
        id: "4",
        ts: "2026-12-30T12:00:00.000Z",
        ruleId: "0f8c2a1e-6b44-4d2a-9c1f-2b7e0a91d123",
        ruleName: "Photoperiod",
        action: "on",
        result: "fired",
        reason: null,
        date: "2026-12-30",
        deviceKind: "Photoperiod",
        plannedOnSeconds: null,
      },
      {
        id: "5",
        ts: "2026-12-30T18:00:00.000Z",
        ruleId: "0f8c2a1e-6b44-4d2a-9c1f-2b7e0a91d123",
        ruleName: "Photoperiod",
        action: "on",
        result: "skipped",
        reason: "condition false",
        date: "2026-12-30",
        deviceKind: "Photoperiod",
        plannedOnSeconds: null,
      },
    ];
    const week = buildRange("week", "2026-12-30T22:05:00.000Z", "America/Chicago");
    const view = buildReportView("R15", live, week, filters);
    expect(view.table.rows.some((row) => row.some((item) => item.text.includes("Skipped: condition false")))).toBe(true);
    expect(view.limitation).toMatch(/decision change/);
  });

  it("shows No signal history for a board with no RSSI rows", () => {
    const live = buildReportFixtureBundle();
    live.reportSources = ["rssiHistory"];
    live.rssiHistory = [
      { nodeId: "climate-01", name: "Garden sensors", timestampUtc: "2026-12-30T18:00:00.000Z", dbm: -58 },
    ];
    const week = buildRange("week", "2026-12-30T22:05:00.000Z", "America/Chicago");
    const view = buildReportView("R22", live, week, filters);
    expect(view.availability).toBe("available");
    expect(view.table.rows.some((row) => row.some((item) => item.text === "No signal history"))).toBe(true);
  });

  it("shows dosing as manual only", () => {
    const live = buildReportFixtureBundle();
    live.reportSources = ["dosing"];
    live.doses = [
      {
        id: "1",
        startedUtc: "2026-12-30T15:00:00.000Z",
        substance: "phDown",
        requestedMl: 2.5,
        deliveredMl: 2.5,
        status: "manual",
        note: null,
      },
    ];
    const week = buildRange("week", "2026-12-30T22:05:00.000Z", "America/Chicago");
    const view = buildReportView("R27", live, week, filters);
    expect(view.kpis.map((item) => item.label)).toEqual(["Doses", "Manual", "Total mL", "Days"]);
    expect(view.table.rows[0]?.some((item) => item.text === "Manual")).toBe(true);
    expect(view.kpis.some((item) => item.label === "Completed" || item.label === "Aborted")).toBe(false);
  });
});

describe("report load timeout", () => {
  it("rejects a hung live load instead of waiting forever", async () => {
    const hung = new Promise(() => undefined);
    await expect(withTimeout(hung, 20, "Timed out loading live report data")).rejects.toThrow(/Timed out/);
  });
});

describe("chart downsampling", () => {
  it("keeps min and max spikes when there are more points than pixels", () => {
    const values = Array.from({ length: 100 }, (_, index) => (index === 40 ? 99 : index === 41 ? 1 : 10));
    const sampled = downsampleMinMax(values, 10);
    expect(sampled.length).toBeLessThan(values.length);
    expect(sampled).toContain(99);
    expect(sampled).toContain(1);
  });

  it("aligns multi-series downsampling to shared indices", () => {
    const a = Array.from({ length: 50 }, (_, index) => index);
    const b = Array.from({ length: 50 }, (_, index) => 50 - index);
    const sampled = downsampleAligned([a, b], 8);
    expect(sampled.xs.length).toBe(sampled.ys[0].length);
    expect(sampled.ys[0].length).toBe(sampled.ys[1].length);
    expect(sampled.xs.length).toBeLessThan(50);
  });
});
