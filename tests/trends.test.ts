import { describe, expect, it } from "vitest";
import {
  alertsInRange,
  buildTrendsCsv,
  computeSeriesStats,
  previousWindow,
  rangeWindow,
  seriesFromHistory,
  TREND_METRICS,
} from "../src/utils/trends";
import { cellsFromDashboardDays, isPhFault } from "../src/utils/homeMetrics";

describe("trends helpers", () => {
  it("keeps the humidity axis at 10–90", () => {
    expect(TREND_METRICS.humidity.minY).toBe(10);
    expect(TREND_METRICS.humidity.maxY).toBe(90);
  });

  it("converts stored °C history to °F", () => {
    const series = seriesFromHistory(
      [{ timestampUtc: "2026-12-31T16:00:00Z", average: 24.777777 }],
      true
    );
    expect(series[0]?.value).toBeCloseTo(76.6, 1);
  });

  it("computes min/avg/max/time-in-range from recorded points", () => {
    const stats = computeSeriesStats(
      [
        { t: 1, value: 40 },
        { t: 2, value: 60 },
        { t: 3, value: 80 },
      ],
      50,
      70
    );
    expect(stats.min).toBe(40);
    expect(stats.max).toBe(80);
    expect(stats.avg).toBe(60);
    expect(stats.inRangePct).toBeCloseTo(33.333, 2);
  });

  it("uses server time for the selected window", () => {
    const now = new Date("2026-12-31T22:05:00Z");
    const window = rangeWindow("24h", now);
    expect(window.to.toISOString()).toBe(now.toISOString());
    expect(window.from.toISOString()).toBe("2026-12-30T22:05:00.000Z");
    const prev = previousWindow(window.from, window.to);
    expect(prev.to.toISOString()).toBe(window.from.toISOString());
  });

  it("exports recorded values as CSV", () => {
    const csv = buildTrendsCsv([
      {
        label: "Humidity",
        unit: "%",
        series: [{ t: Date.parse("2026-12-31T16:00:00Z"), value: 28 }],
      },
    ]);
    expect(csv).toContain("timestampUtc,Humidity (%)");
    expect(csv).toContain("2026-12-31T16:00:00.000Z,28");
  });

  it("filters alarms to the selected range", () => {
    const from = new Date("2026-12-31T00:00:00Z");
    const to = new Date("2026-12-31T23:00:00Z");
    const list = alertsInRange(
      [
        {
          id: "1",
          severity: "critical",
          message: "Humidity critical low",
          createdAtUtc: "2026-12-31T13:05:00Z",
        },
        {
          id: "2",
          severity: "warning",
          message: "Old",
          createdAtUtc: "2026-12-20T13:05:00Z",
          clearedAtUtc: "2026-12-20T14:00:00Z",
        },
      ],
      from,
      to
    );
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe("1");
  });
});

describe("home metric helpers", () => {
  it("marks pH as fault when there is no valid reading", () => {
    expect(isPhFault({ installed: true, value: null })).toBe(true);
    expect(isPhFault({ installed: true, value: 5.8 })).toBe(false);
    expect(isPhFault({ installed: false, value: null })).toBe(false);
  });

  it("maps dashboard day status onto 14 cells", () => {
    const cells = cellsFromDashboardDays(
      [
        { date: "2026-12-30", status: "ok" },
        { date: "2026-12-31", status: "critical" },
      ],
      "2026-12-31"
    );
    expect(cells).toHaveLength(14);
    expect(cells[13]?.tone).toBe("crit");
    expect(cells[13]?.today).toBe(true);
    expect(cells[12]?.tone).toBe("ok");
  });
});
