# Hydrotronics Desktop (Electron)

Remote desktop application for monitoring and controlling the Hydrotronics strawberry hydroponics system over Cloudflare (`https://api.hydrotronicspro.com`).

## Features
- **v5 "Obsidian" dark automotive UI** (1280×800 design target, scales cleanly)
- **Granular Timers (Desktop-only):** Multi-device 24-hour timeline (`/api/v2/timers/preview`), multiple Window & Interval rules per device with `hh:mm:ss` precision (`/api/v2/timers/rules`), overlap check, and Manual/Auto overrides
- **Video & Time-lapse:** Live authenticated MJPEG stream (`/api/camera/stream`), manual snapshot capture (`POST /api/camera/snapshot`), 2×/day time-lapse scrubber with speed controls (`1×–8×`), keyboard stepping, and server-side MP4 export (`/api/camera/timelapse/export`)
- **Live SignalR sync:** Infinite auto-reconnect to `/hubs/live` for `ReadingsReceived`, `ActuatorStateChanged`, `CameraStillCaptured`, `TimeUpdated`, and `SystemStatusUpdated` (no periodic HTTP polling)
- **Desktop-only Settings, Profiles, Calibration & System Time:** Backed by `/api/v2/settings/{section}`, `/api/system/time`, `/api/profile/setpoints`, and `/api/calibrations`

## Windows Setup (PowerShell)

Target repo path on Windows: `C:\Users\samua\source\repos\hydrotronics-desktop`

```powershell
cd C:\Users\samua\source\repos\hydrotronics-desktop

# 1. Create your local .env from .env.example (never commit .env!)
Copy-Item .env.example .env

# 2. Edit .env and fill in HYDROTRONICS_API_KEY
notepad .env

# 3. Install dependencies
npm install

# 4. Run in development mode (Vite + Electron)
npm run dev
```

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start Vite dev server and launch Electron |
| `npm test` | Run Vitest unit tests |
| `npm run build` | Type-check and build both renderer (`dist/`) and Electron main/preload (`dist-electron/`) |
| `npm run package:win` | Build Windows installer & portable executable via `electron-builder` |

## Environment Variables (`.env`)

```env
HYDROTRONICS_API_BASE_URL=https://api.hydrotronicspro.com
HYDROTRONICS_API_KEY=<x-api-key-value>
HYDROTRONICS_SIGNALR_HUB_URL=https://api.hydrotronicspro.com/hubs/live
HYDROTRONICS_CAMERA_STREAM_URL=https://api.hydrotronicspro.com/api/camera/stream
```

`electron/main.ts` loads `.env` using `dotenv` and injects `X-Api-Key` via `session.defaultSession.webRequest.onBeforeSendHeaders` scoped strictly to the configured API origin so `fetch`, SignalR, MJPEG `<img>` streams, and still images authenticate automatically without exposing the key in the UI.
