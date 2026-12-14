import type { Metadata } from "next";
import NavbarArc from "@/components/landing/NavbarArc";
import HeroOrbital from "@/components/landing/HeroOrbital";
import HomeExperienceRouter from "@/components/landing/HomeExperienceRouter";
import { AI_COPILOT_ENABLED } from "@/lib/ai/featureFlags";

export const metadata: Metadata = {
  title:
    process.env.BUILD_TARGET === "mobile"
      ? "Bumantara — Deep Space Observatory"
      : AI_COPILOT_ENABLED
        ? "Cakrapala — Deep Space Observatory & AI Astrophysics Co-Pilot"
        : "Cakrapala — Deep Space Observatory",
  description: AI_COPILOT_ENABLED
    ? "Interactive deep space planetary observatory with photorealistic 3D Earth horizon, real-time satellite tracking, Keplerian orrery, and AI astrophysics companion."
    : "Interactive deep space planetary observatory with photorealistic 3D Earth horizon, real-time satellite tracking, Keplerian orrery, and live sky astrometry.",
};

export default async function LandingPage() {
  // Packaged Capacitor mobile build (BUILD_TARGET=mobile):
  // Export the bespoke Bumantara MobileHomeDashboard directly into out/index.html
  // so Web Cakrapala HTML/WebGL NEVER exists or flashes on APK/iOS cold launch.
  if (process.env.BUILD_TARGET === "mobile") {
    const { default: MobileHomeDashboard } = await import(
      "@/components/mobile/MobileHomeDashboard"
    );
    return <MobileHomeDashboard />;
  }

  const webView = (
    <main className="web-only-landing relative h-screen w-screen overflow-hidden bg-[#01030a] text-slate-100 selection:bg-sky-400/25 selection:text-white">
      <NavbarArc />

      {/* Full-viewport photorealistic LEO cupola hero */}
      <HeroOrbital />
    </main>
  );

  return <HomeExperienceRouter webView={webView} />;
}
