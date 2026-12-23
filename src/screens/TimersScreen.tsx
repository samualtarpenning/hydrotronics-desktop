import React, { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext";
import {
  DayCode,
  DeviceKind,
  GardenSystem,
  GrowthStage,
  TimerPreviewResponse,
  TimerRuleDto,
} from "../types/api";
import { formatClock, formatShortDate, toIsoDate } from "../utils/format";
import {
  ALL_DAYS,
  DAY_LABELS,
  applyWindowDrag,
  canonicalTimerDeviceKind,
  cloneRule,
  computeRuleDailySummary,
  emptyRuleDraft,
  formatDaysSummary,
  formatHmsString,
  formatHm,
  getRuleActiveSpans,
  moveLightsStartKeepingLength,
  offSecondsToRepeatEvery,
  parseHmsString,
  repeatEveryToOffSeconds,
  ruleSentenceSummary,
  ruleStartSeconds,
  rulesEqual,
  secondsFromPointer,
  snapSeconds,
  sortRulesByStartTime,
  WEEKDAYS,
  WEEKENDS,
} from "../utils/timers";
import { ExhaustIcon, FanIcon, LightsIcon, PumpIcon, TimersIcon } from "../components/Icons";
import { applyOptimisticActuatorOverride, replaceActuator } from "../utils/actuatorOverride";
import { findActuatorByKind } from "../utils/actuators";
import { CommandErrorRow } from "../components/CommandErrorRow";
import { FriendlyError } from "../utils/friendlyError";
import {
  lightsDayLabel,
  presetToRules,
  presetsForDevice,
  STAGE_OPTIONS,
  SYSTEM_OPTIONS,
  TimerPreset,
} from "../utils/timerPresets";
import {
  loadTimerLocalState,
  protectionFromSettings,
  saveTimerLocalState,
  TimerLocalState,
} from "../utils/timerSettings";
import { hasBlockingCheck, validateRuleDraft } from "../utils/timerValidation";
import { replaceScopeForDevice, saveTimerRulesBatch } from "../utils/timerBatch";
import { toFriendlyTimerError, extractConflictingRuleIds } from "../utils/timerConflict";
import { toTimerRuleWrite } from "../utils/timerWrite";
import { buildPreviewFromRules, overlayManualSegments } from "../utils/timerPreview";
import { AXIS, ghostSegmentsFromRules, NightAndGrid, pct, renderSegment } from "./timers/timelineBits";

const DEVICE_ORDER: { kind: DeviceKind; label: string; icon: React.FC<{ size?: number; color?: string }> }[] = [
  { kind: "lights", label: "Lights", icon: LightsIcon },
  { kind: "pump", label: "Pumps", icon: PumpIcon },
  { kind: "fan", label: "Fans", icon: FanIcon },
  { kind: "exhaust", label: "Exhaust", icon: ExhaustIcon },
];

const DEVICE_LABEL: Record<DeviceKind, string> = {
  lights: "Lights",
  pump: "Pumps",
  fan: "Fans",
  exhaust: "Exhaust",
};

type LeftTab = "rules" | "settings";
type ViewMode = "today" | "week";
type TokenId = "on" | "every" | "start" | "end" | "days" | null;
type GuardKind = "leave" | "delete" | "replace" | null;

function weekDates(from: Date): { iso: string; label: string; today: boolean }[] {
  const day = from.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const monday = new Date(from);
  monday.setDate(from.getDate() + mondayOffset);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const iso = toIsoDate(d);
    return {
      iso,
      label: `${d.toLocaleDateString("en-US", { weekday: "short" })} ${d.getDate()}`,
      today: iso === toIsoDate(from),
    };
  });
}

