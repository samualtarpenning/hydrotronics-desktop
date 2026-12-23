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
