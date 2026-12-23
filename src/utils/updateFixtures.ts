import {
  DesktopUpdateStatus,
  UpdateInventoryDto,
  UpdateJobDto,
  UpdateSettingsDto,
  UpdateTargetDto,
} from "../types/api";
import { DEFAULT_UPDATE_SETTINGS } from "./updates";

export type DemoUpdatesShot = "available" | "installing" | "result" | "unavailable";

export const DEMO_NOW_UPDATES_AVAILABLE = new Date(2026, 11, 22, 20, 6, 0);
export const DEMO_NOW_UPDATES_INSTALLING = new Date(2026, 11, 22, 20, 9, 0);
export const DEMO_NOW_UPDATES_RESULT = new Date(2026, 11, 22, 20, 14, 0);

function target(partial: Partial<UpdateTargetDto> & Pick<UpdateTargetDto, "target" | "displayName">): UpdateTargetDto {
  return {
    currentVersion: null,
    availableVersion: null,
    releaseNotes: null,
    releasedUtc: null,
    sizeBytes: null,
    restartRequired: true,
    online: true,
    lastCheckedUtc: "2026-12-23T02:05:00Z",
    updateState: "up-to-date",
    blockedReason: null,
    managedByServer: partial.target !== "desktop",
    ...partial,
  };
}

const SERVER_NOTES =
  "## v4.6.0\n- Faster recovery when a sensor controller drops off Wi-Fi\n- Timers keep their schedules through a server restart\n- Fixes hourly trend gaps after midnight";

export const DEMO_UPDATE_SETTINGS: UpdateSettingsDto = {
  ...DEFAULT_UPDATE_SETTINGS,
  autoCheck: "daily",
  autoInstall: true,
  installWindow: null,
  skipWhileActuatorsBusy: true,
  busyPolicy: "wait",
};

export const DEMO_UPDATE_INVENTORY_AVAILABLE: UpdateInventoryDto = {
  lastCheckedUtc: "2026-12-23T02:05:00Z",
  checkInProgress: false,
  activeJobId: null,
  serverHasInternet: true,
  targets: [
    target({
      target: "server-api",
      displayName: "Server",
      currentVersion: "4.5.2",
      availableVersion: "4.6.0",
      sizeBytes: 44669337,
      updateState: "available",
      releaseNotes: SERVER_NOTES,
      releasedUtc: "2026-12-21T18:00:00Z",
    }),
    target({
      target: "kiosk",
      displayName: "Touchscreen kiosk",
      currentVersion: "2.3.1",
      availableVersion: "2.4.0",
      sizeBytes: 71512883,
      updateState: "available",
      releaseNotes: "## v2.4.0\n- Clearer garden status on the controller screen",
      releasedUtc: "2026-12-20T18:00:00Z",
    }),
    target({
      target: "relay-esp:demo-relay",
      displayName: "Relay controller",
      currentVersion: "1.4.0",
      availableVersion: "1.4.2",
      sizeBytes: 943718,
      updateState: "available",
      releaseNotes: "## v1.4.2\n- Safer restart after a relay command",
      releasedUtc: "2026-12-19T18:00:00Z",
    }),
    target({
      target: "timers-service",
      displayName: "Timers service",
      currentVersion: "4.5.2",
      availableVersion: "4.5.2",
      updateState: "up-to-date",
    }),
    target({
      target: "camera",
      displayName: "Camera",
      currentVersion: "1.2.0",
      availableVersion: "1.2.0",
      updateState: "up-to-date",
    }),
    target({
      target: "sensor-esp:demo-sensor",
      displayName: "Sensor controller",
      currentVersion: "1.1.3",
      availableVersion: "1.1.3",
      updateState: "up-to-date",
    }),
    target({
      target: "desktop",
      displayName: "This desktop app",
      currentVersion: "1.0.0",
      availableVersion: "1.0.0",
      updateState: "up-to-date",
      managedByServer: false,
    }),
  ],
};

export const DEMO_UPDATE_JOB_INSTALLING: UpdateJobDto = {
  jobId: "upd-demo-installing",
  kind: "install",
  status: "running",
  trigger: "manual",
  force: false,
  createdUtc: "2026-12-23T02:07:00Z",
  startedUtc: "2026-12-23T02:07:01Z",
  finishedUtc: null,
  cancelRequested: false,
  seq: 12,
  targets: [
    {
      target: "relay-esp:demo-relay",
      order: 1,
      fromVersion: "1.4.0",
      toVersion: "1.4.2",
      stage: "done",
      percent: 100,
      errorCode: null,
      finishedUtc: "2026-12-23T02:08:00Z",
      rolledBackTo: null,
      seq: 8,
    },
    {
      target: "kiosk",
      order: 2,
      fromVersion: "2.3.1",
      toVersion: "2.4.0",
      stage: "installing",
      percent: 64,
      errorCode: null,
      finishedUtc: null,
      rolledBackTo: null,
      seq: 12,
    },
    {
      target: "server-api",
      order: 3,
      fromVersion: "4.5.2",
      toVersion: "4.6.0",
      stage: "queued",
      percent: null,
      errorCode: null,
      finishedUtc: null,
      rolledBackTo: null,
      seq: 1,
    },
  ],
};

export const DEMO_UPDATE_INVENTORY_INSTALLING: UpdateInventoryDto = {
  ...DEMO_UPDATE_INVENTORY_AVAILABLE,
  activeJobId: DEMO_UPDATE_JOB_INSTALLING.jobId,
  targets: DEMO_UPDATE_INVENTORY_AVAILABLE.targets.map((item) =>
    item.target === "relay-esp:demo-relay"
      ? { ...item, currentVersion: "1.4.2", availableVersion: "1.4.2", updateState: "up-to-date" }
      : item.updateState === "available"
        ? { ...item, updateState: "updating" }
        : item
  ),
};

