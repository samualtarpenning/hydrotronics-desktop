import { DeviceKind, GardenSystem, GrowthStage, TimerRuleDto } from "../types/api";
import {
  checkRuleOverlaps,
  formatDurationShort,
  formatHm,
  getRuleActiveSpans,
  photoperiodHours,
  parseHmsString,
  windowLengthSeconds,
} from "./timers";

export type CheckSeverity = "ok" | "warn" | "strong" | "block" | "info" | "hint";

export interface RuleCheck {
  id: string;
  severity: CheckSeverity;
  message: string;
  conflictingRuleId?: string;
  conflictingRuleName?: string;
}

export interface DeviceProtection {
  minOnSeconds: number;
  minOffSeconds: number;
  maxContinuousOnSeconds: number | null;
}

export const DEFAULT_PROTECTION: DeviceProtection = {
  minOnSeconds: 5,
  minOffSeconds: 5,
  maxContinuousOnSeconds: null,
};

export function validateRuleDraft(args: {
  draft: TimerRuleDto;
  siblings: TimerRuleDto[];
  protection?: DeviceProtection;
  gardenSystem?: GardenSystem | null;
  stage?: GrowthStage;
  serverConflictIds?: string[];
}): RuleCheck[] {
  const { draft, siblings } = args;
  const protection = args.protection ?? DEFAULT_PROTECTION;
  const checks: RuleCheck[] = [];
  const deviceCount = siblings.filter((r) => r.deviceKind === draft.deviceKind && r.id !== draft.id).length + 1;

  if (deviceCount > 8) {
    checks.push({ id: "V11", severity: "block", message: "Maximum 8 rules per device." });
  }

  if (!draft.daysOfWeek || draft.daysOfWeek.length === 0) {
    // null means every day, which is valid. Empty array is not.
    if (Array.isArray(draft.daysOfWeek) && draft.daysOfWeek.length === 0) {
      checks.push({ id: "V6", severity: "block", message: "Pick at least one day." });
    }
  }

  if (draft.mode === "Interval") {
    const on = draft.onSeconds ?? 0;
    const off = draft.offSeconds ?? 0;
    if (on < 1 || off < 1) {
      checks.push({ id: "V20", severity: "block", message: "ON and OFF must be at least 1 s." });
    }
    if (on < protection.minOnSeconds) {
      checks.push({
        id: "V1",
        severity: "block",
        message: `ON duration must be at least ${protection.minOnSeconds} s to protect the relay.`,
      });
    }
    if (off < protection.minOffSeconds) {
      checks.push({
        id: "V2",
        severity: "block",
        message: "OFF time must be at least 5 s. Make 'every' longer or 'ON for' shorter.",
      });
    }
    if (on > 0 && off > 0 && on >= on + off) {
      checks.push({ id: "V3", severity: "block", message: "ON duration must be shorter than the repeat time." });
    }
    if (draft.windowStart && draft.windowEnd && draft.windowStart === draft.windowEnd) {
      checks.push({ id: "V4", severity: "block", message: "Start and end are the same. Choose different times." });
    }
    if (draft.windowStart && draft.windowEnd) {
      const start = parseHmsString(draft.windowStart);
      const end = parseHmsString(draft.windowEnd);
      if (end < start) {
        checks.push({
          id: "V5",
          severity: "info",
          message: `Runs past midnight: starts ${formatHm(start)} and ends ${formatHm(end)} the next day. Belongs to the day it starts.`,
        });
      }
    }
    if (protection.maxContinuousOnSeconds && on > protection.maxContinuousOnSeconds) {
      checks.push({
        id: "V10",
        severity: "warn",
        message: "Longer than the 15 min safety cutoff. Longer pump runs are re-sent automatically before this limit.",
      });
    }
    if (on >= protection.minOnSeconds && off >= protection.minOffSeconds) {
      checks.push({
        id: "min-ok",
        severity: "ok",
        message: `Minimum ON/OFF is ${protection.minOnSeconds} s. This rule runs ${on} s ON and ${off} s OFF.`,
      });
    }
  } else {
    const start = parseHmsString(draft.startTime);
    let end = parseHmsString(draft.endTime);
    if (draft.endTime === "24:00:00") end = 86400;
    if (start === end && draft.endTime !== "24:00:00") {
      checks.push({ id: "V4", severity: "block", message: "Start and end are the same. Choose different times." });
    }
    if (end < start) {
      checks.push({
        id: "V5",
        severity: "info",
        message: `Runs past midnight: starts ${formatHm(start)} and ends ${formatHm(end)} the next day. Belongs to the day it starts.`,
      });
    }
    if (draft.deviceKind === "lights") {
      const hours = photoperiodHours(start, end === 86400 ? 0 : end);
      const rounded = Math.round(hours * 10) / 10;
      if (hours > 20) {
        checks.push({ id: "V15", severity: "block", message: "Day length can't be over 20 h." });
      } else if (hours < 12 || hours > 18) {
        checks.push({
          id: "V14",
          severity: "strong",
          message: `Day length is ${rounded} h. Keep it between 14 and 16 h.`,
        });
      } else if (hours < 14 || hours > 16) {
        checks.push({
          id: "V13",
          severity: "warn",
          message: `Day length is ${rounded} h. 14–16 h is recommended for strawberries.`,
        });
      }
    }
  }

  const overlap = checkRuleOverlaps(draft, siblings);
  if (overlap.hasOverlap && overlap.overlappingRuleId) {
    checks.unshift({
      id: "V7",
      severity: "block",
      message: overlap.message,
      conflictingRuleId: overlap.overlappingRuleId,
      conflictingRuleName: overlap.overlappingRuleName,
    });
  } else if (args.serverConflictIds && args.serverConflictIds.length > 0) {
    const other = siblings.find((r) => args.serverConflictIds?.includes(r.id));
    checks.unshift({
      id: "V7",
      severity: "block",
      message: other
        ? `Overlaps ${other.name} ${formatHm(overlap.overlapStart ?? 0)}–${formatHm(overlap.overlapEnd ?? 0)}. Shorten one rule or turn one off.`
        : "Overlaps another rule on this device. Shorten one rule or turn one off.",
      conflictingRuleId: other?.id ?? args.serverConflictIds[0],
      conflictingRuleName: other?.name,
    });
  } else if (overlap.overlappingRuleName && !overlap.hasOverlap) {
    checks.push({
      id: "V9",
      severity: "ok",
      message: overlap.message.includes("meet")
        ? overlap.message
        : `No overlap with ${overlap.overlappingRuleName}.`,
    });
  }

  if (draft.deviceKind === "pump" && args.gardenSystem === "nft" && draft.mode === "Interval") {
    const gap = draft.offSeconds ?? 0;
    if (gap > 300) {
      checks.push({
        id: "V17",
        severity: "strong",
        message: `NFT off gap is ${formatDurationShort(gap)}. Roots can dry out; keep it under 2 min.`,
      });
    } else if (gap > 120) {
      checks.push({
        id: "V16",
        severity: "warn",
        message: `NFT off gap is ${formatDurationShort(gap)}. NFT roots have almost no water buffer; keep it under 2 min.`,
      });
    } else if (gap > 0) {
      checks.push({
        id: "nft-ok",
        severity: "ok",
        message: `NFT off gap is ${gap} s. Within the 2 min limit.`,
      });
    }
  }

  if (draft.deviceKind === "pump" && args.gardenSystem === "drip" && draft.mode === "Interval") {
    const spans = getRuleActiveSpans(draft);
    const active = spans.reduce((acc, s) => acc + (s.end - s.start), 0);
    const cycle = Math.max(1, (draft.onSeconds ?? 1) + (draft.offSeconds ?? 1));
    const events = Math.floor(active / cycle) + (active % cycle > 0 ? 1 : 0);
    const minEvents = args.stage === "fruiting" ? 4 : 2;
    if (events < minEvents) {
      checks.push({
        id: "V18",
        severity: "warn",
        message:
          args.stage === "fruiting"
            ? `Only ${events} events a day. Fruiting plants need at least 4.`
            : `Only ${events} events a day. Keep at least 2 events a day.`,
      });
    }
    checks.push({ id: "V21", severity: "hint", message: "Calibrate to about 33 mL per plant." });
  }

  if (draft.deviceKind === "fan" && draft.mode === "Interval") {
    const start = draft.windowStart ? parseHmsString(draft.windowStart) : 0;
    const night = !draft.windowStart || start >= 22 * 3600 || start < 6 * 3600;
    if (night && (draft.offSeconds ?? 0) > 1800) {
      checks.push({
        id: "V19",
        severity: "warn",
        message: `Night off gap is ${formatDurationShort(draft.offSeconds ?? 0)}. Keep it at 30 min or less so air keeps moving.`,
      });
    }
  }

  return checks;
}

export function hasBlockingCheck(checks: RuleCheck[]): boolean {
  return checks.some((c) => c.severity === "block");
}

export function lightsWindowHours(rule: TimerRuleDto): number {
  const start = parseHmsString(rule.startTime);
  let end = parseHmsString(rule.endTime);
  if (rule.endTime === "24:00:00") end = 0;
  return windowLengthSeconds(start, end) / 3600;
}

export function defaultProtectionFor(kind: DeviceKind): DeviceProtection {
  return {
    minOnSeconds: 5,
    minOffSeconds: 5,
    maxContinuousOnSeconds: kind === "pump" ? 900 : null,
  };
}
