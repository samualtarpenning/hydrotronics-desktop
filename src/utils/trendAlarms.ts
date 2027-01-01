import { AlertDto } from "../types/api";

export interface AlertCluster {
  bucket: number;
  t: number;
  count: number;
  severity: string;
  alerts: AlertDto[];
}

export interface GroupedAlert {
  name: string;
  count: number;
  severity: string;
  fromUtc: string;
  toUtc: string;
}

export function alertName(alert: AlertDto): string {
  return (alert.title || alert.message || "Alarm").trim() || "Alarm";
}

export function alertSeverityRank(severity: string | null | undefined): number {
  const value = (severity ?? "").toLowerCase();
  if (value.includes("crit")) return 3;
  if (value.includes("fault") || value.includes("warn")) return 2;
  if (value.includes("info")) return 1;
  return 0;
}

export function higherSeverity(a: string, b: string): string {
  return alertSeverityRank(b) > alertSeverityRank(a) ? b : a;
}

export function alertMarkerColor(severity: string): string {
  return alertSeverityRank(severity) >= 3 ? "#FF453A" : "#F59F00";
}

/** One cluster per pixel (or resolution) bucket. Count is never drawn as separate markers. */
export function clusterAlertsByBuckets(
  alerts: AlertDto[],
  fromMs: number,
  toMs: number,
  bucketCount: number
): AlertCluster[] {
  const buckets = Math.max(1, Math.floor(bucketCount));
  const span = Math.max(1, toMs - fromMs);
  const grouped = new Map<number, AlertDto[]>();
  for (const alert of alerts) {
    const created = Date.parse(alert.createdAtUtc);
    if (!Number.isFinite(created) || created > toMs) continue;
    const cleared = alert.clearedAtUtc ? Date.parse(alert.clearedAtUtc) : toMs;
    if (Number.isFinite(cleared) && cleared < fromMs) continue;
    // Alarms that started before the range stay in the list, but they are not piled onto the left edge.
    if (created < fromMs) continue;
    const t = created;
    const bucket = Math.min(buckets - 1, Math.max(0, Math.floor(((t - fromMs) / span) * buckets)));
    const list = grouped.get(bucket);
    if (list) list.push(alert);
    else grouped.set(bucket, [alert]);
  }
  return Array.from(grouped.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([bucket, list]) => {
      let severity = list[0]?.severity ?? "warning";
      let t = Date.parse(list[0]?.createdAtUtc ?? "") || fromMs;
      for (const alert of list) {
        severity = higherSeverity(severity, alert.severity);
        const created = Date.parse(alert.createdAtUtc);
        if (Number.isFinite(created)) t = Math.min(t, created);
      }
      return { bucket, t, count: list.length, severity, alerts: list };
    });
}

export function clusterAtTime(
  clusters: AlertCluster[],
  t: number,
  fromMs: number,
  toMs: number,
  bucketCount: number
): AlertCluster | null {
  const buckets = Math.max(1, Math.floor(bucketCount));
  const span = Math.max(1, toMs - fromMs);
  const bucket = Math.min(buckets - 1, Math.max(0, Math.floor(((t - fromMs) / span) * buckets)));
  return clusters.find((cluster) => cluster.bucket === bucket) ?? null;
}

export function groupAlertNames(alerts: AlertDto[]): Array<{ name: string; count: number; severity: string }> {
  const groups = new Map<string, { name: string; count: number; severity: string }>();
  for (const alert of alerts) {
    const name = alertName(alert);
    const current = groups.get(name);
    if (!current) {
      groups.set(name, { name, count: 1, severity: alert.severity });
    } else {
      current.count += 1;
      current.severity = higherSeverity(current.severity, alert.severity);
    }
  }
  return Array.from(groups.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Collapse repeats of the same alarm into one row with a count and time span. */
export function groupRepeatedAlerts(alerts: AlertDto[]): GroupedAlert[] {
  const groups = new Map<string, GroupedAlert>();
  for (const alert of alerts) {
    const name = alertName(alert);
    const created = alert.createdAtUtc;
    const current = groups.get(name);
    if (!current) {
      groups.set(name, {
        name,
        count: 1,
        severity: alert.severity,
        fromUtc: created,
        toUtc: created,
      });
      continue;
    }
    current.count += 1;
    current.severity = higherSeverity(current.severity, alert.severity);
    if (Date.parse(created) < Date.parse(current.fromUtc)) current.fromUtc = created;
    if (Date.parse(created) > Date.parse(current.toUtc)) current.toUtc = created;
  }
  return Array.from(groups.values()).sort((a, b) => Date.parse(b.toUtc) - Date.parse(a.toUtc));
}

export function criticalGuideClusters(clusters: AlertCluster[], limit = 10): AlertCluster[] {
  const critical = clusters.filter((cluster) => alertSeverityRank(cluster.severity) >= 3);
  if (critical.length === 0 || critical.length > limit) return [];
  return critical;
}
