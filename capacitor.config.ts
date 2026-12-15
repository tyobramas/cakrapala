import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.cakrapala.observatory",
  appName: "Bumantara",
  webDir: "out",
  backgroundColor: "#000104",
  server: {
    // Use standard https scheme on Android & capacitor scheme on iOS for secure WebGL/Geolocation APIs
    androidScheme: "https",
    iosScheme: "capacitor",
  },
  ios: {
    contentInset: "automatic",
    preferredContentMode: "mobile",
    backgroundColor: "#000104",
  },
  android: {
    // MainActivity owns the Android system splash and its WebView frame callback.
    includePlugins: [
      "@capacitor/app",
      "@capacitor/geolocation",
      "@capacitor/haptics",
      "@revenuecat/purchases-capacitor",
    ],
    backgroundColor: "#000104",
    allowMixedContent: false,
    captureInput: true,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      launchFadeOutDuration: 0,
      backgroundColor: "#000104",
      androidSplashResourceName: "splash",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
  },
};

export default config;
