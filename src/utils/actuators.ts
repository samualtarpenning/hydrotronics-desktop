import { ActuatorDto } from "../types/api";

/** Firmware may report lights as `lights` or `light`. Desktop UI uses `lights`. */
export function canonicalActuatorKind(kind: string | null | undefined): string {
  const normalized = (kind ?? "").trim().toLowerCase();
  if (normalized === "light" || normalized === "lights") return "lights";
  return normalized;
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
