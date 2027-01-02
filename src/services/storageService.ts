import { Product, Category, Brand, MarketingVideo, Order, StoreSettings, OrderStatus, Review, SimulatedSmsNotification } from '../types';
import { Testimonial } from '../utils/testimonialHelpers';
import {
  INITIAL_CATEGORIES,
  INITIAL_BRANDS,
  INITIAL_PRODUCTS,
  INITIAL_MARKETING_VIDEOS,
  INITIAL_STORE_SETTINGS,
} from '../data/initialData';
import {
  getCachedServerCatalogOverlay,
  persistProductReviewToCloud,
  persistProductToCloud,
  removeLocalServerOverlayRecord,
  removeProductFromCloud,
  upsertLocalServerOverlayRecord,
} from './productFirestoreService';
import { invalidateProductAutocompleteCache } from './productAutocompleteService';
import {
  emitAdminSessionExpired,
  getAdminApiHeaders,
  getAdminApiToken,
  restoreAdminApiSession,
} from './authService';
import { sanitizeProductId } from '../utils/adminProductFormHelpers';
import {
  PRODUCT_UPLOAD_MAX_IMAGE_SIZE,
  validateImageFile,
} from '../utils/imageUploadHelpers';
import {
  PRODUCT_ATTACHMENT_MAX_SIZE,
  validateAttachmentFile,
} from './firebaseStorageService';
import {
  executeProductImageUploadTransport,
  ProductImageUploadProgressEvent,
  UploadTransportResult,
} from '../utils/productImageUploadTransport';
import {
  executeCatalogProductDeleteTransport,
  executeCatalogProductSaveTransport,
} from '../utils/catalogProductTransport';
import {
  persistCategoryToCloud,
  removeCategoryFromCloud,
} from './categoryFirestoreService';
import { db } from '../firebase';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { resolveStoreLogoUrl } from '../utils/storeSettingsHelpers';
import { hasLegacyScheduleText, migrateOpeningSchedule } from '../utils/storeSchedule';
import {
  safeStorageSetItem,
  compactStoreSettingsPayload,
  compactProductsProgressively,
  LEGACY_EVICTABLE_KEYS,
  SafeStorageSetResult,
} from '../utils/storageQuotaHelpers';
import { compressAndResizeProductImage, optimizeUploadedImage } from '../utils/imageCompression';
import {
  GALLERY_IMAGE_INLINE_MAX_DATA_URL_CHARS,
  GALLERY_IMAGE_INLINE_MAX_DIMENSION,
  GALLERY_IMAGE_MAX_DIMENSION,
  GALLERY_IMAGE_TARGET_MAX_BYTES,
} from '../utils/imageCompressionHelpers';
import {
  DEFAULT_FULL_RES_FALLBACK_IMAGE,
  resolveFullResolutionImageUrl,
} from '../utils/imageResolutionHelpers';
import {
  extractAllProductMediaTargets,
  MediaCleanupTarget,
} from '../utils/productMediaHelpers';
import { commitStorageUploads, getCleanupTargetKey } from '../utils/storageCleanupHelpers';
import {
  cleanupProductMediaTargets,
  ProductMediaCleanupDeps,
  rollbackUploadedMediaOnWriteFailure,
} from './productMediaService';
import {
  getLocalProductFallbackByCategory,
  normalizeLocalAssetPath,
  recoverProductLocalImages,
} from '../utils/localAssetRecovery';
import {
  isFirestoreInQuotaCooldown,
  isFirestoreQuotaExceededError,
  markFirestoreQuotaExceeded,
} from '../utils/firestoreQuotaHelpers';
import { recordAdminActivity } from './activityLogService';
import {
  addProductReviewPure,
  applyOrderStockDelta,
  sanitizeFirestorePaymentMethod,
  stripUndefinedDeep,
} from '../utils/checkoutHelpers';
import { storefrontCache } from '../utils/storefrontCacheHelpers';
import { mergeSupplementalStoredProducts } from '../utils/catalogMergeHelpers';
import {
  SMS_SIMULATION_LOG_KEY,
  buildDeliverySmsSimulation,
  parseStoredSmsNotifications,
  shouldTriggerDeliverySms,
  upsertSmsNotification,
} from '../utils/smsNotificationHelpers';
import { getApiFetchCredentials, resolveApiUrl } from '../utils/apiUrlHelpers';

const memoryStorageFallback = new Map<string, string>();
const quotaFallbackKeys = new Set<string>();

function getStorageItem(key: string): string | null {
  if (typeof window === 'undefined') {
    return memoryStorageFallback.get(key) ?? null;
  }
  if (quotaFallbackKeys.has(key)) {
    return memoryStorageFallback.get(key) ?? localStorage.getItem(key) ?? null;
  }
  try {
    return localStorage.getItem(key) ?? memoryStorageFallback.get(key) ?? null;
  } catch {
    return memoryStorageFallback.get(key) ?? null;
  }
}

function setStorageItem(
  key: string,
  value: string,
  onQuotaRecovery?: () => string | string[] | null,
  evictableKeys?: string[]
): SafeStorageSetResult {
  memoryStorageFallback.set(key, value);
  if (typeof window === 'undefined') {
    return { ok: true, recovered: false, persistedValue: value };
  }
  const result = safeStorageSetItem(window.localStorage, key, value, {
    ...(evictableKeys ? { evictableKeys } : {}),
    onQuotaRecovery,
  });
  if (result.ok) {
    quotaFallbackKeys.delete(key);
  } else {
    quotaFallbackKeys.add(key);
  }
  return result;
}

const KEYS = {
  PRODUCTS: 'arnaout_cell_products_v2',
  DELETED_PRODUCT_IDS: 'arnaout_cell_deleted_product_ids_v1',
  CATEGORIES: 'arnaout_cell_categories_v2',
  BRANDS: 'arnaout_cell_brands_v2',
  VIDEOS: 'arnaout_cell_videos_v2',
  ORDERS: 'arnaout_cell_orders_v2',
  SETTINGS: 'arnaout_cell_settings_v2',
  WISHLIST: 'arnaout_cell_wishlist_v2',
  CART: 'arnaout_cell_cart_v2',
  TESTIMONIALS: 'arnaout_cell_testimonials_v2',
  REAL_LEDGER_RESET: 'arnaout_cell_real_ledger_reset_v1',
  SMS_SIMULATION_LOG: SMS_SIMULATION_LOG_KEY,
};

export const CATALOG_UPDATED_EVENT = 'onalaa:catalog-updated';

export function emitCatalogUpdatedEvent(detail?: { productId?: string; action?: 'save' | 'delete' }): void {
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CATALOG_UPDATED_EVENT, { detail }));
  }
}

export function getLocalDeletedProductIds(): string[] {
  try {
    const raw = getStorageItem(KEYS.DELETED_PRODUCT_IDS);
    const localIds: string[] = raw ? JSON.parse(raw) : [];
    const serverDeleted = getCachedServerCatalogOverlay().deletedIds || [];
    return Array.from(
      new Set(
        [...(Array.isArray(localIds) ? localIds : []), ...serverDeleted]
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter(Boolean)
      )
    );
  } catch {
    return getCachedServerCatalogOverlay().deletedIds || [];
  }
}

function addLocalDeletedProductId(productId: string): void {
  const next = Array.from(new Set([productId, ...getLocalDeletedProductIds()])).slice(0, 500);
  setStorageItem(KEYS.DELETED_PRODUCT_IDS, JSON.stringify(next));
}

