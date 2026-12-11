"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function VisitorTelemetryTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    let cancelled = false;
    let idleId: number | null = null;

    const sendTelemetry = () => {
      if (cancelled) return;
      void import("@/src/services/visitorTracker")
        .then(({ trackVisitor }) => {
          if (!cancelled) {
            return trackVisitor(pathname);
          }
        })
        .catch((err) => {
          console.debug("[Telemetry] Background visitor tracking skipped:", err);
        });
    };

    // Defer Firebase SDK import until after first paint & idle so initial load TBT/bundle stay minimal
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      if (typeof window.requestIdleCallback === "function") {
        idleId = window.requestIdleCallback(sendTelemetry, { timeout: 3000 });
      } else {
        sendTelemetry();
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (idleId !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [pathname]);

  return null;
}
