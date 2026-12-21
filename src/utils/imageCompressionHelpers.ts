/**
 * Pure sizing, budget, and formatting helpers for automatic client-side
 * product image compression and resizing.
 *
 * Targets:
 * - Vercel serverless request body limit: ~4.5 MB (so 5 gallery photos at <= 350 KB binary
 *   stay safely around ~1.75 MB raw / ~2.3 MB base64 JSON).
 * - Firestore document ceiling: 1 MiB hard limit / 750 KB safe budget (so 5 inline
 *   fallback photos at <= 140 KB data URL stay safely around ~700 KB).
 */

export const GALLERY_IMAGE_MAX_DIMENSION = 1600;
export const GALLERY_IMAGE_TARGET_MAX_BYTES = 350 * 1024; // 350 KB binary
export const GALLERY_IMAGE_TARGET_MAX_DATA_URL_CHARS = 480_000;
export const GALLERY_IMAGE_INLINE_MAX_DIMENSION = 1200;
export const GALLERY_IMAGE_INLINE_MAX_DATA_URL_CHARS = 140_000;
export const GALLERY_IMAGE_INITIAL_QUALITY = 0.84;

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface CompressionDecisionInput {
  sizeBytes: number;
  width: number;
  height: number;
  mimeType?: string;
  fileName?: string;
  maxBytes?: number;
  maxDimension?: number;
}

export interface ImageCompressionSummaryMeta {
  wasOptimized: boolean;
  originalBytes: number;
  compressedBytes: number;
  originalWidth?: number;
  originalHeight?: number;
  width?: number;
  height?: number;
  savingsPercent: number;
}

/**
 * Checks whether an image is an SVG vector (which should never be rasterized).
 */
export function isSvgImage(mimeType?: string, fileName?: string): boolean {
  const mime = (mimeType || '').trim().toLowerCase();
  const name = (fileName || '').trim().toLowerCase();
  return mime === 'image/svg+xml' || name.endsWith('.svg');
}

/**
 * Computes aspect-ratio-preserving dimensions scaled down only if the image exceeds `maxDimension`.
 * Never upscales smaller images.
 */
