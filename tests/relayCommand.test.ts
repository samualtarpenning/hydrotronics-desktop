import { describe, expect, it } from "vitest";
import { ActuatorDto } from "../src/types/api";
import { ApiError } from "../src/services/apiClient";
import { toFriendlyError } from "../src/utils/friendlyError";
import {
  RELAY_OPPOSITE_HOLD_MS,
  applyTimeoutResync,
  beginRelayCommand,
  failRelayCommand,
  loseRelayConnection,
  markRelayHttpSuccess,
  markRelaySlow,
  observeRelayActuator,
  pendingChipLabel,
  pendingStatusRow,
  requestFromAction,
  tickRelayOpposite,
} from "../src/utils/relayCommand";

function actuator(partial: Partial<ActuatorDto> = {}): ActuatorDto {
  return {
    id: "act-lights",
    kind: "lights",
    name: "Lights",
    relayIndex: 0,
    on: false,
    online: true,
    mode: "manual",
    override: { on: false, remainingSeconds: 1200, untilAuto: false },
    ...partial,
  };
}

describe("relay pending state machine", () => {
  it("confirms Force ON from a live actuator report", () => {
    const started = beginRelayCommand(actuator(), requestFromAction(actuator(), "on"), 1, 1_000);
    expect(pendingChipLabel(started, actuator())).toBe("Turning on…");
    expect(pendingStatusRow(started, 1_000)).toBe("Waiting for the relay to confirm ON…");

    const confirmed = observeRelayActuator(started, actuator({ on: true }), 1_400);
    expect(confirmed.phase).toBe("confirmed");
    if (confirmed.phase === "confirmed") expect(confirmed.confirmedOn).toBe(true);
  });

  it("confirms immediately when the override response DTO already reports the target", () => {
    const lights = actuator({ on: true, override: { on: true, remainingSeconds: 1800, untilAuto: false } });
    const started = beginRelayCommand(lights, requestFromAction(lights, "on"), 2, 2_000);
    const confirmed = observeRelayActuator(started, lights, 2_050);
    expect(confirmed.phase).toBe("confirmed");
  });

  it("shows the 3 s still-waiting hint without leaving pending", () => {
    const started = beginRelayCommand(actuator(), requestFromAction(actuator(), "on"), 3, 0);
    const slow = markRelaySlow(started, 3);
    expect(slow.phase).toBe("pending");
    if (slow.phase === "pending") {
      expect(slow.slow).toBe(true);
      expect(pendingChipLabel(slow, actuator())).toBe("Still waiting…");
      expect(pendingStatusRow(slow, 4_000)).toBe("Still waiting to confirm ON · 4 s");
    }
  });

  it("re-reads on timeout and confirms when the GET reports the target", () => {
    const started = beginRelayCommand(actuator(), requestFromAction(actuator(), "on"), 4, 0);
    const confirmed = applyTimeoutResync(started, actuator({ on: true }), 8_000);
    expect(confirmed.phase).toBe("confirmed");
  });

  it("times out after the re-read still shows the last confirmed state", () => {
    const started = beginRelayCommand(actuator(), requestFromAction(actuator(), "on"), 5, 0);
    const timedOut = applyTimeoutResync(started, actuator({ on: false }), 8_000);
    expect(timedOut.phase).toBe("failed");
    if (timedOut.phase === "failed") {
      expect(timedOut.error.kind).toBe("confirm_timeout");
      expect(timedOut.error.message).toBe("The relay didn't confirm the change. Try again.");
      expect(timedOut.error.code).toBe("No confirmation after 8 s");
      expect(timedOut.prevOn).toBe(false);
    }
  });

  it("treats an opposite state as failure only after it is held for 2 s", () => {
    const lights = actuator({ on: true, override: { on: true, remainingSeconds: 900, untilAuto: false } });
    let command = beginRelayCommand(lights, requestFromAction(lights, "hold30"), 6, 0);
    command = markRelayHttpSuccess(command, 6) as typeof command;
    const opposite = actuator({ on: false, mode: "manual", override: { on: false, remainingSeconds: 900, untilAuto: false } });

    const waiting = observeRelayActuator(command, opposite, 500);
    expect(waiting.phase).toBe("pending");

    const stillWaiting = tickRelayOpposite(waiting, opposite, 500 + RELAY_OPPOSITE_HOLD_MS - 1);
    expect(stillWaiting.phase).toBe("pending");

    const failed = tickRelayOpposite(waiting, opposite, 500 + RELAY_OPPOSITE_HOLD_MS);
    expect(failed.phase).toBe("failed");
    if (failed.phase === "failed") {
      expect(failed.error.kind).toBe("confirm_opposite");
      expect(failed.error.message).toBe("Lights turned off instead of on. Try again.");
      expect(failed.error.code).toBe("Relay reported OFF");
    }
  });

  it("ignores a rebroadcast of the previous state while waiting", () => {
    const started = beginRelayCommand(actuator({ on: false }), requestFromAction(actuator({ on: false }), "on"), 7, 0);
    const stillPending = observeRelayActuator(started, actuator({ on: false }), 1_500);
    expect(stillPending.phase).toBe("pending");
  });

  it("clears a timeout error when a late confirmation of the target arrives", () => {
    const started = beginRelayCommand(actuator(), requestFromAction(actuator(), "on"), 8, 0);
    const timedOut = applyTimeoutResync(started, actuator({ on: false }), 8_000);
    const late = observeRelayActuator(timedOut, actuator({ on: true }), 9_200);
    expect(late.phase).toBe("confirmed");
  });

  it("ends pending immediately on an HTTP error", () => {
    const started = beginRelayCommand(actuator(), requestFromAction(actuator(), "off"), 9, 0);
    const failed = failRelayCommand(started, toFriendlyError(new ApiError(502, "HTTP 502", "nope")), 200);
    expect(failed.phase).toBe("failed");
    expect(failed.error.kind).toBe("unreachable");
    expect(failed.error.message).toBe("Couldn't reach the controller. Try again.");
    expect(failed.prevOn).toBe(false);
  });

  it("ends pending when the connection drops before confirmation", () => {
    const started = beginRelayCommand(actuator(), requestFromAction(actuator(), "on"), 10, 0);
    const failed = loseRelayConnection(started, 1_200);
    expect(failed.phase).toBe("failed");
    if (failed.phase === "failed") {
      expect(failed.error.kind).toBe("confirm_connection_lost");
      expect(failed.error.message).toBe(
        "Connection lost before the relay confirmed. Check the relay state, then try again."
      );
      expect(failed.error.code).toBe("No confirmation · connection lost");
    }
  });

  it("holds the current on/off state when switching to Manual", () => {
    const lights = actuator({ on: true, mode: "auto", override: null });
    expect(requestFromAction(lights, "manual")).toEqual({
      action: "manual",
      targetOn: true,
      targetMode: "manual",
      durationSeconds: 1800,
    });
    const started = beginRelayCommand(lights, requestFromAction(lights, "manual"), 11, 0);
    expect(pendingChipLabel(started, lights)).toBe("Switching to Manual…");
    const confirmed = observeRelayActuator(
      started,
      actuator({ on: true, mode: "manual", override: { on: true, remainingSeconds: 1800, untilAuto: false } }),
      400
    );
    expect(confirmed.phase).toBe("confirmed");
  });

  it("confirms a timed hold only after Manual mode and a non-null override", () => {
    const lights = actuator({ on: false, mode: "auto", override: null });
    const started = beginRelayCommand(lights, requestFromAction(lights, "hold30"), 12, 0);
    expect(pendingChipLabel(started, lights)).toBe("Applying…");
    const stillPending = observeRelayActuator(started, actuator({ on: false, mode: "manual", override: null }), 300);
    expect(stillPending.phase).toBe("pending");
    const confirmed = observeRelayActuator(
      started,
      actuator({ on: false, mode: "manual", override: { on: false, remainingSeconds: 1800, untilAuto: false } }),
      500
    );
    expect(confirmed.phase).toBe("confirmed");
  });

  it("keeps user-visible pending copy free of forbidden transport names", () => {
    const started = beginRelayCommand(actuator(), requestFromAction(actuator(), "on"), 13, 0);
    const copy = [
      pendingChipLabel(started, actuator()),
      pendingStatusRow(started, 0),
      "Waiting for the relay to switch",
      "The relay didn't confirm the change. Try again.",
      "Connection lost before the relay confirmed. Check the relay state, then try again.",
    ].join(" ");
    expect(copy).not.toMatch(/esp8266|\bpi\b|signalr|cloudflare|\btent\b/i);
  });
});
