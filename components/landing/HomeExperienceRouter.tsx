"use client";

/**
 * HomeExperienceRouter — Clean Web vs Native Mobile Home Switcher.
 *
 * - On Web (SSR, Desktop, Mobile Web Browser): renders the exact existing
 *   `webView` (`NavbarArc` + `HeroOrbital`) with ZERO visual or SEO change.
 * - On Packaged Capacitor Native Apps (APK Android / IPA iOS): switches seamlessly
 *   to the bespoke landscape `MobileHomeDashboard`.
 */

import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { isCapacitorNative } from "@/lib/mobile/runtime";

const MobileHomeDashboard = dynamic(
  () => import("@/components/mobile/MobileHomeDashboard"),
  { ssr: false },
);

const subscribeNoop = () => () => {};

export default function HomeExperienceRouter({
  webView,
}: {
  webView: React.ReactNode;
}) {
  const isNative = useSyncExternalStore(
    subscribeNoop,
    isCapacitorNative,
    () => false,
  );

  if (isNative) {
    return <MobileHomeDashboard />;
  }

  return <>{webView}</>;
}
