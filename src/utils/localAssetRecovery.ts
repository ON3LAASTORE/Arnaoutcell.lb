import { Product, ProductColorOption } from '../types';
import { isStructuredColorOption } from './colorVariantHelpers';

export const LOCAL_SAFE_FALLBACK_ASSET = '/on-alaa-store-profile.png';

/**
 * Canonical paths for all local static assets stored under public/.
 * Keys are lowercase filenames (and stem/extension aliases) for resilient matching.
 */
const CANONICAL_PUBLIC_ASSET_MAP: Record<string, string> = {
  'on-alaa-store-profile.png': '/on-alaa-store-profile.png',
  'apple-touch-icon.png': '/apple-touch-icon.png',
  'favicon-16x16.png': '/favicon-16x16.png',
  'favicon-32x32.png': '/favicon-32x32.png',
  'favicon.ico': '/favicon.ico',
  'favicon.png': '/favicon.png',
  'icon-192.png': '/icon-192.png',
  'icon-512.png': '/icon-512.png',
  'oppo-reno16-series-5g.mp4': '/videos/oppo-reno16-series-5g.mp4',

  // Local Tecno Spark 50C photography stored in public/images/ (and mirrored in src/assets/images/)
  'tecno_spark_black_1795262250150.jpg': '/images/tecno_spark_black_1795262250150.jpg',
  'tecno_spark_black_1795262250150.jpeg': '/images/tecno_spark_black_1795262250150.jpg',
  'tecno_spark_black_1795262250150.png': '/images/tecno_spark_black_1795262250150.jpg',
  'tecno_spark_gray_1795262247676.jpg': '/images/tecno_spark_gray_1795262247676.jpg',
  'tecno_spark_gray_1795262247676.jpeg': '/images/tecno_spark_gray_1795262247676.jpg',
  'tecno_spark_gray_1795262247676.png': '/images/tecno_spark_gray_1795262247676.jpg',
  'tecno_spark_burgundy_1795262248491.jpg': '/images/tecno_spark_burgundy_1795262248491.jpg',
  'tecno_spark_burgundy_1795262248491.jpeg': '/images/tecno_spark_burgundy_1795262248491.jpg',
  'tecno_spark_burgundy_1795262248491.png': '/images/tecno_spark_burgundy_1795262248491.jpg',
  'tecno_spark_orange_1795262248472.jpg': '/images/tecno_spark_orange_1795262248472.jpg',
  'tecno_spark_orange_1795262248472.jpeg': '/images/tecno_spark_orange_1795262248472.jpg',
  'tecno_spark_orange_1795262248472.png': '/images/tecno_spark_orange_1795262248472.jpg',
};

/**
 * Legacy/orphaned `/api/catalog/media/<filename>` filenames mapped to their intact replacement files
 * in `.catalog_media/` so stale browser caches or Firestore records auto-heal cleanly.
 */
const LEGACY_CATALOG_MEDIA_ALIASES: Record<string, string> = {
  'prod-img-1795961016432-c30e08d82b6f.webp':
    '/api/catalog/media/prod-img-1796038084421-3d7aab380708.jpg',
  'prod-img-1796314744503-483d7a5c7c64.jpg':
    '/api/catalog/media/prod-img-1796569703502-a29177000f73.jpg',
};

const bundledAssetRegistry = new Map<string, string>();

/**
 * Registers Vite-bundled asset URLs (from src/assets/images/*) at browser startup
 * so fallback lookups and path repair work in both dev and production bundles.
 */
export function registerBundledLocalAssets(entries: Record<string, string>): void {
  for (const [key, url] of Object.entries(entries)) {
    const cleanKey = key.trim().toLowerCase();
    const cleanUrl = typeof url === 'string' ? url.trim() : '';
    if (cleanKey && cleanUrl) {
      bundledAssetRegistry.set(cleanKey, cleanUrl);
    }
  }
}

export function clearBundledLocalAssetsForTesting(): void {
  bundledAssetRegistry.clear();
}

