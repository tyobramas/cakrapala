/**
 * Dual-Target API Bridge (Web Relative Routes + Capacitor Remote API Origin).
 *
 * - On Web (SSR / Desktop / Mobile Browser): returns relative `/api/...` paths
 *   100% UNCHANGED so production web behavior is never altered.
 * - On Capacitor Native (iOS / Android): resolves `/api/...` against the
 *   configured `NEXT_PUBLIC_CAKRAPALA_API_BASE_URL` environment variable (zero
 *   hardcoded secrets or hostnames), and fails cleanly offline with `OfflineApiError`
 *   so offline-capable astronomy modules degrade gracefully without broken fetches.
 */

import { isCapacitorNative, isRuntimeOffline } from "./runtime";

export class OfflineApiError extends Error {
  readonly code: "OFFLINE" | "API_BASE_UNCONFIGURED";

  constructor(code: "OFFLINE" | "API_BASE_UNCONFIGURED", message: string) {
    super(message);
    this.name = "OfflineApiError";
    this.code = code;
  }
}

/**
 * Validates and normalizes an API base URL (strips trailing slashes).
 * Permits HTTPS origins and explicit local/LAN development hosts.
 */
export function normalizeApiBaseUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === "https:";
    const isLocalHttp =
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname.startsWith("192.168.") ||
        parsed.hostname.startsWith("10."));
    if (!isHttps && !isLocalHttp) return null;
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

/**
 * Reads the configured remote API base URL for native mobile builds.
 */
export function getConfiguredApiBaseUrl(): string | null {
  return normalizeApiBaseUrl(process.env.NEXT_PUBLIC_CAKRAPALA_API_BASE_URL);
}

/**
 * Resolves an internal `/api/...` path for the active runtime.
 *
 * @param apiPath  Internal API path (e.g. "/api/asteroids?start_date=2026-11-28")
 * @param options  Optional overrides (primarily for deterministic unit tests)
 */
export function resolveApiUrl(
  apiPath: string,
  options?: {
    forceNative?: boolean;
    baseUrlOverride?: string | null;
  },
): string | null {
  const normalizedPath = apiPath.startsWith("/") ? apiPath : `/${apiPath}`;
  const native = options?.forceNative ?? isCapacitorNative();

  if (!native) {
    // Web runtime: preserve exact relative URL with zero behavior change
    return normalizedPath;
  }

  const base =
    options?.baseUrlOverride !== undefined
      ? normalizeApiBaseUrl(options.baseUrlOverride)
      : getConfiguredApiBaseUrl();

  if (!base) return null;
  return `${base}${normalizedPath}`;
}

/**
 * Drop-in `fetch` wrapper for internal `/api/...` endpoints across web & Capacitor.
 * - On web: executes standard `fetch(apiPath, init)`.
 * - On Capacitor native: resolves remote API origin, checks offline status,
 *   and throws typed `OfflineApiError` if unreachable or unconfigured.
 */
export async function apiFetch(
  apiPath: string,
  init?: RequestInit,
): Promise<Response> {
  const native = isCapacitorNative();
  if (native && isRuntimeOffline()) {
    throw new OfflineApiError(
      "OFFLINE",
      "Device is currently offline. Online API endpoints require an active connection.",
    );
  }

  const resolvedUrl = resolveApiUrl(apiPath);
  if (!resolvedUrl) {
    throw new OfflineApiError(
      "API_BASE_UNCONFIGURED",
      "Mobile API base URL is not configured (set NEXT_PUBLIC_CAKRAPALA_API_BASE_URL).",
    );
  }

  return fetch(resolvedUrl, init);
}
