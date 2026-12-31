import React, { useMemo, useState } from "react";
import { useApp } from "../context/AppContext";
import { formatClock, formatShortDate } from "../utils/format";
import { toFriendlyError } from "../utils/friendlyError";
import { disabledControlTooltip } from "../utils/connectionStatus";

export const AlarmsScreen: React.FC = () => {
  const { demoMode, api, alerts, setAlerts, refreshAlerts, controlsPaused, connectionStatus, serverTimeZone } = useApp();
  const [tab, setTab] = useState<"active" | "history">("active");
  const [ackError, setAckError] = useState<string | null>(null);
  const disabled = controlsPaused;
  const tooltip = disabled ? disabledControlTooltip(connectionStatus) : undefined;

  const activeAlerts = useMemo(
    () => alerts.filter((a) => !a.acknowledgedAtUtc && !a.clearedAtUtc),
    [alerts]
  );

  const historyAlerts = useMemo(
    () => alerts.filter((a) => Boolean(a.acknowledgedAtUtc || a.clearedAtUtc)),
    [alerts]
  );

  const shown = tab === "active" ? activeAlerts : historyAlerts;

  const handleAck = async (id: string) => {
    if (disabled) return;
    const nowIso = new Date().toISOString();
    setAckError(null);
    setAlerts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, acknowledgedAtUtc: nowIso } : a))
    );
    if (!demoMode) {
      try {
        await api.acknowledgeAlert(id);
        await refreshAlerts();
      } catch (error) {
        setAckError(toFriendlyError(error).message);
      }
    }
  };

  const handleAckAll = async () => {
    if (disabled) return;
    const nowIso = new Date().toISOString();
    setAckError(null);
    setAlerts((prev) =>
      prev.map((a) => (a.acknowledgedAtUtc ? a : { ...a, acknowledgedAtUtc: nowIso }))
    );
    if (!demoMode) {
      try {
        await api.acknowledgeAllAlerts();
        await refreshAlerts();
      } catch (error) {
        setAckError(toFriendlyError(error).message);
      }
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div className="seg" style={{ height: 44, width: 280 }}>
          <button
            type="button"
            className={`seg-btn ${tab === "active" ? "sel" : ""}`}
            onClick={() => setTab("active")}
          >
            Active ({activeAlerts.length})
          </button>
          <button
            type="button"
            className={`seg-btn ${tab === "history" ? "sel" : ""}`}
            onClick={() => setTab("history")}
          >
            History ({historyAlerts.length})
          </button>
        </div>

        {tab === "active" && activeAlerts.length > 0 && (
          <button
            type="button"
            className="elev"
            style={{ height: 40, padding: "0 16px", fontSize: 13 }}
            disabled={disabled}
            title={tooltip}
            aria-describedby={disabled ? "connection-banner" : undefined}
            onClick={() => void handleAckAll()}
          >
            Acknowledge all
          </button>
        )}
      </div>

      {ackError && (
        <div className="danger" role="alert" style={{ fontSize: 13, fontWeight: 600 }}>
          {ackError}
        </div>
      )}

      <section className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        {shown.length === 0 ? (
          <div className="sec" style={{ padding: 30, textAlign: "center", fontSize: 14 }}>
            {tab === "active" ? "No active unacknowledged alarms." : "No alarm history yet."}
          </div>
        ) : (
          shown.map((a) => {
            const dt = new Date(a.createdAtUtc);
            return (
              <div
                key={a.id}
                className="well"
                style={{
                  padding: "14px 16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 16,
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      className={`badge ${
                        a.severity === "critical"
                          ? "relayOffline"
                          : a.severity === "warning"
                            ? "warn"
                            : "auto"
                      }`}
                    >
                      {a.severity.toUpperCase()}
                    </span>
                    <span style={{ fontSize: 15, fontWeight: 600 }}>
                      {a.title || a.message}
                    </span>
                  </div>
                  <div className="sec" style={{ fontSize: 13, marginTop: 4 }}>
                    {a.message}
                  </div>
                  <div className="ter num" style={{ fontSize: 12, marginTop: 4 }}>
                    {formatShortDate(dt, serverTimeZone)} · {formatClock(dt, false, serverTimeZone)}
                    {a.acknowledgedAtUtc ? " · Acknowledged" : ""}
                  </div>
                </div>

                {!a.acknowledgedAtUtc && (
                  <button
                    type="button"
                    className="primary"
                    style={{ height: 36, padding: "0 16px", fontSize: 13, flex: "none" }}
                    disabled={disabled}
                    title={tooltip}
                    aria-describedby={disabled ? "connection-banner" : undefined}
                    onClick={() => void handleAck(a.id)}
                  >
                    Acknowledge
                  </button>
                )}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
};
