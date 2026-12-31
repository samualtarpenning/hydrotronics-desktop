import { ReportId } from "./types";

export type ReportFilterKind = "phase" | "metrics" | "relays" | "severity" | "category" | "devices" | "compare";

export interface ReportFilterSpec {
  kinds: ReportFilterKind[];
  metrics?: Array<{ id: string; label: string }>;
}

const ENV_METRICS = [
  { id: "temperature", label: "Air temp" },
  { id: "humidity", label: "Humidity" },
  { id: "vpd", label: "VPD" },
];

const SPECS: Record<ReportId, ReportFilterSpec> = {
  R01: { kinds: ["phase", "metrics", "compare"], metrics: ENV_METRICS },
  R02: { kinds: ["phase", "metrics", "compare"], metrics: [{ id: "temperature", label: "Air temp" }] },
  R03: { kinds: ["phase", "metrics", "compare"], metrics: ENV_METRICS },
  R04: { kinds: ["compare"], metrics: [{ id: "temperature", label: "Air temp" }] },
  R05: { kinds: ["phase", "compare"], metrics: [{ id: "temperature", label: "Air temp" }] },
  R06: { kinds: ["phase", "compare"], metrics: [{ id: "vpd", label: "VPD" }] },
  R07: { kinds: ["compare"] },
  R08: { kinds: [] },
  R09: { kinds: ["compare"] },
  R10: { kinds: [] },
  R11: { kinds: ["relays", "compare"] },
  R12: { kinds: ["relays", "compare"] },
  R13: { kinds: ["compare"] },
  R14: { kinds: ["relays"] },
  R15: { kinds: [] },
  R16: { kinds: ["relays", "compare"] },
  R17: { kinds: [] },
  R18: { kinds: ["severity", "category", "compare"] },
  R19: { kinds: ["severity", "category", "compare"] },
  R20: { kinds: ["severity", "category", "compare"] },
  R21: { kinds: ["devices", "compare"] },
  R22: { kinds: [] },
  R23: { kinds: ["devices"] },
  R24: { kinds: [] },
  R25: { kinds: [] },
  R26: { kinds: [] },
  R27: { kinds: [] },
  R28: { kinds: [] },
  R29: { kinds: [] },
  R30: { kinds: ["phase", "compare"] },
  R31: { kinds: ["compare"] },
  R32: { kinds: ["phase", "compare"] },
  R33: { kinds: ["metrics", "compare"], metrics: ENV_METRICS },
  R34: { kinds: [] },
  R35: { kinds: ["compare"] },
  R36: { kinds: [] },
};

export const RELAY_FILTERS = [
  { id: "lights", label: "Lights" },
  { id: "pump", label: "Pump" },
  { id: "fan", label: "Fan" },
  { id: "exhaust", label: "Exhaust" },
];

export const SEVERITY_FILTERS = [
  { id: "critical", label: "Critical" },
  { id: "warning", label: "Warning" },
  { id: "sensorFault", label: "Sensor fault" },
  { id: "maintenance", label: "Maintenance" },
  { id: "info", label: "Info" },
];

export const CATEGORY_FILTERS = [
  { id: "crop", label: "Crop" },
  { id: "sensorFault", label: "Sensor fault" },
  { id: "device", label: "Device" },
  { id: "actuator", label: "Actuator" },
  { id: "interlock", label: "Interlock" },
  { id: "maintenance", label: "Maintenance" },
];

export const WILL_SHOW: Record<ReportId, string> = {
  R01: "Tiles for 24-h temperature, humidity in range, air temp in range, and coverage; an hourly air-temp and humidity chart; a day/night summary table.",
  R02: "Tiles for day and night means; a daily day/night temperature chart; a daily min/mean/max table.",
  R03: "Time-in-range tiles; a parameter-by-day heatmap; a scorecard table.",
  R04: "Hour-by-day temperature heatmap and table.",
  R05: "DIF and 24-h average tiles; a daily DIF chart; a daily DIF table.",
  R06: "Day and night VPD tiles; a daily VPD chart; a day/night VPD table.",
  R07: "Lights-on hour tiles; a daily photoperiod bar chart; a first-on / last-off table.",
  R08: "Daily light integral tiles, a DLI bar chart, and a daily PPFD / DLI table.",
  R09: "Raw and smoothed air-quality tiles; a raw vs smoothed chart; a sample table.",
  R10: "Daily air-quality tiles, a daily summary chart, and a day table.",
  R11: "Mean hours-on tiles per relay; grouped daily runtime bars; a runtime table.",
  R12: "Cycle-count tiles per relay; grouped daily cycle bars; a wear table.",
  R13: "Pump-run tiles; a daily pump-run bar chart; an irrigation event table.",
  R14: "Relay on/off timeline lanes and an event table.",
  R15: "Planned vs actual runtime tiles, a comparison chart, and a schedule table.",
  R16: "Command and failure tiles; grouped issued/failed bars; a mismatch table.",
  R17: "Estimated kWh tiles per relay, an energy bar chart, and a runtime × watts table.",
  R18: "Alert and acknowledge tiles; a time-to-ack chart; the alarm log.",
  R19: "Category count tiles; a category bar chart; a category × severity table.",
  R20: "Median and P90 acknowledge tiles; an acknowledge-time chart; an ack table.",
  R21: "Device uptime tiles; a daily uptime chart; an offline-gap table.",
  R22: "RSSI tiles, a signal-history chart, and a device signal table.",
  R23: "Restart tiles; a downtime bar chart; a restart log.",
  R24: "Stage tiles, a days-per-stage chart, and a stage-history table.",
  R25: "pH / EC tiles, a nutrient chart, and a daily nutrient table.",
  R26: "Solution-temperature and DO tiles, a root-zone chart, and a daily table.",
  R27: "Dose tiles, a requested vs delivered chart, and a dosing log.",
  R28: "Harvest tiles, a harvest-weight chart, and a picking log.",
  R29: "Yield correlation tiles, a scatter chart, and a harvest vs environment table.",
  R30: "Wet-proxy tiles; a nightly wet-hour bar chart; a risk table.",
  R31: "Favourable-hour tiles; a daily favourable-hour chart; a mildew table.",
  R32: "Night humidity tiles; a night RH bar chart; a tipburn table.",
  R33: "Coverage and fault tiles; an unchanged-run chart; a sensor-health table.",
  R34: "Calibration tiles, a days-until-due chart, and a reminder table.",
  R35: "Still-count tiles, a conditions chart, and a camera stills table.",
  R36: "Storage-layer tiles, a retention chart, and an export inventory table.",
};

export function reportFilterSpec(id: ReportId): ReportFilterSpec {
  return SPECS[id];
}

export function reportSupports(id: ReportId, kind: ReportFilterKind): boolean {
  return SPECS[id].kinds.includes(kind);
}
