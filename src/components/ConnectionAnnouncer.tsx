import React, { useEffect, useRef, useState } from "react";
import { useApp } from "../context/AppContext";
import { announcementForStatus } from "../utils/connectionStatus";

export const ConnectionAnnouncer: React.FC = () => {
  const { connectionStatus, bannerVisible } = useApp();
  const [message, setMessage] = useState("");
  const lastAnnounced = useRef<string>("");
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const next = announcementForStatus(connectionStatus, bannerVisible);
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      if (lastAnnounced.current === next) return;
      lastAnnounced.current = next;
      setMessage(next);
    }, 1000);
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, [connectionStatus, bannerVisible]);

  return (
    <div
      className="sr-only"
      aria-live={connectionStatus === "authRejected" ? "assertive" : "polite"}
    >
      {message}
    </div>
  );
};
