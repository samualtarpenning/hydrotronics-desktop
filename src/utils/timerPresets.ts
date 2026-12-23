import { DeviceKind, GardenSystem, GrowthStage, TimerRuleDto } from "../types/api";
import { ALL_DAYS } from "./timers";

export interface TimerPresetRule {
  name: string;
  mode: "Window" | "Interval";
  startTime?: string | null;
  endTime?: string | null;
  onSeconds?: number | null;
  offSeconds?: number | null;
  windowStart?: string | null;
  windowEnd?: string | null;
  linkedToLights?: boolean;
}

export interface TimerPreset {
  id: string;
  deviceKind: DeviceKind;
  title: string;
  reason: string;
  summary: string;
  recommended?: boolean;
  disabled?: boolean;
  disabledBadge?: string;
  vegetativeValues?: boolean;
  rules: TimerPresetRule[];
}

export const LIGHTS_WINDOW: Record<GrowthStage, { start: string; end: string; hours: number; label: string }> = {
  propagation: { start: "06:00:00", end: "20:00:00", hours: 14, label: "14 h · 06:00–20:00" },
  vegetative: { start: "06:00:00", end: "22:00:00", hours: 16, label: "16 h · 06:00–22:00" },
  fruiting: { start: "06:00:00", end: "22:00:00", hours: 16, label: "16 h · 06:00–22:00" },
};

export const NFT_PRESET_TITLE = "Continuous film · 840 s on / 30 s off";

function lightsPreset(stage: GrowthStage): TimerPreset {
  const win = LIGHTS_WINDOW[stage];
  const reason =
    stage === "propagation"
      ? "14 h suits propagation."
      : "16 h gave earlier flowers and more fruit than 12 h indoors.";
  return {
    id: `lights-${stage}`,
    deviceKind: "lights",
    title: `Daylight ${win.start.slice(0, 5)}–${win.end.slice(0, 5)} · ${win.hours} h`,
    reason,
    summary: `${win.hours} h ON per day · every day`,
    recommended: true,
    rules: [
      {
        name: "Daylight",
        mode: "Window",
        startTime: win.start,
        endTime: win.end,
      },
    ],
  };
}

function nftPreset(): TimerPreset {
  return {
    id: "pump-nft",
    deviceKind: "pump",
    title: NFT_PRESET_TITLE,
    reason: "NFT roots have almost no water buffer. Warn if the off gap is over 2 min; strong warning over 5 min.",
    summary: "All day · every day · 30 s off every 14 min 30 s",
    recommended: true,
    rules: [
      {
        name: "Continuous film",
        mode: "Interval",
        onSeconds: 840,
        offSeconds: 30,
        windowStart: null,
        windowEnd: null,
      },
    ],
  };
}

function ebbPreset(stage: GrowthStage): TimerPreset {
  const fruiting = stage === "fruiting";
  const vegetativeValues = stage === "propagation";
  const onSeconds = 600;
  const offSeconds = fruiting ? 10200 : 17400;
  const floods = fruiting ? 6 : 4;
  const offLabel = fruiting ? "2 h 50 min" : "4 h 50 min";
  return {
    id: `pump-ebb-${fruiting ? "fruiting" : "vegetative"}`,
    deviceKind: "pump",
    title: `${floods} floods a day · 10 min on / ${offLabel} off`,
    reason: vegetativeValues
      ? "Vegetative values. Confirmed propagation values are not available yet. Flood length 5–15 min."
      : "Flood length 5–15 min.",
    summary: `${floods} floods · 06:00–21:00 · every day`,
    recommended: true,
    vegetativeValues,
    rules: [
      {
        name: fruiting ? "Fruiting floods" : "Vegetative floods",
        mode: "Interval",
        onSeconds,
        offSeconds,
        windowStart: "06:00:00",
        windowEnd: "21:00:00",
      },
    ],
  };
}

function dripPreset(stage: GrowthStage): TimerPreset {
  const fruiting = stage === "fruiting";
  const vegetativeValues = stage === "propagation";
  const events = fruiting ? 9 : 6;
  const offSeconds = fruiting ? 5820 : 8820;
  const offLabel = fruiting ? "97 min" : "147 min";
  return {
    id: `pump-drip-${fruiting ? "fruiting" : "vegetative"}`,
    deviceKind: "pump",
    title: `${events} events a day · 3 min on / ${offLabel} off`,
    reason: vegetativeValues
      ? "Vegetative values. Confirmed propagation values are not available yet. Calibrate to about 33 mL per plant."
      : "Calibrate to about 33 mL per plant.",
    summary: `${events} events · 06:00–21:00 · every day`,
    recommended: true,
    vegetativeValues,
    rules: [
      {
        name: fruiting ? "Fruiting drip" : "Vegetative drip",
        mode: "Interval",
        onSeconds: 180,
        offSeconds,
        windowStart: "06:00:00",
        windowEnd: "21:00:00",
      },
    ],
  };
}

