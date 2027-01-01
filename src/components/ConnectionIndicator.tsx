import React, { useEffect, useRef, useState } from "react";
import { useApp, useClock } from "../context/AppContext";
import {
  connectionExplanation,
  connectionPresentation,
} from "../utils/connectionStatus";
import { friendlyErrorReasonWord } from "../utils/friendlyError";
import { formatClock, formatRelativeAge } from "../utils/format";
import { ConnectionGlyph } from "./ConnectionGlyph";
import { ChevronDownIcon, CloseIcon, RefreshIcon } from "./Icons";

function lastKnownLabel(at: Date | null, timeZone?: string): string | null {
  return at ? formatClock(at, false, timeZone) : null;
}

export const ConnectionIndicator: React.FC = () => {
  const {
    connectionStatus,
    lastConnectedAt,
    lastUpdateAt,
    lastHttpStatus,
    lastHttpFailureKind,
    lastHttpFailureAt,
    latencyMs,
    retryAttempts,
    nextRetryAt,
    retrying,
    retryNow,
    setScreen,
    serverTimeZone,
    demoPopoverOpen,
    demoDetailsOpen,
  } = useApp();

  const { serverClock } = useClock();
  const presentation = connectionPresentation(connectionStatus);
  const [open, setOpen] = useState(demoPopoverOpen);
  const [detailsOpen, setDetailsOpen] = useState(demoDetailsOpen);
  const pillRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) pillRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const node = popoverRef.current;
    node?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close(true);
        return;
      }
      if (e.key !== "Tab" || !node) return;
      const focusable = Array.from(
        node.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusable.length === 0) {
        e.preventDefault();
        node.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    const onPointer = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target) || pillRef.current?.contains(target)) return;
      close(false);
    };

    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  const knownAt = connectionStatus === "connected" ? lastUpdateAt : lastConnectedAt;
  const explanation = connectionExplanation(connectionStatus, lastKnownLabel(lastConnectedAt, serverTimeZone));
  const lastMetaLabel = connectionStatus === "connected" ? "Last update" : "Last connected";
  const lastMetaValue = knownAt
    ? `${formatClock(knownAt, false, serverTimeZone)} · ${formatRelativeAge(knownAt, serverClock)}`
    : "—";
  const latencyValue =
    connectionStatus === "connected" && Number.isFinite(latencyMs) ? `${Math.round(latencyMs)} ms` : "—";

  const detailCode =
    lastHttpStatus != null
      ? `HTTP ${lastHttpStatus}`
      : lastHttpFailureKind === "timeout"
        ? "Timed out"
        : lastHttpFailureKind === "network"
          ? "Network error"
          : connectionStatus === "connected"
            ? "OK"
            : "Network error";
  const detailTime = lastHttpFailureAt ?? lastConnectedAt ?? serverClock;
  const detailReason = detailCode === "OK" ? "ok" : friendlyErrorReasonWord(detailCode);
  const retryLine =
    retryAttempts > 0
      ? `${retryAttempts} automatic ${retryAttempts === 1 ? "retry" : "retries"} failed${
          nextRetryAt
            ? ` · next retry in ${Math.max(0, Math.round((nextRetryAt.getTime() - Date.now()) / 1000))} s`
            : ""
        }`
      : "Waiting for the next automatic retry";

  const primaryLabel =
    connectionStatus === "connected" ? (retrying ? "Refreshing…" : "Refresh now") : retrying ? "Retrying…" : "Retry now";

  return (
    <div className="conn-indicator">
      <button
        ref={pillRef}
        type="button"
        className={`conn-pill tone-${presentation.tone}${open ? " open" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Connection: ${presentation.pillLabel}. Show details.`}
        onClick={() => setOpen((v) => !v)}
      >
        {connectionStatus === "connected" ? (
          <span className="conn-live-dot" aria-hidden="true" />
        ) : (
          <ConnectionGlyph presentation={presentation} size={16} spinning />
        )}
        <span className="conn-pill-label" style={{ color: presentation.labelColor }}>
          {presentation.pillLabel}
        </span>
        <span className={`conn-pill-chevron${open ? " open" : ""}`}>
          <ChevronDownIcon size={12} color={presentation.tone === "ok" ? "#7A8596" : "#9BA6B5"} />
        </span>
      </button>

      {open && (
        <div
          ref={popoverRef}
          className="conn-popover"
          role="dialog"
          aria-label="Connection status"
          tabIndex={-1}
        >
          <div className="conn-popover-arrow" />
          <div className="conn-popover-head">
            <div className={`conn-popover-tile tone-${presentation.tone}`}>
              <ConnectionGlyph presentation={presentation} size={17} spinning />
            </div>
            <div className="conn-popover-title">
              {presentation.popoverTitle}
            </div>
            <button
              type="button"
              className="conn-popover-close"
              aria-label="Close connection details"
              onClick={() => close(true)}
            >
              <CloseIcon size={14} color="#9BA6B5" />
            </button>
          </div>
          <p className="conn-popover-copy">{explanation}</p>
          <div className="conn-popover-meta">
            <div>
              <div className="conn-meta-key">{lastMetaLabel}</div>
              <div className="conn-meta-value num">{lastMetaValue}</div>
            </div>
            <div>
              <div className="conn-meta-key">Latency</div>
              <div className="conn-meta-value num">{latencyValue}</div>
            </div>
          </div>
          <div className="conn-popover-actions">
            <button
              type="button"
              className="conn-retry-btn"
              disabled={retrying}
              onClick={() => void retryNow()}
            >
              <span className={retrying ? "conn-glyph-spin" : undefined}>
                <RefreshIcon size={14} color="#FFFFFF" />
              </span>
              {primaryLabel}
            </button>
            {connectionStatus === "authRejected" && (
              <button
                type="button"
                className="conn-settings-btn"
                onClick={() => {
                  setScreen("settings");
                  close(false);
                }}
              >
                Open Settings
              </button>
            )}
            <button
              type="button"
              className="conn-details-toggle"
              onClick={() => setDetailsOpen((v) => !v)}
            >
              Details ›
            </button>
          </div>
          {detailsOpen && (
            <div className="conn-details-block">
              <div>
                {detailCode} · {detailReason} · {formatClock(detailTime, false, serverTimeZone)}
              </div>
              {connectionStatus !== "connected" && <div>{retryLine}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