function removeLocalDeletedProductId(productId: string): void {
  const next = getLocalDeletedProductIds().filter((id) => id !== productId);
  setStorageItem(KEYS.DELETED_PRODUCT_IDS, JSON.stringify(next));
}

const SEEDED_SAMPLE_ORDER_IDS = new Set([
  'OAA-2027-1001',
  'OAA-2027-1002',
  'OAA-2025-0412',
  'OAA-2026-0884',
]);

// Initialize if empty
export function initStorage(): void {
  if (typeof window === 'undefined') return;

  if (!getStorageItem(KEYS.PRODUCTS)) {
    setStorageItem(KEYS.PRODUCTS, JSON.stringify(INITIAL_PRODUCTS));
  } else {
    // Clean any legacy mock reviews from cached products
    try {
      const raw = getStorageItem(KEYS.PRODUCTS);
      if (raw) {
        const stored = JSON.parse(raw);
        if (Array.isArray(stored)) {
          let hasOldReviews = false;
          const cleaned = stored.map((p: Partial<Product>) => {
            if ((p.reviews && p.reviews.length > 0) || (p.reviewCount && p.reviewCount > 0)) {
              hasOldReviews = true;
              return { ...p, reviews: [], reviewCount: 0 };
            }
            return p;
          });
          if (hasOldReviews) {
            setStorageItem(KEYS.PRODUCTS, JSON.stringify(cleaned));
          }
        }
      }
    } catch (e) {
      // ignore
    }
  }

  if (!getStorageItem(KEYS.TESTIMONIALS)) {
    setStorageItem(KEYS.TESTIMONIALS, JSON.stringify([]));
  }
  if (!getStorageItem(KEYS.CATEGORIES)) {
    setStorageItem(KEYS.CATEGORIES, JSON.stringify(INITIAL_CATEGORIES));
  }
  if (!getStorageItem(KEYS.BRANDS)) {
    setStorageItem(KEYS.BRANDS, JSON.stringify(INITIAL_BRANDS));
  }
  if (!getStorageItem(KEYS.VIDEOS)) {
    setStorageItem(KEYS.VIDEOS, JSON.stringify(INITIAL_MARKETING_VIDEOS));
  }
  if (!getStorageItem(KEYS.SETTINGS)) {
    setStorageItem(KEYS.SETTINGS, JSON.stringify(INITIAL_STORE_SETTINGS));
  }
  if (!getStorageItem(KEYS.ORDERS)) {
    // Begin with an empty real orders ledger (0 recorded orders, 0 CRM entries)
    setStorageItem(KEYS.ORDERS, JSON.stringify([]));
    setStorageItem(KEYS.REAL_LEDGER_RESET, '1');
  } else if (!getStorageItem(KEYS.REAL_LEDGER_RESET)) {
    try {
      const existingRaw = getStorageItem(KEYS.ORDERS);
      const existingOrders: Order[] = existingRaw ? JSON.parse(existingRaw) : [];
      const realOnlyOrders = Array.isArray(existingOrders)
        ? existingOrders.filter((o) => o && !SEEDED_SAMPLE_ORDER_IDS.has(o.id))
        : [];
      setStorageItem(KEYS.ORDERS, JSON.stringify(realOnlyOrders));
      setStorageItem(KEYS.REAL_LEDGER_RESET, '1');
    } catch {
      setStorageItem(KEYS.ORDERS, JSON.stringify([]));
      setStorageItem(KEYS.REAL_LEDGER_RESET, '1');
    }
  }
}

// Products
export function getProducts(): Product[] {
  try {
    const raw = getStorageItem(KEYS.PRODUCTS);
    const parsed: Product[] = raw ? JSON.parse(raw) : [...INITIAL_PRODUCTS];
    const seedById = new Map(INITIAL_PRODUCTS.map((p) => [p.id, p]));
    const cachedProducts = storefrontCache.readEntry<Product[]>('products')?.data;
    const cachedById = new Map(
      Array.isArray(cachedProducts) ? cachedProducts.map((p) => [p.id, p]) : []
    );
    let changed = false;
    const merged = parsed.map((p) => {
      let nextProd = p;
      const cachedMatch = cachedById.get(p.id);
      if (
        cachedMatch &&
        Array.isArray(cachedMatch.images) &&
        cachedMatch.images.length > 0 &&
        (!Array.isArray(p.images) ||
          p.images.length === 0 ||
          p.images.every((img) => img === DEFAULT_FULL_RES_FALLBACK_IMAGE)) &&
        cachedMatch.images.some((img) => img !== DEFAULT_FULL_RES_FALLBACK_IMAGE)
      ) {
        changed = true;
        nextProd = {
          ...nextProd,
          images: cachedMatch.images,
          ...(cachedMatch.colorImages && Object.keys(cachedMatch.colorImages).length > 0
            ? { colorImages: cachedMatch.colorImages }
            : {}),
          ...(Array.isArray(cachedMatch.mediaFiles) && cachedMatch.mediaFiles.length > 0
            ? { mediaFiles: cachedMatch.mediaFiles }
            : {}),
          ...(Array.isArray(cachedMatch.attachments) && cachedMatch.attachments.length > 0
            ? { attachments: cachedMatch.attachments }
            : {}),
        };
      }
      if (Array.isArray(nextProd.images)) {
        const upgraded = nextProd.images
          .map((img) => resolveFullResolutionImageUrl(img))
          .filter(Boolean);
        if (
          upgraded.length !== nextProd.images.length ||
          upgraded.some((img, idx) => img !== nextProd.images[idx])
        ) {
          changed = true;
          nextProd = { ...nextProd, images: upgraded };
        }
      }
      const recovered = recoverProductLocalImages(
        nextProd,
        seedById.get(p.id),
        DEFAULT_FULL_RES_FALLBACK_IMAGE
      );
      if (recovered.changed) {
        changed = true;
        nextProd = recovered.product;
      }
      return nextProd;
    });
    const overlay = getCachedServerCatalogOverlay();
    const supplemental = mergeSupplementalStoredProducts({
      storedProducts: merged,
      cachedProducts: Array.isArray(cachedProducts) ? cachedProducts : [],
      serverRecords: overlay.records,
      initialProducts: INITIAL_PRODUCTS,
      deletedIds: [...getLocalDeletedProductIds(), ...(overlay.deletedIds || [])],
    });
    const filteredMerged = supplemental.products;
    if ((raw && (changed || supplemental.changed)) || (!raw && supplemental.changed)) {
      setStorageItem(
        KEYS.PRODUCTS,
        JSON.stringify(filteredMerged),
        () => compactProductsProgressively(filteredMerged),
        [...LEGACY_EVICTABLE_KEYS, 'arnaout_storefront_cache_v1_offers']
      );
    }
    return filteredMerged;
  } catch {
    return INITIAL_PRODUCTS;
  }
}

function syncOverlayProductsAfterMutation(
  updatedProducts: Product[],
  productIds: string[]
): void {
  const overlay = getCachedServerCatalogOverlay();
  if (!overlay.records.length || !productIds.length) return;
  const uniqueIds = new Set(productIds.filter(Boolean));
  for (const prodId of uniqueIds) {
    const existingRecord = overlay.records.find((r) => r.product.id === prodId);
    if (!existingRecord) continue;
    const updatedProd = updatedProducts.find((p) => p.id === prodId);
    if (updatedProd) {
      upsertLocalServerOverlayRecord(updatedProd, Boolean(existingRecord.syncedToFirestore));
    }
  }
}

