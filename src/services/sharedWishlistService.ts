import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Language } from '../types';
import {
  buildSharedWishlistUrl,
  generateWishlistShareId,
  isValidWishlistShareId,
  sanitizeSharedProductIds,
} from '../utils/wishlistHelpers';
import {
  isFirestoreInQuotaCooldown,
  isFirestoreNetworkError,
  isFirestorePermissionError,
  isFirestoreQuotaExceededError,
  markFirestoreQuotaExceeded,
} from '../utils/firestoreQuotaHelpers';

export const SHARED_WISHLISTS_COLLECTION = 'shared_wishlists';
const LOCAL_SHARED_WISHLISTS_STORAGE_KEY = 'arnaout_shared_wishlists_v1';

export interface SharedWishlistRecord {
  id: string;
  productIds: string[];
  itemCount: number;
  lang: Language;
  createdAt: string;
  persistedToFirestore?: boolean;
}

export interface CreateSharedWishlistResult {
  success: boolean;
  shareId: string;
  shareUrl: string;
  productIds: string[];
  persistedToFirestore: boolean;
  usedUrlFallback: boolean;
  errorMessage?: string;
}

export interface LoadSharedWishlistResult {
  found: boolean;
  record: SharedWishlistRecord | null;
  source: 'firestore' | 'local-cache' | 'url-fallback' | 'not-found';
  errorMessage?: string;
}

function readLocalSharedWishlists(): Record<string, SharedWishlistRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_SHARED_WISHLISTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, SharedWishlistRecord>;
  } catch {
    return {};
  }
}

function saveLocalSharedWishlist(record: SharedWishlistRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = readLocalSharedWishlists();
    const entries = Object.entries(existing).filter(([id]) => id !== record.id);
    entries.push([record.id, record]);
    // Keep most recent 25 snapshots in local storage cache
    const bounded = Object.fromEntries(entries.slice(-25));
    window.localStorage.setItem(LOCAL_SHARED_WISHLISTS_STORAGE_KEY, JSON.stringify(bounded));
  } catch {
    // Non-critical cache failure
  }
}

function findMatchingLocalSnapshot(
  productIds: readonly string[],
  lang: Language
): SharedWishlistRecord | null {
  const cleanKey = productIds.join(',');
  const existing = readLocalSharedWishlists();
  for (const record of Object.values(existing)) {
    if (
      record &&
      isValidWishlistShareId(record.id) &&
      Array.isArray(record.productIds) &&
      record.productIds.join(',') === cleanKey &&
      record.lang === lang
    ) {
      return record;
    }
  }
  return null;
}

function resolveOrigin(explicitOrigin?: string): string {
  if (explicitOrigin && explicitOrigin.trim()) {
    return explicitOrigin.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return '';
}

/**
 * Synchronously resolves an existing cached snapshot ID or prepares a fresh shareId + URL
 * inside a live click handler before any async network awaits expire browser user-gesture activation.
 */
export function prepareSharedWishlistDraft(params: {
  productIds: readonly string[];
  lang: Language;
  origin?: string;
}): {
  shareId: string;
  shareUrl: string;
  productIds: string[];
  fromCache: boolean;
} {
  const cleanIds = sanitizeSharedProductIds(params.productIds);
  const lang: Language = params.lang === 'ar' ? 'ar' : 'en';
  const origin = resolveOrigin(params.origin);

  if (cleanIds.length === 0) {
    return {
      shareId: '',
      shareUrl: buildSharedWishlistUrl(origin, ''),
      productIds: [],
      fromCache: false,
    };
  }

  const cachedExisting = findMatchingLocalSnapshot(cleanIds, lang);
  if (cachedExisting) {
    const needsFallback = cachedExisting.persistedToFirestore === false;
    return {
      shareId: cachedExisting.id,
      shareUrl: buildSharedWishlistUrl(
        origin,
        cachedExisting.id,
        needsFallback ? cachedExisting.productIds : undefined
      ),
      productIds: cachedExisting.productIds,
      fromCache: true,
    };
  }

  const shareId = generateWishlistShareId();
  const useUrlFallback = isFirestoreInQuotaCooldown();
  return {
    shareId,
    shareUrl: buildSharedWishlistUrl(origin, shareId, useUrlFallback ? cleanIds : undefined),
    productIds: cleanIds,
    fromCache: false,
  };
}

/**
 * Generates a unique public wishlist snapshot in Firestore (`shared_wishlists/{shareId}`)
 * and returns a shareable URL (`/wishlist?share=<shareId>`). Gracefully falls back to
 * local cache + URL-encoded item IDs if offline or if Firestore quota is temporarily exceeded.
 */
export async function createSharedWishlistSnapshot(params: {
  productIds: readonly string[];
  lang: Language;
  origin?: string;
  shareId?: string;
}): Promise<CreateSharedWishlistResult> {
  const cleanIds = sanitizeSharedProductIds(params.productIds);
  const lang: Language = params.lang === 'ar' ? 'ar' : 'en';
  const origin = resolveOrigin(params.origin);

  if (cleanIds.length === 0) {
    return {
      success: false,
      shareId: '',
      shareUrl: buildSharedWishlistUrl(origin, ''),
      productIds: [],
      persistedToFirestore: false,
      usedUrlFallback: false,
      errorMessage:
        lang === 'ar'
          ? 'لا توجد منتجات في المفضلة لمشاركتها.'
          : 'Add at least one product to your wishlist before sharing.',
    };
  }

  // Reuse cached snapshot if this exact wishlist was already shared in this browser
  const cachedExisting = findMatchingLocalSnapshot(cleanIds, lang);
  if (cachedExisting && cachedExisting.persistedToFirestore !== false) {
    return {
      success: true,
      shareId: cachedExisting.id,
      shareUrl: buildSharedWishlistUrl(origin, cachedExisting.id),
      productIds: cachedExisting.productIds,
      persistedToFirestore: true,
      usedUrlFallback: false,
    };
  }

  const shareId = isValidWishlistShareId(params.shareId)
    ? params.shareId.trim()
    : cachedExisting?.id || generateWishlistShareId();
  const payload = {
    id: shareId,
    productIds: cleanIds,
    itemCount: cleanIds.length,
    lang,
    createdAt: new Date().toISOString(),
  };

  if (isFirestoreInQuotaCooldown()) {
    saveLocalSharedWishlist({ ...payload, persistedToFirestore: false });
    return {
      success: true,
      shareId,
      shareUrl: buildSharedWishlistUrl(origin, shareId, cleanIds),
      productIds: cleanIds,
      persistedToFirestore: false,
      usedUrlFallback: true,
    };
  }

  const documentPath = `${SHARED_WISHLISTS_COLLECTION}/${shareId}`;

  try {
    await setDoc(doc(db, SHARED_WISHLISTS_COLLECTION, shareId), payload);
    saveLocalSharedWishlist({ ...payload, persistedToFirestore: true });
    return {
      success: true,
      shareId,
      shareUrl: buildSharedWishlistUrl(origin, shareId),
      productIds: cleanIds,
      persistedToFirestore: true,
      usedUrlFallback: false,
    };
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.CREATE, documentPath);
    }

    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
    } else if (!isFirestoreNetworkError(err)) {
      console.warn('Shared wishlist Firestore write fallback activated:', err);
    }

    saveLocalSharedWishlist({ ...payload, persistedToFirestore: false });
    return {
      success: true,
      shareId,
      shareUrl: buildSharedWishlistUrl(origin, shareId, cleanIds),
      productIds: cleanIds,
      persistedToFirestore: false,
      usedUrlFallback: true,
    };
  }
}

