import { ApiError, HydrotronicsApiClient } from "../services/apiClient";
import {
  DeviceKind,
  TimerBatchRequest,
  TimerBatchResponse,
  TimerReplaceScope,
  TimerRuleDto,
  TimerRuleWrite,
} from "../types/api";
import { canonicalTimerDeviceKind, checkRuleOverlaps } from "./timers";
import { normalizeTimerRule, toTimerRuleWrite } from "./timerWrite";

export class TimerBatchUnsupportedError extends Error {
  constructor() {
    super("Batch timer save is not available on this controller.");
    this.name = "TimerBatchUnsupportedError";
  }
}

export function isBatchUnsupported(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 404 || err.status === 405);
}

export interface TimerBatchClient {
  batchTimerRules(request: TimerBatchRequest): Promise<TimerBatchResponse>;
  getTimerRules(params?: { deviceKind?: DeviceKind }): Promise<TimerRuleDto[]>;
  createTimerRule(rule: TimerRuleWrite): Promise<TimerRuleDto>;
  updateTimerRule(id: string, rule: TimerRuleWrite): Promise<TimerRuleDto>;
  deleteTimerRule(id: string): Promise<void>;
}

function clientSideDryRun(
  request: TimerBatchRequest,
  existing: TimerRuleDto[]
): TimerBatchResponse {
  const incoming = request.rules.map((rule, idx) => {
    const normalized = normalizeTimerRule({ ...rule, id: rule.id ?? `dry-${idx}` });
    if (!normalized) {
      throw new Error("Invalid rule");
    }
    return normalized;
  });
  const kinds = new Set(incoming.map((r) => canonicalTimerDeviceKind(r.deviceKind)));
  let surviving = existing;
  if (request.replaceExisting === "all") surviving = [];
  if (request.replaceExisting === "devices" || request.replaceExisting === "devicesAndDays") {
    surviving = existing.filter((r) => !kinds.has(canonicalTimerDeviceKind(r.deviceKind)));
  }
  const combined = [...surviving, ...incoming];
  for (const rule of incoming) {
    const overlap = checkRuleOverlaps(rule, combined);
    if (overlap.hasOverlap) {
      throw new ApiError(
        409,
        "Conflict",
        JSON.stringify({
          title: "Conflict",
          status: 409,
          detail: overlap.message,
          conflictingRuleIds: overlap.overlappingRuleId ? [overlap.overlappingRuleId] : [],
        })
      );
    }
  }
  return { created: incoming, updated: [], deleted: [], dryRun: true };
}

async function sequentialApply(
  api: TimerBatchClient,
  request: TimerBatchRequest,
  existing: TimerRuleDto[]
): Promise<TimerBatchResponse> {
  const kinds = new Set(request.rules.map((r) => canonicalTimerDeviceKind(r.deviceKind)));
  const deleted: string[] = [];
  if (request.replaceExisting === "all" || request.replaceExisting === "devices" || request.replaceExisting === "devicesAndDays") {
    const toDelete =
      request.replaceExisting === "all"
        ? existing
        : existing.filter((r) => kinds.has(canonicalTimerDeviceKind(r.deviceKind)));
    for (const rule of toDelete) {
      await api.deleteTimerRule(rule.id);
      deleted.push(rule.id);
    }
  }
  const created: TimerRuleDto[] = [];
  const updated: TimerRuleDto[] = [];
  try {
    for (const rule of request.rules) {
      const body = toTimerRuleWrite(rule);
      if (rule.id && existing.some((r) => r.id === rule.id) && request.replaceExisting === "none") {
        updated.push(await api.updateTimerRule(rule.id, body));
      } else {
        created.push(await api.createTimerRule(body));
      }
    }
  } catch (err) {
    const wrapped = new Error("Some rules couldn't be saved");
    (wrapped as Error & { cause?: unknown }).cause = err;
    throw wrapped;
  }
  return { created, updated, deleted, dryRun: false };
}

export async function saveTimerRulesBatch(
  api: TimerBatchClient,
  request: TimerBatchRequest,
  existingRules?: TimerRuleDto[]
): Promise<TimerBatchResponse> {
  const payload: TimerBatchRequest = {
    ...request,
    rules: request.rules.map((rule) => toTimerRuleWrite(rule)),
  };
  try {
    return await api.batchTimerRules(payload);
  } catch (err) {
    if (!isBatchUnsupported(err)) throw err;
    const existing = existingRules ?? (await api.getTimerRules());
    if (payload.dryRun) {
      return clientSideDryRun(payload, existing);
    }
    return sequentialApply(api, payload, existing);
  }
}

export function replaceScopeForDevice(hasExisting: boolean): TimerReplaceScope {
  return hasExisting ? "devices" : "none";
}

export type { HydrotronicsApiClient };