export function saveProducts(products: Product[]): void {
  setStorageItem(
    KEYS.PRODUCTS,
    JSON.stringify(products),
    () => compactProductsProgressively(products),
    [...LEGACY_EVICTABLE_KEYS, 'arnaout_storefront_cache_v1_offers']
  );
  // Also evict derived offers key before failing if primary products key is under pressure
  if (quotaFallbackKeys.has(KEYS.PRODUCTS) && typeof window !== 'undefined') {
    safeStorageSetItem(
      window.localStorage,
      KEYS.PRODUCTS,
      JSON.stringify(products),
      {
        evictableKeys: [...LEGACY_EVICTABLE_KEYS, 'arnaout_storefront_cache_v1_offers'],
        onQuotaRecovery: () => compactProductsProgressively(products),
      }
    );
  }
  storefrontCache.setProducts(products, 'mutation');
}

export interface SaveProductResult {
  ok: boolean;
  canceled?: boolean;
  product: Product;
  persistedToServer: boolean;
  persistedToFirestore: boolean;
  errorMessage?: string;
  cleanupFailedPaths?: string[];
}

export interface SaveProductOptions {
  cleanupTargetsOnFailure?: readonly MediaCleanupTarget[];
  signal?: AbortSignal;
  cleanupDeps?: ProductMediaCleanupDeps;
}

export interface DeleteProductResult {
  ok: boolean;
  deletedId: string;
  persistedToServer: boolean;
  persistedToFirestore: boolean;
  errorMessage?: string;
}

async function persistProductToServer(
  product: Product,
  syncedToFirestore: boolean
): Promise<{ ok: boolean; errorMessage?: string }> {
  if (typeof fetch === 'undefined' || typeof window === 'undefined') {
    return { ok: false, errorMessage: 'Browser environment unavailable.' };
  }
  return executeCatalogProductSaveTransport({
    product,
    syncedToFirestore,
    hasAdminToken: () => Boolean(getAdminApiToken()),
    ensureAdminSession: restoreAdminApiSession,
    onSessionExpired: () => emitAdminSessionExpired('server_401'),
    getHeaders: getAdminApiHeaders,
  });
}

export type UploadedCatalogImageResult = UploadTransportResult;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode image file as Data URL.'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read image bytes.'));
    reader.readAsDataURL(blob);
  });
}

export async function uploadProductImageFile(
  file: File,
  options?: {
    onProgress?: (event: ProductImageUploadProgressEvent) => void;
    onAbortReady?: (abortFn: () => void) => void;
    skipCompression?: boolean;
  }
): Promise<UploadedCatalogImageResult> {
  const validation = validateImageFile(file, PRODUCT_UPLOAD_MAX_IMAGE_SIZE);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid product image file.');
  }

  let uploadBlob: Blob = file;
  let uploadFileName = file.name || 'product-image.jpg';

  if (!options?.skipCompression) {
    const prepared = await compressAndResizeProductImage(file, {
      maxDimension: GALLERY_IMAGE_MAX_DIMENSION,
      targetMaxBytes: GALLERY_IMAGE_TARGET_MAX_BYTES,
    });
    uploadBlob = prepared.file;
    uploadFileName = prepared.file.name || uploadFileName;
  }

  return executeProductImageUploadTransport({
    uploadBlob,
    uploadFileName,
    onUploadProgress: options?.onProgress,
    onAbortReady: options?.onAbortReady,
    hasAdminToken: () => Boolean(getAdminApiToken()),
    ensureAdminSession: restoreAdminApiSession,
    onSessionExpired: () => emitAdminSessionExpired('server_401'),
    getHeaders: getAdminApiHeaders,
    blobToDataUrl,
    buildOfflineInlineFallback: async () => {
      const compactResult = await compressAndResizeProductImage(file, {
        maxDimension: GALLERY_IMAGE_INLINE_MAX_DIMENSION,
        maxDataUrlLength: GALLERY_IMAGE_INLINE_MAX_DATA_URL_CHARS,
        initialQuality: 0.8,
      });
      const compactDataUrl =
        compactResult.dataUrl ||
        (await optimizeUploadedImage(file, {
          maxDimension: GALLERY_IMAGE_INLINE_MAX_DIMENSION,
          maxDataUrlLength: GALLERY_IMAGE_INLINE_MAX_DATA_URL_CHARS,
          initialQuality: 0.8,
          preserveOriginal: false,
        }));
      const mimeMatch = compactDataUrl.match(/^data:([^;]+);base64,/);
      const mimeType = mimeMatch?.[1] || compactResult.contentType || 'image/webp';
      console.warn(
        'Server media upload unreachable; using compacted Firestore-safe inline image fallback.'
      );
      return {
        url: compactDataUrl,
        path: '',
        storagePath: '',
        fileName: compactResult.file.name || uploadFileName,
        mimeType,
        sizeBytes: compactDataUrl.length,
        storageMode: 'inline_fallback',
      };
    },
  });
}

export async function uploadProductAttachmentFile(
  file: File,
  options?: {
    onProgress?: (event: ProductImageUploadProgressEvent) => void;
    onAbortReady?: (abortFn: () => void) => void;
  }
): Promise<UploadedCatalogImageResult> {
  const validation = validateAttachmentFile(file, PRODUCT_ATTACHMENT_MAX_SIZE);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid product attachment file.');
  }

  const uploadFileName = file.name || 'attachment.pdf';
  return executeProductImageUploadTransport({
    uploadBlob: file,
    uploadFileName,
    endpointUrl: '/api/catalog/upload-attachment',
    fallbackErrorMessage: 'Failed to upload product attachment via Store Server',
    onUploadProgress: options?.onProgress,
    onAbortReady: options?.onAbortReady,
    hasAdminToken: () => Boolean(getAdminApiToken()),
    ensureAdminSession: restoreAdminApiSession,
    onSessionExpired: () => emitAdminSessionExpired('server_401'),
    getHeaders: getAdminApiHeaders,
    blobToDataUrl,
    buildOfflineInlineFallback: async () => {
      const dataUrl = await blobToDataUrl(file);
      if (dataUrl.length > 140_000) {
        throw new Error(
          'Store Server upload endpoint is unreachable and attachment exceeds inline Firestore limit.'
        );
      }
      return {
        url: dataUrl,
        path: '',
        storagePath: '',
        fileName: uploadFileName,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size || dataUrl.length,
        storageMode: 'inline_fallback',
      };
    },
  });
}

async function deleteProductFromServer(
  productId: string
): Promise<{ ok: boolean; errorMessage?: string }> {
  if (typeof fetch === 'undefined' || typeof window === 'undefined') {
    return { ok: false, errorMessage: 'Browser environment unavailable.' };
  }
  return executeCatalogProductDeleteTransport({
    productId,
    hasAdminToken: () => Boolean(getAdminApiToken()),
    ensureAdminSession: restoreAdminApiSession,
    onSessionExpired: () => emitAdminSessionExpired('server_401'),
    getHeaders: getAdminApiHeaders,
  });
}

