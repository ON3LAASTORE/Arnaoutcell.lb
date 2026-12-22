import type { Product, ProductAttachment } from '../types';
import {
  extractMediaDisplayName,
  isMediaLibraryImageItem,
  UploadedMediaLibraryItem,
} from './catalogMediaLibraryHelpers';
import { syncMediaFilesWithGalleryAndColors } from './productMediaHelpers';
import { DEFAULT_FULL_RES_FALLBACK_IMAGE } from './imageResolutionHelpers';

export interface ApplyMediaOptions {
  setAsPrimary?: boolean;
  nowIso?: string;
}

export interface ApplyMediaResult {
  product: Product;
  changed: boolean;
  reason: 'attached' | 'promoted' | 'already_attached';
}

function normalizeUrl(raw: string | undefined | null): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

function isPlaceholderImageUrl(url: string): boolean {
  const clean = normalizeUrl(url);
  if (!clean) return true;
  return clean === DEFAULT_FULL_RES_FALLBACK_IMAGE || clean.includes('placeholder');
}

/**
 * Returns true if the given media library item (image or document) is already
 * attached to the target product.
 */
export function isMediaItemAttachedToProduct(
  product: Pick<Product, 'images' | 'attachments'>,
  item: UploadedMediaLibraryItem
): boolean {
  const targetUrl = normalizeUrl(item.url);
  if (!targetUrl) return false;
  if (isMediaLibraryImageItem(item)) {
    return Array.isArray(product.images) && product.images.some((u) => normalizeUrl(u) === targetUrl);
  }
  return (
    Array.isArray(product.attachments) &&
    product.attachments.some((att) => normalizeUrl(att.url) === targetUrl)
  );
}

/**
 * Returns a new Product with the uploaded media item attached (without mutating the input).
 * - For images: appends to `product.images` (or promotes to index 0 when `setAsPrimary` is true),
 *   replaces a sole default placeholder image, and keeps `product.mediaFiles` synchronized.
 * - For non-image files: appends a `ProductAttachment` entry to `product.attachments`, deduped by URL.
 */
export function applyMediaItemToProduct(
  product: Product,
  item: UploadedMediaLibraryItem,
  options: ApplyMediaOptions = {}
): ApplyMediaResult {
  const targetUrl = normalizeUrl(item.url);
  if (!targetUrl) {
    return { product, changed: false, reason: 'already_attached' };
  }

  const nowIso = options.nowIso || new Date().toISOString();

  if (isMediaLibraryImageItem(item)) {
    const existingImages = Array.isArray(product.images)
      ? product.images.map((u) => normalizeUrl(u)).filter(Boolean)
      : [];
    const alreadyExists = existingImages.includes(targetUrl);

    if (alreadyExists) {
      if (!options.setAsPrimary || existingImages[0] === targetUrl) {
        return { product, changed: false, reason: 'already_attached' };
      }
      const promotedImages = [targetUrl, ...existingImages.filter((u) => u !== targetUrl)];
      const syncedMedia = syncMediaFilesWithGalleryAndColors({
        existingMediaFiles: product.mediaFiles,
        images: promotedImages,
        colorImages: product.colorImages,
        nowIso,
      });
      return {
        product: {
          ...product,
          images: promotedImages,
          mediaFiles: syncedMedia,
        },
        changed: true,
        reason: 'promoted',
      };
    }

    const withoutPlaceholder =
      existingImages.length === 1 && isPlaceholderImageUrl(existingImages[0])
        ? []
        : existingImages;

    const nextImages = options.setAsPrimary
      ? [targetUrl, ...withoutPlaceholder]
      : [...withoutPlaceholder, targetUrl];

    const syncedMedia = syncMediaFilesWithGalleryAndColors({
      existingMediaFiles: product.mediaFiles,
      images: nextImages,
      colorImages: product.colorImages,
      nowIso,
    });

    return {
      product: {
        ...product,
        images: nextImages,
        mediaFiles: syncedMedia,
      },
      changed: true,
      reason: 'attached',
    };
  }

  // Non-image document attachment
  const existingAttachments = Array.isArray(product.attachments) ? product.attachments : [];
  if (existingAttachments.some((att) => normalizeUrl(att.url) === targetUrl)) {
    return { product, changed: false, reason: 'already_attached' };
  }

  const label = extractMediaDisplayName(item);
  const newAttachment: ProductAttachment = {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: label,
    url: targetUrl,
    storagePath: item.storagePath || `attachments/${item.fileName}`,
    contentType: item.mimeType || 'application/octet-stream',
    sizeBytes: item.sizeBytes || 0,
    source: item.source === 'firebase' ? 'firebase' : 'server',
    order: existingAttachments.length,
    uploadedAt: item.uploadedAtMs ? new Date(item.uploadedAtMs).toISOString() : nowIso,
  };

  return {
    product: {
      ...product,
      attachments: [...existingAttachments, newAttachment],
    },
    changed: true,
    reason: 'attached',
  };
}
