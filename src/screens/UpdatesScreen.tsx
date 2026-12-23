import React, { useMemo, useState } from "react";
import { useApp } from "../context/AppContext";
import { UpdateConfirmSheet } from "../components/UpdateConfirmSheet";
import { UpdateSettingsPanel } from "../components/UpdateSettingsPanel";
import { UpdateStages } from "../components/UpdateStages";
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  ArrowRightIcon,
  CameraOutlineIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ClockIcon,
  DesktopAppIcon,
  KioskIcon,
  PowerIcon,
  RefreshIcon,
  RelayBoardIcon,
  SensorIcon,
  ServerIcon,
  TimersIcon,
  UpdateIcon,
  WifiIcon,
} from "../components/Icons";
import { toFriendlyUpdateError } from "../utils/friendlyError";
import {
  availableUpdateCount,
  currentJobTarget,
  displayCurrentUpdateVersion,
  formatReleaseDate,
  formatUpdateClock,
  formatUpdateSize,
  formatUpdateVersion,
  friendlySystemName,
  isCommitSha,
  isDesktopTarget,
  isInstallableUpdate,
  isLegacyHealthCheckStage,
  isTerminalStage,
  isUnsupportedTarget,
  jobIsRunning,
  overallJobProgress,
  parseReleaseNotes,
  serverInstallableTargets,
  sortInstallOrder,
  stageChipLabel,
  targetKind,
  updatesCenterTargets,
} from "../utils/updates";
import { UpdateJobTargetDto, UpdateTargetDto } from "../types/api";

function TargetIcon({ target, size = 20 }: { target: string; size?: number }) {
  const kind = targetKind(target);
  if (kind === "server") return <ServerIcon size={size} />;
  if (kind === "timers") return <TimersIcon size={size} />;
  if (kind === "kiosk") return <KioskIcon size={size} />;
  if (kind === "camera") return <CameraOutlineIcon size={size} />;
  if (kind === "relay") return <RelayBoardIcon size={size} />;
  if (kind === "sensor") return <SensorIcon size={size} />;
  return <DesktopAppIcon size={size} />;
}

function versionClass(version: string | null): string {
  return isCommitSha(version) ? "mono" : "";
}