function applyLocalProductSave(product: Product): { normalized: Product; existing?: Product } {
  const safeId = sanitizeProductId(product.id);
  const rawNormalizedImages = Array.isArray(product.images)
    ? product.images
        .map((img) => resolveFullResolutionImageUrl(img))
        .filter(Boolean)
    : [];
  const normalizedImages =
    rawNormalizedImages.length > 0
      ? rawNormalizedImages
      : [getLocalProductFallbackByCategory(product.category)];
  const normalizedColorImages =
    product.colorImages && typeof product.colorImages === 'object'
      ? Object.fromEntries(
          Object.entries(product.colorImages)
            .map(([k, v]) => [k, resolveFullResolutionImageUrl(v)])
            .filter(([, v]) => Boolean(v))
        )
      : undefined;
  const normalizedVideoUrl =
    typeof product.videoUrl === 'string' && product.videoUrl.trim()
      ? normalizeLocalAssetPath(product.videoUrl) || undefined
      : undefined;
  const normalized: Product = {
    ...product,
    id: safeId,
    images: normalizedImages,
    ...(normalizedColorImages ? { colorImages: normalizedColorImages } : {}),
    ...(Array.isArray(product.mediaFiles) ? { mediaFiles: product.mediaFiles } : {}),
    ...(Array.isArray(product.attachments) ? { attachments: product.attachments } : {}),
  };
  if (normalizedVideoUrl) {
    normalized.videoUrl = normalizedVideoUrl;
  } else {
    delete normalized.videoUrl;
  }
  const products = getProducts();
  const index = products.findIndex((p) => p.id === safeId);
  const existing = index >= 0 ? products[index] : undefined;
  if (index >= 0) {
    products[index] = normalized;
  } else {
    products.unshift(normalized);
  }
  removeLocalDeletedProductId(safeId);
  saveProducts(products);
  storefrontCache.upsertProduct(normalized, 'mutation');
  upsertLocalServerOverlayRecord(normalized, false);
  invalidateProductAutocompleteCache();
  emitCatalogUpdatedEvent({ productId: safeId, action: 'save' });
  return { normalized, existing };
}

function logProductSaveActivity(normalized: Product, existing?: Product): void {
  if (existing) {
    const changes: string[] = [];
    if (existing.price !== normalized.price) {
      changes.push(`Price $${existing.price} -> $${normalized.price}`);
    }
    if (existing.stock !== normalized.stock) {
      changes.push(`Stock ${existing.stock} -> ${normalized.stock}`);
    }
    if (existing.isPublished !== normalized.isPublished) {
      changes.push(normalized.isPublished ? 'Published' : 'Unpublished');
    }
    recordAdminActivity({
      action: 'product_updated',
      titleEn: `Updated product: ${normalized.name}`,
      titleAr: `تم تحديث المنتج: ${normalized.nameAr || normalized.name}`,
      category: 'catalog',
      severity: 'info',
      target: `${normalized.name} (${normalized.id})`,
      details:
        changes.length > 0
          ? changes.join(' • ')
          : `Modified specifications/media for ${normalized.brand} item.`,
    }).catch(() => {});
  } else {
    recordAdminActivity({
      action: 'product_created',
      titleEn: `Added new product: ${normalized.name}`,
      titleAr: `تمت إضافة منتج جديد: ${normalized.nameAr || normalized.name}`,
      category: 'catalog',
      severity: 'info',
      target: `${normalized.name} (${normalized.id})`,
      details: `Brand: ${normalized.brand} • Category: ${normalized.category} • Price: $${normalized.price} • Stock: ${normalized.stock}`,
    }).catch(() => {});
  }
}

export async function saveProductAsync(
  product: Product,
  options?: SaveProductOptions
): Promise<SaveProductResult> {
  const safeId = sanitizeProductId(product.id);
  const cleanupTargets = options?.cleanupTargetsOnFailure ?? [];

  const cleanupStagedStorageOnFailure = async (
    reason: 'firestore_error' | 'canceled' | 'aborted' | 'save_failed'
  ): Promise<string[]> => {
    if (!Array.isArray(cleanupTargets) || cleanupTargets.length === 0) {
      return [];
    }
    const outcome = await rollbackUploadedMediaOnWriteFailure({
      targets: cleanupTargets,
      productId: safeId,
      reason,
      deps: options?.cleanupDeps,
    });
    return outcome.failedPaths;
  };

  if (options?.signal?.aborted) {
    const cleanupFailedPaths = await cleanupStagedStorageOnFailure('canceled');
    return {
      ok: false,
      canceled: true,
      product,
      persistedToServer: false,
      persistedToFirestore: false,
      errorMessage: 'Product save was canceled before persistence.',
      ...(cleanupFailedPaths.length > 0 ? { cleanupFailedPaths } : {}),
    };
  }

  const previousProducts = getProducts();
  const wasDeletedPreviously = getLocalDeletedProductIds().includes(safeId);
  const previousOverlayRecord = getCachedServerCatalogOverlay().records.find(
    (r) => r.product.id === safeId
  );

  const rollbackSave = () => {
    if (wasDeletedPreviously) {
      addLocalDeletedProductId(safeId);
    }
    if (previousOverlayRecord) {
      upsertLocalServerOverlayRecord(
        previousOverlayRecord.product,
        Boolean(previousOverlayRecord.syncedToFirestore)
      );
    } else {
      removeLocalServerOverlayRecord(safeId);
    }
    saveProducts(previousProducts);
    invalidateProductAutocompleteCache();
    emitCatalogUpdatedEvent({ productId: safeId, action: 'save' });
  };

  const { normalized, existing } = applyLocalProductSave(product);

  let cloudResult: Awaited<ReturnType<typeof persistProductToCloud>>;
  let serverResult: Awaited<ReturnType<typeof persistProductToServer>>;
  try {
    [cloudResult, serverResult] = await Promise.all([
      persistProductToCloud(normalized, {
        signal: options?.signal,
        cleanupDeps: options?.cleanupDeps,
      }),
      persistProductToServer(normalized, false),
    ]);
  } catch (err) {
    const isCanceled = Boolean(options?.signal?.aborted);
    rollbackSave();
    const cleanupFailedPaths = await cleanupStagedStorageOnFailure(
      isCanceled ? 'aborted' : 'save_failed'
    );
    return {
      ok: false,
      ...(isCanceled ? { canceled: true } : {}),
      product: normalized,
      persistedToServer: false,
      persistedToFirestore: false,
      errorMessage: err instanceof Error ? err.message : 'Unexpected database save failure.',
      ...(cleanupFailedPaths.length > 0 ? { cleanupFailedPaths } : {}),
    };
  }

  if (cloudResult.status === 'saved') {
    upsertLocalServerOverlayRecord(normalized, true);
    persistProductToServer(normalized, true).catch(() => {});
  }

  const rollbackServerMirrorIfWritten = () => {
    if (serverResult.ok && !existing) {
      deleteProductFromServer(safeId).catch(() => {});
    } else if (serverResult.ok && existing) {
      persistProductToServer(existing, Boolean(previousOverlayRecord?.syncedToFirestore)).catch(
        () => {}
      );
    }
  };

  if (cloudResult.status === 'canceled' || (options?.signal?.aborted && !cloudResult.persisted)) {
    rollbackServerMirrorIfWritten();
    rollbackSave();
    const cleanupFailedPaths = await cleanupStagedStorageOnFailure('canceled');
    return {
      ok: false,
      canceled: true,
      product: normalized,
      persistedToServer: false,
      persistedToFirestore: false,
      errorMessage: cloudResult.errorMessage || 'Product save was canceled.',
      ...(cleanupFailedPaths.length > 0 ? { cleanupFailedPaths } : {}),
    };
  }

  if (cloudResult.status === 'error') {
    const errMsg = cloudResult.errorMessage || 'Firestore rejected product save.';
    console.error(`Failed to save product "${normalized.name}" (${normalized.id}) to Firestore:`, errMsg);
    rollbackServerMirrorIfWritten();
    rollbackSave();
    const cleanupFailedPaths = await cleanupStagedStorageOnFailure('firestore_error');
    return {
      ok: false,
      product: normalized,
      persistedToServer: false,
      persistedToFirestore: false,
      errorMessage: errMsg,
      ...(cleanupFailedPaths.length > 0 ? { cleanupFailedPaths } : {}),
    };
  }

  if (!serverResult.ok && !cloudResult.persisted) {
    const errMsg =
      serverResult.errorMessage ||
      cloudResult.errorMessage ||
      'Unable to persist product to database. Please verify your admin session and retry.';
    console.error(`Failed to persist product "${normalized.name}" (${normalized.id}):`, errMsg);
    rollbackSave();
    const cleanupFailedPaths = await cleanupStagedStorageOnFailure('save_failed');
    return {
      ok: false,
      product: normalized,
      persistedToServer: false,
      persistedToFirestore: false,
      errorMessage: errMsg,
      ...(cleanupFailedPaths.length > 0 ? { cleanupFailedPaths } : {}),
    };
  }

  commitStorageUploads(
    extractAllProductMediaTargets(normalized),
    options?.cleanupDeps?.storage
  );
  logProductSaveActivity(normalized, existing);
  return {
    ok: true,
    product: normalized,
    persistedToServer: serverResult.ok,
    persistedToFirestore: cloudResult.persisted,
  };
}

