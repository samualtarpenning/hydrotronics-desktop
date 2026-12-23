import { describe, expect, it, vi } from "vitest";
import { ApiError, ApiNetworkError, ApiTimeoutError } from "../src/services/apiClient";
import {
  confirmConnectionLostError,
  confirmOppositeError,
  confirmTimeoutError,
  relayOfflineError,
  TIMER_OVERLAP_MESSAGE,
  toFriendlyError,
  toFriendlyUpdateError,
} from "../src/utils/friendlyError";

describe("toFriendlyError", () => {
  it("maps gateway failures and timeouts without using the response body", () => {
    const html502 = new ApiError(
      502,
      "HTTP 502 on POST /api/actuators/lights/override",
      "<html><body>Cloudflare error 502 Bad Gateway</body></html>"
    );
    const friendly = toFriendlyError(html502, new Date("2026-12-22T18:56:00-06:00"));
    expect(friendly.kind).toBe("unreachable");
    expect(friendly.message).toBe("Couldn't reach the controller. Try again.");
    expect(friendly.code).toBe("HTTP 502");
    expect(friendly.canRetry).toBe(true);
    expect(friendly.message).not.toMatch(/cloudflare|html|bad gateway/i);
    expect(friendly.code).not.toMatch(/cloudflare|html/i);

    expect(toFriendlyError(new ApiTimeoutError()).code).toBe("Timed out");
    expect(toFriendlyError(new ApiTimeoutError()).kind).toBe("unreachable");
  });

  it("maps auth failures to a settings hint and never includes a key", () => {
    const friendly = toFriendlyError(new ApiError(401, "HTTP 401", "invalid api key abc-secret"));
    expect(friendly.kind).toBe("auth");
    expect(friendly.message).toBe("The server rejected this app's key. Check the API key in Settings.");
    expect(friendly.code).toBe("HTTP 401");
    expect(friendly.canRetry).toBe(false);
    expect(JSON.stringify(friendly)).not.toMatch(/abc-secret|invalid api key/i);
  });

  it("maps conflict, validation, network, and unknown failures", () => {
    expect(toFriendlyError(new ApiError(409, "HTTP 409", '{"heldReason":"Interlock active"}'))).toEqual(
      expect.objectContaining({
        kind: "conflict",
        code: "HTTP 409",
        canRetry: true,
      })
    );
    expect(toFriendlyError(new ApiError(409, "HTTP 409", '{"heldReason":"Interlock active"}')).message).toContain(
      "Interlock active"
    );
    expect(
      toFriendlyError(new ApiError(409, "HTTP 409", '{"heldReason":"drop table users"}')).message
    ).not.toContain("drop table");

    expect(toFriendlyError(new ApiError(422, "HTTP 422")).kind).toBe("validation");
    expect(toFriendlyError(new ApiError(422, "HTTP 422")).canRetry).toBe(false);
    expect(toFriendlyError(new ApiNetworkError()).kind).toBe("offline");
    expect(toFriendlyError(new ApiNetworkError()).code).toBe("Network error");
    expect(toFriendlyError(new TypeError("Failed to fetch")).message).toBe(
      "No connection. The command wasn't sent."
    );
    expect(toFriendlyError("boom").kind).toBe("unknown");
    expect(toFriendlyError("boom").message).toBe("Something went wrong. Try again.");
  });

  it("maps timer overlap 409s to friendly copy and never shows ProblemDetails text", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const overlap = new ApiError(
      409,
      "HTTP 409 on POST /api/v2/timers/rules",
      JSON.stringify({
        type: "https://tools.ietf.org/html/rfc9110#section-15.5.10",
        title: "Conflict",
        status: 409,
        detail: "Rule 'Pump overlap' overlaps 1 existing rule(s) on pump: Pump day pulses (e55a6ba1-...).",
        traceId: "00-abc",
        conflictingRuleIds: ["e55a6ba1-4a25-4d9e-a667-fbadb7f43f22"],
      })
    );
    const friendly = toFriendlyError(overlap, new Date("2026-12-22T19:35:00-06:00"), { timer: true });
    expect(friendly.kind).toBe("conflict");
    expect(friendly.message).toBe(TIMER_OVERLAP_MESSAGE);
    expect(friendly.message).toBe(
      "This timer overlaps another rule for the same device. Adjust the times or turn the other rule off."
    );
    expect(friendly.conflictingRuleIds).toEqual(["e55a6ba1-4a25-4d9e-a667-fbadb7f43f22"]);
    expect(friendly.message).not.toMatch(/Pump overlap|e55a6ba1|overlaps 1 existing/i);
    expect(JSON.stringify(friendly)).not.toContain("traceId");

    const liveWithoutIds = toFriendlyError(
      new ApiError(
        409,
        "HTTP 409 on POST /api/v2/timers/rules",
        JSON.stringify({
          title: "Conflict",
          status: 409,
          detail: "Rule 'Lights overlap' overlaps 1 existing rule(s) on lights: Daylight (4d26cb5c-...).",
        })
      ),
      new Date(),
      { timer: true }
    );
    expect(liveWithoutIds.message).toBe(TIMER_OVERLAP_MESSAGE);
    expect(liveWithoutIds.conflictingRuleIds).toBeUndefined();
    spy.mockRestore();
  });

  it("never returns Error.message or response body text", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const err = new ApiError(500, "secret upstream exploded", "raw-body-should-not-leak");
    const friendly = toFriendlyError(err);
    expect(friendly.message).not.toContain("secret upstream");
    expect(friendly.message).not.toContain("raw-body");
    expect(friendly.code).toBe("HTTP 500");
    spy.mockRestore();
  });

  it("builds local confirmation errors without transport names", () => {
    const at = new Date("2026-12-22T19:31:00-06:00");
    expect(confirmTimeoutError(at)).toEqual(
      expect.objectContaining({
        kind: "confirm_timeout",
        message: "The relay didn't confirm the change. Try again.",
        code: "No confirmation after 8 s",
        canRetry: true,
      })
    );
    expect(confirmOppositeError("Lights", false, at).message).toBe("Lights turned off instead of on. Try again.");
    expect(confirmConnectionLostError(at).code).toBe("No confirmation · connection lost");
    expect(relayOfflineError(at).message).toBe("The relay node is offline. The change wasn't applied.");
    expect(JSON.stringify(confirmTimeoutError(at))).not.toMatch(/signalr|cloudflare|esp8266/i);
  });

  it("maps UPD_* codes to friendly copy and never uses raw problem detail", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const err = new ApiError(
      409,
      "HTTP 409",
      JSON.stringify({
        code: "UPD_JOB_IN_PROGRESS",
        detail: "Job upd-secret is still running on the relay board",
      })
    );
    const friendly = toFriendlyError(err);
    expect(friendly.code).toBe("UPD_JOB_IN_PROGRESS");
    expect(friendly.message).toBe("An update is already running.");
    expect(friendly.message).not.toMatch(/upd-secret|relay board/i);
    expect(toFriendlyUpdateError("UPD_HEALTH_FAILED_ROLLED_BACK", { system: "Camera", version: "1.2.0" })).toBe(
      "Camera didn't come back after updating. It was rolled back to v1.2.0."
    );
    expect(toFriendlyUpdateError("UPD_OTA_UNSUPPORTED")).toBe("Remote updates coming soon.");
    expect(toFriendlyUpdateError("UPD_CHECKSUM_MISMATCH")).toBe("The download didn't verify. Try again.");
    spy.mockRestore();
  });
});
