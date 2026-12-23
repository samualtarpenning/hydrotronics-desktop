import { ActuatorDto } from "../types/api";
import {
  FriendlyError,
  confirmConnectionLostError,
  confirmOppositeError,
  confirmTimeoutError,
  relayOfflineError,
} from "./friendlyError";

export type PendingAction = "on" | "off" | "hold30" | "hold60" | "auto" | "manual";

export const RELAY_SLOW_MS = 3_000;
export const RELAY_TIMEOUT_MS = 8_000;
export const RELAY_OPPOSITE_HOLD_MS = 2_000;
export const RELAY_FLASH_MS = 600;
export const RELAY_PENDING_REASON = "Waiting for the relay to switch";

export interface RelayCommandRequest {
  action: PendingAction;
  targetOn?: boolean;
  targetMode?: "auto" | "manual";
  durationSeconds?: number;
}

export interface PendingRelayCommand extends RelayCommandRequest {
  phase: "pending";
  prevOn: boolean;
  prevMode: string;
  startedAt: number;
  slow: boolean;
  commandId: number;
  httpSucceeded: boolean;
  oppositeSince: number | null;
}

export interface ConfirmedRelayCommand {
  phase: "confirmed";
  action: PendingAction;
  confirmedOn: boolean;
  confirmedAt: number;
  commandId: number;
}

export interface FailedRelayCommand extends RelayCommandRequest {
  phase: "failed";
  error: FriendlyError;
  lastAction: PendingAction;
  prevOn: boolean;
  prevMode: string;
  commandId: number;
  failedAt: number;
}

export type RelayCommand =
  | { phase: "idle" }
  | PendingRelayCommand
  | ConfirmedRelayCommand
  | FailedRelayCommand;

export type RelayCommandMap = Record<string, RelayCommand>;

export function isManualMode(mode: string | null | undefined): boolean {
  return (mode ?? "").trim().toLowerCase() === "manual";
}

export function hasActiveOverride(actuator: ActuatorDto): boolean {
  return actuator.override != null;
}

export function idleCommand(): RelayCommand {
  return { phase: "idle" };
}

export function commandFor(map: RelayCommandMap, actuatorId: string): RelayCommand {
  return map[actuatorId] ?? idleCommand();
}

export function isPendingCommand(command: RelayCommand | undefined): command is PendingRelayCommand {
  return command?.phase === "pending";
}

export function beginRelayCommand(
  actuator: ActuatorDto,
  request: RelayCommandRequest,
  commandId: number,
  now: number
): PendingRelayCommand {
  return {
    phase: "pending",
    action: request.action,
    targetOn: request.targetOn,
    targetMode: request.targetMode,
    durationSeconds: request.durationSeconds,
    prevOn: actuator.on,
    prevMode: actuator.mode,
    startedAt: now,
    slow: false,
    commandId,
    httpSucceeded: false,
    oppositeSince: null,
  };
}

export function markRelaySlow(command: RelayCommand, commandId: number): RelayCommand {
  if (command.phase !== "pending" || command.commandId !== commandId || command.slow) return command;
  return { ...command, slow: true };
}

export function markRelayHttpSuccess(command: RelayCommand, commandId: number): RelayCommand {
  if (command.phase !== "pending" || command.commandId !== commandId) return command;
  return { ...command, httpSucceeded: true };
}

export function confirmRelayCommand(
  command: PendingRelayCommand,
  actuator: ActuatorDto,
  now: number
): ConfirmedRelayCommand {
  return {
    phase: "confirmed",
    action: command.action,
    confirmedOn: actuator.on,
    confirmedAt: now,
    commandId: command.commandId,
  };
}

export function failRelayCommand(
  command: PendingRelayCommand | FailedRelayCommand,
  error: FriendlyError,
  now: number
): FailedRelayCommand {
  return {
    phase: "failed",
    action: command.action,
    targetOn: command.targetOn,
    targetMode: command.targetMode,
    durationSeconds: command.durationSeconds,
    lastAction: command.action,
    prevOn: command.prevOn,
    prevMode: command.prevMode,
    error,
    commandId: command.commandId,
    failedAt: now,
  };
}

