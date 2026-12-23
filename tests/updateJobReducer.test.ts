import { describe, expect, it } from "vitest";
import {
  applyJobSnapshot,
  applyUpdateProgress,
  EMPTY_UPDATE_JOB_SESSION,
  markLocalSkip,
} from "../src/utils/updateJobReducer";
import { UpdateJobDto, UpdateProgressDto } from "../src/types/api";
import { availableUpdateCount, isInstallableUpdate } from "../src/utils/updates";
import { DEMO_UPDATE_INVENTORY_UNSUPPORTED } from "../src/utils/updateFixtures";

const snapshot: UpdateJobDto = {
  jobId: "upd-1",
  status: "running",
  finishedUtc: null,
  cancelRequested: false,
  seq: 10,
  targets: [
    {
      target: "kiosk",
      order: 1,
      fromVersion: "2.3.1",
      toVersion: "2.4.0",
      stage: "downloading",
      percent: 20,
      errorCode: null,
      finishedUtc: null,
      rolledBackTo: null,
      seq: 10,
    },
    {
      target: "server-api",
      order: 2,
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

function progress(partial: Partial<UpdateProgressDto>): UpdateProgressDto {
  return {
    jobId: "upd-1",
    target: "kiosk",
    stage: "installing",
    percent: 64,
    error: null,
    seq: 11,
    timestampUtc: "2026-12-23T02:09:00Z",
    ...partial,
  };
}

describe("update job reducer", () => {
  it("applies newer progress events and ignores stale seq values", () => {
    let session = applyJobSnapshot(EMPTY_UPDATE_JOB_SESSION, snapshot);
    session = applyUpdateProgress(session, progress({ seq: 12, stage: "installing", percent: 64 }));
    expect(session.job?.targets[0].stage).toBe("installing");
    expect(session.job?.targets[0].percent).toBe(64);
    expect(session.lastSeq).toBe(12);

    const stale = applyUpdateProgress(session, progress({ seq: 11, stage: "verifying", percent: 100 }));
    expect(stale.job?.targets[0].stage).toBe("installing");
    expect(stale.lastSeq).toBe(12);

    const equal = applyUpdateProgress(session, progress({ seq: 12, percent: 90 }));
    expect(equal.job?.targets[0].percent).toBe(64);
  });

  it("resyncs from a job snapshot and drops events at or below the snapshot seq", () => {
    let session = applyJobSnapshot(EMPTY_UPDATE_JOB_SESSION, snapshot);
    session = applyUpdateProgress(session, progress({ seq: 11, percent: 40 }));
    const recovered = applyJobSnapshot(session, {
      ...snapshot,
      seq: 15,
      targets: snapshot.targets.map((item) =>
        item.target === "kiosk" ? { ...item, stage: "installing", percent: 64, seq: 15 } : item
      ),
    });
    expect(recovered.lastSeq).toBe(15);
    expect(recovered.job?.targets[0].percent).toBe(64);

    const missed = applyUpdateProgress(recovered, progress({ seq: 14, percent: 50 }));
    expect(missed.job?.targets[0].percent).toBe(64);

    const next = applyUpdateProgress(recovered, progress({ seq: 16, percent: 80 }));
    expect(next.job?.targets[0].percent).toBe(80);
  });

  it("marks a target skipped locally and keeps retryable failures on the job", () => {
    let session = applyJobSnapshot(EMPTY_UPDATE_JOB_SESSION, {
      ...snapshot,
      status: "partial",
      targets: [
        {
          ...snapshot.targets[0],
          stage: "rolled-back",
          errorCode: "UPD_HEALTH_FAILED_ROLLED_BACK",
          rolledBackTo: "1.2.0",
        },
        snapshot.targets[1],
      ],
    });
    session = markLocalSkip(session, "kiosk");
    expect(session.locallySkipped).toContain("kiosk");
    expect(session.job?.targets[0].stage).toBe("rolled-back");
  });

  it("excludes unsupported OTA targets from the available count", () => {
    expect(availableUpdateCount(DEMO_UPDATE_INVENTORY_UNSUPPORTED)).toBe(2);
    const relay = DEMO_UPDATE_INVENTORY_UNSUPPORTED.targets.find((item) => item.target.startsWith("relay-esp:"));
    expect(relay && isInstallableUpdate(relay)).toBe(false);
    expect(relay?.blockedReason).toBe("UPD_OTA_UNSUPPORTED");
  });
});
