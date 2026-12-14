import { auth } from '../firebase';
import { Product } from '../types';
import { MediaCleanupTarget } from '../utils/productMediaHelpers';
import {
  commitStorageUploads,
  deduplicateCleanupTargets,
  DEFAULT_MAX_CLEANUP_RETRIES,
  DEFAULT_STAGED_ORPHAN_GRACE_MS,
  markStorageCleanupRetryEntries,
  partitionPendingStorageLedger,
  readPendingStorageCleanupLedger,
  stagePendingStorageUploads,
  StorageLike,
} from '../utils/storageCleanupHelpers';
import { deleteFirebaseStorageObject } from './firebaseStorageService';

export interface MediaCleanupResult {
  attemptedCount: number;
  deletedCount: number;
  skippedCount: number;
  failedPaths: string[];
  queuedRetryCount: number;
}

export interface ProductMediaCleanupDeps {
  deleteObjectFn?: (target: {
    url?: string;
    storagePath?: string;
  }) => Promise<{ deleted: boolean; skipped?: boolean; error?: string }>;
  isAuthenticatedFn?: () => boolean;
  storage?: StorageLike | null;
}

export interface CleanupTargetsOptions {
  productId?: string;
  queueFailuresForRetry?: boolean;
  reason?: 'failed_cleanup' | 'write_failed' | 'canceled';
  deps?: ProductMediaCleanupDeps;
}

export interface RollbackUploadedMediaOptions {
  targets: readonly MediaCleanupTarget[];
  productId?: string;
  reason: 'firestore_error' | 'canceled' | 'aborted' | 'save_failed';
  deps?: ProductMediaCleanupDeps;
}

export interface FlushOrphanQueueResult {
  sweptCount: number;
  deletedCount: number;
  prunedCommittedCount: number;
  failedPaths: string[];
  remainingCount: number;
}

function defaultIsAuthenticated(): boolean {
  try {
    return Boolean(auth.currentUser);
  } catch {
    return false;
  }
}

/**
 * Deletes removed, canceled, or rolled-back Firebase Storage objects by explicit `storagePath` first,
 * falling back to Firebase Storage download URLs. Successfully deleted or already-missing files are
 * cleared from the pending cleanup ledger, while failed or unauthenticated attempts are queued for
 * automatic retry unless `queueFailuresForRetry` is false.
 */
export async function cleanupProductMediaTargets(
  targets: readonly MediaCleanupTarget[],
  options?: CleanupTargetsOptions
): Promise<MediaCleanupResult> {
  if (!Array.isArray(targets) || targets.length === 0) {
    return {
      attemptedCount: 0,
      deletedCount: 0,
      skippedCount: 0,
      failedPaths: [],
      queuedRetryCount: 0,
    };
  }

  const deleteObjectFn = options?.deps?.deleteObjectFn ?? deleteFirebaseStorageObject;
  const isAuthenticatedFn = options?.deps?.isAuthenticatedFn ?? defaultIsAuthenticated;
  const storage = options?.deps?.storage;
  const queueFailures = options?.queueFailuresForRetry ?? true;

  const { firebaseTargets, nonFirebaseCount } = deduplicateCleanupTargets(targets);
  if (firebaseTargets.length === 0) {
    return {
      attemptedCount: 0,
      deletedCount: 0,
      skippedCount: targets.length,
      failedPaths: [],
      queuedRetryCount: 0,
    };
  }

  if (!isAuthenticatedFn()) {
    if (queueFailures) {
      stagePendingStorageUploads(
        firebaseTargets,
        {
          productId: options?.productId,
          reason:
            options?.reason === 'canceled' || options?.reason === 'write_failed'
              ? options.reason
              : 'failed_cleanup',
          lastError: 'Admin session not authenticated when cleanup ran.',
        },
        storage
      );
    }
    return {
      attemptedCount: 0,
      deletedCount: 0,
      skippedCount: targets.length,
      failedPaths: [],
      queuedRetryCount: queueFailures ? firebaseTargets.length : 0,
    };
  }

  let deletedCount = 0;
  let skippedMissing = 0;
  const failedPaths: string[] = [];
  const clearedTargets: MediaCleanupTarget[] = [];
  const retryEntries: Array<{ target: MediaCleanupTarget; error?: string }> = [];

  await Promise.all(
    firebaseTargets.map(async (target) => {
      try {
        const outcome = await deleteObjectFn(target);
        if (outcome.deleted) {
          deletedCount += 1;
          clearedTargets.push(target);
        } else if (outcome.skipped) {
          skippedMissing += 1;
          clearedTargets.push(target);
        } else {
          const label = target.storagePath || target.url || 'unknown-object';
          failedPaths.push(label);
          retryEntries.push({ target, error: outcome.error });
          console.warn(`Storage cleanup warning for ${label}:`, outcome.error);
        }
      } catch (err) {
        const label = target.storagePath || target.url || 'unknown-object';
        const errMsg = err instanceof Error ? err.message : String(err);
        failedPaths.push(label);
        retryEntries.push({ target, error: errMsg });
        console.warn(`Storage cleanup exception for ${label}:`, errMsg);
      }
    })
  );

  if (clearedTargets.length > 0) {
    commitStorageUploads(clearedTargets, storage);
  }
  if (queueFailures && retryEntries.length > 0) {
    markStorageCleanupRetryEntries(retryEntries, { productId: options?.productId }, storage);
  }

  return {
    attemptedCount: firebaseTargets.length,
    deletedCount,
    skippedCount: nonFirebaseCount + skippedMissing,
    failedPaths,
    queuedRetryCount: queueFailures ? retryEntries.length : 0,
  };
}