export function actuatorConfirmsCommand(command: PendingRelayCommand, actuator: ActuatorDto): boolean {
  if (actuator.held) return false;
  if (actuator.online === false) return false;

  switch (command.action) {
    case "on":
    case "off":
      return command.targetOn != null && actuator.on === command.targetOn;
    case "hold30":
    case "hold60":
      return (
        isManualMode(actuator.mode) &&
        hasActiveOverride(actuator) &&
        (command.targetOn == null || actuator.on === command.targetOn)
      );
    case "auto":
      return !isManualMode(actuator.mode) || !hasActiveOverride(actuator);
    case "manual":
      return isManualMode(actuator.mode);
    default:
      return false;
  }
}

function reportIsPreviousState(command: PendingRelayCommand, actuator: ActuatorDto): boolean {
  if (command.action === "auto" || command.action === "manual") {
    return isManualMode(actuator.mode) === isManualMode(command.prevMode) && actuator.on === command.prevOn;
  }
  return actuator.on === command.prevOn;
}

function reportIsOpposite(command: PendingRelayCommand, actuator: ActuatorDto): boolean {
  if (command.action === "auto") {
    return isManualMode(actuator.mode) && hasActiveOverride(actuator);
  }
  if (command.action === "manual") {
    return !isManualMode(actuator.mode);
  }
  if (command.targetOn == null) return false;
  return actuator.on !== command.targetOn;
}

function heldConflictError(actuator: ActuatorDto, at: Date): FriendlyError {
  const reason = actuator.heldReason?.trim();
  const suffix = reason ? ` ${reason}.` : "";
  return {
    kind: "conflict",
    message: `The controller couldn't apply this change. It may be held by a fail-safe or another override.${suffix}`,
    code: "Held",
    at,
    canRetry: true,
  };
}

export function observeRelayActuator(
  command: RelayCommand,
  actuator: ActuatorDto,
  now: number
): RelayCommand {
  if (command.phase === "failed" && command.error.kind === "confirm_timeout") {
    const pending = pendingFromFailed(command);
    if (actuatorConfirmsCommand(pending, actuator)) {
      return confirmRelayCommand(pending, actuator, now);
    }
    return command;
  }

  if (command.phase !== "pending") return command;

  if (actuator.held) {
    return failRelayCommand(command, heldConflictError(actuator, new Date(now)), now);
  }
  if (actuator.online === false) {
    return failRelayCommand(command, relayOfflineError(new Date(now)), now);
  }
  if (actuatorConfirmsCommand(command, actuator)) {
    return confirmRelayCommand(command, actuator, now);
  }

  if (reportIsPreviousState(command, actuator)) {
    return command.oppositeSince == null ? command : { ...command, oppositeSince: null };
  }

  if (!reportIsOpposite(command, actuator)) {
    return command;
  }

  const oppositeSince = command.oppositeSince ?? now;
  if (now - oppositeSince >= RELAY_OPPOSITE_HOLD_MS) {
    return failRelayCommand(
      command,
      confirmOppositeError(actuator.name, actuator.on, new Date(now)),
      now
    );
  }
  return { ...command, oppositeSince };
}

export function tickRelayOpposite(command: RelayCommand, actuator: ActuatorDto, now: number): RelayCommand {
  if (command.phase !== "pending" || command.oppositeSince == null) return command;
  return observeRelayActuator(command, actuator, now);
}

export function applyTimeoutResync(
  command: RelayCommand,
  actuator: ActuatorDto | undefined,
  now: number
): RelayCommand {
  if (command.phase !== "pending") return command;
  if (actuator) {
    const observed = observeRelayActuator(command, actuator, now);
    if (observed.phase !== "pending") return observed;
  }
  return failRelayCommand(command, confirmTimeoutError(new Date(now)), now);
}

export function loseRelayConnection(command: RelayCommand, now: number): RelayCommand {
  if (command.phase !== "pending") return command;
  return failRelayCommand(command, confirmConnectionLostError(new Date(now)), now);
}

export function endRelayFlash(command: RelayCommand, commandId: number): RelayCommand {
  if (command.phase !== "confirmed" || command.commandId !== commandId) return command;
  return idleCommand();
}

export function dismissRelayError(command: RelayCommand): RelayCommand {
  if (command.phase !== "failed") return command;
  return idleCommand();
}

function pendingFromFailed(command: FailedRelayCommand): PendingRelayCommand {
  return {
    phase: "pending",
    action: command.action,
    targetOn: command.targetOn,
    targetMode: command.targetMode,
    durationSeconds: command.durationSeconds,
    prevOn: command.prevOn,
    prevMode: command.prevMode,
    startedAt: command.failedAt,
    slow: true,
    commandId: command.commandId,
    httpSucceeded: true,
    oppositeSince: null,
  };
}

