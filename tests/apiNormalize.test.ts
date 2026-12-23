import { describe, expect, it } from "vitest";
import {
  normalizeActuator,
  normalizeAlert,
  normalizeDashboard,
  normalizeHistoryPoints,
  normalizeSystemStatus,
  normalizeSystemTime,
  toSystemTimeWrite,
} from "../src/utils/apiNormalize";

describe("API DTO normalizers", () => {
  it("reads serverVersion and nested system time from live status payloads", () => {
    const status = normalizeSystemStatus({
      serverVersion: "v4.4.0",
      overallHealth: "ok",
      time: {
        serverUtc: "2026-12-23T00:34:50Z",
        timeZoneId: "America/Chicago",
        ntpEnabled: true,
        ntpSynced: true,
      },
      devices: [{ id: "relay-1", role: "relay", online: true, lastSeenAt: "2026-12-23T00:34:40Z" }],
    });

    expect(status.version).toBe("v4.4.0");
    expect(status.serverTimeUtc).toBe("2026-12-23T00:34:50.000Z");
    expect(status.timezone).toBe("America/Chicago");
    expect(status.devices?.[0]?.nodeId).toBe("relay-1");
    expect(status.devices?.[0]?.lastSeenUtc).toBe("2026-12-23T00:34:40.000Z");
  });

  it("maps system time serverUtc/timeZoneId onto the desktop clock fields", () => {
    const time = normalizeSystemTime({
      serverUtc: "2026-12-23T00:34:50Z",
      timeZoneId: "America/Chicago",
      utcOffsetSeconds: -21600,
      ntpEnabled: true,
      ntpSynced: true,
      timeSource: "ntp",
    });
    expect(time.utcNow).toBe("2026-12-23T00:34:50.000Z");
    expect(time.timezone).toBe("America/Chicago");
    expect(toSystemTimeWrite({ ntpEnabled: false, timezone: "America/Chicago", utcNow: time.utcNow })).toEqual({
      useNtp: false,
      timeZoneId: "America/Chicago",
      utcTime: "2026-12-23T00:34:50.000Z",
    });
  });

  it("aligns actuator override payloads to endsAt/untilAuto", () => {
    const actuator = normalizeActuator({
      id: "652fa4e5-d426-4c20-ad24-e4045664bb78",
      deviceId: "2a9d",
      kind: "pump",
      name: "Pumps",
      relayIndex: 2,
      on: true,
      mode: "manual",
      override: { on: true, endsAt: "2026-12-23T01:04:50Z", remainingSeconds: 1800, untilAuto: false },
    });
    expect(actuator?.mode).toBe("manual");
    expect(actuator?.override?.endsAt).toBe("2026-12-23T01:04:50.000Z");
    expect(actuator?.override?.untilAuto).toBe(false);
  });

  it("normalizes alert ids and createdAt timestamps", () => {
    const alert = normalizeAlert({
      id: 42,
      severity: "warning",
      category: "crop",
      message: "Humidity high",
      createdAt: "2026-12-23T00:10:00Z",
      acknowledgedAt: null,
    });
    expect(alert?.id).toBe("42");
    expect(alert?.createdAtUtc).toBe("2026-12-23T00:10:00.000Z");
  });

  it("reads history points from the HistoryResponse envelope", () => {
    const points = normalizeHistoryPoints({
      metric: "humidity",
      points: [{ time: "2026-12-23T00:00:00Z", average: 41.2, min: 40, max: 42 }],
    });
    expect(points).toEqual([
      {
        timestampUtc: "2026-12-23T00:00:00.000Z",
        average: 41.2,
        value: null,
        min: 40,
        max: 42,
      },
    ]);
  });

  it("captures dashboard serverVersion, metrics, and installed flags", () => {
    const dash = normalizeDashboard({
      serverVersion: "v4.4.0",
      metrics: [
        { metric: "temperature", installed: true, value: 24.5, unit: "C", target: 22, rangeLow: 18, rangeHigh: 26 },
        { metric: "ec", installed: false, value: null },
      ],
      readings: [],
      actuators: [],
      activeAlerts: [],
    });
    expect(dash.serverVersion).toBe("v4.4.0");
    expect(dash.metrics[1]?.installed).toBe(false);
  });
});
