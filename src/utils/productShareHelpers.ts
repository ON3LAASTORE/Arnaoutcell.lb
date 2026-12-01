import { Language, Product, ProductVariant } from '../types';
import { resolveColorShowcaseImage } from './colorVariantHelpers';
import { resolveFullResolutionImageUrl } from './imageResolutionHelpers';

export interface ProductShareUrlOptions {
  variantId?: string | null;
  color?: string | null;
}

export interface ProductShareMetadataOptions {
  origin: string;
  lang: Language;
  storeName?: string;
  activePrice?: number;
  selectedVariant?: ProductVariant | null;
  selectedColor?: string | null;
  selectedCapacity?: string | null;
  activeImageUrl?: string | null;
}

export interface ProductShareMetadata {
  title: string;
  text: string;
  url: string;
  imageUrl: string;
}

export type WebShareOutcomeStatus =
  | 'shared-with-image'
  | 'shared-link'
  | 'copied'
  | 'cancelled'
  | 'unavailable';

export interface WebShareOutcome {
  status: WebShareOutcomeStatus;
  url: string;
  title: string;
  sharedImage: boolean;
  copiedText?: string;
}

export interface WebShareDependencies {
  navigatorObj?: {
    share?: (data: ShareData) => Promise<void>;
    canShare?: (data?: ShareData) => boolean;
    clipboard?: { writeText?: (text: string) => Promise<void> };
  };
  documentObj?: Document;
  fetchImpl?: typeof fetch;
  preloadedImageFile?: File | null;
}

const MIME_EXTENSION_MAP: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

const SHAREABLE_RASTER_MIME_REGEX = /^image\/(jpeg|jpg|png|webp|gif|avif)$/i;
const MAX_PREPARED_IMAGE_CACHE = 24;
const preparedImageFileCache = new Map<string, File>();

export function clearPreparedShareImageCache(): void {
  preparedImageFileCache.clear();
}

