import {
  getLocalProductFallbackByCategory,
  isTrustedFirebaseStorageUrl,
  normalizeLocalAssetPath,
} from './localAssetRecovery';
import { isTrustedStoreServerAssetUrl } from './apiUrlHelpers';

export const FOUR_K_MAX_WIDTH = 3840;
export const FOUR_K_MAX_HEIGHT = 2160;

export const DEFAULT_FULL_RES_FALLBACK_IMAGE =
  '/images/flagship_phone_studio_1796822590299.jpg';

function decodeBase64Prefix(base64Body: string, maxChars: number = 32): Uint8Array {
  const clean = base64Body.replace(/\s+/g, '').slice(0, maxChars);
  const usableLen = clean.length - (clean.length % 4);
  if (usableLen < 4) return new Uint8Array(0);
  try {
    const slice = clean.slice(0, usableLen);
    const binary =
      typeof atob === 'function'
        ? atob(slice)
        : Buffer.from(slice, 'base64').toString('binary');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return new Uint8Array(0);
  }
}

export function normalizeDataUrlImageMime(src: string): string {
  const trimmed = src.trim();
  const match = trimmed.match(/^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return trimmed;

  const claimedMime = match[1].toLowerCase();
  const payload = match[2];
  const bytes = decodeBase64Prefix(payload, 32);
  if (bytes.length < 4) return trimmed;

  let detectedMime: string | null = null;
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    detectedMime = 'image/png';
  } else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detectedMime = 'image/jpeg';
  } else if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    detectedMime = 'image/webp';
  } else if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    detectedMime = 'image/gif';
  } else if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (brand === 'avif' || brand === 'avis') {
      detectedMime = 'image/avif';
    } else if (brand === 'heic' || brand === 'heix' || brand === 'mif1') {
      detectedMime = 'image/heic';
    }
  }

  if (detectedMime && detectedMime !== claimedMime) {
    return `data:${detectedMime};base64,${payload}`;
  }
  return trimmed;
}

/**
 * Resolves an image source URL to a safe local, Firebase Storage, or uploaded image asset
 * (`data:image/...`, `blob:...`, `https://firebasestorage.googleapis.com/...`, `https://*.firebasestorage.app/...`,
 * or local project `/...` paths such as `/images/*`, `/assets/*`, `/api/catalog/media/*`),
 * correcting mislabeled data URI MIME types and rejecting untrusted external browser/web URLs (`http(s)://`, `//`).
 */
export function resolveFullResolutionImageUrl(src: string | undefined | null): string {
  if (typeof src !== 'string') return '';
  const trimmed = src.trim();
  if (!trimmed) return '';

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:')) {
    return lower.startsWith('data:image/') ? normalizeDataUrlImageMime(trimmed) : '';
  }
  if (lower.startsWith('blob:')) {
    return trimmed;
  }

  const localNormalized = normalizeLocalAssetPath(trimmed);
  if (
    localNormalized.startsWith('/') ||
    isTrustedFirebaseStorageUrl(localNormalized) ||
    isTrustedStoreServerAssetUrl(localNormalized)
  ) {
    return localNormalized;
  }

  return '';
}

/**
 * Resolves a local/uploaded image URL and always guarantees a valid local fallback
 * (explicit fallback path if local, category studio fallback, or DEFAULT_FULL_RES_FALLBACK_IMAGE).
 */
export function resolveSafeLocalImageUrl(
  src: string | undefined | null,
  categoryOrFallback?: string | null
): string {
  const resolved = resolveFullResolutionImageUrl(src);
  if (resolved) return resolved;

  if (categoryOrFallback) {
    const resolvedFallback = resolveFullResolutionImageUrl(categoryOrFallback);
    if (resolvedFallback) return resolvedFallback;
    return getLocalProductFallbackByCategory(categoryOrFallback);
  }

  return DEFAULT_FULL_RES_FALLBACK_IMAGE;
}

/**
 * Strips restrictive responsive image attributes (srcSet / srcset / sizes) so
 * browsers never pick a lower-resolution thumbnail candidate on 4K/large displays.
 */
export function stripRestrictiveImageAttributes<T extends Record<string, unknown>>(
  attrs: T
): Omit<T, 'srcSet' | 'srcset' | 'sizes'> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attrs)) {
    const lower = key.toLowerCase();
    if (lower === 'srcset' || lower === 'sizes') {
      continue;
    }
    cleaned[key] = value;
  }
  return cleaned as Omit<T, 'srcSet' | 'srcset' | 'sizes'>;
}

/**
 * Computes target dimensions preserving original resolution up to full 4K UHD (3840x2160)
 * without downscaling images that are already 4K or smaller.
 */
export function preserveDimensionsUpToFourK(
  width: number,
  height: number,
  maxWidth: number = FOUR_K_MAX_WIDTH,
  maxHeight: number = FOUR_K_MAX_HEIGHT
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(width || maxWidth));
  const safeH = Math.max(1, Math.round(height || maxHeight));

  if (safeW <= maxWidth && safeH <= maxHeight) {
    return { width: safeW, height: safeH };
  }

  const scale = Math.min(maxWidth / safeW, maxHeight / safeH);
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}
