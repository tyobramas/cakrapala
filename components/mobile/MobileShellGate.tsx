"use client";

/**
 * MobileShellGate — Zero-cost Web gate that dynamically loads `MobileShellProvider`
 * (Capacitor App/Splash/Audio lifecycle) ONLY inside native Capacitor iOS/Android shells.
 */

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { isCapacitorNative } from "@/lib/mobile/runtime";

const MobileShellProvider = dynamic(
  () => import("@/components/mobile/MobileShellProvider"),
  { ssr: false }
);

export default function MobileShellGate() {
  const [native, setNative] = useState(false);

  useEffect(() => {
    if (isCapacitorNative()) {
      queueMicrotask(() => setNative(true));
    }
  }, []);

  if (!native) return null;
  return <MobileShellProvider />;
}
