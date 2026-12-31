import React from "react";
import { useApp } from "../context/AppContext";
import { bannerCopy } from "../utils/connectionStatus";
import { formatClock } from "../utils/format";
import { AlertTriangleIcon } from "./Icons";

export const ConnectionBanner: React.FC<{
  onOpenDetails: () => void;
}> = ({ onOpenDetails }) => {
  const { bannerVisible, connectionStatus, lastConnectedAt, retryNow, retrying, setScreen, serverTimeZone } = useApp();
  if (!bannerVisible) return null;
  const copy = bannerCopy(connectionStatus, lastConnectedAt ? formatClock(lastConnectedAt, false, serverTimeZone) : null);
  if (!copy) return null;

  return (
    <div className="conn-banner" role="status" id="connection-banner">
      <AlertTriangleIcon size={18} color="#FF453A" />
      <div className="conn-banner-copy">
        <span className="conn-banner-title">{copy.title}</span>
        <span className="conn-banner-message"> — {copy.message}</span>
      </div>
      <div className="conn-banner-actions">
        {connectionStatus === "authRejected" ? (
          <button type="button" className="conn-banner-btn" onClick={() => setScreen("settings")}>
            Open Settings
          </button>
        ) : (
          <button
            type="button"
            className="conn-banner-btn"
            disabled={retrying}
            onClick={() => void retryNow()}
          >
            {retrying ? "Retrying…" : "Retry now"}
          </button>
        )}
        <button type="button" className="conn-banner-details" onClick={onOpenDetails}>
          Details
        </button>
      </div>
    </div>
  );
};