export function saveProduct(product: Product): Product {
  const { normalized } = applyLocalProductSave(product);
  void saveProductAsync(normalized).catch((err) => {
    console.error('Background product persistence error:', err);
  });
  return normalized;
}

export async function deleteProductAsync(productId: string): Promise<DeleteProductResult> {
  const safeId = sanitizeProductId(productId);
  const currentProducts = getProducts();
  const previousOverlayRecord = getCachedServerCatalogOverlay().records.find(
    (r) => r.product.id === safeId
  );
  const deleted = currentProducts.find((p) => p.id === safeId || p.id === productId);
  const products = currentProducts.filter((p) => p.id !== safeId && p.id !== productId);

  const rollbackDelete = () => {
    removeLocalDeletedProductId(safeId);
    if (previousOverlayRecord) {
      upsertLocalServerOverlayRecord(
        previousOverlayRecord.product,
        Boolean(previousOverlayRecord.syncedToFirestore)
      );
    } else if (deleted) {
      upsertLocalServerOverlayRecord(deleted, false);
    }
    saveProducts(currentProducts);
    invalidateProductAutocompleteCache();
    emitCatalogUpdatedEvent({ productId: safeId, action: 'delete' });
  };

  addLocalDeletedProductId(safeId);
  removeLocalServerOverlayRecord(safeId);
  saveProducts(products);
  storefrontCache.removeProduct(safeId, 'mutation');
  invalidateProductAutocompleteCache();
  emitCatalogUpdatedEvent({ productId: safeId, action: 'delete' });

  const [cloudResult, serverResult] = await Promise.all([
    removeProductFromCloud(safeId),
    deleteProductFromServer(safeId),
  ]);

  if (cloudResult.status === 'error') {
    const errMsg = cloudResult.errorMessage || 'Firestore rejected product deletion.';
    console.error(`Failed to delete product ${safeId} from Firestore:`, errMsg);
    if (serverResult.ok && deleted) {
      persistProductToServer(deleted, Boolean(previousOverlayRecord?.syncedToFirestore)).catch(() => {});
    }
    rollbackDelete();
    return {
      ok: false,
      deletedId: safeId,
      persistedToServer: false,
      persistedToFirestore: false,
      errorMessage: errMsg,
    };
  }

  if (!serverResult.ok && !cloudResult.persisted) {
    const errMsg =
      serverResult.errorMessage ||
      cloudResult.errorMessage ||
      'Unable to persist product deletion. Please verify your admin permissions and retry.';
    console.error(`Failed to delete product ${safeId}:`, errMsg);
    rollbackDelete();
    return {
      ok: false,
      deletedId: safeId,
      persistedToServer: false,
      persistedToFirestore: false,
      errorMessage: errMsg,
    };
  }

  if (deleted) {
    const remainingKeys = new Set<string>();
    for (const remainingProduct of products) {
      for (const target of extractAllProductMediaTargets(remainingProduct)) {
        const key = getCleanupTargetKey(target);
        if (key) remainingKeys.add(key);
      }
    }
    const orphanTargets = extractAllProductMediaTargets(deleted).filter((target) => {
      const key = getCleanupTargetKey(target);
      return Boolean(key) && !remainingKeys.has(key);
    });
    if (orphanTargets.length > 0) {
      void cleanupProductMediaTargets(orphanTargets, {
        productId: safeId,
        reason: 'failed_cleanup',
      }).catch(() => {});
    }
  }

  recordAdminActivity({
    action: 'product_deleted',
    titleEn: `Deleted product: ${deleted?.name || safeId}`,
    titleAr: `تم حذف المنتج: ${deleted?.nameAr || deleted?.name || safeId}`,
    category: 'catalog',
    severity: 'warning',
    target: deleted ? `${deleted.name} (${safeId})` : safeId,
    details: deleted
      ? `Removed ${deleted.brand} item ($${deleted.price}) from storefront catalog.`
      : 'Product removed from storefront catalog.',
  }).catch(() => {});

  return {
    ok: true,
    deletedId: safeId,
    persistedToServer: serverResult.ok,
    persistedToFirestore: cloudResult.persisted,
  };
}

export function deleteProduct(productId: string): void {
  void deleteProductAsync(productId).catch((err) => {
    console.error('Background product deletion error:', err);
  });
}

// Categories
export function getCategories(): Category[] {
  try {
    const raw = getStorageItem(KEYS.CATEGORIES);
    if (!raw) return INITIAL_CATEGORIES;
    const parsed: Category[] = JSON.parse(raw);
    const existingNames = new Set(parsed.map((c) => c.name.toLowerCase()));
    let changed = false;
    const merged = [...parsed];
    for (const initCat of INITIAL_CATEGORIES) {
      if (!existingNames.has(initCat.name.toLowerCase())) {
        merged.push(initCat);
        existingNames.add(initCat.name.toLowerCase());
        changed = true;
      }
    }
    if (changed) {
      saveCategories(merged);
    }
    return merged;
  } catch {
    return INITIAL_CATEGORIES;
  }
}

export function saveCategories(categories: Category[]): void {
  setStorageItem(KEYS.CATEGORIES, JSON.stringify(categories));
  storefrontCache.setCategories(categories, 'mutation');
}

export function upsertCategory(category: Category): void {
  const categories = getCategories();
  const idx = categories.findIndex((c) => c.id === category.id);
  const isUpdate = idx > -1;
  if (idx > -1) {
    categories[idx] = category;
  } else {
    categories.push(category);
  }
  saveCategories(categories);
  storefrontCache.upsertCategory(category, 'mutation');
  persistCategoryToCloud(category).catch((err) => {
    console.warn('Live category cloud save notice:', err);
  });

  recordAdminActivity({
    action: 'category_saved',
    titleEn: isUpdate ? `Updated category: ${category.name}` : `Created category: ${category.name}`,
    titleAr: isUpdate ? `تم تحديث القسم: ${category.nameAr}` : `تم إنشاء قسم جديد: ${category.nameAr}`,
    category: 'catalog',
    severity: 'info',
    target: `${category.name} (${category.id})`,
    details: `Display order #${category.displayOrder} • Subcategories: ${category.subcategories?.length || 0}`,
  }).catch(() => {});
}

