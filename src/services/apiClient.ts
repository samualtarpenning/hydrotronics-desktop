import {
  ActuatorDto,
  AlertDto,
  CalibrationRecordDto,
  CameraConfigDto,
  CameraStillDto,
  CurrentReadingsDto,
  DeviceKind,
  HistoryPointDto,
  ProfileSetpointDto,
  SettingsMap,
  SystemStatusDto,
  SystemTimeDto,
  TimerPreviewResponse,
  TimerRuleDto,
} from "../types/api";

export interface ApiClientOptions {
  baseUrl: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
  onLatencyMs?: (ms: number) => void;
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

export class HydrotronicsApiClient {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly onLatencyMs?: (ms: number) => void;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.onLatencyMs = options.onLatencyMs;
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
    const res = await this.fetchImpl(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const elapsed = Math.round(performance.now() - started);
    if (this.onLatencyMs && res.ok) {
      this.onLatencyMs(elapsed);
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new ApiError(res.status, `HTTP ${res.status} on ${method} ${path}`, text);
    }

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

  getCurrentReadings(): Promise<CurrentReadingsDto> {
    return this.request<CurrentReadingsDto>("GET", "/api/readings/current");
  }

  getHistory(metric: string, hours = 24): Promise<HistoryPointDto[]> {
    const qs = new URLSearchParams({ metric, hours: String(hours) });
    return this.request<HistoryPointDto[]>("GET", `/api/history?${qs.toString()}`);
  }

  getActuators(): Promise<ActuatorDto[]> {
    return this.request<ActuatorDto[]>("GET", "/api/actuators");
  }

  setActuatorOverride(
    actuatorId: string,
    payload: { on: boolean; expiresInSeconds: number }
  ): Promise<ActuatorDto> {
    return this.request<ActuatorDto>(
      "POST",
      `/api/actuators/${encodeURIComponent(actuatorId)}/override`,
      payload
    );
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
    return this.request<ActuatorDto>(
      "POST",
      `/api/actuators/${encodeURIComponent(actuatorId)}/commands`,
      payload
    );
  }

  getAlerts(activeOnly = false): Promise<AlertDto[]> {
    return this.request<AlertDto[]>(
      "GET",
      `/api/alerts?activeOnly=${activeOnly ? "true" : "false"}`
    );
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
    return this.request<SystemStatusDto>("GET", "/api/system/status");
  }

  getSystemTime(): Promise<SystemTimeDto> {
    return this.request<SystemTimeDto>("GET", "/api/system/time");
  }

  updateSystemTime(payload: Partial<SystemTimeDto>): Promise<SystemTimeDto> {
    return this.request<SystemTimeDto>("PUT", "/api/system/time", payload);
  }

  getProfileSetpoints(): Promise<ProfileSetpointDto[]> {
    return this.request<ProfileSetpointDto[]>("GET", "/api/profile/setpoints");
  }

  updateProfileSetpoints(setpoints: ProfileSetpointDto[]): Promise<ProfileSetpointDto[]> {
    return this.request<ProfileSetpointDto[]>("PUT", "/api/profile/setpoints", setpoints);
  }

  getCalibrations(): Promise<CalibrationRecordDto[]> {
    return this.request<CalibrationRecordDto[]>("GET", "/api/calibrations");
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
    return this.request<TimerRuleDto[]>("GET", `/api/v2/timers/rules${suffix}`);
  }

  createTimerRule(rule: Omit<TimerRuleDto, "id">): Promise<TimerRuleDto> {
    return this.request<TimerRuleDto>("POST", "/api/v2/timers/rules", rule);
  }

  updateTimerRule(id: string, rule: TimerRuleDto): Promise<TimerRuleDto> {
    return this.request<TimerRuleDto>(
      "PUT",
      `/api/v2/timers/rules/${encodeURIComponent(id)}`,
      rule
    );
  }

  setTimerRuleEnabled(id: string, enabled: boolean): Promise<TimerRuleDto> {
    return this.request<TimerRuleDto>(
      "PATCH",
      `/api/v2/timers/rules/${encodeURIComponent(id)}/enabled`,
      { enabled }
    );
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
    return this.request<TimerPreviewResponse>(
      "GET",
      `/api/v2/timers/preview?${qs.toString()}`
    );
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
    return this.request<CameraConfigDto>("GET", "/api/camera/config");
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
    return this.request<CameraStillDto[]>("GET", `/api/camera/stills${suffix}`);
  }

  captureCameraSnapshot(): Promise<CameraStillDto> {
    return this.request<CameraStillDto>("POST", "/api/camera/snapshot");
  }

  getCameraExportUrl(params: { from?: string; to?: string; fps?: number }): string {
    const qs = new URLSearchParams();
    if (params.from) qs.set("from", params.from);
    if (params.to) qs.set("to", params.to);
    qs.set("fps", String(params.fps ?? 8));
    return this.buildUrl(`/api/camera/timelapse/export?${qs.toString()}`);
  }
}
