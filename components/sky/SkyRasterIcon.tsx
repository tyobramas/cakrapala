import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import styles from "./SkyMobileControls.module.css";

type SkyRasterIconName =
  | "altitude" | "art" | "atmosphere" | "azimuth" | "back" | "bearing"
  | "calendar" | "close" | "comet" | "deep-sky" | "equator" | "forward"
  | "galaxy" | "ground" | "gyro" | "hide" | "layers" | "lines"
  | "live" | "menu" | "meteor" | "minus" | "moon" | "names"
  | "next" | "night" | "pause" | "planets" | "play" | "plus"
  | "rewind" | "rotate" | "satellite" | "search" | "show" | "time"
  | "warning";

export function SkyRasterIcon({ name }: { name: SkyRasterIconName }) {
  return (
    <span
      aria-hidden="true"
      className={styles.icon}
      style={{ "--sky-icon": `url("/icons/sky-controls/${name}.png")` } as CSSProperties}
    />
  );
}

export function SkyRasterMoonPhase({ phaseDeg }: { phaseDeg: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;

    const phase = ((phaseDeg % 360) + 360) % 360;
    const facingRight = phase <= 180;
    const terminator = Math.cos(phase * Math.PI / 180);
    const radius = 25;
    const center = 36;
    const rimStart = facingRight ? -Math.PI / 2 : Math.PI / 2;
    const rimEnd = facingRight ? Math.PI / 2 : 3 * Math.PI / 2;

    context.clearRect(0, 0, 72, 72);
    context.beginPath();
    context.arc(center, center, radius, 0, 2 * Math.PI);
    context.fillStyle = "rgba(236, 212, 164, 0.14)";
    context.fill();
    context.lineWidth = 3.5;
    context.strokeStyle = "#ecd4a4";
    context.stroke();

    context.beginPath();
    context.arc(center, center, radius, rimStart, rimEnd);
    context.ellipse(center, center, radius * Math.abs(terminator), radius,
      0, rimEnd, rimStart, terminator >= 0);
    context.closePath();
    context.fillStyle = "#ecd4a4";
    context.fill();
  }, [phaseDeg]);

  return <canvas ref={canvasRef} width={72} height={72} aria-hidden="true" className={styles.moonPhase} />;
}
