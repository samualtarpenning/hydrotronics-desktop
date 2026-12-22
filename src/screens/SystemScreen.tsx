import React from "react";
import { useApp } from "../context/AppContext";
import { formatClock, formatServerVersion } from "../utils/format";

export const SystemScreen: React.FC = () => {
  const { signalRState, systemStatus, serverClock, latencyMs, actuators, config } = useApp();
  const isConnected = signalRState === "Connected";

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16 }}>
      <section className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Connection &amp; Server</h2>

        <div className="well" style={{ padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="sec" style={{ fontSize: 14 }}>SignalR Live Hub</span>
          <span className={`badge ${isConnected ? "ok" : signalRState === "Disconnected" ? "relayOffline" : "warn"}`}>
            <span className={`dot ${isConnected ? "ok" : signalRState === "Disconnected" ? "offline" : "amber"}`} />
            {signalRState}
          </span>
        </div>

        <div className="well" style={{ padding: 14, display: "flex", justifyContent: "space-between" }}>
          <span className="sec" style={{ fontSize: 14 }}>Server version</span>
          <span className="num" style={{ fontWeight: 600 }}>{formatServerVersion(systemStatus.version)}</span>
        </div>

        <div className="well" style={{ padding: 14, display: "flex", justifyContent: "space-between" }}>
          <span className="sec" style={{ fontSize: 14 }}>Server-synced clock</span>
          <span className="num" style={{ fontWeight: 600 }}>{formatClock(serverClock, true)}</span>
        </div>

        <div className="well" style={{ padding: 14, display: "flex", justifyContent: "space-between" }}>
          <span className="sec" style={{ fontSize: 14 }}>Cloudflare endpoint</span>
          <span className="sec" style={{ fontSize: 13 }}>{config.apiBaseUrl}</span>
        </div>

        <div className="well" style={{ padding: 14, display: "flex", justifyContent: "space-between" }}>
          <span className="sec" style={{ fontSize: 14 }}>Cloudflare latency</span>
          <span className="num" style={{ fontWeight: 600 }}>{latencyMs} ms</span>
        </div>
      </section>

      <section className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Hardware &amp; Relays</h2>

        <div className="well" style={{ padding: 14, display: "flex", justifyContent: "space-between" }}>
          <span className="sec" style={{ fontSize: 14 }}>ESP8266 Relay Node</span>
          <span className={`badge ${systemStatus.esp8266Online !== false ? "ok" : "relayOffline"}`}>
            {systemStatus.esp8266Online !== false ? "ONLINE" : "OFFLINE"}
          </span>
        </div>

        <div className="well" style={{ padding: 14, display: "flex", justifyContent: "space-between" }}>
          <span className="sec" style={{ fontSize: 14 }}>TimersService (port 8081)</span>
          <span className={`badge ${systemStatus.timersServiceHealthy !== false ? "ok" : "warn"}`}>
            {systemStatus.timersServiceHealthy !== false ? "HEALTHY" : "CHECK"}
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {actuators.map((a) => (
            <div key={a.id} className="well" style={{ padding: "10px 14px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 14, fontWeight: 500 }}>
                Relay {a.relayIndex} · {a.name}
              </span>
              <span className={`badge ${a.on ? "relayOn" : "relayOff"}`}>
                <span className={`dot ${a.on ? "on" : "off"}`} />
                {a.on ? "ON" : "OFF"} · {a.mode.toUpperCase()}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
