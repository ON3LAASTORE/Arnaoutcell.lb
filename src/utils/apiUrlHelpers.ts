/**
 * Shared Store Server API URL resolution & trusted media origin utilities.
 * Allows deployed frontends (e.g. Vercel) to route `/api/*` requests either to same-origin
 * serverless handlers (`/api/[...route].ts`) or to an external persistent Store Server
 * configured via `VITE_STORE_SERVER_URL`.
 */

function readEnvStoreServerUrl(): string {
  try {
    const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
    const fromVite = metaEnv?.VITE_STORE_SERVER_URL;
    if (typeof fromVite === 'string' && fromVite.trim()) {
      return fromVite.trim();
    }
  } catch {
    // Ignore when import.meta.env is unavailable
  }

  try {
    if (typeof process !== 'undefined' && process.env) {
      const fromProcess = process.env.VITE_STORE_SERVER_URL || process.env.STORE_SERVER_URL;
      if (typeof fromProcess === 'string' && fromProcess.trim()) {
        return fromProcess.trim();
      }
    }
  } catch {
    // Ignore when process is unavailable
  }

  return '';
}

/**
 * Normalizes a configured Store Server base URL (`https://store.example.com`) without trailing slashes
 * or an accidental trailing `/api` segment. Returns `''` when using same-origin `/api/*`.
 */
export function normalizeStoreServerBaseUrl(rawUrl?: string | null): string {
  const candidate = (rawUrl ?? readEnvStoreServerUrl()).trim();
  if (!candidate) return '';

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    let cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (cleanPath.toLowerCase() === '/api') {
      cleanPath = '';
    }
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

export function getStoreServerBaseUrl(overrideBaseUrl?: string | null): string {
  if (overrideBaseUrl !== undefined) {
    return normalizeStoreServerBaseUrl(overrideBaseUrl);
  }
  return normalizeStoreServerBaseUrl(readEnvStoreServerUrl());
}

/**
 * Resolves a relative API route (`/api/catalog/upload-image`) against `VITE_STORE_SERVER_URL`
 * if configured, otherwise keeping it same-origin (`/api/...`).
 */
export function resolveApiUrl(
  pathOrUrl: string,
  options?: { baseUrl?: string | null }
): string {
  const trimmed = typeof pathOrUrl === 'string' ? pathOrUrl.trim() : '';
  if (!trimmed) return '';

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const base = getStoreServerBaseUrl(options?.baseUrl);
  if (!base) {
    return normalizedPath;
  }

  return `${base}${normalizedPath}`;
}

/**
 * Returns true if the resolved target URL targets a different HTTP origin from the current page.
 */
export function isCrossOriginApiUrl(
  resolvedUrl: string,
  currentOrigin?: string | null
): boolean {
  if (!/^https?:\/\//i.test(resolvedUrl)) {
    return false;
  }
  try {
    const targetOrigin = new URL(resolvedUrl).origin.toLowerCase();
    const pageOrigin =
      currentOrigin ??
      (typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : '');
    if (!pageOrigin) {
      return false;
    }
    return targetOrigin !== pageOrigin.toLowerCase();
  } catch {
    return false;
  }
}

/**
 * Selects appropriate fetch credentials mode (`'include'` for configured cross-origin Store Server,
 * `'same-origin'` otherwise).
 */
export function getApiFetchCredentials(
  resolvedUrl: string,
  currentOrigin?: string | null
): RequestCredentials {
  return isCrossOriginApiUrl(resolvedUrl, currentOrigin) ? 'include' : 'same-origin';
}

/**
 * Returns true when an HTTPS/HTTP URL belongs to our configured `VITE_STORE_SERVER_URL` origin
 * and points to a safe catalog media or attachment path (`/api/catalog/media/...` or `/api/catalog/attachments/...`).
 */
export function isTrustedStoreServerAssetUrl(
  url?: string | null,
  options?: { baseUrl?: string | null }
): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return false;

  const base = getStoreServerBaseUrl(options?.baseUrl);
  if (!base) return false;

  try {
    const parsedUrl = new URL(trimmed);
    const parsedBase = new URL(base);
    if (parsedUrl.origin.toLowerCase() !== parsedBase.origin.toLowerCase()) {
      return false;
    }
    const basePrefix = parsedBase.pathname.replace(/\/+$/, '');
    const pathAfterBase = basePrefix && parsedUrl.pathname.startsWith(basePrefix)
      ? parsedUrl.pathname.slice(basePrefix.length)
      : parsedUrl.pathname;
    const lowerPath = pathAfterBase.toLowerCase();
    return (
      lowerPath.startsWith('/api/catalog/media/') ||
      lowerPath.startsWith('/api/catalog/attachments/')
    );
  } catch {
    return false;
  }
}

/**
 * Identifies whether a relative or Store Server URL is a server-stored media/attachment asset.
 */
export function isServerCatalogAssetUrl(
  url?: string | null,
  options?: { baseUrl?: string | null }
): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('/api/catalog/media/') || lower.startsWith('/api/catalog/attachments/')) {
    return true;
  }
  return isTrustedStoreServerAssetUrl(trimmed, options);
}
