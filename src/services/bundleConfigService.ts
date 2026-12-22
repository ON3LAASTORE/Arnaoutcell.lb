import {
  BundleDefinition,
  CURATED_BUNDLES,
  validateAndSanitizeBundleDefinitions,
} from '../utils/bundleHelpers';
import { getApiFetchCredentials, resolveApiUrl } from '../utils/apiUrlHelpers';
import {
  getAdminApiHeaders,
  getAdminApiToken,
  restoreAdminApiSession,
} from './authService';

const BUNDLES_STORAGE_KEY = 'onalaa_catalog_bundles_v1';
export const BUNDLES_UPDATED_EVENT = 'onalaa:bundles-updated';

function readCachedBundles(): BundleDefinition[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(BUNDLES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const check = validateAndSanitizeBundleDefinitions(parsed);
    return check.ok ? check.bundles : null;
  } catch {
    return null;
  }
}

function writeCachedBundles(bundles: BundleDefinition[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BUNDLES_STORAGE_KEY, JSON.stringify(bundles));
  } catch {
    // Ignore storage quota errors
  }
}

export function emitBundlesUpdatedEvent(bundles: BundleDefinition[]): void {
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent(BUNDLES_UPDATED_EVENT, { detail: { bundles } }));
  }
}

export function getInitialBundleDefinitions(): BundleDefinition[] {
  return readCachedBundles() ?? [...CURATED_BUNDLES];
}

export async function loadCatalogBundles(): Promise<BundleDefinition[]> {
  try {
    const url = resolveApiUrl('/api/catalog/bundles');
    const res = await fetch(url, {
      method: 'GET',
      credentials: getApiFetchCredentials(url),
      cache: 'no-store',
    });
    if (!res.ok) {
      return getInitialBundleDefinitions();
    }
    const data = (await res.json()) as { success?: boolean; bundles?: unknown };
    if (data?.success && Array.isArray(data.bundles)) {
      const checked = validateAndSanitizeBundleDefinitions(data.bundles);
      if (checked.ok) {
        writeCachedBundles(checked.bundles);
        return checked.bundles;
      }
    }
  } catch {
    // Fall back to cached or curated defaults when offline
  }
  return getInitialBundleDefinitions();
}

export async function saveCatalogBundles(
  bundles: BundleDefinition[],
  options?: { isRetry?: boolean }
): Promise<{ ok: true; bundles: BundleDefinition[] } | { ok: false; error: string }> {
  const validated = validateAndSanitizeBundleDefinitions(bundles);
  if (!validated.ok) {
    return validated;
  }

  try {
    if (!getAdminApiToken()) {
      await restoreAdminApiSession();
    }
    const url = resolveApiUrl('/api/catalog/bundles');
    const res = await fetch(url, {
      method: 'PUT',
      headers: getAdminApiHeaders({ 'Content-Type': 'application/json' }),
      credentials: getApiFetchCredentials(url),
      body: JSON.stringify({ bundles: validated.bundles }),
    });

    if (res.status === 401 && !options?.isRetry) {
      const refreshed = await restoreAdminApiSession();
      if (refreshed.authenticated) {
        return saveCatalogBundles(validated.bundles, { isRetry: true });
      }
    }

    if (!res.ok) {
      let msg = 'Failed to save Bundle & Save packs.';
      try {
        const errBody = (await res.json()) as { error?: string };
        if (typeof errBody?.error === 'string' && errBody.error.trim()) {
          msg = errBody.error.trim();
        }
      } catch {
        // Use default message
      }
      return { ok: false, error: msg };
    }

    const data = (await res.json()) as { success?: boolean; bundles?: BundleDefinition[] };
    const saved = Array.isArray(data?.bundles) ? data.bundles : validated.bundles;
    writeCachedBundles(saved);
    emitBundlesUpdatedEvent(saved);
    return { ok: true, bundles: saved };
  } catch {
    return { ok: false, error: 'Could not reach the server to save Bundle & Save packs.' };
  }
}
