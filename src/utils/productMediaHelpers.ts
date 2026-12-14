import { Product, ProductMediaFile } from '../types';
import { isStructuredColorOption } from './colorVariantHelpers';
import { resolveFullResolutionImageUrl } from './imageResolutionHelpers';
import { isTrustedFirebaseStorageUrl } from './localAssetRecovery';
import { isServerCatalogAssetUrl } from './apiUrlHelpers';

export interface MediaCleanupTarget {
  url?: string;
  storagePath?: string;
}

/**
 * Removes an image at `index` from a product's gallery array.
 * If index 0 (the primary photo) is removed and more photos remain,
 * the next photo (previously at index 1) automatically becomes index 0 (primary).
 */
export function removeGalleryImageAt(images: readonly string[], index: number): string[] {
  if (!Array.isArray(images)) return [];
  if (index < 0 || index >= images.length) return [...images];
  return images.filter((_, idx) => idx !== index);
}

/**
 * Promotes the photo at `index` to index 0 (the primary storefront photo),
 * keeping the remaining photos in their existing order.
 */
export function setPrimaryGalleryImage(images: readonly string[], index: number): string[] {
  if (!Array.isArray(images) || index <= 0 || index >= images.length) {
    return Array.isArray(images) ? [...images] : [];
  }
  const target = images[index];
  return [target, ...images.filter((_, idx) => idx !== index)];
}

/**
 * Moves a gallery image from `fromIndex` to `toIndex`.
 */
