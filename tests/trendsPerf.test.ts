import { describe, expect, it } from "vitest";
import { nearestPoint, rangeWindow } from "../src/utils/trends";
import { trendsCacheKey, trendsWindowAnchorMs } from "../src/utils/trendsCache";
import { trendsChartPropsEqual } from "../src/components/TrendsChart";
import { AlertDto } from "../src/types/api";

describe("trends performance guards", () => {
  it("keeps the chart window stable across one-second clock ticks", () => {
    const first = new Date("2026-12-31T22:16:01.000Z");
    const later = new Date("2026-12-31T22:16:44.000Z");
    const anchoredFirst = new Date(trendsWindowAnchorMs(first));
    const anchoredLater = new Date(trendsWindowAnchorMs(later));
    expect(anchoredFirst.toISOString()).toBe(anchoredLater.toISOString());
    const a = rangeWindow("7d", anchoredFirst);
    const b = rangeWindow("7d", anchoredLater);
    expect(a.from.getTime()).toBe(b.from.getTime());
    expect(a.to.getTime()).toBe(b.to.getTime());
  });

  it("does not treat a clock-only parent update as a chart data change", () => {
    const series = [{ id: "humidity" as const, points: [{ t: 1, value: 50 }] }];
    const alerts: AlertDto[] = [];
    const lanes = [{ id: "act-pump", name: "Pumps", kind: "pump", runs: [] }];
    const band = { low: 50, high: 70 };
    const base = {
      from: new Date("2026-12-24T22:16:00.000Z"),
      to: new Date("2026-12-31T22:16:00.000Z"),
      series,
      humidityBand: band,
      alerts,
      lanes,
      compare: true,
      timeZone: "America/Chicago",
      resolution: "hourly" as const,
    };
    expect(
      trendsChartPropsEqual(base, {
        ...base,
        from: new Date(base.from.getTime()),
        to: new Date(base.to.getTime()),
      })
    ).toBe(true);
    expect(trendsChartPropsEqual(base, { ...base, series: [...series] })).toBe(false);
  });

  it("caches history by range, resolution, and compare so metric toggles reuse data", () => {
    const key = trendsCacheKey({
      range: "7d",
      resolution: "hourly",
      compare: true,
      customFrom: "",
      customTo: "",
      actuatorKey: "act-lights,act-pump,act-fan,act-exhaust",
    });
    expect(key).toBe("7d|hourly|1|||act-lights,act-pump,act-fan,act-exhaust");
    expect(
      trendsCacheKey({
        range: "7d",
        resolution: "hourly",
        compare: true,
        customFrom: "",
        customTo: "",
        actuatorKey: "act-lights,act-pump,act-fan,act-exhaust",
      })
    ).toBe(key);
  });

  it("finds the nearest hover sample without scanning every point", () => {
    const series = Array.from({ length: 1000 }, (_, i) => ({ t: i * 60_000, value: i }));
    expect(nearestPoint(series, 10 * 60_000 + 20_000)?.value).toBe(10);
    expect(nearestPoint(series, 10 * 60_000 + 40_000)?.value).toBe(11);
  });
});
