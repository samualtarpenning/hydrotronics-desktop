export type ReportId =
  | "R01"
  | "R02"
  | "R03"
  | "R04"
  | "R05"
  | "R06"
  | "R07"
  | "R08"
  | "R09"
  | "R10"
  | "R11"
  | "R12"
  | "R13"
  | "R14"
  | "R15"
  | "R16"
  | "R17"
  | "R18"
  | "R19"
  | "R20"
  | "R21"
  | "R22"
  | "R23"
  | "R24"
  | "R25"
  | "R26"
  | "R27"
  | "R28"
  | "R29"
  | "R30"
  | "R31"
  | "R32"
  | "R33"
  | "R34"
  | "R35"
  | "R36";

export type ReportGroupId =
  | "environment"
  | "light"
  | "air"
  | "equipment"
  | "alarms"
  | "devices"
  | "crop"
  | "risk"
  | "maintenance"
  | "platform";

export type AvailabilityKind = "available" | "needs-data";

export type RangeMode = "day" | "week" | "month" | "custom";

export type PhaseFilter = "all" | "day" | "night";

export interface ReportCatalogEntry {
  id: ReportId;
  title: string;
  group: ReportGroupId;
  groupLabel: string;
  catalogAvailability: AvailabilityKind;
  libraryNote: string;
  missing: string | null;
  limitation: string | null;
}

export interface ReportGroup {
  id: ReportGroupId;
  label: string;
  column: "left" | "right";
  reports: ReportCatalogEntry[];
}

export interface HistorySample {
  timestampUtc: string;
  value: number | null;
  min: number | null;
  max: number | null;
  average: number | null;
  sampleCount: number | null;
}

export interface HistorySeries {
  metric: string;
  bucket: string;
  sensorInstalled: boolean;
  points: HistorySample[];
  timeInTargetHours: number | null;
  totalHours: number | null;
}

export interface ActuatorRun {
  actuatorId: string;
  actuatorKind: string;
  onFromUtc: string;
  toUtc: string;
  source?: string | null;
}

export interface ReportAlert {
  id: string;
  severity: string;
  category: string;
  key: string;
  title: string;
  message: string;
  createdAtUtc: string;
  acknowledgedAtUtc: string | null;
  clearedAtUtc: string | null;
  durationSeconds: number | null;
}

export interface ReportDevice {
  id: string;
  nodeId: string;
  name: string;
  role: string;
  online: boolean;
  lastSeenUtc: string | null;
  wifiSignalDbm: number | null;
}

export interface ReportRestart {
  id: string;
  component: string;
  reason: string;
  downtimeSeconds: number | null;
  occurredUtc: string;
}

export interface ReportCalibration {
  id: string;
  sensor: string;
  metric: string;
  lastCalibratedAtUtc: string | null;
  dueAtUtc: string | null;
  status: string;
}

export interface ReportStill {
  id: string;
  capturedAtUtc: string;
  slot: string;
  imageUrl: string;
  tempC: number | null;
  humidityPct: number | null;
  vpdKpa: number | null;
  ph: number | null;
  lightsOn: boolean | null;
  missed: boolean;
}

export interface MetricInventoryItem {
  metric: string;
  installed: boolean;
  state: string;
  unit: string;
}

export interface SetpointBand {
  metric: string;
  rangeLow: number | null;
  rangeHigh: number | null;
  applies: "day" | "night" | "always";
}

export interface DoseRecord {
  id: string;
  startedUtc: string;
  substance: string;
  requestedMl: number | null;
  deliveredMl: number | null;
  status: string;
  note: string | null;
}

export interface HarvestEntry {
  id: string;
  date: string;
  weightG: number | null;
  berryCount: number | null;
  cullG: number | null;
  brix: number | null;
  grade: string | null;
  note: string | null;
}

export interface StageChange {
  id: string;
  stage: string;
  startedUtc: string;
  endedUtc: string | null;
  note: string | null;
}

export interface RssiSample {
  nodeId: string;
  name: string;
  timestampUtc: string;
  dbm: number;
}

