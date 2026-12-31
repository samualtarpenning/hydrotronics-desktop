import { describe, expect, it } from "vitest";
import { downsampleMinMax } from "../src/utils/downsample";

describe("downsampleMinMax", () => {
  it("keeps a short series unchanged", () => {
    const points = [
      { t: 0, value: 1 },
      { t: 1, value: 2 },
      { t: 2, value: 3 },
    ];
    expect(downsampleMinMax(points, 10)).toEqual(points);
  });

  it("preserves min and max spikes across 30 days of 5-minute samples", () => {
    const points = Array.from({ length: 30 * 24 * 12 }, (_, i) => ({
      t: i * 5 * 60_000,
      value: i === 4000 ? 99 : i === 4001 ? 1 : 50,
    }));
    const sampled = downsampleMinMax(points, 800);
    expect(sampled.length).toBeLessThan(points.length);
    expect(sampled.some((p) => p.value === 99)).toBe(true);
    expect(sampled.some((p) => p.value === 1)).toBe(true);
  });
});