export function deleteCategory(categoryId: string): void {
  const current = getCategories();
  const removed = current.find((c) => c.id === categoryId);
  const categories = current.filter((c) => c.id !== categoryId);
  saveCategories(categories);
  storefrontCache.removeCategory(categoryId, 'mutation');
  removeCategoryFromCloud(categoryId).catch((err) => {
    console.warn('Live category deletion notice:', err);
  });

  recordAdminActivity({
    action: 'category_deleted',
    titleEn: `Deleted category: ${removed?.name || categoryId}`,
    titleAr: `تم حذف القسم: ${removed?.nameAr || removed?.name || categoryId}`,
    category: 'catalog',
    severity: 'warning',
    target: removed ? `${removed.name} (${categoryId})` : categoryId,
    details: 'Category removed from catalog taxonomy.',
  }).catch(() => {});
}

// Brands
export function getBrands(): Brand[] {
  try {
    const raw = getStorageItem(KEYS.BRANDS);
    if (!raw) return INITIAL_BRANDS;
    const parsed: Brand[] = JSON.parse(raw);
    const existingNames = new Set(parsed.map((b) => b.name.toLowerCase()));
    const seedBrandByName = new Map(
      INITIAL_BRANDS.map((ib) => [ib.name.toLowerCase(), ib])
    );
    let changed = false;
    const merged = parsed.map((b) => {
      const seedLogo = seedBrandByName.get((b.name || '').toLowerCase())?.logo;
      const upgradedLogo =
        resolveFullResolutionImageUrl(b.logo) || seedLogo || DEFAULT_FULL_RES_FALLBACK_IMAGE;
      if (upgradedLogo !== b.logo) {
        changed = true;
        return { ...b, logo: upgradedLogo };
      }
      return b;
    });
    for (const initBrand of INITIAL_BRANDS) {
      if (!existingNames.has(initBrand.name.toLowerCase())) {
        merged.push(initBrand);
        existingNames.add(initBrand.name.toLowerCase());
        changed = true;
      }
    }
    if (changed) {
      saveBrands(merged, false);
    }
    return merged;
  } catch {
    return INITIAL_BRANDS;
  }
}

export function saveBrands(brands: Brand[], recordAudit: boolean = false): void {
  setStorageItem(KEYS.BRANDS, JSON.stringify(brands));
  storefrontCache.setBrands(brands, 'mutation');
  if (recordAudit) {
    recordAdminActivity({
      action: 'brands_updated',
      titleEn: 'Updated authorized brands list',
      titleAr: 'تم تحديث قائمة الماركات المعتمدة',
      category: 'catalog',
      severity: 'info',
      target: `Brand Directory (${brands.length} brands)`,
      details: 'Catalog brand entries or logos modified by administrator.',
    }).catch(() => {});
  }
}

// Marketing Videos
export function getMarketingVideos(): MarketingVideo[] {
  try {
    const raw = getStorageItem(KEYS.VIDEOS);
    if (!raw) return INITIAL_MARKETING_VIDEOS;
    const parsed: MarketingVideo[] = JSON.parse(raw);
    const seedVideoById = new Map(INITIAL_MARKETING_VIDEOS.map((sv) => [sv.id, sv]));
    let changed = false;
    const sanitized = parsed.map((v) => {
      const seedMatch = seedVideoById.get(v.id);
      const nextVideoUrl =
        normalizeLocalAssetPath(v.videoUrl) ||
        seedMatch?.videoUrl ||
        '/videos/oppo-reno16-series-5g.mp4';
      const nextThumbnail =
        resolveFullResolutionImageUrl(v.thumbnail) ||
        seedMatch?.thumbnail ||
        DEFAULT_FULL_RES_FALLBACK_IMAGE;
      if (nextVideoUrl !== v.videoUrl || nextThumbnail !== v.thumbnail) {
        changed = true;
      }
      return {
        ...v,
        videoUrl: nextVideoUrl,
        thumbnail: nextThumbnail,
      };
    });
    if (changed) {
      setStorageItem(KEYS.VIDEOS, JSON.stringify(sanitized));
    }
    return sanitized;
  } catch {
    return INITIAL_MARKETING_VIDEOS;
  }
}

export function saveMarketingVideos(videos: MarketingVideo[]): void {
  setStorageItem(KEYS.VIDEOS, JSON.stringify(videos));
  recordAdminActivity({
    action: 'content_updated',
    titleEn: 'Updated promotional video showcase',
    titleAr: 'تم تحديث قائمة الفيديوهات الترويجية',
    category: 'content',
    severity: 'info',
    target: `Marketing Videos (${videos.length} videos)`,
    details: 'Video reels / featured storefront media list saved.',
  }).catch(() => {});
}

