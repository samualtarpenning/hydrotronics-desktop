import { describe, expect, it, vi } from "vitest";
import { ApiError, ApiNetworkError, ApiTimeoutError } from "../src/services/apiClient";
import { toFriendlyError } from "../src/utils/friendlyError";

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

  it("never returns Error.message or response body text", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const err = new ApiError(500, "secret upstream exploded", "raw-body-should-not-leak");
    const friendly = toFriendlyError(err);
    expect(friendly.message).not.toContain("secret upstream");
    expect(friendly.message).not.toContain("raw-body");
    expect(friendly.code).toBe("HTTP 500");
    spy.mockRestore();
  });
});
