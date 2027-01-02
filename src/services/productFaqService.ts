import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  classifyFirestoreError,
  isFirestoreInQuotaCooldown,
  markFirestoreQuotaExceeded,
  probeFirestoreAvailability,
  shouldLogFirestoreQuotaWarning,
  withTimeout,
} from '../utils/firestoreQuotaHelpers';
import { safeStorageSetItem } from '../utils/storageQuotaHelpers';
import {
  cleanProductFaqForFirestore,
  DEFAULT_PRODUCT_FAQS,
  isValidProductFaqId,
  normalizeFaqTopic,
  ProductFaqRecord,
} from '../utils/productFaqHelpers';

export const PRODUCT_FAQS_COLLECTION = 'product_faqs';
export const PRODUCT_FAQS_CACHE_KEY = 'onalaa_product_faqs_cache_v1';
const DEFAULT_FAQ_CACHE_TTL_MS = 30 * 60 * 1000;
const FIRESTORE_FAQS_DOC_LIMIT = 50;

interface FaqCacheEnvelope {
  data: ProductFaqRecord[];
  fetchedAt: number;
  source: 'firestore' | 'local';
}

export interface FetchProductFaqsResult {
  faqs: ProductFaqRecord[];
  source: 'firestore' | 'cache' | 'local';
  fromCache: boolean;
}

export interface ProductFaqServiceDeps {
  fetchCloudDocs?: () => Promise<ProductFaqRecord[]>;
  storage?: Storage | null;
  now?: () => number;
  isQuotaLimited?: () => boolean;
  onQuotaExceeded?: () => void;
  onPermissionError?: (error: unknown, path: string) => never | void;
  ttlMs?: number;
}

let inMemoryFaqCache: FaqCacheEnvelope | null = null;
let inFlightFaqRequest: Promise<FetchProductFaqsResult> | null = null;

function resolveStorage(customStorage?: Storage | null): Storage | null {
  if (customStorage !== undefined) {
    return customStorage;
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Restricted storage environment
  }
  return null;
}

export function clearProductFaqServiceCache(customStorage?: Storage | null): void {
  inMemoryFaqCache = null;
  inFlightFaqRequest = null;
  const storage = resolveStorage(customStorage);
  if (storage) {
    try {
      storage.removeItem(PRODUCT_FAQS_CACHE_KEY);
    } catch {
      // Ignore storage removal errors
    }
  }
}

export function mapFirestoreDocToProductFaq(
  docId: string,
  data: Record<string, unknown>
): ProductFaqRecord | null {
  const safeId =
    typeof data.id === 'string' && isValidProductFaqId(data.id)
      ? data.id.trim()
      : isValidProductFaqId(docId)
      ? docId.trim()
      : '';

  if (!safeId) return null;

  const questionEn =
    typeof data.questionEn === 'string' ? data.questionEn.trim() : '';
  const questionAr =
    typeof data.questionAr === 'string' ? data.questionAr.trim() : '';
  const answerEn =
    typeof data.answerEn === 'string' ? data.answerEn.trim() : '';
  const answerAr =
    typeof data.answerAr === 'string' ? data.answerAr.trim() : '';

  if (!questionEn && !questionAr) return null;
  if (!answerEn && !answerAr) return null;

  const rawOrder = Number(data.displayOrder);
  const displayOrder =
    Number.isFinite(rawOrder) && rawOrder >= 0
      ? Math.min(10000, Math.round(rawOrder))
      : 100;

  return {
    id: safeId,
    questionEn: questionEn || questionAr,
    questionAr: questionAr || questionEn,
    answerEn: answerEn || answerAr,
    answerAr: answerAr || answerEn,
    topic: normalizeFaqTopic(data.topic),
    productId:
      typeof data.productId === 'string' && isValidProductFaqId(data.productId)
        ? data.productId.trim()
        : undefined,
    category:
      typeof data.category === 'string' && data.category.trim().length > 0
        ? data.category.trim().slice(0, 64)
        : undefined,
    displayOrder,
    isPublished: typeof data.isPublished === 'boolean' ? data.isPublished : true,
    updatedAt:
      typeof data.updatedAt === 'string' && data.updatedAt.trim().length > 0
        ? data.updatedAt.trim()
        : undefined,
  };
}