export const DEMO_UPDATE_JOB_RESULT: UpdateJobDto = {
  jobId: "upd-demo-result",
  kind: "install",
  status: "partial",
  trigger: "manual",
  force: false,
  createdUtc: "2026-12-23T02:07:00Z",
  startedUtc: "2026-12-23T02:07:01Z",
  finishedUtc: "2026-12-23T02:13:00Z",
  cancelRequested: false,
  seq: 40,
  targets: [
    {
      target: "relay-esp:demo-relay",
      order: 1,
      fromVersion: "1.4.0",
      toVersion: "1.4.2",
      stage: "done",
      percent: 100,
      errorCode: null,
      finishedUtc: "2026-12-23T02:08:00Z",
      rolledBackTo: null,
    },
    {
      target: "kiosk",
      order: 2,
      fromVersion: "2.3.1",
      toVersion: "2.4.0",
      stage: "done",
      percent: 100,
      errorCode: null,
      finishedUtc: "2026-12-23T02:10:00Z",
      rolledBackTo: null,
    },
    {
      target: "camera",
      order: 3,
      fromVersion: "1.2.0",
      toVersion: "1.3.0",
      stage: "rolled-back",
      percent: null,
      errorCode: "UPD_HEALTH_FAILED_ROLLED_BACK",
      finishedUtc: "2026-12-23T02:12:00Z",
      rolledBackTo: "1.2.0",
    },
    {
      target: "server-api",
      order: 4,
      fromVersion: "4.5.2",
      toVersion: "4.6.0",
      stage: "done",
      percent: 100,
      errorCode: null,
      finishedUtc: "2026-12-23T02:13:00Z",
      rolledBackTo: null,
    },
  ],
};

export const DEMO_UPDATE_INVENTORY_RESULT: UpdateInventoryDto = {
  lastCheckedUtc: "2026-12-23T02:13:00Z",
  checkInProgress: false,
  activeJobId: null,
  serverHasInternet: true,
  targets: [
    target({
      target: "relay-esp:demo-relay",
      displayName: "Relay controller",
      currentVersion: "1.4.2",
      availableVersion: "1.4.2",
      updateState: "up-to-date",
    }),
    target({
      target: "kiosk",
      displayName: "Touchscreen kiosk",
      currentVersion: "2.4.0",
      availableVersion: "2.4.0",
      updateState: "up-to-date",
    }),
    target({
      target: "camera",
      displayName: "Camera",
      currentVersion: "1.2.0",
      availableVersion: "1.3.0",
      sizeBytes: 18874368,
      updateState: "available",
    }),
    target({
      target: "server-api",
      displayName: "Server",
      currentVersion: "4.6.0",
      availableVersion: "4.6.0",
      updateState: "up-to-date",
    }),
    target({
      target: "desktop",
      displayName: "This desktop app",
      currentVersion: "1.0.0",
      availableVersion: "1.1.0",
      updateState: "available",
      managedByServer: false,
      sizeBytes: 98765432,
    }),
    target({
      target: "timers-service",
      displayName: "Timers service",
      currentVersion: "4.5.2",
      availableVersion: "4.5.2",
      updateState: "up-to-date",
    }),
    target({
      target: "sensor-esp:demo-sensor",
      displayName: "Sensor controller",
      currentVersion: "1.1.3",
      availableVersion: "1.1.3",
      updateState: "up-to-date",
    }),
  ],
};

export const DEMO_DESKTOP_READY: DesktopUpdateStatus = {
  state: "ready",
  currentVersion: "1.0.0",
  availableVersion: "1.1.0",
  percent: 100,
  releaseNotes: "Updates center",
  errorCode: null,
};

export const DEMO_UPDATE_INVENTORY_UNSUPPORTED: UpdateInventoryDto = {
  lastCheckedUtc: "2026-12-23T02:05:00Z",
  checkInProgress: false,
  activeJobId: null,
  serverHasInternet: true,
  targets: [
    target({
      target: "server-api",
      displayName: "Server",
      currentVersion: "v4.5.2",
      availableVersion: "v4.6.0",
      sizeBytes: 41234567,
      updateState: "available",
    }),
    target({
      target: "kiosk",
      displayName: "Touchscreen kiosk",
      currentVersion: "80617f4",
      availableVersion: "c12ab90",
      sizeBytes: 70123456,
      updateState: "available",
    }),
    target({
      target: "camera",
      displayName: "Camera",
      currentVersion: null,
      updateState: "blocked",
      blockedReason: "UPD_OTA_UNSUPPORTED",
    }),
    target({
      target: "relay-esp:051f0260-4bf9-41ad-b032-70f1bdf872fb",
      displayName: "Relay controller",
      currentVersion: "relay-0.2.0",
      updateState: "blocked",
      blockedReason: "UPD_OTA_UNSUPPORTED",
    }),
    target({
      target: "sensor-esp:2f0c7d1e-6a3b-4c5d-8e9f-0a1b2c3d4e5f",
      displayName: "Sensor controller",
      currentVersion: null,
      online: false,
      updateState: "blocked",
      blockedReason: "UPD_OTA_UNSUPPORTED",
    }),
    target({
      target: "timers-service",
      displayName: "Timers service",
      currentVersion: "v4.5.2",
      updateState: "up-to-date",
    }),
    target({
      target: "desktop",
      displayName: "This desktop app",
      currentVersion: "1.0.0",
      updateState: "up-to-date",
      managedByServer: false,
    }),
  ],
};

export function demoUpdatesShotFromParam(raw: string | null): DemoUpdatesShot {
  if (raw === "installing" || raw === "result" || raw === "unavailable") return raw;
  return "available";
}
