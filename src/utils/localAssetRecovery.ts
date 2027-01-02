import { Product, ProductColorOption } from '../types';
import { isStructuredColorOption } from './colorVariantHelpers';
import { isTrustedStoreServerAssetUrl } from './apiUrlHelpers';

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
  'acefast-e71-magnetic-camera-grip.mp4': '/videos/acefast-e71-magnetic-camera-grip.mp4',
  'acefast_e71_holder__1__b1e017d5.mp4': '/videos/acefast-e71-magnetic-camera-grip.mp4',
  'acefast-e71-magnetic-camera-grip-thumb.jpg': '/images/acefast-e71-magnetic-camera-grip-thumb.jpg',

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

  // Local Category Banners stored in public/images/ (and mirrored in src/assets/images/)
  'cat_banner_phones_1794926015025.jpg': '/images/cat_banner_phones_1794926015025.jpg',
  'cat_banner_phones_1794926015025.jpeg': '/images/cat_banner_phones_1794926015025.jpg',
  'cat_banner_laptops_1794926015514.jpg': '/images/cat_banner_laptops_1794926015514.jpg',
  'cat_banner_laptops_1794926015514.jpeg': '/images/cat_banner_laptops_1794926015514.jpg',
  'cat_banner_audio_1794926015357.jpg': '/images/cat_banner_audio_1794926015357.jpg',
  'cat_banner_audio_1794926015357.jpeg': '/images/cat_banner_audio_1794926015357.jpg',
  'cat_banner_wearables_1794926014940.jpg': '/images/cat_banner_wearables_1794926014940.jpg',
  'cat_banner_wearables_1794926014940.jpeg': '/images/cat_banner_wearables_1794926014940.jpg',
  'cat_banner_power_gadgets_1794926015997.jpg': '/images/cat_banner_power_gadgets_1794926015997.jpg',
  'cat_banner_power_gadgets_1794926015997.jpeg': '/images/cat_banner_power_gadgets_1794926015997.jpg',
  'cat_banner_smart_home_1794926016257.jpg': '/images/cat_banner_smart_home_1794926016257.jpg',
  'cat_banner_smart_home_1794926016257.jpeg': '/images/cat_banner_smart_home_1794926016257.jpg',

  // Local Studio Product Photography stored in public/images/ (and mirrored in src/assets/images/)
  'flagship_phone_studio_1796822590299.jpg': '/images/flagship_phone_studio_1796822590299.jpg',
  'flagship_phone_studio_1796822590299.jpeg': '/images/flagship_phone_studio_1796822590299.jpg',
  'pro_laptop_studio_1796822590428.jpg': '/images/pro_laptop_studio_1796822590428.jpg',
  'pro_laptop_studio_1796822590428.jpeg': '/images/pro_laptop_studio_1796822590428.jpg',
  'anc_headphones_studio_1796822590636.jpg': '/images/anc_headphones_studio_1796822590636.jpg',
  'anc_headphones_studio_1796822590636.jpeg': '/images/anc_headphones_studio_1796822590636.jpg',
  'smartwatch_ultra_studio_1796822591377.jpg': '/images/smartwatch_ultra_studio_1796822591377.jpg',
  'smartwatch_ultra_studio_1796822591377.jpeg': '/images/smartwatch_ultra_studio_1796822591377.jpg',
  'gan_powerbank_studio_1796822590757.jpg': '/images/gan_powerbank_studio_1796822590757.jpg',
  'gan_powerbank_studio_1796822590757.jpeg': '/images/gan_powerbank_studio_1796822590757.jpg',
};

const STUDIO_FALLBACK_BY_THEME: Record<string, string> = {
  phones: '/images/flagship_phone_studio_1796822590299.jpg',
  laptops: '/images/pro_laptop_studio_1796822590428.jpg',
  audio: '/images/anc_headphones_studio_1796822590636.jpg',
  wearables: '/images/smartwatch_ultra_studio_1796822591377.jpg',
  power: '/images/gan_powerbank_studio_1796822590757.jpg',
  smarthome: '/images/cat_banner_smart_home_1794926016257.jpg',
};