// Orders & Inventory Logic
export function getOrders(): Order[] {
  try {
    const raw = getStorageItem(KEYS.ORDERS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveOrders(orders: Order[]): void {
  setStorageItem(KEYS.ORDERS, JSON.stringify(orders));
}

export function createOrder(
  orderData: Omit<Order, 'id' | 'orderDate' | 'statusHistory'>,
  fallbackProducts?: Product[]
): Order {
  const orders = getOrders();
  const baseProducts = getProducts();
  const products = [...baseProducts];
  if (Array.isArray(fallbackProducts) && fallbackProducts.length > 0) {
    const existingIds = new Set(products.map((p) => p.id));
    const deletedSet = new Set(getLocalDeletedProductIds());
    for (const fb of fallbackProducts) {
      if (fb?.id && !deletedSet.has(fb.id) && !existingIds.has(fb.id)) {
        existingIds.add(fb.id);
        products.push(fb);
      }
    }
  }

  // Validate aggregated stock and deduct across products and matching variants
  const updatedProducts = applyOrderStockDelta(products, orderData.items, 'deduct');
  saveProducts(updatedProducts);
  syncOverlayProductsAfterMutation(
    updatedProducts,
    orderData.items.map((item) => item.productId)
  );

  const orderId = `OAA-2027-${Math.floor(1000 + Math.random() * 9000)}`;
  const now = new Date().toISOString();

  const newOrder: Order = {
    ...orderData,
    discount: Number(orderData.discount) || 0,
    deliveryFee: Number(orderData.deliveryFee) || 0,
    currency: orderData.currency || 'USD',
    paymentStatus: orderData.paymentStatus || (orderData.paymentMethod === 'store_pickup' ? 'pending' : 'pay_on_delivery'),
    id: orderId,
    orderDate: now,
    statusHistory: [
      {
        status: orderData.status || 'new',
        timestamp: now,
        note: 'Order submitted online',
      },
    ],
  };

  orders.unshift(newOrder);
  saveOrders(orders);

  // Sync to Firestore in background
  if (typeof window !== 'undefined' && !isFirestoreInQuotaCooldown()) {
    try {
      const firestoreOrderPayload = stripUndefinedDeep({
        id: newOrder.id,
        customer: newOrder.customer,
        items: newOrder.items,
        subtotal: newOrder.subtotal,
        discount: newOrder.discount,
        deliveryFee: newOrder.deliveryFee,
        total: newOrder.total,
        currency: newOrder.currency,
        paymentMethod: sanitizeFirestorePaymentMethod(newOrder.paymentMethod),
        paymentStatus: newOrder.paymentStatus,
        status: newOrder.status,
        orderDate: newOrder.orderDate,
        statusHistory: newOrder.statusHistory,
      });

      setDoc(doc(db, 'orders', newOrder.id), firestoreOrderPayload).catch((err) => {
        if (isFirestoreQuotaExceededError(err)) {
          markFirestoreQuotaExceeded();
          return;
        }
        console.warn('Firestore order sync:', err);
      });
    } catch (err) {
      if (isFirestoreQuotaExceededError(err)) {
        markFirestoreQuotaExceeded();
      } else {
        console.warn('Firestore order sync:', err);
      }
    }
  }

  return newOrder;
}

export function updateOrderStatus(orderId: string, newStatus: OrderStatus, note?: string): Order | null {
  const orders = getOrders();
  const index = orders.findIndex((o) => o.id === orderId);
  if (index === -1) return null;

  const currentOrder = orders[index];
  const oldStatus = currentOrder.status;

  // Restore inventory if transitioning to 'cancelled' or 'returned' from an active status
  if (
    (newStatus === 'cancelled' || newStatus === 'returned') &&
    oldStatus !== 'cancelled' &&
    oldStatus !== 'returned'
  ) {
    const products = getProducts();
    const updatedProducts = applyOrderStockDelta(products, currentOrder.items, 'restore');
    saveProducts(updatedProducts);
    syncOverlayProductsAfterMutation(
      updatedProducts,
      currentOrder.items.map((item) => item.productId)
    );
  }

  // Deduct inventory back if un-cancelling
  if (
    (oldStatus === 'cancelled' || oldStatus === 'returned') &&
    newStatus !== 'cancelled' &&
    newStatus !== 'returned'
  ) {
    const products = getProducts();
    const updatedProducts = applyOrderStockDelta(products, currentOrder.items, 'deduct');
    saveProducts(updatedProducts);
    syncOverlayProductsAfterMutation(
      updatedProducts,
      currentOrder.items.map((item) => item.productId)
    );
  }

  const nowIso = new Date().toISOString();
  let triggeredSms: SimulatedSmsNotification | null = null;

  if (shouldTriggerDeliverySms(oldStatus, newStatus)) {
    const settings = getStoreSettings();
    triggeredSms = buildDeliverySmsSimulation(currentOrder, {
      previousStatus: oldStatus,
      storeName: settings.storeName,
      storeNameAr: settings.storeNameAr,
      storePhone: settings.phone,
      sentAtIso: nowIso,
    });
    const existingOrderSms = Array.isArray(currentOrder.smsNotifications)
      ? currentOrder.smsNotifications
      : [];
    currentOrder.smsNotifications = upsertSmsNotification(existingOrderSms, triggeredSms, 10);
    recordSimulatedSms(triggeredSms);
  }

  currentOrder.status = newStatus;
  if (!Array.isArray(currentOrder.statusHistory)) {
    currentOrder.statusHistory = [];
  }
  currentOrder.statusHistory.push({
    status: newStatus,
    timestamp: nowIso,
    note:
      note ||
      (triggeredSms
        ? `Status updated to delivered • Simulated SMS sent to ${triggeredSms.recipientPhone}`
        : `Status updated to ${newStatus}`),
  });

  orders[index] = currentOrder;
  saveOrders(orders);

  // Trigger automated Twilio SMS updates for any customers subscribed to this order on /track-order
  if (typeof window !== 'undefined' && typeof fetch === 'function' && oldStatus !== newStatus) {
    const smsUrl = resolveApiUrl('/api/sms/order-status/trigger');
    void fetch(smsUrl, {
      method: 'POST',
      credentials: getApiFetchCredentials(smsUrl),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId,
        status: newStatus,
        notifySubscribedOnly: true,
      }),
    }).catch(() => {
      // Non-blocking background notification dispatch
    });
  }

  // Sync to Firestore in background
  if (typeof window !== 'undefined' && !isFirestoreInQuotaCooldown()) {
    updateDoc(doc(db, 'orders', orderId), {
      status: newStatus,
      statusHistory: currentOrder.statusHistory,
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      if (isFirestoreQuotaExceededError(err)) {
        markFirestoreQuotaExceeded();
        return;
      }
      console.warn('Firestore status update:', err);
    });
  }

  recordAdminActivity({
    action: 'order_status_updated',
    titleEn: `Order ${orderId} status: ${oldStatus} -> ${newStatus}`,
    titleAr: `تحديث حالة الطلب ${orderId}: ${oldStatus} ← ${newStatus}`,
    category: 'orders',
    severity: newStatus === 'cancelled' || newStatus === 'returned' ? 'warning' : 'info',
    target: `Order ${orderId}`,
    details: triggeredSms
      ? `Customer: ${currentOrder.customer.fullName} • Simulated SMS (${triggeredSms.id}) to ${triggeredSms.recipientPhone}`
      : note
      ? `Customer: ${currentOrder.customer.fullName} • Note: ${note}`
      : `Customer: ${currentOrder.customer.fullName} • Total: $${currentOrder.total}`,
  }).catch(() => {});

  return currentOrder;
}

// Simulated SMS Delivery Notifications Log
export function getSimulatedSmsLog(): SimulatedSmsNotification[] {
  return parseStoredSmsNotifications(getStorageItem(KEYS.SMS_SIMULATION_LOG));
}

export function recordSimulatedSms(entry: SimulatedSmsNotification): SimulatedSmsNotification[] {
  const existing = getSimulatedSmsLog();
  const next = upsertSmsNotification(existing, entry);
  setStorageItem(KEYS.SMS_SIMULATION_LOG, JSON.stringify(next));
  return next;
}

export function clearSimulatedSmsLog(): void {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(KEYS.SMS_SIMULATION_LOG);
    } catch {
      // Ignore storage errors
    }
  }
  memoryStorageFallback.delete(KEYS.SMS_SIMULATION_LOG);
}