function startLabel(rule: TimerRuleDto): string {
  return formatHm(ruleStartSeconds(rule));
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
    refreshTimers,
    controlsPaused,
    setScreen,
    timersShot,
    timersEpoch,
    systemTime,
    systemStatus,
  } = useApp();

  const isDisconnected = controlsPaused;
  const clockTrusted = systemTime?.ntpSynced !== false && systemStatus.clockSynced !== false;

  const [local, setLocal] = useState<TimerLocalState>(() => {
    const loaded = loadTimerLocalState();
    if (demoMode) {
      return {
        ...loaded,
        growthStage: "fruiting",
        gardenSystem: "nft",
        gardenSystemAsked: true,
        devices: {
          ...loaded.devices,
          pump: { ...loaded.devices.pump, gardenSystem: "nft", displayName: "Pumps" },
        },
        linkedRuleIds: ["rule-exhaust-lights"],
      };
    }
    return loaded;
  });

  const persistLocal = (next: TimerLocalState) => {
    setLocal(next);
    if (!demoMode) saveTimerLocalState(next);
  };

  const [selectedDevice, setSelectedDevice] = useState<DeviceKind>("pump");
  const [leftTab, setLeftTab] = useState<LeftTab>(timersShot === "week" ? "settings" : "rules");
  const [view, setView] = useState<ViewMode>(timersShot === "week" ? "week" : "today");
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [showPresets, setShowPresets] = useState(false);

  const deviceRules = useMemo(
    () =>
      sortRulesByStartTime(
        timerRules.filter((r) => canonicalTimerDeviceKind(r.deviceKind) === selectedDevice)
      ),
    [timerRules, selectedDevice]
  );

  const [drafts, setDrafts] = useState<TimerRuleDto[]>(() => {
    if (timersShot === "editor") {
      return [
        {
          id: "draft-night-pulse",
          deviceKind: "pump",
          name: "Night pulse",
          enabled: true,
          mode: "Window",
          daysOfWeek: [...ALL_DAYS],
          startTime: "20:00:00",
          endTime: "22:00:00",
          desiredOn: true,
          onSeconds: null,
          offSeconds: null,
          windowStart: null,
          windowEnd: null,
          followPhotoperiod: false,
        },
      ];
    }
    return [];
  });

  const visibleRules = useMemo(() => {
    const extra = drafts.filter((d) => canonicalTimerDeviceKind(d.deviceKind) === selectedDevice);
    return sortRulesByStartTime([...deviceRules, ...extra]);
  }, [deviceRules, drafts, selectedDevice]);

  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(
    timersShot === "editor" ? "rule-pump-film" : null
  );
  const selectedRule = visibleRules.find((r) => r.id === selectedRuleId) ?? null;

  const [draft, setDraft] = useState<TimerRuleDto | null>(() => {
    if (timersShot === "editor") {
      return timerRules.find((r) => r.id === "rule-pump-film") ?? null;
    }
    return null;
  });
  const [dirty, setDirty] = useState(timersShot === "editor");
  const [saving, setSaving] = useState(false);
  const [openToken, setOpenToken] = useState<TokenId>(timersShot === "editor" ? "on" : null);
  const [previewPreset, setPreviewPreset] = useState<TimerPreset | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<FriendlyError | null>(null);
  const [remoteNote, setRemoteNote] = useState(false);
  const [guard, setGuard] = useState<GuardKind>(null);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [weekPreviews, setWeekPreviews] = useState<Record<string, TimerPreviewResponse>>({});
  const [serverConflictIds, setServerConflictIds] = useState<string[]>([]);
  const lastOverrideRef = useRef<{ mode: "Auto" | "Manual"; forceOn?: boolean; durationSec: number } | null>(null);
  const epochRef = useRef(timersEpoch);
  const ruleCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (timersShot === "preview") {
      const preset = presetsForDevice({ deviceKind: "pump", stage: "fruiting", gardenSystem: "nft" })[0];
      if (preset) setPreviewPreset(preset);
    }
  }, [timersShot]);

  useEffect(() => {
    if (selectedRule && !dirty) {
      setDraft(cloneRule(selectedRule));
    }
  }, [selectedRule?.id]);

  useEffect(() => {
    if (epochRef.current !== timersEpoch) {
      epochRef.current = timersEpoch;
      if (dirty) setRemoteNote(true);
    }
  }, [timersEpoch, dirty]);

  const nowSeconds = serverClock.getHours() * 3600 + serverClock.getMinutes() * 60 + serverClock.getSeconds();
  const nowPct = pct(nowSeconds);

  const selectedActuator = useMemo(() => findActuatorByKind(actuators, selectedDevice), [actuators, selectedDevice]);
  const isManual = selectedActuator?.mode?.toLowerCase() === "manual";

  const protection = protectionFromSettings(local.devices[selectedDevice]);

  const siblingsForDraft = useMemo(() => {
    if (!draft) return timerRules;
    return [...timerRules.filter((r) => r.id !== draft.id), ...drafts.filter((d) => d.id !== draft.id)];
  }, [timerRules, drafts, draft]);

  const checks = useMemo(() => {
    if (!draft) return [];
    return validateRuleDraft({
      draft,
      siblings: siblingsForDraft,
      protection,
      gardenSystem: local.gardenSystem,
      stage: local.growthStage,
      serverConflictIds,
    });
  }, [draft, siblingsForDraft, protection, local.gardenSystem, local.growthStage, serverConflictIds]);

  const blocking = hasBlockingCheck(checks);
  const conflictCheck = checks.find((c) => c.id === "V7");

  const previewRules = useMemo(() => {
    if (!previewPreset) return [];
    return presetToRules(previewPreset, selectedDevice);
  }, [previewPreset, selectedDevice]);

  const livePreview = useMemo(() => {
    const date = toIsoDate(serverClock);
    const base = timerPreview && timerPreview.devices.some((d) => d.segments.length > 0)
      ? timerPreview
      : buildPreviewFromRules(timerRules, date);
    const manuals = actuators
      .filter((a) => a.mode?.toLowerCase() === "manual")
      .filter((a) => {
        const kind = canonicalTimerDeviceKind(a.kind);
        if (timersShot === "empty" || timersShot === "preview" || timersShot == null) return kind === "fan";
        return kind === "lights" || kind === "fan";
      })
      .map((a) => ({
        deviceKind: canonicalTimerDeviceKind(a.kind),
        on: Boolean(a.on),
        startSecond: canonicalTimerDeviceKind(a.kind) === "lights" ? 18 * 3600 : 19 * 3600 + 30 * 60,
        endSecond: 86400,
      }));
    return overlayManualSegments(base, manuals);
  }, [timerPreview, timerRules, serverClock, actuators, selectedDevice, timersShot]);

  const requestLeave = (fn: () => void) => {
    if (dirty && draft) {
      setPendingLeave(() => fn);
      setGuard("leave");
      return;
    }
    fn();
  };

  const updateDraft = (patch: Partial<TimerRuleDto>) => {
    if (!draft || isDisconnected) return;
    let next = { ...draft, ...patch };
    if (selectedDevice === "lights" && next.mode === "Window" && patch.startTime && !patch.endTime) {
      const moved = moveLightsStartKeepingLength(
        parseHmsString(draft.startTime),
        parseHmsString(draft.endTime),
        parseHmsString(patch.startTime)
      );
      next = { ...next, startTime: formatHmsString(moved.start), endTime: formatHmsString(moved.end === 86400 ? 0 : moved.end) };
    }
    setDraft(next);
    setDirty(!selectedRule || !rulesEqual(next, selectedRule) || next.id.startsWith("draft-") || next.id.startsWith("preset-"));
    setStatusMsg(null);
  };

  const selectDevice = (kind: DeviceKind) => {
    requestLeave(() => {
      setSelectedDevice(kind);
      setSelectedRuleId(null);
      setDraft(null);
      setDirty(false);
      setPreviewPreset(null);
      setShowPresets(false);
      setLeftTab("rules");
    });
  };

  const selectRule = (id: string) => {
    requestLeave(() => {
      const rule = visibleRules.find((r) => r.id === id) ?? drafts.find((d) => d.id === id);
      setSelectedRuleId(id);
      setDraft(rule ? cloneRule(rule) : null);
      setDirty(Boolean(rule && (rule.id.startsWith("draft-") || rule.id.startsWith("preset-"))));
      setLeftTab("rules");
      setShowPresets(false);
      setOpenToken(null);
    });
  };

  const goToRule = (id: string) => {
    setHighlightId(id);
    selectRule(id);
    window.setTimeout(() => {
      ruleCardRefs.current[id]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 0);
  };

  const startPreview = async (preset: TimerPreset) => {
    if (preset.disabled) return;
    setPreviewPreset(preset);
    setPreviewError(null);
    const rules = presetToRules(preset, selectedDevice).map(toTimerRuleWrite);
    const replaceExisting = replaceScopeForDevice(deviceRules.length > 0);
    try {
      if (!demoMode) {
        await saveTimerRulesBatch(api, { rules, replaceExisting, dryRun: true }, timerRules);
      }
    } catch (error) {
      setPreviewError(toFriendlyTimerError(error, timerRules).message);
    }
  };

  const applyPreset = async (replaceConfirmed = false) => {
    if (!previewPreset) return;
    if (deviceRules.length > 0 && !replaceConfirmed) {
      setGuard("replace");
      return;
    }
    const rules = presetToRules(previewPreset, selectedDevice);
    setSaving(true);
    try {
      if (demoMode) {
        setTimerRules((prev) => [
          ...prev.filter((r) => canonicalTimerDeviceKind(r.deviceKind) !== selectedDevice),
          ...rules.map((r, i) => ({ ...r, id: `applied-${Date.now()}-${i}` })),
        ]);
      } else {
        const result = await saveTimerRulesBatch(
          api,
          {
            rules: rules.map(toTimerRuleWrite),
            replaceExisting: replaceScopeForDevice(deviceRules.length > 0),
            dryRun: false,
          },
          timerRules
        );
        await refreshTimers();
        const first = result.created[0];
        if (first) {
          setSelectedRuleId(first.id);
          setDraft(cloneRule(first));
        }
      }
      if (previewPreset.rules.some((r) => r.linkedToLights)) {
        persistLocal({
          ...local,
          linkedRuleIds: [...local.linkedRuleIds, ...rules.map((r) => r.id)],
        });
      }
      setPreviewPreset(null);
      setShowPresets(false);
      setDirty(false);
    } catch (error) {
      setStatusMsg(toFriendlyTimerError(error, timerRules).message);
      setServerConflictIds(extractConflictingRuleIds(error));
    } finally {
      setSaving(false);
      setGuard(null);
    }
  };

  const handleSave = async () => {
    if (!draft || isDisconnected || blocking) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const isNew = draft.id.startsWith("draft-") || draft.id.startsWith("preset-") || !timerRules.some((r) => r.id === draft.id);
      if (demoMode) {
        if (isNew) {
          const created = { ...draft, id: `rule-${Date.now()}` };
          setTimerRules((prev) => [...prev, created]);
          setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
          setSelectedRuleId(created.id);
          setDraft(created);
        } else {
          setTimerRules((prev) => prev.map((r) => (r.id === draft.id ? draft : r)));
        }
        setDirty(false);
        return;
      }
      const body = toTimerRuleWrite(draft);
      const saved = isNew ? await api.createTimerRule(body) : await api.updateTimerRule(draft.id, body);
      setTimerRules((prev) => {
        const without = prev.filter((r) => r.id !== saved.id && r.id !== draft.id);
        return [...without, saved];
      });
      setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
      setDraft(saved);
      setSelectedRuleId(saved.id);
      setDirty(false);
      setServerConflictIds([]);
      await refreshTimers();
    } catch (error) {
      setStatusMsg(toFriendlyTimerError(error, timerRules).message);
      setServerConflictIds(extractConflictingRuleIds(error));
    } finally {
      setSaving(false);
    }
  };

  const handleRevert = () => {
    if (draft?.id.startsWith("draft-") || draft?.id.startsWith("preset-")) {
      setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
      setDraft(null);
      setSelectedRuleId(null);
      setDirty(false);
      return;
    }
    if (!selectedRule) return;
    setDraft(cloneRule(selectedRule));
    setDirty(false);
    setStatusMsg(null);
  };

  const handleDelete = async () => {
    if (!draft) return;
    if (draft.id.startsWith("draft-") || draft.id.startsWith("preset-")) {
      handleRevert();
      setGuard(null);
      return;
    }
    try {
      if (!demoMode) await api.deleteTimerRule(draft.id);
      setTimerRules((prev) => prev.filter((r) => r.id !== draft.id));
      setDraft(null);
      setSelectedRuleId(null);
      setDirty(false);
      if (!demoMode) await refreshTimers();
    } catch (error) {
      setStatusMsg(toFriendlyTimerError(error, timerRules).message);
    } finally {
      setGuard(null);
    }
  };

  const startCustomDraft = (startSeconds = 8 * 3600) => {
    const last = deviceRules[deviceRules.length - 1];
    const mode = last?.mode === "Interval" ? "Interval" : "Window";
    const created = emptyRuleDraft(selectedDevice, snapSeconds(startSeconds), mode);
    setDrafts((prev) => [...prev, created]);
    setSelectedRuleId(created.id);
    setDraft(created);
    setDirty(true);
    setShowPresets(false);
    setPreviewPreset(null);
    setLeftTab("rules");
  };

  const handleToggleRuleEnabled = async (rule: TimerRuleDto, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isDisconnected || rule.id.startsWith("draft-")) return;
    const nextEnabled = !rule.enabled;
    setTimerRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, enabled: nextEnabled } : r)));
    if (!demoMode) {
      try {
        await api.setTimerRuleEnabled(rule.id, nextEnabled);
        await refreshTimers();
      } catch (error) {
        setStatusMsg(toFriendlyTimerError(error, timerRules).message);
        setServerConflictIds(extractConflictingRuleIds(error));
      }
    }
  };

  const handleOverrideMode = async (mode: "Auto" | "Manual", forceOn?: boolean, durationSec = 1800) => {
    if (!selectedActuator || isDisconnected) return;
    const previous = selectedActuator;
    lastOverrideRef.current = { mode, forceOn, durationSec };
    setActuators((prev) => replaceActuator(prev, applyOptimisticActuatorOverride(selectedActuator, mode, forceOn, durationSec)));
    if (demoMode) {
      setCommandError(null);
      return;
    }
    try {
      if (mode === "Auto") await api.clearActuatorOverride(selectedActuator.id);
      else {
        const updated = await api.setActuatorOverride(selectedActuator.id, {
          on: forceOn ?? selectedActuator.on,
          expiresInSeconds: durationSec,
        });
        if (updated) setActuators((prev) => replaceActuator(prev, updated));
      }
      setCommandError(null);
    } catch (error) {
      setActuators((prev) => replaceActuator(prev, previous));
      setCommandError(toFriendlyTimerError(error));
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (dirty && draft && !blocking) void handleSave();
      } else if (e.key === "Escape") {
        if (openToken) {
          setOpenToken(null);
          return;
        }
        if (previewPreset) {
          setPreviewPreset(null);
          return;
        }
        if (dirty) {
          setGuard("leave");
          setPendingLeave(() => () => handleRevert());
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  useEffect(() => {
    if (view !== "week") return;
    const days = weekDates(serverClock);
    let cancelled = false;
    const load = async () => {
      if (demoMode) {
        const map: Record<string, TimerPreviewResponse> = {};
        for (const day of days) map[day.iso] = buildPreviewFromRules(timerRules, day.iso);
        if (!cancelled) setWeekPreviews(map);
        return;
      }
      const entries = await Promise.all(
        days.map(async (day) => {
          try {
            return [day.iso, await api.getTimerPreview(day.iso)] as const;
          } catch {
            return [day.iso, buildPreviewFromRules(timerRules, day.iso)] as const;
          }
        })
      );
      if (!cancelled) setWeekPreviews(Object.fromEntries(entries));
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [view, demoMode, api, timerRules, serverClock]);

  const onTrackPointer = (kind: DeviceKind, e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const seconds = snapSeconds(secondsFromPointer(e.clientX, rect.left, rect.width));
    if (kind !== selectedDevice) {
      selectDevice(kind);
    }
    const segs = livePreview.devices.find((d) => d.deviceKind === kind)?.segments ?? [];
    const hit = segs.find((s) => seconds >= s.startSecond && seconds < s.endSecond && s.ruleId);
    if (hit?.ruleId) {
      selectRule(hit.ruleId);
      return;
    }
    if (kind === selectedDevice || kind) {
      requestLeave(() => {
        setSelectedDevice(kind);
        startCustomDraft(seconds);
      });
    }
  };

  const beginDrag = (
    e: React.PointerEvent,
    edge: "start" | "end" | "move",
    rule: TimerRuleDto
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const track = (e.currentTarget as HTMLElement).closest(".tm-track");
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const start = parseHmsString(rule.mode === "Window" ? rule.startTime : rule.windowStart);
    const endRaw = rule.mode === "Window" ? rule.endTime : rule.windowEnd;
    const end = endRaw === "24:00:00" ? 86400 : parseHmsString(endRaw);
    const grab = secondsFromPointer(e.clientX, rect.left, rect.width) - start;
    const move = (ev: PointerEvent) => {
      const pointer = secondsFromPointer(ev.clientX, rect.left, rect.width);
      const snap = { alt: ev.altKey, shift: ev.shiftKey };
      const next = applyWindowDrag({
        start,
        end,
        pointerSeconds: pointer,
        edge,
        snap,
        keepLengthOnStart: rule.deviceKind === "lights" && edge === "start",
        grabOffset: grab,
      });
      const startH = formatHmsString(next.start);
      const endH = next.end >= 86400 ? "24:00:00" : formatHmsString(next.end);
      setDraft((prev) => {
        if (!prev) return prev;
        if (prev.mode === "Window") return { ...prev, startTime: startH, endTime: endH };
        return { ...prev, windowStart: startH, windowEnd: endH };
      });
      setDirty(true);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const presets = presetsForDevice({
    deviceKind: selectedDevice,
    stage: local.growthStage,
    gardenSystem: selectedDevice === "pump" ? local.gardenSystem : "nft",
  });

  const rightMode: "settings" | "presets" | "preview" | "editor" | "idle" =
    leftTab === "settings"
      ? "settings"
      : previewPreset
        ? "preview"
        : draft
          ? "editor"
          : visibleRules.length === 0 || showPresets
            ? "presets"
            : "idle";

  const days = weekDates(serverClock);

  const SelectedIcon = DEVICE_ORDER.find((d) => d.kind === selectedDevice)?.icon ?? PumpIcon;
  const dailySummary = draft ? computeRuleDailySummary(draft) : null;
  const draftSpans = draft ? getRuleActiveSpans(draft) : [];

  const setStage = (stage: GrowthStage) => persistLocal({ ...local, growthStage: stage });
  const setSystem = (gardenSystem: GardenSystem) =>
    persistLocal({
      ...local,
      gardenSystem,
      gardenSystemAsked: true,
      devices: { ...local.devices, pump: { ...local.devices.pump, gardenSystem } },
    });

  const toggleDay = (day: DayCode) => {
    if (!draft) return;
    const current = draft.daysOfWeek && draft.daysOfWeek.length > 0 ? draft.daysOfWeek : [...ALL_DAYS];
    const has = current.includes(day);
    const next = has ? current.filter((d) => d !== day) : [...current, day];
    if (next.length === 0) return;
    updateDraft({ daysOfWeek: next.length === 7 ? [...ALL_DAYS] : next });
  };

  return (
    <div className="tm-screen">
      {!clockTrusted && (
        <div className="tm-clockban">
          Clock not trusted — schedules paused. Lights hold their last state; fan and exhaust are off.
        </div>
      )}

      <section className={`card tm-tl${previewPreset ? " hasbar" : ""}`}>
        <div className="tm-tl-h">
          <h2>{view === "week" ? "This week · all devices" : "Today · all devices"}</h2>
          <span className="date">
            {view === "week"
              ? `Mon Dec ${days[0]?.iso.slice(8)} – Sun Dec ${days[6]?.iso.slice(8)}`
              : formatShortDate(serverClock)}
          </span>
          <span className="sp" />
          <div className="tm-seg2">
            <button type="button" className={view === "today" ? "sel" : ""} onClick={() => setView("today")}>
              Today
            </button>
            <button type="button" className={view === "week" ? "sel" : ""} onClick={() => setView("week")}>
              Week
            </button>
          </div>
          <div className="tm-legend">
            <span><i className="lg-win" />Window ON</span>
            <span><i className="lg-int" />Interval pulses</span>
            {previewPreset ? (
              <span><i className="lg-ghost" />Preset preview</span>
            ) : (
              <span><i className="lg-man" />Manual override</span>
            )}
            <span><i className="lg-now" />Now</span>
          </div>
        </div>

        {view === "today" ? (
          <>
            <div className="tm-lanes">
              {DEVICE_ORDER.map((dev) => {
                const Icon = dev.icon;
                const act = findActuatorByKind(actuators, dev.kind);
                const isSelected = selectedDevice === dev.kind;
                const manual = act?.mode?.toLowerCase() === "manual";
                const isOn = Boolean(act?.on);
                const previewDev = livePreview.devices.find((d) => d.deviceKind === dev.kind);
                const ghosts = previewPreset && dev.kind === selectedDevice ? ghostSegmentsFromRules(previewRules) : [];
                const empty = (previewDev?.segments.length ?? 0) === 0 && ghosts.length === 0;
                return (
                  <div
                    key={dev.kind}
                    className={`tm-lane${isSelected ? " sel" : ""}`}
                    onClick={() => selectDevice(dev.kind)}
                  >
                    <div className="lab">
                      <Icon size={15} color={isSelected || isOn ? "#2F9BFF" : "#9BA6B5"} />
                      <span className="nm">{dev.label}</span>
                      <span className={`dot ${isOn ? "on" : "off"}`} />
                      <span className={`st${isOn ? " on" : ""}`}>{isOn ? "ON" : "OFF"}</span>
                      <span className={`badge ${manual ? "manual" : "auto"}`} title={manual ? "Manual: rules are paused. The device stays as you set it until you resume rules." : "Auto: the device follows its timer rules."}>
                        {manual ? "MANUAL" : "AUTO"}
                      </span>
                    </div>
                    <div
                      className="tm-track"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTrackPointer(dev.kind, e);
                      }}
                    >
                      <NightAndGrid />
                      {(previewDev?.segments ?? []).map((seg) =>
                        renderSegment(seg, {
                          dim: manual || !clockTrusted,
                          linked: local.linkedRuleIds.includes(seg.ruleId ?? ""),
                        })
                      )}
                      {ghosts.map((seg) => renderSegment(seg, { ghost: true }))}
                      {empty && isSelected && <div className="tm-addhint">+ Click to add a rule starting here</div>}
                      {conflictCheck && isSelected && draft && conflictCheck.conflictingRuleId && (
                        <div
                          className="tm-overlap"
                          style={{
                            left: `${pct(parseHmsString(draft.mode === "Window" ? draft.startTime : draft.windowStart))}%`,
                            width: `${Math.max(1, pct(parseHmsString(draft.mode === "Window" ? draft.endTime : draft.windowEnd) || 86400) - pct(parseHmsString(draft.mode === "Window" ? draft.startTime : draft.windowStart)))}%`,
                          }}
                        />
                      )}
                      {draft && isSelected && draft.mode === "Window" && (
                        <>
                          <button
                            type="button"
                            className="tm-handle"
                            aria-label="Window start"
                            style={{ left: `${pct(parseHmsString(draft.startTime))}%` }}
                            onPointerDown={(e) => beginDrag(e, "start", draft)}
                          />
                          <button
                            type="button"
                            className="tm-handle"
                            aria-label="Window end"
                            style={{ left: `${pct(draft.endTime === "24:00:00" ? 86400 : parseHmsString(draft.endTime))}%` }}
                            onPointerDown={(e) => beginDrag(e, "end", draft)}
                          />
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              <div className="tm-nowline" style={{ left: `calc(204px + (100% - 204px) * ${nowPct / 100})` }} />
            </div>
            <div className="tm-axis">
              {AXIS.map(([h, label]) => (
                <span key={label + h} style={{ left: `${(h / 24) * 100}%` }}>{label}</span>
              ))}
              <div className="tm-nowtag" style={{ left: `${nowPct}%` }}>Now {formatClock(serverClock)}</div>
            </div>
          </>
        ) : (
          <div className="tm-wk">
            <div />
            {days.map((day) => (
              <div key={day.iso} className={`hd${day.today ? " today" : ""}`}>
                {day.label}
                {day.today ? <i /> : null}
              </div>
            ))}
            {DEVICE_ORDER.map((dev) => {
              const act = findActuatorByKind(actuators, dev.kind);
              const manual = act?.mode?.toLowerCase() === "manual";
              return (
                <React.Fragment key={dev.kind}>
                  <div className={`rl${selectedDevice === dev.kind ? " sel" : ""}`} onClick={() => selectDevice(dev.kind)}>
                    <dev.icon size={15} color={selectedDevice === dev.kind ? "#2F9BFF" : "#9BA6B5"} />
                    {dev.label}
                    <span className={`badge ${manual ? "manual" : "auto"}`}>{manual ? "MANUAL" : "AUTO"}</span>
                  </div>
                  {days.map((day) => {
                    const preview = weekPreviews[day.iso] ?? buildPreviewFromRules(timerRules, day.iso);
                    const segs = [...(preview.devices.find((d) => d.deviceKind === dev.kind)?.segments ?? [])];
                    if (day.today && manual) {
                      segs.push({
                        startSecond: dev.kind === "lights" ? 18 * 3600 : 19 * 3600 + 30 * 60,
                        endSecond: 86400,
                        mode: act?.on ? "OverrideOn" : "OverrideOff",
                        source: "override",
                        on: Boolean(act?.on),
                      });
                    }
                    return (
                      <div key={day.iso} className={`cell${day.today ? " today" : ""}`}>
                        <NightAndGrid />
                        {segs.map((seg) => renderSegment(seg, { compact: true, dim: manual }))}
                      </div>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </div>
        )}

        {previewPreset && (
          <div className="tm-applybar">
            <span className="t">Previewing preset · {previewPreset.title}</span>
            <span className="s">
              · {DEVICE_LABEL[selectedDevice]} · {STAGE_OPTIONS.find((s) => s.id === local.growthStage)?.label}
              {selectedDevice === "pump" && local.gardenSystem
                ? ` · ${SYSTEM_OPTIONS.find((s) => s.id === local.gardenSystem)?.label}`
                : ""}{" "}
              · Every day
            </span>
            <span className="sp" />
            <button
              type="button"
              className="tm-btn ghost"
              onClick={() => {
                const rules = presetToRules(previewPreset, selectedDevice);
                const first = { ...rules[0], id: `preset-${previewPreset.id}` };
                setDrafts((prev) => [...prev, first]);
                setDraft(first);
                setSelectedRuleId(first.id);
                setDirty(true);
                setPreviewPreset(null);
              }}
            >
              Customize…
            </button>
            <button type="button" className="tm-btn elev" onClick={() => setPreviewPreset(null)}>
              Cancel
            </button>
            <button type="button" className="tm-btn primary" disabled={saving} onClick={() => void applyPreset()}>
              Apply preset
            </button>
          </div>
        )}
      </section>

      <div className="tm-bottom">
        <section className="card tm-panel">
          <div className="tm-ph">
            <div className="l">
              <SelectedIcon size={18} color={selectedActuator?.on ? "#2F9BFF" : "#9BA6B5"} />
              <h2>{DEVICE_LABEL[selectedDevice]}</h2>
              <span className={`badge ${isManual ? "manual" : "auto"}`}>{isManual ? "MANUAL" : "AUTO"}</span>
            </div>
            <span className={`badge ${selectedActuator?.on ? "relayOn" : "relayOff"}`}>
              <span className={`dot ${selectedActuator?.on ? "on" : "off"}`} />
              {selectedActuator?.on ? "ON" : "OFF"}
            </span>
          </div>
          <div className="tm-psub">
            Relay {selectedActuator?.relayIndex ?? 0} · {selectedActuator?.on ? "ON" : "OFF"} since {formatClock(serverClock)} · Controller online
          </div>
          <div className="tm-tabrow">
            <div className="tm-ptabs">
              <button
                type="button"
                className={leftTab === "rules" ? "sel" : ""}
                onClick={() => requestLeave(() => { setLeftTab("rules"); })}
              >
                Rules · {visibleRules.length}
              </button>
              <button
                type="button"
                className={leftTab === "settings" ? "sel" : ""}
                onClick={() => requestLeave(() => { setLeftTab("settings"); setDraft(null); })}
              >
                Device settings
              </button>
            </div>
            {leftTab === "rules" && visibleRules.length > 0 && (
              <button type="button" className="tm-addlink" onClick={() => setAddMenuOpen((v) => !v)}>
                + Add rule
              </button>
            )}
          </div>
          {addMenuOpen && (
            <div className="tm-addmenu">
              <button type="button" onClick={() => { setAddMenuOpen(false); setShowPresets(true); setDraft(null); }}>
                Start from a preset
              </button>
              <button type="button" onClick={() => { setAddMenuOpen(false); startCustomDraft(); }}>
                Build custom rule
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddMenuOpen(false);
                  if (!selectedRule) return;
                  const copy = { ...cloneRule(selectedRule), id: `draft-${Date.now()}`, name: `${selectedRule.name} copy` };
                  if (copy.mode === "Window") {
                    copy.startTime = formatHmsString((parseHmsString(copy.startTime) + 3600) % 86400);
                    copy.endTime = formatHmsString((parseHmsString(copy.endTime) + 3600) % 86400);
                  }
                  setDrafts((prev) => [...prev, copy]);
                  setDraft(copy);
                  setSelectedRuleId(copy.id);
                  setDirty(true);
                }}
              >
                Duplicate selected rule
              </button>
            </div>
          )}
          {isManual && leftTab === "rules" && (
            <div className="tm-mbanner">
              <span>Manual override is on: rules are paused, not deleted.</span>
              <span className="sp" />
              <button type="button" className="tm-btn elev" onClick={() => void handleOverrideMode("Auto")}>
                Resume rules
              </button>
            </div>
          )}
          {remoteNote && (
            <div className="tm-quiet">
              Updated from another device
              <button type="button" className="tm-btn elev" onClick={() => { setRemoteNote(false); void refreshTimers(); }}>
                Refresh
              </button>
            </div>
          )}
          <div className="tm-rules">
            {visibleRules.length === 0 ? (
              <div className="tm-emptyrules">
                <TimersIcon size={26} color="#5F6B7C" />
                <div className="t">No rules yet</div>
                <div className="s">
                  Pick a preset on the right,
                  <br />
                  or click an empty spot on the {DEVICE_LABEL[selectedDevice]} row.
                </div>
              </div>
            ) : (
              visibleRules.map((rule) => {
                const isSel = rule.id === selectedRuleId;
                const conflict = conflictCheck?.conflictingRuleId === rule.id || highlightId === rule.id;
                const unsaved = rule.id.startsWith("draft-") || rule.id.startsWith("preset-");
                return (
                  <div
                    key={rule.id}
                    ref={(el) => {
                      ruleCardRefs.current[rule.id] = el;
                    }}
                    className={`tm-rc${isSel ? " sel" : ""}${rule.enabled ? "" : " off"}${conflict ? " conflict" : ""}`}
                    onClick={() => selectRule(rule.id)}
                  >
                    <div className="stime">{startLabel(rule)}</div>
                    <div className="body">
                      <div className="top">
                        <span className="n">{rule.name}</span>
                        <span className="tm-kind">{rule.mode.toUpperCase()}</span>
                        {local.linkedRuleIds.includes(rule.id) && <span className="tm-linkchip">Linked to Lights</span>}
                        <span style={{ flex: 1 }} />
                        <button
                          type="button"
                          role="switch"
                          aria-checked={rule.enabled}
                          className={`toggle-switch tm-switch-sm ${rule.enabled ? "on" : "off"}`}
                          onClick={(e) => void handleToggleRuleEnabled(rule, e)}
                        >
                          <span className="thumb" />
                        </button>
                      </div>
                      <div className="sent">
                        {unsaved ? `Unsaved draft · ${ruleSentenceSummary(rule)}` : ruleSentenceSummary(rule)}
                      </div>
                      <div className={`next${conflict ? " conflict" : ""}`}>
                        {conflict
                          ? `Overlaps ${draft?.name ?? "another rule"} · ${formatHm(parseHmsString(rule.startTime ?? rule.windowStart))}–${formatHm(parseHmsString(rule.endTime ?? rule.windowEnd))}`
                          : rule.enabled
                            ? `Next: change after ${formatClock(serverClock)}`
                            : "Disabled"}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="tm-ovr">
            <div className="oh">
              <span className="t">Manual override</span>
              <span className="s">Pauses rules, keeps them saved</span>
            </div>
            <div className="seg" style={{ height: 30, width: "100%" }}>
              <button type="button" className={`seg-btn ${!isManual ? "sel" : ""}`} disabled={isDisconnected} onClick={() => void handleOverrideMode("Auto")}>
                Auto · follow rules
              </button>
              <button type="button" className={`seg-btn ${isManual ? "sel-amber" : ""}`} disabled={isDisconnected} onClick={() => void handleOverrideMode("Manual", true, 1800)}>
                Manual
              </button>
            </div>
            <div className="btns">
              <button type="button" className="elev" disabled={isDisconnected} onClick={() => void handleOverrideMode("Manual", true, 1800)}>Force ON</button>
              <button type="button" className="elev" disabled={isDisconnected} onClick={() => void handleOverrideMode("Manual", false, 1800)}>Force OFF</button>
              <button type="button" className="elev" disabled={isDisconnected} onClick={() => void handleOverrideMode("Manual", selectedActuator?.on ?? true, 1800)}>30 min</button>
              <button type="button" className="elev" disabled={isDisconnected} onClick={() => void handleOverrideMode("Manual", selectedActuator?.on ?? true, 3600)}>1 hour</button>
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

        <section className="card tm-panel">
          {rightMode === "settings" && (
            <DeviceSettingsPanel
              device={selectedDevice}
              local={local}
              onChange={persistLocal}
            />
          )}

          {(rightMode === "presets" || rightMode === "preview") && (
            <>
              <div className="tm-eh">
                <h2>Set up timers for {DEVICE_LABEL[selectedDevice]}</h2>
                <p>
                  {rightMode === "preview"
                    ? "Check the preview on the timeline above, then apply it or customize it first."
                    : "Pick the growth stage, then start from a preset. Nothing is saved until you apply it."}
                </p>
              </div>
              <div className="tm-setup">
                <div className="tm-srow">
                  <span className="sl">Growth stage</span>
                  <div className="tm-segx" role="radiogroup" aria-label="Growth stage">
                    {STAGE_OPTIONS.map((opt) => (
                      <button key={opt.id} type="button" className={local.growthStage === opt.id ? "sel" : ""} onClick={() => setStage(opt.id)}>
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <span className="sr">Lights <b>{lightsDayLabel(local.growthStage)}</b></span>
                </div>
                {selectedDevice === "pump" && (
                  <div className="tm-srow">
                    <span className="sl">Garden system</span>
                    <div className="tm-segx" role="radiogroup" aria-label="Garden system">
                      {SYSTEM_OPTIONS.map((opt) => (
                        <button key={opt.id} type="button" className={local.gardenSystem === opt.id ? "sel" : ""} onClick={() => setSystem(opt.id)}>
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <span className="sr">
                      {local.gardenSystem ? (
                        <>Saved in <b>Device settings</b> · change anytime</>
                      ) : (
                        "Which system does the garden use?"
                      )}
                    </span>
                  </div>
                )}
              </div>
              {selectedDevice === "pump" && !local.gardenSystem ? (
                <div className="tm-notes"><div>Choose NFT, Ebb & flow, or Drip to see matching pump presets.</div></div>
              ) : (
                <div className={`tm-presets ${presets.length <= 1 ? "one" : "two"}`}>
                  {presets.map((preset) => {
                    const previewing = previewPreset?.id === preset.id;
                    return (
                      <div
                        key={preset.id}
                        className={`tm-pc wide${previewing ? " previewing" : ""}`}
                        onClick={() => !preset.disabled && void startPreview(preset)}
                      >
                        <div className="pl">
                          <div className="ptop">
                            <div className="pi"><PumpIcon size={16} /></div>
                            <h3>{preset.title}</h3>
                          </div>
                          <div className="why">
                            {preset.vegetativeValues ? "Vegetative values. " : ""}
                            {preset.reason}
                          </div>
                          <div className="mini">
                            <NightAndGrid />
                            {ghostSegmentsFromRules(presetToRules(preset, selectedDevice)).map((seg) =>
                              renderSegment(seg, { ghost: previewing, compact: true })
                            )}
                          </div>
                          <div className="summ">{preset.summary}</div>
                        </div>
                        <div className="pr">
                          <div>
                            {preset.recommended && <span className="rec">RECOMMENDED</span>}
                            {preset.disabledBadge && <span className="needs">{preset.disabledBadge}</span>}
                            {previewing && <span className="tag">PREVIEWING</span>}
                          </div>
                          <button
                            type="button"
                            className="use"
                            disabled={preset.disabled}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (previewing) void applyPreset();
                              else void startPreview(preset);
                            }}
                          >
                            {previewing ? "Apply preset" : "Preview preset"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <button type="button" className="tm-pc custom" onClick={() => startCustomDraft()}>
                <div className="pi">+</div>
                <div style={{ flex: 1 }}>
                  <h3>Build custom rule</h3>
                  <div className="why">Write your own window or interval as a sentence: ON time, repeat, active hours and days.</div>
                </div>
                <span className="use">Start from blank</span>
              </button>
              {previewError && <div className="tm-chk block">{previewError}</div>}
              <div className="tm-notes">
                {selectedDevice === "pump" && <div>The pump never stays on more than 15 min at a time; longer runs are re-sent automatically.</div>}
                {selectedDevice === "exhaust" && <div>If CO₂ is enriched, limit venting while the lights are on.</div>}
                <div>
                  {rightMode === "preview"
                    ? "Esc cancels the preview. Nothing changes on the controller until you apply."
                    : "Preset values are starting points. You can edit every time, duration and day after applying."}
                </div>
              </div>
            </>
          )}

          {rightMode === "editor" && draft && (
            <>
              <div className="tm-edh">
                <span className="nm">
                  <input
                    aria-label="Rule name"
                    value={draft.name}
                    maxLength={32}
                    onChange={(e) => updateDraft({ name: e.target.value.slice(0, 32) })}
                    style={{ background: "transparent", border: "none", fontSize: 16, fontWeight: 600, width: 160 }}
                  />
                </span>
                <span className="tm-kind">
                  {draft.id.startsWith("draft-") || draft.id.startsWith("preset-")
                    ? "NEW RULE · DRAFT"
                    : `${draft.mode.toUpperCase()} · STARTS ${startLabel(draft)}`}
                </span>
                {local.linkedRuleIds.includes(draft.id) && (
                  <span className="tm-linkbig">
                    Linked to Lights
                    <button
                      type="button"
                      className="un"
                      onClick={() => persistLocal({ ...local, linkedRuleIds: local.linkedRuleIds.filter((id) => id !== draft.id) })}
                    >
                      Unlink
                    </button>
                  </span>
                )}
                <span className="sp" />
                <div className="tm-seg2">
                  <button type="button" className={draft.mode === "Window" ? "sel" : ""} onClick={() => updateDraft({ mode: "Window", startTime: draft.startTime ?? draft.windowStart ?? "06:00:00", endTime: draft.endTime ?? draft.windowEnd ?? "22:00:00", desiredOn: true })}>Window</button>
                  <button type="button" className={draft.mode === "Interval" ? "sel" : ""} onClick={() => updateDraft({ mode: "Interval", onSeconds: draft.onSeconds ?? 840, offSeconds: draft.offSeconds ?? 30, windowStart: draft.windowStart, windowEnd: draft.windowEnd })}>Interval</button>
                </div>
                <span className="en">
                  <button type="button" className={`toggle-switch ${draft.enabled ? "on" : "off"}`} onClick={() => updateDraft({ enabled: !draft.enabled })}>
                    <span className="thumb" />
                  </button>
                  Enabled
                </span>
              </div>
              <div className="tm-editor-body">
                <div className="tm-sent">
                  <span>Turn</span>
                  <span className="tm-tok dev">{DEVICE_LABEL[selectedDevice]}</span>
                  {draft.mode === "Interval" ? (
                    <>
                      <span>ON for</span>
                      <button type="button" className={`tm-tok${openToken === "on" ? " open" : ""}`} onClick={() => setOpenToken(openToken === "on" ? null : "on")}>
                        {formatHmsString(draft.onSeconds ?? 0)}
                      </button>
                      <span>every</span>
                      <button type="button" className={`tm-tok${openToken === "every" ? " open" : ""}`} onClick={() => setOpenToken(openToken === "every" ? null : "every")}>
                        {formatHmsString(offSecondsToRepeatEvery(draft.onSeconds ?? 0, draft.offSeconds ?? 0))}
                      </button>
                      {!draft.windowStart || !draft.windowEnd ? (
                        <>
                          <span>all day</span>
                          <button type="button" className="lnk" onClick={() => updateDraft({ windowStart: "06:00:00", windowEnd: "22:00:00" })}>
                            Limit to hours…
                          </button>
                        </>
                      ) : (
                        <>
                          <span>between</span>
                          <button type="button" className={`tm-tok${openToken === "start" ? " open" : ""}`} onClick={() => setOpenToken("start")}>{draft.windowStart}</button>
                          <span>and</span>
                          <button type="button" className={`tm-tok${openToken === "end" ? " open" : ""}`} onClick={() => setOpenToken("end")}>{draft.windowEnd}</button>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <span>ON from</span>
                      <button type="button" className={`tm-tok${openToken === "start" ? " open" : ""}`} onClick={() => setOpenToken("start")}>{draft.startTime}</button>
                      <span>to</span>
                      <button type="button" className={`tm-tok${openToken === "end" ? " open" : ""}`} onClick={() => setOpenToken("end")}>{draft.endTime}</button>
                    </>
                  )}
                  <span>on</span>
                  <button type="button" className={`tm-tok${openToken === "days" ? " open" : ""}`} onClick={() => setOpenToken("days")}>
                    {formatDaysSummary(draft.daysOfWeek)}
                  </button>
                </div>

                {(openToken === "on" || openToken === "every") && draft.mode === "Interval" && (
                  <DurationEditor
                    label={openToken === "on" ? "ON duration" : "Repeat every"}
                    value={openToken === "on" ? draft.onSeconds ?? 0 : offSecondsToRepeatEvery(draft.onSeconds ?? 0, draft.offSeconds ?? 0)}
                    onChange={(sec) => {
                      if (openToken === "on") {
                        const on = Math.max(1, sec);
                        updateDraft({ onSeconds: on, offSeconds: Math.max(1, draft.offSeconds ?? 1) });
                      } else {
                        updateDraft({ offSeconds: repeatEveryToOffSeconds(draft.onSeconds ?? 1, Math.max((draft.onSeconds ?? 1) + 1, sec)) });
                      }
                    }}
                  />
                )}
                {(openToken === "start" || openToken === "end") && (
                  <TimeEditor
                    label={openToken === "start" ? "Start" : "End"}
                    value={
                      draft.mode === "Window"
                        ? openToken === "start" ? draft.startTime ?? "00:00:00" : draft.endTime ?? "00:00:00"
                        : openToken === "start" ? draft.windowStart ?? "00:00:00" : draft.windowEnd ?? "00:00:00"
                    }
                    onChange={(hms) => {
                      if (draft.mode === "Window") updateDraft(openToken === "start" ? { startTime: hms } : { endTime: hms });
                      else updateDraft(openToken === "start" ? { windowStart: hms } : { windowEnd: hms });
                    }}
                  />
                )}

                <div className="tm-days">
                  <span className="lbl">Days</span>
                  {ALL_DAYS.map((day) => {
                    const active = !draft.daysOfWeek || draft.daysOfWeek.length === 0 || draft.daysOfWeek.includes(day);
                    return (
                      <button key={day} type="button" className={`tm-day${active ? " on" : ""}`} aria-pressed={active} onClick={() => toggleDay(day)}>
                        {DAY_LABELS[day]}
                      </button>
                    );
                  })}
                  <span className="sep" />
                  <button type="button" className="tm-chip sel" onClick={() => updateDraft({ daysOfWeek: [...ALL_DAYS] })}>Every day</button>
                  <button type="button" className="tm-chip" onClick={() => updateDraft({ daysOfWeek: [...WEEKDAYS] })}>Weekdays</button>
                  <button type="button" className="tm-chip" onClick={() => updateDraft({ daysOfWeek: [...WEEKENDS] })}>Weekends</button>
                </div>

                <div className="tm-prev">
                  <div className="pvh">
                    <span className="t">Rule preview · 24 h</span>
                    <span className="s">{dailySummary?.summaryText} · now {formatClock(serverClock)}</span>
                  </div>
                  <div className="tm-pvtrack">
                    <NightAndGrid />
                    {draftSpans.map((sp) =>
                      renderSegment(
                        {
                          startSecond: sp.start,
                          endSecond: sp.end,
                          mode: draft.mode,
                          onSeconds: draft.onSeconds ?? undefined,
                          offSeconds: draft.offSeconds ?? undefined,
                          ruleName: draft.name,
                        },
                        { compact: true }
                      )
                    )}
                    {conflictCheck && (
                      <div
                        className="tm-overlap"
                        style={{
                          left: `${pct(parseHmsString(drafts.find((d) => d.id === conflictCheck.conflictingRuleId)?.startTime ?? "20:00:00"))}%`,
                          width: "8.3%",
                        }}
                      />
                    )}
                    <div className="tm-pvnow" style={{ left: `${nowPct}%` }} />
                  </div>
                  <div className="tm-pvaxis">
                    {[[0, "12 AM"], [6, "6 AM"], [12, "12 PM"], [18, "6 PM"], [24, "12 AM"]].map(([h, label]) => (
                      <span key={String(label)} style={{ left: `${(Number(h) / 24) * 100}%` }}>{label}</span>
                    ))}
                  </div>
                </div>

                <div className="tm-checks">
                  {checks.filter((c) => c.severity !== "hint").slice(0, 4).map((check) => (
                    <div key={check.id} className={`tm-chk ${check.severity === "block" ? "block" : check.severity === "ok" ? "ok" : "warn"}`}>
                      <span>{check.message}</span>
                      {check.conflictingRuleId && (
                        <button type="button" className="goto" onClick={() => goToRule(check.conflictingRuleId!)}>
                          Go to rule
                        </button>
                      )}
                    </div>
                  ))}
                  {statusMsg && <div className="tm-chk block">{statusMsg}</div>}
                </div>
              </div>
              <div className="tm-edf">
                <button type="button" className="tm-btn danger" onClick={() => setGuard("delete")}>Delete</button>
                <button
                  type="button"
                  className="tm-btn elev"
                  onClick={() => {
                    const copy = { ...cloneRule(draft), id: `draft-${Date.now()}`, name: `${draft.name} copy` };
                    setDrafts((prev) => [...prev, copy]);
                    setDraft(copy);
                    setSelectedRuleId(copy.id);
                    setDirty(true);
                  }}
                >
                  Duplicate
                </button>
                <span className="sp" />
                {dirty && <span className="unsaved"><i />Unsaved changes</span>}
                <button type="button" className="tm-btn elev lg" disabled={!dirty} onClick={handleRevert}>Revert</button>
                <button type="button" className={`tm-btn primary lg${(!dirty || saving || blocking || isDisconnected) ? " dis" : ""}`} disabled={!dirty || saving || blocking || isDisconnected} onClick={() => void handleSave()}>
                  {saving ? "Saving…" : "Save"}
                </button>
              </div>
            </>
          )}

          {rightMode === "idle" && (
            <div className="tm-emptyrules">
              <div className="t">Select a rule</div>
              <div className="s">Choose a rule on the left, or add a new one.</div>
            </div>
          )}
        </section>
      </div>

      {guard && (
        <div className="tm-dialog-back">
          <div className="tm-dialog" role="dialog">
            {guard === "leave" && (
              <>
                <h3>Save changes to {draft?.name ?? "this rule"}?</h3>
                <p>You have unsaved changes to this rule.</p>
                <div className="row">
                  <button type="button" className="tm-btn elev" onClick={() => { setGuard(null); setPendingLeave(null); }}>Cancel</button>
                  <button type="button" className="tm-btn elev" onClick={() => { handleRevert(); setGuard(null); pendingLeave?.(); setPendingLeave(null); }}>Discard</button>
                  <button type="button" className="tm-btn primary" onClick={() => { void handleSave().then(() => { setGuard(null); pendingLeave?.(); setPendingLeave(null); }); }}>Save</button>
                </div>
              </>
            )}
            {guard === "delete" && (
              <>
                <h3>Delete {draft?.name}?</h3>
                <p>This can't be undone.</p>
                <div className="row">
                  <button type="button" className="tm-btn elev" onClick={() => setGuard(null)}>Cancel</button>
                  <button type="button" className="tm-btn primary" onClick={() => void handleDelete()}>Delete</button>
                </div>
              </>
            )}
            {guard === "replace" && (
              <>
                <h3>Replace existing {DEVICE_LABEL[selectedDevice]} rules?</h3>
                <p>Replaces {deviceRules.length} existing {DEVICE_LABEL[selectedDevice]} rules.</p>
                <div className="row">
                  <button type="button" className="tm-btn elev" onClick={() => setGuard(null)}>Cancel</button>
                  <button type="button" className="tm-btn primary" onClick={() => void applyPreset(true)}>Replace</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const DurationEditor: React.FC<{ label: string; value: number; onChange: (sec: number) => void }> = ({ label, value, onChange }) => {
  const chips = [15, 30, 60, 300, 900, 3600];
  const chipLabel = (s: number) => (s < 60 ? `${s} s` : s < 3600 ? `${s / 60} min` : "1 h");
  return (
    <div className="tm-editor-pop">
      <span className="lbl">{label}</span>
      <div className="tm-stepper">
        <button type="button" className="sb" onClick={() => onChange(Math.max(1, value - 1))}>−</button>
        <HmsFields value={value} onChange={onChange} />
        <button type="button" className="sb" onClick={() => onChange(value + 1)}>+</button>
      </div>
      <div className="tm-chips">
        {chips.map((c) => (
          <button key={c} type="button" className={`tm-chip${value === c ? " sel" : ""}`} onClick={() => onChange(c)}>{chipLabel(c)}</button>
        ))}
        {!chips.includes(value) && <button type="button" className="tm-chip sel">{value >= 60 ? `${Math.round(value / 60)} min` : `${value} s`}</button>}
      </div>
    </div>
  );
};

const TimeEditor: React.FC<{ label: string; value: string; onChange: (hms: string) => void }> = ({ label, value, onChange }) => {
  const sec = value === "24:00:00" ? 86400 : parseHmsString(value);
  return (
    <div className="tm-editor-pop">
      <span className="lbl">{label}</span>
      <HmsFields value={Math.min(sec, 86399)} onChange={(s) => onChange(formatHmsString(s))} />
      <div className="tm-chips">
        <button type="button" className="tm-chip" onClick={() => onChange(formatHmsString((sec - 900 + 86400) % 86400))}>−15 min</button>
        <button type="button" className="tm-chip" onClick={() => onChange(formatHmsString((sec + 900) % 86400))}>+15 min</button>
      </div>
    </div>
  );
};

const HmsFields: React.FC<{ value: number; onChange: (sec: number) => void }> = ({ value, onChange }) => {
  const h = Math.floor(value / 3600);
  const m = Math.floor((value % 3600) / 60);
  const s = value % 60;
  const set = (nh: number, nm: number, ns: number) => onChange(Math.max(0, nh) * 3600 + Math.max(0, Math.min(59, nm)) * 60 + Math.max(0, Math.min(59, ns)));
  return (
    <div className="tm-hms">
      <input aria-label="hours" value={String(h).padStart(2, "0")} onChange={(e) => set(Number(e.target.value) || 0, m, s)} />
      <span>:</span>
      <input aria-label="minutes" value={String(m).padStart(2, "0")} onChange={(e) => set(h, Number(e.target.value) || 0, s)} />
      <span>:</span>
      <input aria-label="seconds" value={String(s).padStart(2, "0")} onChange={(e) => set(h, m, Number(e.target.value) || 0)} />
    </div>
  );
};

const DeviceSettingsPanel: React.FC<{
  device: DeviceKind;
  local: TimerLocalState;
  onChange: (next: TimerLocalState) => void;
}> = ({ device, local, onChange }) => {
  const settings = local.devices[device];
  const patch = (partial: Partial<typeof settings>) =>
    onChange({ ...local, devices: { ...local.devices, [device]: { ...settings, ...partial } } });
  const bump = (key: "minOnSeconds" | "minOffSeconds" | "maxContinuousOnSeconds", delta: number) =>
    patch({ [key]: Math.max(1, settings[key] + delta) });
  return (
    <>
      <div className="tm-edh">
        <span className="nm">Device settings · {DEVICE_LABEL[device]}</span>
        <span className="tm-kind">PENDING BACKEND KEYS</span>
        <span className="sp" />
        <span style={{ fontSize: 12.5, color: "#7A8596" }}>Last saved 7:42 PM</span>
      </div>
      <div className="tm-ds">
        <div className="tm-dsr">
          <div className="tx"><div className="t">Display name</div><div className="s">Shown on Home, Controls, Timers and Alarms.</div></div>
          <input className="tm-inp" maxLength={24} value={settings.displayName} onChange={(e) => patch({ displayName: e.target.value.slice(0, 24) })} />
        </div>
        {device === "pump" && (
          <div className="tm-dsr">
            <div className="tx"><div className="t">Garden system</div><div className="s">Chosen once. Pump presets match this system: NFT, Ebb & flow or Drip.</div></div>
            <div className="tm-segx">
              {SYSTEM_OPTIONS.map((opt) => (
                <button key={opt.id} type="button" className={local.gardenSystem === opt.id ? "sel" : ""} onClick={() => onChange({ ...local, gardenSystem: opt.id, gardenSystemAsked: true, devices: { ...local.devices, pump: { ...local.devices.pump, gardenSystem: opt.id } } })}>
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="tm-dsr">
          <div className="tx"><div className="t">Short-cycle protection</div><div className="s">Shortest ON and OFF the relay may switch. Rules that break this are flagged.</div></div>
          <div className="ctl">
            <span>Min ON</span>
            <div className="tm-dur"><button type="button" onClick={() => bump("minOnSeconds", -1)}>−</button><span className="v">{formatHmsString(settings.minOnSeconds)}</span><button type="button" onClick={() => bump("minOnSeconds", 1)}>+</button></div>
            <span>Min OFF</span>
            <div className="tm-dur"><button type="button" onClick={() => bump("minOffSeconds", -1)}>−</button><span className="v">{formatHmsString(settings.minOffSeconds)}</span><button type="button" onClick={() => bump("minOffSeconds", 1)}>+</button></div>
          </div>
        </div>
        <div className="tm-dsr">
          <div className="tx"><div className="t">Max continuous ON <span className="tm-pill-note">SAFETY CUTOFF</span></div><div className="s">Longer pump runs are re-sent automatically before this limit.</div></div>
          <div className="ctl">
            <button type="button" className={`toggle-switch ${settings.maxContinuousEnabled ? "on" : "off"}`} onClick={() => patch({ maxContinuousEnabled: !settings.maxContinuousEnabled })}><span className="thumb" /></button>
            <div className="tm-dur"><button type="button" onClick={() => bump("maxContinuousOnSeconds", -1)}>−</button><span className="v">{formatHmsString(settings.maxContinuousOnSeconds)}</span><button type="button" onClick={() => bump("maxContinuousOnSeconds", 1)}>+</button></div>
          </div>
        </div>
        <div className="tm-dsr">
          <div className="tx"><div className="t">After a power loss</div><div className="s">What the {DEVICE_LABEL[device].toLowerCase()} does when the controller starts again.</div></div>
          <div className="tm-radio3">
            <button type="button" className={settings.powerLoss === "resume" ? "sel" : ""} onClick={() => patch({ powerLoss: "resume" })}>Resume schedule</button>
            <button type="button" className={settings.powerLoss === "stayOff" ? "sel" : ""} onClick={() => patch({ powerLoss: "stayOff" })}>Stay off</button>
            <button type="button" className={settings.powerLoss === "lastState" ? "sel" : ""} onClick={() => patch({ powerLoss: "lastState" })}>Last state</button>
          </div>
        </div>
        <div className="tm-sensor">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <strong>Sensor tie-in</strong>
            <span className="tm-pill-note">NEEDS BACKEND SUPPORT</span>
            <span style={{ flex: 1 }} />
            <button type="button" className={`toggle-switch ${settings.sensorTieIn ? "on" : "off"}`} disabled><span className="thumb" /></button>
          </div>
          <div style={{ marginTop: 8, fontSize: 13.5, color: "#C9D2DE" }}>
            {device === "exhaust"
              ? "ON above 80 % RH or 80.6 °F, OFF with hysteresis."
              : `Force ${DEVICE_LABEL[device]} OFF if reservoir level is Low · resume when level recovers`}
          </div>
        </div>
      </div>
      <div className="tm-dsf">
        <span style={{ fontSize: 12.5, color: "#7A8596" }}>Settings are stored per device. Pending backend persistence.</span>
        <span style={{ flex: 1 }} />
        <button type="button" className="tm-btn elev lg">Revert</button>
        <button type="button" className="tm-btn primary lg" onClick={() => onChange(local)}>Save settings</button>
      </div>
    </>
  );
};
