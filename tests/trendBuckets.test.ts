import { describe, expect, it } from "vitest";
import {
  allowedResolutions,
  bucketStartMs,
  defaultResolution,
  nextBucketStartMs,
  placeBucketPoint,
  placeSeriesBuckets,
  resolutionDisabledReason,
} from "../src/utils/trends";
import { clusterAlertsByBuckets } from "../src/utils/trendAlarms";
import { actuatorHistoryLookbackStart } from "../src/utils/relayTimeline";

const ZONE = "America/Chicago";

describe("trend resolution rules", () => {
  it("allows only the resolutions that fit the range and picks the default", () => {
    expect(allowedResolutions("1h", 1)).toEqual(["raw"]);
    expect(defaultResolution("1h", 1)).toBe("raw");
    expect(allowedResolutions("24h", 24)).toEqual(["raw", "hourly"]);
    expect(defaultResolution("24h", 24)).toBe("hourly");
    expect(resolutionDisabledReason("24h", 24, "daily")).toMatch(/Daily/);
    expect(allowedResolutions("7d", 168)).toEqual(["hourly", "daily"]);
    expect(defaultResolution("7d", 168)).toBe("hourly");
    expect(allowedResolutions("30d", 720)).toEqual(["hourly", "daily"]);
    expect(defaultResolution("30d", 720)).toBe("daily");
  });
});

describe("bucket placement", () => {
  it("places a daily bucket at the center of the visible part, in the server zone", () => {
    // Dec 31, 2026 6:22 PM CT is 2027-01-01T00:22:00Z. The Dec 31 Chicago day started at 06:00 UTC.
    const from = Date.parse("2026-12-31T00:22:00Z");
    const to = Date.parse("2027-01-01T00:22:00Z");
    const dec31Start = bucketStartMs(Date.parse("2026-12-31T18:00:00Z"), "daily", ZONE);
    expect(new Date(dec31Start).toISOString()).toBe("2026-12-31T06:00:00.000Z");
    const placed = placeBucketPoint(Date.parse("2026-12-31T18:00:00Z"), "daily", ZONE, from, to);
    expect(placed).not.toBeNull();
    // Visible part of Dec 31 runs from local midnight (06:00 UTC) to the range end (00:22 UTC next day).
    expect(placed).toBe((Date.parse("2026-12-31T06:00:00Z") + to) / 2);
    expect(placed!).toBeGreaterThan(from);
    expect(placed!).toBeLessThan(to);
  });

  it("keeps the current partial bucket instead of dropping it", () => {
    const from = Date.parse("2026-12-31T00:22:00Z");
    const to = Date.parse("2027-01-01T00:22:00Z");
    const points = placeSeriesBuckets(
      [
        { t: Date.parse("2026-12-30T18:00:00Z"), value: 70 },
        { t: Date.parse("2026-12-31T18:00:00Z"), value: 72 },
      ],
      "daily",
      ZONE,
      from,
      to
    );
    expect(points).toHaveLength(2);
    expect(points[1].t).toBeGreaterThan(points[0].t);
    expect(points[1].t).toBeLessThanOrEqual(to);
    const dec31End = nextBucketStartMs(bucketStartMs(Date.parse("2026-12-31T18:00:00Z"), "daily", ZONE), "daily", ZONE);
    expect(dec31End).toBeGreaterThan(to);
  });

  it("shifts a previous-period bucket onto the same place in the current window", () => {
    const from = Date.parse("2026-12-31T00:22:00Z");
    const to = Date.parse("2027-01-01T00:22:00Z");
    const span = to - from;
    const current = placeBucketPoint(Date.parse("2026-12-31T18:00:00Z"), "hourly", ZONE, from, to);
    const previous = placeBucketPoint(Date.parse("2026-12-30T18:00:00Z"), "hourly", ZONE, from - span, from);
    expect(current).not.toBeNull();
    expect(previous).not.toBeNull();
    expect(previous! + span).toBe(current);
  });
});

describe("alarm placement and 24 h lookback", () => {
  it("does not pile alarms that started before the range onto the left edge", () => {
    const from = Date.parse("2026-12-31T00:22:00Z");
    const to = Date.parse("2027-01-01T00:22:00Z");
    const clusters = clusterAlertsByBuckets(
      [
        {
          id: "old",
          severity: "critical",
          title: "pH probe not responding",
          message: "pH probe not responding",
          createdAtUtc: "2026-12-17T18:00:00Z",
        },
        {
          id: "now",
          severity: "warning",
          title: "Temperature sensor fault",
          message: "Temperature sensor fault",
          createdAtUtc: "2026-12-31T18:00:00Z",
        },
      ],
      from,
      to,
      24
    );
    expect(clusters).toHaveLength(1);
    expect(clusters[0]?.alerts[0]?.id).toBe("now");
    expect(clusters[0]?.t).toBeGreaterThan(from);
  });

  it("looks back before a 24 h range so relay state at the start can be recovered", () => {
    const from = new Date("2026-12-31T00:22:00Z");
    const start = actuatorHistoryLookbackStart(from, 24 * 3_600_000);
    expect(from.getTime() - start.getTime()).toBe(7 * 24 * 3_600_000);
  });
});
