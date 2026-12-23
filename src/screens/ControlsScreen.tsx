import React, { useState } from "react";
import { useApp } from "../context/AppContext";
import { ActuatorDto } from "../types/api";
import { ExhaustIcon, FanIcon, LightsIcon, PumpIcon } from "../components/Icons";
import { formatApiError } from "../utils/apiError";
import { applyOptimisticActuatorOverride, replaceActuator } from "../utils/actuatorOverride";
import { isLightsKind, sortActuatorsByRelayIndex } from "../utils/actuators";

export const ControlsScreen: React.FC = () => {
  const { demoMode, api, signalRState, actuators, setActuators, setScreen, showToast } = useApp();
  const disabled = !demoMode && signalRState === "Disconnected";
  const [commandError, setCommandError] = useState<{ actuatorId: string; message: string } | null>(
    null
  );

  const iconFor = (kind: string) => {
    if (isLightsKind(kind)) return LightsIcon;
    if (kind === "pump") return PumpIcon;
    if (kind === "fan") return FanIcon;
    return ExhaustIcon;
  };

  const relayCards = sortActuatorsByRelayIndex(actuators);

  const applyOverride = async (act: ActuatorDto, mode: "Auto" | "Manual", on?: boolean, secs = 1800) => {
    if (disabled) return;
    const previous = act;
    setCommandError(null);
    setActuators((prev) => replaceActuator(prev, applyOptimisticActuatorOverride(act, mode, on, secs)));

    if (demoMode) {
      return;
    }

    try {
      if (mode === "Auto") {
        await api.clearActuatorOverride(act.id);
      } else {
        const updated = await api.setActuatorOverride(act.id, {
          on: on ?? !act.on,
          expiresInSeconds: secs,
        });
        if (updated) {
          setActuators((prev) => replaceActuator(prev, updated));
        }
      }
    } catch (error) {
      setActuators((prev) => replaceActuator(prev, previous));
      const message = formatApiError(error);
      setCommandError({ actuatorId: act.id, message });
      showToast(message);
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16 }}>
      {relayCards.map((act) => {
        const Icon = iconFor(act.kind);
        const isManual = act.mode?.toLowerCase() === "manual";
        return (
          <section key={act.id} className="card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Icon size={20} color={act.on ? "#2F9BFF" : "#9BA6B5"} />
                <div>
                  <h2 style={{ fontSize: 18, fontWeight: 600 }}>{act.name}</h2>
                  <div className="ter" style={{ fontSize: 12 }}>
                    Relay {act.relayIndex} · Controller {act.online === false ? "offline" : "online"}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className={`badge ${isManual ? "manual" : "auto"}`}>
                  {isManual ? "MANUAL" : "AUTO"}
                </span>
                <span className={`badge ${act.online === false ? "relayOffline" : act.on ? "relayOn" : "relayOff"}`}>
                  <span className={`dot ${act.online === false ? "offline" : act.on ? "on" : "off"}`} />
                  {act.online === false ? "OFFLINE" : act.on ? "ON" : "OFF"}
                </span>
              </div>
            </div>

            {act.held && (
              <div className="badge warn" style={{ height: 30, padding: "0 10px" }}>
                Fail-safe hold: {act.heldReason || "Interlock active"}
              </div>
            )}

            {commandError?.actuatorId === act.id && (
              <div className="ctrl-command-error" role="alert">
                {commandError.message}
              </div>
            )}

            <div className="well" style={{ padding: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="sec" style={{ fontSize: 13 }}>
                {act.reason || "Following granular timer rules"}
              </span>
              <button
                type="button"
                className="acc"
                style={{ fontSize: 13, fontWeight: 600 }}
                onClick={() => setScreen("timers")}
              >
                Edit rules →
              </button>
            </div>

            <div className="seg" style={{ height: 40, width: "100%" }}>
              <button
                type="button"
                disabled={disabled}
                className={`seg-btn ${!isManual ? "sel" : ""}`}
                onClick={() => void applyOverride(act, "Auto")}
              >
                Auto · follow rules
              </button>
              <button
                type="button"
                disabled={disabled}
                className={`seg-btn ${isManual ? "sel-amber" : ""}`}
                onClick={() => void applyOverride(act, "Manual", !act.on, 1800)}
              >
                Manual
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
              <button
                type="button"
                className="elev"
                disabled={disabled}
                style={{ height: 38, fontSize: 13 }}
                onClick={() => void applyOverride(act, "Manual", true, 1800)}
              >
                Force ON
              </button>
              <button
                type="button"
                className="elev"
                disabled={disabled}
                style={{ height: 38, fontSize: 13 }}
                onClick={() => void applyOverride(act, "Manual", false, 1800)}
              >
                Force OFF
              </button>
              <button
                type="button"
                className="elev"
                disabled={disabled}
                style={{ height: 38, fontSize: 13 }}
                onClick={() => void applyOverride(act, "Manual", act.on, 1800)}
              >
                30 min
              </button>
              <button
                type="button"
                className="elev"
                disabled={disabled}
                style={{ height: 38, fontSize: 13 }}
                onClick={() => void applyOverride(act, "Manual", act.on, 3600)}
              >
                1 hour
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
};
