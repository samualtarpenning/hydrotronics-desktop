import { TrendRangeId, TrendResolution } from "./trends";

export function trendsCacheKey(options: {
  range: TrendRangeId;
  resolution: TrendResolution;
  compare: boolean;
  customFrom: string;
  customTo: string;
  actuatorKey: string;
}): string {
  return [
    options.range,
    options.resolution,
    options.compare ? "1" : "0",
    options.customFrom,
    options.customTo,
    options.actuatorKey,
  ].join("|");
}

export function trendsWindowAnchorMs(now: Date, bucketMs = 60_000): number {
  return Math.floor(now.getTime() / bucketMs) * bucketMs;
}
