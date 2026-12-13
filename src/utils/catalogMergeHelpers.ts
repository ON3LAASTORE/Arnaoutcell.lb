import { Product } from '../types';
import {
  DEFAULT_FULL_RES_FALLBACK_IMAGE,
  resolveFullResolutionImageUrl,
} from './imageResolutionHelpers';

export const CATALOG_PRODUCT_ID_ALIASES: Record<string, string> = {
  'prod-1796073864112': 'prod-1795438698720',
};

export function resolveCatalogProductAliasId(rawId: string): string {
  const clean = (rawId || '').trim();
  return CATALOG_PRODUCT_ID_ALIASES[clean] || clean;
}

export interface CatalogOverlayRecord {
  product: Product;
  updatedAtMs: number;
  syncedToFirestore?: boolean;
  /**
   * When true alongside syncedToFirestore, recovered server media URLs from this overlay
   * record are merged into the live cloud product's images/colorImages while preserving all
   * live Firestore pricing, stock, specifications, and reviews.
   */
  mergeMediaIntoCloud?: boolean;
}

export interface MergeCatalogProductsParams {
  cloudProducts?: Product[];
  serverRecords?: CatalogOverlayRecord[];
  localProducts?: Product[];
  initialProducts?: Product[];
  deletedIds?: string[];
}

function isUsableNonFallbackImage(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const resolved = resolveFullResolutionImageUrl(url);
  return Boolean(resolved) && resolved !== DEFAULT_FULL_RES_FALLBACK_IMAGE;
}

export function mergeRecoveredMediaIntoCloudProduct(
  cloudProd: Product,
  overlayProd: Product
): Product {
  const overlayImages = Array.isArray(overlayProd.images)
    ? overlayProd.images.map((img) => resolveFullResolutionImageUrl(img)).filter(isUsableNonFallbackImage)
    : [];
  const cloudImages = Array.isArray(cloudProd.images)
    ? cloudProd.images
        .map((img) => resolveFullResolutionImageUrl(img))
        .filter((img): img is string => Boolean(img))
    : [];
  const nonFallbackCloudImages = cloudImages.filter(isUsableNonFallbackImage);

  let nextImages = cloudImages;
  if (overlayImages.length > 0) {
    const mergedSet = new Set<string>(overlayImages);
    for (const img of nonFallbackCloudImages) {
      mergedSet.add(img);
    }
    nextImages = Array.from(mergedSet);
  } else if (nextImages.length === 0) {
    nextImages = [DEFAULT_FULL_RES_FALLBACK_IMAGE];
  }

  let nextColorImages = cloudProd.colorImages;
  if (overlayProd.colorImages && typeof overlayProd.colorImages === 'object') {
    const combined: Record<string, string> = {};
    for (const [key, val] of Object.entries(overlayProd.colorImages)) {
      if (isUsableNonFallbackImage(val)) {
        combined[key] = val.trim();
      }
    }
    if (cloudProd.colorImages && typeof cloudProd.colorImages === 'object') {
      for (const [key, val] of Object.entries(cloudProd.colorImages)) {
        if (isUsableNonFallbackImage(val)) {
          combined[key] = val.trim();
        }
      }
    }
    if (Object.keys(combined).length > 0) {
      nextColorImages = combined;
    }
  }

  const isRenamedRenoBag =
    cloudProd.id === 'prod-oppo-reno12-pro' &&
    !cloudProd.name.toLowerCase().includes('oppo') &&
    Array.isArray(cloudProd.colors) &&
    cloudProd.colors.some(
      (c) => typeof c === 'string' && c.toLowerCase().includes('nebula silver')
    );

  const mergedAttachments =
    Array.isArray(cloudProd.attachments) && cloudProd.attachments.length > 0
      ? cloudProd.attachments
      : Array.isArray(overlayProd.attachments) && overlayProd.attachments.length > 0
      ? overlayProd.attachments
      : undefined;

  const mergedMediaFiles =
    Array.isArray(overlayProd.mediaFiles) && overlayProd.mediaFiles.length > 0
      ? overlayProd.mediaFiles
      : Array.isArray(cloudProd.mediaFiles) && cloudProd.mediaFiles.length > 0
      ? cloudProd.mediaFiles
      : undefined;

  if (isRenamedRenoBag && Array.isArray(overlayProd.colors) && overlayProd.colors.length > 0) {
    return {
      ...cloudProd,
      images: nextImages,
      colors: overlayProd.colors,
      ...(overlayProd.colorImages ? { colorImages: overlayProd.colorImages } : {}),
      ...(mergedMediaFiles ? { mediaFiles: mergedMediaFiles } : {}),
      ...(mergedAttachments ? { attachments: mergedAttachments } : {}),
    };
  }

  return {
    ...cloudProd,
    images: nextImages,
    ...(nextColorImages ? { colorImages: nextColorImages } : {}),
    ...(mergedMediaFiles ? { mediaFiles: mergedMediaFiles } : {}),
    ...(mergedAttachments ? { attachments: mergedAttachments } : {}),
  };
}

/**
 * Deterministically merges Firestore products, authenticated server-persisted product
 * overlays, locally saved products, and initial seed data while strictly respecting
 * explicitly deleted product IDs.
 */
