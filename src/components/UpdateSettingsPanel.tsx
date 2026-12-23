import React from "react";
import { UpdateSettingsDto } from "../types/api";
import { formatWindowTime } from "../utils/updates";
import { ClockIcon, SettingsIcon, ShieldCheckIcon } from "./Icons";

export const UpdateSettingsPanel: React.FC<{
  settings: UpdateSettingsDto;
  saved: boolean;
  error: string | null;
  disabled?: boolean;
  onChange: (next: UpdateSettingsDto) => void;
}> = ({ settings, saved, error, disabled, onChange }) => {
  const autoOn = settings.autoCheck !== "off";
  const notifyOnly = !settings.autoInstall;
  const lightsWait = settings.skipWhileActuatorsBusy;

  const patch = (partial: Partial<UpdateSettingsDto>) => onChange({ ...settings, ...partial, channel: "stable" });

  return (
    <aside className="upd-set" aria-labelledby="updset-h">
      <div className="sh">
        <SettingsIcon size={16} color="#7A8596" />
        <h3 id="updset-h">Update settings</h3>
        {saved && <span className="upd-saved">Saved</span>}
      </div>

      <div className="upd-srow first">
        <div className="upd-st">
          <div>
            <div className="upd-sl">Automatically check for updates</div>
            <div className="upd-sd">Checks every system in the background</div>
          </div>
          <button
            type="button"
            className={`upd-tgl${autoOn ? " on" : ""}`}
            role="switch"
            aria-checked={autoOn}
            aria-label="Automatically check for updates"
            disabled={disabled}
            onClick={() => patch({ autoCheck: autoOn ? "off" : "daily" })}
          >
            <i />
          </button>
        </div>
        <div className="upd-seg" role="radiogroup" aria-label="Check frequency">
          <button
            type="button"
            className={settings.autoCheck !== "weekly" ? "sel" : ""}
            role="radio"
            aria-checked={settings.autoCheck !== "weekly"}
            disabled={disabled || !autoOn}
            onClick={() => patch({ autoCheck: "daily" })}
          >
            Daily
          </button>
          <button
            type="button"
            className={settings.autoCheck === "weekly" ? "sel" : ""}
            role="radio"
            aria-checked={settings.autoCheck === "weekly"}
            disabled={disabled || !autoOn}
            onClick={() => patch({ autoCheck: "weekly" })}
          >
            Weekly
          </button>
        </div>
      </div>

      <div className="upd-srow">
        <div className="upd-st">
          <div>
            <div className="upd-sl">Automatic install window</div>
            <div className="upd-sd">Installs available updates overnight</div>
          </div>
          <button
            type="button"
            className={`upd-tgl${settings.installWindow ? " on" : ""}`}
            role="switch"
            aria-checked={Boolean(settings.installWindow)}
            aria-label="Automatic install window"
            disabled={disabled || notifyOnly}
            onClick={() =>
              patch({
                autoInstall: settings.installWindow ? false : true,
                installWindow: settings.installWindow
                  ? null
                  : { start: "02:00", end: "04:00", timeZone: "America/Chicago" },
              })
            }
          >
            <i />
          </button>
        </div>
        <div className="upd-win">
          <span className="tf">
            <ClockIcon size={12} color="#7A8596" />
            {formatWindowTime(settings.installWindow?.start ?? "02:00")}
          </span>
          <span>to</span>
          <span className="tf">
            <ClockIcon size={12} color="#7A8596" />
            {formatWindowTime(settings.installWindow?.end ?? "04:00")}
          </span>
        </div>
      </div>

      <div className="upd-srow">
        <div className="upd-st">
          <div>
            <div className="upd-sl">Don't install while lights are on</div>
            <div className="upd-sd">Waits for the lights-off period</div>
          </div>
          <button
            type="button"
            className={`upd-tgl${lightsWait ? " on" : ""}`}
            role="switch"
            aria-checked={lightsWait}
            aria-label="Don't install while lights are on"
            disabled={disabled}
            onClick={() =>
              patch({
                skipWhileActuatorsBusy: !lightsWait,
                busyPolicy: !lightsWait ? "wait" : settings.busyPolicy,
              })
            }
          >
            <i />
          </button>
        </div>
      </div>

      <div className="upd-srow">
        <div className="upd-st">
          <div>
            <div className="upd-sl">Notify only</div>
            <div className="upd-sd">Show updates, never install automatically</div>
          </div>
          <button
            type="button"
            className={`upd-tgl${notifyOnly ? " on" : ""}`}
            role="switch"
            aria-checked={notifyOnly}
            aria-label="Notify only"
            disabled={disabled}
            onClick={() =>
              patch({
                autoInstall: notifyOnly,
                installWindow: notifyOnly ? settings.installWindow : null,
              })
            }
          >
            <i />
          </button>
        </div>
      </div>

      {error && <div className="upd-sd" role="alert">{error}</div>}

      <div className="sf">
        <ShieldCheckIcon size={13} color="#7A8596" />
        <span>
          Updates arrive over your local Wi-Fi and are verified before they install. If one fails, the system goes back to its previous version.
        </span>
      </div>
    </aside>
  );
};
