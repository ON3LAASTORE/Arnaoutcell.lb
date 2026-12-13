import { auth } from '../firebase';
import { isFirebaseStorageUrl, MediaCleanupTarget } from '../utils/productMediaHelpers';
import { deleteFirebaseStorageObject } from './firebaseStorageService';

export interface MediaCleanupResult {
  attemptedCount: number;
  deletedCount: number;
  skippedCount: number;
  failedPaths: string[];
}

/**
 * Deletes removed or rolled-back Firebase Storage objects by explicit `storagePath` first,
 * falling back to Firebase Storage download URLs. Reports exact counts and failed paths cleanly.
 */
export async function cleanupProductMediaTargets(
  targets: readonly MediaCleanupTarget[]
): Promise<MediaCleanupResult> {
  if (!Array.isArray(targets) || targets.length === 0) {
    return { attemptedCount: 0, deletedCount: 0, skippedCount: 0, failedPaths: [] };
  }

  const deduped = new Map<string, MediaCleanupTarget>();
  for (const t of targets) {
    if (!t) continue;
    const cleanPath = typeof t.storagePath === 'string' ? t.storagePath.trim() : '';
    const cleanUrl = typeof t.url === 'string' ? t.url.trim() : '';
    const isFirebaseTarget =
      (cleanPath && cleanPath.startsWith('products/')) ||
      (cleanUrl && isFirebaseStorageUrl(cleanUrl));
    if (!isFirebaseTarget) continue;
    const key = cleanPath || cleanUrl;
    if (!deduped.has(key)) {
      deduped.set(key, { url: cleanUrl || undefined, storagePath: cleanPath || undefined });
    }
  }

  const firebaseTargets = Array.from(deduped.values());
  const skippedFromFilter = targets.length - firebaseTargets.length;
  if (firebaseTargets.length === 0 || !auth.currentUser) {
    return {
      attemptedCount: 0,
      deletedCount: 0,
      skippedCount: targets.length,
      failedPaths: [],
    };
  }

  let deletedCount = 0;
  let skippedMissing = 0;
  const failedPaths: string[] = [];

  await Promise.all(
    firebaseTargets.map(async (target) => {
      const outcome = await deleteFirebaseStorageObject(target);
      if (outcome.deleted) {
        deletedCount += 1;
      } else if (outcome.skipped) {
        skippedMissing += 1;
      } else {
        const label = target.storagePath || target.url || 'unknown-object';
        failedPaths.push(label);
        console.warn(`Storage cleanup warning for ${label}:`, outcome.error);
      }
    })
  );

  return {
    attemptedCount: firebaseTargets.length,
    deletedCount,
    skippedCount: skippedFromFilter + skippedMissing,
    failedPaths,
  };
}

/**
 * Safely deletes removed Firebase Storage files when an admin removes photos from a product.
 * Gracefully ignores external URLs, inline Base64 data URLs, missing files (`storage/object-not-found`),
 * unconfigured buckets, or permission/network errors while reporting failed paths explicitly.
 */
export async function cleanupRemovedProductMedia(
  removedUrls: readonly string[]
): Promise<MediaCleanupResult> {
  if (!Array.isArray(removedUrls) || removedUrls.length === 0) {
    return { attemptedCount: 0, deletedCount: 0, skippedCount: 0, failedPaths: [] };
  }
  return cleanupProductMediaTargets(removedUrls.map((url) => ({ url })));
}
