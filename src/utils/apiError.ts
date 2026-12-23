import { ApiError } from "../services/apiClient";

export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
}

function asTrimmedString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseProblemDetails(body: string | undefined | null): ProblemDetails | null {
  if (!body) return null;
  const trimmed = body.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    const title = asTrimmedString(record.title);
    const detail = asTrimmedString(record.detail);
    const type = asTrimmedString(record.type);
    const instance = asTrimmedString(record.instance);
    const status = typeof record.status === "number" ? record.status : undefined;
    if (!title && !detail && !type && !instance && status == null) return null;
    return { type: type ?? undefined, title: title ?? undefined, status, detail: detail ?? undefined, instance: instance ?? undefined };
  } catch {
    return null;
  }
}

export function formatProblemDetails(problem: ProblemDetails): string | null {
  const title = problem.title?.trim() || "";
  const detail = problem.detail?.trim() || "";
  if (title && detail && title !== detail) return `${title}: ${detail}`;
  if (detail) return detail;
  if (title) return title;
  return null;
}

/** User-facing error text from an API failure. Prefers ProblemDetails title/detail. */
export function formatApiError(error: unknown): string {
  if (error instanceof ApiError) {
    const problem = parseProblemDetails(error.body);
    const fromProblem = problem ? formatProblemDetails(problem) : null;
    if (fromProblem) return fromProblem;
    return `HTTP ${error.status}`;
  }

  if (error && typeof error === "object" && "status" in error) {
    const status = (error as { status?: unknown }).status;
    const body = (error as { body?: unknown }).body;
    if (typeof body === "string") {
      const problem = parseProblemDetails(body);
      const fromProblem = problem ? formatProblemDetails(problem) : null;
      if (fromProblem) return fromProblem;
    }
    if (typeof status === "number") return `HTTP ${status}`;
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return "Request failed";
}