function extractFilenameFromPath(rawPath: string): string {
  const withoutQuery = rawPath.split('?')[0].split('#')[0];
  const slashNormalized = withoutQuery.replace(/\\/g, '/');
  const lastSlash = slashNormalized.lastIndexOf('/');
  return (lastSlash >= 0 ? slashNormalized.slice(lastSlash + 1) : slashNormalized).trim();
}

/**
 * Looks up a Vite-bundled local asset URL corresponding to a canonical path or filename.
 */
export function getBundledLocalAssetUrl(pathOrKey?: string | null): string | null {
  if (typeof pathOrKey !== 'string' || !pathOrKey.trim()) return null;
  const trimmed = pathOrKey.trim().toLowerCase();
  if (bundledAssetRegistry.has(trimmed)) {
    return bundledAssetRegistry.get(trimmed) || null;
  }
  const filename = extractFilenameFromPath(trimmed).toLowerCase();
  if (filename && bundledAssetRegistry.has(filename)) {
    return bundledAssetRegistry.get(filename) || null;
  }
  const canonical = CANONICAL_PUBLIC_ASSET_MAP[filename];
  if (canonical) {
    const canonicalName = extractFilenameFromPath(canonical).toLowerCase();
    if (bundledAssetRegistry.has(canonicalName)) {
      return bundledAssetRegistry.get(canonicalName) || null;
    }
  }
  return null;
}

function resolveCategoryThemeKey(categoryOrTheme?: string | null): string {
  const raw = (categoryOrTheme || '').trim().toLowerCase();
  if (!raw) return 'phones';
  if (raw === 'phones' || /phone|mobile|tablet|ipad|smartphone|هواتف|جوال/.test(raw)) {
    return 'phones';
  }
  if (raw === 'laptops' || /laptop|macbook|computer|notebook|pc|لابتوب|كمبيوتر/.test(raw)) {
    return 'laptops';
  }
  if (raw === 'audio' || /audio|headphone|earbud|airpod|sound|سماعات|صوت/.test(raw)) {
    return 'audio';
  }
  if (raw === 'wearables' || /watch|wearable|band|ساعات/.test(raw)) {
    return 'wearables';
  }
  if (raw === 'smarthome' || /home|robot|vacuum|router|wifi|tv|camera|منزل|تلفاز/.test(raw)) {
    return 'smarthome';
  }
  if (raw === 'power' || /power|bank|charger|cable|adapter|gadget|speaker|drone|gaming|شاحن|طاقة|اكسسوارات/.test(raw)) {
    return 'power';
  }
  return 'phones';
}

/**
 * Returns a guaranteed local fallback image for a given product category or banner theme.
 * Uses the Vite-bundled category banner if registered, falling back to LOCAL_SAFE_FALLBACK_ASSET.
 */
export function getBundledCategoryFallbackImage(categoryOrTheme?: string | null): string {
  const themeKey = resolveCategoryThemeKey(categoryOrTheme);
  const direct =
    bundledAssetRegistry.get(`theme:${themeKey}`) ||
    bundledAssetRegistry.get(themeKey);
  return direct || LOCAL_SAFE_FALLBACK_ASSET;
}

/**
 * Normalizes a local image or media reference without mutating external CDN URLs, data: URLs, or blob: URLs.
 * - Converts Windows backslashes, `./public/`, `public/`, `src/assets/images/` prefixes
 * - Restores canonical casing & extensions for known `/images/*`, `/videos/*`, `/api/catalog/media/*`, and root public files
 * - Strips transient dev/preview origins from local `/images/*` or `/api/catalog/media/*` URLs
 */
