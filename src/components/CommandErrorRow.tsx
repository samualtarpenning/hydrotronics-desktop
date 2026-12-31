import React, { useState } from "react";
import { useApp } from "../context/AppContext";
import { FriendlyError, isStackedCommandError } from "../utils/friendlyError";
import { formatClock } from "../utils/format";
import { AlertCircleIcon, ChevronRightIcon, CloseIcon, RefreshIcon } from "./Icons";

export const CommandErrorRow: React.FC<{
  error: FriendlyError;
  defaultExpanded?: boolean;
  retryDisabled?: boolean;
  onRetry?: () => void;
  onDismiss: () => void;
  onOpenSettings?: () => void;
}> = ({
  error,
  defaultExpanded = false,
  retryDisabled = false,
  onRetry,
  onDismiss,
  onOpenSettings,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const { serverTimeZone } = useApp();
  const stacked = isStackedCommandError(error.kind);
  const showRetry = error.kind !== "auth" && error.canRetry && onRetry;

  if (stacked) {
    return (
      <div className="cmd-error-row stacked" role="alert">
        <AlertCircleIcon size={16} color="#FF453A" />
        <div className="cmd-error-copy">
          <div className="cmd-error-message">{error.message}</div>
          <div className="cmd-error-details stacked-details">
            <button
              type="button"
              className="cmd-error-details-toggle"
              onClick={() => setExpanded((v) => !v)}
            >
              Details
            </button>
            {expanded && (
              <>
                <span className="cmd-error-code">{error.code}</span>
                <span>· {formatClock(error.at, false, serverTimeZone)}</span>
              </>
            )}
            <span className="cmd-error-stacked-spacer" />
            {showRetry && (
              <button
                type="button"
                className="cmd-error-retry"
                onClick={onRetry}
                disabled={retryDisabled}
                aria-disabled={retryDisabled || undefined}
              >
                <RefreshIcon size={12} />
                Retry
              </button>
            )}
          </div>
        </div>
        <button type="button" className="cmd-error-dismiss" aria-label="Dismiss error" onClick={onDismiss}>
          <CloseIcon size={12} color="#C9A5A2" />
        </button>
      </div>
    );
  }

  return (
    <div className="cmd-error-row" role="alert">
      <AlertCircleIcon size={16} color="#FF453A" />
      <div className="cmd-error-copy">
        <div className="cmd-error-message">{error.message}</div>
        <button
          type="button"
          className="cmd-error-details-toggle"
          onClick={() => setExpanded((v) => !v)}
        >
          <span className={`cmd-error-chevron${expanded ? " open" : ""}`}>
            <ChevronRightIcon size={12} color="#C9A5A2" />
          </span>
          Details
        </button>
        {expanded && (
          <div className="cmd-error-details">
            <span className="cmd-error-code">{error.code}</span>
            <span>· {formatClock(error.at, false, serverTimeZone)}</span>
          </div>
        )}
      </div>
      <div className="cmd-error-actions">
        {error.kind === "auth" ? (
          <button type="button" className="cmd-error-settings" onClick={onOpenSettings}>
            Open Settings
          </button>
        ) : showRetry ? (
          <button type="button" className="cmd-error-retry" onClick={onRetry} disabled={retryDisabled}>
            <RefreshIcon size={12} />
            Retry
          </button>
        ) : null}
        <button type="button" className="cmd-error-dismiss" aria-label="Dismiss error" onClick={onDismiss}>
          <CloseIcon size={12} color="#C9A5A2" />
        </button>
      </div>
    </div>
  );
};
