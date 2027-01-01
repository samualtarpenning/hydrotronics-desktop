import React, { useEffect, useMemo, useState } from "react";
import { useApp, useClock } from "../context/AppContext";
import { DashboardMetricDto, HistoryPointDto } from "../types/api";
import { formatClock, formatTempF } from "../utils/format";
import { canonicalMetric, isMetricInstalled } from "../utils/readingsNormalize";
import { isLightsKind, sortActuatorsByRelayIndex } from "../utils/actuators";
import { ExhaustIcon, FanIcon, LightsIcon, PumpIcon } from "../components/Icons";
import { PendingChip, RelayProgressLine } from "../components/RelayPending";
import { Sparkline } from "../components/Sparkline";
import { DayCells } from "../components/DayCells";
import {
  commandFor,
  homePendingLine,
  isManualMode,
  isPendingCommand,
  pendingChipLabel,
} from "../utils/relayCommand";
import {
  cellsFromDashboardDays,
  cellsFromHistory,
  formatTargetLine,
  isPhFault,
  metricStatusView,
  sparkValues,
} from "../utils/homeMetrics";
import { DEMO_HISTORY, DEMO_REFRESH_HISTORY } from "../utils/demoData";
import { LoadingBoundary } from "../components/loaders/LoadingBoundary";
import { HomeSkeleton } from "../components/loaders/Skeleton";
import { toIsoDate } from "../utils/format";

function findMetric(metrics: DashboardMetricDto[], name: string): DashboardMetricDto | undefined {
  const key = canonicalMetric(name);
  return metrics.find((item) => canonicalMetric(item.metric) === key);
}

function WarnTriangle() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round">
      <path d="M12 3 2.5 20h19z" />
      <path d="M12 9.5v4.5M12 17h.01" />
    </svg>
  );
}

