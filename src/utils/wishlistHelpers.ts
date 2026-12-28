import { Language, Product } from '../types';

export interface WishlistButtonCopy {
  label: string;
  ariaLabel: string;
}

export type WishlistSortOption =
  | 'recent'
  | 'price_asc'
  | 'price_desc'
  | 'brand_asc'
  | 'brand_desc';

export type WishlistPricePreset = 'all' | 'under_50' | '50_200' | '200_600' | '600_plus';

export type WishlistRecencyFilter = 'all' | 'latest_3' | 'new_arrivals';

export interface WishlistBrandOption {
  brand: string;
  count: number;
}

export interface WishlistOrganizeOptions {
  sortBy: WishlistSortOption;
  brand: string;
  pricePreset: WishlistPricePreset;
  minPrice?: number | null;
  maxPrice?: number | null;
  recencyFilter: WishlistRecencyFilter;
}

/**
 * Safely parses stored wishlist product IDs from localStorage into a deduplicated string array.
 */
export function parseStoredWishlistIds(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const clean: string[] = [];
    for (const item of parsed) {
      if (typeof item === 'string') {
        const trimmed = item.trim();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          clean.push(trimmed);
        }
      }
    }
    return clean;
  } catch {
    return [];
  }
}

/**
 * Toggles a product ID inside a wishlist array immutably without duplicates.
 */
export function toggleWishlistProductId(
  wishlist: readonly string[],
  productId: string
): string[] {
  const normalizedId = typeof productId === 'string' ? productId.trim() : '';
  if (!normalizedId) {
    return [...wishlist];
  }
  const exists = wishlist.includes(normalizedId);
  if (exists) {
    return wishlist.filter((id) => id !== normalizedId);
  }
  return [...wishlist, normalizedId];
}

/**
 * Returns localized short label (for hover tooltip / title) and full accessible aria-label.
 */
export function getWishlistButtonCopy(
  isFavorited: boolean,
  lang: Language,
  productTitle?: string
): WishlistButtonCopy {
  const shortLabel = isFavorited
    ? lang === 'ar'
      ? 'إزالة من المفضلة'
      : 'Remove from Wishlist'
    : lang === 'ar'
    ? 'إضافة للمفضلة'
    : 'Add to Wishlist';

  const cleanTitle = typeof productTitle === 'string' ? productTitle.trim() : '';
  if (!cleanTitle) {
    return {
      label: shortLabel,
      ariaLabel: shortLabel,
    };
  }

  const ariaLabel = isFavorited
    ? lang === 'ar'
      ? `إزالة ${cleanTitle} من المفضلة`
      : `Remove ${cleanTitle} from Wishlist`
    : lang === 'ar'
    ? `إضافة ${cleanTitle} إلى المفضلة`
    : `Add ${cleanTitle} to Wishlist`;

  return {
    label: shortLabel,
    ariaLabel,
  };
}

/**
 * Extracts unique brands across saved wishlist products sorted alphabetically with counts.
 */
export function extractWishlistBrands(products: readonly Product[]): WishlistBrandOption[] {
  const counts = new Map<string, { label: string; count: number }>();

  for (const product of products) {
    const rawBrand = typeof product.brand === 'string' ? product.brand.trim() : '';
    if (!rawBrand) continue;
    const key = rawBrand.toLowerCase();
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { label: rawBrand, count: 1 });
    }
  }

  return Array.from(counts.values())
    .map((entry) => ({ brand: entry.label, count: entry.count }))
    .sort((a, b) => a.brand.localeCompare(b.brand, undefined, { sensitivity: 'base' }));
}

/**
 * Computes minimum and maximum prices across saved wishlist products.
 */
export function computeWishlistPriceBounds(products: readonly Product[]): {
  min: number;
  max: number;
} {
  if (products.length === 0) {
    return { min: 0, max: 0 };
  }
  let min = Infinity;
  let max = -Infinity;
  for (const product of products) {
    const price = Number(product.price);
    if (!Number.isFinite(price)) continue;
    if (price < min) min = price;
    if (price > max) max = price;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { min: 0, max: 0 };
  }
  return { min, max };
}

function matchesWishlistPricePreset(price: number, preset: WishlistPricePreset): boolean {
  switch (preset) {
    case 'under_50':
      return price < 50;
    case '50_200':
      return price >= 50 && price <= 200;
    case '200_600':
      return price > 200 && price <= 600;
    case '600_plus':
      return price > 600;
    case 'all':
    default:
      return true;
  }
}