const CATEGORY_BANNER_BY_THEME: Record<string, string> = {
  phones: '/images/cat_banner_phones_1794926015025.jpg',
  laptops: '/images/cat_banner_laptops_1794926015514.jpg',
  audio: '/images/cat_banner_audio_1794926015357.jpg',
  wearables: '/images/cat_banner_wearables_1794926014940.jpg',
  power: '/images/cat_banner_power_gadgets_1794926015997.jpg',
  smarthome: '/images/cat_banner_smart_home_1794926016257.jpg',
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
 * Returns a guaranteed local studio fallback photo under `/images/` matching the product category.
 */
export function getLocalProductFallbackByCategory(categoryOrTheme?: string | null): string {
  const themeKey = resolveCategoryThemeKey(categoryOrTheme);
  return STUDIO_FALLBACK_BY_THEME[themeKey] || STUDIO_FALLBACK_BY_THEME.phones;
}

/**
 * Returns a guaranteed local fallback image for a given product category or banner theme.
 * Uses the Vite-bundled category banner if registered, falling back to canonical /images/ banner.
 */
export function getBundledCategoryFallbackImage(categoryOrTheme?: string | null): string {
  const themeKey = resolveCategoryThemeKey(categoryOrTheme);
  const direct =
    bundledAssetRegistry.get(`theme:${themeKey}`) ||
    bundledAssetRegistry.get(themeKey) ||
    CATEGORY_BANNER_BY_THEME[themeKey];
  return direct || LOCAL_SAFE_FALLBACK_ASSET;
}

function isLocalProjectOriginHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  if (lower === 'localhost' || lower === '127.0.0.1' || lower === '0.0.0.0' || lower === '::1') {
    return true;
  }
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return lower === window.location.hostname.toLowerCase();
  }
  return false;
}

export function isTrustedFirebaseStorageUrl(url?: string | null): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('//')) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      (host === 'firebasestorage.googleapis.com' && parsed.pathname.includes('/o/')) ||
      (host.endsWith('.firebasestorage.app') && parsed.pathname.length > 1) ||
      (host === 'storage.googleapis.com' && parsed.pathname.includes('/o/'))
    );
  } catch {
    return false;
  }
}

function isLocalRootPath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return (
    lower.startsWith('/images/') ||
    lower.startsWith('/videos/') ||
    lower.startsWith('/assets/') ||
    lower.startsWith('/api/catalog/media/') ||
    lower.startsWith('/api/catalog/attachments/') ||
    lower.startsWith('/products/') ||
    lower.startsWith('/uploads/') ||
    Boolean(CANONICAL_PUBLIC_ASSET_MAP[extractFilenameFromPath(lower)])
  );
}

/**
 * Normalizes a local or uploaded image/media reference and blocks external browser/web URLs.
 * - Preserves `data:image/...`, `data:video/...`, and `blob:...` user-uploaded URLs
 * - Preserves trusted Firebase Storage HTTPS download URLs (`firebasestorage.googleapis.com`, `*.firebasestorage.app`)
 * - Converts Windows backslashes, `./public/`, `public/`, `src/assets/images/` prefixes
 * - Restores canonical casing & extensions for known `/images/*`, `/videos/*`, `/api/catalog/media/*`, and root public files
 * - Unwraps same-origin or localhost URLs pointing to `/images/*` or `/api/catalog/media/*`
 * - Rejects untrusted external web URLs (returning `categoryHint ? getLocalProductFallbackByCategory(categoryHint) : ''`)
 */