export function mergeCatalogProducts({
  cloudProducts = [],
  serverRecords = [],
  localProducts = [],
  initialProducts = [],
  deletedIds = [],
}: MergeCatalogProductsParams): Product[] {
  const deletedSet = new Set(
    deletedIds
      .filter((id): id is string => typeof id === 'string')
      .map((id) => id.trim())
      .filter(Boolean)
  );

  const initialIdSet = new Set(
    initialProducts
      .map((p) => (p?.id ? p.id.trim() : ''))
      .filter(Boolean)
  );

  const cloudById = new Map<string, Product>();
  for (const prod of cloudProducts) {
    if (!prod?.id || deletedSet.has(prod.id)) continue;
    cloudById.set(prod.id, prod);
  }

  const orderedServerRecords = [...serverRecords]
    .filter((rec) => rec?.product?.id && !deletedSet.has(rec.product.id))
    .sort((a, b) => (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0));

  const mergedById = new Map<string, Product>();
  const prependNewProducts: Product[] = [];
  const updatedServerOverrides = new Map<string, Product>();

  for (const record of orderedServerRecords) {
    const prod = record.product;
    const cloudMatch = cloudById.get(prod.id);
    if (!cloudMatch) {
      if (!updatedServerOverrides.has(prod.id)) {
        updatedServerOverrides.set(prod.id, prod);
        prependNewProducts.push(prod);
      }
    } else if (!record.syncedToFirestore && !updatedServerOverrides.has(prod.id)) {
      updatedServerOverrides.set(prod.id, prod);
    } else if (record.mergeMediaIntoCloud && !updatedServerOverrides.has(prod.id)) {
      updatedServerOverrides.set(
        prod.id,
        mergeRecoveredMediaIntoCloudProduct(cloudMatch, prod)
      );
    }
  }

  // Preserve custom locally-saved products (e.g. saved while Firestore was unauthenticated
  // or quota-limited) so snapshots or INITIAL_PRODUCTS never overwrite them on reload.
  for (const localProd of localProducts) {
    if (!localProd?.id || deletedSet.has(localProd.id)) continue;
    if (updatedServerOverrides.has(localProd.id) || cloudById.has(localProd.id)) continue;
    if (!initialIdSet.has(localProd.id)) {
      updatedServerOverrides.set(localProd.id, localProd);
      prependNewProducts.push(localProd);
    }
  }

  for (const prod of prependNewProducts) {
    mergedById.set(prod.id, prod);
  }

  for (const [id, cloudProd] of cloudById.entries()) {
    if (mergedById.has(id)) continue;
    mergedById.set(id, updatedServerOverrides.get(id) || cloudProd);
  }

  // When cloud catalog is empty (quota cooldown / offline / unseeded), preserve local edits
  // over static INITIAL_PRODUCTS seed entries.
  if (cloudById.size === 0) {
    for (const localProd of localProducts) {
      if (!localProd?.id || deletedSet.has(localProd.id) || mergedById.has(localProd.id)) {
        continue;
      }
      mergedById.set(localProd.id, localProd);
    }
  }

  for (const initProd of initialProducts) {
    if (!initProd?.id || deletedSet.has(initProd.id) || mergedById.has(initProd.id)) {
      continue;
    }
    mergedById.set(initProd.id, initProd);
  }

  return Array.from(mergedById.values());
}

export interface MergeSupplementalProductsParams {
  storedProducts?: Product[];
  cachedProducts?: Product[];
  serverRecords?: CatalogOverlayRecord[];
  initialProducts?: Product[];
  deletedIds?: string[];
}

/**
 * Ensures local catalog reads (`getProducts()`) include non-deleted server overlay and
 * storefront-cached products alongside `KEYS.PRODUCTS` without overwriting existing
 * local product stock deductions or edits already saved in `storedProducts`.
 */
export function mergeSupplementalStoredProducts({
  storedProducts = [],
  cachedProducts = [],
  serverRecords = [],
  initialProducts = [],
  deletedIds = [],
}: MergeSupplementalProductsParams): { products: Product[]; changed: boolean } {
  const deletedSet = new Set(
    deletedIds
      .filter((id): id is string => typeof id === 'string')
      .map((id) => id.trim())
      .filter(Boolean)
  );

  const merged: Product[] = [];
  const existingIds = new Set<string>();
  let changed = false;

  for (const prod of storedProducts) {
    if (!prod?.id || deletedSet.has(prod.id)) {
      if (prod?.id && deletedSet.has(prod.id)) {
        changed = true;
      }
      continue;
    }
    if (!existingIds.has(prod.id)) {
      existingIds.add(prod.id);
      merged.push(prod);
    }
  }

  const orderedServerRecords = [...serverRecords]
    .filter((rec) => rec?.product?.id && !deletedSet.has(rec.product.id))
    .sort((a, b) => (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0));

  for (const record of orderedServerRecords) {
    const prod = record.product;
    if (!existingIds.has(prod.id)) {
      existingIds.add(prod.id);
      merged.unshift(prod);
      changed = true;
    }
  }

  for (const cachedProd of cachedProducts) {
    if (!cachedProd?.id || deletedSet.has(cachedProd.id) || existingIds.has(cachedProd.id)) {
      continue;
    }
    existingIds.add(cachedProd.id);
    merged.push(cachedProd);
    changed = true;
  }

  for (const initProd of initialProducts) {
    if (!initProd?.id || deletedSet.has(initProd.id) || existingIds.has(initProd.id)) {
      continue;
    }
    existingIds.add(initProd.id);
    merged.push(initProd);
    changed = true;
  }

  return { products: merged, changed };
}

