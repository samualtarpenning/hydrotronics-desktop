import { describe, expect, it } from "vitest";
import { AlertDto } from "../src/types/api";
import {
  clusterAlertsByBuckets,
  clusterAtTime,
  criticalGuideClusters,
  groupAlertNames,
  groupRepeatedAlerts,
} from "../src/utils/trendAlarms";
import { assignTrendAxes } from "../src/utils/trends";
import { relayDisplayName } from "../src/utils/actuators";

function faultFixture(count: number, fromMs: number, toMs: number): AlertDto[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `fault-${i}`,
    severity: i % 17 === 0 ? "critical" : "warning",
    title: i % 17 === 0 ? "VPD high" : "Temperature sensor fault",
    message: i % 17 === 0 ? "VPD high" : "Temperature sensor fault",
    createdAtUtc: new Date(fromMs + Math.round(((toMs - fromMs) * i) / Math.max(1, count - 1))).toISOString(),
  }));
}

describe("alarm bucketing", () => {
  const from = Date.parse("2026-12-24T23:58:00Z");
  const to = Date.parse("2026-12-31T23:58:00Z");

  it("clusters 200+ repeating alarms into at most one marker per pixel bucket", () => {
    const alerts = faultFixture(204, Date.parse("2026-12-30T19:13:00Z"), to);
    const clusters = clusterAlertsByBuckets(alerts, from, to, 640);
    expect(alerts.length).toBeGreaterThan(200);
    expect(clusters.length).toBeLessThanOrEqual(640);
    expect(clusters.length).toBeLessThan(alerts.length);
    expect(clusters.reduce((sum, cluster) => sum + cluster.count, 0)).toBe(204);
    expect(clusters.some((cluster) => cluster.count > 1)).toBe(true);
    expect(clusters.some((cluster) => cluster.severity === "critical")).toBe(true);
  });

  it("lists the alarms in a hovered bucket grouped by name", () => {
    const alerts = faultFixture(204, from, to);
    const clusters = clusterAlertsByBuckets(alerts, from, to, 80);
    const crowded = clusters.find((cluster) => cluster.count > 1);
    expect(crowded).toBeTruthy();
    const hovered = clusterAtTime(clusters, crowded!.t, from, to, 80);
    const grouped = groupAlertNames(hovered?.alerts ?? []);
    expect(grouped.reduce((sum, row) => sum + row.count, 0)).toBe(crowded!.count);
    expect(grouped.every((row) => row.count >= 1)).toBe(true);
  });

  it("groups repeated alarms in the range list with a count and time span", () => {
    const alerts = faultFixture(204, Date.parse("2026-12-30T19:13:00Z"), to);
    const grouped = groupRepeatedAlerts(alerts);
    const faults = grouped.find((row) => row.name === "Temperature sensor fault");
    expect(faults?.count).toBeGreaterThan(150);
    expect(Date.parse(faults!.fromUtc)).toBeLessThan(Date.parse(faults!.toUtc));
    expect(grouped.length).toBeLessThan(10);
  });

  it("does not keep a wall of critical guide lines", () => {
    const alerts = faultFixture(204, from, to).map((alert) => ({ ...alert, severity: "critical" }));
    const clusters = clusterAlertsByBuckets(alerts, from, to, 400);
    expect(criticalGuideClusters(clusters, 10)).toHaveLength(0);
  });

  it("gives a single selected metric the left axis", () => {
    expect(assignTrendAxes(["airTemp"])).toEqual([{ id: "airTemp", side: "left" }]);
    expect(assignTrendAxes(["humidity", "airTemp", "vpd"]).map((axis) => axis.side)).toEqual([
      "left",
      "right",
      "far",
    ]);
  });

  it("maps raw relay keys to display names", () => {
    expect(relayDisplayName("pump", "pump", "pump")).toBe("Pump");
    expect(relayDisplayName("fan", "fan-1", "fan")).toBe("Fan");
    expect(relayDisplayName("exhaust", "exhaust", "exhaust")).toBe("Exhaust");
    expect(relayDisplayName("lights", "lights", "Lights")).toBe("Lights");
  });
});