export function normalizeLocalAssetPath(
  rawPath: string | undefined | null,
  categoryHint?: string | null
): string {
  if (typeof rawPath !== 'string') {
    return categoryHint ? getLocalProductFallbackByCategory(categoryHint) : '';
  }
  const trimmed = rawPath.trim();
  if (!trimmed) {
    return categoryHint ? getLocalProductFallbackByCategory(categoryHint) : '';
  }

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:image/') || lower.startsWith('data:video/') || lower.startsWith('blob:')) {
    return trimmed;
  }
  if (lower.startsWith('data:')) {
    return categoryHint ? getLocalProductFallbackByCategory(categoryHint) : '';
  }

  // Handle full HTTP(S) or protocol-relative URLs: preserve trusted Firebase Storage URLs & known local paths, block all untrusted external web URLs
  if (lower.startsWith('http://') || lower.startsWith('https://') || trimmed.startsWith('//')) {
    try {
      const parsed = new URL(trimmed.startsWith('//') ? `https:${trimmed}` : trimmed);
      if (parsed.hostname.toLowerCase().endsWith('mixkit.co')) {
        return '/videos/oppo-reno16-series-5g.mp4';
      }
      if (
        !trimmed.startsWith('//') &&
        (isTrustedFirebaseStorageUrl(trimmed) || isTrustedStoreServerAssetUrl(trimmed))
      ) {
        return trimmed;
      }
      const pathname = parsed.pathname;
      const pathnameLower = pathname.toLowerCase();
      if (pathnameLower.startsWith('/api/catalog/media/')) {
        const suffix = pathname.slice('/api/catalog/media/'.length);
        const alias = LEGACY_CATALOG_MEDIA_ALIASES[suffix.toLowerCase()];
        return alias || pathname;
      }
      if (pathnameLower.startsWith('/api/catalog/attachments/')) {
        return pathname;
      }
      const filename = extractFilenameFromPath(pathnameLower);
      if (CANONICAL_PUBLIC_ASSET_MAP[filename]) {
        return CANONICAL_PUBLIC_ASSET_MAP[filename];
      }
      const bundledMatch = getBundledLocalAssetUrl(filename);
      if (bundledMatch && (pathnameLower.includes('/assets/') || pathnameLower.includes('/images/'))) {
        return bundledMatch;
      }
      if (isLocalProjectOriginHostname(parsed.hostname) && isLocalRootPath(pathname)) {
        return pathname;
      }
    } catch {
      return categoryHint ? getLocalProductFallbackByCategory(categoryHint) : '';
    }
    return categoryHint ? getLocalProductFallbackByCategory(categoryHint) : '';
  }

  // Clean slashes & relative FS prefixes (e.g. "./public/images/foo.jpg", "src\\assets\\images\\foo.jpg")
  let cleaned = trimmed
    .replace(/\\/g, '/')
    .replace(/^(?:\.\/)+/, '')
    .replace(/^\/+/, '/');

  if (/^\/?public\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^\/?public/i, '');
  }

  // Preserve server-persisted catalog media & attachment URLs (including accidental missing leading slash)
  if (/^\/?api\/catalog\/media\//i.test(cleaned)) {
    const suffix = cleaned.replace(/^\/?api\/catalog\/media\//i, '');
    const alias = LEGACY_CATALOG_MEDIA_ALIASES[suffix.toLowerCase()];
    return alias || `/api/catalog/media/${suffix}`;
  }
  if (/^\/?api\/catalog\/attachments\//i.test(cleaned)) {
    const suffix = cleaned.replace(/^\/?api\/catalog\/attachments\//i, '');
    return `/api/catalog/attachments/${suffix}`;
  }

  const filenameLower = extractFilenameFromPath(cleaned).toLowerCase();
  if (filenameLower && CANONICAL_PUBLIC_ASSET_MAP[filenameLower]) {
    return CANONICAL_PUBLIC_ASSET_MAP[filenameLower];
  }

  // Preserve Vite /assets/ output hashes as root-relative paths
  if (/^\/?assets\//i.test(cleaned)) {
    return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  }

  // Check if path points to a bundled src/assets/images/* file
  const bundled = getBundledLocalAssetUrl(filenameLower);
  if (bundled) {
    return bundled;
  }

  // Normalize missing leading slash on known local folders
  if (/^(images|videos|products|uploads)\//i.test(cleaned)) {
    return `/${cleaned}`;
  }

  if (cleaned.startsWith('/')) {
    return cleaned;
  }

  return categoryHint ? getLocalProductFallbackByCategory(categoryHint) : '';
}

/**
 * Returns true if the URL is a valid local/bundled project asset, trusted Firebase Storage download URL,
 * or user-uploaded image/video (`data:` / `blob:`).
 * Rejects untrusted external browser/web URLs (`http://`, `https://`, `//`).
 */
export function isAllowedLocalOrUploadedMediaUrl(url?: string | null): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:image/') || lower.startsWith('data:video/') || lower.startsWith('blob:')) {
    return true;
  }
  const normalized = normalizeLocalAssetPath(trimmed);
  return Boolean(
    normalized &&
      (normalized.startsWith('/') ||
        isTrustedFirebaseStorageUrl(normalized) ||
        isTrustedStoreServerAssetUrl(normalized))
  );
}

/**
 * Returns true if the URL references a project-local file or Vite-bundled static asset.
 */
