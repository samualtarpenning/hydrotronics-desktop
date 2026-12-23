import { describe, expect, it } from "vitest";
import {
  LIVE_READINGS_SAMPLE,
  mergeReadings,
  normalizeCurrentReadings,
  readingsArrayToMap,
} from "../src/utils/readingsNormalize";

describe("readings normalizer", () => {
  it("maps the live readings array into per-metric UI fields", () => {
    const snapshot = normalizeCurrentReadings(LIVE_READINGS_SAMPLE);

    expect(snapshot.airTempC).toBe(24.5);
    expect(snapshot.humidityPct).toBe(40.9);
    expect(snapshot.vpdKpa).toBe(1.817);
    expect(snapshot.airQualityRaw).toBe(21);
    expect(snapshot.airQualitySmoothed).toBe(19.5);
    expect(snapshot.airQualityBaseline24h).toBe(19);
    expect(snapshot.airQualityPercentOfBaseline).toBe(102.6);
    expect(snapshot.airQualityAdvisoryState).toBe("Normal");
    expect(snapshot.recordedAtUtc).toBe("2026-12-23T00:34:50.880Z");
    expect(readingsArrayToMap(LIVE_READINGS_SAMPLE).temperature?.unit).toBe("C");
  });

  it("merges a subset SignalR batch into the previous snapshot", () => {
    const initial = normalizeCurrentReadings(LIVE_READINGS_SAMPLE);
    const merged = mergeReadings(initial, [
      {
        metric: "ph",
        value: 5.92,
        unit: "pH",
        recordedAt: "2026-12-23T00:35:10.000Z",
        quality: "valid",
      },
      {
        metric: "humidity",
        value: 41.2,
        unit: "%",
        recordedAt: "2026-12-23T00:35:10.000Z",
      },
    ]);

    expect(merged.airTempC).toBe(24.5);
    expect(merged.humidityPct).toBe(41.2);
    expect(merged.ph).toBe(5.92);
    expect(merged.vpdKpa).toBe(1.817);
    expect(merged.recordedAtUtc).toBe("2026-12-23T00:35:10.000Z");
  });

  it("still accepts the legacy flat demo object", () => {
    const snapshot = normalizeCurrentReadings({
      recordedAtUtc: "2026-12-22T18:42:00Z",
      airTempC: 22.44,
      humidityPct: 81,
      vpdKpa: 0.52,
      ph: 5.9,
    });
    expect(snapshot.airTempC).toBe(22.44);
    expect(snapshot.humidityPct).toBe(81);
    expect(snapshot.ph).toBe(5.9);
  });
});
