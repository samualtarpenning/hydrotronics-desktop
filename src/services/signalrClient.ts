import * as signalR from "@microsoft/signalr";
import {
  ActuatorDto,
  CameraStillDto,
  CurrentReadingsDto,
  SignalRState,
  SystemStatusDto,
  SystemTimeDto,
} from "../types/api";

export interface LiveHubCallbacks {
  onStateChange: (state: SignalRState) => void;
  onReadingsReceived?: (readings: CurrentReadingsDto) => void;
  onActuatorStateChanged?: (actuator: ActuatorDto) => void;
  onCameraStillCaptured?: (still: CameraStillDto) => void;
  onTimeUpdated?: (time: SystemTimeDto) => void;
  onSystemStatusUpdated?: (status: SystemStatusDto) => void;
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

    connection.on("ReadingsReceived", (payload: CurrentReadingsDto) => {
      this.callbacks.onReadingsReceived?.(payload);
    });
    connection.on("ActuatorStateChanged", (payload: ActuatorDto) => {
      this.callbacks.onActuatorStateChanged?.(payload);
    });
    connection.on("CameraStillCaptured", (payload: CameraStillDto) => {
      this.callbacks.onCameraStillCaptured?.(payload);
    });
    connection.on("TimeUpdated", (payload: SystemTimeDto) => {
      this.callbacks.onTimeUpdated?.(payload);
    });
    connection.on("SystemStatusUpdated", (payload: SystemStatusDto) => {
      this.callbacks.onSystemStatusUpdated?.(payload);
    });

    connection.onreconnecting(() => {
      if (!this.stopped) this.callbacks.onStateChange("Reconnecting");
    });
    connection.onreconnected(() => {
      if (!this.stopped) this.callbacks.onStateChange("Connected");
    });
    connection.onclose(() => {
      if (!this.stopped) {
        this.callbacks.onStateChange("Disconnected");
        // Retry initial connect loop if closed unexpectedly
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