function getCreatedAtTimestamp(createdAt?: string): number {
  if (!createdAt || typeof createdAt !== 'string') return 0;
  const ts = Date.parse(createdAt);
  return Number.isFinite(ts) ? ts : 0;
}

/**
 * Organizes saved wishlist products by brand, price range, recently added recency, and sort order.
 * Because `toggleWishlistProductId` appends newly saved IDs to the end of `wishlistOrderIds`,
 * higher indices represent more recently bookmarked products.
 */
export function filterAndSortWishlistProducts(
  favoritedProducts: readonly Product[],
  wishlistOrderIds: readonly string[],
  options: WishlistOrganizeOptions
): Product[] {
  const orderMap = new Map<string, number>();
  wishlistOrderIds.forEach((id, idx) => {
    orderMap.set(id, idx);
  });

  const getRecencyRank = (product: Product): number => {
    const idx = orderMap.get(product.id);
    if (typeof idx === 'number') return idx;
    return -1;
  };

  let filtered = favoritedProducts.filter((product) => {
    if (options.brand && options.brand !== 'all') {
      const productBrand = (product.brand || '').trim().toLowerCase();
      if (productBrand !== options.brand.trim().toLowerCase()) {
        return false;
      }
    }

    const price = Number(product.price);
    if (!Number.isFinite(price)) {
      return false;
    }

    if (!matchesWishlistPricePreset(price, options.pricePreset)) {
      return false;
    }

    if (
      typeof options.minPrice === 'number' &&
      Number.isFinite(options.minPrice) &&
      price < options.minPrice
    ) {
      return false;
    }

    if (
      typeof options.maxPrice === 'number' &&
      Number.isFinite(options.maxPrice) &&
      price > options.maxPrice
    ) {
      return false;
    }

    if (options.recencyFilter === 'new_arrivals' && !product.isNewArrival) {
      return false;
    }

    return true;
  });

  if (options.recencyFilter === 'latest_3') {
    const byRecentOrder = [...filtered].sort((a, b) => {
      const rankDiff = getRecencyRank(b) - getRecencyRank(a);
      if (rankDiff !== 0) return rankDiff;
      return getCreatedAtTimestamp(b.createdAt) - getCreatedAtTimestamp(a.createdAt);
    });
    filtered = byRecentOrder.slice(0, 3);
  }

  return [...filtered].sort((a, b) => {
    switch (options.sortBy) {
      case 'price_asc': {
        const diff = a.price - b.price;
        if (diff !== 0) return diff;
        return getRecencyRank(b) - getRecencyRank(a);
      }
      case 'price_desc': {
        const diff = b.price - a.price;
        if (diff !== 0) return diff;
        return getRecencyRank(b) - getRecencyRank(a);
      }
      case 'brand_asc': {
        const brandDiff = (a.brand || '').localeCompare(b.brand || '', undefined, {
          sensitivity: 'base',
        });
        if (brandDiff !== 0) return brandDiff;
        return (a.name || '').localeCompare(b.name || '', undefined, {
          sensitivity: 'base',
        });
      }
      case 'brand_desc': {
        const brandDiff = (b.brand || '').localeCompare(a.brand || '', undefined, {
          sensitivity: 'base',
        });
        if (brandDiff !== 0) return brandDiff;
        return (a.name || '').localeCompare(b.name || '', undefined, {
          sensitivity: 'base',
        });
      }
      case 'recent':
      default: {
        const rankDiff = getRecencyRank(b) - getRecencyRank(a);
        if (rankDiff !== 0) return rankDiff;
        const createdDiff =
          getCreatedAtTimestamp(b.createdAt) - getCreatedAtTimestamp(a.createdAt);
        if (createdDiff !== 0) return createdDiff;
        return (a.name || '').localeCompare(b.name || '', undefined, {
          sensitivity: 'base',
        });
      }
    }
  });
}

/**
 * Returns true if any non-default filter or custom sort is currently active on the wishlist.
 */
export function hasActiveWishlistOrganizers(options: WishlistOrganizeOptions): boolean {
  return (
    options.sortBy !== 'recent' ||
    options.brand !== 'all' ||
    options.pricePreset !== 'all' ||
    (typeof options.minPrice === 'number' && Number.isFinite(options.minPrice)) ||
    (typeof options.maxPrice === 'number' && Number.isFinite(options.maxPrice)) ||
    options.recencyFilter !== 'all'
  );
}

export const SHARED_WISHLIST_MAX_ITEMS = 50;
export const SHARED_WISHLIST_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
const PRODUCT_ID_ALLOWED_PATTERN = /^[a-zA-Z0-9_.:-]{1,128}$/;

