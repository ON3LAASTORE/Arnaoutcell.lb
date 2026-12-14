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
  probeFirestoreAvailability,
  withTimeout,
} from '../utils/firestoreQuotaHelpers';
import { getApiFetchCredentials, resolveApiUrl } from '../utils/apiUrlHelpers';

export const SHARED_WISHLISTS_COLLECTION = 'shared_wishlists';
const LOCAL_SHARED_WISHLISTS_STORAGE_KEY = 'arnaout_shared_wishlists_v1';

export interface SharedWishlistRecord {
  id: string;
  productIds: string[];
  itemCount: number;
  lang: Language;
  createdAt: string;
  persistedToFirestore?: boolean;
  persistedToServer?: boolean;
}

export interface CreateSharedWishlistResult {
  success: boolean;
  shareId: string;
  shareUrl: string;
  productIds: string[];
  persistedToFirestore: boolean;
  persistedToServer?: boolean;
  usedUrlFallback: boolean;
  errorMessage?: string;
}

export interface LoadSharedWishlistResult {
  found: boolean;
  record: SharedWishlistRecord | null;
  source: 'firestore' | 'server' | 'local-cache' | 'url-fallback' | 'not-found';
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

async function persistSharedWishlistToServer(
  record: SharedWishlistRecord,
  customFetch?: typeof fetch
): Promise<boolean> {
  const resolvedFetch =
    customFetch ?? (typeof window !== 'undefined' && typeof fetch === 'function' ? fetch : undefined);
  if (!resolvedFetch) return false;

  try {
    const url = resolveApiUrl('/api/wishlists');
    const res = await withTimeout(
      resolvedFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: getApiFetchCredentials(url),
        body: JSON.stringify({
          id: record.id,
          productIds: record.productIds,
          lang: record.lang,
          createdAt: record.createdAt,
        }),
      }),
      3000,
      'Server wishlist persistence timed out.'
    );
    if (!res.ok) return false;
    const data = (await res.json().catch(() => null)) as { success?: boolean } | null;
    return data?.success !== false;
  } catch {
    return false;
  }
}

async function fetchSharedWishlistFromServer(
  shareId: string,
  customFetch?: typeof fetch
): Promise<SharedWishlistRecord | null> {
  const resolvedFetch =
    customFetch ?? (typeof window !== 'undefined' && typeof fetch === 'function' ? fetch : undefined);
  if (!resolvedFetch) return null;

  try {
    const url = resolveApiUrl(`/api/wishlists/${encodeURIComponent(shareId)}`);
    const res = await withTimeout(
      resolvedFetch(url, {
        method: 'GET',
        cache: 'no-store',
        credentials: getApiFetchCredentials(url),
      }),
      2500,
      'Server wishlist lookup timed out.'
    );
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as {
      found?: boolean;
      record?: Partial<SharedWishlistRecord> | null;
    } | null;
    if (!data?.found || !data.record || !Array.isArray(data.record.productIds)) {
      return null;
    }
    const cleanIds = sanitizeSharedProductIds(data.record.productIds);
    if (cleanIds.length === 0) return null;
    return {
      id: shareId,
      productIds: cleanIds,
      itemCount: cleanIds.length,
      lang: data.record.lang === 'ar' ? 'ar' : 'en',
      createdAt:
        typeof data.record.createdAt === 'string' && data.record.createdAt.trim()
          ? data.record.createdAt
          : new Date().toISOString(),
      persistedToServer: true,
    };
  } catch {
    return null;
  }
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
    const hasDurableCopy =
      cachedExisting.persistedToFirestore !== false || cachedExisting.persistedToServer === true;
    return {
      shareId: cachedExisting.id,
      shareUrl: buildSharedWishlistUrl(
        origin,
        cachedExisting.id,
        hasDurableCopy ? undefined : cachedExisting.productIds
      ),
      productIds: cachedExisting.productIds,
      fromCache: true,
    };
  }

  const shareId = generateWishlistShareId();
  // Server `/api/wishlists` persists snapshots cleanly across browsers without URL `?items=` bloat
  const useUrlFallback = typeof window === 'undefined';
  return {
    shareId,
    shareUrl: buildSharedWishlistUrl(origin, shareId, useUrlFallback ? cleanIds : undefined),
    productIds: cleanIds,
    fromCache: false,
  };
}

/**
 * Generates a unique public wishlist snapshot on the store server (`/api/wishlists`) and
 * Cloud Firestore (`shared_wishlists/{shareId}`), returning a clean `/wishlist?share=<shareId>` link.
 * Falls back gracefully to URL-encoded item IDs if offline and server storage is unreachable.
 */
