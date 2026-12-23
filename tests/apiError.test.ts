import { describe, expect, it } from "vitest";
import { ApiError } from "../src/services/apiClient";
import { formatApiError, parseProblemDetails } from "../src/utils/apiError";

describe("formatApiError", () => {
  it("never surfaces ProblemDetails title, detail, or raw bodies", () => {
    const error = new ApiError(
      500,
      "HTTP 500 on POST /api/actuators/pump/override",
      JSON.stringify({
        type: "https://tools.ietf.org/html/rfc7231#section-6.6.1",
        title: "Relay command failed",
        status: 500,
        detail: "Controller did not acknowledge the override.",
      })
    );

    expect(formatApiError(error)).toBe("Couldn't reach the controller. Try again.");
    expect(formatApiError(error)).not.toMatch(/acknowledge|Relay command/i);
  });

  it("maps a 502 body to the unreachable copy and keeps HTML out of the UI string", () => {
    const error = new ApiError(
      502,
      "HTTP 502 on POST /api/actuators/pump/override",
      "<html>Bad Gateway Cloudflare</html>"
    );
    expect(formatApiError(error)).toBe("Couldn't reach the controller. Try again.");
    expect(formatApiError(error)).not.toMatch(/html|cloudflare|gateway/i);
  });

  it("falls back to friendly copy from status when the body is missing or not ProblemDetails", () => {
    expect(formatApiError(new ApiError(500, "HTTP 500 on POST /override"))).toBe(
      "Couldn't reach the controller. Try again."
    );
    expect(formatApiError(new ApiError(502, "HTTP 502", "upstream boom"))).toBe(
      "Couldn't reach the controller. Try again."
    );
    expect(formatApiError(new ApiError(404, "HTTP 404", JSON.stringify({ error: "nope" })))).toBe(
      "The controller didn't accept that command."
    );
  });

  it("parses ProblemDetails JSON and ignores unrelated objects", () => {
    expect(parseProblemDetails('{"title":"Bad Request","detail":"on is required"}')).toEqual({
      type: undefined,
      title: "Bad Request",
      status: undefined,
      detail: "on is required",
      instance: undefined,
    });
    expect(parseProblemDetails("not-json")).toBeNull();
    expect(parseProblemDetails('{"foo":1}')).toBeNull();
  });
});