/**
 * Validates whether a share identifier conforms to Firestore rule & blueprint constraints.
 */
export function isValidWishlistShareId(shareId: string | null | undefined): shareId is string {
  return typeof shareId === 'string' && SHARED_WISHLIST_ID_PATTERN.test(shareId.trim());
}

/**
 * Deduplicates, trims, validates, and caps product IDs for a shared wishlist snapshot.
 */
export function sanitizeSharedProductIds(
  rawIds: readonly unknown[],
  maxItems: number = SHARED_WISHLIST_MAX_ITEMS
): string[] {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of rawIds) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed || !PRODUCT_ID_ALLOWED_PATTERN.test(trimmed) || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    clean.push(trimmed);
    if (clean.length >= maxItems) break;
  }
  return clean;
}

/**
 * Generates an unguessable, URL-safe unique identifier (18-24 chars) matching ^[a-zA-Z0-9_-]{8,64}$.
 */
export function generateWishlistShareId(options?: {
  nowMs?: number;
  randomBytes?: Uint8Array;
}): string {
  const nowMs = typeof options?.nowMs === 'number' ? Math.max(0, Math.floor(options.nowMs)) : Date.now();
  const timePart = nowMs.toString(36);
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

  let randomBytes = options?.randomBytes;
  if (!randomBytes) {
    const generated = new Uint8Array(12);
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      globalThis.crypto.getRandomValues(generated);
    } else {
      for (let i = 0; i < generated.length; i += 1) {
        generated[i] = Math.floor(Math.random() * 256);
      }
    }
    randomBytes = generated;
  }

  let randomPart = '';
  for (let i = 0; i < randomBytes.length; i += 1) {
    randomPart += alphabet[randomBytes[i] % alphabet.length];
  }

  return `wl_${timePart}_${randomPart}`.slice(0, 64);
}

/**
 * Builds the canonical shareable wishlist URL for a given shareId (and optional fallback item IDs
 * when remote persistence is unavailable).
 */
export function buildSharedWishlistUrl(
  origin: string,
  shareId: string,
  fallbackProductIds?: readonly string[]
): string {
  const cleanOrigin = (origin || '').trim().replace(/\/+$/, '');
  const cleanShareId = shareId.trim();
  const qs = new URLSearchParams();
  if (cleanShareId) {
    qs.set('share', cleanShareId);
  }
  if (Array.isArray(fallbackProductIds) && fallbackProductIds.length > 0) {
    const cleanIds = sanitizeSharedProductIds(fallbackProductIds);
    if (cleanIds.length > 0) {
      qs.set('items', cleanIds.join(','));
    }
  }
  const query = qs.toString();
  const path = query ? `/wishlist?${query}` : '/wishlist';
  return cleanOrigin ? `${cleanOrigin}${path}` : path;
}

export interface ParsedSharedWishlistLocation {
  shareId: string | null;
  fallbackItemIds: string[];
}

/**
 * Extracts `share` ID and optional comma-separated `items` query parameters from search or hash URLs.
 */
export function parseSharedWishlistLocation(locationLike: {
  search?: string;
  hash?: string;
}): ParsedSharedWishlistLocation {
  const rawSearch = (locationLike.search || '').trim();
  const rawHash = (locationLike.hash || '').trim();

  const searchParams = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch : `?${rawSearch}`);
  let hashParams: URLSearchParams | null = null;
  const hashQueryIdx = rawHash.indexOf('?');
  if (hashQueryIdx >= 0) {
    hashParams = new URLSearchParams(rawHash.slice(hashQueryIdx + 1));
  }

  const getParam = (key: string): string | null => {
    const fromSearch = searchParams.get(key)?.trim();
    if (fromSearch) return fromSearch;
    const fromHash = hashParams?.get(key)?.trim();
    return fromHash || null;
  };

  const rawShare = getParam('share');
  const shareId = isValidWishlistShareId(rawShare) ? rawShare.trim() : null;

  const rawItems = getParam('items');
  const fallbackItemIds = rawItems
    ? sanitizeSharedProductIds(rawItems.split(','))
    : [];

  return {
    shareId,
    fallbackItemIds,
  };
}

/**
 * Merges imported shared wishlist IDs into the visitor's local wishlist without duplicates.
 */
export function mergeImportedWishlistIds(
  existingIds: readonly string[],
  importedIds: readonly string[]
): { nextIds: string[]; addedCount: number } {
  const cleanExisting = sanitizeSharedProductIds(existingIds);
  const existingSet = new Set(cleanExisting);
  const nextIds = [...cleanExisting];
  let addedCount = 0;

  for (const id of sanitizeSharedProductIds(importedIds)) {
    if (!existingSet.has(id)) {
      existingSet.add(id);
      nextIds.push(id);
      addedCount += 1;
    }
  }

  return { nextIds, addedCount };
}

