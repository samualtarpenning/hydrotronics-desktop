import { DeviceKind, GardenSystem, GrowthStage } from "../types/api";
import { DeviceProtection, defaultProtectionFor } from "./timerValidation";

export type PowerLossBehavior = "resume" | "stayOff" | "lastState";

export interface DeviceTimerSettings {
  displayName: string;
  gardenSystem: GardenSystem | null;
  minOnSeconds: number;
  minOffSeconds: number;
  maxContinuousEnabled: boolean;
  maxContinuousOnSeconds: number;
  powerLoss: PowerLossBehavior;
  sensorTieIn: boolean;
}

export interface TimerLocalState {
  growthStage: GrowthStage;
  gardenSystem: GardenSystem | null;
  gardenSystemAsked: boolean;
  devices: Record<DeviceKind, DeviceTimerSettings>;
  linkedRuleIds: string[];
}

const STORAGE_KEY = "hydrotronics.timers.v2";

const DEVICE_NAMES: Record<DeviceKind, string> = {
  lights: "Lights",
  pump: "Pumps",
  fan: "Fans",
  exhaust: "Exhaust",
};

export function defaultDeviceSettings(kind: DeviceKind): DeviceTimerSettings {
  const protection = defaultProtectionFor(kind);
  return {
    displayName: DEVICE_NAMES[kind],
    gardenSystem: null,
    minOnSeconds: protection.minOnSeconds,
    minOffSeconds: protection.minOffSeconds,
    maxContinuousEnabled: kind === "pump",
    maxContinuousOnSeconds: protection.maxContinuousOnSeconds ?? 900,
    powerLoss: "resume",
    sensorTieIn: false,
  };
}

export function defaultTimerLocalState(): TimerLocalState {
  return {
    growthStage: "fruiting",
    gardenSystem: null,
    gardenSystemAsked: false,
    devices: {
      lights: defaultDeviceSettings("lights"),
      pump: defaultDeviceSettings("pump"),
      fan: defaultDeviceSettings("fan"),
      exhaust: defaultDeviceSettings("exhaust"),
    },
    linkedRuleIds: [],
  };
}

export function loadTimerLocalState(): TimerLocalState {
  const fallback = defaultTimerLocalState();
  if (typeof localStorage === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<TimerLocalState>;
    return {
      ...fallback,
      ...parsed,
      devices: {
        lights: { ...fallback.devices.lights, ...(parsed.devices?.lights ?? {}) },
        pump: { ...fallback.devices.pump, ...(parsed.devices?.pump ?? {}) },
        fan: { ...fallback.devices.fan, ...(parsed.devices?.fan ?? {}) },
        exhaust: { ...fallback.devices.exhaust, ...(parsed.devices?.exhaust ?? {}) },
      },
      linkedRuleIds: Array.isArray(parsed.linkedRuleIds) ? parsed.linkedRuleIds : [],
    };
  } catch {
    return fallback;
  }
}

export function saveTimerLocalState(state: TimerLocalState): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function protectionFromSettings(settings: DeviceTimerSettings): DeviceProtection {
  return {
    minOnSeconds: settings.minOnSeconds,
    minOffSeconds: settings.minOffSeconds,
    maxContinuousOnSeconds: settings.maxContinuousEnabled ? settings.maxContinuousOnSeconds : null,
  };
}
