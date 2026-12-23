import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DesktopUpdateStatus,
  UpdateInventoryDto,
  UpdateJobDto,
  UpdateSettingsDto,
} from "../types/api";
import { ApiError, HydrotronicsApiClient } from "../services/apiClient";
import {
  applyJobCompleted,
  applyJobSnapshot,
  applyUpdateProgress,
  EMPTY_UPDATE_JOB_SESSION,
  markJobLost,
  markLocalSkip,
  UpdateJobSession,
} from "../utils/updateJobReducer";
import {
  DEMO_DESKTOP_READY,
  DEMO_UPDATE_INVENTORY_AVAILABLE,
  DEMO_UPDATE_INVENTORY_INSTALLING,
  DEMO_UPDATE_INVENTORY_RESULT,
  DEMO_UPDATE_JOB_INSTALLING,
  DEMO_UPDATE_JOB_RESULT,
  DEMO_UPDATE_SETTINGS,
  DemoUpdatesShot,
} from "../utils/updateFixtures";
import {
  APP_VERSION,
  availableUpdateCount,
  DEFAULT_UPDATE_SETTINGS,
  isDesktopTarget,
  isUpdatesCenterTarget,
  jobIsRunning,
  relayControllerUpdating,
  serverInstallableTargets,
} from "../utils/updates";
import { isUpdatesUnavailableError, toFriendlyError } from "../utils/friendlyError";
import { UpdateJobCompletedDto, UpdateProgressDto } from "../types/api";

const JOB_STORAGE_KEY = "hydrotronics.updateJobId";

