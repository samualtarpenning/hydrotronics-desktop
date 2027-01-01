import React, { useEffect, useState } from "react";
import { useApp, useClock } from "../context/AppContext";
import { ActuatorDto } from "../types/api";
import { ExhaustIcon, FanIcon, LightsIcon, PumpIcon } from "../components/Icons";
import { isLightsKind, sortActuatorsByRelayIndex } from "../utils/actuators";
import { FriendlyError, toFriendlyError } from "../utils/friendlyError";
import { CommandErrorRow } from "../components/CommandErrorRow";
import { disabledControlTooltip } from "../utils/connectionStatus";
import { DEMO_NOW_CONTROLS } from "../utils/demoData";
import { RelayBusyGlyph, RelayProgressLine } from "../components/RelayPending";
import { LoadingBoundary } from "../components/loaders/LoadingBoundary";
import { ControlsSkeleton } from "../components/loaders/Skeleton";
import { HydroSpinner } from "../components/loaders/HydroSpinner";
import {
  RELAY_PENDING_REASON,
  commandFor,
  formatOverrideCountdown,
  isManualMode,
  isPendingCommand,
  pendingButtonLabel,
  pendingStatusRow,
  requestFromAction,
  type PendingAction,
} from "../utils/relayCommand";

interface CardCommandError {
  actuatorId: string;
  error: FriendlyError;
  retry: () => void;
}

