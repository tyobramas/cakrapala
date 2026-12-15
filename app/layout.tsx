import type { Metadata, Viewport } from "next";
import { Geist_Mono, Jura } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import VisitorTelemetryTracker from "@/components/telemetry/VisitorTelemetryTracker";
import MobileShellGate from "@/components/mobile/MobileShellGate";
import { ProEntitlementProvider } from "@/components/subscription/ProEntitlementProvider";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/** 1001Fonts FFC License — Wide futuristic geometric display face for Cakrapala & Bumantara */
const faunaDisplay = localFont({
  src: "../assets/fonts/Fauna Thin.ttf",
  variable: "--font-fauna",
  weight: "400",
  display: "swap",
});

/** SIL Open Font License 1.1 — Matched wide geometric sans with Latin + Greek symbols for UI & telemetry */
const juraBody = Jura({
  variable: "--font-jura",
  subsets: ["latin", "greek"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://cakrapala.com"),
  title: "Cakrapala — Deep Space Observatory & Universe Explorer",
  description:
    "Explore our Solar System, IAU Constellations, Real-Time ISS Tracking, and Deep Space Observatories in high precision.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#020617",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const isMobileBuild = process.env.BUILD_TARGET === "mobile";

  return (
    <html
      lang="en"
      className={`${geistMono.variable} ${faunaDisplay.variable} ${juraBody.variable} antialiased${isMobileBuild ? " native-mobile" : ""}`}
    >
      <head>
        {/* Synchronous pre-paint Capacitor detector: prevents any 1-frame flash of Web Landing on native APK/iOS */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform()){document.documentElement.classList.add('native-mobile');}}catch(e){}",
          }}
        />
      </head>
      <body
        className={`min-h-screen ${isMobileBuild ? "bg-[#000104]" : "bg-[#020617]"} text-slate-100 selection:bg-cyan-500/30 selection:text-cyan-200`}
      >
        <VisitorTelemetryTracker />
        <ProEntitlementProvider>
          <MobileShellGate />
          {children}
        </ProEntitlementProvider>
      </body>
    </html>
  );
}