export const HomeScreen: React.FC = () => {
  const {
    readings,
    dashboardMetrics,
    actuators,
    setScreen,
    connectionStatus,
    relayCommands,
    relayAnnouncement,
    demoMode,
    api,
    serverTimeZone,
  } = useApp();
  const { serverClock } = useClock();

  const [history, setHistory] = useState<Record<string, HistoryPointDto[]>>({});
  const [history14, setHistory14] = useState<Record<string, HistoryPointDto[]>>({});
  const [historyLoaded, setHistoryLoaded] = useState(demoMode);

  useEffect(() => {
    if (demoMode) {
      const shot = new URLSearchParams(window.location.search).get("shot");
      const refresh = shot === "refresh" || shot === "perf";
      const source = refresh ? DEMO_REFRESH_HISTORY : DEMO_HISTORY;
      setHistory({
        temperature: source.airTempC,
        humidity: source.humidityPct,
        vpd: source.vpdKpa,
        ph: source.ph,
      });
      setHistory14({
        temperature: source.airTempC,
        humidity: source.humidityPct,
        vpd: source.vpdKpa,
        ph: source.ph,
      });
      return;
    }
    let cancelled = false;
    const metrics = ["temperature", "humidity", "vpd", "ph"] as const;
    void Promise.all(
      metrics.map(async (metric) => {
        const [day, fortnight] = await Promise.all([
          api.getHistory(metric, 24).catch(() => [] as HistoryPointDto[]),
          api.getHistory(metric, 24 * 14, { bucket: "hour" }).catch(() => [] as HistoryPointDto[]),
        ]);
        return { metric, day, fortnight };
      })
    ).then((rows) => {
      if (cancelled) return;
      const next24: Record<string, HistoryPointDto[]> = {};
      const next14: Record<string, HistoryPointDto[]> = {};
      for (const row of rows) {
        next24[row.metric] = row.day;
        next14[row.metric] = row.fortnight;
      }
      setHistory(next24);
      setHistory14(next14);
      setHistoryLoaded(true);
    }).catch(() => {
      if (!cancelled) setHistoryLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [demoMode, api]);

  const tempMetric = findMetric(dashboardMetrics, "temperature");
  const humMetric = findMetric(dashboardMetrics, "humidity");
  const vpdMetric = findMetric(dashboardMetrics, "vpd");
  const phMetric = findMetric(dashboardMetrics, "ph");
  const aqMetric = findMetric(dashboardMetrics, "airQuality");
  const ecMetric = findMetric(dashboardMetrics, "ec");

  const tempInstalled = tempMetric ? tempMetric.installed : isMetricInstalled(readings, "temperature", true);
  const humInstalled = humMetric ? humMetric.installed : isMetricInstalled(readings, "humidity", true);
  const vpdInstalled = vpdMetric ? vpdMetric.installed : isMetricInstalled(readings, "vpd", true);
  const phInstalled = phMetric ? phMetric.installed : isMetricInstalled(readings, "ph", true);
  const aqInstalled = aqMetric ? aqMetric.installed : isMetricInstalled(readings, "airQuality", true);
  const ecInstalled = ecMetric ? ecMetric.installed : isMetricInstalled(readings, "ec", readings.ecMsCm != null);
  const waterInstalled = isMetricInstalled(readings, "waterTemp", readings.waterTempC != null);
  const co2Installed = Boolean(readings.installed && readings.installed.co2);
  const reservoirInstalled = Boolean(readings.installed && (readings.installed.reservoir || readings.installed.level));

  const phQuality = readings.byMetric?.ph?.quality ?? phMetric?.quality;
  const phFault = isPhFault({
    installed: phInstalled,
    value: readings.ph,
    status: phMetric?.status,
    quality: phQuality,
  });

  const today = toIsoDate(serverClock, serverTimeZone);

  const tiles = useMemo(() => {
    const make = (
      key: string,
      label: string,
      installed: boolean,
      valueText: string,
      unit: string,
      metric: DashboardMetricDto | undefined,
      fallbackTarget: string,
      temperature: boolean,
      color: string,
      fault = false
    ) => {
      const hasValue = installed && !fault && valueText !== "—" && valueText !== "Not installed";
      const status = !installed
        ? { status: "Not installed", chipClass: "ter" as const, pill: false, triangle: false, tileClass: "" as const }
        : metricStatusView(metric, hasValue, fault);
      const spark = sparkValues(history[key] ?? [], temperature);
      const bandLow = temperature && metric?.rangeLow != null ? metric.rangeLow * (9 / 5) + 32 : metric?.rangeLow;
      const bandHigh = temperature && metric?.rangeHigh != null ? metric.rangeHigh * (9 / 5) + 32 : metric?.rangeHigh;
      const cells =
        metric?.days && metric.days.length > 0
          ? cellsFromDashboardDays(metric.days, today)
          : cellsFromHistory(history14[key] ?? [], serverClock, {
              rangeLow: metric?.rangeLow,
              rangeHigh: metric?.rangeHigh,
              warnLow: metric?.warnLow,
              warnHigh: metric?.warnHigh,
              critLow: metric?.critLow,
              critHigh: metric?.critHigh,
            });
      return {
        key,
        label,
        installed,
        valueText: !installed ? "Not installed" : fault ? "—" : valueText,
        unit: installed ? unit : "",
        target: installed ? formatTargetLine(metric, fallbackTarget, unit, temperature) : "Sensor not installed",
        status,
        spark: fault ? [] : spark,
        color,
        bandLow: bandLow ?? null,
        bandHigh: bandHigh ?? null,
        cells,
      };
    };

    return [
      make(
        "temperature",
        "Air temp",
        tempInstalled,
        formatTempF(readings.airTempC),
        "°F",
        tempMetric,
        "Target 68–75 °F",
        true,
        "#FF9F0A"
      ),
      make(
        "humidity",
        "Humidity",
        humInstalled,
        readings.humidityPct != null ? Math.round(readings.humidityPct).toString() : "—",
        "%",
        humMetric,
        "Target 50–70 %",
        false,
        "#5AC8FA"
      ),
      make(
        "vpd",
        "VPD",
        vpdInstalled,
        readings.vpdKpa != null ? readings.vpdKpa.toFixed(2) : "—",
        "kPa",
        vpdMetric,
        "Target 0.8–1.2 kPa",
        false,
        "#BF5AF2"
      ),
      make(
        "ph",
        "pH",
        phInstalled,
        readings.ph != null ? readings.ph.toFixed(1) : "—",
        "pH",
        phMetric,
        "Target 5.5–6 pH",
        false,
        "#8A95A6",
        phFault
      ),
    ];
  }, [
    history,
    history14,
    tempInstalled,
    humInstalled,
    vpdInstalled,
    phInstalled,
    readings,
    tempMetric,
    humMetric,
    vpdMetric,
    phMetric,
    phFault,
    today,
    serverClock,
  ]);

  const aqValue =
    readings.airQualitySmoothed != null
      ? Math.round(readings.airQualitySmoothed).toString()
      : readings.airQualityRaw != null
        ? Math.round(readings.airQualityRaw).toString()
        : "—";
  const aqAdvisory = readings.airQualityAdvisoryState ?? aqMetric?.advisoryState ?? "Normal";
  const aqPct = readings.airQualityPercentOfBaseline ?? aqMetric?.percentOfBaseline;

  const iconFor = (kind: string) => {
    if (isLightsKind(kind)) return LightsIcon;
    if (kind === "pump") return PumpIcon;
    if (kind === "fan") return FanIcon;
    return ExhaustIcon;
  };

  const relayCards = sortActuatorsByRelayIndex(actuators);

  if (!demoMode && !historyLoaded) {
    return (
      <LoadingBoundary state="loading" skeleton={<HomeSkeleton />} label="Loading sensors…" overlay={false}>
        {null}
      </LoadingBoundary>
    );
  }

  return (
    <div className="home-page">
      <div className="sr-only" aria-live="polite">
        {relayAnnouncement}
      </div>

      <div className="home-metrics">
        {tiles.map((tile) => (
          <section key={tile.key} className={`card home-metric ${tile.status.tileClass}`}>
            <div className="home-metric-top">
              <span className="home-metric-label">{tile.label}</span>
              <span className={`home-chip ${tile.status.chipClass}${tile.status.pill ? " pill" : ""}`}>
                {tile.status.triangle ? <WarnTriangle /> : tile.status.pill ? null : tile.status.chipClass === "ok" ? <i /> : null}
                {tile.status.status}
              </span>
            </div>
            <div className={`home-metric-val num${tile.installed && !phFaultOrNot(tile) ? "" : " muted"}`}>
              <b>{tile.valueText}</b>
              {tile.unit && <span>{tile.unit}</span>}
            </div>
            <div className="home-metric-target">{tile.target}</div>
            <Sparkline values={tile.spark} color={tile.color} bandLow={tile.bandLow} bandHigh={tile.bandHigh} />
            <DayCells cells={tile.cells} />
          </section>
        ))}
      </div>

      <div className="home-secondary">
        <section className={`card home-sec${aqInstalled ? "" : " ni"}`}>
          {aqInstalled ? (
            <>
              <div className="home-metric-top">
                <span className="home-sec-label">Air quality (MQ135)</span>
                <span className={`home-chip ${aqAdvisory === "Elevated" ? "warn" : aqAdvisory === "Calibrating" ? "ter" : "ok"}`}>
                  <i />
                  {String(aqAdvisory).toUpperCase()}
                </span>
              </div>
              <div className="home-sec-row num">
                <b>{aqValue}</b>
                {aqPct != null && <span className="pct">{aqPct.toFixed(0)}% vs 24h</span>}
              </div>
              <div className="home-sec-sub">
                {readings.airQualityBaseline24h != null
                  ? `5m median · 24h base ${Math.round(readings.airQualityBaseline24h)}`
                  : "5m rolling median"}
              </div>
            </>
          ) : (
            <>
              <div className="home-sec-label">Air quality (MQ135)</div>
              <div className="nit">Not installed</div>
              <div className="home-sec-sub">Optional air-quality sensor</div>
            </>
          )}
        </section>

        <section className={`card home-sec${ecInstalled && (readings.ecMsCm != null || readings.waterTempC != null) ? "" : " ni"}`}>
          <div className="home-sec-label">EC / Water temp</div>
          {ecInstalled && readings.ecMsCm != null ? (
            <>
              <div className="home-sec-row num">
                <b>{readings.ecMsCm.toFixed(2)}</b>
                <span className="pct">mS/cm</span>
              </div>
              <div className="home-sec-sub">
                {waterInstalled && readings.waterTempC != null ? `${formatTempF(readings.waterTempC)} °F` : "Water temp —"}
              </div>
            </>
          ) : (
            <>
              <div className="nit">Not installed</div>
              <div className="home-sec-sub">Optional reservoir probe</div>
            </>
          )}
        </section>

        <section className={`card home-sec${co2Installed ? "" : " ni reserved"}`}>
          <div className="home-sec-label">CO₂</div>
          <div className="nit">Not installed</div>
          <div className="home-sec-sub">Optional CO₂ sensor</div>
        </section>

        <section className={`card home-sec${reservoirInstalled ? "" : " ni"}`}>
          <div className="home-sec-label">Reservoir level</div>
          <div className="nit">Not installed</div>
          <div className="home-sec-sub">Optional level sensor</div>
        </section>
      </div>

      <section className="card home-relays">
        <div className="home-relays-head">
          <div>
            <h2>Relays at a glance</h2>
            <span className="home-relays-meta num">
              {connectionStatus === "connected" ? "Live" : "Last known"} · Updated {formatClock(serverClock, false, serverTimeZone)}
            </span>
          </div>
          <button type="button" className="elev home-open-controls" onClick={() => setScreen("controls")}>
            Open Controls
          </button>
        </div>
        <div className="home-relay-grid">
          {relayCards.map((act) => {
            const Icon = iconFor(act.kind);
            const command = commandFor(relayCommands, act.id);
            const pending = isPendingCommand(command) ? command : null;
            const isManual = pending ? isManualMode(pending.prevMode) : isManualMode(act.mode);
            const displayOn = pending ? pending.prevOn : act.on;
            const on = displayOn && act.online !== false;
            return (
              <div
                key={act.id}
                className={`home-relay${on ? " on" : " off"}${pending ? " relay-mini-pending" : ""}`}
                aria-busy={pending ? true : undefined}
              >
                {pending && <RelayProgressLine thin />}
                <div className="home-relay-top">
                  <span className="home-relay-name">
                    <Icon size={21} color={on ? "#2F9BFF" : "#9BA6B5"} />
                    {act.name}
                  </span>
                  <span className={`badge ${isManual ? "manual" : "auto"}`}>{isManual ? "MANUAL" : "AUTO"}</span>
                </div>
                <div className="home-relay-state">
                  {pending ? (
                    <PendingChip label={pendingChipLabel(pending, act)} />
                  ) : (
                    <>
                      <i />
                      {act.online === false ? "Offline" : act.on ? "ON" : "OFF"}
                    </>
                  )}
                </div>
                <div className="home-relay-why">
                  {pending
                    ? homePendingLine(act, pending)
                    : `Relay ${act.relayIndex} · ${act.reason || (act.on ? "Active" : "Idle")}`}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

function phFaultOrNot(tile: { key: string; installed: boolean; valueText: string }): boolean {
  return !tile.installed || tile.valueText === "—" || tile.valueText === "Not installed";
}
