import React from "react";
import { ConnectionPresentation } from "../utils/connectionStatus";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  LockIcon,
  SignalSlashIcon,
  SyncIcon,
} from "./Icons";

export const ConnectionGlyph: React.FC<{
  presentation: ConnectionPresentation;
  size?: number;
  spinning?: boolean;
}> = ({ presentation, size = 16, spinning = false }) => {
  const color = presentation.glyphColor;
  const className = spinning && presentation.glyph === "sync" ? "conn-glyph-spin" : undefined;
  const icon =
    presentation.glyph === "check" ? (
      <CheckCircleIcon size={size} color={color} />
    ) : presentation.glyph === "sync" ? (
      <SyncIcon size={size} color={color} />
    ) : presentation.glyph === "offline" ? (
      <SignalSlashIcon size={size} color={color} />
    ) : presentation.glyph === "lock" ? (
      <LockIcon size={size} color={color} />
    ) : (
      <AlertTriangleIcon size={size} color={color} />
    );
  return <span className={className}>{icon}</span>;
};
