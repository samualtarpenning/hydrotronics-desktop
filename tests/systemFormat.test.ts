import { describe, expect, it } from "vitest";
import {
  cpuHealthPill,
  deriveDiskUsage,
  deriveMemoryUsage,
  diskHealthPill,
  extractBuildMetadata,
  formatClockParts,
  formatClockWithZone,
  formatStartedAt,
  formatUptime,
  formatUtcOffset,
  formatVersionHero,
  hostnameFromUrl,
  hubPathFromUrl,
  memoryHealthPill,
  ntpPill,
  resolveStartedUtc,
} from "../src/utils/systemFormat";

describe("System page formatting helpers", () => {
  it("formats a clean hero version and optional build metadata", () => {
    expect(formatVersionHero("1.0.0+e24cf2bf")).toBe("v1.0.0");
    expect(formatVersionHero("v4.0.0")).toBe("v4.0.0");
    expect(formatVersionHero("")).toBe("v—");
    expect(extractBuildMetadata("1.0.0+e24cf2bf")).toBe("e24cf2bf");
    expect(extractBuildMetadata("4.0.0")).toBeNull();
  });

  it("formats uptime and derives Started from the server clock when needed", () => {
    expect(formatUptime(412890)).toBe("4d 18h 41m");
    expect(formatUptime(undefined)).toBe("—");

    const clock = new Date("2026-12-22T18:28:00Z");
    const started = resolveStartedUtc(
      { serverStartedUtc: "2026-12-17T23:47:00Z" },
      clock,
      412890
    );
    expect(formatStartedAt(started, "America/Chicago")).toBe("Dec 17, 2026 · 5:47 PM CT");
  });

  it("formats the server-synced clock in the configured timezone", () => {
    const clock = new Date("2026-12-22T18:28:00Z");
    expect(formatClockParts(clock, "America/Chicago")).toEqual({
      time: "12:28:00",
      meridiem: "PM",
      zone: "CT",
    });
    expect(formatClockWithZone(clock, "America/Chicago", true)).toBe("12:28:00 PM CT");
    expect(formatUtcOffset(clock, "America/Chicago")).toBe("UTC−6");
  });

  it("strips secrets from endpoint URLs and keeps the live hub path", () => {
    expect(hostnameFromUrl("https://api.hydrotronicspro.com/api?key=secret")).toBe(
      "api.hydrotronicspro.com"
    );
    expect(hubPathFromUrl("https://api.hydrotronicspro.com/hubs/live")).toBe("/hubs/live");
  });

  it("derives memory and disk usage from the host telemetry fields", () => {
    const memory = deriveMemoryUsage(3789, 28.7);
    expect(memory).not.toBeNull();
    expect(memory!.usedGb).toBeCloseTo(1.06, 2);
    expect(memory!.totalGb).toBeCloseTo(3.7, 2);
    expect(memory!.freeGb).toBeCloseTo(2.64, 2);
    expect(memoryHealthPill(28.7)?.label).toBe("OK");
    expect(memoryHealthPill(80)?.label).toBe("HIGH");

    const disk = deriveDiskUsage(41.7, 24.1);
    expect(disk).not.toBeNull();
    expect(disk!.usedGb).toBeCloseTo(13.2, 1);
    expect(disk!.totalGb).toBeCloseTo(54.9, 1);
    expect(diskHealthPill(24.1)?.label).toBe("OK");
    expect(diskHealthPill(24.1, true)?.label).toBe("READ-ONLY");
  });

  it("classifies CPU temperature in °F and NTP pill states", () => {
    expect(cpuHealthPill(48)?.label).toBe("OK");
    expect(cpuHealthPill(62)?.label).toBe("WARM");
    expect(cpuHealthPill(71)?.label).toBe("HOT");
    expect(cpuHealthPill(48, true)?.label).toBe("THROTTLED");

    expect(ntpPill({ ntpEnabled: true, ntpSynced: true }).label).toBe("NTP SYNCED");
    expect(ntpPill({ ntpEnabled: false }).label).toBe("MANUAL");
    expect(ntpPill({ ntpEnabled: true, ntpSynced: false }).label).toBe("NTP NOT SYNCED");
  });
});
