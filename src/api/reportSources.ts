/**
 * Desktop client for report data sources.
 *
 * Client matches the hydrotronics-api report-source contract. Optional extra
 * fields from the server are ignored. Lists are `{ items, total, page, pageSize }`.
 * Range query params are ISO UTC `from` and `to`, clamped to 366 days.
 */

export const REPORT_SOURCE_IDS = [
  "actuatorCommands",
  "ruleHistory",
  "rssiHistory",
  "stages",
  "dosing",
  "harvests",
  "mq135History",
  "relayWattage",
] as const;

export type ReportSourceId = (typeof REPORT_SOURCE_IDS)[number];

export interface Capabilities {
  reportSources: ReportSourceId[];
  /** True when GET /api/capabilities returned 404. Every source is then unavailable. */
  olderServer: boolean;
}

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ActuatorCommandItem {
  id: string;
  ts: string;
  actuator: "lights" | "pump" | "fan" | "exhaust" | string;
  state: "on" | "off";
  source: "manual" | "timer" | "rule" | "alarm" | "system";
  ruleId?: string;
  user?: string;
}

export interface RuleHistoryItem {
  id: string;
  ts: string;
  ruleId: string;
  ruleName: string;
  action: string;
  result: "fired" | "skipped" | "failed";
  reason?: string;
}

export interface RssiHistoryItem {
  ts: string;
  deviceId: string;
  deviceName: string;
  rssiDbm: number;
  minDbm?: number;
  maxDbm?: number;
}

export type CropStage = "propagation" | "vegetative" | "flowering" | "fruiting" | "dormant";

export interface StageHistoryItem {
  id: string;
  stage: CropStage | string;
  startedAt: string;
  endedAt?: string;
  note?: string;
}

export type DoseKind = "nutrientA" | "nutrientB" | "phUp" | "phDown" | "other";

export interface DosingRecordItem {
  id: string;
  ts: string;
  kind: DoseKind | string;
  amountMl: number;
  source: "manual" | "auto";
  note?: string;
}

export interface HarvestItem {
  id: string;
  date: string;
  weightGrams: number;
  count?: number;
  grade?: "A" | "B" | "cull";
  note?: string;
}

export interface RelayWattage {
  lights: number | null;
  pump: number | null;
  fan: number | null;
  exhaust: number | null;
}

export interface ReportTransport {
  buildUrl(path: string): string;
  buildHeaders(extra?: Record<string, string>): Record<string, string>;
}

export const HISTORY_MAX_SPAN_MS = 366 * 24 * 3_600_000;
export const PAGE_SIZE_DEFAULT = 100;
export const PAGE_SIZE_MAX = 500;
export const PAGE_SAFETY_CAP = 40;

const SOURCE_SET = new Set<string>(REPORT_SOURCE_IDS);

let cachedCapabilities: Capabilities | null = null;
let capabilitiesInflight: Promise<Capabilities> | null = null;

export function resetReportSourceCache(): void {
  cachedCapabilities = null;
  capabilitiesInflight = null;
}

export function cachedReportCapabilities(): Capabilities | null {
  return cachedCapabilities;
}

export function sourceAvailable(capabilities: Capabilities | null, id: ReportSourceId): boolean {
  return Boolean(capabilities?.reportSources.includes(id));
}

export function clampHistoryRange(fromUtc: string, toUtc: string, nowUtc?: string): { fromUtc: string; toUtc: string } {
  let toMs = Date.parse(toUtc);
  let fromMs = Date.parse(fromUtc);
  const nowMs = nowUtc ? Date.parse(nowUtc) : Number.NaN;
  if (Number.isFinite(nowMs) && toMs > nowMs) toMs = nowMs;
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) {
    const end = Number.isFinite(nowMs) ? nowMs : Date.now();
    return { fromUtc: new Date(end - 7 * 24 * 3_600_000).toISOString(), toUtc: new Date(end).toISOString() };
  }
  if (toMs < fromMs) {
    const swap = fromMs;
    fromMs = toMs;
    toMs = swap;
  }
  if (toMs - fromMs > HISTORY_MAX_SPAN_MS) fromMs = toMs - HISTORY_MAX_SPAN_MS;
  return { fromUtc: new Date(fromMs).toISOString(), toUtc: new Date(toMs).toISOString() };
}