export function normalizeLocalAssetPath(rawPath: string | undefined | null): string {
  if (typeof rawPath !== 'string') return '';
  const trimmed = rawPath.trim();
  if (!trimmed) return '';

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:') || lower.startsWith('blob:')) {
    return trimmed;
  }

  // Handle full HTTP(S) URLs: preserve external CDN URLs, unwrap local-origin asset/media URLs
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname.toLowerCase().endsWith('mixkit.co')) {
        return '/videos/oppo-reno16-series-5g.mp4';
      }
      const pathname = parsed.pathname;
      const pathnameLower = pathname.toLowerCase();
      if (pathnameLower.startsWith('/api/catalog/media/')) {
        const suffix = pathname.slice('/api/catalog/media/'.length);
        const alias = LEGACY_CATALOG_MEDIA_ALIASES[suffix.toLowerCase()];
        return alias || pathname;
      }
      const filename = extractFilenameFromPath(pathnameLower);
      if (CANONICAL_PUBLIC_ASSET_MAP[filename]) {
        return CANONICAL_PUBLIC_ASSET_MAP[filename];
      }
      const bundledMatch = getBundledLocalAssetUrl(filename);
      if (bundledMatch && (pathnameLower.includes('/assets/') || pathnameLower.includes('/images/'))) {
        return bundledMatch;
      }
    } catch {
      return trimmed;
    }
    return trimmed;
  }

  // Clean slashes & relative FS prefixes (e.g. "./public/images/foo.jpg", "src\\assets\\images\\foo.jpg")
  let cleaned = trimmed
    .replace(/\\/g, '/')
    .replace(/^(?:\.\/)+/, '')
    .replace(/^\/+/, '/');

  if (/^\/?public\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^\/?public/i, '');
  }

  // Preserve server-persisted catalog media URLs (including accidental missing leading slash)
  if (/^\/?api\/catalog\/media\//i.test(cleaned)) {
    const suffix = cleaned.replace(/^\/?api\/catalog\/media\//i, '');
    const alias = LEGACY_CATALOG_MEDIA_ALIASES[suffix.toLowerCase()];
    return alias || `/api/catalog/media/${suffix}`;
  }

  // Preserve Vite /assets/ output hashes as root-relative paths
  if (/^\/?assets\//i.test(cleaned)) {
    return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  }

  const filenameLower = extractFilenameFromPath(cleaned).toLowerCase();
  if (filenameLower && CANONICAL_PUBLIC_ASSET_MAP[filenameLower]) {
    return CANONICAL_PUBLIC_ASSET_MAP[filenameLower];
  }

  // Check if path points to a bundled src/assets/images/* file
  const bundled = getBundledLocalAssetUrl(filenameLower);
  if (bundled) {
    return bundled;
  }

  // Normalize missing leading slash on known local folders
  if (/^(images|videos)\//i.test(cleaned)) {
    return `/${cleaned}`;
  }

  return cleaned;
}

/**
 * Returns true if the URL references a project-local file or Vite-bundled static asset.
 */
export function isLocalOrBundledAssetPath(url?: string | null): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('/images/') ||
    trimmed.startsWith('/videos/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/api/catalog/media/')
  ) {
    return true;
  }
  const filename = extractFilenameFromPath(trimmed).toLowerCase();
  return Boolean(CANONICAL_PUBLIC_ASSET_MAP[filename] || getBundledLocalAssetUrl(filename));
}

function isPlaceholderOrInlineFallback(
  url: string | undefined | null,
  placeholderFallbackUrl?: string
): boolean {
  if (typeof url !== 'string') return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('data:image/')) return true;
  if (placeholderFallbackUrl && trimmed === placeholderFallbackUrl.trim()) return true;
  if (trimmed === LOCAL_SAFE_FALLBACK_ASSET) return true;
  return false;
}

function seedHasLocalImages(seed?: Product): boolean {
  if (!seed) return false;
  if (Array.isArray(seed.images) && seed.images.some((img) => isLocalOrBundledAssetPath(img))) {
    return true;
  }
  if (seed.colorImages && Object.values(seed.colorImages).some((img) => isLocalOrBundledAssetPath(img))) {
    return true;
  }
  return false;
}

/**
 * Non-destructively restores and normalizes local image paths and asset references
 * on a product record without touching prices, titles, categories, stock, or reviews.
 */
