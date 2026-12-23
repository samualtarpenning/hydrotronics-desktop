import * as signalR from "@microsoft/signalr";
import {
  ActuatorDto,
  AlertDto,
  CameraStillDto,
  SignalRState,
  SystemStatusDto,
  SystemTimeDto,
  UpdateJobCompletedDto,
  UpdateProgressDto,
  UpdatesAvailableDto,
} from "../types/api";
import { normalizeUpdateProgress } from "../utils/updateNormalize";
import {
  normalizeActuator,
  normalizeAlert,
  normalizeCameraStill,
  normalizeSystemStatus,
  normalizeSystemTime,
} from "../utils/apiNormalize";

export interface LiveHubCallbacks {
  onStateChange: (state: SignalRState) => void;
  onReadingsReceived?: (readings: unknown) => void;
  onActuatorStateChanged?: (actuator: ActuatorDto) => void;
  onCameraStillCaptured?: (still: CameraStillDto) => void;
  onTimeUpdated?: (time: SystemTimeDto) => void;
  onSystemStatusUpdated?: (status: SystemStatusDto) => void;
  onAlertRaised?: (alert: AlertDto) => void;
  onDeviceStatusChanged?: (device: unknown) => void;
  onTimersUpdated?: () => void;
  onUpdateProgress?: (progress: UpdateProgressDto) => void;
  onUpdateJobCompleted?: (event: UpdateJobCompletedDto) => void;
  onUpdatesAvailable?: (event: UpdatesAvailableDto) => void;
  onReconnected?: () => void;
  onAuthRejected?: () => void;
  onServerError?: () => void;
  onRetryScheduled?: (info: { attempts: number; nextRetryInMs: number }) => void;
}

function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err ?? "");
}

function isAuthFailure(err: unknown): boolean {
  return /\b401\b|\b403\b|unauthorized|forbidden/i.test(errorText(err));
}

function isServerFailure(err: unknown): boolean {
  return /\b50[0234]\b|server error|bad gateway/i.test(errorText(err));
}

const INFINITE_RETRY_POLICY: signalR.IRetryPolicy = {
  nextRetryDelayInMilliseconds(retryContext: signalR.RetryContext): number {
    const delays = [1000, 2000, 5000, 10000, 15000, 30000];
    return delays[Math.min(retryContext.previousRetryCount, delays.length - 1)];
  },
};

export class HydrotronicsSignalRClient {
  private connection: signalR.HubConnection | null = null;
  private stopped = false;
  private retryAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly hubUrl: string,
    private readonly apiKey: string | undefined,
    private readonly callbacks: LiveHubCallbacks
  ) {}

  async start(): Promise<void> {
    this.stopped = false;
    this.callbacks.onStateChange("Connecting");

    const headers: Record<string, string> = {};
    if (this.apiKey) {
      headers["X-Api-Key"] = this.apiKey;
    }

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(this.hubUrl, {
        headers,
      })
      .withAutomaticReconnect(INFINITE_RETRY_POLICY)
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    connection.on("ReadingsReceived", (payload: unknown) => {
      this.callbacks.onReadingsReceived?.(payload);
    });
    connection.on("ActuatorStateChanged", (payload: unknown) => {
      const actuator = normalizeActuator(payload);
      if (actuator) this.callbacks.onActuatorStateChanged?.(actuator);
    });
    connection.on("CameraStillCaptured", (payload: unknown) => {
      const still = normalizeCameraStill(payload);
      if (still) this.callbacks.onCameraStillCaptured?.(still);
    });
    connection.on("TimeUpdated", (payload: unknown) => {
      this.callbacks.onTimeUpdated?.(normalizeSystemTime(payload));
    });
    connection.on("SystemStatusUpdated", (payload: unknown) => {
      this.callbacks.onSystemStatusUpdated?.(normalizeSystemStatus(payload));
    });
    connection.on("AlertRaised", (payload: unknown) => {
      const alert = normalizeAlert(payload);
      if (alert) this.callbacks.onAlertRaised?.(alert);
    });
    connection.on("DeviceStatusChanged", (payload: unknown) => {
      this.callbacks.onDeviceStatusChanged?.(payload);
    });
    connection.on("TimersUpdated", () => {
      this.callbacks.onTimersUpdated?.();
    });
    const onProgress = (payload: unknown) => {
      const progress = normalizeUpdateProgress(payload);
      if (progress) this.callbacks.onUpdateProgress?.(progress);
    };
    connection.on("UpdateProgress", onProgress);
    connection.on("UpdateJobProgress", onProgress);
    connection.on("UpdateJobCompleted", (payload: unknown) => {
      if (payload && typeof payload === "object") {
        this.callbacks.onUpdateJobCompleted?.(payload as UpdateJobCompletedDto);
      }
    });
    connection.on("UpdatesAvailable", (payload: unknown) => {
      if (payload && typeof payload === "object") {
        this.callbacks.onUpdatesAvailable?.(payload as UpdatesAvailableDto);
      }
    });
    connection.on("LatchesUpdated", () => {
      // Desktop does not render latch rows; keep the subscription so the hub contract stays complete.
    });
    connection.on("RestartRecorded", () => {
      // Restart records are currently unused on desktop.
    });

    connection.onreconnecting((err) => {
      if (this.stopped) return;
      this.noteFailure(err);
      this.callbacks.onStateChange("Reconnecting");
      this.scheduleRetryNotice(2000);
    });
    connection.onreconnected(() => {
      if (!this.stopped) {
        this.retryAttempts = 0;
        this.callbacks.onStateChange("Connected");
        this.callbacks.onReconnected?.();
      }
    });
    connection.onclose((err) => {
      if (!this.stopped) {
        this.noteFailure(err);
        this.callbacks.onStateChange("Disconnected");
        this.scheduleReconnect(5000);
      }
    });

    this.connection = connection;
    await this.connectLoop();
  }

  private async connectLoop(): Promise<void> {
    if (!this.connection || this.stopped) return;
    if (this.connection.state === signalR.HubConnectionState.Connected) {
      this.callbacks.onStateChange("Connected");
      return;
    }
    try {
      this.callbacks.onStateChange("Connecting");
      await this.connection.start();
      if (!this.stopped) {
        this.retryAttempts = 0;
        this.callbacks.onStateChange("Connected");
      }
    } catch (err) {
      if (!this.stopped) {
        this.noteFailure(err);
        this.callbacks.onStateChange("Disconnected");
        this.scheduleReconnect(5000);
      }
    }
  }

  private noteFailure(err: unknown): void {
    if (isAuthFailure(err)) this.callbacks.onAuthRejected?.();
    else if (isServerFailure(err)) this.callbacks.onServerError?.();
  }

  private scheduleRetryNotice(nextRetryInMs: number): void {
    this.retryAttempts += 1;
    this.callbacks.onRetryScheduled?.({
      attempts: this.retryAttempts,
      nextRetryInMs,
    });
  }

  private scheduleReconnect(delayMs: number): void {
    this.scheduleRetryNotice(delayMs);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.stopped) void this.connectLoop();
    }, delayMs);
  }

  async restart(): Promise<void> {
    await this.stop();
    await this.start();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.connection) {
      try {
        await this.connection.stop();
      } catch {
        // Ignore stop errors
      }
      this.connection = null;
    }
    this.callbacks.onStateChange("Disconnected");
  }
}
