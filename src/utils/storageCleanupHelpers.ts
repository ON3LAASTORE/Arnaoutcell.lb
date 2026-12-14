import { Product } from '../types';
import {
  extractAllProductMediaTargets,
  extractStoragePathFromFirebaseUrl,
  isFirebaseStorageUrl,
  MediaCleanupTarget,
} from './productMediaHelpers';

export const PENDING_STORAGE_CLEANUP_LEDGER_KEY = 'on_alaa_pending_storage_cleanup_v1';
export const DEFAULT_STAGED_ORPHAN_GRACE_MS = 10 * 60 * 1000; // 10 minutes
export const DEFAULT_MAX_CLEANUP_RETRIES = 8;

export type PendingStorageCleanupReason =
  | 'staged'
  | 'write_failed'
  | 'canceled'
  | 'failed_cleanup';

export interface PendingStorageCleanupEntry {
  key: string;
  url?: string;
  storagePath?: string;
  productId?: string;
  uploadedAtMs: number;
  updatedAtMs: number;
  reason: PendingStorageCleanupReason;
  retryCount: number;
  lastError?: string;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export function resolveSafeWebStorage(customStorage?: StorageLike | null): StorageLike | null {
  if (customStorage) return customStorage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function isFirebaseStorageCleanupTarget(
  target: MediaCleanupTarget | null | undefined
): boolean {
  if (!target) return false;
  const cleanPath = typeof target.storagePath === 'string' ? target.storagePath.trim() : '';
  const cleanUrl = typeof target.url === 'string' ? target.url.trim() : '';
  if (cleanPath && cleanPath.startsWith('products/')) {
    return true;
  }
  return Boolean(cleanUrl && isFirebaseStorageUrl(cleanUrl));
}

export function normalizeMediaCleanupTarget(
  target: MediaCleanupTarget | null | undefined
): MediaCleanupTarget | null {
  if (!target) return null;
  const rawUrl = typeof target.url === 'string' ? target.url.trim() : '';
  const rawPath = typeof target.storagePath === 'string' ? target.storagePath.trim() : '';
  const derivedPath = rawPath || (rawUrl ? extractStoragePathFromFirebaseUrl(rawUrl) : '');

  const normalized: MediaCleanupTarget = {
    ...(rawUrl ? { url: rawUrl } : {}),
    ...(derivedPath ? { storagePath: derivedPath } : {}),
  };

  if (!isFirebaseStorageCleanupTarget(normalized)) {
    return null;
  }
  return normalized;
}

export function getCleanupTargetKey(target: MediaCleanupTarget | null | undefined): string {
  if (!target) return '';
  const rawPath = typeof target.storagePath === 'string' ? target.storagePath.trim() : '';
  const rawUrl = typeof target.url === 'string' ? target.url.trim() : '';
  const derivedPath = rawPath || (rawUrl ? extractStoragePathFromFirebaseUrl(rawUrl) : '');
  return derivedPath || rawUrl;
}

/**
 * Deduplicates cleanup targets by `storagePath` (or fallback URL) while merging URL + path fields.
 * Non-Firebase targets (local assets, base64 data URIs, external HTTP URLs) are excluded.
 */
export function deduplicateCleanupTargets(
  targets: readonly MediaCleanupTarget[]
): { firebaseTargets: MediaCleanupTarget[]; nonFirebaseCount: number } {
  if (!Array.isArray(targets) || targets.length === 0) {
    return { firebaseTargets: [], nonFirebaseCount: 0 };
  }

  const deduped = new Map<string, MediaCleanupTarget>();
  let nonFirebaseCount = 0;

  for (const rawTarget of targets) {
    const normalized = normalizeMediaCleanupTarget(rawTarget);
    if (!normalized) {
      nonFirebaseCount += 1;
      continue;
    }
    const key = getCleanupTargetKey(normalized);
    if (!key) {
      nonFirebaseCount += 1;
      continue;
    }
    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, normalized);
    } else {
      deduped.set(key, {
        url: existing.url || normalized.url,
        storagePath: existing.storagePath || normalized.storagePath,
      });
    }
  }

  return {
    firebaseTargets: Array.from(deduped.values()),
    nonFirebaseCount,
  };
}

export function readPendingStorageCleanupLedger(
  customStorage?: StorageLike | null
): PendingStorageCleanupEntry[] {
  const storage = resolveSafeWebStorage(customStorage);
  if (!storage) return [];

  try {
    const raw = storage.getItem(PENDING_STORAGE_CLEANUP_LEDGER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is PendingStorageCleanupEntry =>
          Boolean(entry) &&
          typeof entry === 'object' &&
          typeof entry.key === 'string' &&
          entry.key.trim().length > 0 &&
          isFirebaseStorageCleanupTarget(entry)
      )
      .slice(0, 200);
  } catch {
    return [];
  }
}