export function recordingSinceNote(rangeFromUtc: string, earliestUtc: string | null | undefined, timeZoneLabelDate: string): string | null {
  if (!earliestUtc) return null;
  if (Date.parse(earliestUtc) <= Date.parse(rangeFromUtc)) return null;
  return `Recording since ${timeZoneLabelDate}`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function isoUtc(value: unknown): string | null {
  const text = asString(value);
  if (!text) return null;
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

async function requestJson(
  api: ReportTransport,
  method: string,
  path: string,
  body?: unknown
): Promise<{ status: number; payload: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(api.buildUrl(path), {
      method,
      headers: api.buildHeaders(body !== undefined ? { "Content-Type": "application/json" } : undefined),
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const contentType = res.headers.get("content-type") || "";
    const payload = contentType.includes("application/json") ? await res.json() : null;
    return { status: res.status, payload };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error(`Timed out loading ${path}`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function parseCapabilities(payload: unknown): Capabilities {
  const record = asRecord(payload);
  const raw = Array.isArray(record?.reportSources) ? record!.reportSources : [];
  const reportSources = raw
    .map((item) => asString(item))
    .filter((item): item is ReportSourceId => item !== null && SOURCE_SET.has(item));
  return { reportSources, olderServer: false };
}

export async function loadCapabilities(api: ReportTransport, force = false): Promise<Capabilities> {
  if (!force && cachedCapabilities) return cachedCapabilities;
  if (!force && capabilitiesInflight) return capabilitiesInflight;
  capabilitiesInflight = (async () => {
    try {
      const result = await requestJson(api, "GET", "/api/capabilities");
      if (result.status === 404) {
        cachedCapabilities = { reportSources: [], olderServer: true };
        return cachedCapabilities;
      }
      if (result.status < 200 || result.status >= 300) {
        cachedCapabilities = { reportSources: [], olderServer: false };
        return cachedCapabilities;
      }
      cachedCapabilities = parseCapabilities(result.payload);
      return cachedCapabilities;
    } catch {
      cachedCapabilities = { reportSources: [], olderServer: false };
      return cachedCapabilities;
    } finally {
      capabilitiesInflight = null;
    }
  })();
  return capabilitiesInflight;
}

function pageQuery(params: Record<string, string | undefined>, page: number, pageSize: number): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) qs.set(key, value);
  }
  qs.set("page", String(page));
  qs.set("pageSize", String(Math.min(PAGE_SIZE_MAX, Math.max(1, pageSize))));
  return qs.toString();
}

export function parsePage<T>(payload: unknown, mapItem: (row: Record<string, unknown>) => T | null): PageResult<T> {
  const record = asRecord(payload);
  const list = Array.isArray(record?.items) ? record!.items : Array.isArray(payload) ? payload : [];
  const items = list
    .map((item) => {
      const row = asRecord(item);
      return row ? mapItem(row) : null;
    })
    .filter((item): item is T => item != null);
  return {
    items,
    total: asNumber(record?.total) ?? items.length,
    page: asNumber(record?.page) ?? 1,
    pageSize: asNumber(record?.pageSize) ?? items.length,
  };
}

async function fetchAllPages<T>(
  api: ReportTransport,
  path: string,
  params: Record<string, string | undefined>,
  mapItem: (row: Record<string, unknown>) => T | null
): Promise<T[]> {
  const items: T[] = [];
  let page = 1;
  let total = Number.POSITIVE_INFINITY;
  while (page <= PAGE_SAFETY_CAP && items.length < total) {
    const result = await requestJson(api, "GET", `${path}?${pageQuery(params, page, PAGE_SIZE_MAX)}`);
    if (result.status === 404) return items;
    if (result.status < 200 || result.status >= 300) {
      throw new Error(`HTTP ${result.status} on GET ${path}`);
    }
    const parsed = parsePage(result.payload, mapItem);
    items.push(...parsed.items);
    total = parsed.total;
    if (parsed.items.length === 0) break;
    page += 1;
  }
  return items;
}

function mapCommand(row: Record<string, unknown>): ActuatorCommandItem | null {
  const id = asString(row.id);
  const ts = isoUtc(row.ts);
  const actuator = asString(row.actuator);
  const state = asString(row.state);
  const source = asString(row.source);
  if (!id || !ts || !actuator || (state !== "on" && state !== "off")) return null;
  if (source !== "manual" && source !== "timer" && source !== "rule" && source !== "alarm" && source !== "system") return null;
  return {
    id,
    ts,
    actuator,
    state,
    source,
    ruleId: asString(row.ruleId) ?? undefined,
    user: asString(row.user) ?? undefined,
  };
}

function mapRuleHistory(row: Record<string, unknown>): RuleHistoryItem | null {
  const id = asString(row.id);
  const ts = isoUtc(row.ts);
  const ruleId = asString(row.ruleId);
  const ruleName = asString(row.ruleName);
  const action = asString(row.action);
  const result = asString(row.result);
  if (!id || !ts || !ruleId || !ruleName || !action) return null;
  if (result !== "fired" && result !== "skipped" && result !== "failed") return null;
  return { id, ts, ruleId, ruleName, action, result, reason: asString(row.reason) ?? undefined };
}

function mapRssi(row: Record<string, unknown>): RssiHistoryItem | null {
  const ts = isoUtc(row.ts);
  const deviceId = asString(row.deviceId);
  const rssiDbm = asNumber(row.rssiDbm);
  if (!ts || !deviceId || rssiDbm === null) return null;
  return {
    ts,
    deviceId,
    deviceName: asString(row.deviceName) ?? deviceId,
    rssiDbm,
    minDbm: asNumber(row.minDbm) ?? undefined,
    maxDbm: asNumber(row.maxDbm) ?? undefined,
  };
}

function mapStage(row: Record<string, unknown>): StageHistoryItem | null {
  const id = asString(row.id);
  const stage = asString(row.stage);
  const startedAt = isoUtc(row.startedAt);
  if (!id || !stage || !startedAt) return null;
  return {
    id,
    stage,
    startedAt,
    endedAt: isoUtc(row.endedAt) ?? undefined,
    note: asString(row.note) ?? undefined,
  };
}

function mapDose(row: Record<string, unknown>): DosingRecordItem | null {
  const id = asString(row.id);
  const ts = isoUtc(row.ts);
  const kind = asString(row.kind);
  const amountMl = asNumber(row.amountMl);
  const source = asString(row.source);
  if (!id || !ts || !kind || amountMl === null) return null;
  if (source !== "manual" && source !== "auto") return null;
  return { id, ts, kind, amountMl, source, note: asString(row.note) ?? undefined };
}

function mapHarvest(row: Record<string, unknown>): HarvestItem | null {
  const id = asString(row.id);
  const date = asString(row.date);
  const weightGrams = asNumber(row.weightGrams);
  if (!id || !date || weightGrams === null) return null;
  const grade = asString(row.grade);
  return {
    id,
    date,
    weightGrams,
    count: asNumber(row.count) ?? undefined,
    grade: grade === "A" || grade === "B" || grade === "cull" ? grade : undefined,
    note: asString(row.note) ?? undefined,
  };
}

export function parseRelayWattage(payload: unknown): RelayWattage | null {
  const row = asRecord(payload);
  if (!row) return null;
  const read = (key: string) => {
    if (!(key in row) || row[key] === null) return null;
    return asNumber(row[key]);
  };
  return {
    lights: read("lights"),
    pump: read("pump"),
    fan: read("fan"),
    exhaust: read("exhaust"),
  };
}

export async function fetchActuatorCommands(
  api: ReportTransport,
  fromUtc: string,
  toUtc: string,
  actuator?: string
): Promise<ActuatorCommandItem[]> {
  const range = clampHistoryRange(fromUtc, toUtc);
  return fetchAllPages(api, "/api/actuators/commands", { from: range.fromUtc, to: range.toUtc, actuator }, mapCommand);
}

export async function fetchRuleHistory(
  api: ReportTransport,
  fromUtc: string,
  toUtc: string,
  ruleId?: string
): Promise<RuleHistoryItem[]> {
  const range = clampHistoryRange(fromUtc, toUtc);
  return fetchAllPages(api, "/api/v2/timers/rules/history", { from: range.fromUtc, to: range.toUtc, ruleId }, mapRuleHistory);
}

export async function fetchRssiHistory(
  api: ReportTransport,
  fromUtc: string,
  toUtc: string,
  deviceId?: string
): Promise<RssiHistoryItem[]> {
  const range = clampHistoryRange(fromUtc, toUtc);
  const spanDays = (Date.parse(range.toUtc) - Date.parse(range.fromUtc)) / 86_400_000;
  const resolution = spanDays > 30 ? "hourly" : "raw";
  return fetchAllPages(
    api,
    "/api/devices/rssi-history",
    { from: range.fromUtc, to: range.toUtc, deviceId, resolution },
    mapRssi
  );
}

export async function fetchStageHistory(api: ReportTransport): Promise<StageHistoryItem[]> {
  return fetchAllPages(api, "/api/stages/history", {}, mapStage);
}

export async function fetchDosingRecords(api: ReportTransport, fromUtc: string, toUtc: string): Promise<DosingRecordItem[]> {
  const range = clampHistoryRange(fromUtc, toUtc);
  return fetchAllPages(api, "/api/dosing/records", { from: range.fromUtc, to: range.toUtc }, mapDose);
}

export async function fetchHarvests(api: ReportTransport, fromUtc: string, toUtc: string): Promise<HarvestItem[]> {
  const range = clampHistoryRange(fromUtc, toUtc);
  return fetchAllPages(api, "/api/harvests", { from: range.fromUtc, to: range.toUtc }, mapHarvest);
}

export async function fetchRelayWattage(api: ReportTransport): Promise<RelayWattage | null> {
  const result = await requestJson(api, "GET", "/api/settings/relay-wattage");
  if (result.status === 404) return null;
  if (result.status < 200 || result.status >= 300) throw new Error(`HTTP ${result.status} on GET /api/settings/relay-wattage`);
  return parseRelayWattage(result.payload);
}

export function validateDoseInput(input: { kind: string; amountMl: number }): string | null {
  const kinds = ["nutrientA", "nutrientB", "phUp", "phDown", "other"];
  if (!kinds.includes(input.kind)) return "Choose a dose type.";
  if (!Number.isFinite(input.amountMl) || input.amountMl <= 0 || input.amountMl > 10_000) return "Enter an amount in mL greater than 0.";
  return null;
}

export function validateHarvestInput(input: { date: string; weightGrams: number; count?: number; grade?: string }): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return "Enter a harvest date.";
  if (!Number.isFinite(input.weightGrams) || input.weightGrams <= 0) return "Enter a harvest weight in grams.";
  if (input.count !== undefined && (!Number.isFinite(input.count) || input.count < 0)) return "Berry count cannot be negative.";
  if (input.grade && input.grade !== "A" && input.grade !== "B" && input.grade !== "cull") return "Grade must be A, B, or cull.";
  return null;
}

export function validateStageInput(stage: string): string | null {
  const stages = ["propagation", "vegetative", "flowering", "fruiting", "dormant"];
  if (!stages.includes(stage)) return "Choose a crop stage.";
  return null;
}

export function validateWattage(watts: RelayWattage): string | null {
  for (const value of [watts.lights, watts.pump, watts.fan, watts.exhaust]) {
    if (value === null) continue;
    if (!Number.isFinite(value) || value < 0 || value > 5000) return "Each wattage must be between 0 and 5000.";
  }
  return null;
}

async function writeJson(api: ReportTransport, method: string, path: string, body: unknown): Promise<unknown> {
  const result = await requestJson(api, method, path, body);
  if (result.status < 200 || result.status >= 300) throw new Error(`HTTP ${result.status} on ${method} ${path}`);
  return result.payload;
}

export async function createDose(api: ReportTransport, body: { ts: string; kind: DoseKind; amountMl: number; note?: string }): Promise<void> {
  const error = validateDoseInput(body);
  if (error) throw new Error(error);
  await writeJson(api, "POST", "/api/dosing/records", { ...body, source: "manual" });
}

export async function createHarvest(
  api: ReportTransport,
  body: { date: string; weightGrams: number; count?: number; grade?: "A" | "B" | "cull"; note?: string }
): Promise<void> {
  const error = validateHarvestInput(body);
  if (error) throw new Error(error);
  await writeJson(api, "POST", "/api/harvests", body);
}

export async function changeStage(api: ReportTransport, body: { stage: CropStage; startedAt: string; note?: string }): Promise<void> {
  const error = validateStageInput(body.stage);
  if (error) throw new Error(error);
  await writeJson(api, "POST", "/api/stages", body);
}

export async function saveRelayWattage(api: ReportTransport, watts: RelayWattage): Promise<void> {
  const error = validateWattage(watts);
  if (error) throw new Error(error);
  await writeJson(api, "PUT", "/api/settings/relay-wattage", watts);
}

export function earliestTimestamp(values: Array<string | undefined | null>): string | null {
  const stamps = values.filter((value): value is string => Boolean(value)).sort();
  return stamps[0] ?? null;
}

/** Fixture payloads for unit tests. Not used on the live path. */
export const REPORT_SOURCE_FIXTURES = {
  capabilities: { reportSources: ["actuatorCommands", "ruleHistory", "rssiHistory", "stages", "dosing", "harvests", "mq135History", "relayWattage"], extra: true },
  commands: {
    items: [
      { id: "c1", ts: "2026-12-30T12:00:00.000Z", actuator: "lights", state: "on", source: "timer", ruleId: "r1", ignored: true },
      { id: "c2", ts: "2026-12-30T13:00:00.000Z", actuator: "pump", state: "on", source: "system" },
    ],
    total: 2,
    page: 1,
    pageSize: 100,
  },
  rules: {
    items: [{ id: "h1", ts: "2026-12-30T12:00:00.000Z", ruleId: "r1", ruleName: "Daylight", action: "on", result: "fired" }],
    total: 1,
    page: 1,
    pageSize: 100,
  },
  rssi: {
    items: [{ ts: "2026-12-30T12:00:00.000Z", deviceId: "d1", deviceName: "Canopy", rssiDbm: -62, minDbm: -70, maxDbm: -55 }],
    total: 1,
    page: 1,
    pageSize: 100,
  },
  stages: {
    items: [{ id: "s1", stage: "fruiting", startedAt: "2026-12-01T06:00:00.000Z", note: "Moved indoors" }],
    total: 1,
    page: 1,
    pageSize: 100,
  },
  doses: {
    items: [{ id: "d1", ts: "2026-12-30T15:00:00.000Z", kind: "nutrientA", amountMl: 12, source: "manual", note: "Top up" }],
    total: 1,
    page: 1,
    pageSize: 100,
  },
  harvests: {
    items: [{ id: "y1", date: "2026-12-30", weightGrams: 240, count: 18, grade: "A" }],
    total: 1,
    page: 1,
    pageSize: 100,
  },
  wattage: { lights: 120, pump: 40, fan: 18, exhaust: 22, extra: "ignore" },
};