// Store Settings
export function getStoreSettings(): StoreSettings {
  try {
    const raw = getStorageItem(KEYS.SETTINGS);
    if (!raw) return INITIAL_STORE_SETTINGS;
    const parsed = JSON.parse(raw);
    const merged: StoreSettings = {
      ...INITIAL_STORE_SETTINGS,
      ...parsed,
    };
    // Centralized automatic migration if old branding, typo casing, phones, or Saida location was retained
    if (
      !merged.storeName ||
      merged.storeName === 'ON AlAA STORE' ||
      merged.storeName === 'ON AIAA STORE' ||
      merged.storeName.includes('ARNAOUT') ||
      merged.storeName.includes('ON 3LAA') ||
      merged.storeName.includes('SQUARE')
    ) {
      merged.storeName = 'ON ALAA STORE';
    }
    if (
      !merged.storeNameAr ||
      merged.storeNameAr === 'متجر ON AlAA STORE' ||
      merged.storeNameAr === 'متجر ON AIAA STORE' ||
      merged.storeNameAr.includes('أرناؤوط') ||
      merged.storeNameAr.includes('ON 3LAA') ||
      merged.storeNameAr === 'متجر ON AlAA' ||
      merged.storeNameAr === 'متجر ON AIAA'
    ) {
      merged.storeNameAr = 'متجر ON ALAA STORE';
    }
    merged.logoUrl = resolveStoreLogoUrl(merged.logoUrl);
    if (!merged.locationEn || merged.locationEn.includes('Saida') || merged.locationEn.includes('H97G+W2P')) {
      merged.locationEn = INITIAL_STORE_SETTINGS.locationEn;
    }
    if (!merged.locationAr || merged.locationAr.includes('صيدا') || merged.locationAr.includes('H97G+W2P')) {
      merged.locationAr = INITIAL_STORE_SETTINGS.locationAr;
    }
    if (!merged.phone || merged.phone.includes('81900916') || merged.phone.includes('03099889') || merged.phone.includes('03986718') || merged.phone.includes('03 986') || merged.phone.includes('3986718') || merged.phone.includes('81 900')) {
      merged.phone = '70773067';
    }
    if (!merged.whatsapp || merged.whatsapp.includes('81900916') || merged.whatsapp.includes('03099889') || merged.whatsapp.includes('9613986718') || merged.whatsapp.includes('03986718')) {
      merged.whatsapp = '96170773067';
    }
    if (!merged.tagline || merged.tagline.includes('Saida') || merged.tagline.includes('صيدا') || merged.tagline.includes('🚚')) {
      merged.tagline = INITIAL_STORE_SETTINGS.tagline;
    }
    if (!merged.taglineAr || merged.taglineAr.includes('صيدا') || merged.taglineAr.includes('🚚')) {
      merged.taglineAr = INITIAL_STORE_SETTINGS.taglineAr;
    }
    // Ensure delivery zones reflect Chouf online store and all-Lebanon delivery
    if (
      !merged.deliveryZones ||
      merged.deliveryZones.length === 0 ||
      merged.deliveryZones.some((z) => z.id.includes('saida'))
    ) {
      merged.deliveryZones = INITIAL_STORE_SETTINGS.deliveryZones;
    }
    // Ensure announcement bar reflects ON ALAA STORE and all-Lebanon delivery
    if (
      merged.announcementBar &&
      (!merged.announcementBar.textEn ||
        merged.announcementBar.textEn.includes('SAIDA') ||
        merged.announcementBar.textEn.includes('ON 3LAA') ||
        merged.announcementBar.textEn.includes('ON AlAA') ||
        merged.announcementBar.textEn.includes('ON AIAA'))
    ) {
      merged.announcementBar = INITIAL_STORE_SETTINGS.announcementBar;
    }
    // Ensure hero slides reflect ON ALAA STORE and all-Lebanon delivery
    if (
      merged.heroSlides &&
      merged.heroSlides.some(
        (s) =>
          s.titleEn &&
          (s.titleEn.includes('SAIDA') ||
            s.titleEn.includes('ON 3LAA') ||
            s.titleEn.includes('ON AlAA') ||
            s.titleEn.includes('ON AIAA'))
      )
    ) {
      merged.heroSlides = INITIAL_STORE_SETTINGS.heroSlides;
    }
    if (Array.isArray(merged.heroSlides)) {
      merged.heroSlides = merged.heroSlides.map((slide, idx) => ({
        ...slide,
        image:
          resolveFullResolutionImageUrl(slide.image) ||
          INITIAL_STORE_SETTINGS.heroSlides?.[idx]?.image ||
          DEFAULT_FULL_RES_FALLBACK_IMAGE,
      }));
    }
    // Ensure schedule & display strings migrate off legacy Saida / 8:00 AM / 17-hour text
    if (!merged.openingHoursEn || hasLegacyScheduleText(merged.openingHoursEn)) {
      merged.openingHoursEn = INITIAL_STORE_SETTINGS.openingHoursEn;
    }
    if (!merged.openingHoursAr || hasLegacyScheduleText(merged.openingHoursAr)) {
      merged.openingHoursAr = INITIAL_STORE_SETTINGS.openingHoursAr;
    }
    merged.openingSchedule = migrateOpeningSchedule(
      merged.openingSchedule,
      INITIAL_STORE_SETTINGS.openingSchedule!
    );
    return merged;
  } catch {
    return INITIAL_STORE_SETTINGS;
  }
}

export function saveStoreSettings(
  settings: StoreSettings,
  recordAudit: boolean = true
): SafeStorageSetResult {
  const serialized = JSON.stringify(settings);
  const result = setStorageItem(KEYS.SETTINGS, serialized, () => {
    // If localStorage quota is exceeded (e.g., due to a large inline base64 logo or hero image),
    // compact oversized inline blobs to default assets while preserving all text/schedule settings
    // and keeping the full version in the active session memory cache.
    const { compacted } = compactStoreSettingsPayload(settings, resolveStoreLogoUrl(undefined));
    return JSON.stringify(compacted);
  });

  if (recordAudit) {
    recordAdminActivity({
      action: 'settings_updated',
      titleEn: 'Updated store configuration & delivery settings',
      titleAr: 'تم تحديث إعدادات المتجر والهوية والتوصيل',
      category: 'settings',
      severity: 'info',
      target: settings.storeName || 'ON ALAA STORE',
      details: `Phone: ${settings.phone || '—'} • Hours: ${settings.openingSchedule?.openTime || '10:00'}–${settings.openingSchedule?.closeTime || '22:00'} • Zones: ${settings.deliveryZones?.length || 0}`,
    }).catch(() => {});
  }

  return result;
}

export function saveAnnouncementBar(bar: StoreSettings['announcementBar']): void {
  const settings = getStoreSettings();
  settings.announcementBar = bar;
  saveStoreSettings(settings, false);

  recordAdminActivity({
    action: 'content_updated',
    titleEn: bar?.enabled ? 'Updated & enabled announcement bar' : 'Updated announcement bar (disabled)',
    titleAr: 'تم تحديث شريط الإعلانات العلوي',
    category: 'content',
    severity: 'info',
    target: 'Top Announcement Bar',
    details: bar?.textEn || 'Announcement bar banner updated.',
  }).catch(() => {});
}

// File / Image reading helper with smart compression to keep Firestore product docs well under 1 MiB
export function readFileAsDataUrl(file: File): Promise<string> {
  // 30MB limit check (matches PRODUCT_UPLOAD_MAX_IMAGE_SIZE)
  if (file.size > PRODUCT_UPLOAD_MAX_IMAGE_SIZE) {
    return Promise.reject(new Error('File exceeds maximum size of 30MB'));
  }
  return optimizeUploadedImage(file, {
    maxDimension: 1400,
    maxDataUrlLength: 180_000,
    initialQuality: 0.85,
    preserveOriginal: false,
  });
}

// ============================================================================
// CUSTOMER TESTIMONIALS & STORE FEEDBACK STORAGE
// ============================================================================

export function getTestimonials(): Testimonial[] {
  if (typeof window === 'undefined') return [];
  const raw = getStorageItem(KEYS.TESTIMONIALS);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch (e) {
    return [];
  }
}

export function saveTestimonials(testimonials: Testimonial[]): void {
  if (typeof window === 'undefined') return;
  setStorageItem(KEYS.TESTIMONIALS, JSON.stringify(testimonials));
}

export function addTestimonial(testimonialData: Omit<Testimonial, 'id' | 'date'>): Testimonial {
  const testimonials = getTestimonials();
  const now = new Date();
  const dateFormatted = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const newTestimonial: Testimonial = {
    ...testimonialData,
    id: `test-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    date: dateFormatted,
  };
  testimonials.unshift(newTestimonial);
  saveTestimonials(testimonials);
  return newTestimonial;
}

// ============================================================================
// PRODUCT REVIEW STORAGE & RATING RECALCULATION
// ============================================================================

export function addProductReview(
  productId: string,
  reviewData: { userName: string; rating: number; comment: string },
  fallbackProduct?: Product
): { review: Review; updatedProduct: Product } | null {
  const products = getProducts();
  const productIndex = products.findIndex((p) => p.id === productId);
  const targetProduct =
    productIndex !== -1
      ? products[productIndex]
      : fallbackProduct && fallbackProduct.id === productId
      ? fallbackProduct
      : null;

  if (!targetProduct) return null;

  const { review, updatedProduct } = addProductReviewPure(targetProduct, reviewData);

  const nextProducts = [...products];
  if (productIndex !== -1) {
    nextProducts[productIndex] = updatedProduct;
  } else {
    nextProducts.unshift(updatedProduct);
  }
  saveProducts(nextProducts);
  syncOverlayProductsAfterMutation(nextProducts, [productId]);

  // Sync updated reviews, rating, and reviewCount to Firestore without touching stock/admin fields
  persistProductReviewToCloud(updatedProduct).catch((err) =>
    console.warn('Firestore product review sync notice:', err)
  );

  return { review, updatedProduct };
}

