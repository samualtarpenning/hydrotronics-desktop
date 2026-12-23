import React from "react";
import { useApp } from "../context/AppContext";
import { DashboardMetricDto } from "../types/api";
import { celsiusToFahrenheit, formatClock, formatTempF } from "../utils/format";
import { canonicalMetric, isMetricInstalled } from "../utils/readingsNormalize";
import { isLightsKind, sortActuatorsByRelayIndex } from "../utils/actuators";
import { ExhaustIcon, FanIcon, LightsIcon, PumpIcon } from "../components/Icons";
import { PendingChip, RelayProgressLine } from "../components/RelayPending";
import {
  commandFor,
  homePendingLine,
  isManualMode,
  isPendingCommand,
  pendingChipLabel,
} from "../utils/relayCommand";

function findMetric(metrics: DashboardMetricDto[], name: string): DashboardMetricDto | undefined {
  const key = canonicalMetric(name);
  return metrics.find((item) => canonicalMetric(item.metric) === key);
}

function formatBound(value: number | null | undefined, temperature: boolean): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  return temperature ? celsiusToFahrenheit(value).toFixed(0) : String(value);
}

function targetText(
  metric: DashboardMetricDto | undefined,
  fallback: string,
  unit: string,
  temperature = false
): string {
  const low = formatBound(metric?.rangeLow, temperature);
  const high = formatBound(metric?.rangeHigh, temperature);
  if (low && high) return `Target ${low}–${high} ${unit}`;
  if (metric?.target != null) {
    const target = formatBound(metric.target, temperature);
    return target ? `Target ${target} ${unit}` : fallback;
  }
  return fallback;
}

function statusFromMetric(
  metric: DashboardMetricDto | undefined,
  hasValue: boolean,
  fallbackOk: string
): { status: string; statusClass: string } {
  const raw = metric?.status?.trim();
  if (raw) {
    const lower = raw.toLowerCase();
    if (lower === "ok" || lower === "normal" || lower === "within") {
      return { status: "OK", statusClass: "ok" };
    }
    if (lower.includes("crit")) return { status: raw.toUpperCase(), statusClass: "danger" };
    if (lower.includes("warn") || lower === "high" || lower === "low") {
      return { status: raw.toUpperCase(), statusClass: "amber" };
    }
    return { status: raw, statusClass: "ter" };
  }
  if (!hasValue) return { status: "Offline", statusClass: "ter" };
  return { status: fallbackOk, statusClass: fallbackOk === "OK" ? "ok" : "amber" };
}

