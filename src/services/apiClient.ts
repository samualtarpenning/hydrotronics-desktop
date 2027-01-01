import {
  ActuatorDto,
  AlertDto,
  CalibrationRecordDto,
  CameraConfigDto,
  CameraStillDto,
  CurrentReadingsDto,
  DashboardResponse,
  DeviceKind,
  ActuatorRunDto,
  HistoryPointDto,
  ProfileSetpointDto,
  SettingsMap,
  SystemStatusDto,
  SystemTimeDto,
  TimerBatchRequest,
  TimerBatchResponse,
  TimerPreviewResponse,
  TimerRuleDto,
  TimerRuleWrite,
  UpdateCheckAcceptedDto,
  UpdateInstallAcceptedDto,
  UpdateInventoryDto,
  UpdateJobDto,
  UpdateJobListItemDto,
  UpdateSettingsDto,
} from "../types/api";
import { normalizeTimerPreview } from "../utils/timerPreview";
import { normalizeTimerRule, normalizeTimerRules, toTimerRuleWrite } from "../utils/timerWrite";
import {
  normalizeUpdateInventory,
  normalizeUpdateJob,
  normalizeUpdateJobList,
} from "../utils/updateNormalize";
import { APP_VERSION, settingsFromUnknown } from "../utils/updates";
import {
  backendMetricName,
  normalizeActuator,
  normalizeActuators,
  normalizeAlerts,
  normalizeCalibrations,
  normalizeCameraConfig,
  normalizeCameraStill,
  normalizeCameraStills,
  normalizeDashboard,
  normalizeActuatorRuns,
  normalizeHistoryPoints,
  normalizeSetpoints,
  normalizeSystemStatus,
  normalizeSystemTime,
  toSystemTimeWrite,
} from "../utils/apiNormalize";
import { normalizeCurrentReadings } from "../utils/readingsNormalize";
import { historyBucketParam } from "../utils/historyQuery";

export type ApiRequestOutcome =
  | { ok: true; status: number }
  | { ok: false; status: number | null; kind: "http" | "network" | "timeout" };

export interface ApiClientOptions {
  baseUrl: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
  onLatencyMs?: (ms: number) => void;
  onRequestOutcome?: (outcome: ApiRequestOutcome) => void;
  timeoutMs?: number;
  clientVersion?: string;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export class ApiTimeoutError extends Error {
  constructor() {
    super("Timed out");
    this.name = "TimeoutError";
  }
}

export class ApiNetworkError extends Error {
  constructor() {
    super("Network error");
    this.name = "NetworkError";
  }
}

export class HydrotronicsApiClient {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly onLatencyMs?: (ms: number) => void;
  private readonly onRequestOutcome?: (outcome: ApiRequestOutcome) => void;
  private readonly timeoutMs: number;
  private readonly clientVersion: string;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.onLatencyMs = options.onLatencyMs;
    this.onRequestOutcome = options.onRequestOutcome;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.clientVersion = options.clientVersion ?? APP_VERSION;
  }

  public buildUrl(path: string): string {
    if (path.startsWith("http://") || path.startsWith("https://")) {
      return path;
    }
    const clean = path.startsWith("/") ? path : `/${path}`;
    return `${this.baseUrl}${clean}`;
  }