export function computeResizedDimensions(
  width: number,
  height: number,
  maxDimension: number = GALLERY_IMAGE_MAX_DIMENSION
): ImageDimensions {
  const safeMax = Math.max(64, Math.round(maxDimension || GALLERY_IMAGE_MAX_DIMENSION));
  const safeW = Math.max(1, Math.round(Number.isFinite(width) && width > 0 ? width : safeMax));
  const safeH = Math.max(1, Math.round(Number.isFinite(height) && height > 0 ? height : safeMax));

  if (safeW <= safeMax && safeH <= safeMax) {
    return { width: safeW, height: safeH };
  }

  const scale = safeMax / Math.max(safeW, safeH);
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

/**
 * Determines whether a selected gallery photo should undergo client-side compression/resizing.
 */
export function shouldCompressGalleryImage(input: CompressionDecisionInput): boolean {
  if (isSvgImage(input.mimeType, input.fileName)) {
    return false;
  }
  const maxBytes = input.maxBytes ?? GALLERY_IMAGE_TARGET_MAX_BYTES;
  const maxDimension = input.maxDimension ?? GALLERY_IMAGE_MAX_DIMENSION;
  const exceedsDimensions =
    (Number.isFinite(input.width) && input.width > maxDimension) ||
    (Number.isFinite(input.height) && input.height > maxDimension);
  const exceedsBytes = Number.isFinite(input.sizeBytes) && input.sizeBytes > maxBytes;
  return exceedsDimensions || exceedsBytes;
}

/**
 * Produces a descending deduplicated ladder of max-dimension limits for progressive compression.
 */
export function buildCompressionDimensionSteps(
  maxDimension: number = GALLERY_IMAGE_MAX_DIMENSION
): number[] {
  const safeInitial = Math.max(320, Math.round(maxDimension || GALLERY_IMAGE_MAX_DIMENSION));
  const candidates = [
    safeInitial,
    Math.min(safeInitial, 1280),
    Math.min(safeInitial, 1024),
    Math.min(safeInitial, 800),
    Math.min(safeInitial, 640),
  ];
  return candidates.filter((dim, idx, arr) => dim > 0 && arr.indexOf(dim) === idx);
}

/**
 * Produces a descending quality ladder for lossy encoders (WebP / JPEG).
 */
export function buildCompressionQualitySteps(
  initialQuality: number = GALLERY_IMAGE_INITIAL_QUALITY,
  mimeType: string = 'image/webp'
): number[] {
  if (mimeType === 'image/png') {
    return [1.0];
  }
  const start = Math.min(0.95, Math.max(0.45, Number(initialQuality.toFixed(2))));
  const baseSteps = [start, 0.78, 0.7, 0.62, 0.54, 0.45];
  const unique: number[] = [];
  for (const step of baseSteps) {
    if (step <= start + 0.001 && !unique.some((v) => Math.abs(v - step) < 0.01)) {
      unique.push(Number(step.toFixed(2)));
    }
  }
  return unique.length > 0 ? unique : [0.8];
}

/**
 * Replaces the file extension to match the actual encoded MIME type so filename
 * and magic-byte validation stay consistent on Store Server & Firebase Storage.
 */
export function replaceFileExtensionForMime(fileName: string, mimeType: string): string {
  const cleanName = (fileName || 'product-image').trim() || 'product-image';
  const normalizedMime = (mimeType || '').trim().toLowerCase();
  const targetExt =
    normalizedMime === 'image/webp'
      ? '.webp'
      : normalizedMime === 'image/png'
      ? '.png'
      : normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg'
      ? '.jpg'
      : '';

  if (!targetExt) return cleanName;
  const withoutExt = cleanName.replace(/\.[^/.]+$/, '');
  const stem = withoutExt.trim() || 'product-image';
  return `${stem}${targetExt}`;
}

/**
 * Estimates binary byte size of a base64 data URL without decoding the whole string.
 */
export function estimateDataUrlBinaryBytes(dataUrl: string): number {
  if (!dataUrl || typeof dataUrl !== 'string') return 0;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return 0;
  const base64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  if (!base64) return 0;
  let padding = 0;
  if (base64.endsWith('==')) padding = 2;
  else if (base64.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

/**
 * Computes integer savings percentage (0..99) between original and compressed byte sizes.
 */
export function computeCompressionSavingsPercent(
  originalBytes: number,
  compressedBytes: number
): number {
  if (!Number.isFinite(originalBytes) || originalBytes <= 0) return 0;
  if (!Number.isFinite(compressedBytes) || compressedBytes <= 0) return 0;
  if (compressedBytes >= originalBytes) return 0;
  const pct = Math.round(((originalBytes - compressedBytes) / originalBytes) * 100);
  return Math.min(99, Math.max(0, pct));
}

function formatCompactBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Formats a concise human-readable compression/resize summary for uploader UI.
 */
export function formatCompressionSummary(
  meta: ImageCompressionSummaryMeta,
  lang: 'en' | 'ar' = 'en'
): string {
  if (!meta.wasOptimized) {
    return '';
  }
  const before = formatCompactBytes(meta.originalBytes);
  const after = formatCompactBytes(meta.compressedBytes);
  const dimText =
    meta.width && meta.height ? ` · ${Math.round(meta.width)}×${Math.round(meta.height)}` : '';
  const savingsText = meta.savingsPercent > 0 ? ` (-${meta.savingsPercent}%)` : '';
  if (lang === 'ar') {
    return `تم التحسين: ${before} ← ${after}${dimText}${savingsText}`;
  }
  return `Optimized: ${before} → ${after}${dimText}${savingsText}`;
}
