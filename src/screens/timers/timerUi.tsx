import React from "react";
import { DeviceKind } from "../../types/api";
import { ExhaustIcon, FanIcon, LightsIcon, PumpIcon } from "../../components/Icons";

export const DEVICE_ORDER: { kind: DeviceKind; label: string; icon: React.FC<{ size?: number; color?: string }>; color: string }[] = [
  { kind: "lights", label: "Lights", icon: LightsIcon, color: "#4DA3FF" },
  { kind: "pump", label: "Pumps", icon: PumpIcon, color: "#22B8CF" },
  { kind: "fan", label: "Fans", icon: FanIcon, color: "#7C8CFF" },
  { kind: "exhaust", label: "Exhaust", icon: ExhaustIcon, color: "#38D9A9" },
];

export const DEVICE_LABEL: Record<DeviceKind, string> = {
  lights: "Lights",
  pump: "Pumps",
  fan: "Fans",
  exhaust: "Exhaust",
};

export const DEVICE_COLOR: Record<DeviceKind, string> = {
  lights: "#4DA3FF",
  pump: "#22B8CF",
  fan: "#7C8CFF",
  exhaust: "#38D9A9",
};

export function pct(seconds: number): number {
  return (seconds / 86400) * 100;
}

export const TrackBackdrop: React.FC = () => (
  <>
    <div className="tm3-night" style={{ left: 0, width: `${pct(6 * 3600)}%` }} />
    <div className="tm3-night r" style={{ left: `${pct(22 * 3600)}%`, right: 0 }} />
    {[3, 6, 9, 12, 15, 18, 21].map((h) => (
      <div key={h} className="tm3-gl" style={{ left: `${pct(h * 3600)}%` }} />
    ))}
  </>
);

export function deviceMeta(kind: DeviceKind) {
  return DEVICE_ORDER.find((d) => d.kind === kind) ?? DEVICE_ORDER[0];
}
