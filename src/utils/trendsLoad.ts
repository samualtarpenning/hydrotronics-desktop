import { ActuatorRunDto, HistoryPointDto } from "../types/api";
import { HydrotronicsApiClient } from "../services/apiClient";
import { actuatorHistoryLookbackStart } from "./relayTimeline";
import { previousWindow, TREND_METRICS, TrendMetricId } from "./trends";

const TREND_METRIC_IDS: TrendMetricId[] = ["humidity", "airTemp", "vpd", "ph", "airQuality"];

export interface TrendsLoadResult {
  history: Partial<Record<TrendMetricId, HistoryPointDto[]>>;
  prevHistory: Partial<Record<TrendMetricId, HistoryPointDto[]>>;
  runs: Record<string, ActuatorRunDto[]>;
  failures: string[];
}

/**
 * Fetch each metric and relay independently. A rejected request is recorded in
 * `failures` and does not clear series or lanes that did load.
 */
export async function fetchTrendsHistory(
  api: Pick<HydrotronicsApiClient, "getHistory" | "getActuatorHistory">,
  options: {
    from: Date;
    to: Date;
    hours: number;
    bucket: string;
    compare: boolean;
    actuatorIds: string[];
    includeCurrent?: boolean;
    includeRelays?: boolean;
  }
): Promise<TrendsLoadResult> {
  const prev = previousWindow(options.from, options.to);
  const lookbackFrom = actuatorHistoryLookbackStart(
    options.from,
    options.to.getTime() - options.from.getTime()
  );
  const includeCurrent = options.includeCurrent !== false;
  const includeRelays = options.includeRelays !== false;

  const [metricResults, relayResults] = await Promise.all([
    Promise.allSettled(
      TREND_METRIC_IDS.map(async (id) => {
        const metric = TREND_METRICS[id].historyMetric;
        const current = includeCurrent
          ? await api.getHistory(metric, options.hours, {
              from: options.from,
              to: options.to,
              bucket: options.bucket,
            })
          : [];
        let previous: HistoryPointDto[] = [];
        let previousFailed = false;
        if (options.compare) {
          try {
            previous = await api.getHistory(metric, options.hours, {
              from: prev.from,
              to: prev.to,
              bucket: options.bucket,
            });
          } catch {
            previousFailed = true;
          }
        }
        return { id, current, previous, previousFailed };
      })
    ),
    includeRelays
      ? Promise.allSettled(
          options.actuatorIds.map(async (id) => {
            const list = await api.getActuatorHistory(id, lookbackFrom, options.to);
            return [id, list] as const;
          })
        )
      : Promise.resolve([]),
  ]);

  const history: Partial<Record<TrendMetricId, HistoryPointDto[]>> = {};
  const prevHistory: Partial<Record<TrendMetricId, HistoryPointDto[]>> = {};
  const failures: string[] = [];

  metricResults.forEach((result, index) => {
    const id = TREND_METRIC_IDS[index];
    const label = TREND_METRICS[id].label;
    if (result.status === "fulfilled") {
      if (includeCurrent) history[id] = result.value.current;
      prevHistory[id] = result.value.previous;
      if (result.value.previousFailed) failures.push(`${label} previous period`);
    } else {
      failures.push(label);
    }
  });

  const runs: Record<string, ActuatorRunDto[]> = {};
  let relayFailed = false;
  relayResults.forEach((result, index) => {
    const id = options.actuatorIds[index];
    if (result.status === "fulfilled") {
      runs[id] = result.value[1];
    } else {
      relayFailed = true;
    }
  });
  if (relayFailed) failures.push("relay history");

  return { history, prevHistory, runs, failures };
}

export function trendsLoadError(failures: string[]): string | null {
  if (failures.length === 0) return null;
  const shown = failures.slice(0, 4).join(", ");
  const extra = failures.length > 4 ? ` and ${failures.length - 4} more` : "";
  return `Could not load ${shown}${extra}.`;
}