export interface RuleHistorySnapshot {
  id: string;
  ts: string;
  ruleId: string;
  ruleName: string;
  action: string;
  result: string;
  reason: string | null;
  date: string;
  deviceKind: string;
  plannedOnSeconds: number | null;
}

export interface WattageMap {
  lights: number | null;
  pump: number | null;
  fan: number | null;
  exhaust: number | null;
  pricePerKwh: number | null;
}

export interface CommandRecord {
  id: string;
  actuatorKind: string;
  issuedAtUtc: string;
  succeeded: boolean;
  source: string | null;
  error: string | null;
  state: string | null;
}

export interface LightSchedule {
  startMinutes: number;
  durationHours: number;
}

export interface ReportBundle {
  nowUtc: string;
  timezone: string;
  metrics: MetricInventoryItem[];
  history: Record<string, HistorySeries>;
  actuators: Array<{ id: string; kind: string; name: string; relayIndex: number }>;
  runs: ActuatorRun[];
  alerts: ReportAlert[];
  devices: ReportDevice[];
  restarts: ReportRestart[];
  calibrations: ReportCalibration[];
  stills: ReportStill[];
  setpoints: SetpointBand[];
  doses: DoseRecord[];
  harvests: HarvestEntry[];
  stageHistory: StageChange[];
  rssiHistory: RssiSample[];
  ruleHistory: RuleHistorySnapshot[];
  commands: CommandRecord[];
  wattage: WattageMap | null;
  dosingDelivered: boolean;
  reportSources: string[];
  lightSchedule: LightSchedule | null;
  phaseNote: string | null;
  recordingNotes: string[];
}

export interface ReportRange {
  mode: RangeMode;
  fromUtc: string;
  toUtc: string;
  label: string;
}

export interface ReportFilters {
  phase: PhaseFilter;
  metrics: string[];
  comparePrevious: boolean;
  relays: string[];
  severities: string[];
  categories: string[];
  devices: string[];
}

export interface KpiTile {
  label: string;
  value: string;
  unit?: string;
  hint: string;
  tone?: "good" | "bad" | "neutral";
}

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  axis: "left" | "right";
  values: Array<number | null>;
  kind?: "line" | "bar";
  dash?: boolean;
  previous?: boolean;
}

export interface ChartBand {
  fromIndex: number;
  toIndex: number;
  low: number;
  high: number;
  axis: "left" | "right";
  color: string;
}

export interface ChartMarker {
  index: number;
  color: string;
  label?: string;
}

export interface HeatCell {
  row: number;
  col: number;
  value: number | null;
  label: string;
}

export interface TimelineLane {
  label: string;
  segments: Array<{ start: number; end: number; color: string; title: string }>;
}

export interface ReportChartModel {
  kind: "line" | "bar" | "heatmap" | "timeline" | "scatter" | "empty";
  title: string;
  labels: string[];
  series: ChartSeries[];
  leftAxis?: { min: number; max: number; ticks: number[]; unit: string; humidity?: boolean };
  rightAxis?: { min: number; max: number; ticks: number[]; unit: string; humidity?: boolean };
  bands?: ChartBand[];
  markers?: ChartMarker[];
  nightRanges?: Array<{ fromIndex: number; toIndex: number }>;
  heat?: { rows: string[]; cols: string[]; cells: HeatCell[]; min: number; max: number; scale?: "value" | "range" };
  lanes?: TimelineLane[];
  scatter?: Array<{ x: number; y: number }>;
  legend: Array<{ label: string; color: string; kind: "line" | "band" | "marker" }>;
}

export interface ReportTableModel {
  title: string;
  columns: string[];
  rows: Array<Array<{ text: string; tone?: "good" | "bad" | "mut" }>>;
  footnote?: string;
}

export interface ReportViewModel {
  id: ReportId;
  title: string;
  groupLabel: string;
  availability: AvailabilityKind;
  limitation: string | null;
  empty: { heading: string; missing: string; detail: string; willShow: string } | null;
  kpis: KpiTile[];
  chart: ReportChartModel;
  table: ReportTableModel;
  csvHeaders: string[];
  csvRows: string[][];
  defaultMode: RangeMode;
}
