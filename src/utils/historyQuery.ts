/** Buckets accepted by GET /api/history. Anything else is treated as hourly by the server. */
export function historyBucketParam(bucket?: string): "raw" | "hour" | "day" {
  const value = (bucket ?? "hour").trim().toLowerCase();
  if (value === "raw" || value === "5min") return "raw";
  if (value === "day" || value === "daily") return "day";
  return "hour";
}