function readStoredJobId(): string | null {
  try {
    return sessionStorage.getItem(JOB_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredJobId(jobId: string | null): void {
  try {
    if (jobId) sessionStorage.setItem(JOB_STORAGE_KEY, jobId);
    else sessionStorage.removeItem(JOB_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
}

export function useUpdatesController(opts: {
  demoMode: boolean;
  demoShot: DemoUpdatesShot;
  api: HydrotronicsApiClient;
  configReady: boolean;
}) {
  const { demoMode, demoShot, api, configReady } = opts;
  const [unavailable, setUnavailable] = useState(demoMode && demoShot === "unavailable");
  const [inventory, setInventory] = useState<UpdateInventoryDto | null>(() => {
    if (!demoMode) return null;
    if (demoShot === "installing") return DEMO_UPDATE_INVENTORY_INSTALLING;
    if (demoShot === "result") return DEMO_UPDATE_INVENTORY_RESULT;
    if (demoShot === "unavailable") return null;
    return DEMO_UPDATE_INVENTORY_AVAILABLE;
  });
  const [session, setSession] = useState<UpdateJobSession>(() => {
    if (!demoMode) return EMPTY_UPDATE_JOB_SESSION;
    if (demoShot === "installing") return applyJobSnapshot(EMPTY_UPDATE_JOB_SESSION, DEMO_UPDATE_JOB_INSTALLING);
    if (demoShot === "result") return applyJobSnapshot(EMPTY_UPDATE_JOB_SESSION, DEMO_UPDATE_JOB_RESULT);
    return EMPTY_UPDATE_JOB_SESSION;
  });
  const [settings, setSettings] = useState<UpdateSettingsDto>(
    demoMode ? DEMO_UPDATE_SETTINGS : DEFAULT_UPDATE_SETTINGS
  );
  const [checking, setChecking] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [desktopUpdate, setDesktopUpdate] = useState<DesktopUpdateStatus>(() =>
    demoMode && demoShot === "result"
      ? DEMO_DESKTOP_READY
      : {
          state: "idle",
          currentVersion: APP_VERSION,
          availableVersion: null,
          percent: null,
          releaseNotes: null,
          errorCode: null,
        }
  );
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const desktopReady = desktopUpdate.state === "ready";
  const availableCount = unavailable
    ? 0
    : jobIsRunning(session.job)
      ? session.job!.targets.filter(
          (item) => isUpdatesCenterTarget(item.target) && item.stage !== "done" && item.stage !== "skipped"
        ).length
      : availableUpdateCount(inventory, desktopReady);
  const relayUpdating = relayControllerUpdating(session.job);

  const loadInventory = useCallback(async () => {
    if (demoMode) return;
    try {
      const next = await api.getUpdates();
      setUnavailable(false);
      setInventory(next);
      const jobId = next.activeJobId || readStoredJobId();
      if (jobId) {
        try {
          const job = await api.getUpdateJob(jobId);
          setSession((prev) => applyJobSnapshot(prev, job));
          writeStoredJobId(jobIsRunning(job) ? job.jobId : job.jobId);
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) {
            setSession((prev) => markJobLost(prev));
            writeStoredJobId(null);
          }
        }
      }
    } catch (err) {
      if (isUpdatesUnavailableError(err)) {
        setUnavailable(true);
        setInventory(null);
        return;
      }
    }
  }, [api, demoMode]);

  const loadSettings = useCallback(async () => {
    if (demoMode) return;
    try {
      setSettings(await api.getUpdateSettings());
    } catch (err) {
      if (isUpdatesUnavailableError(err)) setUnavailable(true);
    }
  }, [api, demoMode]);

  const refreshDesktop = useCallback(async () => {
    if (demoMode) return;
    if (!window.hydrotronics?.getDesktopUpdateStatus) return;
    try {
      setDesktopUpdate(await window.hydrotronics.getDesktopUpdateStatus());
    } catch {
      // Desktop updater is optional in browser preview
    }
  }, [demoMode]);

  useEffect(() => {
    if (demoMode || !configReady) return;
    void loadInventory();
    void loadSettings();
    void refreshDesktop();
    const unsub = window.hydrotronics?.onDesktopUpdateStatus?.((status) => setDesktopUpdate(status));
    return () => unsub?.();
  }, [demoMode, configReady, loadInventory, loadSettings, refreshDesktop]);

  const checkForUpdates = useCallback(async () => {
    setChecking(true);
    try {
      if (demoMode) {
        await new Promise((resolve) => window.setTimeout(resolve, 200));
        return;
      }
      const result = await api.checkUpdates();
      if ("kind" in result && result.kind === "check") {
        await loadInventory();
      } else {
        setInventory(result as UpdateInventoryDto);
        setUnavailable(false);
      }
      if (window.hydrotronics?.checkDesktopUpdate) {
        setDesktopUpdate(await window.hydrotronics.checkDesktopUpdate());
      }
    } catch (err) {
      if (isUpdatesUnavailableError(err)) setUnavailable(true);
    } finally {
      setChecking(false);
    }
  }, [api, demoMode, loadInventory]);

  const startUpdates = useCallback(
    async (targets: string[] | "all", force = false) => {
      if (demoMode) {
        setSession(applyJobSnapshot(EMPTY_UPDATE_JOB_SESSION, DEMO_UPDATE_JOB_INSTALLING));
        setInventory(DEMO_UPDATE_INVENTORY_INSTALLING);
        return;
      }
      const serverTargets =
        targets === "all"
          ? serverInstallableTargets(inventory).map((item) => item.target)
          : targets.filter((target) => !isDesktopTarget(target) && isUpdatesCenterTarget(target));
      if (serverTargets.length === 0) {
        if (window.hydrotronics?.downloadDesktopUpdate) {
          setDesktopUpdate(await window.hydrotronics.downloadDesktopUpdate());
        }
        return;
      }
      const accepted = await api.installUpdates({ targets: serverTargets, force });
      writeStoredJobId(accepted.jobId);
      const job = await api.getUpdateJob(accepted.jobId);
      setSession(applyJobSnapshot(EMPTY_UPDATE_JOB_SESSION, job));
    },
    [api, demoMode, inventory]
  );

  const cancelUpdates = useCallback(async () => {
    const jobId = sessionRef.current.job?.jobId;
    if (!jobId) return;
    if (demoMode) {
      setSession((prev) =>
        prev.job ? { ...prev, job: { ...prev.job, cancelRequested: true } } : prev
      );
      return;
    }
    await api.cancelUpdateJob(jobId);
    const job = await api.getUpdateJob(jobId);
    setSession((prev) => applyJobSnapshot(prev, job));
  }, [api, demoMode]);

  const retryUpdate = useCallback(
    async (target: string) => {
      const jobId = sessionRef.current.job?.jobId;
      if (!jobId) return;
      if (demoMode) return;
      const accepted = await api.retryUpdateTarget(jobId, target);
      writeStoredJobId(accepted.jobId);
      const job = await api.getUpdateJob(accepted.jobId);
      setSession(applyJobSnapshot(EMPTY_UPDATE_JOB_SESSION, job));
    },
    [api, demoMode]
  );

  const skipUpdate = useCallback((target: string) => {
    setSession((prev) => markLocalSkip(prev, target));
  }, []);

  const saveUpdateSettings = useCallback(
    async (next: UpdateSettingsDto) => {
      setSettings(next);
      setSettingsError(null);
      if (demoMode) {
        setSettingsSaved(true);
        window.setTimeout(() => setSettingsSaved(false), 1500);
        return;
      }
      try {
        const stored = await api.putUpdateSettings(next);
        setSettings(stored);
        setSettingsSaved(true);
        window.setTimeout(() => setSettingsSaved(false), 1500);
      } catch (err) {
        setSettingsError(toFriendlyError(err).message);
      }
    },
    [api, demoMode]
  );

  const onProgress = useCallback((event: UpdateProgressDto) => {
    setSession((prev) => applyUpdateProgress(prev, event));
  }, []);

  const onJobCompleted = useCallback(
    (event: UpdateJobCompletedDto) => {
      setSession((prev) => applyJobCompleted(prev, event));
      void loadInventory();
      const desktop = inventory?.targets.find((item) => isDesktopTarget(item.target) && item.updateState === "available");
      if (desktop && window.hydrotronics?.downloadDesktopUpdate) {
        void window.hydrotronics.downloadDesktopUpdate().then(setDesktopUpdate);
      }
    },
    [inventory, loadInventory]
  );

  const onUpdatesAvailable = useCallback(() => {
    void loadInventory();
  }, [loadInventory]);

  const resyncAfterReconnect = useCallback(async () => {
    if (demoMode) return;
    await loadInventory();
    const jobId = sessionRef.current.job?.jobId || readStoredJobId();
    if (!jobId) return;
    try {
      const job = await api.getUpdateJob(jobId);
      setSession((prev) => applyJobSnapshot({ ...prev, lastSeq: 0 }, job));
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 501)) {
        if (err.status === 501) setUnavailable(true);
        else setSession((prev) => markJobLost(prev));
      }
    }
  }, [api, demoMode, loadInventory]);

  const restartDesktopApp = useCallback(async () => {
    if (jobIsRunning(sessionRef.current.job)) {
      const ok = window.confirm("Updates are still installing. Restart the app anyway?");
      if (!ok) return;
    }
    if (demoMode) return;
    await window.hydrotronics?.installDesktopUpdate?.();
  }, [demoMode]);

  const laterDesktopApp = useCallback(() => {
    setDesktopUpdate((prev) => ({ ...prev, state: "available" }));
  }, []);

  const installAnyway = useCallback(async () => {
    const remaining = sessionRef.current.job?.targets
      .filter(
        (item) =>
          isUpdatesCenterTarget(item.target) &&
          (item.stage === "waiting-safe-state" || item.stage === "queued")
      )
      .map((item) => item.target);
    if (!remaining || remaining.length === 0) return;
    await startUpdates(remaining, true);
  }, [startUpdates]);

  return useMemo(
    () => ({
      updatesUnavailable: unavailable,
      updateInventory: inventory,
      updateJob: session.job as UpdateJobDto | null,
      updateJobLost: session.lostAfterReconnect,
      updateSettings: settings,
      updateChecking: checking,
      updateSettingsSaved: settingsSaved,
      updateSettingsError: settingsError,
      desktopUpdate,
      availableUpdateCount: availableCount,
      relayUpdating,
      focusUpdateTarget: focusTarget,
      setFocusUpdateTarget: setFocusTarget,
      checkForUpdates,
      startUpdates,
      cancelUpdates,
      retryUpdate,
      skipUpdate,
      saveUpdateSettings,
      restartDesktopApp,
      laterDesktopApp,
      installAnyway,
      onUpdateProgress: onProgress,
      onUpdateJobCompleted: onJobCompleted,
      onUpdatesAvailable,
      resyncUpdatesAfterReconnect: resyncAfterReconnect,
      serverInstallCount: serverInstallableTargets(inventory).length,
    }),
    [
      unavailable,
      inventory,
      session.job,
      session.lostAfterReconnect,
      settings,
      checking,
      settingsSaved,
      settingsError,
      desktopUpdate,
      availableCount,
      relayUpdating,
      focusTarget,
      checkForUpdates,
      startUpdates,
      cancelUpdates,
      retryUpdate,
      skipUpdate,
      saveUpdateSettings,
      restartDesktopApp,
      laterDesktopApp,
      installAnyway,
      onProgress,
      onJobCompleted,
      onUpdatesAvailable,
      resyncAfterReconnect,
    ]
  );
}