/**
 * Automated rollback handler executed whenever a corresponding Firestore write fails,
 * times out, or is canceled by the user or component unmount lifecycle.
 * Always persists uncommitted targets first so interrupted cleanups can recover on next session.
 */
export async function rollbackUploadedMediaOnWriteFailure(
  params: RollbackUploadedMediaOptions
): Promise<MediaCleanupResult> {
  const { targets, productId, reason, deps } = params;
  const { firebaseTargets, nonFirebaseCount } = deduplicateCleanupTargets(targets);
  if (firebaseTargets.length === 0) {
    return {
      attemptedCount: 0,
      deletedCount: 0,
      skippedCount: Array.isArray(targets) ? targets.length : 0,
      failedPaths: [],
      queuedRetryCount: 0,
    };
  }

  const ledgerReason: 'canceled' | 'write_failed' =
    reason === 'canceled' || reason === 'aborted' ? 'canceled' : 'write_failed';

  stagePendingStorageUploads(
    firebaseTargets,
    {
      productId,
      reason: ledgerReason,
    },
    deps?.storage
  );

  const outcome = await cleanupProductMediaTargets(firebaseTargets, {
    productId,
    queueFailuresForRetry: true,
    reason: ledgerReason,
    deps,
  });

  return {
    ...outcome,
    skippedCount: outcome.skippedCount + nonFirebaseCount,
  };
}

/**
 * Sweeps orphaned Firebase Storage objects from previous failed cleanups, canceled saves,
 * or abandoned upload sessions while strictly preserving any file currently attached to `activeProducts`.
 */
export async function flushPendingStorageCleanupQueue(
  activeProducts: readonly Partial<Product>[] = [],
  options?: {
    activeSessionKeys?: ReadonlySet<string>;
    minStagedAgeMs?: number;
    maxRetries?: number;
    nowMs?: number;
    deps?: ProductMediaCleanupDeps;
  }
): Promise<FlushOrphanQueueResult> {
  const storage = options?.deps?.storage;
  const isAuthenticatedFn = options?.deps?.isAuthenticatedFn ?? defaultIsAuthenticated;
  const ledger = readPendingStorageCleanupLedger(storage);

  if (ledger.length === 0) {
    return {
      sweptCount: 0,
      deletedCount: 0,
      prunedCommittedCount: 0,
      failedPaths: [],
      remainingCount: 0,
    };
  }

  const { committedCatalogTargets, sweepableTargets, retainedEntries } =
    partitionPendingStorageLedger(ledger, activeProducts, {
      activeSessionKeys: options?.activeSessionKeys,
      minStagedAgeMs: options?.minStagedAgeMs ?? DEFAULT_STAGED_ORPHAN_GRACE_MS,
      maxRetries: options?.maxRetries ?? DEFAULT_MAX_CLEANUP_RETRIES,
      nowMs: options?.nowMs,
    });

  if (committedCatalogTargets.length > 0) {
    commitStorageUploads(committedCatalogTargets, storage);
  }

  if (sweepableTargets.length === 0 || !isAuthenticatedFn()) {
    return {
      sweptCount: 0,
      deletedCount: 0,
      prunedCommittedCount: committedCatalogTargets.length,
      failedPaths: [],
      remainingCount: readPendingStorageCleanupLedger(storage).length,
    };
  }

  const cleanupResult = await cleanupProductMediaTargets(
    sweepableTargets.map((entry) => ({
      url: entry.url,
      storagePath: entry.storagePath,
    })),
    {
      queueFailuresForRetry: true,
      reason: 'failed_cleanup',
      deps: options?.deps,
    }
  );

  return {
    sweptCount: sweepableTargets.length,
    deletedCount: cleanupResult.deletedCount,
    prunedCommittedCount: committedCatalogTargets.length,
    failedPaths: cleanupResult.failedPaths,
    remainingCount: Math.max(retainedEntries.length, readPendingStorageCleanupLedger(storage).length),
  };
}

/**
 * Safely deletes removed Firebase Storage files when an admin removes photos from a product.
 * Gracefully ignores external URLs, inline Base64 data URLs, missing files (`storage/object-not-found`),
 * unconfigured buckets, or permission/network errors while reporting failed paths explicitly.
 */
export async function cleanupRemovedProductMedia(
  removedUrls: readonly string[],
  options?: CleanupTargetsOptions
): Promise<MediaCleanupResult> {
  if (!Array.isArray(removedUrls) || removedUrls.length === 0) {
    return {
      attemptedCount: 0,
      deletedCount: 0,
      skippedCount: 0,
      failedPaths: [],
      queuedRetryCount: 0,
    };
  }
  return cleanupProductMediaTargets(
    removedUrls.map((url) => ({ url })),
    options
  );
}

