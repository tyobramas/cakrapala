import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.cakrapala.observatory",
  appName: "Bumantara",
  webDir: "out",
  backgroundColor: "#01030a",
  server: {
    // Use standard https scheme on Android & capacitor scheme on iOS for secure WebGL/Geolocation APIs
    androidScheme: "https",
    iosScheme: "capacitor",
  },
  ios: {
    contentInset: "automatic",
    preferredContentMode: "mobile",
    backgroundColor: "#01030a",
  },
  android: {
    backgroundColor: "#01030a",
    allowMixedContent: false,
    captureInput: true,
  },
  plugins: {
    SplashScreen: {
      // On Android, MainActivity renders our full-bleed Milky Way native splash overlay directly
      // (avoiding Android 12 SplashScreen API's solid-black trap); iOS still uses SplashScreen.hide().
      launchShowDuration: 0,
      launchAutoHide: true,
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