export const HomeScreen: React.FC = () => {
  const {
    readings,
    dashboardMetrics,
    actuators,
    serverClock,
    setScreen,
    connectionStatus,
    relayCommands,
    relayAnnouncement,
  } = useApp();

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

  const humHighBound = humMetric?.warnHigh ?? humMetric?.rangeHigh ?? 70;
  const humHigh = (readings.humidityPct ?? 0) > humHighBound;
  const aqAdvisory = readings.airQualityAdvisoryState ?? aqMetric?.advisoryState ?? "Normal";
  const aqPct = readings.airQualityPercentOfBaseline ?? aqMetric?.percentOfBaseline;

  const tempStatus = statusFromMetric(tempMetric, readings.airTempC != null, "OK");
  const humStatus = statusFromMetric(humMetric, readings.humidityPct != null, humHigh ? "HIGH" : "OK");
  const vpdStatus = statusFromMetric(vpdMetric, readings.vpdKpa != null, "OK");
  const phStatus = statusFromMetric(phMetric, readings.ph != null, "OK");

  const metricCards = [
    {
      label: "Air temp",
      value: tempInstalled ? formatTempF(readings.airTempC) : "Not installed",
      unit: tempInstalled ? "°F" : "",
      status: tempInstalled ? tempStatus.status : "Not installed",
      statusClass: tempInstalled ? tempStatus.statusClass : "ter",
      sub: tempInstalled ? `${targetText(tempMetric, "Target 65–75 °F · Fruiting", "°F", true)}` : "Sensor not installed",
      installed: tempInstalled,
    },
    {
      label: "Humidity",
      value: !humInstalled
        ? "Not installed"
        : readings.humidityPct != null
          ? Math.round(readings.humidityPct).toString()
          : "—",
      unit: humInstalled ? "%" : "",
      status: humInstalled ? humStatus.status : "Not installed",
      statusClass: humInstalled ? humStatus.statusClass : "ter",
      sub: humInstalled ? targetText(humMetric, "Target 50–70 % · Fruiting", "%") : "Sensor not installed",
      installed: humInstalled,
    },
    {
      label: "VPD",
      value: !vpdInstalled ? "Not installed" : readings.vpdKpa != null ? readings.vpdKpa.toFixed(2) : "—",
      unit: vpdInstalled ? "kPa" : "",
      status: vpdInstalled ? vpdStatus.status : "Not installed",
      statusClass: vpdInstalled ? vpdStatus.statusClass : "ter",
      sub: vpdInstalled ? targetText(vpdMetric, "Target 0.5–1.1 kPa", "kPa") : "Sensor not installed",
      installed: vpdInstalled,
    },
    {
      label: "pH",
      value: !phInstalled ? "Not installed" : readings.ph != null ? readings.ph.toFixed(1) : "—",
      unit: phInstalled ? "pH" : "",
      status: phInstalled ? phStatus.status : "Not installed",
      statusClass: phInstalled ? phStatus.statusClass : "ter",
      sub: phInstalled ? targetText(phMetric, "Target 5.5–6.2 pH", "pH") : "Sensor not installed",
      installed: phInstalled,
    },
    {
      label: "Air quality (MQ135)",
      value: !aqInstalled
        ? "Not installed"
        : readings.airQualitySmoothed != null
          ? Math.round(readings.airQualitySmoothed).toString()
          : readings.airQualityRaw != null
            ? Math.round(readings.airQualityRaw).toString()
            : "—",
      unit: aqInstalled ? (aqPct != null ? `(${aqPct.toFixed(0)}% vs 24h)` : "idx") : "",
      status: aqInstalled ? aqAdvisory : "Not installed",
      statusClass: !aqInstalled
        ? "ter"
        : aqAdvisory === "Elevated"
          ? "amber"
          : aqAdvisory === "Calibrating"
            ? "acc"
            : "ok",
      sub: !aqInstalled
        ? "Sensor not installed"
        : readings.airQualityBaseline24h != null
          ? `5m median · 24h base ${Math.round(readings.airQualityBaseline24h)}`
          : "5m rolling median",
      installed: aqInstalled,
    },
    {
      label: "EC / Water temp",
      value: ecInstalled && readings.ecMsCm != null ? readings.ecMsCm.toFixed(2) : "Not installed",
      unit: ecInstalled && readings.ecMsCm != null ? "mS/cm" : "",
      status: ecInstalled && readings.ecMsCm != null ? "OK" : "Not installed",
      statusClass: "ter",
      sub: ecInstalled
        ? targetText(ecMetric, "Optional reservoir probe", "mS/cm")
        : "Optional reservoir probe",
      installed: Boolean(ecInstalled && readings.ecMsCm != null),
    },
  ];

  const iconFor = (kind: string) => {
    if (isLightsKind(kind)) return LightsIcon;
    if (kind === "pump") return PumpIcon;
    if (kind === "fan") return FanIcon;
    return ExhaustIcon;
  };

  const relayCards = sortActuatorsByRelayIndex(actuators);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="sr-only" aria-live="polite">
        {relayAnnouncement}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14 }}>
        {metricCards.map((c) => (
          <section key={c.label} className="card" style={{ padding: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="sec" style={{ fontSize: 13, fontWeight: 500 }}>
                {c.label}
              </span>
              <span className={c.statusClass} style={{ fontSize: 12, fontWeight: 700 }}>
                {c.status}
              </span>
            </div>
            <div
              className={`num ${c.installed ? "" : "ter"}`}
              style={{
                fontSize: c.installed ? 32 : 20,
                fontWeight: 600,
                marginTop: 10,
                minHeight: 40,
                display: "flex",
                alignItems: "baseline",
                gap: 6,
              }}
            >
              <span>{c.value}</span>
              {c.unit && (
                <span className="sec" style={{ fontSize: 14, fontWeight: 500 }}>
                  {c.unit}
                </span>
              )}
            </div>
            <div className="ter" style={{ fontSize: 12, marginTop: 8 }}>
              {c.sub}
            </div>
          </section>
        ))}
      </div>

      <section className="card" style={{ padding: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div>
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>Relays at a glance</h2>
            <div className="ter num" style={{ fontSize: 12, marginTop: 2 }}>
              {connectionStatus === "connected" ? "Live" : "Last known"} · Updated {formatClock(serverClock)}
            </div>
          </div>
          <button
            type="button"
            className="elev"
            style={{ height: 34, padding: "0 14px", fontSize: 13 }}
            onClick={() => setScreen("controls")}
          >
            Open Controls
          </button>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${Math.max(relayCards.length, 1)}, minmax(0, 1fr))`,
            gap: 12,
          }}
        >
          {relayCards.map((act) => {
            const Icon = iconFor(act.kind);
            const command = commandFor(relayCommands, act.id);
            const pending = isPendingCommand(command) ? command : null;
            const isManual = pending ? isManualMode(pending.prevMode) : isManualMode(act.mode);
            const displayOn = pending ? pending.prevOn : act.on;
            return (
              <div
                key={act.id}
                className={`well${pending ? " relay-mini-pending" : ""}`}
                style={{ padding: 14 }}
                aria-busy={pending ? true : undefined}
              >
                {pending && <RelayProgressLine thin />}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 14 }}>
                    <Icon size={16} color={displayOn && act.online !== false ? "#2F9BFF" : "#9BA6B5"} />
                    {act.name}
                  </span>
                  <span className={`badge ${isManual ? "manual" : "auto"}`}>
                    {isManual ? "MANUAL" : "AUTO"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, minHeight: 24 }}>
                  {pending ? (
                    <PendingChip label={pendingChipLabel(pending, act)} />
                  ) : (
                    <>
                      <span className={`dot ${act.online === false ? "offline" : act.on ? "on" : "off"}`} />
                      <span style={{ fontSize: 18, fontWeight: 600 }}>
                        {act.online === false ? "Offline" : act.on ? "ON" : "OFF"}
                      </span>
                    </>
                  )}
                </div>
                <div className="ter" style={{ fontSize: 12, marginTop: 6, lineHeight: "16px" }}>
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