export function recoverProductLocalImages<T extends Product>(
  product: T,
  seedProduct?: Product,
  placeholderFallbackUrl?: string
): { product: T; changed: boolean } {
  let changed = false;

  const rawImages = Array.isArray(product.images) ? product.images : [];
  const normalizedImages = rawImages
    .filter((img): img is string => typeof img === 'string' && img.trim().length > 0)
    .map((img) => {
      const normalized = normalizeLocalAssetPath(img);
      if (normalized !== img) changed = true;
      return normalized;
    });

  let finalImages = normalizedImages;

  const hasSeedLocal = seedHasLocalImages(seedProduct);
  const allCurrentImagesAreFallbacks =
    finalImages.length === 0 ||
    finalImages.every((img) => isPlaceholderOrInlineFallback(img, placeholderFallbackUrl));

  if (hasSeedLocal && seedProduct && allCurrentImagesAreFallbacks) {
    const recoveredSeedImages = (seedProduct.images || [])
      .filter((img): img is string => typeof img === 'string' && img.trim().length > 0)
      .map((img) => normalizeLocalAssetPath(img));
    if (recoveredSeedImages.length > 0) {
      finalImages = recoveredSeedImages;
      changed = true;
    }
  }

  // Normalize colorImages & recover missing local color image references from seedProduct
  let nextColorImages: Record<string, string> | undefined = product.colorImages;
  if (product.colorImages && typeof product.colorImages === 'object') {
    const updatedMap: Record<string, string> = {};
    for (const [colorName, colorUrl] of Object.entries(product.colorImages)) {
      if (typeof colorUrl !== 'string') continue;
      const trimmed = colorUrl.trim();
      if (!trimmed) continue;
      const normalized = normalizeLocalAssetPath(trimmed);
      if (normalized !== colorUrl) changed = true;
      updatedMap[colorName] = normalized;
    }
    nextColorImages = updatedMap;
  }

  if (hasSeedLocal && seedProduct?.colorImages) {
    const mergedColorImages: Record<string, string> = { ...(nextColorImages || {}) };
    for (const [seedColor, seedUrl] of Object.entries(seedProduct.colorImages)) {
      const existingUrl = mergedColorImages[seedColor];
      const normalizedSeedUrl = normalizeLocalAssetPath(seedUrl);
      if (
        isLocalOrBundledAssetPath(normalizedSeedUrl) &&
        (!existingUrl || isPlaceholderOrInlineFallback(existingUrl, placeholderFallbackUrl))
      ) {
        mergedColorImages[seedColor] = normalizedSeedUrl;
        changed = true;
      }
    }
    nextColorImages = mergedColorImages;
  }

  // Normalize structured colors[].imageUrl (and fill from nextColorImages if empty/fallback)
  let nextColors = product.colors;
  if (Array.isArray(product.colors) && product.colors.length > 0) {
    const seedColorUrlByName = new Map<string, string>();
    if (seedProduct?.colorImages) {
      for (const [k, v] of Object.entries(seedProduct.colorImages)) {
        if (typeof v === 'string' && v.trim()) {
          seedColorUrlByName.set(k.trim().toLowerCase(), normalizeLocalAssetPath(v));
        }
      }
    }
    if (Array.isArray(seedProduct?.colors)) {
      for (const entry of seedProduct.colors) {
        if (isStructuredColorOption(entry) && entry.imageUrl?.trim()) {
          seedColorUrlByName.set(
            entry.name.trim().toLowerCase(),
            normalizeLocalAssetPath(entry.imageUrl)
          );
        }
      }
    }

    nextColors = product.colors.map((entry) => {
      if (!isStructuredColorOption(entry)) return entry;
      const colorOpt: ProductColorOption = { ...entry };
      const currentUrl = typeof colorOpt.imageUrl === 'string' ? colorOpt.imageUrl.trim() : '';
      const normalizedCurrent = currentUrl ? normalizeLocalAssetPath(currentUrl) : '';
      if (normalizedCurrent && normalizedCurrent !== currentUrl) {
        colorOpt.imageUrl = normalizedCurrent;
        changed = true;
      }
      if (!normalizedCurrent || isPlaceholderOrInlineFallback(normalizedCurrent, placeholderFallbackUrl)) {
        const fromMap =
          nextColorImages?.[colorOpt.name] ||
          seedColorUrlByName.get(colorOpt.name.trim().toLowerCase());
        if (fromMap && !isPlaceholderOrInlineFallback(fromMap, placeholderFallbackUrl)) {
          colorOpt.imageUrl = fromMap;
          changed = true;
        }
      }
      return colorOpt;
    });
  }

  // Normalize variant.image paths
  let nextVariants = product.variants;
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    nextVariants = product.variants.map((variant) => {
      if (!variant.image) return variant;
      const normalizedVarImg = normalizeLocalAssetPath(variant.image);
      if (normalizedVarImg !== variant.image) {
        changed = true;
        return { ...variant, image: normalizedVarImg };
      }
      return variant;
    });
  }

  // Normalize / restore local videoUrl if applicable
  let nextVideoUrl = product.videoUrl;
  if (typeof product.videoUrl === 'string' && product.videoUrl.trim()) {
    const normalizedVideo = normalizeLocalAssetPath(product.videoUrl);
    if (normalizedVideo !== product.videoUrl) {
      nextVideoUrl = normalizedVideo;
      changed = true;
    }
  } else if (seedProduct?.videoUrl && isLocalOrBundledAssetPath(seedProduct.videoUrl)) {
    nextVideoUrl = normalizeLocalAssetPath(seedProduct.videoUrl);
    changed = true;
  }

  if (!changed) {
    return { product, changed: false };
  }

  return {
    changed: true,
    product: {
      ...product,
      images: finalImages,
      ...(nextColorImages !== undefined ? { colorImages: nextColorImages } : {}),
      ...(nextColors !== undefined ? { colors: nextColors } : {}),
      ...(nextVariants !== undefined ? { variants: nextVariants } : {}),
      ...(nextVideoUrl !== undefined ? { videoUrl: nextVideoUrl } : {}),
    },
  };
}

