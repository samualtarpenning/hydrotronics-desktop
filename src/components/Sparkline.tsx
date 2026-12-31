import React, { useEffect, useRef } from "react";
import { sizeCanvas } from "../utils/downsample";

export const Sparkline: React.FC<{
  values: number[];
  color: string;
  bandLow?: number | null;
  bandHigh?: number | null;
}> = ({ values, color, bandLow, bandHigh }) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const draw = () => {
      const cssW = wrap.clientWidth;
      const cssH = wrap.clientHeight;
      const ctx = sizeCanvas(canvas, cssW, cssH);
      if (!ctx) return;
      ctx.clearRect(0, 0, cssW, cssH);
      if (values.length < 2 || cssW < 2 || cssH < 2) return;

      const lo = Math.min(...values, bandLow ?? values[0]);
      const hi = Math.max(...values, bandHigh ?? values[0]);
      const pad = (hi - lo) * 0.18 || 1;
      const y = (v: number) => cssH - ((v - (lo - pad)) / (hi + pad - (lo - pad))) * cssH;
      const x = (i: number) => (i * cssW) / (values.length - 1);

      if (bandLow != null && bandHigh != null && Number.isFinite(bandLow) && Number.isFinite(bandHigh)) {
        const y1 = y(bandHigh);
        const y2 = y(bandLow);
        ctx.fillStyle = "rgba(255,255,255,0.035)";
        ctx.fillRect(0, Math.min(y1, y2), cssW, Math.max(1, Math.abs(y2 - y1)));
      }

      ctx.beginPath();
      values.forEach((v, i) => {
        if (i === 0) ctx.moveTo(x(i), y(v));
        else ctx.lineTo(x(i), y(v));
      });
      ctx.lineTo(cssW, cssH);
      ctx.lineTo(0, cssH);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.13;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.beginPath();
      values.forEach((v, i) => {
        if (i === 0) ctx.moveTo(x(i), y(v));
        else ctx.lineTo(x(i), y(v));
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.stroke();
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [values, color, bandLow, bandHigh]);

  return (
    <div className="home-spark" ref={wrapRef}>
      <canvas ref={canvasRef} aria-hidden="true" />
    </div>
  );
};