function fanPresets(stage: GrowthStage): TimerPreset[] {
  const lights = LIGHTS_WINDOW[stage];
  return [
    {
      id: "fan-all-day",
      deviceKind: "fan",
      title: "On all day",
      reason: "Moving air cuts the humid pockets that cause gray mold.",
      summary: "24 h ON per day · every day",
      recommended: true,
      rules: [
        {
          name: "On all day",
          mode: "Window",
          startTime: "00:00:00",
          endTime: "24:00:00",
        },
      ],
    },
    {
      id: "fan-night-pulse",
      deviceKind: "fan",
      title: "Night pulse",
      reason: "Follows the lights window, then pulses overnight. Warn if a night OFF gap is over 30 min.",
      summary: `Lights window ${lights.start.slice(0, 5)}–${lights.end.slice(0, 5)} · night 15 min on / 15 min off`,
      rules: [
        {
          name: "Day circulation",
          mode: "Window",
          startTime: lights.start,
          endTime: lights.end,
          linkedToLights: true,
        },
        {
          name: "Night pulse",
          mode: "Interval",
          onSeconds: 900,
          offSeconds: 900,
          windowStart: "22:00:00",
          windowEnd: "06:00:00",
        },
      ],
    },
  ];
}

function exhaustPresets(stage: GrowthStage): TimerPreset[] {
  const lights = LIGHTS_WINDOW[stage];
  return [
    {
      id: "exhaust-lights-on",
      deviceKind: "exhaust",
      title: "Lights-on window",
      reason: "Vents heat and moisture while the lights are on.",
      summary: `${lights.start.slice(0, 5)}–${lights.end.slice(0, 5)} · linked to Lights`,
      recommended: true,
      rules: [
        {
          name: "Lights-on window",
          mode: "Window",
          startTime: lights.start,
          endTime: lights.end,
          linkedToLights: true,
        },
      ],
    },
    {
      id: "exhaust-smart",
      deviceKind: "exhaust",
      title: "Smart (sensor)",
      reason: "ON above 80 % RH or 80.6 °F, OFF with hysteresis. The lights-on timer stays as the fallback when the sensor faults.",
      summary: "Needs backend support",
      disabled: true,
      disabledBadge: "NEEDS BACKEND SUPPORT",
      rules: [],
    },
  ];
}

export function presetsForDevice(args: {
  deviceKind: DeviceKind;
  stage: GrowthStage;
  gardenSystem: GardenSystem | null;
}): TimerPreset[] {
  const { deviceKind, stage, gardenSystem } = args;
  if (deviceKind === "lights") return [lightsPreset(stage)];
  if (deviceKind === "fan") return fanPresets(stage);
  if (deviceKind === "exhaust") return exhaustPresets(stage);
  if (!gardenSystem) return [];
  if (gardenSystem === "nft") return [nftPreset()];
  if (gardenSystem === "ebb") return [ebbPreset(stage)];
  return [dripPreset(stage)];
}

export function presetToRules(preset: TimerPreset, deviceKind: DeviceKind): TimerRuleDto[] {
  return preset.rules.map((rule, idx) => ({
    id: `preset-${preset.id}-${idx}`,
    deviceKind,
    name: rule.name,
    enabled: true,
    mode: rule.mode,
    daysOfWeek: [...ALL_DAYS],
    startTime: rule.mode === "Window" ? rule.startTime ?? "06:00:00" : null,
    endTime: rule.mode === "Window" ? rule.endTime ?? "22:00:00" : null,
    desiredOn: rule.mode === "Window" ? true : null,
    onSeconds: rule.mode === "Interval" ? rule.onSeconds ?? 45 : null,
    offSeconds: rule.mode === "Interval" ? rule.offSeconds ?? 855 : null,
    windowStart: rule.mode === "Interval" ? rule.windowStart ?? null : null,
    windowEnd: rule.mode === "Interval" ? rule.windowEnd ?? null : null,
    followPhotoperiod: false,
  }));
}

export function lightsDayLabel(stage: GrowthStage): string {
  return LIGHTS_WINDOW[stage].label;
}

export const STAGE_OPTIONS: { id: GrowthStage; label: string }[] = [
  { id: "propagation", label: "Propagation" },
  { id: "vegetative", label: "Vegetative" },
  { id: "fruiting", label: "Fruiting" },
];

export const SYSTEM_OPTIONS: { id: GardenSystem; label: string }[] = [
  { id: "nft", label: "NFT" },
  { id: "ebb", label: "Ebb & flow" },
  { id: "drip", label: "Drip" },
];
