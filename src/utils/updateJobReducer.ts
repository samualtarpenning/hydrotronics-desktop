import {
  UpdateJobCompletedDto,
  UpdateJobDto,
  UpdateJobTargetDto,
  UpdateProgressDto,
  UpdateStage,
} from "../types/api";
import { isTerminalStage } from "./updates";

export interface UpdateJobSession {
  job: UpdateJobDto | null;
  lastSeq: number;
  locallySkipped: string[];
  lostAfterReconnect: boolean;
}

export const EMPTY_UPDATE_JOB_SESSION: UpdateJobSession = {
  job: null,
  lastSeq: 0,
  locallySkipped: [],
  lostAfterReconnect: false,
};

const STAGES = new Set<string>([
  "queued",
  "downloading",
  "verifying",
  "pushing",
  "waiting-safe-state",
  "installing",
  "restarting",
  "health-check",
  "done",
  "failed",
  "rolled-back",
  "skipped",
]);

export function normalizeStage(stage: string | null | undefined): UpdateStage {
  if (stage && STAGES.has(stage)) return stage as UpdateStage;
  if (stage === "health_check") return "health-check";
  if (stage === "rolled_back") return "rolled-back";
  if (stage === "waiting_reconnect") return "queued";
  if (stage === "succeeded" || stage === "success" || stage === "complete" || stage === "completed") {
    return "done";
  }
  return "queued";
}

function snapshotSeq(job: UpdateJobDto): number {
  if (typeof job.seq === "number") return job.seq;
  return job.targets.reduce((max, target) => Math.max(max, target.seq ?? 0), 0);
}

function cloneJob(job: UpdateJobDto): UpdateJobDto {
  return {
    ...job,
    targets: job.targets.map((target) => ({ ...target })),
  };
}

export function applyJobSnapshot(session: UpdateJobSession, snapshot: UpdateJobDto): UpdateJobSession {
  const seq = snapshotSeq(snapshot);
  return {
    job: cloneJob(snapshot),
    lastSeq: Math.max(session.lastSeq, seq),
    locallySkipped: session.locallySkipped.filter((target) =>
      snapshot.targets.some((item) => item.target === target)
    ),
    lostAfterReconnect: false,
  };
}

export function applyUpdateProgress(
  session: UpdateJobSession,
  event: UpdateProgressDto
): UpdateJobSession {
  if (!session.job || event.jobId !== session.job.jobId) return session;
  if (typeof event.seq === "number" && event.seq <= session.lastSeq) return session;

  const job = cloneJob(session.job);
  const idx = job.targets.findIndex((target) => target.target === event.target);
  if (idx === -1) return session;

  const current = job.targets[idx];
  const next: UpdateJobTargetDto = {
    ...current,
    stage: normalizeStage(String(event.stage)),
    percent: event.percent ?? current.percent,
    errorCode: event.error?.code ?? (isTerminalStage(String(event.stage)) ? current.errorCode : null),
    seq: event.seq,
  };
  if (event.error?.code) next.errorCode = event.error.code;
  job.targets[idx] = next;
  if (job.status === "queued") job.status = "running";

  return {
    ...session,
    job,
    lastSeq: typeof event.seq === "number" ? event.seq : session.lastSeq,
    lostAfterReconnect: false,
  };
}

export function applyJobCompleted(
  session: UpdateJobSession,
  event: UpdateJobCompletedDto
): UpdateJobSession {
  if (!session.job || event.jobId !== session.job.jobId) return session;
  const job = cloneJob(session.job);
  job.status = (event.status as UpdateJobDto["status"]) || job.status;
  job.finishedUtc = event.finishedUtc ?? job.finishedUtc;
  if (event.targets) {
    for (const item of event.targets) {
      const idx = job.targets.findIndex((target) => target.target === item.target);
      if (idx === -1) continue;
      job.targets[idx] = {
        ...job.targets[idx],
        stage: normalizeStage(item.stage),
        errorCode: item.errorCode ?? job.targets[idx].errorCode,
        toVersion: item.toVersion ?? job.targets[idx].toVersion,
        fromVersion: item.fromVersion ?? job.targets[idx].fromVersion,
      };
    }
  }
  return { ...session, job, lostAfterReconnect: false };
}

export function markLocalSkip(session: UpdateJobSession, target: string): UpdateJobSession {
  if (!session.job) {
    return { ...session, locallySkipped: Array.from(new Set([...session.locallySkipped, target])) };
  }
  const job = cloneJob(session.job);
  const idx = job.targets.findIndex((item) => item.target === target);
  if (idx !== -1 && !isTerminalStage(job.targets[idx].stage)) {
    job.targets[idx] = { ...job.targets[idx], stage: "skipped", errorCode: job.targets[idx].errorCode };
  }
  return {
    ...session,
    job,
    locallySkipped: Array.from(new Set([...session.locallySkipped, target])),
  };
}

export function markJobLost(session: UpdateJobSession): UpdateJobSession {
  return { ...session, lostAfterReconnect: true };
}
