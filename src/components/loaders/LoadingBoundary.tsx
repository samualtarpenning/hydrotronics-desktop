import React, { useEffect, useRef, useState } from "react";
import { HydroLoaderCard } from "./HydroLoaderCard";
import { LOADER_DELAY_MS, LOADER_MIN_VISIBLE_MS } from "../../utils/loaderLabel";

export type LoadState = "loading" | "error" | "empty" | "ready";

export interface LoadingBoundaryProps {
  state: LoadState;
  skeleton: React.ReactNode;
  label?: string;
  error?: React.ReactNode;
  empty?: React.ReactNode;
  children: React.ReactNode;
  delayMs?: number;
  minVisibleMs?: number;
  overlay?: boolean;
}

export const LoadingBoundary: React.FC<LoadingBoundaryProps> = ({
  state,
  skeleton,
  label = "Loading report…",
  error,
  empty,
  children,
  delayMs = LOADER_DELAY_MS,
  minVisibleMs = LOADER_MIN_VISIBLE_MS,
  overlay = true,
}) => {
  const [showLoader, setShowLoader] = useState(false);
  const shownAt = useRef<number | null>(null);
  const hideTimer = useRef<number>(0);

  useEffect(() => {
    window.clearTimeout(hideTimer.current);
    if (state === "loading") {
      if (showLoader) return;
      const id = window.setTimeout(() => {
        shownAt.current = Date.now();
        setShowLoader(true);
      }, delayMs);
      return () => window.clearTimeout(id);
    }

    if (!showLoader) return;
    const elapsed = shownAt.current == null ? minVisibleMs : Date.now() - shownAt.current;
    const wait = Math.max(0, minVisibleMs - elapsed);
    hideTimer.current = window.setTimeout(() => {
      shownAt.current = null;
      setShowLoader(false);
    }, wait);
    return () => window.clearTimeout(hideTimer.current);
  }, [state, delayMs, minVisibleMs, showLoader]);

  if (state === "error") {
    return <>{error ?? children}</>;
  }
  if (state === "empty") {
    return <>{empty ?? children}</>;
  }
  if (state === "ready" && !showLoader) {
    return <div className="lb-ready">{children}</div>;
  }
  return (
    <div className={`lb-loading${overlay ? " has-overlay" : ""}`} aria-busy="true">
      {skeleton}
      {overlay && showLoader && <HydroLoaderCard label={label} />}
    </div>
  );
};