export async function createSharedWishlistSnapshot(params: {
  productIds: readonly string[];
  lang: Language;
  origin?: string;
  shareId?: string;
  fetchFn?: typeof fetch;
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
      persistedToServer: false,
      usedUrlFallback: false,
      errorMessage:
        lang === 'ar'
          ? 'لا توجد منتجات في المفضلة لمشاركتها.'
          : 'Add at least one product to your wishlist before sharing.',
    };
  }

  // Reuse cached snapshot if this exact wishlist already has a durable server or cloud snapshot
  const cachedExisting = findMatchingLocalSnapshot(cleanIds, lang);
  if (
    cachedExisting &&
    (cachedExisting.persistedToFirestore !== false || cachedExisting.persistedToServer === true)
  ) {
    return {
      success: true,
      shareId: cachedExisting.id,
      shareUrl: buildSharedWishlistUrl(origin, cachedExisting.id),
      productIds: cachedExisting.productIds,
      persistedToFirestore: cachedExisting.persistedToFirestore !== false,
      persistedToServer: Boolean(cachedExisting.persistedToServer),
      usedUrlFallback: false,
    };
  }

  const shareId = isValidWishlistShareId(params.shareId)
    ? params.shareId.trim()
    : cachedExisting?.id || generateWishlistShareId();
  const payload: SharedWishlistRecord = {
    id: shareId,
    productIds: cleanIds,
    itemCount: cleanIds.length,
    lang,
    createdAt: new Date().toISOString(),
  };

  // Persist durably to Express store server first so cross-browser sharing always works immediately
  const persistedToServer = await persistSharedWishlistToServer(payload, params.fetchFn);

  let persistedToFirestore = false;
  const documentPath = `${SHARED_WISHLISTS_COLLECTION}/${shareId}`;
  const availability = await probeFirestoreAvailability({ fetchFn: params.fetchFn });

  if (availability.available && !isFirestoreInQuotaCooldown()) {
    try {
      await withTimeout(
        setDoc(doc(db, SHARED_WISHLISTS_COLLECTION, shareId), payload),
        3000,
        'Shared wishlist Firestore write timed out.'
      );
      persistedToFirestore = true;
    } catch (err) {
      if (isFirestoreQuotaExceededError(err)) {
        markFirestoreQuotaExceeded();
      } else if (isFirestorePermissionError(err) && !persistedToServer) {
        handleFirestoreError(err, OperationType.CREATE, documentPath);
      } else if (!isFirestoreNetworkError(err)) {
        console.warn('Shared wishlist Firestore write fallback activated:', err);
      }
    }
  }

  const durablyStored = persistedToServer || persistedToFirestore;
  saveLocalSharedWishlist({
    ...payload,
    persistedToFirestore,
    persistedToServer,
  });

  return {
    success: true,
    shareId,
    shareUrl: buildSharedWishlistUrl(origin, shareId, durablyStored ? undefined : cleanIds),
    productIds: cleanIds,
    persistedToFirestore,
    persistedToServer,
    usedUrlFallback: !durablyStored,
  };
}

/**
 * Loads a public shared wishlist snapshot by `shareId` from server store, Firestore (when available),
 * local cache, or URL `fallbackItemIds` recovery.
 */
export async function loadSharedWishlistSnapshot(
  shareId: string | null | undefined,
  fallbackItemIds: readonly string[] = [],
  options?: { fetchFn?: typeof fetch }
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
    // 1. Check durable server store first (works across browsers and incognito sessions in <15ms)
    const serverRecord = await fetchSharedWishlistFromServer(validShareId, options?.fetchFn);
    if (serverRecord) {
      saveLocalSharedWishlist(serverRecord);
      return {
        found: true,
        record: serverRecord,
        source: 'server',
      };
    }

    const localMap = readLocalSharedWishlists();
    const localRecord = localMap[validShareId];

    // 2. Check Firestore only if probe confirms read capacity is healthy
    const availability = await probeFirestoreAvailability({ fetchFn: options?.fetchFn });
    if (availability.available && !isFirestoreInQuotaCooldown()) {
      const documentPath = `${SHARED_WISHLISTS_COLLECTION}/${validShareId}`;
      try {
        const snap = await withTimeout(
          getDoc(doc(db, SHARED_WISHLISTS_COLLECTION, validShareId)),
          3500,
          'Shared wishlist Firestore read timed out.'
        );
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
              persistedToFirestore: true,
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
        if (isFirestoreQuotaExceededError(err)) {
          markFirestoreQuotaExceeded();
        } else if (isFirestorePermissionError(err)) {
          handleFirestoreError(err, OperationType.GET, documentPath);
        }
      }
    }

    // 3. Local browser cache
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

  // 4. URL query `?items=...` recovery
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