export const UpdatesScreen: React.FC = () => {
  const {
    updatesUnavailable,
    updateInventory,
    updateJob,
    updateSettings,
    updateChecking,
    updateSettingsSaved,
    updateSettingsError,
    desktopUpdate,
    demoMode,
    demoUpdatesShot,
    serverClock,
    systemTime,
    actuators,
    focusUpdateTarget,
    checkForUpdates,
    startUpdates,
    cancelUpdates,
    retryUpdate,
    skipUpdate,
    saveUpdateSettings,
    restartDesktopApp,
    laterDesktopApp,
    installAnyway,
    universalServerVersion,
  } = useApp();

  const [expanded, setExpanded] = useState<string | null>(
    demoMode && demoUpdatesShot === "available" ? "server-api" : null
  );
  const [upToDateOpen, setUpToDateOpen] = useState(!(demoMode && demoUpdatesShot === "result"));
  const [confirmTargets, setConfirmTargets] = useState<UpdateTargetDto[] | null>(null);
  const [waitForPumps, setWaitForPumps] = useState(true);
  const [announce, setAnnounce] = useState("");

  const lightsOn = actuators.some((item) => String(item.kind).toLowerCase().includes("light") && item.on);
  const running = jobIsRunning(updateJob);
  const dense = Boolean(updateJob && !running);
  const desktopReady = desktopUpdate.state === "ready";

  const available = useMemo(
    () => updatesCenterTargets(updateInventory?.targets).filter((item) => isInstallableUpdate(item)),
    [updateInventory]
  );
  const jobTargetIds = useMemo(
    () => new Set(updatesCenterTargets(updateJob?.targets).map((item) => item.target)),
    [updateJob]
  );
  const upToDate = useMemo(
    () =>
      updatesCenterTargets(updateInventory?.targets).filter((item) => {
        if (jobTargetIds.has(item.target)) return false;
        if (desktopReady && isDesktopTarget(item.target)) return false;
        if (isUnsupportedTarget(item)) return true;
        return !isInstallableUpdate(item);
      }),
    [updateInventory, jobTargetIds, desktopReady]
  );
  const visibleInventoryCount = updatesCenterTargets(updateInventory?.targets).length;
  const currentVersionLabel = (fallback?: string | null) =>
    displayCurrentUpdateVersion(universalServerVersion, fallback);
  const count = availableUpdateCount(updateInventory, desktopReady);
  const serverCount = serverInstallableTargets(updateInventory).length;

  if (updatesUnavailable) {
    return (
      <div className="updates-page">
        <section className="upd-empty">
          <h2>Updates aren't available on this server yet</h2>
          <p>This desktop app can install updates once the server supports them. You can keep using the rest of the app.</p>
        </section>
      </div>
    );
  }

  const zone = systemTime?.timezone ?? "America/Chicago";
  const lastChecked = updateInventory?.lastCheckedUtc
    ? formatUpdateClock(updateInventory.lastCheckedUtc, zone)
    : null;

  const jobTargets = updatesCenterTargets(updateJob?.targets);
  const doneCount = jobTargets.filter((item) => item.stage === "done").length;
  const failed = jobTargets.filter((item) => item.stage === "failed" || item.stage === "rolled-back");
  const current = currentJobTarget(updateJob);
  const serverRestarting =
    current &&
    targetKind(current.target) === "server" &&
    (current.stage === "restarting" || isLegacyHealthCheckStage(current.stage));

  let heroTitle = "Check for updates";
  let heroSub = "Not checked yet";
  if (updateChecking) {
    heroTitle = count > 0 ? `${count} update${count === 1 ? "" : "s"} available` : "Check for updates";
    heroSub = "Checking…";
  } else if (running && updateJob) {
    heroTitle = `Updating ${jobTargets.length} system${jobTargets.length === 1 ? "" : "s"} · ${doneCount} of ${jobTargets.length} done`;
    heroSub = serverRestarting
      ? "The server is restarting — this usually takes about a minute. We'll reconnect automatically."
      : current
        ? `${friendlySystemName(current.target)} · ${stageChipLabel(current.stage, current.percent)} · You can keep using the app`
        : "You can keep using the app";
  } else if (updateJob && !running) {
    if (failed.length > 0) {
      heroTitle = `${doneCount} of ${jobTargets.length} system${jobTargets.length === 1 ? "" : "s"} updated · ${failed.length} needs attention`;
      heroSub = [
        updateJob.finishedUtc ? `Finished ${formatUpdateClock(updateJob.finishedUtc, zone)}` : null,
        failed[0] ? `${friendlySystemName(failed[0].target)} rolled back to ${formatUpdateVersion(failed[0].rolledBackTo || failed[0].fromVersion)}` : null,
        desktopReady ? "Desktop app restarts to finish" : null,
      ]
        .filter(Boolean)
        .join(" · ");
    } else {
      heroTitle = `All ${doneCount} system${doneCount === 1 ? "" : "s"} updated`;
      heroSub = updateJob.finishedUtc ? `Finished ${formatUpdateClock(updateJob.finishedUtc, zone)}` : "Updates finished";
    }
  } else if (!updateInventory?.lastCheckedUtc) {
    heroTitle = "Check for updates";
    heroSub = "Not checked yet";
  } else if (count === 0) {
    heroTitle = "Everything is up to date";
    heroSub = `Last checked ${lastChecked} · ${visibleInventoryCount} system${visibleInventoryCount === 1 ? "" : "s"}`;
  } else {
    heroTitle = `${count} update${count === 1 ? "" : "s"} available`;
    heroSub = `Last checked ${lastChecked} · Delivered over local Wi-Fi`;
  }

  const openConfirm = (targets: UpdateTargetDto[]) => {
    setConfirmTargets(targets);
    setWaitForPumps(updateSettings.busyPolicy !== "proceed");
  };

  const renderAvailable = (item: UpdateTargetDto) => {
    const notes = parseReleaseNotes(item.releaseNotes);
    const open = expanded === item.target;
    const size = formatUpdateSize(item.sizeBytes);
    return (
      <article
        key={item.target}
        id={`upd-${targetKind(item.target)}`}
        className="upd-card"
        aria-labelledby={`n-${item.target}`}
      >
        <div className="upd-row">
          <span className="upd-tile avail">
            <TargetIcon target={item.target} />
          </span>
          <div className="upd-meta">
            <div className="upd-name-row">
              <span className="upd-name" id={`n-${item.target}`}>
                {friendlySystemName(item.target, item.displayName)}
              </span>
              <span className={`upd-online${item.online ? "" : " off"}`}>
                <i />
                {item.online ? "Online" : "Offline"}
              </span>
            </div>
            <div className="upd-ver-row">
              <span className={`cur ${versionClass(universalServerVersion)}`}>{currentVersionLabel(item.currentVersion)}</span>
              <ArrowRightIcon />
              <span className={`new ${versionClass(item.availableVersion)}`}>{formatUpdateVersion(item.availableVersion)}</span>
              {size && (
                <>
                  <span className="sep">·</span>
                  <span>{size}</span>
                </>
              )}
              <span className="upd-tag">
                <PowerIcon size={11} />
                {isDesktopTarget(item.target) ? "Restarts app" : "Restarts device"}
              </span>
            </div>
          </div>
          <div className="upd-actions">
            <button
              type="button"
              className={`upd-whats${open ? " open" : ""}`}
              aria-expanded={open}
              aria-controls={`wn-${item.target}`}
              onClick={() => setExpanded(open ? null : item.target)}
            >
              What's new
              <ChevronDownIcon size={13} />
            </button>
            <button
              type="button"
              className="upd-btn sm"
              disabled={running}
              aria-label={`Update ${friendlySystemName(item.target)} to ${formatUpdateVersion(item.availableVersion)}`}
              onClick={() => openConfirm([item])}
            >
              Update
            </button>
          </div>
        </div>
        {open && (
          <div className="upd-notes" id={`wn-${item.target}`}>
            <div className="nh">
              What's new in {formatUpdateVersion(item.availableVersion)}
              {item.releasedUtc && <span className="d">· {formatReleaseDate(item.releasedUtc, zone)}</span>}
            </div>
            {notes.length > 0 ? (
              <ul>
                {notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            ) : (
              <div className="upd-sd">No release notes for this version.</div>
            )}
          </div>
        )}
      </article>
    );
  };

  const renderJobRow = (row: UpdateJobTargetDto, index: number, total: number) => {
    const inv = updateInventory?.targets.find((item) => item.target === row.target);
    const size = formatUpdateSize(inv?.sizeBytes ?? null);
    const active = !isTerminalStage(row.stage) && row.stage !== "queued";
    const failedRow = row.stage === "failed" || row.stage === "rolled-back";
    const last = targetKind(row.target) === "server" && row.stage === "queued";
    return (
      <article
        key={row.target}
        className={`upd-card${active ? " active" : ""}${failedRow ? " failed" : ""}`}
        aria-labelledby={`n-${row.target}`}
        aria-busy={active ? true : undefined}
      >
        <div className="upd-row">
          <span className={`upd-tile${row.stage !== "done" ? " avail" : ""}`}>
            <TargetIcon target={row.target} />
          </span>
          <div className="upd-meta">
            <div className="upd-name-row">
              <span className="upd-name" id={`n-${row.target}`}>
                {friendlySystemName(row.target, inv?.displayName)}
              </span>
              <span className={`upd-online${inv?.online === false ? " off" : ""}`}>
                <i />
                {inv?.online === false ? "Offline" : "Online"}
              </span>
              {active && (
                <span className="upd-online">
                  · Step {index + 1} of {total}
                </span>
              )}
            </div>
            <div className="upd-ver-row">
              {row.stage === "done" ? (
                <>
                  <span className="cur">{formatUpdateVersion(row.toVersion)}</span>
                  <span className="sep">·</span>
                  <span>
                    Updated from {formatUpdateVersion(row.fromVersion)}
                    {row.finishedUtc ? ` · ${formatUpdateClock(row.finishedUtc, zone)}` : ""}
                  </span>
                </>
              ) : failedRow ? (
                <>
                  <span className="cur">{currentVersionLabel(row.fromVersion)}</span>
                  <span className="sep">·</span>
                  <span>
                    Update to {formatUpdateVersion(row.toVersion)} didn't finish
                    {row.finishedUtc ? ` · ${formatUpdateClock(row.finishedUtc, zone)}` : ""}
                  </span>
                </>
              ) : (
                <>
                  <span className="cur">{currentVersionLabel(row.fromVersion)}</span>
                  <ArrowRightIcon />
                  <span className="new">{formatUpdateVersion(row.toVersion)}</span>
                  {size && (
                    <>
                      <span className="sep">·</span>
                      <span>{size}</span>
                    </>
                  )}
                  <span className="upd-tag">
                    <PowerIcon size={11} />
                    Restarts device
                  </span>
                </>
              )}
            </div>
            {active && (row.stage === "downloading" || row.stage === "installing" || row.stage === "pushing") && row.percent != null && (
              <div
                className="upd-rprog"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(row.percent)}
                aria-label={`${friendlySystemName(row.target)} ${stageChipLabel(row.stage, row.percent)}`}
              >
                <i style={{ width: `${row.percent}%` }} />
              </div>
            )}
          </div>
          <div className="upd-actions">
            {row.stage === "done" && (
              <span className="upd-chip done">
                <CheckCircleIcon size={12} />
                Done
              </span>
            )}
            {row.stage === "queued" && (
              <span className="upd-chip queued">
                <ClockIcon size={12} />
                Queued{last ? " · last" : ""}
              </span>
            )}
            {active && row.stage === "waiting-safe-state" && (
              <span className="upd-chip wait">Waiting for pumps to finish</span>
            )}
            {active && row.stage !== "waiting-safe-state" && (
              <span className="upd-chip run">
                <span className="upd-spin" />
                {stageChipLabel(row.stage, row.percent)}
              </span>
            )}
            {failedRow && (
              <span className="upd-chip fail">
                <RefreshIcon size={12} />
                {row.stage === "rolled-back" ? "Rolled back" : "Failed"}
              </span>
            )}
            {row.stage === "skipped" && <span className="upd-chip queued">Skipped</span>}
          </div>
        </div>
        {active && <UpdateStages stage={row.stage} percent={row.percent} />}
        {active && row.stage === "waiting-safe-state" && (
          <div className="upd-notice-wrap">
            <button type="button" className="upd-anyway" onClick={() => void installAnyway()}>
              Install anyway
            </button>
          </div>
        )}
        {failedRow && (
          <div className="upd-err">
            <div className="cmd-error-row" role="alert">
              <AlertCircleIcon size={16} color="#FF453A" />
              <div className="cmd-error-copy">
                <div className="cmd-error-message">
                  {toFriendlyUpdateError(row.errorCode || "UPD_INSTALL_FAILED", {
                    system: friendlySystemName(row.target),
                    version: row.rolledBackTo || row.fromVersion,
                  })}
                </div>
                <div className="cmd-error-details">
                  <span className="cmd-error-code">{row.errorCode || "UPD_INSTALL_FAILED"}</span>
                  {row.finishedUtc && <span>· {formatUpdateClock(row.finishedUtc, zone)}</span>}
                </div>
              </div>
              <div className="cmd-error-actions">
                <button type="button" className="cmd-error-retry" onClick={() => void retryUpdate(row.target)}>
                  <RefreshIcon size={12} />
                  Retry
                </button>
                {row.errorCode !== "UPD_ROLLBACK_FAILED" && (
                  <button type="button" className="upd-skip" onClick={() => skipUpdate(row.target)}>
                    Skip
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </article>
    );
  };

  const showJob = Boolean(updateJob);
  const listAvailable = !showJob;

  return (
    <div className={`updates-page${dense ? " dense" : ""}`}>
      <div className="upd-live" aria-live="polite">
        {announce}
      </div>
      <section className="upd-hero" aria-labelledby="hero-h">
        <div className={`upd-hero-tile${count === 0 && !running ? " ok" : ""}${failed.length > 0 && !running ? " warn" : ""}`}>
          {running ? <span className="upd-spin" /> : failed.length > 0 && !running ? <AlertTriangleIcon size={24} /> : count === 0 ? <CheckCircleIcon size={24} /> : <UpdateIcon size={24} />}
        </div>
        <div className="upd-hero-copy">
          <h2 id="hero-h">{heroTitle}</h2>
          <div className="upd-hero-sub">
            {!running && !updateJob && count > 0 && updateInventory?.lastCheckedUtc ? (
              <>
                <span>Last checked {lastChecked}</span>
                <span className="sep">·</span>
                <WifiIcon size={14} color="#7A8596" />
                <span>Delivered over local Wi-Fi</span>
              </>
            ) : (
              <span>{heroSub}</span>
            )}
          </div>
        </div>
        <div className="upd-hero-actions">
          {running ? (
            <>
              <button type="button" className="upd-btn" disabled={Boolean(serverRestarting)} onClick={() => void cancelUpdates()}>
                Stop after this system
              </button>
              <button type="button" className="upd-btn dis" disabled>
                Update all ({serverCount || jobTargets.length})
              </button>
            </>
          ) : (
            <>
              <button type="button" className="upd-btn" onClick={() => void checkForUpdates()}>
                <RefreshIcon size={14} />
                Check now
              </button>
              {failed.length > 0 && !running ? (
                <button type="button" className="upd-btn primary" onClick={() => void retryUpdate(failed[0].target)}>
                  <RefreshIcon size={14} />
                  Retry failed ({failed.length})
                </button>
              ) : serverCount > 0 ? (
                <button
                  type="button"
                  className="upd-btn primary"
                  onClick={() => openConfirm(serverInstallableTargets(updateInventory))}
                >
                  Update all ({serverCount})
                </button>
              ) : null}
            </>
          )}
        </div>
        {running && (
          <div
            className="upd-hero-prog"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={overallJobProgress(updateJob)}
            aria-label="Overall update progress"
          >
            <i style={{ width: `${overallJobProgress(updateJob)}%` }} />
          </div>
        )}
      </section>

      <div className="upd-cols">
        <div className="upd-main">
          <div className="upd-sech">
            <span className="l">{showJob ? (running ? "Install order" : "Results") : "Available updates"}</span>
            <span className="r">
              {showJob && running
                ? sortInstallOrder(jobTargets.map((item) => item.target))
                    .map((id) => friendlySystemName(id))
                    .join(" → ")
                : "Installed in order · Server last"}
            </span>
          </div>

          {listAvailable && available.filter((item) => !isDesktopTarget(item.target)).map(renderAvailable)}
          {listAvailable && available.filter((item) => isDesktopTarget(item.target)).map(renderAvailable)}
          {showJob && jobTargets.map((row, index) => renderJobRow(row, index, jobTargets.length))}

          {desktopReady && (
            <article className="upd-card" aria-labelledby="n-desktop">
              <div className="upd-row">
                <span className="upd-tile avail">
                  <DesktopAppIcon size={20} />
                </span>
                <div className="upd-meta">
                  <div className="upd-name-row">
                    <span className="upd-name" id="n-desktop">
                      This desktop app
                    </span>
                    <span className="upd-online">
                      <i />
                      Online
                    </span>
                  </div>
                  <div className="upd-ver-row">
                    <span className="cur">{currentVersionLabel(desktopUpdate.currentVersion)}</span>
                    <ArrowRightIcon />
                    <span className="new">{formatUpdateVersion(desktopUpdate.availableVersion)}</span>
                    <span className="sep">·</span>
                    <span>Downloaded and ready</span>
                  </div>
                </div>
                <div className="upd-actions">
                  <span className="upd-chip restart">
                    <PowerIcon size={12} />
                    Restart app to finish
                  </span>
                </div>
              </div>
              <div className="upd-notice-wrap">
                <div className="upd-notice" role="status">
                  <PowerIcon size={16} color="#FFB84D" />
                  <div style={{ flex: 1 }}>
                    <div className="nt">Restart app to finish updating to {formatUpdateVersion(desktopUpdate.availableVersion)}</div>
                    <div className="ns">Updates keep running on the server if you choose Later. The app finishes next time it opens.</div>
                  </div>
                  <button type="button" className="upd-btn sm quiet" onClick={laterDesktopApp}>
                    Later
                  </button>
                  <button type="button" className="upd-btn sm primary" onClick={() => void restartDesktopApp()}>
                    Restart now
                  </button>
                </div>
              </div>
            </article>
          )}

          {upToDate.length > 0 && (
            <section className="upd-utd" aria-label="Up to date systems">
              <button
                type="button"
                className="gh"
                aria-expanded={upToDateOpen}
                onClick={() => setUpToDateOpen((value) => !value)}
              >
                <CheckCircleIcon size={18} color="#30D158" />
                <span className="gt">Up to date</span>
                <span className="gc">{upToDate.length} system{upToDate.length === 1 ? "" : "s"}</span>
                <span className="sp" />
                <ChevronDownIcon size={14} />
              </button>
              {upToDateOpen &&
                upToDate.map((item) => (
                  <div className="gr" key={item.target} id={`upd-${targetKind(item.target)}`}>
                    <span className="upd-tile tile">
                      <TargetIcon target={item.target} size={14} />
                    </span>
                    <span className="nm">{friendlySystemName(item.target, item.displayName)}</span>
                    <span className={`vs ${versionClass(universalServerVersion)}`}>{currentVersionLabel(item.currentVersion)}</span>
                    {isUnsupportedTarget(item) ? (
                      <span className="upd-chip muted">Remote updates coming soon</span>
                    ) : (
                      <span className="ok">
                        <CheckCircleIcon size={13} />
                        Up to date
                      </span>
                    )}
                    <button
                      type="button"
                      className="upd-whats"
                      aria-expanded={expanded === item.target}
                      onClick={() => setExpanded(expanded === item.target ? null : item.target)}
                    >
                      What's new
                      <ChevronDownIcon size={13} />
                    </button>
                  </div>
                ))}
            </section>
          )}
        </div>

        <UpdateSettingsPanel
          settings={updateSettings}
          saved={updateSettingsSaved}
          error={updateSettingsError}
          disabled={updatesUnavailable}
          onChange={(next) => void saveUpdateSettings(next)}
        />
      </div>

      {confirmTargets && (
        <UpdateConfirmSheet
          targets={confirmTargets}
          universalServerVersion={universalServerVersion}
          waitForPumps={waitForPumps}
          lightsOn={lightsOn}
          avoidWhileLightsOn={updateSettings.skipWhileActuatorsBusy}
          onWaitForPumps={setWaitForPumps}
          onCancel={() => setConfirmTargets(null)}
          onConfirm={(force) => {
            const ids = confirmTargets.map((item) => item.target).filter((id) => !isDesktopTarget(id));
            setConfirmTargets(null);
            setAnnounce("Update started");
            void startUpdates(ids, force || !waitForPumps);
          }}
        />
      )}
      {focusUpdateTarget && <span className="upd-live">{focusUpdateTarget}</span>}
      <span hidden>{serverClock.toISOString()}</span>
    </div>
  );
};
