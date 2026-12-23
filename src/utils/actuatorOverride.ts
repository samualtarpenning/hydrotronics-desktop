import { ActuatorDto } from "../types/api";

export function applyOptimisticActuatorOverride(
  actuator: ActuatorDto,
  mode: "Auto" | "Manual",
  on?: boolean,
  expiresInSeconds = 1800
): ActuatorDto {
  if (mode === "Auto") {
    return {
      ...actuator,
      mode: "Auto",
      override: null,
    };
  }

  const nextOn = on ?? actuator.on;
  return {
    ...actuator,
    mode: "Manual",
    on: nextOn,
    override: {
      active: true,
      on: nextOn,
      remainingSeconds: expiresInSeconds,
    },
  };
}

export function replaceActuator(list: ActuatorDto[], next: ActuatorDto): ActuatorDto[] {
  return list.map((actuator) => (actuator.id === next.id ? next : actuator));
}