export function writePendingStorageCleanupLedger(
  entries: readonly PendingStorageCleanupEntry[],
  customStorage?: StorageLike | null
): void {
  const storage = resolveSafeWebStorage(customStorage);
  if (!storage) return;

  try {
    if (!entries || entries.length === 0) {
      storage.removeItem(PENDING_STORAGE_CLEANUP_LEDGER_KEY);
      return;
    }
    storage.setItem(
      PENDING_STORAGE_CLEANUP_LEDGER_KEY,
      JSON.stringify(entries.slice(0, 200))
    );
  } catch {
    // Ignore storage quota or private mode failures cleanly
  }
}

/**
 * Records newly uploaded Firebase Storage files into the persistent cleanup ledger so
 * crashes, navigation resets, write failures, or cancellations can never leak Storage objects.
 */
export function stagePendingStorageUploads(
  targets: readonly MediaCleanupTarget[],
  options?: {
    productId?: string;
    reason?: PendingStorageCleanupReason;
    nowMs?: number;
    lastError?: string;
  },
  customStorage?: StorageLike | null
): PendingStorageCleanupEntry[] {
  const { firebaseTargets } = deduplicateCleanupTargets(targets);
  const existing = readPendingStorageCleanupLedger(customStorage);
  if (firebaseTargets.length === 0) return existing;

  const nowMs = options?.nowMs ?? Date.now();
  const reason = options?.reason ?? 'staged';
  const byKey = new Map<string, PendingStorageCleanupEntry>();

  for (const item of existing) {
    byKey.set(item.key, item);
  }

  for (const target of firebaseTargets) {
    const key = getCleanupTargetKey(target);
    if (!key) continue;
    const prev = byKey.get(key);
    byKey.set(key, {
      key,
      ...(target.url || prev?.url ? { url: target.url || prev?.url } : {}),
      ...(target.storagePath || prev?.storagePath
        ? { storagePath: target.storagePath || prev?.storagePath }
        : {}),
      ...(options?.productId || prev?.productId
        ? { productId: options?.productId || prev?.productId }
        : {}),
      uploadedAtMs: prev?.uploadedAtMs ?? nowMs,
      updatedAtMs: nowMs,
      reason:
        prev?.reason === 'failed_cleanup' && reason === 'staged'
          ? 'failed_cleanup'
          : reason,
      retryCount: prev?.retryCount ?? 0,
      ...(options?.lastError
        ? { lastError: options.lastError }
        : prev?.lastError
        ? { lastError: prev.lastError }
        : {}),
    });
  }

  const next = Array.from(byKey.values());
  writePendingStorageCleanupLedger(next, customStorage);
  return next;
}

/**
 * Marks committed or successfully deleted Storage targets so they are removed from the pending ledger.
 */
export function commitStorageUploads(
  committedTargets: readonly MediaCleanupTarget[],
  customStorage?: StorageLike | null
): PendingStorageCleanupEntry[] {
  const existing = readPendingStorageCleanupLedger(customStorage);
  if (existing.length === 0 || !Array.isArray(committedTargets) || committedTargets.length === 0) {
    return existing;
  }

  const committedKeys = new Set<string>();
  const committedUrls = new Set<string>();
  const committedPaths = new Set<string>();

  for (const target of committedTargets) {
    const key = getCleanupTargetKey(target);
    if (key) committedKeys.add(key);
    if (typeof target?.url === 'string' && target.url.trim()) {
      committedUrls.add(target.url.trim());
    }
    if (typeof target?.storagePath === 'string' && target.storagePath.trim()) {
      committedPaths.add(target.storagePath.trim());
    }
  }

  const next = existing.filter((entry) => {
    if (committedKeys.has(entry.key)) return false;
    if (entry.storagePath && committedPaths.has(entry.storagePath)) return false;
    if (entry.url && committedUrls.has(entry.url)) return false;
    return true;
  });

  if (next.length !== existing.length) {
    writePendingStorageCleanupLedger(next, customStorage);
  }
  return next;
}

/**
 * Records Storage deletion failures so a subsequent cleanup sweep can retry removing the orphaned objects.
 */
export function markStorageCleanupRetryEntries(
  failedTargets: readonly { target: MediaCleanupTarget; error?: string }[],
  options?: { productId?: string; nowMs?: number },
  customStorage?: StorageLike | null
): PendingStorageCleanupEntry[] {
  const existing = readPendingStorageCleanupLedger(customStorage);
  if (!Array.isArray(failedTargets) || failedTargets.length === 0) return existing;

  const nowMs = options?.nowMs ?? Date.now();
  const byKey = new Map<string, PendingStorageCleanupEntry>();
  for (const entry of existing) {
    byKey.set(entry.key, entry);
  }

  for (const item of failedTargets) {
    const normalized = normalizeMediaCleanupTarget(item.target);
    if (!normalized) continue;
    const key = getCleanupTargetKey(normalized);
    if (!key) continue;
    const prev = byKey.get(key);
    byKey.set(key, {
      key,
      ...(normalized.url || prev?.url ? { url: normalized.url || prev?.url } : {}),
      ...(normalized.storagePath || prev?.storagePath
        ? { storagePath: normalized.storagePath || prev?.storagePath }
        : {}),
      ...(options?.productId || prev?.productId
        ? { productId: options?.productId || prev?.productId }
        : {}),
      uploadedAtMs: prev?.uploadedAtMs ?? nowMs,
      updatedAtMs: nowMs,
      reason: 'failed_cleanup',
      retryCount: (prev?.retryCount ?? 0) + 1,
      ...(item.error ? { lastError: item.error } : {}),
    });
  }

  const next = Array.from(byKey.values());
  writePendingStorageCleanupLedger(next, customStorage);
  return next;
}

