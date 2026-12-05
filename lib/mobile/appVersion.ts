/**
 * Single Source of Truth for Bumantara Mobile App Version & Build Number.
 *
 * Update ONLY `BUMANTARA_VERSION` and `BUMANTARA_BUILD_NUMBER` whenever releasing
 * a new build — automatically propagates to:
 *  - Cold-launch Title Screen version badge
 *  - Settings → About screen
 *  - Android Gradle `versionName` and `versionCode`
 *  - Automatically versioned APK / AAB output filenames (`bumantara-v<version>-b<build>.apk`)
 */

export const BUMANTARA_VERSION = "1.4.18";
export const BUMANTARA_BUILD_NUMBER = 36;

export const BUMANTARA_VERSION_TAG = `v${BUMANTARA_VERSION}`;
export const BUMANTARA_VERSION_LABEL = `v${BUMANTARA_VERSION} · BUILD ${BUMANTARA_BUILD_NUMBER}`;
export const BUMANTARA_VERSION_FULL = `${BUMANTARA_VERSION} (Build ${BUMANTARA_BUILD_NUMBER})`;
