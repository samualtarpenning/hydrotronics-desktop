import React, { useState } from "react";
import { FriendlyError } from "../utils/friendlyError";
import { formatClock } from "../utils/format";
import { AlertCircleIcon, ChevronRightIcon, CloseIcon, RefreshIcon } from "./Icons";

export const CommandErrorRow: React.FC<{
  error: FriendlyError;
  defaultExpanded?: boolean;
  onRetry?: () => void;
  onDismiss: () => void;
  onOpenSettings?: () => void;
}> = ({ error, defaultExpanded = false, onRetry, onDismiss, onOpenSettings }) => {
  const [expanded, setExpanded] = useState(defaultExpanded);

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
            <span>· {formatClock(error.at)}</span>
          </div>
        )}
      </div>
      <div className="cmd-error-actions">
        {error.kind === "auth" ? (
          <button type="button" className="cmd-error-settings" onClick={onOpenSettings}>
            Open Settings
          </button>
        ) : error.canRetry && onRetry ? (
          <button type="button" className="cmd-error-retry" onClick={onRetry}>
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