export function moveGalleryImage(
  images: readonly string[],
  fromIndex: number,
  toIndex: number
): string[] {
  if (!Array.isArray(images) || images.length < 2) {
    return Array.isArray(images) ? [...images] : [];
  }
  if (
    fromIndex < 0 ||
    fromIndex >= images.length ||
    toIndex < 0 ||
    toIndex >= images.length ||
    fromIndex === toIndex
  ) {
    return [...images];
  }
  const next = [...images];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Extracts the decoded Cloud Storage object path from a Firebase Storage HTTPS download URL or `gs://` URI.
 */
export function extractStoragePathFromFirebaseUrl(url?: string | null): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('gs://')) {
    const withoutScheme = trimmed.slice('gs://'.length);
    const firstSlash = withoutScheme.indexOf('/');
    return firstSlash >= 0 ? withoutScheme.slice(firstSlash + 1) : '';
  }
  try {
    const parsed = new URL(trimmed);
    const oIndex = parsed.pathname.indexOf('/o/');
    if (oIndex >= 0) {
      const encodedPath = parsed.pathname.slice(oIndex + 3);
      return decodeURIComponent(encodedPath).replace(/^\/+/, '');
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * Collects all normalized image URLs referenced on a product across gallery images,
 * color swatches/maps, and variant records.
 */
export function extractAllProductMediaUrls(product: Partial<Product> | null | undefined): string[] {
  if (!product) return [];
  const collected = new Set<string>();

  const add = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const resolved = resolveFullResolutionImageUrl(trimmed);
    if (resolved) collected.add(resolved);
  };

  if (Array.isArray(product.images)) {
    for (const img of product.images) add(img);
  }
  if (Array.isArray(product.colors)) {
    for (const color of product.colors) {
      if (isStructuredColorOption(color) && color.imageUrl) {
        add(color.imageUrl);
      }
    }
  }
  if (product.colorImages && typeof product.colorImages === 'object') {
    for (const url of Object.values(product.colorImages)) {
      add(url);
    }
  }
  if (Array.isArray(product.variants)) {
    for (const variant of product.variants) {
      add(variant?.image);
    }
  }

  return Array.from(collected);
}

/**
 * Extracts all persisted media & attachment cleanup targets (`url` + optional `storagePath`)
 * referenced anywhere on a product so orphaned Firebase Storage files can be safely pruned.
 */
export function extractAllProductMediaTargets(
  product: Partial<Product> | null | undefined
): MediaCleanupTarget[] {
  if (!product) return [];
  const byKey = new Map<string, MediaCleanupTarget>();

  const upsert = (rawUrl?: unknown, rawStoragePath?: unknown) => {
    const cleanUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';
    const rawPath = typeof rawStoragePath === 'string' ? rawStoragePath.trim() : '';
    const derivedPath = rawPath || extractStoragePathFromFirebaseUrl(cleanUrl);
    if (!cleanUrl && !derivedPath) return;
    const key = derivedPath || cleanUrl;
    const prev = byKey.get(key);
    byKey.set(key, {
      url: cleanUrl || prev?.url || undefined,
      storagePath: derivedPath || prev?.storagePath || undefined,
    });
  };

  for (const url of extractAllProductMediaUrls(product)) {
    upsert(url, undefined);
  }
  if (Array.isArray(product.mediaFiles)) {
    for (const media of product.mediaFiles) {
      if (media && typeof media === 'object') {
        upsert(media.url, media.storagePath);
      }
    }
  }
  if (Array.isArray(product.attachments)) {
    for (const att of product.attachments) {
      if (att && typeof att === 'object') {
        upsert(att.url, att.storagePath);
      }
    }
  }

  return Array.from(byKey.values());
}

/**
 * Returns only the media URLs present on `previousProduct` that are no longer
 * referenced anywhere on `nextProduct`.
 */
export function collectRemovedMediaUrls(
  previousProduct: Partial<Product> | null | undefined,
  nextProduct: Partial<Product> | null | undefined
): string[] {
  if (!previousProduct) return [];
  const prevUrls = extractAllProductMediaUrls(previousProduct);
  if (prevUrls.length === 0) return [];
  const nextSet = new Set(extractAllProductMediaUrls(nextProduct));
  return prevUrls.filter((url) => !nextSet.has(url));
}

/**
 * Returns removed media/attachment targets (`url` + `storagePath`) comparing `previousProduct` to `nextProduct`.
 */
export function collectRemovedMediaTargets(
  previousProduct: Partial<Product> | null | undefined,
  nextProduct: Partial<Product> | null | undefined
): MediaCleanupTarget[] {
  if (!previousProduct) return [];
  const prevTargets = extractAllProductMediaTargets(previousProduct);
  if (prevTargets.length === 0) return [];
  const nextTargets = extractAllProductMediaTargets(nextProduct);
  const activeUrls = new Set(nextTargets.map((t) => t.url).filter(Boolean));
  const activePaths = new Set(nextTargets.map((t) => t.storagePath).filter(Boolean));

  return prevTargets.filter((target) => {
    if (target.storagePath && activePaths.has(target.storagePath)) return false;
    if (target.url && activeUrls.has(target.url)) return false;
    return true;
  });
}

/**
 * Synchronizes `mediaFiles` metadata so gallery items strictly match the exact `images` array order
 * (`order: 0` = `'main'`, `order >= 1` = `'gallery'`), while retaining color-only metadata entries
 * still referenced in `colorImages` / `colors`.
 */
export function syncMediaFilesWithGalleryAndColors(options: {
  existingMediaFiles?: readonly ProductMediaFile[];
  images: readonly string[];
  colorImages?: Record<string, string>;
  nowIso?: string;
}): ProductMediaFile[] {
  const { existingMediaFiles = [], images, colorImages = {}, nowIso = new Date().toISOString() } =
    options;
  const byUrl = new Map<string, ProductMediaFile>();

  for (const item of existingMediaFiles) {
    if (!item || typeof item !== 'object' || typeof item.url !== 'string') continue;
    const cleanUrl = resolveFullResolutionImageUrl(item.url);
    if (!cleanUrl) continue;
    if (!byUrl.has(cleanUrl) || (item.storagePath && !byUrl.get(cleanUrl)?.storagePath)) {
      byUrl.set(cleanUrl, { ...item, url: cleanUrl });
    }
  }

  const synced: ProductMediaFile[] = [];
  const seenGalleryUrls = new Set<string>();

  images.forEach((rawUrl) => {
    const cleanUrl = resolveFullResolutionImageUrl(rawUrl);
    if (!cleanUrl || seenGalleryUrls.has(cleanUrl)) return;
    seenGalleryUrls.add(cleanUrl);

    const existing = byUrl.get(cleanUrl);
    const order = synced.length;
    const inferredStoragePath =
      existing?.storagePath || extractStoragePathFromFirebaseUrl(cleanUrl);
    const inferredSource: ProductMediaFile['source'] =
      existing?.source ||
      (isTrustedFirebaseStorageUrl(cleanUrl)
        ? 'firebase'
        : isServerCatalogAssetUrl(cleanUrl)
        ? 'server'
        : cleanUrl.startsWith('data:')
        ? 'base64'
        : 'local');

    synced.push({
      id: existing?.id || `media-${order + 1}`,
      url: cleanUrl,
      storagePath: inferredStoragePath,
      fileName:
        existing?.fileName ||
        cleanUrl.split('?')[0].split('/').pop() ||
        `image-${order + 1}.jpg`,
      ...(existing?.contentType ? { contentType: existing.contentType } : {}),
      ...(typeof existing?.sizeBytes === 'number' && existing.sizeBytes >= 0
        ? { sizeBytes: existing.sizeBytes }
        : {}),
      ...(existing?.bucket ? { bucket: existing.bucket } : {}),
      role: order === 0 ? 'main' : 'gallery',
      order,
      uploadedAt: existing?.uploadedAt || nowIso,
      source: inferredSource,
    });
  });

  // Preserve color-specific image metadata for dedicated color images not in main gallery
  for (const [colorName, rawColorUrl] of Object.entries(colorImages || {})) {
    const cleanColorUrl = resolveFullResolutionImageUrl(rawColorUrl);
    if (!cleanColorUrl || seenGalleryUrls.has(cleanColorUrl)) continue;
    const existing = byUrl.get(cleanColorUrl);
    const inferredStoragePath =
      existing?.storagePath || extractStoragePathFromFirebaseUrl(cleanColorUrl);
    const order = synced.length;
    seenGalleryUrls.add(cleanColorUrl);
    synced.push({
      id: existing?.id || `media-color-${order + 1}`,
      url: cleanColorUrl,
      storagePath: inferredStoragePath,
      fileName:
        existing?.fileName ||
        cleanColorUrl.split('?')[0].split('/').pop() ||
        `color-${order + 1}.jpg`,
      ...(existing?.contentType ? { contentType: existing.contentType } : {}),
      ...(typeof existing?.sizeBytes === 'number' && existing.sizeBytes >= 0
        ? { sizeBytes: existing.sizeBytes }
        : {}),
      ...(existing?.bucket ? { bucket: existing.bucket } : {}),
      role: 'color',
      colorName: colorName.trim(),
      order,
      uploadedAt: existing?.uploadedAt || nowIso,
      source:
        existing?.source ||
        (isTrustedFirebaseStorageUrl(cleanColorUrl)
          ? 'firebase'
          : isServerCatalogAssetUrl(cleanColorUrl)
          ? 'server'
          : 'local'),
    });
  }

  return synced;
}

/**
 * Identifies URLs stored inside Firebase Cloud Storage (`firebasestorage.googleapis.com`,
 * `*.firebasestorage.app`, or `gs://`) so external HTTP URLs and inline `data:` blobs are skipped.
 */
export function isFirebaseStorageUrl(url: string): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:')) return false;
  if (trimmed.startsWith('gs://')) return true;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'firebasestorage.googleapis.com' ||
      host.endsWith('.firebasestorage.app') ||
      (host === 'storage.googleapis.com' && parsed.pathname.includes('/o/'))
    );
  } catch {
    return false;
  }
}
