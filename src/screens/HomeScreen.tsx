import React from "react";
import { useApp } from "../context/AppContext";
import { formatClock, formatTempF } from "../utils/format";
import { ExhaustIcon, FanIcon, LightsIcon, PumpIcon } from "../components/Icons";

export const HomeScreen: React.FC = () => {
  const { readings, actuators, serverClock, setScreen } = useApp();

  const humHigh = (readings.humidityPct ?? 0) > 70;
  const aqAdvisory = readings.airQualityAdvisoryState ?? "Normal";
  const aqPct = readings.airQualityPercentOfBaseline;

  const metricCards = [
    {
      label: "Air temp",
      value: formatTempF(readings.airTempC),
      unit: "°F",
      status: readings.airTempC != null ? "OK" : "Offline",
      statusClass: readings.airTempC != null ? "ok" : "ter",
      sub: "Target 65–75 °F · Fruiting",
      installed: true,
    },
    {
      label: "Humidity",
      value: readings.humidityPct != null ? Math.round(readings.humidityPct).toString() : "—",
      unit: "%",
      status: readings.humidityPct == null ? "Offline" : humHigh ? "HIGH" : "OK",
      statusClass: readings.humidityPct == null ? "ter" : humHigh ? "amber" : "ok",
      sub: "Target 50–70 % · Fruiting",
      installed: true,
    },
    {
      label: "VPD",
      value: readings.vpdKpa != null ? readings.vpdKpa.toFixed(2) : "—",
      unit: "kPa",
      status: readings.vpdKpa != null ? "OK" : "Offline",
      statusClass: readings.vpdKpa != null ? "ok" : "ter",
      sub: "Target 0.5–1.1 kPa",
      installed: true,
    },
    {
      label: "pH",
      value: readings.ph != null ? readings.ph.toFixed(1) : "—",
      unit: "pH",
      status: readings.ph != null ? "OK" : "Offline",
      statusClass: readings.ph != null ? "ok" : "ter",
      sub: "Target 5.5–6.2 pH",
      installed: true,
    },
    {
      label: "Air quality (MQ135)",
      value:
        readings.airQualitySmoothed != null
          ? Math.round(readings.airQualitySmoothed).toString()
          : readings.airQualityRaw != null
            ? Math.round(readings.airQualityRaw).toString()
            : "—",
      unit: aqPct != null ? `(${aqPct.toFixed(0)}% vs 24h)` : "idx",
      status: aqAdvisory,
      statusClass:
        aqAdvisory === "Elevated" ? "amber" : aqAdvisory === "Calibrating" ? "acc" : "ok",
      sub:
        readings.airQualityBaseline24h != null
          ? `5m median · 24h base ${Math.round(readings.airQualityBaseline24h)}`
          : "5m rolling median",
      installed: true,
    },
    {
      label: "EC / Water temp",
      value: readings.ecMsCm != null ? readings.ecMsCm.toFixed(2) : "Not installed",
      unit: readings.ecMsCm != null ? "mS/cm" : "",
      status: readings.ecMsCm != null ? "OK" : "Not installed",
      statusClass: "ter",
      sub: "Optional reservoir probe",
      installed: readings.ecMsCm != null,
    },
  ];

  const iconFor = (kind: string) => {
    if (kind === "lights") return LightsIcon;
    if (kind === "pump") return PumpIcon;
    if (kind === "fan") return FanIcon;
    return ExhaustIcon;
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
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

      {/* Active Relays Summary */}
      <section className="card" style={{ padding: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div>
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>Relays at a glance</h2>
            <div className="ter num" style={{ fontSize: 12, marginTop: 2 }}>
              Live via SignalR · Updated {formatClock(serverClock)}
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

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
          {actuators.map((act) => {
            const Icon = iconFor(act.kind);
            const isManual = act.mode?.toLowerCase() === "manual";
            return (
              <div key={act.id} className="well" style={{ padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 14 }}>
                    <Icon size={16} color={act.on ? "#2F9BFF" : "#9BA6B5"} />
                    {act.name}
                  </span>
                  <span className={`badge ${isManual ? "manual" : "auto"}`}>
                    {isManual ? "MANUAL" : "AUTO"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12 }}>
                  <span className={`dot ${act.online === false ? "offline" : act.on ? "on" : "off"}`} />
                  <span style={{ fontSize: 18, fontWeight: 600 }}>
                    {act.online === false ? "Offline" : act.on ? "ON" : "OFF"}
                  </span>
                </div>
                <div className="ter" style={{ fontSize: 12, marginTop: 6 }}>
                  Relay {act.relayIndex} · {act.reason || (act.on ? "Active" : "Idle")}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
