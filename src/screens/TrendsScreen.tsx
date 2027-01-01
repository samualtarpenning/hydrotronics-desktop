import React, { startTransition, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { peekServerClock, useApp } from "../context/AppContext";
import { ActuatorRunDto, HistoryPointDto } from "../types/api";
import {
  DEMO_HISTORY,
  DEMO_REFRESH_HISTORY,
  DEMO_REFRESH_RUNS,
  demoPerfHistory,
  demoTrendHistory,
  demoTrendRuns,
} from "../utils/demoData";
import { celsiusToFahrenheit, formatDateTime, formatDateTimeLocalInput, formatMonthDayClock, parseDateTimeLocalInput } from "../utils/format";
import { canonicalMetric, isMetricInstalled } from "../utils/readingsNormalize";
import { TrendsChart, ChartSeries, RelayLane } from "../components/TrendsChart";
import {
  TREND_METRICS,
  TrendMetricId,
  TrendRangeId,
  TrendResolution,
  RESOLUTION_BUCKET,
  alertsInRange,
  assignTrendAxes,
  defaultResolution,
  placeSeriesBuckets,
  resolutionDisabledReason,
  buildTrendsCsv,
  compareDelta,
  computeSeriesStats,
  formatStat,
  rangeWindow,
  seriesFromHistory,
  SeriesPoint,
} from "../utils/trends";
import { isPhFault } from "../utils/homeMetrics";
import { isLightsKind, relayDisplayName } from "../utils/actuators";
import { LoadingBoundary } from "../components/loaders/LoadingBoundary";
import { TrendsSkeleton } from "../components/loaders/Skeleton";
import { BusyButton } from "../components/loaders/BusyButton";
import { groupRepeatedAlerts } from "../utils/trendAlarms";
import { fetchTrendsHistory, trendsLoadError } from "../utils/trendsLoad";
import { DEMO_LIVE7D_HISTORY, DEMO_LIVE7D_RUNS } from "../utils/demoData";
import { trendsCacheKey } from "../utils/trendsCache";

const OVERLAY_DEFAULT: TrendMetricId[] = ["humidity", "airTemp", "vpd"];

export const trendsScreenPerf = { fetches: 0, lastFetchKey: "" };

interface TrendsCacheEntry {
  history: Partial<Record<TrendMetricId, HistoryPointDto[]>>;
  prevHistory: Partial<Record<TrendMetricId, HistoryPointDto[]>>;
  runs: Record<string, ActuatorRunDto[]>;
  anchorMs: number;
}

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function pageHidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

export const TrendsScreen: React.FC = () => {
  const { demoMode, api, serverTimeZone, dashboardMetrics, readings, alerts, actuators } = useApp();
  const live7dShot =
    demoMode && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("shot") === "live7d";
  const [range, setRange] = useState<TrendRangeId>(live7dShot ? "7d" : "24h");
  const [resolution, setResolution] = useState<TrendResolution>(live7dShot ? "hourly" : "hourly");
  const [compare, setCompare] = useState(true);
  const [selected, setSelected] = useState<TrendMetricId[]>(live7dShot ? ["airTemp"] : OVERLAY_DEFAULT);
  const deferredSelected = useDeferredValue(selected);
  const deferredCompare = useDeferredValue(compare);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [history, setHistory] = useState<Partial<Record<TrendMetricId, HistoryPointDto[]>>>({});
  const [prevHistory, setPrevHistory] = useState<Partial<Record<TrendMetricId, HistoryPointDto[]>>>({});
  const [runs, setRuns] = useState<Record<string, ActuatorRunDto[]>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!demoMode);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [anchorMs, setAnchorMs] = useState(() => peekServerClock().getTime());
  const actuatorKey = actuators.map((act) => act.id).join(",");
  const firstLoad = useRef(true);
  const cacheRef = useRef(new Map<string, TrendsCacheEntry>());
  const historyRef = useRef(history);
  historyRef.current = history;
  const prevHistoryRef = useRef(prevHistory);
  prevHistoryRef.current = prevHistory;
  const runsRef = useRef(runs);
  runsRef.current = runs;

  const timeWindow = useMemo(() => {
    const from = customFrom ? parseDateTimeLocalInput(customFrom, serverTimeZone) : null;
    const to = customTo ? parseDateTimeLocalInput(customTo, serverTimeZone) : null;
    return rangeWindow(range, new Date(anchorMs), from, to);
  }, [range, anchorMs, customFrom, customTo, serverTimeZone]);

  useEffect(() => {
    setResolution(defaultResolution(range, timeWindow.hours));
  }, [range, timeWindow.hours]);

  const phMetric = dashboardMetrics.find((m) => canonicalMetric(m.metric) === "ph");
  const phInstalled = phMetric ? phMetric.installed : isMetricInstalled(readings, "ph", true);
  const phFault = isPhFault({
    installed: phInstalled,
    value: readings.ph,
    status: phMetric?.status,
    quality: readings.byMetric?.ph?.quality ?? phMetric?.quality,
  });
  const aqInstalled = isMetricInstalled(readings, "airQuality", true);
  const co2Installed = Boolean(readings.installed && readings.installed.co2);
  const ecInstalled = isMetricInstalled(readings, "ec", readings.ecMsCm != null);

  useEffect(() => {
    if (demoMode) {
      const shot = new URLSearchParams(window.location.search).get("shot");
      const refresh = shot === "refresh" || shot === "perf";
      const clock = peekServerClock();
      const source =
        shot === "live7d"
          ? DEMO_LIVE7D_HISTORY
          : shot === "perf"
            ? demoPerfHistory(clock)
            : refresh
              ? DEMO_REFRESH_HISTORY
              : DEMO_HISTORY;
      const spanHours = Math.max(24, Math.ceil(timeWindow.hours));
      const generated =
        shot === "live7d" || shot === "perf" || shot === "refresh"
          ? source
          : demoTrendHistory(clock, spanHours, resolution);
      setHistory({
        humidity: generated.humidityPct,
        airTemp: generated.airTempC,
        vpd: generated.vpdKpa,
        ph: generated.ph,
        airQuality: [],
      });
      setPrevHistory({
        humidity: generated.humidityPct.map((p) => ({
          ...p,
          average: p.average == null ? null : p.average + 4,
        })),
        airTemp: generated.airTempC.map((p) => ({
          ...p,
          average: p.average == null ? null : p.average - 0.4,
        })),
        vpd: generated.vpdKpa.map((p) => ({
          ...p,
          average: p.average == null ? null : Math.max(0.4, p.average - 0.2),
        })),
      });
      setRuns(
        shot === "live7d"
          ? DEMO_LIVE7D_RUNS
          : refresh
            ? DEMO_REFRESH_RUNS
            : demoTrendRuns(clock, spanHours)
      );
      if (shot === "perf") setRange("30d");
      setAnchorMs(clock.getTime());
      setLoading(false);
      return;
    }

    let cancelled = false;
    let generation = 0;
    const bucket = RESOLUTION_BUCKET[resolution];
    const actuatorIds = actuatorKey ? actuatorKey.split(",") : [];
    const key = trendsCacheKey({ range, resolution, compare, customFrom, customTo, actuatorKey });
    const cached = cacheRef.current.get(key);
    if (cached) {
      setHistory(cached.history);
      setPrevHistory(cached.prevHistory);
      setRuns(cached.runs);
      setAnchorMs(cached.anchorMs);
      if (firstLoad.current) {
        firstLoad.current = false;
        setLoading(false);
      }
    }

    const applyResult = (
      nextHistory: Partial<Record<TrendMetricId, HistoryPointDto[]>>,
      nextPrev: Partial<Record<TrendMetricId, HistoryPointDto[]>>,
      nextRuns: Record<string, ActuatorRunDto[]>,
      nextAnchor: number
    ) => {
      const entry = { history: nextHistory, prevHistory: nextPrev, runs: nextRuns, anchorMs: nextAnchor };
      cacheRef.current.set(key, entry);
      startTransition(() => {
        setHistory(nextHistory);
        setPrevHistory(nextPrev);
        setRuns(nextRuns);
        setAnchorMs(nextAnchor);
      });
    };

    const load = async (background: boolean) => {
      if (background && pageHidden()) return;
      const gen = ++generation;
      const customFromDate = customFrom ? parseDateTimeLocalInput(customFrom, serverTimeZone) : null;
      const customToDate = customTo ? parseDateTimeLocalInput(customTo, serverTimeZone) : null;
      const clock = peekServerClock();
      const win = rangeWindow(range, clock, customFromDate, customToDate);
      const haveCurrent = Object.keys(historyRef.current).length > 0;
      const havePrev = Object.keys(prevHistoryRef.current).length > 0;
      const compareOnly = compare && haveCurrent && !havePrev && !cached;
      try {
        trendsScreenPerf.fetches += 1;
        trendsScreenPerf.lastFetchKey = key;
        const result = await fetchTrendsHistory(api, {
          from: win.from,
          to: win.to,
          hours: win.hours,
          bucket,
          compare,
          actuatorIds,
          includeCurrent: !compareOnly,
          includeRelays: !compareOnly,
        });
        if (cancelled || gen !== generation) return;
        const nextHistory = compareOnly ? { ...historyRef.current, ...result.history } : { ...historyRef.current, ...result.history };
        const nextPrev = { ...prevHistoryRef.current, ...result.prevHistory };
        const nextRuns = compareOnly ? { ...runsRef.current, ...result.runs } : { ...runsRef.current, ...result.runs };
        applyResult(
          compareOnly ? historyRef.current : nextHistory,
          nextPrev,
          compareOnly ? runsRef.current : nextRuns,
          win.to.getTime()
        );
        setLoadError(trendsLoadError(result.failures));
      } catch {
        if (cancelled || gen !== generation) return;
        setLoadError("History is not available right now.");
      } finally {
        if (!cancelled && gen === generation && firstLoad.current) {
          firstLoad.current = false;
          setLoading(false);
        }
      }
    };

    void load(Boolean(cached));
    const refresh =
      range === "custom"
        ? null
        : window.setInterval(() => {
            void load(true);
          }, 60_000);
    const onVisible = () => {
      if (!pageHidden()) void load(true);
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      if (refresh != null) window.clearInterval(refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [demoMode, api, range, customFrom, customTo, resolution, compare, actuatorKey, reloadToken, serverTimeZone]);

  const metricMeta = (id: TrendMetricId) => {
    const key = id === "airTemp" ? "temperature" : id === "humidity" ? "humidity" : id;
    return dashboardMetrics.find((m) => canonicalMetric(m.metric) === canonicalMetric(key));
  };

  const bandFor = (id: TrendMetricId) => {
    const metric = metricMeta(id);
    const meta = TREND_METRICS[id];
    const lowRaw = metric?.rangeLow;
    const highRaw = metric?.rangeHigh;
    const low = lowRaw != null ? (meta.temperature ? celsiusToFahrenheit(lowRaw) : lowRaw) : meta.fallbackLow;
    const high = highRaw != null ? (meta.temperature ? celsiusToFahrenheit(highRaw) : highRaw) : meta.fallbackHigh;
    return { low, high };
  };

  const fromMs = timeWindow.from.getTime();
  const toMs = timeWindow.to.getTime();
  const placedCache = useRef(new Map<string, SeriesPoint[]>());

  const chartSeries: ChartSeries[] = useMemo(() => {
    const cache = placedCache.current;
    const place = (id: TrendMetricId, points: HistoryPointDto[] | undefined, from: number, to: number) => {
      const source = points ?? [];
      const key = `${id}|${resolution}|${serverTimeZone ?? ""}|${from}|${to}|${source.length}|${source[0]?.timestampUtc ?? ""}|${source[source.length - 1]?.timestampUtc ?? ""}`;
      const hit = cache.get(key);
      if (hit) return hit;
      const placed = placeSeriesBuckets(
        seriesFromHistory(source, TREND_METRICS[id].temperature),
        resolution,
        serverTimeZone,
        from,
        to
      );
      cache.set(key, placed);
      return placed;
    };
    return deferredSelected
      .filter((id) => id !== "ph" || !phFault)
      .map((id) => ({
        id,
        points: place(id, history[id], fromMs, toMs),
        previous: deferredCompare ? place(id, prevHistory[id], fromMs - (toMs - fromMs), fromMs) : undefined,
      }));
  }, [deferredSelected, phFault, history, prevHistory, resolution, serverTimeZone, fromMs, toMs, deferredCompare]);

  const lanes: RelayLane[] = useMemo(
    () =>
      actuators.map((act) => ({
        id: act.id,
        name: relayDisplayName(act.kind, act.id, act.name),
        kind: isLightsKind(act.kind) ? "lights" : String(act.kind),
        runs: runs[act.id] ?? [],
      })),
    [actuators, runs]
  );

  const rangeAlerts = useMemo(() => alertsInRange(alerts, timeWindow.from, timeWindow.to), [alerts, timeWindow.from, timeWindow.to]);
  const groupedAlerts = useMemo(() => groupRepeatedAlerts(rangeAlerts), [rangeAlerts]);
  const axisAssignments = useMemo(
    () => assignTrendAxes(selected.filter((id) => id !== "ph" || !phFault)),
    [selected, phFault]
  );
  const axisSideLabel = (id: TrendMetricId) => {
    const side = axisAssignments.find((axis) => axis.id === id)?.side;
    if (side === "left") return "left";
    if (side === "right") return "right";
    if (side === "far") return "far right";
    return null;
  };
  const humidityBand = useMemo(() => bandFor("humidity"), [dashboardMetrics]);
  const summaryStats = useMemo(() => {
    const ids = ["humidity", "airTemp", "vpd", "ph"] as TrendMetricId[];
    return Object.fromEntries(
      ids.map((id) => {
        const band = bandFor(id);
        return [id, computeSeriesStats(seriesFromHistory(history[id] ?? [], TREND_METRICS[id].temperature), band.low, band.high)];
      })
    ) as Record<TrendMetricId, ReturnType<typeof computeSeriesStats>>;
  }, [history, dashboardMetrics]);
  const compareStats = useMemo(() => {
    return (["humidity", "airTemp", "vpd"] as TrendMetricId[]).map((id) => {
      const meta = TREND_METRICS[id];
      const band = bandFor(id);
      const current = computeSeriesStats(seriesFromHistory(history[id] ?? [], meta.temperature), band.low, band.high);
      const previous = computeSeriesStats(seriesFromHistory(prevHistory[id] ?? [], meta.temperature), band.low, band.high);
      return { id, meta, current, previous };
    });
  }, [history, prevHistory, dashboardMetrics]);

  const toggleMetric = (id: TrendMetricId) => {
    if (id === "ph" && phFault) return;
    if (id === "airQuality" && !aqInstalled) return;
    setSelected((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const exportCsv = () => {
    if (exporting) return;
    setExporting(true);
    setExported(false);
    window.setTimeout(() => {
      const columns = (["humidity", "airTemp", "vpd", "ph", "airQuality"] as TrendMetricId[])
        .filter((id) => selected.includes(id) || id === "ph")
        .map((id) => ({
          label: TREND_METRICS[id].label,
          unit: TREND_METRICS[id].unit,
          series: seriesFromHistory(history[id] ?? [], TREND_METRICS[id].temperature),
        }));
      downloadCsv(`hydrotronics-trends-${range}.csv`, buildTrendsCsv(columns, serverTimeZone));
      setExporting(false);
      setExported(true);
      window.setTimeout(() => setExported(false), 1500);
    }, 350);
  };

  const compareLabel =
    range === "1h" ? "Compare previous 1 h" : range === "7d" ? "Compare previous 7 d" : range === "30d" ? "Compare previous 30 d" : range === "custom" ? "Compare previous period" : "Compare previous 24 h";

  if (loading) {
    return (
      <LoadingBoundary state="loading" skeleton={<TrendsSkeleton />} label="Loading trends…" overlay={false}>
        {null}
      </LoadingBoundary>
    );
  }

  return (
    <div className="trends-page">
      <div className="trends-bar">
        <span className="trends-kicker">Range</span>
        <div className="trends-seg">
          {([
            ["1h", "1 h"],
            ["24h", "24 h"],
            ["7d", "7 d"],
            ["30d", "30 d"],
            ["custom", "Custom…"],
          ] as Array<[TrendRangeId, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={range === id ? "sel" : ""}
              onClick={() => {
                setRange(id);
                if (id === "custom" && !customTo) {
                  setCustomTo(formatDateTimeLocalInput(peekServerClock(), serverTimeZone));
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="trends-kicker">Resolution</span>
        <div className="trends-seg">
          {([
            ["raw", "Raw · 5 min"],
            ["hourly", "Hourly"],
            ["daily", "Daily"],
          ] as Array<[TrendResolution, string]>).map(([id, label]) => {
            const reason = resolutionDisabledReason(range, timeWindow.hours, id);
            return (
              <button
                key={id}
                type="button"
                className={`${resolution === id ? "sel" : ""}${reason ? " dis" : ""}`}
                disabled={Boolean(reason)}
                title={reason ?? undefined}
                onClick={() => setResolution(id)}
              >
                {label}
              </button>
            );
          })}
        </div>
        <span className="trends-grow" />
        <button type="button" className={`trends-btn${compare ? " on" : ""}`} onClick={() => setCompare((v) => !v)}>
          {compareLabel}
        </button>
        <BusyButton
          type="button"
          className="trends-btn"
          busy={exporting}
          busyLabel="Exporting CSV…"
          saved={exported}
          savedLabel="Exported"
          onClick={exportCsv}
        >
          Export CSV
        </BusyButton>
      </div>

      {range === "custom" && (
        <div className="trends-custom">
          <label>
            From
            <input type="datetime-local" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
          </label>
          <label>
            To
            <input
              type="datetime-local"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
            />
          </label>
        </div>
      )}

      <div className="trends-chips">
        <span className="trends-kicker">Metrics</span>
        <button type="button" className={`trends-chip${selected.includes("airTemp") ? " on" : ""}`} onClick={() => toggleMetric("airTemp")}>
          <i style={{ background: TREND_METRICS.airTemp.color }} />
          Air temp
        </button>
        <button type="button" className={`trends-chip${selected.includes("humidity") ? " on" : ""}`} onClick={() => toggleMetric("humidity")}>
          <i style={{ background: TREND_METRICS.humidity.color }} />
          Humidity
        </button>
        <button type="button" className={`trends-chip${selected.includes("vpd") ? " on" : ""}`} onClick={() => toggleMetric("vpd")}>
          <i style={{ background: TREND_METRICS.vpd.color }} />
          VPD
        </button>
        <button type="button" className={`trends-chip${phFault ? " fault" : selected.includes("ph") ? " on" : ""}`} onClick={() => toggleMetric("ph")}>
          <i />
          pH
          {phFault && <small>FAULT</small>}
        </button>
        <button
          type="button"
          className={`trends-chip${selected.includes("airQuality") ? " on" : ""}${aqInstalled ? "" : " ni"}`}
          onClick={() => toggleMetric("airQuality")}
          disabled={!aqInstalled}
        >
          <i />
          Air quality <small>MQ135</small>
        </button>
        <span className={`trends-chip ni`}>
          <i />
          CO₂<small>{co2Installed ? "" : "Not installed"}</small>
        </span>
        <span className="trends-chip ni">
          <i />
          EC / Water temp<small>{ecInstalled ? "" : "Not installed"}</small>
        </span>
      </div>

      <div className="trends-main">
        <section
          className="card trends-chart-card"
          aria-label={`${selected.map((id) => TREND_METRICS[id].label).join(", ") || "Trends"} · ${timeWindow.label}`}
        >
          <div className="trends-chart-head">
            <div className="trends-chart-sub num">
              {formatDateTime(timeWindow.from, serverTimeZone)} → {formatDateTime(timeWindow.to, serverTimeZone)}
            </div>
            <div className="trends-legend">
              {selected.includes("humidity") && axisSideLabel("humidity") && (
                <span>
                  <i className="ln" style={{ background: "#5AC8FA" }} /> Humidity ({axisSideLabel("humidity")})
                </span>
              )}
              {selected.includes("airTemp") && axisSideLabel("airTemp") && (
                <span>
                  <i className="ln" style={{ background: "#FF9F0A" }} /> Air temp ({axisSideLabel("airTemp")})
                </span>
              )}
              {selected.includes("vpd") && (
                <span>
                  <i className="ln" style={{ background: "#BF5AF2" }} /> VPD
                  {axisSideLabel("vpd") ? ` (${axisSideLabel("vpd")})` : " (kPa)"}
                </span>
              )}
              {compare && (
                <span>
                  <i className="dash" style={{ borderColor: "#FF9F0A" }} /> Previous period
                </span>
              )}
              {selected.includes("humidity") && (
                <span>
                  <i className="band" /> Target band
                </span>
              )}
              <span>
                <i className="mk" style={{ background: "#FF453A" }} /> Critical
              </span>
              <span>
                <i className="mk" style={{ background: "#F59F00" }} /> Warning
              </span>
            </div>
          </div>
          {loadError && (
            <div className="trends-load-error" role="alert">
              <span>{loadError}</span>
              <button type="button" onClick={() => setReloadToken((n) => n + 1)}>
                Retry
              </button>
            </div>
          )}
          <TrendsChart
            from={timeWindow.from}
            to={timeWindow.to}
            series={chartSeries}
            humidityBand={deferredSelected.includes("humidity") ? humidityBand : null}
            alerts={rangeAlerts}
            lanes={lanes}
            compare={deferredCompare}
            timeZone={serverTimeZone}
            resolution={resolution}
          />
        </section>

        <div className="trends-side">
          <section className="card trends-panel">
            <h3>
              Alarms in range <small>{rangeAlerts.length}</small>
            </h3>
            {groupedAlerts.length === 0 && <div className="trends-empty">No alarms in this range.</div>}
            {groupedAlerts.map((group) => {
              const fromLabel = formatMonthDayClock(new Date(group.fromUtc), serverTimeZone);
              const toLabel = formatMonthDayClock(new Date(group.toUtc), serverTimeZone);
              const span = group.count > 1 && fromLabel !== toLabel ? `${fromLabel}–${toLabel}` : fromLabel;
              return (
                <div key={group.name} className="trends-event">
                  <span className="mk" style={{ background: /crit/i.test(group.severity) ? "#FF453A" : "#F59F00" }} />
                  <div>
                    <div className="t">
                      {group.name}
                      {group.count > 1 ? ` ×${group.count}` : ""}
                    </div>
                    <div className="d num">{span}</div>
                  </div>
                </div>
              );
            })}
          </section>
          <section className="card trends-panel trends-compare">
            <h3>Compared with previous period</h3>
            {compareStats.map(({ id, meta, current, previous }) => (
              <div key={id} className="row num">
                <span>{meta.label} avg</span>
                <b>
                  {formatStat(current.avg, meta.digits)} {meta.unit}{" "}
                  <span>{compareDelta(current.avg, previous.avg, meta.digits)}</span>
                </b>
              </div>
            ))}
            <div className="row num">
              <span>Humidity in range</span>
              <b>
                {formatStat(summaryStats.humidity.inRangePct, 0)} %
              </b>
            </div>
          </section>
        </div>
      </div>

      <div className="trends-stats">
        {(["humidity", "airTemp", "vpd"] as TrendMetricId[]).map((id) => {
          const meta = TREND_METRICS[id];
          const band = bandFor(id);
          const stats = summaryStats[id];
          const inClass = stats.inRangePct == null ? "" : stats.inRangePct < 80 ? "bad" : "good";
          return (
            <section key={id} className="card trends-stat">
              <div className="h">
                <i style={{ background: meta.color }} />
                {meta.label}
                <span className="r">
                  Target {formatStat(band.low, meta.temperature ? 0 : meta.digits)}–{formatStat(band.high, meta.temperature ? 0 : meta.digits)} {meta.unit}
                </span>
              </div>
              <div className="g num">
                <div>
                  <small>Min</small>
                  <b>{formatStat(stats.min, meta.digits)}</b>
                </div>
                <div>
                  <small>Avg</small>
                  <b>{formatStat(stats.avg, meta.digits)}</b>
                </div>
                <div>
                  <small>Max</small>
                  <b>{formatStat(stats.max, meta.digits)}</b>
                </div>
                <div>
                  <small>In range</small>
                  <b className={inClass}>{stats.inRangePct == null ? "—" : `${Math.round(stats.inRangePct)}%`}</b>
                </div>
              </div>
            </section>
          );
        })}
        <section className="card trends-stat fault">
          <div className="h">
            <i style={{ background: "#4B5563" }} />
            pH
            <span className="r">Target {formatStat(bandFor("ph").low, 1)}–{formatStat(bandFor("ph").high, 1)} pH</span>
          </div>
          {phFault ? (
            <>
              <div className="msg">Fault · no valid reading</div>
              <div className="sub2">Stats resume when the probe reports again</div>
            </>
          ) : (
            <div className="g num">
              {(() => {
                const stats = summaryStats.ph;
                return (
                  <>
                    <div>
                      <small>Min</small>
                      <b>{formatStat(stats.min, 2)}</b>
                    </div>
                    <div>
                      <small>Avg</small>
                      <b>{formatStat(stats.avg, 2)}</b>
                    </div>
                    <div>
                      <small>Max</small>
                      <b>{formatStat(stats.max, 2)}</b>
                    </div>
                    <div>
                      <small>In range</small>
                      <b>{stats.inRangePct == null ? "—" : `${Math.round(stats.inRangePct)}%`}</b>
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
