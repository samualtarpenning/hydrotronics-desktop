import React, { useEffect, useState } from "react";
import { HydroSpinner } from "./HydroSpinner";

export interface BusyButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  busy?: boolean;
  busyLabel: string;
  saved?: boolean;
  savedLabel?: string;
  spinnerSize?: number;
  tone?: "brand" | "white";
}

export const BusyButton: React.FC<BusyButtonProps> = ({
  busy = false,
  busyLabel,
  saved = false,
  savedLabel = "Saved",
  spinnerSize = 18,
  tone,
  children,
  disabled,
  className,
  onClick,
  ...rest
}) => {
  const [width, setWidth] = useState<number | undefined>(undefined);
  const ref = React.useRef<HTMLButtonElement | null>(null);
  const primary = Boolean(className?.split(/\s+/).includes("primary") || className?.split(/\s+/).includes("pri"));
  const spinnerTone = tone ?? (primary ? "white" : "brand");

  useEffect(() => {
    if (!busy && !saved && ref.current) {
      setWidth(ref.current.getBoundingClientRect().width);
    }
  }, [busy, saved, children]);

  return (
    <button
      {...rest}
      ref={ref}
      type={rest.type ?? "button"}
      className={`${className ?? ""}${busy ? " is-busy" : ""}${saved ? " is-saved" : ""}`.trim()}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      style={{ ...(rest.style ?? {}), ...(width && (busy || saved) ? { minWidth: width } : {}) }}
      onClick={(event) => {
        if (busy) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
    >
      {saved ? (
        <span className="busy-btn-label">
          <svg width={spinnerSize} height={spinnerSize} viewBox="0 0 24 24" fill="none" stroke="#3DDC84" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
          {savedLabel}
        </span>
      ) : busy ? (
        <span className="busy-btn-label">
          <HydroSpinner size={spinnerSize} tone={spinnerTone} />
          {busyLabel}
        </span>
      ) : (
        children
      )}
    </button>
  );
};