/**
 * Builds an ordered deduplicated fallback queue for any product image slot:
 * 1. Normalized primary source & its Vite-bundled static copy (if `/images/*` fails)
 * 2. Secondary product gallery, colorImages, and variant images
 * 3. Category-matched bundled local asset banner -> global store logo
 */
export function buildProductImageCandidates(
  product?: Partial<Pick<Product, 'images' | 'colorImages' | 'colors' | 'variants' | 'category'>> | null,
  primarySrc?: string | null,
  categoryHint?: string | null,
  options?: { includeCategoryFallback?: boolean }
): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();
  const includeCategoryFallback = options?.includeCategoryFallback !== false;

  const pushCandidate = (raw?: string | null) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const normalized = normalizeLocalAssetPath(trimmed);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      candidates.push(normalized);
    }
    const bundledCopy = getBundledLocalAssetUrl(normalized) || getBundledLocalAssetUrl(trimmed);
    if (bundledCopy && !seen.has(bundledCopy)) {
      seen.add(bundledCopy);
      candidates.push(bundledCopy);
    }
  };

  pushCandidate(primarySrc);

  if (product) {
    if (Array.isArray(product.images)) {
      for (const img of product.images) pushCandidate(img);
    }
    if (product.colorImages && typeof product.colorImages === 'object') {
      for (const img of Object.values(product.colorImages)) pushCandidate(img);
    }
    if (Array.isArray(product.colors)) {
      for (const entry of product.colors) {
        if (isStructuredColorOption(entry) && entry.imageUrl) {
          pushCandidate(entry.imageUrl);
        }
      }
    }
    if (Array.isArray(product.variants)) {
      for (const variant of product.variants) {
        if (variant.image) pushCandidate(variant.image);
      }
    }
  }

  if (includeCategoryFallback) {
    const categoryFallback = getBundledCategoryFallbackImage(categoryHint ?? product?.category);
    if (categoryFallback && !seen.has(categoryFallback)) {
      seen.add(categoryFallback);
      candidates.push(categoryFallback);
    }
  }

  if (!seen.has(LOCAL_SAFE_FALLBACK_ASSET)) {
    seen.add(LOCAL_SAFE_FALLBACK_ASSET);
    candidates.push(LOCAL_SAFE_FALLBACK_ASSET);
  }

  return candidates;
}
