import { describe, expect, it } from "vitest";
import {
  celsiusToFahrenheit,
  formatBytes,
  formatClock,
  formatServerVersion,
  formatTempF,
  formatUniversalVersion,
  formatZonedTimestamp,
} from "../src/utils/format";

describe("format utils", () => {
  it("converts Celsius to Fahrenheit cleanly", () => {
    expect(celsiusToFahrenheit(0)).toBeCloseTo(32, 3);
    expect(celsiusToFahrenheit(22.444)).toBeCloseTo(72.4, 1);
    expect(formatTempF(22.44)).toBe("72.4");
    expect(formatTempF(null)).toBe("—");
  });

  it("strips +sha metadata from server version", () => {
    expect(formatServerVersion("1.0.0+e24cf2bf")).toBe("Server v1.0.0");
    expect(formatServerVersion("v2.3.1+abcdef")).toBe("Server v2.3.1");
    expect(formatServerVersion("")).toBe("Server v—");
  });

  it("formats the universal displayed version as vX.Y.Z", () => {
    expect(formatUniversalVersion("4.6.0")).toBe("v4.6.0");
    expect(formatUniversalVersion("v4.5.2+e24cf2bf")).toBe("v4.5.2");
    expect(formatUniversalVersion("")).toBe("v—");
    expect(formatUniversalVersion(null)).toBe("v—");
  });

  it("formats a UTC instant in the server zone America/Chicago", () => {
    const instant = new Date("2026-12-31T22:05:00Z");
    expect(formatClock(instant, false, "America/Chicago")).toBe("4:05 PM");
    expect(formatZonedTimestamp(instant, "America/Chicago")).toBe("2026-12-31T16:05:00-06:00");
  });

  it("falls back to the machine zone when the server zone is unknown", () => {
    const instant = new Date("2026-12-31T22:05:00Z");
    expect(formatClock(instant)).toBe(instant.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }));
  });

  it("formats bytes nicely", () => {
    expect(formatBytes(412 * 1024)).toBe("412 KB");
    expect(formatBytes(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });
});
