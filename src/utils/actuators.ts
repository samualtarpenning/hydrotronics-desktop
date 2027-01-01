import { ActuatorDto, DeviceKind } from "../types/api";

const DEVICE_KINDS: DeviceKind[] = ["lights", "pump", "fan", "exhaust"];

/** Firmware relay order used when kind is missing or unrecognized. */
export const RELAY_INDEX_BY_DEVICE_KIND: Record<DeviceKind, number> = {
  lights: 0,
  pump: 1,
  fan: 2,
  exhaust: 3,
};

/** Firmware may report lights as `lights` or `light`. Desktop UI uses `lights`. */
export function canonicalActuatorKind(kind: string | null | undefined): string {
  const normalized = (kind ?? "").trim().toLowerCase();
  if (normalized === "light" || normalized === "lights") return "lights";
  return normalized;
}

export function canonicalDeviceKind(kind: string | null | undefined): DeviceKind | null {
  const canonical = canonicalActuatorKind(kind);
  return DEVICE_KINDS.includes(canonical as DeviceKind) ? (canonical as DeviceKind) : null;
}

export function isLightsKind(kind: string | null | undefined): boolean {
  return canonicalActuatorKind(kind) === "lights";
}

const RELAY_DISPLAY_NAMES: Record<DeviceKind, string> = {
  lights: "Lights",
  pump: "Pump",
  fan: "Fan",
  exhaust: "Exhaust",
};

/** User-facing relay name. Never returns a raw API key such as `pump`. */
export function relayDisplayName(
  kind?: string | null,
  id?: string | null,
  name?: string | null
): string {
  const fromKind = canonicalDeviceKind(kind);
  if (fromKind) return RELAY_DISPLAY_NAMES[fromKind];
  const haystack = `${id ?? ""} ${name ?? ""}`.toLowerCase();
  if (/\blights?\b/.test(haystack) || haystack.includes("light")) return "Lights";
  if (haystack.includes("pump")) return "Pump";
  if (haystack.includes("exhaust")) return "Exhaust";
  if (haystack.includes("fan")) return "Fan";
  const trimmed = (name ?? "").trim();
  if (trimmed && trimmed.toLowerCase() !== (id ?? "").trim().toLowerCase()) {
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  }
  return "Relay";
}

export function sortActuatorsByRelayIndex(actuators: ActuatorDto[]): ActuatorDto[] {
  return [...actuators].sort((a, b) => a.relayIndex - b.relayIndex || a.name.localeCompare(b.name));
}

export function findActuatorByKind(
  actuators: ActuatorDto[],
  kind: string
): ActuatorDto | undefined {
  const wanted = canonicalActuatorKind(kind);
  return actuators.find((actuator) => canonicalActuatorKind(actuator.kind) === wanted);
}

/**
 * Resolves the live actuator for a timer device.
 * Matches normalized kind first (`light`/`lights`), then relayIndex.
 */
export function resolveActuatorForTimerDevice(
  actuators: ActuatorDto[],
  kind: string
): ActuatorDto | undefined {
  const wanted = canonicalDeviceKind(kind);
  if (!wanted) return undefined;
  const byKind = findActuatorByKind(actuators, wanted);
  if (byKind) return byKind;
  const relayIndex = RELAY_INDEX_BY_DEVICE_KIND[wanted];
  return actuators.find((actuator) => actuator.relayIndex === relayIndex);
}