  public buildHeaders(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...extra,
    };
    if (this.apiKey) {
      headers["X-Api-Key"] = this.apiKey;
    }
    headers["X-Client-Version"] = this.clientVersion;
    headers["X-Client-Id"] = "desktop";
    return headers;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown
  ): Promise<T> {
    const url = this.buildUrl(path);
    const headers = this.buildHeaders(
      body !== undefined ? { "Content-Type": "application/json" } : undefined
    );

    const started = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      const timedOut =
        controller.signal.aborted ||
        (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError"));
      if (timedOut) {
        this.onRequestOutcome?.({ ok: false, status: null, kind: "timeout" });
        throw new ApiTimeoutError();
      }
      this.onRequestOutcome?.({ ok: false, status: null, kind: "network" });
      throw new ApiNetworkError();
    } finally {
      clearTimeout(timer);
    }
    const elapsed = Math.round(performance.now() - started);
    if (this.onLatencyMs && res.ok) {
      this.onLatencyMs(elapsed);
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      if (text) {
        console.error(`[hydrotronics] HTTP ${res.status} on ${method} ${path}`, text);
      }
      this.onRequestOutcome?.({ ok: false, status: res.status, kind: "http" });
      throw new ApiError(res.status, `HTTP ${res.status} on ${method} ${path}`, text);
    }

    this.onRequestOutcome?.({ ok: true, status: res.status });

    if (res.status === 204) {
      return undefined as T;
    }
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return undefined as T;
    }
    return (await res.json()) as T;
  }

  // --- Core v1 routes ---

  getDashboard(): Promise<DashboardResponse> {
    return this.request<unknown>("GET", "/api/dashboard").then(normalizeDashboard);
  }

  getCurrentReadings(): Promise<CurrentReadingsDto> {
    return this.request<unknown>("GET", "/api/readings/current").then((payload) =>
      normalizeCurrentReadings(payload)
    );
  }

  async getHistory(
    metric: string,
    hours = 24,
    query?: {
      from?: Date;
      to?: Date;
      bucket?: string;
      range?: string;
    }
  ): Promise<HistoryPointDto[]> {
    const to = query?.to ?? new Date();
    const from = query?.from ?? new Date(to.getTime() - hours * 3_600_000);
    const pageSize = 200;
    const seen = new Set<string>();
    const points: HistoryPointDto[] = [];
    for (let page = 1; page <= 40; page++) {
      const qs = new URLSearchParams({
        metric: backendMetricName(metric),
        from: from.toISOString(),
        to: to.toISOString(),
        bucket: historyBucketParam(query?.bucket),
        page: String(page),
        pageSize: String(pageSize),
      });
      // range=24h|7d|30d is valid, but it makes the server ignore from/to.
      // range=1h is rejected. The visible window is always sent as from/to.
      const payload = await this.request<unknown>("GET", `/api/history?${qs.toString()}`);
      const batch = normalizeHistoryPoints(payload);
      let added = 0;
      for (const point of batch) {
        if (seen.has(point.timestampUtc)) continue;
        seen.add(point.timestampUtc);
        points.push(point);
        added += 1;
      }
      // A full page may mean more rows. An unpaged server repeats the same
      // points on page 2; `added === 0` stops that loop.
      if (batch.length < pageSize || added === 0) break;
    }
    return points;
  }

  getActuatorHistory(actuatorId: string, from: Date, to: Date): Promise<ActuatorRunDto[]> {
    const qs = new URLSearchParams({
      from: from.toISOString(),
      to: to.toISOString(),
    });
    return this.request<unknown>(
      "GET",
      `/api/actuators/${encodeURIComponent(actuatorId)}/history?${qs.toString()}`
    ).then((payload) => normalizeActuatorRuns(payload, to.toISOString()));
  }

  getActuators(): Promise<ActuatorDto[]> {
    return this.request<unknown>("GET", "/api/actuators").then(normalizeActuators);
  }

  setActuatorOverride(
    actuatorId: string,
    payload: { on: boolean; expiresInSeconds: number }
  ): Promise<ActuatorDto> {
    return this.request<unknown>(
      "POST",
      `/api/actuators/${encodeURIComponent(actuatorId)}/override`,
      payload
    ).then((body) => normalizeActuator(body) ?? (body as ActuatorDto));
  }

  clearActuatorOverride(actuatorId: string): Promise<void> {
    return this.request<void>(
      "DELETE",
      `/api/actuators/${encodeURIComponent(actuatorId)}/override`
    );
  }

  sendActuatorCommand(
    actuatorId: string,
    payload: { command: string; on?: boolean; minutes?: number }
  ): Promise<ActuatorDto> {
    return this.request<unknown>(
      "POST",
      `/api/actuators/${encodeURIComponent(actuatorId)}/commands`,
      payload
    ).then((body) => normalizeActuator(body) ?? (body as ActuatorDto));
  }

  async getAlerts(activeOnly = false): Promise<AlertDto[]> {
    const pageSize = 200;
    const seen = new Set<string>();
    const all: AlertDto[] = [];
    for (let page = 1; page <= 20; page++) {
      const payload = await this.request<unknown>(
        "GET",
        `/api/alerts?activeOnly=${activeOnly ? "true" : "false"}&page=${page}&pageSize=${pageSize}`
      );
      const batch = normalizeAlerts(payload);
      let added = 0;
      for (const alert of batch) {
        if (seen.has(alert.id)) continue;
        seen.add(alert.id);
        all.push(alert);
        added += 1;
      }
      if (batch.length < pageSize || added === 0) break;
    }
    return all;
  }

  acknowledgeAlert(id: string): Promise<void> {
    return this.request<void>(
      "POST",
      `/api/alerts/${encodeURIComponent(id)}/acknowledge`
    );
  }

  acknowledgeAllAlerts(): Promise<void> {
    return this.request<void>("POST", "/api/alerts/acknowledge-all");
  }

  getSystemStatus(): Promise<SystemStatusDto> {
    return this.request<unknown>("GET", "/api/system/status").then(normalizeSystemStatus);
  }

  getSystemTime(): Promise<SystemTimeDto> {
    return this.request<unknown>("GET", "/api/system/time").then(normalizeSystemTime);
  }

  updateSystemTime(payload: Partial<SystemTimeDto>): Promise<SystemTimeDto> {
    return this.request<unknown>("PUT", "/api/system/time", toSystemTimeWrite(payload)).then(
      normalizeSystemTime
    );
  }

  async getProfileSetpoints(): Promise<ProfileSetpointDto[]> {
    try {
      const payload = await this.request<unknown>("GET", "/api/profile/setpoints");
      const setpoints = normalizeSetpoints(payload);
      if (setpoints.length > 0) return setpoints;
    } catch {
      // Fall through to GET /api/profile, which the kiosk uses as the source of truth.
    }
    const profile = await this.request<unknown>("GET", "/api/profile");
    return normalizeSetpoints(profile);
  }

  updateProfileSetpoints(setpoints: ProfileSetpointDto[]): Promise<ProfileSetpointDto[]> {
    return this.request<unknown>("PUT", "/api/profile/setpoints", setpoints).then(normalizeSetpoints);
  }

  getCalibrations(): Promise<CalibrationRecordDto[]> {
    return this.request<unknown>("GET", "/api/calibrations").then(normalizeCalibrations);
  }

  // --- Granular Timers v2 routes (/api/v2/timers/*) ---

  getTimerRules(params?: {
    deviceKind?: DeviceKind;
    actuatorId?: string;
  }): Promise<TimerRuleDto[]> {
    const qs = new URLSearchParams();
    if (params?.deviceKind) qs.set("deviceKind", params.deviceKind);
    if (params?.actuatorId) qs.set("actuatorId", params.actuatorId);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request<unknown>("GET", `/api/v2/timers/rules${suffix}`).then(normalizeTimerRules);
  }

  createTimerRule(rule: TimerRuleWrite | Omit<TimerRuleDto, "id"> | TimerRuleDto): Promise<TimerRuleDto> {
    return this.request<unknown>("POST", "/api/v2/timers/rules", toTimerRuleWrite(rule as TimerRuleDto)).then(
      (body) => normalizeTimerRule(body) ?? (body as TimerRuleDto)
    );
  }

  updateTimerRule(id: string, rule: TimerRuleWrite | TimerRuleDto): Promise<TimerRuleDto> {
    return this.request<unknown>(
      "PUT",
      `/api/v2/timers/rules/${encodeURIComponent(id)}`,
      toTimerRuleWrite(rule as TimerRuleDto)
    ).then((body) => normalizeTimerRule(body) ?? (body as TimerRuleDto));
  }

  setTimerRuleEnabled(id: string, enabled: boolean): Promise<TimerRuleDto> {
    return this.request<unknown>(
      "PATCH",
      `/api/v2/timers/rules/${encodeURIComponent(id)}/enabled`,
      { enabled }
    ).then((body) => normalizeTimerRule(body) ?? (body as TimerRuleDto));
  }

  deleteTimerRule(id: string): Promise<void> {
    return this.request<void>(
      "DELETE",
      `/api/v2/timers/rules/${encodeURIComponent(id)}`
    );
  }

  getTimerPreview(date: string, deviceKind?: DeviceKind): Promise<TimerPreviewResponse> {
    const qs = new URLSearchParams({ date });
    if (deviceKind) qs.set("deviceKind", deviceKind);
    return this.request<unknown>("GET", `/api/v2/timers/preview?${qs.toString()}`).then((payload) =>
      normalizeTimerPreview(payload)
    );
  }

  batchTimerRules(request: TimerBatchRequest): Promise<TimerBatchResponse> {
    const body = {
      rules: request.rules.map((rule) => toTimerRuleWrite(rule)),
      replaceExisting: request.replaceExisting,
      dryRun: request.dryRun,
    };
    return this.request<unknown>("POST", "/api/v2/timers/rules/batch", body).then((payload) => {
      const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
      const created = Array.isArray(record.created) ? normalizeTimerRules(record.created) : [];
      const updated = Array.isArray(record.updated) ? normalizeTimerRules(record.updated) : [];
      const deleted = Array.isArray(record.deleted)
        ? record.deleted.filter((id): id is string => typeof id === "string")
        : Array.isArray(record.deletedIds)
          ? record.deletedIds.filter((id): id is string => typeof id === "string")
          : [];
      return {
        created,
        updated,
        deleted,
        dryRun: record.dryRun === true || request.dryRun,
      };
    });
  }

  // --- Settings v2 routes (/api/v2/settings/*) ---

  getSettings(): Promise<SettingsMap> {
    return this.request<SettingsMap>("GET", "/api/v2/settings");
  }

  updateSettingsSection(
    section: string,
    payload: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>(
      "PUT",
      `/api/v2/settings/${encodeURIComponent(section)}`,
      payload
    );
  }

  // --- Camera & Time-lapse routes (/api/camera/*) ---

  getCameraConfig(): Promise<CameraConfigDto> {
    return this.request<unknown>("GET", "/api/camera/config").then(normalizeCameraConfig);
  }

  getCameraStills(params?: {
    from?: string;
    to?: string;
    slot?: "morning" | "evening" | "manual";
    limit?: number;
  }): Promise<CameraStillDto[]> {
    const qs = new URLSearchParams();
    if (params?.from) qs.set("from", params.from);
    if (params?.to) qs.set("to", params.to);
    if (params?.slot) qs.set("slot", params.slot);
    if (params?.limit) qs.set("limit", String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request<unknown>("GET", `/api/camera/stills${suffix}`).then(normalizeCameraStills);
  }

  captureCameraSnapshot(): Promise<CameraStillDto> {
    return this.request<unknown>("POST", "/api/camera/snapshot").then((payload) => {
      const still = normalizeCameraStill(payload);
      if (!still) throw new Error("Camera snapshot response was empty");
      return still;
    });
  }

  // --- Updates v2 routes (/api/v2/updates/*) ---

  getUpdates(): Promise<UpdateInventoryDto> {
    return this.request<unknown>("GET", "/api/v2/updates").then(normalizeUpdateInventory);
  }

  async checkUpdates(targets?: string[]): Promise<UpdateInventoryDto | UpdateCheckAcceptedDto> {
    const body = targets && targets.length > 0 ? { targets } : undefined;
    const payload = await this.request<unknown>("POST", "/api/v2/updates/check", body ?? {});
    const rec = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
    if (rec && rec.kind === "check" && typeof rec.jobId === "string") {
      return {
        jobId: rec.jobId,
        kind: "check",
        status: typeof rec.status === "string" ? rec.status : "running",
        startedUtc: typeof rec.startedUtc === "string" ? rec.startedUtc : undefined,
      };
    }
    return normalizeUpdateInventory(payload);
  }

  installUpdates(payload: {
    targets: string[] | "all";
    force?: boolean;
  }): Promise<UpdateInstallAcceptedDto> {
    return this.request<UpdateInstallAcceptedDto>("POST", "/api/v2/updates/install", payload);
  }

  getUpdateJob(jobId: string): Promise<UpdateJobDto> {
    return this.request<unknown>("GET", `/api/v2/updates/jobs/${encodeURIComponent(jobId)}`).then((body) => {
      const job = normalizeUpdateJob(body);
      if (!job) throw new Error("Update job response was empty");
      return job;
    });
  }

  listUpdateJobs(limit = 20): Promise<UpdateJobListItemDto[]> {
    return this.request<unknown>("GET", `/api/v2/updates/jobs?limit=${encodeURIComponent(String(limit))}`).then(
      normalizeUpdateJobList
    );
  }

  retryUpdateTarget(jobId: string, target: string, force = false): Promise<UpdateInstallAcceptedDto> {
    const suffix = force ? "?force=true" : "";
    return this.request<UpdateInstallAcceptedDto>(
      "POST",
      `/api/v2/updates/jobs/${encodeURIComponent(jobId)}/targets/${encodeURIComponent(target)}/retry${suffix}`
    );
  }

  cancelUpdateJob(jobId: string): Promise<{ jobId: string; cancelRequested: boolean }> {
    return this.request<{ jobId: string; cancelRequested: boolean }>(
      "POST",
      `/api/v2/updates/jobs/${encodeURIComponent(jobId)}/cancel`
    );
  }

  async getUpdateSettings(): Promise<UpdateSettingsDto> {
    const settings = await this.getSettings();
    return settingsFromUnknown(settings.updates);
  }

  async putUpdateSettings(payload: UpdateSettingsDto): Promise<UpdateSettingsDto> {
    const stored = await this.updateSettingsSection("updates", { ...payload, channel: "stable" });
    return settingsFromUnknown(stored);
  }

  getCameraExportUrl(params: { from?: string; to?: string; fps?: number }): string {
    const qs = new URLSearchParams();
    if (params.from) qs.set("from", params.from);
    if (params.to) qs.set("to", params.to);
    qs.set("fps", String(params.fps ?? 8));
    return this.buildUrl(`/api/camera/timelapse/export?${qs.toString()}`);
  }
}