function readLocalFaqCache(
  storage: Storage | null,
  nowMs: number,
  ttlMs: number
): { envelope: FaqCacheEnvelope; isFresh: boolean } | null {
  if (inMemoryFaqCache) {
    return {
      envelope: inMemoryFaqCache,
      isFresh: nowMs - inMemoryFaqCache.fetchedAt < ttlMs,
    };
  }
  if (!storage) return null;
  try {
    const raw = storage.getItem(PRODUCT_FAQS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FaqCacheEnvelope>;
    if (
      parsed &&
      Array.isArray(parsed.data) &&
      typeof parsed.fetchedAt === 'number' &&
      Number.isFinite(parsed.fetchedAt)
    ) {
      const envelope: FaqCacheEnvelope = {
        data: parsed.data as ProductFaqRecord[],
        fetchedAt: parsed.fetchedAt,
        source: parsed.source === 'firestore' ? 'firestore' : 'local',
      };
      inMemoryFaqCache = envelope;
      return {
        envelope,
        isFresh: nowMs - envelope.fetchedAt < ttlMs,
      };
    }
  } catch {
    // Ignore corrupted storage cache
  }
  return null;
}

function writeLocalFaqCache(
  data: ProductFaqRecord[],
  source: 'firestore' | 'local',
  storage: Storage | null,
  nowMs: number
): void {
  const envelope: FaqCacheEnvelope = {
    data,
    fetchedAt: nowMs,
    source,
  };
  inMemoryFaqCache = envelope;
  if (storage) {
    safeStorageSetItem(storage, PRODUCT_FAQS_CACHE_KEY, JSON.stringify(envelope));
  }
}

async function defaultFetchCloudFaqDocs(): Promise<ProductFaqRecord[]> {
  const availability = await probeFirestoreAvailability();
  if (availability.quotaExceeded || isFirestoreInQuotaCooldown()) {
    const err = new Error('Firestore daily read quota reached.') as Error & { code?: string };
    err.code = 'resource-exhausted';
    throw err;
  }
  if (!availability.available) {
    const err = new Error('Firestore is currently unavailable.') as Error & { code?: string };
    err.code = 'unavailable';
    throw err;
  }
  const colRef = collection(db, PRODUCT_FAQS_COLLECTION);
  const q = query(
    colRef,
    where('isPublished', '==', true),
    limit(FIRESTORE_FAQS_DOC_LIMIT)
  );
  const snapshot = await withTimeout(getDocs(q), 3500, 'Product FAQs Firestore read timed out.');
  const docs: ProductFaqRecord[] = [];
  snapshot.forEach((docSnap) => {
    const mapped = mapFirestoreDocToProductFaq(
      docSnap.id,
      docSnap.data() as Record<string, unknown>
    );
    if (mapped) {
      docs.push(mapped);
    }
  });
  return docs;
}

function defaultPermissionHandler(error: unknown, path: string): never {
  return handleFirestoreError(error, OperationType.LIST, path);
}

/**
 * Fetches published product FAQs from Firestore (`product_faqs` collection),
 * with 30-minute TTL caching, request deduplication, quota cooldown protection,
 * and automatic fallback to cached/local FAQ configuration.
 */
export async function fetchPublishedProductFaqs(
  options?: { forceRefresh?: boolean },
  deps: ProductFaqServiceDeps = {}
): Promise<FetchProductFaqsResult> {
  const nowFn = deps.now ?? (() => Date.now());
  const ttlMs = Math.max(1000, deps.ttlMs ?? DEFAULT_FAQ_CACHE_TTL_MS);
  const storage = resolveStorage(deps.storage);
  const isQuotaLimited = deps.isQuotaLimited ?? isFirestoreInQuotaCooldown;
  const onQuotaExceeded = deps.onQuotaExceeded ?? markFirestoreQuotaExceeded;
  const onPermissionError = deps.onPermissionError ?? defaultPermissionHandler;
  const fetchCloudDocs = deps.fetchCloudDocs ?? defaultFetchCloudFaqDocs;
  const forceRefresh = Boolean(options?.forceRefresh);
  const nowMs = nowFn();

  const cached = readLocalFaqCache(storage, nowMs, ttlMs);
  if (!forceRefresh && cached && cached.isFresh) {
    return {
      faqs: cached.envelope.data,
      source: cached.envelope.source === 'firestore' ? 'cache' : 'local',
      fromCache: true,
    };
  }

  if (!forceRefresh && isQuotaLimited()) {
    if (cached) {
      return {
        faqs: cached.envelope.data,
        source: 'cache',
        fromCache: true,
      };
    }
    return {
      faqs: [],
      source: 'local',
      fromCache: true,
    };
  }

  const useSharedInFlight = Object.keys(deps).length === 0;
  if (useSharedInFlight && !forceRefresh && inFlightFaqRequest) {
    return inFlightFaqRequest;
  }

  const runFetch = async (): Promise<FetchProductFaqsResult> => {
    try {
      const cloudDocs = await fetchCloudDocs();
      writeLocalFaqCache(cloudDocs, 'firestore', storage, nowFn());
      return {
        faqs: cloudDocs,
        source: cloudDocs.length > 0 ? 'firestore' : 'local',
        fromCache: false,
      };
    } catch (error) {
      const category = classifyFirestoreError(error);
      if (category === 'quota') {
        onQuotaExceeded();
        if (shouldLogFirestoreQuotaWarning('product_faqs')) {
          console.warn('Firestore quota reached while loading product FAQs; using local config.');
        }
        return {
          faqs: cached?.envelope.data ?? [],
          source: cached ? 'cache' : 'local',
          fromCache: true,
        };
      }
      if (category === 'permission') {
        onPermissionError(error, PRODUCT_FAQS_COLLECTION);
        return {
          faqs: cached?.envelope.data ?? [],
          source: cached ? 'cache' : 'local',
          fromCache: true,
        };
      }
      if (category === 'network') {
        return {
          faqs: cached?.envelope.data ?? [],
          source: cached ? 'cache' : 'local',
          fromCache: true,
        };
      }
      if (shouldLogFirestoreQuotaWarning('product_faqs_network')) {
        console.warn('Firestore product FAQs fetch unavailable; falling back to local config.');
      }
      return {
        faqs: cached?.envelope.data ?? [],
        source: cached ? 'cache' : 'local',
        fromCache: true,
      };
    } finally {
      if (useSharedInFlight) {
        inFlightFaqRequest = null;
      }
    }
  };

  const promise = runFetch();
  if (useSharedInFlight) {
    inFlightFaqRequest = promise;
  }
  return promise;
}

/**
 * Admin-gated helper to persist or update a Product FAQ record in Firestore.
 */
export async function saveProductFaqToCloud(
  faq: Partial<ProductFaqRecord> & { id: string }
): Promise<void> {
  if (!isValidProductFaqId(faq.id)) {
    throw new Error('Invalid FAQ document identifier.');
  }
  const cleanPayload = cleanProductFaqForFirestore({
    ...faq,
    updatedAt: faq.updatedAt || new Date().toISOString(),
  });
  const docRef = doc(db, PRODUCT_FAQS_COLLECTION, cleanPayload.id as string);
  try {
    await setDoc(docRef, cleanPayload, { merge: true });
    clearProductFaqServiceCache();
  } catch (error) {
    const category = classifyFirestoreError(error);
    if (category === 'permission') {
      handleFirestoreError(error, OperationType.WRITE, `${PRODUCT_FAQS_COLLECTION}/${faq.id}`);
    }
    throw error;
  }
}

/**
 * Seeds default storefront FAQs into `product_faqs` for admin customization.
 */
export async function seedDefaultProductFaqsToCloud(): Promise<number> {
  let saved = 0;
  for (const faq of DEFAULT_PRODUCT_FAQS) {
    await saveProductFaqToCloud(faq);
    saved += 1;
  }
  return saved;
}