export interface ClipboardCopyDeps {
  writeText?: (text: string) => Promise<void>;
  fallbackCopy?: (text: string) => boolean;
}

/**
 * Copies text to the system clipboard cleanly, using a DOM textarea fallback when Clipboard API is blocked.
 */
export async function copyTextToClipboard(
  text: string,
  deps: ClipboardCopyDeps = {}
): Promise<boolean> {
  if (!text) return false;

  const asyncWriter =
    deps.writeText ??
    (typeof navigator !== 'undefined' && navigator.clipboard?.writeText
      ? (value: string) => navigator.clipboard.writeText(value)
      : undefined);

  if (asyncWriter) {
    try {
      await asyncWriter(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (deps.fallbackCopy) {
    try {
      return deps.fallbackCopy(text);
    } catch {
      return false;
    }
  }

  if (typeof document !== 'undefined' && document.body) {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.pointerEvents = 'none';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const succeeded = document.execCommand('copy');
      document.body.removeChild(textarea);
      return Boolean(succeeded);
    } catch {
      return false;
    }
  }

  return false;
}

export interface WishlistShareMessageOptions {
  itemCount: number;
  shareUrl: string;
  lang: Language;
  storeName?: string;
}

export interface WishlistSocialShareUrls {
  whatsapp: string;
  facebook: string;
  telegram: string;
}

function resolveWishlistShareTextOnly(
  itemCount: number,
  lang: Language,
  storeName?: string
): string {
  const safeCount = Math.max(1, Math.floor(Number.isFinite(itemCount) ? itemCount : 1));
  const resolvedStore =
    (storeName || '').trim() || (lang === 'ar' ? 'أون علاء ستور' : 'ON ALAA STORE');

  if (lang === 'ar') {
    const countLabel = safeCount === 1 ? 'منتج واحد' : safeCount === 2 ? 'منتجين' : `${safeCount} منتجات`;
    return `شوف قائمة المفضلة الخاصة فيني (${countLabel}) من ${resolvedStore} لبنان:`;
  }

  const noun = safeCount === 1 ? 'favorite item' : 'favorite items';
  return `Check out my ${safeCount} saved ${noun} at ${resolvedStore} Lebanon:`;
}

/**
 * Builds localized EN/AR share text (including the public URL) suitable for WhatsApp and social media in Lebanon.
 */
export function buildWishlistShareMessage(options: WishlistShareMessageOptions): string {
  const cleanUrl = (options.shareUrl || '').trim();
  const intro = resolveWishlistShareTextOnly(options.itemCount, options.lang, options.storeName);
  return cleanUrl ? `${intro}\n${cleanUrl}` : intro;
}

/**
 * Builds a WhatsApp share URL (`https://wa.me/?text=...`) with no fixed recipient so customers can forward to friends/family.
 */
export function buildWishlistWhatsAppShareUrl(options: WishlistShareMessageOptions): string {
  const message = buildWishlistShareMessage(options);
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/**
 * Builds share URLs for the main messaging and social platforms used in Lebanon (WhatsApp, Facebook, Telegram).
 */
export function buildWishlistSocialShareUrls(
  options: WishlistShareMessageOptions
): WishlistSocialShareUrls {
  const cleanUrl = (options.shareUrl || '').trim();
  const textOnly = resolveWishlistShareTextOnly(options.itemCount, options.lang, options.storeName);
  return {
    whatsapp: buildWishlistWhatsAppShareUrl(options),
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(cleanUrl)}&quote=${encodeURIComponent(textOnly)}`,
    telegram: `https://t.me/share/url?url=${encodeURIComponent(cleanUrl)}&text=${encodeURIComponent(textOnly)}`,
  };
}

/**
 * Builds payload data for the browser Web Share API (`navigator.share`).
 */
export function buildWishlistNativeShareData(options: WishlistShareMessageOptions): {
  title: string;
  text: string;
  url: string;
} {
  const resolvedStore =
    (options.storeName || '').trim() || (options.lang === 'ar' ? 'أون علاء ستور' : 'ON ALAA STORE');
  return {
    title: options.lang === 'ar' ? `مفضلتي — ${resolvedStore}` : `My Wishlist — ${resolvedStore}`,
    text: resolveWishlistShareTextOnly(options.itemCount, options.lang, options.storeName),
    url: (options.shareUrl || '').trim(),
  };
}
