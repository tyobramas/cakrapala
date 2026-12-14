"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function VisitorTelemetryTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    const cleanPath = pathname.replace(/\/+$/, "") || "/";
    if (cleanPath === "/stats" || cleanPath === "/admin") return;

    // Short post-first-paint yield (250ms) keeps Firebase out of synchronous hydration
    // while reliably recording every real visit — even when users navigate quickly.
    const timer = window.setTimeout(() => {
      void import("@/src/services/visitorTracker")
        .then(({ trackVisitor }) => trackVisitor(cleanPath))
        .catch((err) => {
          console.debug("[Telemetry] Background visitor tracking skipped:", err);
        });
    }, 250);

    return () => {
      window.clearTimeout(timer);
    };
  }, [pathname]);

  return null;
}
