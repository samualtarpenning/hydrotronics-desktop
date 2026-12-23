import { toFriendlyError } from "./friendlyError";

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

/** Kept for callers that still parse a body internally. Never use the result as UI copy. */
export function formatProblemDetails(problem: ProblemDetails): string | null {
  const title = problem.title?.trim() || "";
  const detail = problem.detail?.trim() || "";
  if (detail) return detail;
  if (title) return title;
  return null;
}

/** User-facing error text. Never returns a response body or Error.message. */
export function formatApiError(error: unknown): string {
  return toFriendlyError(error).message;
}
