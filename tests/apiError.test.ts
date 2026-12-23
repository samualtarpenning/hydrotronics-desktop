import { describe, expect, it } from "vitest";
import { ApiError } from "../src/services/apiClient";
import { formatApiError, parseProblemDetails } from "../src/utils/apiError";

describe("formatApiError", () => {
  it("surfaces ProblemDetails title and detail from an actuator command failure", () => {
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

    expect(formatApiError(error)).toBe("Controller did not acknowledge the override.");
  });

  it("shows ProblemDetails detail for a 502 relay command failure", () => {
    const error = new ApiError(
      502,
      "HTTP 502 on POST /api/actuators/pump/override",
      JSON.stringify({
        title: "Bad Gateway",
        status: 502,
        detail: "Relay controller did not acknowledge the command.",
      })
    );
    expect(formatApiError(error)).toBe("Relay controller did not acknowledge the command.");
  });

  it("uses ProblemDetails title or detail when only one is present", () => {
    expect(
      formatApiError(
        new ApiError(409, "HTTP 409", JSON.stringify({ title: "Override already active" }))
      )
    ).toBe("Override already active");

    expect(
      formatApiError(
        new ApiError(503, "HTTP 503", JSON.stringify({ detail: "TimersService is unavailable" }))
      )
    ).toBe("TimersService is unavailable");
  });

  it("falls back to HTTP status when the body is missing or not ProblemDetails", () => {
    expect(formatApiError(new ApiError(500, "HTTP 500 on POST /override"))).toBe("HTTP 500");
    expect(formatApiError(new ApiError(502, "HTTP 502", "upstream boom"))).toBe("HTTP 502");
    expect(formatApiError(new ApiError(404, "HTTP 404", JSON.stringify({ error: "nope" })))).toBe(
      "HTTP 404"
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
