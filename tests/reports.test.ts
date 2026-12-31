import { describe, expect, it } from "vitest";
import { AVAILABLE_REPORT_IDS, NEEDS_DATA_REPORT_IDS, REPORT_CATALOG, REPORT_GROUPS } from "../src/reports/catalog";
import { phaseOf } from "../src/reports/compute";
import { buildReportView, liveAvailability } from "../src/reports/definitions";
import { phDisplay, sanitizeUserText, toCsv } from "../src/reports/display";
import { reportSupports } from "../src/reports/filters";
import { buildReportFixtureBundle } from "../src/reports/fixtures";
import { buildRange, formatCsvTimestamp, formatZonedHour } from "../src/reports/time";
import { emptyBundle } from "../src/reports/reportsClient";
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
    expect(runtime.chart.series.some((series) => series.id.endsWith("-prev"))).toBe(true);
    expect(runtime.table.columns.at(-1)).toBe("vs previous");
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
