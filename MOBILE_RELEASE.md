# Bumantara Mobile Release & Signing Guide (Android & iOS)

> **Web brand:** Cakrapala (`npm run build` — 100% untouched Next.js SSR + API routes)  
> **Mobile brand:** **Bumantara** (`BUILD_TARGET=mobile` static export packaged via Capacitor 8)

---

## 1. Environment Variables (Optional Live Backend)

All astronomical calculations (**Sky Map**, **True-North Gyroscope**, **Moon Phase & Dark Window**, **Solar System**, **Space Codex**, **SGP4 Snapshot**) work **100% offline**.  
For live online feeds (**NASA NeoWs Asteroids**, **Live CelesTrak OMM sync**, **Granite AI Co-Pilot**), set your deployed Cakrapala HTTPS origin before building:

```bash
export NEXT_PUBLIC_API_BASE_URL="https://cakrapala.com"
```

---

## 2. Android Debug APK (Direct Phone Sideloading)

Builds the optimized static bundle (`out/`), syncs Capacitor, and compiles a debug APK automatically using JDK 21:

```bash
npm run build:apk
# Output: android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 3. Android Play Store Signing (`.aab` & Signed Release `.apk`)

### Step A — Generate Your Private Upload Keystore (One-Time)
Store your keystore **outside** git (never commit `.jks` or `keystore.properties` — both are already in `.gitignore`):

```bash
keytool -genkeypair -v \
  -keystore ~/bumantara-upload-key.jks \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -alias bumantara-upload
```

### Step B — Configure Credentials (Choose One)

**Option 1 — Local file `android/keystore.properties` (git-ignored):**
```properties
storeFile=/Users/YOUR_USER/bumantara-upload-key.jks
storePassword=YOUR_STORE_PASSWORD
keyAlias=bumantara-upload
keyPassword=YOUR_KEY_PASSWORD
```

**Option 2 — CI / Shell environment variables:**
```bash
export BUMANTARA_KEYSTORE_PATH="/Users/YOUR_USER/bumantara-upload-key.jks"
export BUMANTARA_KEYSTORE_PASSWORD="YOUR_STORE_PASSWORD"
export BUMANTARA_KEY_ALIAS="bumantara-upload"
export BUMANTARA_KEY_PASSWORD="YOUR_KEY_PASSWORD"
```

### Step C — Build Production `.aab` (Google Play) or Signed `.apk`

```bash
# Google Play Store Android App Bundle (.aab)
npm run build:aab
# Output: android/app/build/outputs/bundle/release/app-release.aab

# Signed standalone Release APK
npm run build:apk:release
# Output: android/app/build/outputs/apk/release/app-release.apk
```

To bump version numbers for store releases, pass Gradle properties:
```bash
cd android && ./gradlew bundleRelease -PversionCode=2 -PversionName=1.0.1
```

---

## 4. iOS Release (TestFlight & App Store)

> **Requirement:** **Xcode 16.2+** (Capacitor 8 `capacitor-swift-pm` XCFramework requires Swift compiler from Xcode 16.2+).

1. Sync the mobile bundle into `ios/App/App/public`:
   ```bash
   npm run cap:sync
   ```
2. Open the Xcode workspace:
   ```bash
   npm run cap:ios
   ```
3. In Xcode **Signing & Capabilities**, select your Apple Developer Team and verify Bundle Identifier (`com.cakrapala.observatory`).
4. Select **Any iOS Device (arm64)** → **Product → Archive** → **Distribute App** (TestFlight / App Store Connect).

---

## 5. Regenerating Icons & Splash Screens

If you ever update `public/bumantara-icon.jpg`, regenerate every Android `mipmap-*` / `drawable*` and iOS `AppIcon` / `Splash` asset in one command:

```bash
swift scripts/generate-mobile-icons.swift
```
