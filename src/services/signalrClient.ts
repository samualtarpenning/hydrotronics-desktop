import * as signalR from "@microsoft/signalr";
import {
  ActuatorDto,
  AlertDto,
  CameraStillDto,
  SignalRState,
  SystemStatusDto,
  SystemTimeDto,
} from "../types/api";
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
  onReconnected?: () => void;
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
    connection.on("LatchesUpdated", () => {
      // Desktop does not render latch rows; keep the subscription so the hub contract stays complete.
    });
    connection.on("RestartRecorded", () => {
      // Restart records are currently unused on desktop.
    });

    connection.onreconnecting(() => {
      if (!this.stopped) this.callbacks.onStateChange("Reconnecting");
    });
    connection.onreconnected(() => {
      if (!this.stopped) {
        this.callbacks.onStateChange("Connected");
        this.callbacks.onReconnected?.();
      }
    });
    connection.onclose(() => {
      if (!this.stopped) {
        this.callbacks.onStateChange("Disconnected");
        setTimeout(() => {
          if (!this.stopped) {
            void this.connectLoop();
          }
        }, 5000);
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
        this.callbacks.onStateChange("Connected");
      }
    } catch {
      if (!this.stopped) {
        this.callbacks.onStateChange("Disconnected");
        setTimeout(() => {
          if (!this.stopped) void this.connectLoop();
        }, 5000);
      }
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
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
