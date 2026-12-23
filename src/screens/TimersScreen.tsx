import React, { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext";
import { DayCode, DeviceKind, TimerPreviewSegment, TimerRuleDto } from "../types/api";
import { formatClock, formatShortDate } from "../utils/format";
import {
  ALL_DAYS,
  checkRuleOverlaps,
  computeRuleDailySummary,
  DAY_LABELS,
  formatDaysSummary,
  formatHmsString,
  getRuleActiveSpans,
  normalizeTimerPreview,
  offSecondsToRepeatEvery,
  parseHmsString,
  repeatEveryToOffSeconds,
  sameDeviceKind,
} from "../utils/timers";
import { HmsInput } from "../components/HmsInput";
import { ExhaustIcon, FanIcon, LightsIcon, PumpIcon } from "../components/Icons";
import { applyOptimisticActuatorOverride, replaceActuator } from "../utils/actuatorOverride";
import { resolveActuatorForTimerDevice } from "../utils/actuators";
import { FriendlyError, toFriendlyError } from "../utils/friendlyError";
import { CommandErrorRow } from "../components/CommandErrorRow";

const DEVICE_ORDER: {
  kind: DeviceKind;
  label: string;
  icon: React.FC<{ size?: number; color?: string }>;
}[] = [
  { kind: "lights", label: "Lights", icon: LightsIcon },
  { kind: "pump", label: "Pumps", icon: PumpIcon },
  { kind: "fan", label: "Fans", icon: FanIcon },
  { kind: "exhaust", label: "Exhaust", icon: ExhaustIcon },
];

function renderIntervalTicks(startSec: number, endSec: number, cycleSec: number): number[] {
  const safeCycle = Math.max(60, cycleSec);
  const ticks: number[] = [];
  for (let s = startSec; s < endSec; s += safeCycle) {
    ticks.push(s);
    if (ticks.length > 140) break;
  }
  return ticks;
}

export const TimersScreen: React.FC = () => {
  const {
    demoMode,
    api,
    serverClock,
    actuators,
    setActuators,
    timerRules,
    setTimerRules,
    timerPreview,
    timerLoadError,
    clearTimerLoadError,
    refreshTimers,
    controlsPaused,
    setScreen,
  } = useApp();

  const isDisconnected = controlsPaused;

  const [selectedDevice, setSelectedDevice] = useState<DeviceKind>("pump");
  const deviceRules = useMemo(
    () =>
      timerRules
        .filter((r) => sameDeviceKind(r.deviceKind, selectedDevice))
        .sort((a, b) => a.priority - b.priority),
    [timerRules, selectedDevice]
  );

  const [selectedRuleId, setSelectedRuleId] = useState<string>("rule-pump-1");
  const selectedRule = useMemo(
    () => deviceRules.find((r) => r.id === selectedRuleId) ?? deviceRules[0] ?? null,
    [deviceRules, selectedRuleId]
  );

  const [draft, setDraft] = useState<TimerRuleDto | null>(selectedRule);
  const [dirty, setDirty] = useState<boolean>(demoMode); // In demo mode, show mockup state
  const [saving, setSaving] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<FriendlyError | null>(null);
  const [conflictRuleIds, setConflictRuleIds] = useState<string[]>([]);
  const lastOverrideRef = React.useRef<{ mode: "Auto" | "Manual"; forceOn?: boolean; durationSec: number } | null>(null);

  useEffect(() => {
    if (selectedRule) {
      setDraft({ ...selectedRule });
      setDirty(demoMode && selectedRule.id === "rule-pump-1");
      setSelectedRuleId(selectedRule.id);
    } else {
      setDraft(null);
      setDirty(false);
    }
  }, [selectedRule?.id, selectedDevice]);

  // Keyboard shortcuts: Ctrl+S saves, Esc reverts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (dirty && draft && !isDisconnected) {
          void handleSave();
        }
      } else if (e.key === "Escape" && dirty && selectedRule) {
        setDraft({ ...selectedRule });
        setDirty(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dirty, draft, selectedRule, isDisconnected]);

  const nowSeconds =
    serverClock.getHours() * 3600 +
    serverClock.getMinutes() * 60 +
    serverClock.getSeconds();
  const nowPct = (nowSeconds / 86400) * 100;

  const selectedActuator = useMemo(
    () => resolveActuatorForTimerDevice(actuators, selectedDevice),
    [actuators, selectedDevice]
  );

  const normalizedPreview = useMemo(
    () => (timerPreview ? normalizeTimerPreview(timerPreview) : null),
    [timerPreview]
  );

  const selectedDevicePreview = useMemo(
    () => normalizedPreview?.devices.find((d) => sameDeviceKind(d.deviceKind, selectedDevice)),
    [normalizedPreview, selectedDevice]
  );

  const overlapResult = useMemo(() => {
    if (!draft) return { hasOverlap: false, message: "Overlap check · —" };
    return checkRuleOverlaps(draft, timerRules);
  }, [draft, timerRules]);

  const dailySummary = useMemo(
    () => (draft ? computeRuleDailySummary(draft) : { pulses: 0, totalOnSeconds: 0, summaryText: "" }),
    [draft]
  );

  const updateDraft = (patch: Partial<TimerRuleDto>) => {
    if (!draft || isDisconnected) return;
    setDraft({ ...draft, ...patch });
    setDirty(true);
    setStatusMsg(null);
    setConflictRuleIds([]);
  };

  const showTimerError = (error: unknown) => {
    const friendly = toFriendlyError(error, new Date(), { timer: true });
    setStatusMsg(friendly.message);
    setConflictRuleIds(friendly.conflictingRuleIds ?? []);
  };

  const handleToggleRuleEnabled = async (rule: TimerRuleDto, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isDisconnected) return;
    const nextEnabled = !rule.enabled;
    setTimerRules((prev) =>
      prev.map((r) => (r.id === rule.id ? { ...r, enabled: nextEnabled } : r))
    );
    if (draft && draft.id === rule.id) {
      setDraft({ ...draft, enabled: nextEnabled });
    }
    if (!demoMode) {
      try {
        await api.setTimerRuleEnabled(rule.id, nextEnabled);
        await refreshTimers().catch(() => undefined);
      } catch (error) {
        showTimerError(error);
      }
    }
  };

  const handleAddRule = async () => {
    if (isDisconnected || deviceRules.length >= 8) return;
    const nextPriority = deviceRules.length + 1;
    const newRuleBase: Omit<TimerRuleDto, "id"> = {
      actuatorId: null,
      deviceKind: selectedDevice,
      name: `Rule ${nextPriority}`,
      enabled: true,
      priority: nextPriority,
      mode: "Window",
      daysOfWeek: [...ALL_DAYS],
      startTime: "08:00:00",
      endTime: "18:00:00",
      desiredOn: true,
      onSeconds: null,
      offSeconds: null,
      windowStart: null,
      windowEnd: null,
      followPhotoperiod: false,
    };

    if (demoMode) {
      const created: TimerRuleDto = { ...newRuleBase, id: `rule-${Date.now()}` };
      setTimerRules((prev) => [...prev, created]);
      setSelectedRuleId(created.id);
      return;
    }

    try {
      const created = await api.createTimerRule(newRuleBase);
      setTimerRules((prev) => [...prev, created]);
      setSelectedRuleId(created.id);
      setConflictRuleIds([]);
      await refreshTimers().catch(() => undefined);
    } catch (error) {
      showTimerError(error);
    }
  };

  const handleSave = async () => {
    if (!draft || isDisconnected) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      if (demoMode) {
        setTimerRules((prev) => prev.map((r) => (r.id === draft.id ? draft : r)));
        setDirty(false);
        setSaving(false);
        return;
      }
      const saved = await api.updateTimerRule(draft.id, draft);
      setTimerRules((prev) => prev.map((r) => (r.id === saved.id ? saved : r)));
      setDraft(saved);
      setDirty(false);
      setConflictRuleIds([]);
      await refreshTimers().catch(() => undefined);
    } catch (error) {
      showTimerError(error);
    } finally {
      setSaving(false);
    }
  };

  const handleRevert = () => {
    if (!selectedRule) return;
    setDraft({ ...selectedRule });
    setDirty(false);
    setStatusMsg(null);
    setConflictRuleIds([]);
  };

  const handleOverrideMode = async (mode: "Auto" | "Manual", forceOn?: boolean, durationSec = 1800) => {
    if (!selectedActuator || isDisconnected) return;
    const previous = selectedActuator;
    setStatusMsg(null);
    lastOverrideRef.current = { mode, forceOn, durationSec };
    setActuators((prev) =>
      replaceActuator(prev, applyOptimisticActuatorOverride(selectedActuator, mode, forceOn, durationSec))
    );
    if (demoMode) {
      setCommandError(null);
      return;
    }
    try {
      if (mode === "Auto") {
        await api.clearActuatorOverride(selectedActuator.id);
      } else {
        const updated = await api.setActuatorOverride(selectedActuator.id, {
          on: forceOn ?? selectedActuator.on,
          expiresInSeconds: durationSec,
        });
        if (updated) {
          setActuators((prev) => replaceActuator(prev, updated));
        }
      }
      setCommandError(null);
    } catch (error) {
      setActuators((prev) => replaceActuator(prev, previous));
      setCommandError(toFriendlyError(error));
    }
  };

  const toggleDay = (day: DayCode) => {
    if (!draft || isDisconnected) return;
    const current = draft.daysOfWeek && draft.daysOfWeek.length > 0 ? draft.daysOfWeek : [...ALL_DAYS];
    const has = current.includes(day);
    const next = has ? current.filter((d) => d !== day) : [...current, day];
    if (next.length === 0) return; // Keep at least 1 day selected
    updateDraft({ daysOfWeek: next });
  };

  const renderLaneSegments = (segments: TimerPreviewSegment[], isManual: boolean) => {
    return segments.map((seg, idx) => {
      const leftPct = (seg.startSecond / 86400) * 100;
      const widthPct = Math.max(0.5, ((seg.endSecond - seg.startSecond) / 86400) * 100);

      if (!seg.on && seg.mode !== "OverrideOn" && seg.mode !== "OverrideOff") {
        return null;
      }

      if (seg.mode === "OverrideOn" || seg.mode === "OverrideOff") {
        return (
          <div
            key={idx}
            className="manual-hatch"
            style={{
              position: "absolute",
              left: `${leftPct}%`,
              width: `${widthPct}%`,
              top: 6,
              bottom: 6,
              borderRadius: 6,
              display: "flex",
              alignItems: "center",
              paddingLeft: 8,
              overflow: "hidden",
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 600, color: "#FF9F0A", whiteSpace: "nowrap" }}>
              {seg.label || (seg.mode === "OverrideOn" ? "Manual ON" : "Manual OFF")}
            </span>
          </div>
        );
      }

      if (seg.mode === "Window") {
        return (
          <div
            key={idx}
            style={{
              position: "absolute",
              left: `${leftPct}%`,
              width: `${widthPct}%`,
              top: 6,
              bottom: 6,
              borderRadius: 6,
              background: isManual ? "rgba(0, 113, 227, 0.38)" : "#0071E3",
              border: isManual ? "1px solid rgba(47, 155, 255, 0.4)" : "1px solid #2F9BFF",
              display: "flex",
              alignItems: "center",
              paddingLeft: 8,
              overflow: "hidden",
            }}
          >
            {seg.label && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: isManual ? "#9BA6B5" : "#FFFFFF",
                  whiteSpace: "nowrap",
                }}
              >
                {seg.label}
              </span>
            )}
          </div>
        );
      }

      // Live interval previews already emit one span per ON pulse.
      if (seg.onSeconds == null && seg.offSeconds == null) {
        return (
          <div
            key={idx}
            style={{
              position: "absolute",
              left: `${leftPct}%`,
              width: `${widthPct}%`,
              top: 6,
              bottom: 6,
              borderRadius: 4,
              background: isManual ? "rgba(0, 113, 227, 0.38)" : "#2F9BFF",
              opacity: isManual ? 0.5 : 1,
            }}
          />
        );
      }

      // Interval pulses
      const cycle = (seg.onSeconds ?? 45) + (seg.offSeconds ?? 855);
      const ticks = renderIntervalTicks(seg.startSecond, seg.endSecond, cycle);
      return (
        <div
          key={idx}
          style={{
            position: "absolute",
            left: `${leftPct}%`,
            width: `${widthPct}%`,
            top: 6,
            bottom: 6,
            borderRadius: 6,
            background: "rgba(15, 35, 64, 0.55)",
            border: "1px solid rgba(31, 76, 133, 0.65)",
            opacity: isManual ? 0.5 : 1,
            overflow: "hidden",
          }}
        >
          {ticks.map((t, tIdx) => {
            const relPct = ((t - seg.startSecond) / Math.max(1, seg.endSecond - seg.startSecond)) * 100;
            return (
              <span
                key={tIdx}
                style={{
                  position: "absolute",
                  left: `${relPct}%`,
                  top: 3,
                  bottom: 3,
                  width: 2,
                  borderRadius: 1,
                  background: "#2F9BFF",
                }}
              />
            );
          })}
        </div>
      );
    });
  };

  const draftOnSec = draft?.onSeconds ?? 45;
  const draftOffSec = draft?.offSeconds ?? 855;
  const draftRepeatSec = offSecondsToRepeatEvery(draftOnSec, draftOffSec);
  const draftStartSec = parseHmsString(
    draft?.mode === "Window" ? draft.startTime : draft?.windowStart
  );
  const draftEndSec = parseHmsString(
    draft?.mode === "Window" ? draft.endTime : draft?.windowEnd
  );
  const draftSpans = draft ? getRuleActiveSpans(draft) : [];

  const SelectedIcon =
    DEVICE_ORDER.find((d) => d.kind === selectedDevice)?.icon ?? PumpIcon;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, height: "100%" }}>
      {timerLoadError && (
        <CommandErrorRow
          error={timerLoadError}
          onRetry={() => {
            void refreshTimers().catch(() => undefined);
          }}
          onDismiss={clearTimerLoadError}
          onOpenSettings={() => setScreen("settings")}
        />
      )}
      {/* Top Card: Today · all devices (24h timeline) */}
      <section className="card" style={{ padding: "14px 18px 12px" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 24,
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>Today · all devices</h2>
            <span className="ter" style={{ fontSize: 13 }}>
              {formatShortDate(serverClock)}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 12, color: "#9BA6B5" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 14, height: 8, borderRadius: 3, background: "#0071E3" }} />
              Window ON
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span style={{ display: "inline-flex", gap: 2 }}>
                <span style={{ width: 2, height: 10, background: "#2F9BFF" }} />
                <span style={{ width: 2, height: 10, background: "#2F9BFF" }} />
                <span style={{ width: 2, height: 10, background: "#2F9BFF" }} />
              </span>
              Interval pulses
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span className="manual-hatch" style={{ width: 14, height: 8, borderRadius: 2 }} />
              Manual override
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 2, height: 12, background: "#F5F7FA" }} />
              Now
            </span>
          </div>
        </div>

        {/* 4 Device Lanes */}
        <div style={{ position: "relative" }}>
          {/* Now tag positioned above track column */}
          <div
            style={{
              marginLeft: 196,
              position: "relative",
              height: 0,
            }}
          >
            <div
              className="num"
              style={{
                position: "absolute",
                left: `${nowPct}%`,
                top: -20,
                transform: "translateX(-50%)",
                background: "#F5F7FA",
                color: "#0A0D12",
                fontSize: 11,
                fontWeight: 700,
                padding: "2px 7px",
                borderRadius: 5,
                whiteSpace: "nowrap",
                zIndex: 5,
              }}
            >
              Now {formatClock(serverClock)}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 4, position: "relative" }}>
            {DEVICE_ORDER.map((dev) => {
              const Icon = dev.icon;
              const act = resolveActuatorForTimerDevice(actuators, dev.kind);
              const isSelected = selectedDevice === dev.kind;
              const isManual = act?.mode?.toLowerCase() === "manual";
              const isOnline = act?.online !== false;
              const isOn = Boolean(act?.on);
              const previewDev = normalizedPreview?.devices.find((d) =>
                sameDeviceKind(d.deviceKind, dev.kind)
              );

              return (
                <div
                  key={dev.kind}
                  onClick={() => setSelectedDevice(dev.kind)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    height: 38,
                    borderRadius: 8,
                    background: isSelected ? "rgba(15, 35, 64, 0.72)" : "transparent",
                    cursor: "pointer",
                    paddingLeft: 8,
                    paddingRight: 4,
                  }}
                >
                  {/* Label column 188px */}
                  <div
                    style={{
                      width: 188,
                      minWidth: 188,
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      paddingRight: 10,
                    }}
                  >
                    <Icon size={15} color={isSelected ? "#2F9BFF" : "#9BA6B5"} />
                    <span
                      style={{
                        fontSize: 14,
                        fontWeight: 600,
                        color: "#F5F7FA",
                        width: 58,
                      }}
                    >
                      {dev.label}
                    </span>
                    <span
                      className={`dot ${!isOnline ? "offline" : isOn ? "on" : "off"}`}
                    />
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: !isOnline ? "#FF453A" : isOn ? "#F5F7FA" : "#9BA6B5",
                        width: 28,
                      }}
                    >
                      {!isOnline ? "OFF" : isOn ? "ON" : "OFF"}
                    </span>
                    <span className={`badge ${isManual ? "manual" : "auto"}`} style={{ height: 21, fontSize: 10 }}>
                      {isManual ? "MANUAL" : "AUTO"}
                    </span>
                  </div>

                  {/* 24h Track */}
                  <div
                    style={{
                      flex: 1,
                      height: 32,
                      position: "relative",
                      background: "#0D1117",
                      borderRadius: 6,
                      border: "1px solid #1C232D",
                      overflow: "hidden",
                    }}
                  >
                    {/* Night shading: 00:00–06:00 and 20:00–24:00 */}
                    <div
                      style={{
                        position: "absolute",
                        left: 0,
                        width: "25%",
                        top: 0,
                        bottom: 0,
                        background: "#06080B",
                      }}
                    />
                    <div
                      style={{
                        position: "absolute",
                        left: "83.333%",
                        right: 0,
                        top: 0,
                        bottom: 0,
                        background: "#06080B",
                      }}
                    />

                    {renderLaneSegments(previewDev?.segments ?? [], isManual)}
                  </div>
                </div>
              );
            })}

            {/* Full-height white Now vertical line across all 4 lanes */}
            <div
              style={{
                position: "absolute",
                left: `calc(196px + (100% - 200px) * ${nowPct / 100})`,
                top: 0,
                bottom: 0,
                width: 2,
                background: "#F5F7FA",
                pointerEvents: "none",
                zIndex: 4,
              }}
            />
          </div>

          {/* 3-hour Axis */}
          <div
            className="num"
            style={{
              marginLeft: 196,
              marginTop: 6,
              display: "flex",
              justifyContent: "space-between",
              fontSize: 11,
              color: "#7A8596",
              paddingRight: 4,
            }}
          >
            {["12 AM", "3 AM", "6 AM", "9 AM", "12 PM", "3 PM", "6 PM", "9 PM", "12 AM"].map(
              (lbl, idx) => (
                <span key={idx}>{lbl}</span>
              )
            )}
          </div>
        </div>
      </section>

      {/* Bottom Split: Left Panel (360px) + Right Panel (Rule Editor) */}
      <div style={{ display: "flex", gap: 12, flex: 1, minHeight: 0 }}>
        {/* Left Panel: Selected device rules + Manual override */}
        <section
          className="card"
          style={{
            width: 360,
            minWidth: 360,
            padding: 16,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <SelectedIcon size={18} color="#9BA6B5" />
              <h3 style={{ fontSize: 18, fontWeight: 600 }}>
                {DEVICE_ORDER.find((d) => d.kind === selectedDevice)?.label}
              </h3>
              <span
                className={`badge ${
                  selectedActuator?.mode?.toLowerCase() === "manual" ? "manual" : "auto"
                }`}
              >
                {selectedActuator?.mode?.toLowerCase() === "manual" ? "MANUAL" : "AUTO"}
              </span>
            </div>

            <span
              className={`badge ${
                selectedActuator?.online === false
                  ? "relayOffline"
                  : selectedActuator?.on
                    ? "relayOn"
                    : "relayOff"
              }`}
            >
              <span
                className={`dot ${
                  selectedActuator?.online === false
                    ? "offline"
                    : selectedActuator?.on
                      ? "on"
                      : "off"
                }`}
              />
              {selectedActuator?.online === false
                ? "Relay OFFLINE"
                : selectedActuator?.on
                  ? "Relay ON"
                  : "Relay OFF"}
            </span>
          </div>

          <div className="ter num" style={{ fontSize: 12 }}>
            Relay {selectedActuator?.relayIndex ?? 0} ·{" "}
            {selectedActuator?.on ? "ON" : "OFF"} since {formatClock(serverClock)}
            {selectedDevicePreview?.nextChangeLabel
              ? ` · ${selectedDevicePreview.nextChangeLabel}`
              : ""}
          </div>

          {/* Rules List */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              flex: 1,
              overflowY: "auto",
            }}
          >
            {deviceRules.map((rule) => {
              const isSel = rule.id === selectedRule?.id;
              const isConflict = conflictRuleIds.includes(rule.id);
              const repeat = offSecondsToRepeatEvery(rule.onSeconds ?? 45, rule.offSeconds ?? 855);
              const line1 =
                rule.mode === "Interval"
                  ? `ON ${formatHmsString(rule.onSeconds ?? 45)} · every ${formatHmsString(repeat)}`
                  : `Window · ON ${rule.startTime ?? "06:00:00"} – ${rule.endTime ?? "20:00:00"}`;
              const line2 =
                rule.mode === "Interval"
                  ? `${rule.windowStart ?? "00:00:00"} – ${rule.windowEnd ?? "24:00:00"} · ${
                      formatDaysSummary(rule.daysOfWeek) === "Every day"
                        ? "Daily"
                        : formatDaysSummary(rule.daysOfWeek)
                    }`
                  : formatDaysSummary(rule.daysOfWeek);

              return (
                <div
                  key={rule.id}
                  onClick={() => setSelectedRuleId(rule.id)}
                  style={{
                    minHeight: 70,
                    padding: "10px 12px",
                    borderRadius: 11,
                    background: isSel ? "#0F2340" : "#0D1117",
                    border: isConflict
                      ? "1.5px solid #FF453A"
                      : isSel
                        ? "1.5px solid #0A84FF"
                        : "1px solid #232B36",
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    cursor: "pointer",
                  }}
                >
                  <div
                    className="num"
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      background: isSel ? "#173763" : "#1A222E",
                      border: "1px solid #2C4A75",
                      color: isSel ? "#2F9BFF" : "#9BA6B5",
                      fontSize: 12,
                      fontWeight: 700,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flex: "none",
                    }}
                  >
                    {rule.priority}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#F5F7FA" }}>
                        {rule.name}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 600,
                          color: "#9BA6B5",
                          background: "#161E29",
                          border: "1px solid #2A3545",
                          borderRadius: 5,
                          padding: "1px 5px",
                          letterSpacing: 0.4,
                        }}
                      >
                        {rule.mode.toUpperCase()}
                      </span>
                    </div>
                    <div className="sec num" style={{ fontSize: 12, marginTop: 2 }}>
                      {line1}
                    </div>
                    <div className="ter num" style={{ fontSize: 11, marginTop: 1 }}>
                      {line2}
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label={`Toggle ${rule.name}`}
                    disabled={isDisconnected}
                    className={`toggle-switch ${rule.enabled ? "on" : "off"}`}
                    onClick={(e) => void handleToggleRuleEnabled(rule, e)}
                  >
                    <span className="thumb" />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              disabled={isDisconnected || deviceRules.length >= 8}
              onClick={() => void handleAddRule()}
              style={{
                height: 44,
                borderRadius: 11,
                border: "1px dashed #3A485C",
                background: "transparent",
                color: "#2F9BFF",
                fontSize: 14,
                fontWeight: 600,
              }}
            >
              + Add rule
            </button>
          </div>

          {/* Manual Override Box */}
          <div className="well" style={{ padding: 11, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>Manual override</span>
              <span className="ter" style={{ fontSize: 11 }}>
                Pauses rules, keeps them saved
              </span>
            </div>

            <div className="seg" style={{ height: 34, width: "100%" }}>
              <button
                type="button"
                disabled={isDisconnected}
                className={`seg-btn ${selectedActuator?.mode?.toLowerCase() !== "manual" ? "sel" : ""}`}
                style={{ fontSize: 12 }}
                onClick={() => void handleOverrideMode("Auto")}
              >
                Auto · follow rules
              </button>
              <button
                type="button"
                disabled={isDisconnected}
                className={`seg-btn ${selectedActuator?.mode?.toLowerCase() === "manual" ? "sel-amber" : ""}`}
                style={{ fontSize: 12 }}
                onClick={() => void handleOverrideMode("Manual", true, 1800)}
              >
                Manual
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
              <button
                type="button"
                className="elev"
                disabled={isDisconnected}
                style={{ height: 34, fontSize: 12 }}
                onClick={() => void handleOverrideMode("Manual", true, 1800)}
              >
                Force ON
              </button>
              <button
                type="button"
                className="elev"
                disabled={isDisconnected}
                style={{ height: 34, fontSize: 12 }}
                onClick={() => void handleOverrideMode("Manual", false, 1800)}
              >
                Force OFF
              </button>
              <button
                type="button"
                className="elev"
                disabled={isDisconnected}
                style={{ height: 34, fontSize: 12 }}
                onClick={() => void handleOverrideMode("Manual", selectedActuator?.on ?? true, 1800)}
              >
                30 min
              </button>
              <button
                type="button"
                className="elev"
                disabled={isDisconnected}
                style={{ height: 34, fontSize: 12 }}
                onClick={() => void handleOverrideMode("Manual", selectedActuator?.on ?? true, 3600)}
              >
                1 hour
              </button>
            </div>
            {commandError && (
              <CommandErrorRow
                error={commandError}
                onRetry={() => {
                  const last = lastOverrideRef.current;
                  if (last) void handleOverrideMode(last.mode, last.forceOn, last.durationSec);
                }}
                onDismiss={() => setCommandError(null)}
                onOpenSettings={() => setScreen("settings")}
              />
            )}
          </div>
        </section>

        {/* Right Panel: Granular Rule Editor */}
        <section
          className="card"
          style={{
            flex: 1,
            padding: 18,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          {draft ? (
            <>
              {/* Editor Header */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <input
                    type="text"
                    aria-label="Rule name"
                    disabled={isDisconnected}
                    value={draft.name}
                    onChange={(e) => updateDraft({ name: e.target.value })}
                    style={{
                      background: "transparent",
                      border: "none",
                      fontSize: 18,
                      fontWeight: 600,
                      color: "#F5F7FA",
                      width: 130,
                      outline: "none",
                    }}
                  />
                  <span
                    className="num"
                    style={{
                      fontSize: 12,
                      color: "#9BA6B5",
                      background: "#0D1117",
                      border: "1px solid #2A3545",
                      borderRadius: 7,
                      padding: "3px 8px",
                    }}
                  >
                    Priority {draft.priority} · {draft.priority} of {deviceRules.length}
                  </span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div className="seg" style={{ height: 38, width: 176 }}>
                    <button
                      type="button"
                      disabled={isDisconnected}
                      className={`seg-btn ${draft.mode === "Window" ? "sel" : ""}`}
                      style={{ fontSize: 13 }}
                      onClick={() =>
                        updateDraft({
                          mode: "Window",
                          startTime: draft.startTime ?? draft.windowStart ?? "06:00:00",
                          endTime: draft.endTime ?? draft.windowEnd ?? "20:00:00",
                        })
                      }
                    >
                      Window
                    </button>
                    <button
                      type="button"
                      disabled={isDisconnected}
                      className={`seg-btn ${draft.mode === "Interval" ? "sel" : ""}`}
                      style={{ fontSize: 13 }}
                      onClick={() =>
                        updateDraft({
                          mode: "Interval",
                          onSeconds: draft.onSeconds ?? 45,
                          offSeconds: draft.offSeconds ?? 855,
                          windowStart: draft.windowStart ?? draft.startTime ?? "06:00:00",
                          windowEnd: draft.windowEnd ?? draft.endTime ?? "20:00:00",
                        })
                      }
                    >
                      Interval
                    </button>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <button
                      type="button"
                      aria-label="Rule enabled"
                      disabled={isDisconnected}
                      className={`toggle-switch ${draft.enabled ? "on" : "off"}`}
                      onClick={() => updateDraft({ enabled: !draft.enabled })}
                    >
                      <span className="thumb" />
                    </button>
                    <span style={{ fontSize: 13, fontWeight: 500, color: "#D6DDE7" }}>
                      Enabled
                    </span>
                  </div>
                </div>
              </div>

              {/* Time Fields */}
              <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 12 }}>
                {draft.mode === "Interval" && (
                  <div style={{ display: "flex", alignItems: "flex-end", gap: 20 }}>
                    <HmsInput
                      label="ON duration"
                      valueSeconds={draftOnSec}
                      disabled={isDisconnected}
                      showSuffix
                      highlightSeconds={demoMode}
                      onChangeSeconds={(nextOn) => {
                        const safeOn = Math.max(1, nextOn);
                        const nextOff = repeatEveryToOffSeconds(
                          safeOn,
                          Math.max(safeOn + 1, draftRepeatSec)
                        );
                        updateDraft({ onSeconds: safeOn, offSeconds: nextOff });
                      }}
                    />
                    <HmsInput
                      label="Repeat every"
                      valueSeconds={draftRepeatSec}
                      disabled={isDisconnected}
                      showSuffix
                      onChangeSeconds={(nextRepeat) => {
                        const safeRepeat = Math.max(draftOnSec + 1, nextRepeat);
                        const nextOff = repeatEveryToOffSeconds(draftOnSec, safeRepeat);
                        updateDraft({ offSeconds: nextOff });
                      }}
                    />
                  </div>
                )}

                <div style={{ display: "flex", alignItems: "flex-end", gap: 20 }}>
                  <HmsInput
                    label="Active from"
                    valueSeconds={draftStartSec}
                    disabled={isDisconnected}
                    onChangeSeconds={(sec) => {
                      const hms = formatHmsString(sec);
                      updateDraft(
                        draft.mode === "Window" ? { startTime: hms } : { windowStart: hms }
                      );
                    }}
                  />
                  <HmsInput
                    label="Active until"
                    valueSeconds={draftEndSec}
                    disabled={isDisconnected}
                    onChangeSeconds={(sec) => {
                      const hms = formatHmsString(sec);
                      updateDraft(
                        draft.mode === "Window" ? { endTime: hms } : { windowEnd: hms }
                      );
                    }}
                  />
                </div>

                {/* Days Row */}
                <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 2 }}>
                  <span style={{ fontSize: 13, color: "#9BA6B5", width: 42 }}>Days</span>
                  <div className="day-pills">
                    {ALL_DAYS.map((day) => {
                      const active =
                        !draft.daysOfWeek ||
                        draft.daysOfWeek.length === 0 ||
                        draft.daysOfWeek.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          disabled={isDisconnected}
                          className={`day-pill ${active ? "on" : "off"}`}
                          onClick={() => toggleDay(day)}
                        >
                          {DAY_LABELS[day]}
                        </button>
                      );
                    })}
                  </div>
                  <span className="sec" style={{ fontSize: 13, marginLeft: 4 }}>
                    {formatDaysSummary(draft.daysOfWeek)}
                  </span>
                </div>

                {/* Rule Preview 24h */}
                <div className="well" style={{ padding: "10px 14px" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: 8,
                      fontSize: 12,
                    }}
                  >
                    <span className="sec">Rule preview · 24 h</span>
                    <span className="sec num">{dailySummary.summaryText}</span>
                  </div>

                  <div
                    style={{
                      height: 16,
                      borderRadius: 5,
                      background: "#06080B",
                      position: "relative",
                      overflow: "hidden",
                    }}
                  >
                    {draftSpans.map((sp, i) => {
                      const left = (sp.start / 86400) * 100;
                      const width = ((sp.end - sp.start) / 86400) * 100;
                      if (draft.mode === "Window") {
                        return (
                          <div
                            key={i}
                            style={{
                              position: "absolute",
                              left: `${left}%`,
                              width: `${width}%`,
                              top: 2,
                              bottom: 2,
                              borderRadius: 3,
                              background: "#0071E3",
                            }}
                          />
                        );
                      }
                      const ticks = renderIntervalTicks(sp.start, sp.end, draftRepeatSec);
                      return (
                        <div
                          key={i}
                          style={{
                            position: "absolute",
                            left: `${left}%`,
                            width: `${width}%`,
                            top: 2,
                            bottom: 2,
                            background: "rgba(15, 35, 64, 0.7)",
                          }}
                        >
                          {ticks.map((t, tIdx) => (
                            <span
                              key={tIdx}
                              style={{
                                position: "absolute",
                                left: `${((t - sp.start) / Math.max(1, sp.end - sp.start)) * 100}%`,
                                top: 0,
                                bottom: 0,
                                width: 2,
                                background: "#2F9BFF",
                              }}
                            />
                          ))}
                        </div>
                      );
                    })}

                    {/* Now marker */}
                    <div
                      style={{
                        position: "absolute",
                        left: `${nowPct}%`,
                        top: 0,
                        bottom: 0,
                        width: 2,
                        background: "#F5F7FA",
                      }}
                    />
                  </div>

                  <div
                    className="num"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginTop: 6,
                      fontSize: 11,
                      color: "#7A8596",
                    }}
                  >
                    <span>12 AM</span>
                    <span>6 AM</span>
                    <span>12 PM</span>
                    <span>6 PM</span>
                    <span>12 AM</span>
                  </div>
                </div>
              </div>

              {/* Footer: Overlap check + Unsaved changes + Revert + Save */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginTop: 12,
                  gap: 10,
                }}
              >
                <span
                  className={`badge ${overlapResult.hasOverlap ? "warn" : "ok"}`}
                  style={{ height: 34, padding: "0 10px", fontSize: 12, borderRadius: 9 }}
                >
                  {overlapResult.hasOverlap ? "⚠" : "✓"} {overlapResult.message}
                </span>

                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {statusMsg ? (
                    <span className="danger" style={{ fontSize: 12, fontWeight: 600 }}>
                      {statusMsg}
                    </span>
                  ) : dirty ? (
                    <span className="amber" style={{ fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>
                      Unsaved changes
                    </span>
                  ) : null}

                  <button
                    type="button"
                    className="elev"
                    disabled={!dirty || saving}
                    onClick={handleRevert}
                    style={{ height: 38, padding: "0 16px", fontSize: 13 }}
                  >
                    Revert
                  </button>

                  <button
                    type="button"
                    className="primary"
                    disabled={!dirty || saving || isDisconnected}
                    onClick={() => void handleSave()}
                    style={{ height: 38, padding: "0 18px", fontSize: 13 }}
                  >
                    {saving ? "Saving…" : "Save"}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="sec" style={{ margin: "auto", fontSize: 14 }}>
              No timer rules for this device. Click "+ Add rule" to create one.
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