/**
 * Separates ledger entries into:
 * - `committedCatalogTargets`: items now confirmed saved on an active product (safe to prune from ledger)
 * - `sweepableTargets`: orphaned Storage objects safe to delete immediately
 * - `retainedEntries`: fresh `'staged'` entries from a potentially still-open upload flow
 */
export function partitionPendingStorageLedger(
  entries: readonly PendingStorageCleanupEntry[],
  activeProducts: readonly Partial<Product>[] = [],
  options?: {
    activeSessionKeys?: ReadonlySet<string>;
    minStagedAgeMs?: number;
    maxRetries?: number;
    nowMs?: number;
  }
): {
  committedCatalogTargets: MediaCleanupTarget[];
  sweepableTargets: PendingStorageCleanupEntry[];
  retainedEntries: PendingStorageCleanupEntry[];
} {
  const nowMs = options?.nowMs ?? Date.now();
  const minStagedAgeMs = options?.minStagedAgeMs ?? DEFAULT_STAGED_ORPHAN_GRACE_MS;
  const maxRetries = options?.maxRetries ?? DEFAULT_MAX_CLEANUP_RETRIES;
  const activeSessionKeys = options?.activeSessionKeys ?? new Set<string>();

  const activeCatalogPaths = new Set<string>();
  const activeCatalogUrls = new Set<string>();

  for (const product of activeProducts) {
    for (const target of extractAllProductMediaTargets(product)) {
      if (target.storagePath) activeCatalogPaths.add(target.storagePath);
      if (target.url) activeCatalogUrls.add(target.url);
    }
  }

  const committedCatalogTargets: MediaCleanupTarget[] = [];
  const sweepableTargets: PendingStorageCleanupEntry[] = [];
  const retainedEntries: PendingStorageCleanupEntry[] = [];

  for (const entry of entries) {
    const isSavedInCatalog =
      (entry.storagePath && activeCatalogPaths.has(entry.storagePath)) ||
      (entry.url && activeCatalogUrls.has(entry.url)) ||
      activeCatalogPaths.has(entry.key) ||
      activeCatalogUrls.has(entry.key);

    if (isSavedInCatalog) {
      committedCatalogTargets.push({
        url: entry.url,
        storagePath: entry.storagePath,
      });
      continue;
    }

    const isActiveInCurrentSession =
      activeSessionKeys.has(entry.key) ||
      (entry.storagePath ? activeSessionKeys.has(entry.storagePath) : false) ||
      (entry.url ? activeSessionKeys.has(entry.url) : false);

    if (isActiveInCurrentSession && entry.reason === 'staged') {
      retainedEntries.push(entry);
      continue;
    }

    if (entry.retryCount >= maxRetries) {
      retainedEntries.push(entry);
      continue;
    }

    if (entry.reason === 'staged' && nowMs - entry.uploadedAtMs < minStagedAgeMs) {
      retainedEntries.push(entry);
      continue;
    }

    sweepableTargets.push(entry);
  }

  return {
    committedCatalogTargets,
    sweepableTargets,
    retainedEntries,
  };
}

export interface UploadCancellationRegistry {
  getGeneration: () => number;
  invalidateSession: () => number;
  isStale: (token: number) => boolean;
  registerCancelTask: (cancelFn: () => void) => () => void;
  cancelAllActiveUploads: () => number;
  getActiveTaskCount: () => number;
}

/**
 * Coordinates in-flight Firebase Storage `uploadTask.cancel()` handlers and async session tokens
 * so modal closes, component unmounts, or user cancel actions abort uploads and reject late completions.
 */
export function createUploadCancellationRegistry(): UploadCancellationRegistry {
  let generation = 1;
  const activeCancels = new Set<() => void>();

  return {
    getGeneration: () => generation,
    invalidateSession: () => {
      generation += 1;
      return generation;
    },
    isStale: (token: number) => token !== generation,
    registerCancelTask: (cancelFn: () => void) => {
      activeCancels.add(cancelFn);
      return () => {
        activeCancels.delete(cancelFn);
      };
    },
    cancelAllActiveUploads: () => {
      generation += 1;
      const tasks = Array.from(activeCancels);
      activeCancels.clear();
      for (const cancelFn of tasks) {
        try {
          cancelFn();
        } catch {
          // Ignore individual task cancel errors
        }
      }
      return tasks.length;
    },
    getActiveTaskCount: () => activeCancels.size,
  };
}