export const ControlsScreen: React.FC = () => {
  const {
    demoMode,
    api,
    actuators,
    setActuators,
    setScreen,
    controlsPaused,
    connectionStatus,
    demoConnection,
    demoDetailsOpen,
    demoRelayShot,
    relayCommands,
    beginRelayCommand,
    markRelayHttpSuccess,
    observeRelayActuator,
    failRelayCommand,
    dismissRelayError,
    relayAnnouncement,
    relayUpdating,
    startupHydrated,
  } = useApp();
  const { nowMs } = useClock();
  const disabled = controlsPaused || relayUpdating;
  const tooltip = relayUpdating
    ? "Relay controller is updating"
    : disabled
      ? disabledControlTooltip(connectionStatus)
      : undefined;
  const describedBy = disabled ? "connection-banner" : undefined;

  const [commandError, setCommandError] = useState<CardCommandError | null>(() => {
    if (demoMode && demoConnection === "unreachable") {
      return {
        actuatorId: "act-lights",
        error: {
          kind: "unreachable",
          message: "Couldn't reach the controller. Try again.",
          code: "HTTP 502",
          at: DEMO_NOW_CONTROLS,
          canRetry: true,
        },
        retry: () => undefined,
      };
    }
    return null;
  });

  useEffect(() => {
    if (!commandError) return;
    const id = window.setTimeout(() => setCommandError(null), 30_000);
    return () => window.clearTimeout(id);
  }, [commandError]);

  const iconFor = (kind: string) => {
    if (isLightsKind(kind)) return LightsIcon;
    if (kind === "pump") return PumpIcon;
    if (kind === "fan") return FanIcon;
    return ExhaustIcon;
  };

  const relayCards = sortActuatorsByRelayIndex(actuators);

  const applyOverride = async (act: ActuatorDto, action: PendingAction) => {
    if (disabled) return;
    const current = commandFor(relayCommands, act.id);
    if (current.phase === "pending") return;

    const request = requestFromAction(act, action);
    const commandId = beginRelayCommand(act, request);
    setCommandError((prev) => (prev?.actuatorId === act.id ? null : prev));
    if (current.phase === "failed") dismissRelayError(act.id);

    if (demoMode) {
      if (demoRelayShot) return;
      const next: ActuatorDto =
        action === "auto"
          ? { ...act, mode: "auto", override: null }
          : {
              ...act,
              mode: "manual",
              on: request.targetOn ?? act.on,
              override: {
                on: request.targetOn ?? act.on,
                remainingSeconds: request.durationSeconds ?? 1800,
                untilAuto: false,
              },
            };
      setActuators((prev) => prev.map((item) => (item.id === act.id ? next : item)));
      observeRelayActuator(next, commandId);
      return;
    }

    try {
      if (action === "auto") {
        await api.clearActuatorOverride(act.id);
        markRelayHttpSuccess(act.id, commandId);
        try {
          const list = await api.getActuators();
          setActuators(list);
          const updated = list.find((item) => item.id === act.id);
          if (updated) observeRelayActuator(updated, commandId);
        } catch {
          // Timeout re-read still covers a missed live event.
        }
      } else {
        const updated = await api.setActuatorOverride(act.id, {
          on: request.targetOn ?? act.on,
          expiresInSeconds: request.durationSeconds ?? 1800,
        });
        markRelayHttpSuccess(act.id, commandId);
        if (updated) {
          setActuators((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
          observeRelayActuator(updated, commandId);
        }
      }
    } catch (error) {
      failRelayCommand(act.id, commandId, toFriendlyError(error));
    }
  };

  useEffect(() => {
    const failedIds = Object.entries(relayCommands)
      .filter(([, command]) => command.phase === "failed")
      .map(([id]) => id);
    if (failedIds.length === 0 || demoRelayShot === "timeout") return;
    const id = window.setTimeout(() => {
      for (const actuatorId of failedIds) dismissRelayError(actuatorId);
    }, 30_000);
    return () => window.clearTimeout(id);
  }, [relayCommands, dismissRelayError, demoRelayShot]);

  if (!demoMode && !startupHydrated) {
    return (
      <LoadingBoundary state="loading" skeleton={<ControlsSkeleton />} label="Loading controls…" overlay={false}>
        {null}
      </LoadingBoundary>
    );
  }

  return (
    <>
    <div className="sr-only" aria-live="polite">
      {relayAnnouncement}
    </div>
    <div
      className={disabled ? "controls-grid paused" : "controls-grid"}
      style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16, alignItems: "stretch" }}
    >
      {relayCards.map((act) => {
        const Icon = iconFor(act.kind);
        const command = commandFor(relayCommands, act.id);
        const pending = isPendingCommand(command) ? command : null;
        const confirmed = command.phase === "confirmed" ? command : null;
        const failed = command.phase === "failed" ? command : null;
        const isManual = pending
          ? isManualMode(pending.prevMode)
          : isManualMode(act.mode);
        const displayOn = pending ? pending.prevOn : act.on;
        const cardError =
          failed != null
            ? {
                actuatorId: act.id,
                error: failed.error,
                retry: () => {
                  void applyOverride(act, failed.lastAction);
                },
              }
            : commandError?.actuatorId === act.id
              ? commandError
              : null;
        const pendingLocked = pending != null;
        const reasonId = `relay-wait-${act.id}`;

        const pendingControlProps = (busy: boolean) => {
          if (disabled) {
            return {
              disabled: true,
              title: tooltip,
              "aria-describedby": describedBy,
            } as const;
          }
          if (!pendingLocked) return {};
          return {
            "aria-disabled": true as const,
            "aria-busy": busy || undefined,
            title: RELAY_PENDING_REASON,
            "aria-describedby": reasonId,
          };
        };

        const onPendingClick = (action: PendingAction) => {
          if (disabled || pendingLocked) return;
          void applyOverride(act, action);
        };

        const forceOnBusy = pending ? pendingButtonLabel(pending, "on") : null;
        const forceOffBusy = pending ? pendingButtonLabel(pending, "off") : null;
        const hold30Busy = pending ? pendingButtonLabel(pending, "hold30") : null;
        const hold60Busy = pending ? pendingButtonLabel(pending, "hold60") : null;

        const idleReason =
          act.online === false
            ? "Relay node is offline."
            : act.reason || formatOverrideCountdown(act) || "Following granular timer rules";

        return (
          <section
            key={act.id}
            className={`card${pending ? " relay-pending" : ""}${confirmed ? " relay-flash" : ""}${
              cardError ? " card-command-failed" : ""
            }`}
            style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}
            aria-busy={pending ? true : undefined}
          >
            {pending && <RelayProgressLine />}
            {pending && (
              <span id={reasonId} className="sr-only">
                {RELAY_PENDING_REASON}
              </span>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Icon size={20} color={displayOn && act.online !== false ? "#2F9BFF" : "#9BA6B5"} />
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
                {pending ? (
                  <span className="relay-switching">
                    <HydroSpinner size={22} />
                    Switching…
                  </span>
                ) : (
                  <span
                    className={`badge ${
                      act.online === false ? "relayOffline" : act.on ? "relayOn" : "relayOff"
                    }${confirmed ? " flashOn" : ""}`}
                  >
                    <span className={`dot ${act.online === false ? "offline" : act.on ? "on" : "off"}`} />
                    {act.online === false ? "OFFLINE" : act.on ? "ON" : "OFF"}
                  </span>
                )}
              </div>
            </div>

            {act.held && (
              <div className="badge warn" style={{ height: 30, padding: "0 10px" }}>
                Fail-safe hold: {act.heldReason || "Interlock active"}
              </div>
            )}

            <div className="well" style={{ padding: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className={pending ? "relay-pending-status" : "sec"} style={{ fontSize: 13 }}>
                {pending
                  ? pendingStatusRow(
                      pending,
                      demoRelayShot === "pending" ? pending.startedAt + (pending.slow ? 4_000 : 0) : nowMs
                    )
                  : idleReason}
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
                className={`seg-btn ${!isManual ? "sel" : ""}${pendingLocked ? " relay-pending-disabled" : ""}`}
                {...pendingControlProps(false)}
                onClick={() => onPendingClick("auto")}
              >
                Auto · follow rules
              </button>
              <button
                type="button"
                className={`seg-btn ${isManual ? "sel-amber" : ""}${pendingLocked ? " relay-pending-disabled" : ""}`}
                {...pendingControlProps(false)}
                onClick={() => onPendingClick("manual")}
              >
                Manual
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
              <button
                type="button"
                className={`elev${forceOnBusy ? " relay-busy" : ""}${
                  pendingLocked && !forceOnBusy ? " relay-pending-disabled" : ""
                }`}
                style={{ height: 38, fontSize: 13 }}
                {...pendingControlProps(Boolean(forceOnBusy))}
                onClick={() => onPendingClick("on")}
              >
                {forceOnBusy ? (
                  <span className="relay-busy-label">
                    <RelayBusyGlyph size={13} />
                    {forceOnBusy}
                  </span>
                ) : (
                  "Force ON"
                )}
              </button>
              <button
                type="button"
                className={`elev${forceOffBusy ? " relay-busy" : ""}${
                  pendingLocked && !forceOffBusy ? " relay-pending-disabled" : ""
                }`}
                style={{ height: 38, fontSize: 13 }}
                {...pendingControlProps(Boolean(forceOffBusy))}
                onClick={() => onPendingClick("off")}
              >
                {forceOffBusy ? (
                  <span className="relay-busy-label">
                    <RelayBusyGlyph size={13} />
                    {forceOffBusy}
                  </span>
                ) : (
                  "Force OFF"
                )}
              </button>
              <button
                type="button"
                className={`elev${hold30Busy ? " relay-busy" : ""}${
                  pendingLocked && !hold30Busy ? " relay-pending-disabled" : ""
                }`}
                style={{ height: 38, fontSize: 13 }}
                {...pendingControlProps(Boolean(hold30Busy))}
                onClick={() => onPendingClick("hold30")}
              >
                {hold30Busy ? (
                  <span className="relay-busy-label">
                    <RelayBusyGlyph size={13} />
                    {hold30Busy}
                  </span>
                ) : (
                  "30 min"
                )}
              </button>
              <button
                type="button"
                className={`elev${hold60Busy ? " relay-busy" : ""}${
                  pendingLocked && !hold60Busy ? " relay-pending-disabled" : ""
                }`}
                style={{ height: 38, fontSize: 13 }}
                {...pendingControlProps(Boolean(hold60Busy))}
                onClick={() => onPendingClick("hold60")}
              >
                {hold60Busy ? (
                  <span className="relay-busy-label">
                    <RelayBusyGlyph size={13} />
                    {hold60Busy}
                  </span>
                ) : (
                  "1 hour"
                )}
              </button>
            </div>

            {cardError && (
              <CommandErrorRow
                error={cardError.error}
                defaultExpanded={demoMode && (demoDetailsOpen || demoRelayShot === "timeout")}
                retryDisabled={
                  cardError.error.kind === "confirm_connection_lost" && connectionStatus !== "connected"
                }
                onRetry={disabled ? undefined : cardError.retry}
                onDismiss={() => {
                  if (failed) dismissRelayError(act.id);
                  setCommandError(null);
                }}
                onOpenSettings={() => setScreen("settings")}
              />
            )}
          </section>
        );
      })}
    </div>
    </>
  );
};
