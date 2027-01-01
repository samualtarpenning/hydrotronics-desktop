import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp, useClock } from "../context/AppContext";
import {
  DayCode,
  DeviceKind,
  GardenSystem,
  GrowthStage,
  TimerPreviewResponse,
  TimerRuleDto,
} from "../types/api";
import { formatClock, formatShortDate, toIsoDate, zonedClockParts } from "../utils/format";
import {
  ALL_DAYS,
  DAY_LABELS,
  applyWindowDrag,
  canonicalTimerDeviceKind,
  cloneRule,
  emptyRuleDraft,
  parseHmsString,
  secondsFromPointer,
  snapSeconds,
  sortRulesByStartTime,
  WEEKDAYS,
  WEEKENDS,
  windowLengthSeconds,
  ruleAppliesOnDate,
} from "../utils/timers";
import { applyOptimisticActuatorOverride, replaceActuator } from "../utils/actuatorOverride";
import { findActuatorByKind } from "../utils/actuators";
import { CommandErrorRow } from "../components/CommandErrorRow";
import { BusyButton } from "../components/loaders/BusyButton";
import { FriendlyError } from "../utils/friendlyError";
import {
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
import { saveTimerRulesBatch } from "../utils/timerBatch";
import { extractConflictingRuleIds, toFriendlyTimerError } from "../utils/timerConflict";
import { toTimerRuleWrite } from "../utils/timerWrite";
import { buildPreviewFromRules } from "../utils/timerPreview";
import { CloseIcon } from "../components/Icons";
import {
  applyCreateDrag,
  applyRuleBounds,
  axisLabelsForTrack,
  detectLiveOverlap,
  durationLabel,
  formatRangeClock,
  formatTimerClock,
  nextFiveMinuteMark,
  overrideChipLabel,
  placeNow,
  planPresetPreview,
  popUndo,
  pushUndo,
  reconcileTimerConflict,
  remoteTimersNote,
  ruleBlockTimeLabel,
  ruleCountLabel,
  ruleWindowBounds,
  snapBackMessage,
  UNDO_TOAST_MS,
  UndoEntry,
  EDGE_HIT_PX,
  DRAG_THRESHOLD_MOUSE,
} from "../utils/timerCanvas";
import { DEVICE_COLOR, DEVICE_LABEL, DEVICE_ORDER, deviceMeta, pct, TrackBackdrop } from "./timers/timerUi";

type ViewMode = "day" | "week";
type DrawerKind = "inspector" | "presets" | null;
type InspectorTab = "rule" | "all" | "settings";
type GuardKind = "delete" | "replace" | null;

interface DragState {
  kind: "create" | "move" | "resize" | "preset";
  device: DeviceKind;
  ruleId?: string;
  edge?: "start" | "end";
  originX: number;
  originY: number;
  started: boolean;
  pointerId: number;
  grabOffset: number;
  origStart: number;
  origEnd: number;
  start: number;
  end: number;
  preset?: TimerPreset;
}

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

function cloneRules(rules: TimerRuleDto[]): TimerRuleDto[] {
  return rules.map(cloneRule);
}

export const TimersScreen: React.FC = () => {
  const {
    demoMode,
    api,
    actuators,
    setActuators,
    timerRules,
    setTimerRules,
    refreshTimers,
    controlsPaused,
    setScreen,
    timersShot,
    timersEpoch,
    systemTime,
    systemStatus,
    serverTimeZone,
  } = useApp();
  const { serverClock } = useClock();

  const isDisconnected = controlsPaused;
  const clockTrusted = systemTime?.ntpSynced !== false && systemStatus.clockSynced !== false;
  const frozenShot = demoMode ? timersShot : null;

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

  const [view, setView] = useState<ViewMode>(frozenShot === "week" ? "week" : "day");
  const [viewDate, setViewDate] = useState(() => new Date(serverClock));
  const [selectedDevice, setSelectedDevice] = useState<DeviceKind>(
    frozenShot === "presets" || frozenShot === "preview" ? "pump" : "lights"
  );
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(
    frozenShot === "inspector" || frozenShot === "editor" ? "rule-lights-day" : null
  );
  const [drawer, setDrawer] = useState<DrawerKind>(
    frozenShot === "inspector" || frozenShot === "editor"
      ? "inspector"
      : frozenShot === "presets" || frozenShot === "preview"
        ? "presets"
        : null
  );
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("rule");
  const [presetFilter, setPresetFilter] = useState<DeviceKind | "all">(
    frozenShot === "presets" || frozenShot === "preview" ? "pump" : "all"
  );
  const [draft, setDraft] = useState<TimerRuleDto | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewPreset, setPreviewPreset] = useState<TimerPreset | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<FriendlyError | null>(null);
  const [remoteNote, setRemoteNote] = useState(false);
  const [guard, setGuard] = useState<GuardKind>(null);
  const [undoStack, setUndoStack] = useState<UndoEntry<TimerRuleDto[]>[]>([]);
  const [toast, setToast] = useState<{ label: string; at: number } | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [shakeId, setShakeId] = useState<string | null>(null);
  const [hoverRuleId, setHoverRuleId] = useState<string | null>(null);
  const [chipHover, setChipHover] = useState(false);
  const [weekPreviews, setWeekPreviews] = useState<Record<string, TimerPreviewResponse>>({});
  const [serverConflictIds, setServerConflictIds] = useState<string[]>([]);
  const [goToRuleId, setGoToRuleId] = useState<string | null>(null);
  const [popover, setPopover] = useState<{ rule: TimerRuleDto; x: number; y: number } | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [overlayDrawer, setOverlayDrawer] = useState(false);
  const [nowPlace, setNowPlace] = useState({ pillLeft: 0, hidden: new Set<string>(), nowLeft: 0 });

  const lastOverrideRef = useRef<{ id: string; mode: "Auto" | "Manual"; forceOn?: boolean; durationSec: number } | null>(null);
  const epochRef = useRef(timersEpoch);
  const canvasRef = useRef<HTMLElement | null>(null);
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const axisRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;

  const zonedNow = zonedClockParts(serverClock, serverTimeZone);
  const nowSeconds = zonedNow.hours * 3600 + zonedNow.minutes * 60 + zonedNow.seconds;
  const dateIso = toIsoDate(viewDate, serverTimeZone);

  const rulesForDate = useMemo(
    () => timerRules.filter((r) => r.enabled && ruleAppliesOnDate(r, dateIso)),
    [timerRules, dateIso]
  );

  const selectedRule = rulesForDate.find((r) => r.id === selectedRuleId) ?? draft;
  useEffect(() => {
    if (frozenShot === "preview" || frozenShot === "presets") {
      const preset = presetsForDevice({ deviceKind: "pump", stage: "fruiting", gardenSystem: "nft" })[0];
      if (preset) {
        setPreviewPreset(preset);
        setSelectedDevice("pump");
        setDrawer("presets");
        setPresetFilter("pump");
      }
    }
    if (frozenShot === "canvas" || frozenShot == null) {
      setHoverRuleId("rule-lights-day");
    }
    if (frozenShot === "inspector" || frozenShot === "editor") {
      const lights = timerRules.find((r) => r.id === "rule-lights-day") ?? timerRules.find((r) => canonicalTimerDeviceKind(r.deviceKind) === "lights");
      if (lights) {
        setSelectedDevice("lights");
        setSelectedRuleId(lights.id);
        setDraft(cloneRule(lights));
        setDrawer("inspector");
        setInspectorTab("rule");
      }
    }
  }, [frozenShot, timerRules]);

  useEffect(() => {
    if (selectedRule && !dirty && !selectedRule.id.startsWith("draft-")) {
      setDraft(cloneRule(selectedRule));
    }
  }, [selectedRule?.id]);

  useEffect(() => {
    if (epochRef.current !== timersEpoch) {
      epochRef.current = timersEpoch;
      const note = remoteTimersNote(Boolean(draft && dirty) || Boolean(popover));
      if (note) setRemoteNote(true);
    }
  }, [timersEpoch, dirty, draft, popover]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), UNDO_TOAST_MS);
    return () => window.clearTimeout(id);
  }, [toast]);

  const previewPlan = useMemo(() => {
    if (!previewPreset) return null;
    const kind = previewPreset.deviceKind;
    return planPresetPreview({
      deviceKind: kind,
      existingRules: rulesForDate,
      previewRules: presetToRules(previewPreset, kind),
    });
  }, [previewPreset, rulesForDate]);

  const measureNow = useCallback(() => {
    const rows = rowsRef.current;
    const axis = axisRef.current;
    const pill = pillRef.current;
    const track = rows?.querySelector(".tm3-track") as HTMLElement | null;
    if (!rows || !axis || !pill || !track) return;
    const axisBox = axis.getBoundingClientRect();
    const trackBox = track.getBoundingClientRect();
    const trackLeft = trackBox.left - axisBox.left;
    const trackRight = trackLeft + trackBox.width;
    const labels = [...axis.querySelectorAll<HTMLElement>("span[data-hour]")].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.dataset.hour ?? "",
        hour: Number(el.dataset.hour),
        left: r.left - axisBox.left,
        right: r.right - axisBox.left,
      };
    });
    const placed = placeNow({
      nowSeconds,
      trackLeft,
      trackRight,
      pillHalfWidth: pill.getBoundingClientRect().width / 2,
      labels,
      collisionPx: 6,
      narrow,
    });
    const rowsBox = rows.getBoundingClientRect();
    setNowPlace({
      pillLeft: placed.pillLeft,
      hidden: new Set(placed.hiddenIds),
      nowLeft: trackBox.left - rowsBox.left + trackBox.width * (nowSeconds / 86400),
    });
    setNarrow(Boolean(drawer) || trackBox.width < 560);
  }, [nowSeconds, drawer, narrow]);

  useLayoutEffect(() => {
    measureNow();
  }, [measureNow, drawer, view, nowSeconds, overlayDrawer]);

  useEffect(() => {
    const onResize = () => {
      setOverlayDrawer(window.innerWidth < 1180);
      measureNow();
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [measureNow]);

  const showToast = (label: string, snapshot: TimerRuleDto[]) => {
    setUndoStack((prev) => pushUndo(prev, { label, snapshot: cloneRules(snapshot), at: Date.now() }));
    setToast({ label, at: Date.now() });
  };

  const saveRule = async (rule: TimerRuleDto, previous: TimerRuleDto[], label: string, isNew: boolean) => {
    if (demoMode) {
      const saved = isNew ? { ...rule, id: `rule-${Date.now()}` } : rule;
      const next = isNew ? [...previous.filter((r) => r.id !== rule.id), saved] : previous.map((r) => (r.id === rule.id ? saved : r));
      setTimerRules(next);
      setSelectedRuleId(saved.id);
      setDraft(cloneRule(saved));
      setDirty(false);
      showToast(label, previous);
      return saved;
    }
    try {
      const body = toTimerRuleWrite(rule);
      const saved = isNew ? await api.createTimerRule(body) : await api.updateTimerRule(rule.id, body);
      const next = isNew
        ? [...previous.filter((r) => r.id !== rule.id), saved]
        : previous.map((r) => (r.id === saved.id ? saved : r));
      setTimerRules(next);
      setSelectedRuleId(saved.id);
      setDraft(cloneRule(saved));
      setDirty(false);
      setServerConflictIds([]);
      showToast(label, previous);
      await refreshTimers();
      return saved;
    } catch (error) {
      const recon = reconcileTimerConflict({ previousRules: previous, error, action: isNew ? "create" : "save" });
      setTimerRules(recon.rules);
      setStatusMsg(recon.message);
      setGoToRuleId(recon.goToRuleId);
      setServerConflictIds(extractConflictingRuleIds(error));
      if (!demoMode) await refreshTimers();
      throw error;
    }
  };

  const handleUndo = async () => {
    const popped = popUndo(undoStack);
    if (!popped.entry) return;
    setUndoStack(popped.stack);
    setToast(null);
    const snapshot = popped.entry.snapshot;
    setTimerRules(cloneRules(snapshot));
    if (demoMode) return;
    try {
      await saveTimerRulesBatch(
        api,
        { rules: snapshot.map(toTimerRuleWrite), replaceExisting: "all", dryRun: false },
        timerRules
      );
      await refreshTimers();
    } catch (error) {
      setStatusMsg(toFriendlyTimerError(error, timerRules).message);
    }
  };

  const startPreview = async (preset: TimerPreset, device = preset.deviceKind) => {
    if (preset.disabled) return;
    setPreviewPreset(preset);
    setSelectedDevice(device);
    setPreviewError(null);
    setDrawer("presets");
    const existing = rulesForDate.filter((r) => canonicalTimerDeviceKind(r.deviceKind) === device);
    const rules = presetToRules(preset, device).map(toTimerRuleWrite);
    try {
      if (!demoMode) {
        await saveTimerRulesBatch(api, { rules, replaceExisting: "devices", dryRun: true }, timerRules);
      } else {
        void existing;
      }
    } catch (error) {
      setPreviewError(toFriendlyTimerError(error, timerRules).message);
    }
  };

  const applyPreset = async (replaceConfirmed = false) => {
    if (!previewPreset) return;
    const kind = previewPreset.deviceKind;
    const existing = rulesForDate.filter((r) => canonicalTimerDeviceKind(r.deviceKind) === kind);
    if (existing.length > 0 && !replaceConfirmed) {
      setGuard("replace");
      return;
    }
    const rules = presetToRules(previewPreset, kind);
    const previous = cloneRules(timerRules);
    setSaving(true);
    try {
      if (demoMode) {
        const next = [
          ...timerRules.filter((r) => canonicalTimerDeviceKind(r.deviceKind) !== kind),
          ...rules.map((r, i) => ({ ...r, id: `applied-${Date.now()}-${i}` })),
        ];
        setTimerRules(next);
        showToast(`Applied ${previewPreset.title.split(" · ")[0]}`, previous);
      } else {
        await saveTimerRulesBatch(
          api,
          { rules: rules.map(toTimerRuleWrite), replaceExisting: "devices", dryRun: false },
          timerRules
        );
        await refreshTimers();
        showToast(`Applied preset`, previous);
      }
      if (previewPreset.rules.some((r) => r.linkedToLights)) {
        persistLocal({
          ...local,
          linkedRuleIds: [...new Set([...local.linkedRuleIds, ...rules.map((r) => r.id)])],
        });
      }
      setPreviewPreset(null);
      setDrawer(null);
    } catch (error) {
      const recon = reconcileTimerConflict({ previousRules: previous, error, action: "save" });
      setTimerRules(recon.rules);
      setStatusMsg(recon.message);
      setGoToRuleId(recon.goToRuleId);
    } finally {
      setSaving(false);
      setGuard(null);
    }
  };

  const handleSave = async () => {
    if (!draft || isDisconnected) return;
    const siblings = timerRules.filter((r) => r.id !== draft.id);
    const checks = validateRuleDraft({
      draft,
      siblings: [...siblings, draft],
      protection: protectionFromSettings(local.devices[canonicalTimerDeviceKind(draft.deviceKind)]),
      gardenSystem: local.gardenSystem,
      stage: local.growthStage,
      serverConflictIds,
    });
    if (hasBlockingCheck(checks)) {
      setStatusMsg(checks.find((c) => c.severity === "block")?.message ?? "Can't save this rule.");
      return;
    }
    setSaving(true);
    try {
      const isNew = draft.id.startsWith("draft-") || draft.id.startsWith("preset-") || !timerRules.some((r) => r.id === draft.id);
      await saveRule(draft, cloneRules(timerRules), isNew ? `Created ${DEVICE_LABEL[canonicalTimerDeviceKind(draft.deviceKind)]} rule` : `Saved ${DEVICE_LABEL[canonicalTimerDeviceKind(draft.deviceKind)]} rule`, isNew);
      setPopover(null);
    } catch {
      /* status already set */
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const target = draft ?? selectedRule;
    if (!target) return;
    const previous = cloneRules(timerRules);
    try {
      if (!demoMode && !target.id.startsWith("draft-")) await api.deleteTimerRule(target.id);
      setTimerRules((prev) => prev.filter((r) => r.id !== target.id));
      setDraft(null);
      setSelectedRuleId(null);
      setDirty(false);
      showToast(`Deleted ${DEVICE_LABEL[canonicalTimerDeviceKind(target.deviceKind)]} rule`, previous);
      if (!demoMode) await refreshTimers();
    } catch (error) {
      setStatusMsg(toFriendlyTimerError(error, timerRules).message);
    } finally {
      setGuard(null);
    }
  };

  const handleOverrideMode = async (kind: DeviceKind, mode: "Auto" | "Manual", forceOn?: boolean, durationSec = 1800) => {
    const actuator = findActuatorByKind(actuators, kind);
    if (!actuator || isDisconnected) return;
    const previous = actuator;
    lastOverrideRef.current = { id: actuator.id, mode, forceOn, durationSec };
    setActuators((prev) => replaceActuator(prev, applyOptimisticActuatorOverride(actuator, mode, forceOn, durationSec)));
    if (demoMode) {
      setCommandError(null);
      return;
    }
    try {
      if (mode === "Auto") await api.clearActuatorOverride(actuator.id);
      else {
        const updated = await api.setActuatorOverride(actuator.id, {
          on: forceOn ?? actuator.on,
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

  const openInspector = (rule: TimerRuleDto, tab: InspectorTab = "rule") => {
    setSelectedDevice(canonicalTimerDeviceKind(rule.deviceKind));
    setSelectedRuleId(rule.id);
    setDraft(cloneRule(rule));
    setDirty(false);
    setDrawer("inspector");
    setInspectorTab(tab);
    setPopover(null);
  };

  const beginCreateDraft = (kind: DeviceKind, start: number, end: number, anchor?: { x: number; y: number }) => {
    const last = sortRulesByStartTime(rulesForDate.filter((r) => canonicalTimerDeviceKind(r.deviceKind) === kind)).at(-1);
    const mode = last?.mode === "Interval" ? "Interval" : "Window";
    const created = emptyRuleDraft(kind, start, mode);
    const bounded = applyRuleBounds({ ...created, name: "New rule" }, start, end);
    setSelectedDevice(kind);
    setDraft(bounded);
    setSelectedRuleId(bounded.id);
    setDirty(true);
    const canvasBox = canvasRef.current?.getBoundingClientRect();
    const x = canvasBox ? Math.min(Math.max(24, (anchor?.x ?? 280) + 168), canvasBox.width - 320) : 280;
    const y = canvasBox ? Math.min(Math.max(72, anchor?.y ?? 160), canvasBox.height - 220) : 160;
    setPopover({ rule: bounded, x, y });
  };

  const onTrackPointerDown = (kind: DeviceKind, e: React.PointerEvent<HTMLDivElement>) => {
    if (isDisconnected || frozenShot === "drag") return;
    const track = e.currentTarget;
    const rect = track.getBoundingClientRect();
    const seconds = snapSeconds(secondsFromPointer(e.clientX, rect.left, rect.width), { shift: e.shiftKey, alt: e.altKey });
    const target = e.target as HTMLElement;
    const block = target.closest(".tm3-blk") as HTMLElement | null;
    const grip = target.closest(".tm3-grip") as HTMLElement | null;
    track.setPointerCapture(e.pointerId);

    if (block && block.dataset.ruleId && !grip) {
      const box = block.getBoundingClientRect();
      const fromLeft = e.clientX - box.left;
      const fromRight = box.right - e.clientX;
      if (fromLeft <= EDGE_HIT_PX || fromRight <= EDGE_HIT_PX) {
        const rule = rulesForDate.find((r) => r.id === block.dataset.ruleId);
        if (rule) {
          const bounds = ruleWindowBounds(rule);
          setDrag({
            kind: "resize",
            device: kind,
            ruleId: rule.id,
            edge: fromLeft <= EDGE_HIT_PX ? "start" : "end",
            originX: e.clientX,
            originY: e.clientY,
            started: false,
            pointerId: e.pointerId,
            grabOffset: 0,
            origStart: bounds.start,
            origEnd: bounds.end,
            start: bounds.start,
            end: bounds.end,
          });
          return;
        }
      }
    }

    if (grip && block) {
      const ruleId = block.dataset.ruleId;
      const rule = rulesForDate.find((r) => r.id === ruleId);
      if (!rule) return;
      const bounds = ruleWindowBounds(rule);
      const next: DragState = {
        kind: "resize",
        device: kind,
        ruleId: rule.id,
        edge: grip.dataset.edge === "start" ? "start" : "end",
        originX: e.clientX,
        originY: e.clientY,
        started: false,
        pointerId: e.pointerId,
        grabOffset: 0,
        origStart: bounds.start,
        origEnd: bounds.end,
        start: bounds.start,
        end: bounds.end,
      };
      setDrag(next);
      return;
    }

    if (block && block.dataset.ruleId) {
      const rule = rulesForDate.find((r) => r.id === block.dataset.ruleId);
      if (!rule) return;
      const bounds = ruleWindowBounds(rule);
      const pointer = secondsFromPointer(e.clientX, rect.left, rect.width);
      setDrag({
        kind: "move",
        device: kind,
        ruleId: rule.id,
        originX: e.clientX,
        originY: e.clientY,
        started: false,
        pointerId: e.pointerId,
        grabOffset: pointer - bounds.start,
        origStart: bounds.start,
        origEnd: bounds.end,
        start: bounds.start,
        end: bounds.end,
      });
      return;
    }

    setDrag({
      kind: "create",
      device: kind,
      originX: e.clientX,
      originY: e.clientY,
      started: false,
      pointerId: e.pointerId,
      grabOffset: 0,
      origStart: seconds,
      origEnd: seconds,
      start: seconds,
      end: seconds,
    });
  };

  const onTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const current = dragRef.current;
    if (!current || current.pointerId !== e.pointerId) return;
    const dx = Math.abs(e.clientX - current.originX);
    const dy = Math.abs(e.clientY - current.originY);
    const started = current.started || dx >= DRAG_THRESHOLD_MOUSE || dy >= DRAG_THRESHOLD_MOUSE;
    const track = e.currentTarget;
    const rect = track.getBoundingClientRect();
    const pointer = secondsFromPointer(e.clientX, rect.left, rect.width);
    const snap = { shift: e.shiftKey, alt: e.altKey };

    if (current.kind === "create") {
      const range = applyCreateDrag({ anchorSeconds: current.origStart, pointerSeconds: pointer, snap });
      setDrag({ ...current, started, start: range.start, end: range.end });
      return;
    }
    if (!started) {
      setDrag({ ...current, started });
      return;
    }
    const rule = rulesForDate.find((r) => r.id === current.ruleId);
    if (!rule) return;
    if (current.kind === "move") {
      const next = applyWindowDrag({
        start: current.origStart,
        end: current.origEnd,
        pointerSeconds: pointer,
        edge: "move",
        snap,
        grabOffset: current.grabOffset,
      });
      setDrag({ ...current, started, start: next.start, end: next.end === 0 ? 86400 : next.end });
      return;
    }
    const next = applyWindowDrag({
      start: current.origStart,
      end: current.origEnd,
      pointerSeconds: pointer,
      edge: current.edge ?? "end",
      snap,
      keepLengthOnStart: current.device === "lights" && current.edge === "start",
    });
    setDrag({ ...current, started, start: next.start, end: next.end === 0 ? 86400 : next.end });
  };

  const finishDrag = async (e: React.PointerEvent<HTMLDivElement>) => {
    const current = dragRef.current;
    if (!current || current.pointerId !== e.pointerId) return;
    setDrag(null);
    const track = e.currentTarget;
    const rect = track.getBoundingClientRect();

    if (current.kind === "create") {
      if (!current.started) {
        const start = current.origStart;
        beginCreateDraft(current.device, start, Math.min(86400, start + 3600), { x: e.clientX - rect.left + 168, y: 90 });
        return;
      }
      beginCreateDraft(current.device, current.start, current.end, { x: e.clientX - rect.left + 168, y: 90 });
      return;
    }

    if (!current.started || !current.ruleId) {
      const rule = rulesForDate.find((r) => r.id === current.ruleId);
      if (rule) openInspector(rule);
      return;
    }

    const rule = rulesForDate.find((r) => r.id === current.ruleId);
    if (!rule) return;
    const moved = applyRuleBounds(rule, current.start, current.end);
    const overlap = detectLiveOverlap(moved, rulesForDate);
    if (overlap.hasOverlap) {
      setShakeId(rule.id);
      window.setTimeout(() => setShakeId(null), 220);
      setStatusMsg(snapBackMessage(overlap.ruleName ?? "another rule", current.kind === "resize" ? "resize" : "move"));
      return;
    }
    const previous = cloneRules(timerRules);
    const nextRules = previous.map((r) => (r.id === rule.id ? moved : r));
    if (current.device === "lights") {
      for (const linked of previous.filter((r) => local.linkedRuleIds.includes(r.id))) {
        const updated = applyRuleBounds(linked, current.start, current.end);
        const idx = nextRules.findIndex((r) => r.id === linked.id);
        if (idx >= 0) nextRules[idx] = updated;
      }
    }
    setTimerRules(nextRules);
    const label = current.kind === "resize" ? `Resized ${DEVICE_LABEL[current.device]} rule` : `Moved ${DEVICE_LABEL[current.device]} rule`;
    if (demoMode) {
      showToast(label, previous);
      return;
    }
    try {
      if (current.device === "lights") {
        await saveTimerRulesBatch(
          api,
          {
            rules: nextRules.filter((r) => r.id === rule.id || local.linkedRuleIds.includes(r.id)).map(toTimerRuleWrite),
            replaceExisting: "none",
            dryRun: false,
          },
          previous
        );
      } else {
        await api.updateTimerRule(rule.id, toTimerRuleWrite(moved));
      }
      showToast(label, previous);
      await refreshTimers();
    } catch (error) {
      const recon = reconcileTimerConflict({
        previousRules: previous,
        error,
        action: current.kind === "resize" ? "resize" : "move",
      });
      setTimerRules(recon.rules);
      setStatusMsg(recon.message);
      setGoToRuleId(recon.goToRuleId);
      await refreshTimers();
    }
  };

  const nudgeSelected = async (delta: number, resizeEnd: boolean) => {
    const rule = rulesForDate.find((r) => r.id === selectedRuleId);
    if (!rule) return;
    const bounds = ruleWindowBounds(rule);
    let start = bounds.start;
    let end = bounds.end;
    if (resizeEnd) {
      end = Math.max(start + 60, Math.min(86400, end + delta));
    } else {
      const length = windowLengthSeconds(start, end === 86400 ? 0 : end) || 3600;
      start = (start + delta + 86400) % 86400;
      end = rule.deviceKind === "lights" || bounds.end - bounds.start === length ? start + length : end + delta;
      if (end > 86400) end -= 86400;
    }
    const moved = applyRuleBounds(rule, start, end >= 86400 ? 86400 : end);
    const overlap = detectLiveOverlap(moved, rulesForDate);
    if (overlap.hasOverlap) {
      setStatusMsg(snapBackMessage(overlap.ruleName ?? "another rule"));
      return;
    }
    await saveRule(moved, cloneRules(timerRules), `Moved ${DEVICE_LABEL[canonicalTimerDeviceKind(rule.deviceKind)]} rule`, false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        void handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (dirty && draft) void handleSave();
        return;
      }
      if (e.key === "Escape") {
        if (drag) {
          setDrag(null);
          return;
        }
        if (popover) {
          setPopover(null);
          setDraft(null);
          setDirty(false);
          return;
        }
        if (previewPreset) {
          setPreviewPreset(null);
          return;
        }
        if (drawer) {
          setDrawer(null);
          return;
        }
        setSelectedRuleId(null);
        return;
      }
      if (!selectedRuleId) return;
      if (e.key === "Enter") {
        const rule = rulesForDate.find((r) => r.id === selectedRuleId);
        if (rule) openInspector(rule);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        setGuard("delete");
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const step = e.shiftKey ? 60 : 300;
        const delta = (e.key === "ArrowRight" ? 1 : -1) * step;
        void nudgeSelected(delta, e.altKey);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (view !== "week") return;
    const days = weekDates(viewDate);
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
  }, [view, demoMode, api, timerRules, viewDate]);

  const setStage = (stage: GrowthStage) => persistLocal({ ...local, growthStage: stage });
  const setSystem = (gardenSystem: GardenSystem) =>
    persistLocal({
      ...local,
      gardenSystem,
      gardenSystemAsked: true,
      devices: { ...local.devices, pump: { ...local.devices.pump, gardenSystem } },
    });

  const axis = axisLabelsForTrack(narrow ? 400 : 800, Boolean(drawer) || narrow);
  const days = weekDates(viewDate);
  const inspectorRule = draft ?? selectedRule;
  const allRulesForDevice = sortRulesByStartTime(timerRules.filter((r) => canonicalTimerDeviceKind(r.deviceKind) === selectedDevice));

  const visiblePresets = (() => {
    const kinds: DeviceKind[] = presetFilter === "all" ? ["lights", "pump", "fan", "exhaust"] : [presetFilter];
    return kinds.flatMap((kind) =>
      presetsForDevice({
        deviceKind: kind,
        stage: local.growthStage,
        gardenSystem: kind === "pump" ? local.gardenSystem : "nft",
      })
    );
  })();

  const dragOverlap = (() => {
    if (!drag || !drag.started || !drag.ruleId) return null;
    const rule = rulesForDate.find((r) => r.id === drag.ruleId);
    if (!rule) return null;
    return detectLiveOverlap(applyRuleBounds(rule, drag.start, drag.end), rulesForDate);
  })();

  const tooltip = (() => {
    if (frozenShot === "drag") return null;
    if (!drag?.started) return null;
    if (drag.kind === "create") {
      return { text: `Release to create · ${formatRangeClock(drag.start, drag.end)} · ${durationLabel(drag.start, drag.end)}`, bad: false };
    }
    if (dragOverlap?.hasOverlap) return { text: dragOverlap.message ?? "", bad: true };
    if (drag.kind === "resize") {
      const delta = (drag.end - drag.origEnd) || (drag.start - drag.origStart);
      const sign = delta >= 0 ? "+" : "−";
      return {
        text: `${formatTimerClock(drag.edge === "start" ? drag.start : drag.end)} · ${sign}${durationLabel(0, Math.abs(delta))} (5 min snap · hold Shift for 1 min)`,
        bad: false,
      };
    }
    const extra = drag.device === "lights" ? " · Ideal (start moves end)" : "";
    return { text: `${formatRangeClock(drag.start, drag.end)} · ${durationLabel(drag.start, drag.end)}${extra}`, bad: false };
  })();

  const renderBlock = (
    rule: TimerRuleDto,
    opts: {
      dim?: boolean;
      selected?: boolean;
      hover?: boolean;
      lifted?: boolean;
      conflict?: boolean;
      preview?: boolean;
      ghost?: boolean;
      create?: boolean;
      start?: number;
      end?: number;
      hideLabel?: boolean;
    } = {}
  ) => {
    const kind = canonicalTimerDeviceKind(rule.deviceKind);
    const bounds = opts.start != null && opts.end != null ? { start: opts.start, end: opts.end } : ruleWindowBounds(rule);
    const start = bounds.start;
    const end = bounds.end > bounds.start ? bounds.end : 86400;
    const width = Math.max(0.6, pct(end) - pct(start));
    const linked = local.linkedRuleIds.includes(rule.id) || kind === "exhaust";
    const stripes = rule.mode === "Interval";
    const showGrips = Boolean(opts.hover || opts.selected || opts.lifted);
    const name = opts.preview ? `Preview: ${rule.name}` : rule.name;
    const time = ruleBlockTimeLabel(rule);
    const narrowBlock = width < 8;
    return (
      <React.Fragment key={`${rule.id}-${start}-${opts.preview ? "p" : "r"}`}>
        <div
          className={`tm3-blk ${kind}${opts.selected ? " sel" : ""}${opts.hover ? " hover" : ""}${opts.dim ? " dim" : ""}${opts.lifted ? " lifted" : ""}${opts.conflict ? " conflict" : ""}${opts.preview ? " preview" : ""}${opts.ghost ? " ghostorig" : ""}${opts.create ? " create" : ""}${shakeId === rule.id ? " shake" : ""}`}
          style={{ left: `${pct(start)}%`, width: `${width}%` }}
          data-rule-id={opts.preview || opts.ghost ? undefined : rule.id}
          role="button"
          tabIndex={opts.preview || opts.ghost ? -1 : 0}
          aria-label={`${rule.name}, ${formatRangeClock(start, end)}, ${DEVICE_LABEL[kind]}`}
          title={`${rule.name} · ${time}`}
          onMouseEnter={() => setHoverRuleId(rule.id)}
          onMouseLeave={() => setHoverRuleId((id) => (id === rule.id ? null : id))}
        >
          {stripes && <div className="stripes" />}
          {!opts.hideLabel && !opts.dim && (
            <div className={`txt${stripes ? " pill" : ""}`}>
              <div className="n">
                {linked && kind !== "lights" ? "🔗 " : ""}
                {narrowBlock ? rule.name : name}
              </div>
              {!narrowBlock && <div className="t">{opts.preview ? time : time}</div>}
            </div>
          )}
          {opts.create && <div className="edge" />}
        </div>
        {showGrips && !opts.preview && !opts.ghost && (
          <>
            <div className="tm3-grip" data-edge="start" style={{ left: `calc(${pct(start)}% - 2px)` }} role="slider" aria-label="Resize start">
              <i />
            </div>
            <div className="tm3-grip" data-edge="end" style={{ left: `calc(${pct(end)}% - 10px)` }} role="slider" aria-label="Resize end">
              <i />
            </div>
          </>
        )}
      </React.Fragment>
    );
  };

  const frozenDrag = frozenShot === "drag";

  return (
    <div className="tm3-screen">
      {!clockTrusted && (
        <div className="tm3-clockban">
          Clock not trusted — schedules paused. Lights hold their last state; fan and exhaust are off.
        </div>
      )}

      <div className="tm3-body">
        {overlayDrawer && drawer && <div className="tm3-scrim show" onClick={() => setDrawer(null)} />}
        <div className="tm3-main">
          <div className="tm3-tb">
            <div className="tm3-seg">
              <button type="button" className={view === "day" ? "sel" : ""} onClick={() => setView("day")}>Day</button>
              <button type="button" className={view === "week" ? "sel" : ""} onClick={() => setView("week")}>Week</button>
            </div>
            <div className="tm3-datenav">
              <button type="button" className="nb" aria-label="Previous day" onClick={() => setViewDate((d) => { const n = new Date(d); n.setDate(d.getDate() - 1); return n; })}>‹</button>
              <span className="d">{formatShortDate(viewDate, serverTimeZone)}</span>
              <button type="button" className="nb" aria-label="Next day" onClick={() => setViewDate((d) => { const n = new Date(d); n.setDate(d.getDate() + 1); return n; })}>›</button>
            </div>
            <button type="button" className="tm3-chipbtn" onClick={() => setViewDate(new Date(serverClock))}>Today</button>
            <span className="sp" />
            <button type="button" className="tm3-btn sec" onClick={() => { setDrawer("presets"); setPreviewPreset(null); }}>Presets</button>
            <button
              type="button"
              className="tm3-btn pri"
              onClick={() => {
                const start = nextFiveMinuteMark(nowSeconds);
                beginCreateDraft(selectedDevice, start, Math.min(86400, start + 3600), { x: 320, y: 150 });
              }}
            >
              + New rule
            </button>
          </div>

          <section className="tm3-canvas" ref={canvasRef}>
            {view === "day" ? (
              <>
                <div className="tm3-rows" ref={rowsRef}>
                  {DEVICE_ORDER.map((dev) => {
                    const Icon = dev.icon;
                    const act = findActuatorByKind(actuators, dev.kind);
                    const manual = act?.mode?.toLowerCase() === "manual";
                    const isOn = Boolean(act?.on);
                    const rowRules = sortRulesByStartTime(rulesForDate.filter((r) => canonicalTimerDeviceKind(r.deviceKind) === dev.kind));
                    const linked = dev.kind === "exhaust" && rowRules.some((r) => local.linkedRuleIds.includes(r.id) || r.name.toLowerCase().includes("lights"));
                    const dimOthers = Boolean(drawer === "inspector" && selectedDevice !== dev.kind);
                    const previewing = previewPlan && previewPlan.deviceKind === dev.kind;
                    const override = act?.override;
                    return (
                      <div
                        key={dev.kind}
                        className={`tm3-row${dimOthers ? " dimrow" : ""}${selectedDevice === dev.kind && drawer === "inspector" ? " focus" : ""}${drag?.kind === "preset" ? (drag.preset?.deviceKind === dev.kind ? " accept" : " reject") : ""}`}
                        data-k={dev.kind}
                      >
                        <div className="tm3-rh">
                          <div className="l1">
                            <Icon size={17} color={isOn ? DEVICE_COLOR[dev.kind] : "#8A95A6"} />
                            <span className="nm">{dev.label}</span>
                            <button
                              type="button"
                              className="gear"
                              aria-label={`${dev.label} settings`}
                              onClick={() => {
                                setSelectedDevice(dev.kind);
                                setDrawer("inspector");
                                setInspectorTab("settings");
                              }}
                            >
                              ⋯
                            </button>
                          </div>
                          <div className="l2">
                            <span className={`st${isOn ? " on" : ""}`}>
                              <span className="tm3-dot" style={{ background: isOn ? DEVICE_COLOR[dev.kind] : "#5A6575" }} />
                              {isOn ? "ON" : "OFF"}
                            </span>
                            <div className="tm3-mode" role="group" aria-label={`${dev.label} mode`}>
                              <button type="button" className={!manual ? "sel" : ""} onClick={() => void handleOverrideMode(dev.kind, "Auto")}>Auto</button>
                              <button type="button" className={manual ? "sel manual" : ""} onClick={() => void handleOverrideMode(dev.kind, "Manual", isOn, 3600)}>Manual</button>
                            </div>
                          </div>
                          <div className="meta">{linked ? "🔗 Linked to Lights" : ruleCountLabel(rowRules.length, false)}</div>
                        </div>
                        <div
                          className="tm3-track"
                          onPointerDown={(e) => onTrackPointerDown(dev.kind, e)}
                          onPointerMove={onTrackPointerMove}
                          onPointerUp={(e) => void finishDrag(e)}
                          onPointerCancel={() => setDrag(null)}
                        >
                          <TrackBackdrop />
                          {frozenDrag ? (
                            <FrozenDragRow kind={dev.kind} />
                          ) : (
                            <>
                              {rowRules.map((rule) => {
                                const beingDragged = drag?.started && drag.ruleId === rule.id;
                                const dimmed = Boolean(previewing && previewPlan?.dimmedIds.includes(rule.id));
                                return (
                                  <React.Fragment key={rule.id}>
                                    {beingDragged && renderBlock(rule, { ghost: true, start: ruleWindowBounds(rule).start, end: ruleWindowBounds(rule).end })}
                                    {renderBlock(beingDragged ? applyRuleBounds(rule, drag!.start, drag!.end) : rule, {
                                      dim: dimmed,
                                      hideLabel: dimmed,
                                      selected: selectedRuleId === rule.id,
                                      hover: hoverRuleId === rule.id,
                                      lifted: beingDragged,
                                      conflict: Boolean(beingDragged && dragOverlap?.hasOverlap),
                                    })}
                                  </React.Fragment>
                                );
                              })}
                              {previewing && previewPlan?.replacingLabels.map((item) => {
                                const rule = rowRules.find((r) => r.id === item.ruleId);
                                if (!rule) return null;
                                const b = ruleWindowBounds(rule);
                                return (
                                  <div key={`rep-${item.ruleId}`} className="tm3-previewlbl" style={{ left: `${pct(b.start)}%`, top: "calc(50% - 48px)" }}>
                                    {item.label}
                                  </div>
                                );
                              })}
                              {previewing && previewPlan?.previewRules.map((rule) => renderBlock(rule, { preview: true }))}
                              {drag?.kind === "create" && drag.device === dev.kind && drag.started &&
                                renderBlock(
                                  { ...emptyRuleDraft(dev.kind, drag.start), name: "New rule", id: "creating" },
                                  { create: true, start: drag.start, end: drag.end }
                                )}
                              {dragOverlap?.hasOverlap && drag?.device === dev.kind && dragOverlap.start != null && dragOverlap.end != null && (
                                <div className="tm3-ovl" style={{ left: `${pct(dragOverlap.start)}%`, width: `${Math.max(0.4, pct(dragOverlap.end) - pct(dragOverlap.start))}%` }} />
                              )}
                              {manual && (
                                <>
                                  <div
                                    className="tm3-manual-band"
                                    style={{
                                      left: `${pct(nowSeconds)}%`,
                                      width: `${Math.max(1, pct(Math.min(86400, nowSeconds + (override?.remainingSeconds ?? 3600))) - pct(nowSeconds))}%`,
                                    }}
                                  />
                                  <div
                                    className="tm3-manchip"
                                    style={{ right: 10, top: "calc(50% - 12px)" }}
                                    onMouseEnter={() => setChipHover(true)}
                                    onMouseLeave={() => setChipHover(false)}
                                  >
                                    {overrideChipLabel(override?.remainingSeconds ?? 3600, override?.untilAuto)}
                                    {chipHover && (
                                      <button type="button" className="resume" onClick={() => void handleOverrideMode(dev.kind, "Auto")}>Resume</button>
                                    )}
                                  </div>
                                </>
                              )}
                              {rowRules.length === 0 && !(drag?.kind === "create" && drag.device === dev.kind) && (
                                <div className="tm3-emptyhint">Drag anywhere to add</div>
                              )}
                              {dev.kind === "lights" && hoverRuleId && rowRules.some((r) => r.id === hoverRuleId) && frozenShot !== "inspector" && (
                                <div className="tm3-linkchip" style={{ left: `${pct(14 * 3600)}%`, top: "calc(50% + 35px)" }}>🔗 Linked: Exhaust</div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div className="tm3-nowline" style={{ left: nowPlace.nowLeft, top: 0, bottom: 0 }} />
                  {tooltip && (
                    <div className={`tm3-tip${tooltip.bad ? " bad" : ""}`} style={{ left: 220, top: 18 }}>{tooltip.text}</div>
                  )}
                  {frozenDrag && <FrozenDragTips />}
                </div>
                <div className="tm3-axis" ref={axisRef}>
                  {axis.map(([hour, label]) => (
                    <span
                      key={`${hour}-${label}`}
                      data-hour={String(hour)}
                      style={{
                        left: `${(hour / 24) * 100}%`,
                        visibility: nowPlace.hidden.has(String(hour)) ? "hidden" : "visible",
                      }}
                    >
                      {label}
                    </span>
                  ))}
                  <div
                    ref={pillRef}
                    className={`tm3-nowpill${narrow || drawer ? " narrow" : ""}`}
                    style={{ left: nowPlace.pillLeft }}
                  >
                    {narrow || drawer ? (
                      <>
                        <small>Now</small>
                        {formatClock(serverClock, false, serverTimeZone)}
                      </>
                    ) : (
                      <>Now {formatClock(serverClock, false, serverTimeZone)}</>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="tm3-week">
                <div />
                {days.map((day) => (
                  <div key={day.iso} className={`hd${day.today ? " today" : ""}`}>{day.label}</div>
                ))}
                {DEVICE_ORDER.map((dev) => (
                  <React.Fragment key={dev.kind}>
                    <div className="rl">{dev.label}</div>
                    {days.map((day) => {
                      const preview = weekPreviews[day.iso] ?? buildPreviewFromRules(timerRules, day.iso);
                      const segs = preview.devices.find((d) => d.deviceKind === dev.kind)?.segments ?? [];
                      return (
                        <div key={day.iso} className="cell">
                          {segs.filter((s) => s.source !== "override").map((seg) => (
                            <div
                              key={`${seg.ruleId}-${seg.startSecond}`}
                              className="mini"
                              style={{
                                left: `${pct(seg.startSecond)}%`,
                                width: `${Math.max(0.6, pct(seg.endSecond) - pct(seg.startSecond))}%`,
                                background: `${DEVICE_COLOR[dev.kind]}55`,
                                border: `1px solid ${DEVICE_COLOR[dev.kind]}`,
                              }}
                            />
                          ))}
                        </div>
                      );
                    })}
                  </React.Fragment>
                ))}
              </div>
            )}

            <div className="tm3-cfoot">
              {frozenShot === "drag" ? (
                <div className="tm3-toast">
                  Moved Lights rule
                  <button type="button" className="u">Undo</button>
                  <span className="bar" style={{ width: "62%" }} />
                </div>
              ) : previewPreset ? (
                <div className="tm3-pvbar">
                  <span className="t">{previewPreset.title.split(" · ")[0]} on {DEVICE_LABEL[previewPreset.deviceKind]}</span>
                  <span className="s">· replaces {previewPlan?.replaced.length ?? 0} existing {(previewPlan?.replaced.length ?? 0) === 1 ? "rule" : "rules"}</span>
                  <span className="sp" />
                  <button type="button" className="tm3-btn sec sm" onClick={() => setPreviewPreset(null)}>Cancel</button>
                  <button type="button" className="tm3-btn pri sm" disabled={saving} onClick={() => void applyPreset()}>Apply preset</button>
                </div>
              ) : toast ? (
                <div className="tm3-toast">
                  {toast.label}
                  <button type="button" className="u" onClick={() => void handleUndo()}>Undo</button>
                  <span className="bar" style={{ width: `${Math.max(0, 100 - ((Date.now() - toast.at) / UNDO_TOAST_MS) * 100)}%` }} />
                </div>
              ) : (
                <span>Drag empty space to create · Drag edges to resize · Drag body to move · Click to edit</span>
              )}
              {!previewPreset && <span className="sp" />}
              {!previewPreset && (
                <>
                  <button type="button" className="tm3-undo" onClick={() => void handleUndo()}>Undo</button>
                  <span className="lg"><i className="tm3-lg-ov" />Override</span>
                  <span className="lg"><i className="tm3-lg-cf" />Conflict</span>
                </>
              )}
            </div>
          </section>
        </div>

        {drawer === "inspector" && (
          <aside className={`tm3-drawer${overlayDrawer ? " overlay" : ""}`}>
            <div className="tm3-dh">
              {React.createElement(deviceMeta(selectedDevice).icon, { size: 18, color: DEVICE_COLOR[selectedDevice] })}
              <h2>{DEVICE_LABEL[selectedDevice]}</h2>
              <span className="sp" />
              <div className="tm3-dtabs">
                <button type="button" className={inspectorTab === "rule" ? "sel" : ""} onClick={() => setInspectorTab("rule")}>Rule</button>
                <button type="button" className={inspectorTab === "all" ? "sel" : ""} onClick={() => setInspectorTab("all")}>All rules ({allRulesForDevice.length})</button>
                <button type="button" className={inspectorTab === "settings" ? "sel" : ""} onClick={() => setInspectorTab("settings")}>Settings</button>
              </div>
              <button type="button" className="x" aria-label="Close" onClick={() => setDrawer(null)}><CloseIcon size={16} /></button>
            </div>
            <div className="tm3-dbody">
              {remoteNote && <div className="tm3-quiet">Updated from another device</div>}
              {inspectorTab === "rule" && inspectorRule && (
                <RuleEditor
                  rule={inspectorRule}
                  stage={local.growthStage}
                  linked={local.linkedRuleIds.includes(inspectorRule.id) || selectedDevice === "exhaust"}
                  onChange={(next) => { setDraft(next); setDirty(true); }}
                  onUnlink={() => persistLocal({ ...local, linkedRuleIds: local.linkedRuleIds.filter((id) => id !== inspectorRule.id) })}
                />
              )}
              {inspectorTab === "all" && (
                <div className="tm3-rulelist">
                  {allRulesForDevice.map((rule) => (
                    <div key={rule.id} className={`tm3-ruleitem${rule.id === selectedRuleId ? " sel" : ""}`} onClick={() => openInspector(rule)}>
                      <div style={{ flex: 1 }}>
                        <div className="nm">{rule.name}</div>
                        <div className="tm">{ruleBlockTimeLabel(rule)}</div>
                      </div>
                      <button
                        type="button"
                        className={`toggle-switch ${rule.enabled ? "on" : "off"}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const next = !rule.enabled;
                          setTimerRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, enabled: next } : r)));
                          if (!demoMode) void api.setTimerRuleEnabled(rule.id, next).then(() => refreshTimers());
                        }}
                      >
                        <span className="thumb" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {inspectorTab === "settings" && (
                <SettingsTab
                  device={selectedDevice}
                  local={local}
                  onChange={persistLocal}
                  manual={findActuatorByKind(actuators, selectedDevice)?.mode?.toLowerCase() === "manual"}
                  onOverride={(mode, forceOn, sec) => void handleOverrideMode(selectedDevice, mode, forceOn, sec)}
                />
              )}
              {statusMsg && (
                <div className="tm3-quiet">
                  {statusMsg}
                  {goToRuleId && (
                    <button type="button" className="tm3-btn sec sm" onClick={() => {
                      const rule = timerRules.find((r) => r.id === goToRuleId);
                      if (rule) openInspector(rule);
                    }}>Go to rule</button>
                  )}
                </div>
              )}
            </div>
            {inspectorTab === "rule" && (
              <div className="tm3-dfoot">
                <button type="button" className="del" onClick={() => setGuard("delete")}>Delete</button>
                <button
                  type="button"
                  className="tm3-ibtn"
                  title="Duplicate"
                  onClick={() => {
                    if (!inspectorRule) return;
                    const copy = { ...cloneRule(inspectorRule), id: `draft-${Date.now()}`, name: `${inspectorRule.name} copy` };
                    setDraft(copy);
                    setSelectedRuleId(copy.id);
                    setDirty(true);
                  }}
                >
                  ⧉
                </button>
                <span className="sp" />
                <button type="button" className="tm3-btn ghost sm" onClick={() => { if (selectedRule) { setDraft(cloneRule(selectedRule)); setDirty(false); } }}>Revert</button>
                <BusyButton type="button" className="tm3-btn pri" disabled={saving || isDisconnected} busy={saving} busyLabel="Saving…" onClick={() => void handleSave()}>Save</BusyButton>
              </div>
            )}
          </aside>
        )}

        {drawer === "presets" && (
          <aside className={`tm3-drawer${overlayDrawer ? " overlay" : ""}`}>
            <div className="tm3-dh">
              <h2>Presets</h2>
              <span className="sp" />
              <button type="button" className="x" aria-label="Close" onClick={() => { setDrawer(null); setPreviewPreset(null); }}><CloseIcon size={16} /></button>
            </div>
            <div className="tm3-dbody">
              <div className="tm3-seg full">
                {STAGE_OPTIONS.map((opt) => (
                  <button key={opt.id} type="button" className={local.growthStage === opt.id ? "sel" : ""} onClick={() => setStage(opt.id)}>{opt.label}</button>
                ))}
              </div>
              <div className="tm3-filters">
                {(["all", "lights", "pump", "fan", "exhaust"] as const).map((id) => (
                  <button key={id} type="button" className={`tm3-fp${presetFilter === id ? " sel" : ""}`} onClick={() => setPresetFilter(id)}>
                    {id === "all" ? "All" : DEVICE_LABEL[id]}
                  </button>
                ))}
              </div>
              {(presetFilter === "pump" || presetFilter === "all") && (
                <div className="tm3-sysrow">
                  <div className="tm3-seg">
                    {SYSTEM_OPTIONS.map((opt) => (
                      <button key={opt.id} type="button" className={local.gardenSystem === opt.id ? "sel" : ""} onClick={() => setSystem(opt.id)}>{opt.label}</button>
                    ))}
                  </div>
                  <span className="cap">Saved in Settings</span>
                </div>
              )}
              {visiblePresets.map((preset) => {
                const previewing = previewPreset?.id === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={`tm3-pcard${previewing ? " pv" : ""}`}
                    onClick={() => !preset.disabled && void startPreview(preset)}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement).closest(".dg")) {
                        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                        setDrag({
                          kind: "preset",
                          device: preset.deviceKind,
                          originX: e.clientX,
                          originY: e.clientY,
                          started: true,
                          pointerId: e.pointerId,
                          grabOffset: 0,
                          origStart: 0,
                          origEnd: 0,
                          start: 0,
                          end: 0,
                          preset,
                        });
                      }
                    }}
                  >
                    <div className="pt">
                      <span className="dg" title="Drag onto row">⋮⋮</span>
                      <h3>{preset.title.split(" · ")[0]}</h3>
                      {previewing && <span className="pvb">PREVIEWING</span>}
                    </div>
                    <div className="sub">{preset.summary}</div>
                    <div className="why">{preset.vegetativeValues ? "Vegetative values. " : ""}{(preset.reason.split(". ")[0] ?? preset.reason).replace(/\.+$/, "")}.</div>
                    <div className="mini">
                      <div className="band" style={{ left: 0, right: 0, background: `${DEVICE_COLOR[preset.deviceKind]}55`, border: `1px dashed ${DEVICE_COLOR[preset.deviceKind]}` }} />
                    </div>
                    <div className="pf">
                      <span className="drag">Drag onto row</span>
                      <span className="sp" />
                      {previewing && (
                        <button type="button" className="tm3-btn sec sm" onClick={(e) => { e.stopPropagation(); setPreviewPreset(null); }}>Cancel preview</button>
                      )}
                    </div>
                  </div>
                );
              })}
              <div className="tm3-customrow">
                <span>+ Build custom rule</span>
                <span className="sp" />
                <button type="button" className="tm3-btn sec sm" onClick={() => beginCreateDraft(presetFilter === "all" ? selectedDevice : presetFilter, nextFiveMinuteMark(nowSeconds), nextFiveMinuteMark(nowSeconds) + 3600)}>Start blank</button>
              </div>
              {previewError && <div className="tm3-quiet">{previewError}</div>}
              <div className="tm3-qnote">
                {presetFilter === "pump" || presetFilter === "all"
                  ? "Pump never runs past 15 min continuously; longer runs re-send automatically."
                  : presetFilter === "exhaust"
                    ? "If CO₂ is enriched, limit venting while the lights are on."
                    : "Preset values are starting points. You can edit every time after applying."}
              </div>
            </div>
          </aside>
        )}
      </div>

      {popover && draft && (
        <div className="tm3-pop" style={{ left: popover.x, top: popover.y }}>
          <strong>{draft.name}</strong>
          <div className="row">{formatRangeClock(ruleWindowBounds(draft).start, ruleWindowBounds(draft).end)}</div>
          <div className="tm3-seg full">
            <button type="button" className={draft.mode === "Window" ? "sel" : ""} onClick={() => setDraft({ ...draft, mode: "Window", startTime: draft.startTime ?? "09:00:00", endTime: draft.endTime ?? "10:00:00", desiredOn: true })}>Window</button>
            <button type="button" className={draft.mode === "Interval" ? "sel" : ""} onClick={() => setDraft({ ...draft, mode: "Interval", onSeconds: 840, offSeconds: 30 })}>Interval</button>
          </div>
          {detectLiveOverlap(draft, timerRules).hasOverlap && (
            <div className="bad">{detectLiveOverlap(draft, timerRules).message?.replace(" · release to cancel", "")} · {DEVICE_LABEL[canonicalTimerDeviceKind(draft.deviceKind)]}</div>
          )}
          <div className="acts">
            <button type="button" className="tm3-btn ghost sm" onClick={() => { setPopover(null); setDraft(null); setDirty(false); }}>Cancel</button>
            <button type="button" className="tm3-btn sec sm" onClick={() => { setPopover(null); setDrawer("inspector"); setInspectorTab("rule"); }}>More…</button>
            <BusyButton type="button" className="tm3-btn pri sm" disabled={detectLiveOverlap(draft, timerRules).hasOverlap} busy={saving} busyLabel="Saving…" onClick={() => void handleSave()}>Save</BusyButton>
          </div>
        </div>
      )}

      {guard && (
        <div className="tm3-dialog-back">
          <div className="tm3-dialog" role="dialog">
            {guard === "delete" && (
              <>
                <h3>Delete {draft?.name ?? selectedRule?.name}?</h3>
                <p>Undo stays available for 6 seconds.</p>
                <div className="row">
                  <button type="button" className="tm3-btn sec" onClick={() => setGuard(null)}>Cancel</button>
                  <button type="button" className="tm3-btn pri" onClick={() => void handleDelete()}>Delete</button>
                </div>
              </>
            )}
            {guard === "replace" && previewPreset && (
              <>
                <h3>Replace existing {DEVICE_LABEL[previewPreset.deviceKind]} rules?</h3>
                <p>Replaces {previewPlan?.replaced.length ?? 0} existing {DEVICE_LABEL[previewPreset.deviceKind]} rules.</p>
                <div className="row">
                  <button type="button" className="tm3-btn sec" onClick={() => setGuard(null)}>Cancel</button>
                  <button type="button" className="tm3-btn pri" onClick={() => void applyPreset(true)}>Replace</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {commandError && (
        <CommandErrorRow
          error={commandError}
          onRetry={() => {
            const last = lastOverrideRef.current;
            if (last) {
              const kind = (findActuatorByKind(actuators, selectedDevice)?.id === last.id ? selectedDevice : selectedDevice);
              void handleOverrideMode(kind, last.mode, last.forceOn, last.durationSec);
            }
          }}
          onDismiss={() => setCommandError(null)}
          onOpenSettings={() => setScreen("settings")}
        />
      )}
    </div>
  );
};

const RuleEditor: React.FC<{
  rule: TimerRuleDto;
  stage: GrowthStage;
  linked: boolean;
  onChange: (rule: TimerRuleDto) => void;
  onUnlink: () => void;
}> = ({ rule, stage, linked, onChange, onUnlink }) => {
  const bounds = ruleWindowBounds(rule);
  const hours = windowLengthSeconds(bounds.start, bounds.end === 86400 ? 0 : bounds.end) / 3600;
  const chipClass = hours > 20 ? "bad" : hours < 14 || hours > 16 ? "warn" : "";
  const days = rule.daysOfWeek && rule.daysOfWeek.length > 0 ? rule.daysOfWeek : [...ALL_DAYS];
  const toggleDay = (day: DayCode) => {
    const has = days.includes(day);
    const next = has ? days.filter((d) => d !== day) : [...days, day];
    if (next.length === 0) return;
    onChange({ ...rule, daysOfWeek: next.length === 7 ? [...ALL_DAYS] : next });
  };
  return (
    <>
      <div className="tm3-ttl">
        <span className="t">
          <input aria-label="Rule name" value={rule.name} maxLength={32} onChange={(e) => onChange({ ...rule, name: e.target.value.slice(0, 32) })} />
          ✎
        </span>
        <span className="sp" />
        <span className="tm3-en">
          <button type="button" className={`toggle-switch ${rule.enabled ? "on" : "off"}`} onClick={() => onChange({ ...rule, enabled: !rule.enabled })}>
            <span className="thumb" />
          </button>
          Enabled
        </span>
      </div>
      <div className="tm3-seg full">
        <button type="button" className={rule.mode === "Window" ? "sel" : ""} onClick={() => onChange({ ...rule, mode: "Window", startTime: rule.startTime ?? "06:00:00", endTime: rule.endTime ?? "22:00:00", desiredOn: true })}>Window</button>
        <button type="button" className={rule.mode === "Interval" ? "sel" : ""} onClick={() => onChange({ ...rule, mode: "Interval", onSeconds: rule.onSeconds ?? 840, offSeconds: rule.offSeconds ?? 30 })}>Interval</button>
      </div>
      <div className="tm3-fld">
        <div className="lab">Time</div>
        <div className="tm3-times">
          <label className="tm3-tp foc">
            <span className="k">Start</span>
            <input
              value={formatTimerClock(bounds.start)}
              onChange={(e) => {
                const parsed = parseClockInput(e.target.value);
                if (parsed == null) return;
                if (rule.deviceKind === "lights" && rule.mode === "Window") {
                  const length = windowLengthSeconds(bounds.start, bounds.end === 86400 ? 0 : bounds.end);
                  onChange(applyRuleBounds(rule, parsed, (parsed + length) % 86400 || 86400));
                } else {
                  onChange(applyRuleBounds(rule, parsed, bounds.end));
                }
              }}
            />
          </label>
          <span className="tm3-arrow">→</span>
          <label className="tm3-tp">
            <span className="k">End</span>
            <input
              value={formatTimerClock(bounds.end >= 86400 ? 0 : bounds.end)}
              onChange={(e) => {
                const parsed = parseClockInput(e.target.value);
                if (parsed == null) return;
                onChange(applyRuleBounds(rule, bounds.start, parsed === 0 ? 86400 : parsed));
              }}
            />
          </label>
        </div>
        {rule.deviceKind === "lights" && <div className="tm3-hint">Moving start moves end</div>}
        {rule.deviceKind === "lights" && (
          <div className={`tm3-okchip ${chipClass}`}>
            {Math.round(hours)} h · {chipClass ? "Check day length" : `Ideal for ${stage[0].toUpperCase()}${stage.slice(1)}`}
          </div>
        )}
      </div>
      <div className="tm3-fld">
        <div className="lab">Days</div>
        <div className="tm3-days">
          {ALL_DAYS.map((day) => (
            <button key={day} type="button" className={`tm3-day${days.includes(day) ? " on" : ""}`} onClick={() => toggleDay(day)}>{DAY_LABELS[day]}</button>
          ))}
        </div>
        <div className="tm3-qlinks">
          <button type="button" className={days.length === 7 ? "sel" : ""} onClick={() => onChange({ ...rule, daysOfWeek: [...ALL_DAYS] })}>Daily</button>
          <button type="button" onClick={() => onChange({ ...rule, daysOfWeek: [...WEEKDAYS] })}>Weekdays</button>
          <button type="button" onClick={() => onChange({ ...rule, daysOfWeek: [...WEEKENDS] })}>Weekends</button>
        </div>
      </div>
                  {(linked || rule.deviceKind === "lights") && (
        <div className="tm3-linked">
          <span>🔗 Linked: Exhaust follows Lights</span>
          <span className="sp" />
          <button type="button" className="un" onClick={onUnlink}>Unlink</button>
        </div>
      )}
      <div className="tm3-fld" style={{ marginTop: "auto" }}>
        <div className="lab">Coverage · 24 h</div>
        <div className="tm3-strip">
          <div className="tm3-night" style={{ left: 0, width: `${pct(6 * 3600)}%` }} />
          <div className="b" style={{ left: `${pct(bounds.start)}%`, width: `${pct(bounds.end) - pct(bounds.start)}%`, background: `${DEVICE_COLOR[canonicalTimerDeviceKind(rule.deviceKind)]}73`, border: `1px solid ${DEVICE_COLOR[canonicalTimerDeviceKind(rule.deviceKind)]}` }} />
        </div>
        <div className="tm3-sax">
          {[[0, "12 AM"], [6, "6 AM"], [12, "12 PM"], [18, "6 PM"], [24, "12 AM"]].map(([h, label]) => (
            <span key={`${h}-${label}`} style={{ left: `${(Number(h) / 24) * 100}%` }}>{label}</span>
          ))}
        </div>
      </div>
    </>
  );
};

function parseClockInput(text: string): number | null {
  const trimmed = text.trim();
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec(trimmed);
  if (!m) {
    const hms = parseHmsString(trimmed);
    return Number.isFinite(hms) ? hms : null;
  }
  let h = Number(m[1]);
  const min = Number(m[2]);
  const ap = m[3]?.toUpperCase();
  if (ap === "PM" && h < 12) h += 12;
  if (ap === "AM" && h === 12) h = 0;
  return h * 3600 + min * 60;
}

const SettingsTab: React.FC<{
  device: DeviceKind;
  local: TimerLocalState;
  onChange: (next: TimerLocalState) => void;
  manual: boolean;
  onOverride: (mode: "Auto" | "Manual", forceOn?: boolean, durationSec?: number) => void;
}> = ({ device, local, onChange, manual, onOverride }) => {
  const settings = local.devices[device];
  const patch = (partial: Partial<typeof settings>) =>
    onChange({ ...local, devices: { ...local.devices, [device]: { ...settings, ...partial } } });
  return (
    <>
      <div className="tm3-dsr">
        <div className="t">Display name</div>
        <input className="tm3-tp" style={{ height: 36 }} value={settings.displayName} onChange={(e) => patch({ displayName: e.target.value.slice(0, 24) })} />
      </div>
      {device === "pump" && (
        <div className="tm3-dsr">
          <div className="t">Garden system</div>
          <div className="s">Saved in Settings. Pump presets match NFT, Ebb & flow, or Drip.</div>
          <div className="tm3-seg">
            {SYSTEM_OPTIONS.map((opt) => (
              <button key={opt.id} type="button" className={local.gardenSystem === opt.id ? "sel" : ""} onClick={() => onChange({ ...local, gardenSystem: opt.id, gardenSystemAsked: true, devices: { ...local.devices, pump: { ...local.devices.pump, gardenSystem: opt.id } } })}>
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="tm3-dsr">
        <div className="t">Manual override</div>
        <div className="s">Pauses rules and keeps them saved.</div>
        <div className="tm3-ovrbtns">
          <button type="button" className="tm3-btn sec sm" onClick={() => onOverride("Manual", true, 1800)}>Force ON</button>
          <button type="button" className="tm3-btn sec sm" onClick={() => onOverride("Manual", false, 1800)}>Force OFF</button>
          <button type="button" className="tm3-btn sec sm" onClick={() => onOverride("Manual", undefined, 1800)}>30 min</button>
          <button type="button" className="tm3-btn sec sm" onClick={() => onOverride("Manual", undefined, 3600)}>1 hour</button>
        </div>
        {manual && <button type="button" className="tm3-btn pri sm" onClick={() => onOverride("Auto")}>Resume rules</button>}
      </div>
    </>
  );
};

const FrozenDragRow: React.FC<{ kind: DeviceKind }> = ({ kind }) => {
  if (kind === "lights") {
    return (
      <>
        <div className="tm3-blk lights ghostorig" style={{ left: `${pct(6 * 3600)}%`, width: `${pct(16 * 3600)}%` }} />
        <div className="tm3-blk lights lifted" style={{ left: `${pct(7 * 3600)}%`, width: `${pct(16 * 3600)}%` }}>
          <div className="txt"><div className="n">Daylight window</div><div className="t">7:00 AM – 11:00 PM · 16 h</div></div>
        </div>
        <div className="tm3-grip" style={{ left: `calc(${pct(7 * 3600)}% - 2px)` }}><i /></div>
        <div className="tm3-grip" style={{ left: `calc(${pct(23 * 3600)}% - 10px)` }}><i /></div>
      </>
    );
  }
  if (kind === "pump") {
    return (
      <>
        <div className="tm3-blk pump create" style={{ left: `${pct(9 * 3600)}%`, width: `${pct(5 * 3600)}%` }}>
          <div className="txt"><div className="n">New rule</div><div className="t">9:00 AM – 2:00 PM · 5 h</div></div>
          <div className="edge" />
        </div>
        <div className="tm3-emptyhint">Drag anywhere to add</div>
      </>
    );
  }
  if (kind === "fan") {
    return (
      <>
        <div className="tm3-blk fan hover" style={{ left: `${pct(8 * 3600)}%`, width: `${pct(13.5 * 3600)}%` }}>
          <div className="txt"><div className="n">Air circulation</div><div className="t">8:00 AM – 9:30 PM</div></div>
        </div>
        <div className="tm3-grip" style={{ left: `calc(${pct(8 * 3600)}% - 2px)` }}><i /></div>
        <div className="tm3-grip" style={{ left: `calc(${pct(21.5 * 3600)}% - 10px)` }}><i /></div>
      </>
    );
  }
  return (
    <>
      <div className="tm3-blk exhaust" style={{ left: `${pct(18 * 3600)}%`, width: `${pct(4 * 3600)}%` }}>
        <div className="txt" style={{ alignItems: "flex-end", textAlign: "right" }}>
          <div className="n">Evening vent</div>
          <div className="t">6:00–10:00 PM</div>
        </div>
      </div>
      <div className="tm3-blk exhaust lifted conflict" style={{ left: `${pct(16.5 * 3600)}%`, width: `${pct(2 * 3600)}%` }} />
      <div className="tm3-ovl" style={{ left: `${pct(18 * 3600)}%`, width: `${pct(0.5 * 3600)}%` }} />
    </>
  );
};

const FrozenDragTips: React.FC = () => (
  <>
    <div className="tm3-tip" style={{ left: "42%", top: 18 }}>7:00 AM – 11:00 PM <span className="mut">· 16 h · Ideal (start moves end)</span></div>
    <div className="tm3-tip" style={{ left: "38%", top: "28%" }}>Release to create <span className="mut">· 9:00 AM – 2:00 PM · 5 h</span></div>
    <div className="tm3-tip" style={{ left: "58%", top: "52%" }}>9:30 PM <span className="mut">· +1 h 30 m (5 min snap · hold Shift for 1 min)</span></div>
    <div className="tm3-tip bad" style={{ left: "48%", top: "74%" }}>Overlaps Evening vent (6:00 – 10:00 PM) · release to cancel</div>
  </>
);