export function pendingChipLabel(command: PendingRelayCommand, actuator: ActuatorDto): string {
  if (command.slow) return "Still waiting…";
  if (command.action === "auto") return "Switching to Auto…";
  if (command.action === "manual") return "Switching to Manual…";
  if (command.action === "hold30" || command.action === "hold60") {
    if (command.targetOn != null && actuator.on === command.targetOn) return "Applying…";
    return command.targetOn ? "Turning on…" : "Turning off…";
  }
  return command.action === "off" || command.targetOn === false ? "Turning off…" : "Turning on…";
}

export function pendingButtonLabel(command: PendingRelayCommand, button: PendingAction | "on" | "off"): string | null {
  if (command.action === "on" && button === "on") return "Turning on…";
  if (command.action === "off" && button === "off") return "Turning off…";
  if ((command.action === "hold30" && button === "hold30") || (command.action === "hold60" && button === "hold60")) {
    return "Starting…";
  }
  return null;
}

function confirmTargetWord(command: PendingRelayCommand): string {
  if (command.action === "auto") return "Auto";
  if (command.action === "manual") return "Manual";
  return command.targetOn === false ? "OFF" : "ON";
}

export function pendingStatusRow(command: PendingRelayCommand, now: number): string {
  const target = confirmTargetWord(command);
  if (!command.slow) {
    if (command.action === "auto" || command.action === "manual") {
      return `Waiting for the controller to confirm ${target}…`;
    }
    return `Waiting for the relay to confirm ${target}…`;
  }
  const elapsed = Math.max(3, Math.floor((now - command.startedAt) / 1000));
  return `Still waiting to confirm ${target} · ${elapsed} s`;
}

export function pendingStartAnnouncement(name: string, command: PendingRelayCommand): string {
  if (command.action === "auto") return `Switching ${name} to Auto…`;
  if (command.action === "manual") return `Switching ${name} to Manual…`;
  if (command.action === "hold30" || command.action === "hold60") {
    if (command.targetOn != null && command.prevOn === command.targetOn) {
      return `Applying a hold on ${name}…`;
    }
  }
  const turningOn = command.action === "on" || command.targetOn === true;
  return turningOn ? `Turning ${name} on…` : `Turning ${name} off…`;
}

export function pendingSlowAnnouncement(name: string, command: PendingRelayCommand): string {
  if (command.action === "auto") return `Still waiting for ${name} to switch to Auto.`;
  if (command.action === "manual") return `Still waiting for ${name} to switch to Manual.`;
  const turningOn = command.action === "on" || command.targetOn === true;
  return turningOn ? `Still waiting for ${name} to turn on.` : `Still waiting for ${name} to turn off.`;
}

export function pendingConfirmAnnouncement(name: string, command: ConfirmedRelayCommand): string {
  if (command.action === "auto") return `${name} switched to Auto.`;
  if (command.action === "manual") return `${name} switched to Manual.`;
  return command.confirmedOn ? `${name} turned on.` : `${name} turned off.`;
}

export function homePendingLine(actuator: ActuatorDto, command: PendingRelayCommand): string {
  return `Relay ${actuator.relayIndex} · Was ${command.prevOn ? "ON" : "OFF"} · waiting for confirmation`;
}

export function formatOverrideCountdown(actuator: ActuatorDto): string | null {
  const remaining = actuator.override?.remainingSeconds;
  if (remaining == null || !Number.isFinite(remaining) || remaining < 0) return null;
  const minutes = Math.max(1, Math.round(remaining / 60));
  return `Manual override · ${minutes} min left`;
}

export function requestFromAction(
  actuator: ActuatorDto,
  action: PendingAction
): RelayCommandRequest {
  if (action === "on") return { action, targetOn: true, targetMode: "manual", durationSeconds: 1800 };
  if (action === "off") return { action, targetOn: false, targetMode: "manual", durationSeconds: 1800 };
  if (action === "hold30") {
    return { action, targetOn: actuator.on, targetMode: "manual", durationSeconds: 1800 };
  }
  if (action === "hold60") {
    return { action, targetOn: actuator.on, targetMode: "manual", durationSeconds: 3600 };
  }
  if (action === "auto") return { action, targetMode: "auto" };
  return { action: "manual", targetOn: actuator.on, targetMode: "manual", durationSeconds: 1800 };
}
