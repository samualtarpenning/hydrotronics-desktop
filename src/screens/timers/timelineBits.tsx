import React from "react";
import { TimerPreviewSegment, TimerRuleDto } from "../../types/api";
import { formatHm, getRuleActiveSpans } from "../../utils/timers";

export const AXIS = [
  [0, "12 AM"],
  [3, "3 AM"],
  [6, "6 AM"],
  [9, "9 AM"],
  [12, "12 PM"],
  [15, "3 PM"],
  [18, "6 PM"],
  [21, "9 PM"],
  [24, "12 AM"],
] as const;

export function pct(seconds: number): number {
  return (seconds / 86400) * 100;
}

export const NightAndGrid: React.FC = () => (
  <>
    <div className="night" style={{ left: 0, width: `${pct(6 * 3600)}%` }} />
    <div className="night" style={{ left: `${pct(22 * 3600)}%`, right: 0 }} />
    {[3, 6, 9, 12, 15, 18, 21].map((h) => (
      <div key={h} className="grid" style={{ left: `${pct(h * 3600)}%` }} />
    ))}
  </>
);

function isNftBand(seg: TimerPreviewSegment): boolean {
  const on = seg.onSeconds ?? 0;
  const off = seg.offSeconds ?? 0;
  return seg.mode === "Interval" && on >= 300 && off > 0 && off <= 60;
}

export function renderSegment(
  seg: TimerPreviewSegment,
  opts: { dim?: boolean; ghost?: boolean; compact?: boolean; linked?: boolean }
): React.ReactNode {
  const left = pct(seg.startSecond);
  const width = Math.max(0.4, pct(seg.endSecond) - pct(seg.startSecond));
  const style = { left: `${left}%`, width: `${width}%` };

  if (seg.mode === "OverrideOn" || seg.mode === "OverrideOff" || seg.source === "override") {
    return (
      <div key={`${seg.startSecond}-${seg.endSecond}-man`} className="tm-man" style={style}>
        {!opts.compact ? seg.label ?? "" : ""}
      </div>
    );
  }

  if (opts.ghost) {
    if (isNftBand(seg) || (seg.endSecond - seg.startSecond >= 86000 && seg.mode === "Interval")) {
      return (
        <React.Fragment key={`g-${seg.startSecond}`}>
          <div className="tm-nft ghost" style={{ left: 0, right: 0 }} />
          {!opts.compact && (
            <div className="tm-nftlab">{seg.label ?? "Preset · 840 s on / 30 s off · all day"}</div>
          )}
        </React.Fragment>
      );
    }
    return <div key={`g-${seg.startSecond}`} className="tm-ghost-band" style={style} />;
  }

  if (isNftBand(seg)) {
    return (
      <React.Fragment key={`nft-${seg.ruleId}-${seg.startSecond}`}>
        <div className={`tm-nft${opts.dim ? " dim" : ""}`} style={{ left: `${left}%`, width: `${width}%`, opacity: opts.dim ? 0.5 : 1 }} />
        {!opts.compact && (
          <div className="tm-nftlab">
            {seg.ruleName ?? "Continuous film"} · {seg.onSeconds ?? 840} s on / {seg.offSeconds ?? 30} s off · all day
          </div>
        )}
      </React.Fragment>
    );
  }

  if (seg.mode === "Window") {
    const allDay = seg.startSecond === 0 && seg.endSecond >= 86400;
    const base =
      seg.label ??
      (allDay ? "ON all day" : `ON ${formatHm(seg.startSecond)} – ${formatHm(seg.endSecond)}`);
    const label = opts.linked && !base.includes("linked to Lights") ? `${base} · linked to Lights` : base;
    return (
      <div key={`w-${seg.ruleId}-${seg.startSecond}`} className={`tm-win${opts.dim ? " dim" : ""}`} style={style}>
        {!opts.compact ? label : ""}
      </div>
    );
  }

  const cycle = Math.max(60, (seg.onSeconds ?? 45) + (seg.offSeconds ?? 855));
  const ticks: number[] = [];
  for (let s = seg.startSecond; s < seg.endSecond && ticks.length < 160; s += cycle) ticks.push(s);
  return (
    <div key={`i-${seg.ruleId}-${seg.startSecond}`} className="tm-band" style={{ ...style, opacity: opts.dim ? 0.5 : 1 }}>
      {ticks.map((t) => (
        <span
          key={t}
          className="tm-tick"
          style={{ left: `${((t - seg.startSecond) / Math.max(1, seg.endSecond - seg.startSecond)) * 100}%` }}
        />
      ))}
    </div>
  );
}

export function ghostSegmentsFromRules(rules: TimerRuleDto[]): TimerPreviewSegment[] {
  const segs: TimerPreviewSegment[] = [];
  for (const rule of rules) {
    for (const span of getRuleActiveSpans(rule)) {
      segs.push({
        startSecond: span.start,
        endSecond: span.end,
        on: true,
        source: "rule",
        mode: rule.mode,
        ruleId: rule.id,
        ruleName: rule.name,
        onSeconds: rule.onSeconds ?? undefined,
        offSeconds: rule.offSeconds ?? undefined,
        label:
          rule.mode === "Interval" && (rule.offSeconds ?? 0) <= 60
            ? `Preset · ${rule.onSeconds} s on / ${rule.offSeconds} s off · all day`
            : undefined,
      });
    }
  }
  return segs;
}
