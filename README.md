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

# Optional: browser-only Vite dev server, also backed by .env
npm run dev:web
```

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start Vite dev server and launch Electron, both reading `.env` |
| `npm run dev:web` | Start the Vite dev server only, proxying `/api` and `/hubs` with the `.env` API key |
| `npm test` | Run Vitest unit tests |
| `npm run build` | Type-check and build both renderer (`dist/`) and Electron main/preload (`dist-electron/`) |
| `npm run package:win` | Build Windows installer & portable executable via `electron-builder`; copies `.env` / `.env.local` beside the packaged app when those files exist |

## Environment Variables (`.env`)

All npm scripts, Vite, Electron startup, and packaging load configuration from `.env` (and `.env.local` if present). Explicit shell variables win over file values. Loaded values are trimmed so Windows CRLF or accidental spaces do not break auth.

```env
HYDROTRONICS_API_BASE_URL=https://api.hydrotronicspro.com
HYDROTRONICS_API_KEY=<x-api-key-value>
HYDROTRONICS_SIGNALR_HUB_URL=https://api.hydrotronicspro.com/hubs/live
HYDROTRONICS_CAMERA_STREAM_URL=https://api.hydrotronicspro.com/api/camera/stream
```

| Variable | Purpose |
|---|---|
| `HYDROTRONICS_API_BASE_URL` | Upstream API origin. Defaults to `https://api.hydrotronicspro.com` when unset. |
| `HYDROTRONICS_API_KEY` | Secret injected as `X-Api-Key`. Never shown in the UI. |
| `HYDROTRONICS_SIGNALR_HUB_URL` | Live hub URL. Defaults to `${HYDROTRONICS_API_BASE_URL}/hubs/live`. |
| `HYDROTRONICS_CAMERA_STREAM_URL` | MJPEG stream URL. Defaults to `${HYDROTRONICS_API_BASE_URL}/api/camera/stream`. |

Search order for env files: repo root / `process.cwd()`, Electron `app.getAppPath()`, `process.resourcesPath`, and the directory that contains the packaged executable. `.env.local` overrides `.env` in the same directory.

In Electron, `electron/env.ts` loads those files and the main process starts a local reverse proxy on `127.0.0.1` with an ephemeral port. The renderer talks to that proxy for `fetch`, SignalR, MJPEG `<img>` streams, and still images. The proxy answers CORS preflight locally, injects `X-Api-Key`, strips `Origin`/`Referer`, streams responses, and tunnels SignalR WebSockets to the configured upstream. System and Settings screens still show the configured Cloudflare URLs rather than the local proxy address. MP4 export continues to download from the upstream API.

In browser dev mode (`npm run dev:web`), Vite reads the same `.env` file and proxies `/api` and `/hubs` (including WebSockets) to `HYDROTRONICS_API_BASE_URL`, injecting `X-Api-Key` so the renderer can use same-origin URLs without CORS failures.

Keep `.env` and `.env.local` out of git. `.env.example` is the documented template.
