import React, { useState } from "react";
import { hmsToSeconds, secondsToHms } from "../utils/timers";

interface HmsInputProps {
  label: string;
  valueSeconds: number;
  onChangeSeconds: (sec: number) => void;
  disabled?: boolean;
  showSuffix?: boolean;
  highlightSeconds?: boolean;
}

export const HmsInput: React.FC<HmsInputProps> = ({
  label,
  valueSeconds,
  onChangeSeconds,
  disabled = false,
  showSuffix = false,
  highlightSeconds = false,
}) => {
  const { hours, minutes, seconds } = secondsToHms(valueSeconds);
  const [focused, setFocused] = useState<"h" | "m" | "s" | null>(
    highlightSeconds ? "s" : null
  );

  const update = (field: "h" | "m" | "s", nextVal: number) => {
    const max = field === "h" ? 23 : 59;
    const clamped = Math.max(0, Math.min(max, Number.isNaN(nextVal) ? 0 : nextVal));
    const next = {
      hours: field === "h" ? clamped : hours,
      minutes: field === "m" ? clamped : minutes,
      seconds: field === "s" ? clamped : seconds,
    };
    onChangeSeconds(hmsToSeconds(next));
  };

  const handleKeyDown = (field: "h" | "m" | "s", e: React.KeyboardEvent<HTMLInputElement>) => {
    const current = field === "h" ? hours : field === "m" ? minutes : seconds;
    if (e.key === "ArrowUp") {
      e.preventDefault();
      update(field, current + 1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      update(field, current - 1);
    }
  };

  const handleWheel = (field: "h" | "m" | "s", e: React.WheelEvent<HTMLInputElement>) => {
    if (disabled) return;
    e.preventDefault();
    const current = field === "h" ? hours : field === "m" ? minutes : seconds;
    update(field, current + (e.deltaY < 0 ? 1 : -1));
  };

  const fieldStyle = (f: "h" | "m" | "s"): React.CSSProperties => ({
    width: 60,
    height: 40,
    borderRadius: 9,
    background: "#0D1117",
    border: focused === f ? "1.5px solid #2F9BFF" : "1px solid #232B36",
    borderTopColor: focused === f ? "#2F9BFF" : "#07090D",
    textAlign: "center",
    fontSize: 16,
    fontWeight: 600,
    color: "#F5F7FA",
    outline: "none",
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 13, color: "#9BA6B5", fontWeight: 500 }}>{label}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <input
          type="text"
          inputMode="numeric"
          className="num"
          aria-label={`${label} hours`}
          disabled={disabled}
          value={String(hours).padStart(2, "0")}
          onFocus={() => setFocused("h")}
          onBlur={() => setFocused(null)}
          onChange={(e) => update("h", parseInt(e.target.value.replace(/\D/g, ""), 10))}
          onKeyDown={(e) => handleKeyDown("h", e)}
          onWheel={(e) => handleWheel("h", e)}
          style={fieldStyle("h")}
        />
        <span style={{ color: "#7A8596", fontWeight: 600 }}>:</span>
        <input
          type="text"
          inputMode="numeric"
          className="num"
          aria-label={`${label} minutes`}
          disabled={disabled}
          value={String(minutes).padStart(2, "0")}
          onFocus={() => setFocused("m")}
          onBlur={() => setFocused(null)}
          onChange={(e) => update("m", parseInt(e.target.value.replace(/\D/g, ""), 10))}
          onKeyDown={(e) => handleKeyDown("m", e)}
          onWheel={(e) => handleWheel("m", e)}
          style={fieldStyle("m")}
        />
        <span style={{ color: "#7A8596", fontWeight: 600 }}>:</span>
        <input
          type="text"
          inputMode="numeric"
          className="num"
          aria-label={`${label} seconds`}
          disabled={disabled}
          value={String(seconds).padStart(2, "0")}
          onFocus={() => setFocused("s")}
          onBlur={() => setFocused(null)}
          onChange={(e) => update("s", parseInt(e.target.value.replace(/\D/g, ""), 10))}
          onKeyDown={(e) => handleKeyDown("s", e)}
          onWheel={(e) => handleWheel("s", e)}
          style={fieldStyle("s")}
        />
        {showSuffix && (
          <span style={{ fontSize: 12, color: "#7A8596", marginLeft: 3 }}>hh:mm:ss</span>
        )}
      </div>
    </div>
  );
};