function resolveCleanOrigin(origin?: string): string {
  if (origin && origin.trim()) {
    return origin.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'https://onalaastore.com';
}

export function sanitizeShareFilename(name: string, mimeType: string): string {
  const normalizedMime = mimeType.toLowerCase() === 'image/jpg' ? 'image/jpeg' : mimeType.toLowerCase();
  const ext = MIME_EXTENSION_MAP[normalizedMime] || 'jpg';
  const slug = String(name || 'product')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'product'}.${ext}`;
}

/**
 * Builds the canonical deep-link URL for sharing a product (preserving active variant & color).
 */
export function buildProductShareUrl(
  origin: string,
  productId: string,
  options: ProductShareUrlOptions = {}
): string {
  const cleanOrigin = resolveCleanOrigin(origin);
  const base = `${cleanOrigin}/product/${encodeURIComponent(productId)}`;
  const params = new URLSearchParams();
  if (options.variantId && options.variantId.trim()) {
    params.set('variant', options.variantId.trim());
  }
  if (options.color && options.color.trim()) {
    params.set('color', options.color.trim());
  }
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

/**
 * Formats localized share text with product title, selected option details, and USD price.
 */
export function buildProductShareText(
  product: Pick<Product, 'name' | 'nameAr' | 'brand' | 'price'>,
  options: Pick<
    ProductShareMetadataOptions,
    'lang' | 'storeName' | 'activePrice' | 'selectedColor' | 'selectedCapacity'
  >
): string {
  const localizedName =
    options.lang === 'ar' ? product.nameAr || product.name : product.name;
  const priceValue =
    typeof options.activePrice === 'number' && Number.isFinite(options.activePrice) && options.activePrice >= 0
      ? options.activePrice
      : Number(product.price) || 0;
  const formattedPrice = `$${Number.isInteger(priceValue) ? priceValue : priceValue.toFixed(2)}`;
  const optionDetails = [options.selectedCapacity, options.selectedColor]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' · ');
  const storeName = (options.storeName || 'ON ALAA STORE').trim();

  if (options.lang === 'ar') {
    const detailPart = optionDetails ? ` (${optionDetails})` : '';
    return `${localizedName}${detailPart} — ${formattedPrice} في ${storeName}`;
  }

  const detailPart = optionDetails ? ` (${optionDetails})` : '';
  return `${localizedName}${detailPart} — ${formattedPrice} at ${storeName}`;
}

/**
 * Resolves the best absolute URL (or data URI) for the currently displayed product image.
 */
export function resolveProductShareImageUrl(
  product: Pick<Product, 'id' | 'images' | 'colors' | 'colorImages' | 'variants'>,
  options: {
    origin: string;
    activeImageUrl?: string | null;
    selectedVariant?: ProductVariant | null;
    selectedColor?: string | null;
  }
): string {
  const cleanOrigin = resolveCleanOrigin(options.origin);
  const colorImg = options.selectedColor
    ? resolveColorShowcaseImage(product, options.selectedColor)
    : undefined;

  const candidates = [
    options.activeImageUrl,
    options.selectedVariant?.image,
    colorImg,
    ...(Array.isArray(product.images) ? product.images : []),
  ];

  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('data:image/')) return trimmed;
    const full = resolveFullResolutionImageUrl(trimmed) || trimmed;
    if (/^https?:\/\//i.test(full)) return full;
    if (full.startsWith('//')) return `https:${full}`;
    return full.startsWith('/') ? `${cleanOrigin}${full}` : `${cleanOrigin}/${full}`;
  }

  return `${cleanOrigin}/api/seo/og-image/${encodeURIComponent(product.id)}`;
}

/**
 * Builds complete metadata (title, text, URL, and imageUrl) for Web Share API sharing.
 */
export function buildProductShareMetadata(
  product: Product,
  options: ProductShareMetadataOptions
): ProductShareMetadata {
  const localizedName =
    options.lang === 'ar' ? product.nameAr || product.name : product.name;

  return {
    title: localizedName,
    text: buildProductShareText(product, options),
    url: buildProductShareUrl(options.origin, product.id, {
      variantId: options.selectedVariant?.id,
      color: options.selectedColor,
    }),
    imageUrl: resolveProductShareImageUrl(product, {
      origin: options.origin,
      activeImageUrl: options.activeImageUrl,
      selectedVariant: options.selectedVariant,
      selectedColor: options.selectedColor,
    }),
  };
}

function decodeBase64DataImageToFile(dataUri: string, productName: string): File | null {
  const match = dataUri
    .trim()
    .match(/^data:(image\/(?:png|jpeg|jpg|webp|gif|avif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match || typeof File === 'undefined') return null;

  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  try {
    const cleanBase64 = match[2].replace(/\s+/g, '');
    const binaryStr = atob(cleanBase64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i += 1) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    if (bytes.length === 0) return null;
    const filename = sanitizeShareFilename(productName, mimeType);
    return new File([bytes], filename, { type: mimeType });
  } catch {
    return null;
  }
}

/**
 * Fetches or decodes a product image into a shareable raster `File` object for Web Share API Level 2.
 * Returns null gracefully if CORS/network prevents reading image bytes or image is non-raster.
 */
export async function fetchProductShareImageFile(
  imageUrl: string,
  productName: string,
  fetchImpl?: typeof fetch
): Promise<File | null> {
  if (!imageUrl || typeof File === 'undefined') return null;
  const trimmed = imageUrl.trim();
  if (!trimmed) return null;

  const cacheKey = `${trimmed}::${productName}`;
  const cached = preparedImageFileCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  if (trimmed.startsWith('data:image/')) {
    const decoded = decodeBase64DataImageToFile(trimmed, productName);
    if (decoded) {
      if (preparedImageFileCache.size >= MAX_PREPARED_IMAGE_CACHE) {
        const oldestKey = preparedImageFileCache.keys().next().value;
        if (oldestKey) preparedImageFileCache.delete(oldestKey);
      }
      preparedImageFileCache.set(cacheKey, decoded);
    }
    return decoded;
  }

  const activeFetch =
    fetchImpl || (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
  if (!activeFetch) return null;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId =
    controller && typeof setTimeout === 'function'
      ? setTimeout(() => controller.abort(), 2500)
      : null;

  try {
    const response = await activeFetch(trimmed, {
      mode: 'cors',
      credentials: 'same-origin',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!response.ok) return null;

    const blob = await response.blob();
    const rawMime = (blob.type || response.headers?.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!SHAREABLE_RASTER_MIME_REGEX.test(rawMime) || blob.size <= 0) {
      return null;
    }

    const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const file = new File([blob], sanitizeShareFilename(productName, normalizedMime), {
      type: normalizedMime,
    });

    if (preparedImageFileCache.size >= MAX_PREPARED_IMAGE_CACHE) {
      const oldestKey = preparedImageFileCache.keys().next().value;
      if (oldestKey) preparedImageFileCache.delete(oldestKey);
    }
    preparedImageFileCache.set(cacheKey, file);
    return file;
  } catch {
    return null;
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  }
}

export function getCachedProductShareImageFile(
  imageUrl: string,
  productName: string
): File | null {
  return preparedImageFileCache.get(`${imageUrl.trim()}::${productName}`) || null;
}

async function copyUrlWithFallback(
  url: string,
  deps: WebShareDependencies
): Promise<boolean> {
  const nav = deps.navigatorObj ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  if (nav?.clipboard?.writeText) {
    try {
      await nav.clipboard.writeText(url);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  const doc = deps.documentObj ?? (typeof document !== 'undefined' ? document : undefined);
  if (doc?.body && typeof doc.createElement === 'function' && typeof doc.execCommand === 'function') {
    try {
      const textarea = doc.createElement('textarea');
      textarea.value = url;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      doc.body.appendChild(textarea);
      textarea.select();
      const ok = doc.execCommand('copy');
      doc.body.removeChild(textarea);
      return Boolean(ok);
    } catch {
      return false;
    }
  }
  return false;
}

function isUserCancelledShareError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errName = 'name' in error ? String((error as { name?: unknown }).name || '') : '';
  return errName === 'AbortError';
}

/**
 * Shares the current product URL, name, and image file with local social apps using
 * the Web Share API (`navigator.share` + `canShare` with `files`), falling back cleanly
 * to link-only Web Share or clipboard copy when image attachment or Web Share is unsupported.
 */
export async function shareProductWithWebShareApi(
  product: Product,
  options: ProductShareMetadataOptions,
  deps: WebShareDependencies = {}
): Promise<WebShareOutcome> {
  const metadata = buildProductShareMetadata(product, options);
  const nav = deps.navigatorObj ?? (typeof navigator !== 'undefined' ? navigator : undefined);

  if (nav && typeof nav.share === 'function') {
    const cachedFile =
      deps.preloadedImageFile ??
      getCachedProductShareImageFile(metadata.imageUrl, metadata.title);
    const imageFile =
      cachedFile ||
      (await fetchProductShareImageFile(metadata.imageUrl, metadata.title, deps.fetchImpl));

    if (imageFile) {
      const shareWithImagePayload: ShareData = {
        title: metadata.title,
        text: metadata.text,
        url: metadata.url,
        files: [imageFile],
      };

      const canAttachFiles =
        typeof nav.canShare === 'function'
          ? (() => {
              try {
                return nav.canShare(shareWithImagePayload) || nav.canShare({ files: [imageFile] });
              } catch {
                return false;
              }
            })()
          : false;

      if (canAttachFiles) {
        try {
          await nav.share(shareWithImagePayload);
          return {
            status: 'shared-with-image',
            url: metadata.url,
            title: metadata.title,
            sharedImage: true,
          };
        } catch (err) {
          if (isUserCancelledShareError(err)) {
            return {
              status: 'cancelled',
              url: metadata.url,
              title: metadata.title,
              sharedImage: false,
            };
          }
          // Fall through to link + title + text share if platform rejected files payload
        }
      }
    }

    try {
      await nav.share({
        title: metadata.title,
        text: metadata.text,
        url: metadata.url,
      });
      return {
        status: 'shared-link',
        url: metadata.url,
        title: metadata.title,
        sharedImage: false,
      };
    } catch (err) {
      if (isUserCancelledShareError(err)) {
        return {
          status: 'cancelled',
          url: metadata.url,
          title: metadata.title,
          sharedImage: false,
        };
      }
      // Fall through to clipboard copy fallback
    }
  }

  const copied = await copyUrlWithFallback(metadata.url, deps);
  if (copied) {
    return {
      status: 'copied',
      url: metadata.url,
      title: metadata.title,
      sharedImage: false,
      copiedText: metadata.url,
    };
  }

  return {
    status: 'unavailable',
    url: metadata.url,
    title: metadata.title,
    sharedImage: false,
  };
}