export function isLocalOrBundledAssetPath(url?: string | null): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://') || trimmed.startsWith('//')) {
    return false;
  }
  if (
    trimmed.startsWith('/images/') ||
    trimmed.startsWith('/videos/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/api/catalog/media/') ||
    trimmed.startsWith('/api/catalog/attachments/') ||
    trimmed.startsWith('/products/') ||
    trimmed.startsWith('/uploads/')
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
 * Strips external browser/web URLs and repairs empty slots with local studio fallbacks.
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
    })
    .filter((img) => Boolean(img));

  let finalImages = normalizedImages;

  const hasSeedLocal = seedHasLocalImages(seedProduct);
  const allCurrentImagesAreFallbacks =
    finalImages.length === 0 ||
    finalImages.every((img) => isPlaceholderOrInlineFallback(img, placeholderFallbackUrl));

  if (hasSeedLocal && seedProduct && allCurrentImagesAreFallbacks) {
    const recoveredSeedImages = (seedProduct.images || [])
      .filter((img): img is string => typeof img === 'string' && img.trim().length > 0)
      .map((img) => normalizeLocalAssetPath(img))
      .filter((img) => Boolean(img));
    if (recoveredSeedImages.length > 0) {
      finalImages = recoveredSeedImages;
      changed = true;
    }
  }

  if (finalImages.length === 0) {
    finalImages = [getLocalProductFallbackByCategory(product.category)];
    changed = true;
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
      if (normalized) {
        updatedMap[colorName] = normalized;
      }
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
          const normalized = normalizeLocalAssetPath(v);
          if (normalized) {
            seedColorUrlByName.set(k.trim().toLowerCase(), normalized);
          }
        }
      }
    }
    if (Array.isArray(seedProduct?.colors)) {
      for (const entry of seedProduct.colors) {
        if (isStructuredColorOption(entry) && entry.imageUrl?.trim()) {
          const normalized = normalizeLocalAssetPath(entry.imageUrl);
          if (normalized) {
            seedColorUrlByName.set(entry.name.trim().toLowerCase(), normalized);
          }
        }
      }
    }

    nextColors = product.colors.map((entry) => {
      if (!isStructuredColorOption(entry)) return entry;
      const colorOpt: ProductColorOption = { ...entry };
      const currentUrl = typeof colorOpt.imageUrl === 'string' ? colorOpt.imageUrl.trim() : '';
      const normalizedCurrent = currentUrl ? normalizeLocalAssetPath(currentUrl) : '';
      if (normalizedCurrent !== currentUrl) {
        colorOpt.imageUrl = normalizedCurrent || '';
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

  // Normalize variant.image paths (strip rejected external URLs to undefined)
  let nextVariants = product.variants;
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    nextVariants = product.variants.map((variant) => {
      if (!variant.image) return variant;
      const normalizedVarImg = normalizeLocalAssetPath(variant.image);
      if (normalizedVarImg !== variant.image) {
        changed = true;
        if (!normalizedVarImg) {
          const rest = { ...variant };
          delete rest.image;
          return rest;
        }
        return { ...variant, image: normalizedVarImg };
      }
      return variant;
    });
  }

  // Normalize / strip external videoUrl
  let nextVideoUrl = product.videoUrl;
  if (typeof product.videoUrl === 'string' && product.videoUrl.trim()) {
    const normalizedVideo = normalizeLocalAssetPath(product.videoUrl);
    if (normalizedVideo !== product.videoUrl) {
      nextVideoUrl = normalizedVideo || undefined;
      changed = true;
    }
  } else if (seedProduct?.videoUrl && isLocalOrBundledAssetPath(seedProduct.videoUrl)) {
    nextVideoUrl = normalizeLocalAssetPath(seedProduct.videoUrl);
    changed = true;
  }

  if (!changed) {
    return { product, changed: false };
  }

  const nextProduct: T = {
    ...product,
    images: finalImages,
    ...(nextColorImages !== undefined ? { colorImages: nextColorImages } : {}),
    ...(nextColors !== undefined ? { colors: nextColors } : {}),
    ...(nextVariants !== undefined ? { variants: nextVariants } : {}),
  };

  if (nextVideoUrl) {
    nextProduct.videoUrl = nextVideoUrl;
  } else {
    delete nextProduct.videoUrl;
  }

  return {
    changed: true,
    product: nextProduct,
  };
}

/**
 * Builds an ordered deduplicated fallback queue for any product image slot:
 * 1. Normalized primary source & its Vite-bundled static copy (if `/images/*` fails)
 * 2. Secondary product gallery, colorImages, and variant images
 * 3. Category-matched studio & banner local assets -> global store logo
 * Rejects any external browser/web URLs.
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
    if (!normalized) return;
    if (!seen.has(normalized)) {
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
    const resolvedCategory = categoryHint ?? product?.category;
    const studioFallback = getLocalProductFallbackByCategory(resolvedCategory);
    pushCandidate(studioFallback);
    const categoryFallback = getBundledCategoryFallbackImage(resolvedCategory);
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
