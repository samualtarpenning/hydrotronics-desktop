import React, { useEffect, useRef } from "react";
import { UpdateTargetDto } from "../types/api";
import {
  displayCurrentUpdateVersion,
  formatUpdateSize,
  formatUpdateVersion,
  friendlySystemName,
  safetyNotesForTargets,
  sortInstallOrder,
  targetKind,
} from "../utils/updates";
import { ShieldCheckIcon } from "./Icons";

export const UpdateConfirmSheet: React.FC<{
  targets: UpdateTargetDto[];
  universalServerVersion?: string | null;
  waitForPumps: boolean;
  lightsOn: boolean;
  avoidWhileLightsOn: boolean;
  onWaitForPumps: (value: boolean) => void;
  onCancel: () => void;
  onConfirm: (force: boolean) => void;
}> = ({
  targets,
  universalServerVersion,
  waitForPumps,
  lightsOn,
  avoidWhileLightsOn,
  onWaitForPumps,
  onCancel,
  onConfirm,
}) => {
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const ordered = sortInstallOrder(targets.map((t) => t.target))
    .map((id) => targets.find((t) => t.target === id)!)
    .filter(Boolean);
  const notes = safetyNotesForTargets(ordered.map((t) => t.target));
  const title = ordered.length === 1 ? `Update ${friendlySystemName(ordered[0].target)}?` : `Update ${ordered.length} systems?`;

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="upd-sheet-scrim" onClick={onCancel}>
      <div
        className="upd-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="upd-confirm-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="upd-confirm-title">{title}</h2>
        <ol>
          {ordered.map((item) => {
            const last = targetKind(item.target) === "server" ? " · last" : "";
            const size = formatUpdateSize(item.sizeBytes);
            const offline = !item.online ? " · Offline · will update when it reconnects" : "";
            return (
              <li key={item.target}>
                {friendlySystemName(item.target)} — {displayCurrentUpdateVersion(universalServerVersion, item.currentVersion)} →{" "}
                {formatUpdateVersion(item.availableVersion)}
                {size ? ` · ${size}` : ""}
                {last}
                {offline}
              </li>
            );
          })}
        </ol>
        {notes.map((note) => (
          <div className="upd-sheet-note" key={note}>
            <ShieldCheckIcon size={14} color="#9BA6B5" />
            <span>{note}</span>
          </div>
        ))}
        <label className="upd-sheet-note">
          <input
            type="checkbox"
            checked={waitForPumps}
            onChange={(event) => onWaitForPumps(event.target.checked)}
          />
          <span>
            Wait until pumps finish their current cycle
            <div className="upd-sd">Starts the update when the pumps are idle.</div>
          </span>
        </label>
        {lightsOn && avoidWhileLightsOn && (
          <div className="upd-sheet-note">Lights are on. Choose Install anyway to start now.</div>
        )}
        <button type="button" className="upd-anyway" onClick={() => onConfirm(true)}>
          Install anyway
        </button>
        <div className="upd-sheet-actions">
          <button ref={cancelRef} type="button" className="upd-btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="upd-btn primary" onClick={() => onConfirm(!waitForPumps)}>
            {ordered.length === 1 ? `Update ${friendlySystemName(ordered[0].target)}` : `Update ${ordered.length} systems`}
          </button>
        </div>
      </div>
    </div>
  );
};