/**
 * Loads a public shared wishlist snapshot by `shareId` from Firestore (with local cache and
 * optional URL `fallbackItemIds` recovery if offline or under quota cooldown).
 */
export async function loadSharedWishlistSnapshot(
  shareId: string | null | undefined,
  fallbackItemIds: readonly string[] = []
): Promise<LoadSharedWishlistResult> {
  const cleanFallback = sanitizeSharedProductIds(fallbackItemIds);
  const validShareId = isValidWishlistShareId(shareId) ? shareId.trim() : null;

  if (!validShareId && cleanFallback.length === 0) {
    return {
      found: false,
      record: null,
      source: 'not-found',
    };
  }

  if (validShareId) {
    const localMap = readLocalSharedWishlists();
    const localRecord = localMap[validShareId];

    if (!isFirestoreInQuotaCooldown()) {
      const documentPath = `${SHARED_WISHLISTS_COLLECTION}/${validShareId}`;
      try {
        const snap = await getDoc(doc(db, SHARED_WISHLISTS_COLLECTION, validShareId));
        if (snap.exists()) {
          const data = snap.data() as Partial<SharedWishlistRecord>;
          const remoteIds = sanitizeSharedProductIds(
            Array.isArray(data.productIds) ? data.productIds : []
          );
          if (remoteIds.length > 0) {
            const record: SharedWishlistRecord = {
              id: validShareId,
              productIds: remoteIds,
              itemCount: remoteIds.length,
              lang: data.lang === 'ar' ? 'ar' : 'en',
              createdAt:
                typeof data.createdAt === 'string' && data.createdAt.trim()
                  ? data.createdAt
                  : new Date().toISOString(),
            };
            saveLocalSharedWishlist(record);
            return {
              found: true,
              record,
              source: 'firestore',
            };
          }
        }
      } catch (err) {
        if (isFirestorePermissionError(err)) {
          handleFirestoreError(err, OperationType.GET, documentPath);
        }
        if (isFirestoreQuotaExceededError(err)) {
          markFirestoreQuotaExceeded();
        }
      }
    }

    if (localRecord && Array.isArray(localRecord.productIds) && localRecord.productIds.length > 0) {
      return {
        found: true,
        record: {
          ...localRecord,
          productIds: sanitizeSharedProductIds(localRecord.productIds),
        },
        source: 'local-cache',
      };
    }
  }

  if (cleanFallback.length > 0) {
    return {
      found: true,
      record: {
        id: validShareId || 'shared',
        productIds: cleanFallback,
        itemCount: cleanFallback.length,
        lang: 'en',
        createdAt: new Date().toISOString(),
      },
      source: 'url-fallback',
    };
  }

  return {
    found: false,
    record: null,
    source: 'not-found',
  };
}
