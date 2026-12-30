import { Brand, Category, Language, Product, ProductVariant } from '../types';
import { resolveColorShowcaseImage } from './colorVariantHelpers';
import type { ProductCollectionPreset } from './navbarMenuHelpers';
import {
  collectProductSchemaImages,
  resolveSchemaUrl,
  selectInventoryProductsForSchema,
} from './seoSchemaHelpers';
import { parseSharedWishlistLocation } from './wishlistHelpers';
import { extractAdminRedirectTarget } from './firebaseAuthHelpers';

export interface RouteSeoMetadataParams {
  currentView: string;
  activeProduct?: Product;
  selectedVariantId?: string | null;
  selectedColor?: string | null;
  activeCategory?: Category;
  selectedCategorySlug?: string | null;
  selectedBrandName?: string | null;
  productCollectionPreset?: ProductCollectionPreset;
  searchQuery?: string;
  products: Product[];
  categories: Category[];
  brands?: Brand[];
  lang: Language;
  storeName: string;
  logoUrl: string;
  origin: string;
  pathname?: string;
}

export interface ParsedNavigationRoute {
  view: string;
  productId: string | null;
  variantId: string | null;
  color: string | null;
  categorySlug: string | null;
  brandName: string | null;
  searchQuery: string;
  collectionPreset: ProductCollectionPreset;
  sharedWishlistId?: string | null;
  sharedWishlistItems?: string | null;
  lang?: Language;
}

export interface ResolvedOgImage {
  url: string;
  alt: string;
  type?: string;
  width?: string;
  height?: string;
}

export interface ProductOgMetaFields {
  priceAmount: string;
  priceCurrency: string;
  salePriceAmount?: string;
  salePriceCurrency?: string;
  originalPriceAmount?: string;
  originalPriceCurrency?: string;
  availability: 'in stock' | 'out of stock';
  brand: string;
  category: string;
  condition: 'new';
  sku?: string;
  itemGroupId?: string;
}

export interface BusinessContactOgFields {
  locality: string;
  region: string;
  countryName: string;
  phoneNumber: string;
}

export interface TwitterLabelPair {
  label: string;
  data: string;
}

export interface RouteSeoMetadata {
  pageTitle: string;
  metaDescription: string;
  canonicalUrl: string;
  ogType: string;
  ogLocale: string;
  ogAlternateLocale: string;
  ogImage: string;
  ogImageAlt: string;
  ogImageType?: string;
  ogImageWidth?: string;
  ogImageHeight?: string;
  ogSeeAlso?: string;
  businessContact?: BusinessContactOgFields;
  twitterCard: 'summary_large_image' | 'summary';
  twitterSite: string;
  twitterCreator: string;
  twitterLabels?: TwitterLabelPair[];
  productMeta?: ProductOgMetaFields;
  robots: string;
}

export interface ParsedProductDeepLink {
  productId: string | null;
  variantId: string | null;
  color: string | null;
  lang?: Language;
}

export const DEFAULT_OG_IMAGE_PATH = '/images/on-alaa-store-catalog-og.jpg';
export const DEFAULT_TWITTER_HANDLE = '@ONAlAAStore';
export const DEFAULT_INSTAGRAM_URL = 'https://www.instagram.com/onalaastore.lb/';
const LEGACY_SQUARE_LOGO_PATH = '/on-alaa-store-profile.png';
const MAX_META_DESCRIPTION_LENGTH = 160;
const MIN_TARGET_META_DESCRIPTION_LENGTH = 120;

/**
 * Extracts deep-linked product ID, optional variant/color, and optional language from
 * `/product/:id`, `/#/product/:id`, or `/?product=:id` URLs.
 */
export function parseProductDeepLink(locationLike: {
  pathname?: string;
  search?: string;
  hash?: string;
}): ParsedProductDeepLink {
  const pathname = (locationLike.pathname || '').trim();
  const search = (locationLike.search || '').trim();
  const hash = (locationLike.hash || '').trim();

  const searchParams = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  let hashParams: URLSearchParams | null = null;
  const hashQueryIdx = hash.indexOf('?');
  if (hashQueryIdx >= 0) {
    hashParams = new URLSearchParams(hash.slice(hashQueryIdx + 1));
  }

  const getParam = (key: string): string | null => {
    const fromSearch = searchParams.get(key)?.trim();
    if (fromSearch) return fromSearch;
    const fromHash = hashParams?.get(key)?.trim();
    return fromHash || null;
  };

  let productId = getParam('product');

  if (!productId) {
    const pathMatch = pathname.match(/^\/product\/([^/?#]+)\/?$/i);
    if (pathMatch?.[1]) {
      try {
        productId = decodeURIComponent(pathMatch[1]).trim();
      } catch {
        productId = pathMatch[1].trim();
      }
    }
  }

  if (!productId && hash) {
    const cleanHashPath = hash.replace(/^#/, '').split('?')[0];
    const hashMatch = cleanHashPath.match(/^\/?product\/([^/?#]+)\/?$/i);
    if (hashMatch?.[1]) {
      try {
        productId = decodeURIComponent(hashMatch[1]).trim();
      } catch {
        productId = hashMatch[1].trim();
      }
    }
  }

  const rawLang = getParam('lang');
  const lang: Language | undefined =
    rawLang === 'ar' || rawLang === 'en' ? rawLang : undefined;

  return {
    productId: productId || null,
    variantId: getParam('variant'),
    color: getParam('color'),
    ...(lang ? { lang } : {}),
  };
}

/**
 * Returns the clean, crawler-indexable canonical product detail URL without hash fragments.
 */
export function buildCanonicalProductUrl(origin: string, productId: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/product/${encodeURIComponent(productId.trim())}`;
}

const KNOWN_POLICY_VIEWS = new Set([
  'policy-terms',
  'policy-privacy',
  'policy-returns',
  'policy-delivery',
  'policy-warranty',
]);

const KNOWN_DIRECT_PATH_VIEWS = new Set([
  'products',
  '3d-showcase',
  'categories',
  'brands',
  'offers',
  'videos',
  'services',
  'warranty',
  'trade-in',
  'track-order',
  'contact',
  'wishlist',
  'cart',
  'checkout',
  'order-confirmation',
  'admin',
]);

/**
 * Generates a clean, crawler-indexable path (plus optional search params) for any dynamic view,
 * category, brand, product, or collection preset without relying on `#/` hash fragments.
 */
export function buildDynamicNavigationPath(params: {
  currentView: string;
  productId?: string | null;
  variantId?: string | null;
  color?: string | null;
  categorySlug?: string | null;
  brandName?: string | null;
  searchQuery?: string;
  collectionPreset?: ProductCollectionPreset;
  sharedWishlistId?: string | null;
  sharedWishlistItems?: string | null;
  includeDetailQueryParams?: boolean;
}): string {
  const view = (params.currentView || 'home').trim();

  if (view === 'product-detail' && params.productId?.trim()) {
    const base = `/product/${encodeURIComponent(params.productId.trim())}`;
    if (!params.includeDetailQueryParams) {
      return base;
    }
    const qs = new URLSearchParams();
    if (params.variantId?.trim()) qs.set('variant', params.variantId.trim());
    if (params.color?.trim()) qs.set('color', params.color.trim());
    const queryStr = qs.toString();
    return queryStr ? `${base}?${queryStr}` : base;
  }

  if (view === 'products') {
    const cleanQuery = params.searchQuery?.trim();
    const qs = new URLSearchParams();

    let basePath = '/products';
    if (params.categorySlug?.trim()) {
      basePath = `/category/${encodeURIComponent(params.categorySlug.trim())}`;
    } else if (params.brandName?.trim()) {
      basePath = `/brand/${encodeURIComponent(params.brandName.trim())}`;
    }

    if (cleanQuery) {
      qs.set('q', cleanQuery);
    } else if (params.collectionPreset === 'new' || params.collectionPreset === 'bestseller') {
      qs.set('collection', params.collectionPreset);
    }

    const queryStr = qs.toString();
    return queryStr ? `${basePath}?${queryStr}` : basePath;
  }

  if (view === 'wishlist') {
    const qs = new URLSearchParams();
    if (params.sharedWishlistId?.trim()) {
      qs.set('share', params.sharedWishlistId.trim());
    }
    if (params.sharedWishlistItems?.trim()) {
      qs.set('items', params.sharedWishlistItems.trim());
    }
    const queryStr = qs.toString();
    return queryStr ? `/wishlist?${queryStr}` : '/wishlist';
  }

  if (KNOWN_DIRECT_PATH_VIEWS.has(view) || KNOWN_POLICY_VIEWS.has(view)) {
    return `/${view}`;
  }

  return '/';
}

/**
 * Parses clean pathname routes (`/category/:slug`, `/brand/:name`, `/product/:id`, `/offers`, etc.),
 * query parameters (`?product=`, `?category=`, `?brand=`, `?q=`, `?collection=`), and legacy
 * `/#/...` hash routes into a unified dynamic navigation state.
 */
export function parseDynamicNavigationLocation(locationLike: {
  pathname?: string;
  search?: string;
  hash?: string;
}): ParsedNavigationRoute {
  const deepLink = parseProductDeepLink(locationLike);
  const rawPath = (locationLike.pathname || '/').trim();
  const rawSearch = (locationLike.search || '').trim();
  const rawHash = (locationLike.hash || '').trim();

  const searchParams = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch : `?${rawSearch}`);
  const hashClean = rawHash.replace(/^#/, '');
  const hashQueryIdx = hashClean.indexOf('?');
  const hashPath = (hashQueryIdx >= 0 ? hashClean.slice(0, hashQueryIdx) : hashClean).trim();
  const hashParams =
    hashQueryIdx >= 0 ? new URLSearchParams(hashClean.slice(hashQueryIdx + 1)) : null;

  const getParam = (key: string): string | null => {
    const fromSearch = searchParams.get(key)?.trim();
    if (fromSearch) return fromSearch;
    const fromHash = hashParams?.get(key)?.trim();
    return fromHash || null;
  };

  const effectivePath =
    rawPath && rawPath !== '/'
      ? rawPath
      : hashPath.startsWith('/')
      ? hashPath
      : hashPath
      ? `/${hashPath}`
      : '/';

  const normalizedPath = effectivePath.replace(/\/+$/, '') || '/';
  const rawLang = getParam('lang');
  const lang: Language | undefined =
    rawLang === 'ar' || rawLang === 'en' ? rawLang : deepLink.lang;

  const queryCategory = getParam('category');
  const queryBrand = getParam('brand');
  const querySearch = getParam('q') || '';
  const rawCollection = getParam('collection');
  const collectionPreset: ProductCollectionPreset =
    rawCollection === 'new' || rawCollection === 'bestseller' ? rawCollection : 'all';

  if (deepLink.productId) {
    return {
      view: 'product-detail',
      productId: deepLink.productId,
      variantId: deepLink.variantId,
      color: deepLink.color,
      categorySlug: null,
      brandName: null,
      searchQuery: '',
      collectionPreset: 'all',
      ...(lang ? { lang } : {}),
    };
  }

  const categoryMatch = normalizedPath.match(/^\/category\/([^/?#]+)$/i);
  if (categoryMatch?.[1]) {
    let decodedSlug = categoryMatch[1].trim();
    try {
      decodedSlug = decodeURIComponent(decodedSlug);
    } catch {
      // Keep raw slug if malformed
    }
    return {
      view: 'products',
      productId: null,
      variantId: null,
      color: null,
      categorySlug: decodedSlug,
      brandName: null,
      searchQuery: querySearch,
      collectionPreset,
      ...(lang ? { lang } : {}),
    };
  }

  const brandMatch = normalizedPath.match(/^\/brand\/([^/?#]+)$/i);
  if (brandMatch?.[1]) {
    let decodedBrand = brandMatch[1].trim();
    try {
      decodedBrand = decodeURIComponent(decodedBrand);
    } catch {
      // Keep raw brand if malformed
    }
    return {
      view: 'products',
      productId: null,
      variantId: null,
      color: null,
      categorySlug: null,
      brandName: decodedBrand,
      searchQuery: querySearch,
      collectionPreset,
      ...(lang ? { lang } : {}),
    };
  }

  const sharedWishlist = parseSharedWishlistLocation({
    search: rawSearch,
    hash: rawHash,
  });
  const sharedItemsJoined =
    sharedWishlist.fallbackItemIds.length > 0 ? sharedWishlist.fallbackItemIds.join(',') : null;

  // Support `/admin`, `/admin/dashboard`, `/admin/login`, `/admin/:tab`, and `?redirect=/admin...`
  const explicitAdminRedirect = extractAdminRedirectTarget(getParam('redirect'));
  const isAdminSubRoute =
    normalizedPath.toLowerCase() === '/admin' ||
    normalizedPath.toLowerCase().startsWith('/admin/');
  if (isAdminSubRoute || explicitAdminRedirect) {
    return {
      view: 'admin',
      productId: null,
      variantId: null,
      color: null,
      categorySlug: null,
      brandName: null,
      searchQuery: '',
      collectionPreset: 'all',
      ...(lang ? { lang } : {}),
    };
  }

  const rawSegment = normalizedPath.replace(/^\//, '').toLowerCase();
  const singleSegment =
    rawSegment === 'policy-shipping' || rawSegment === 'policies'
      ? 'policy-delivery'
      : rawSegment;
  if (
    KNOWN_DIRECT_PATH_VIEWS.has(singleSegment) ||
    KNOWN_POLICY_VIEWS.has(singleSegment)
  ) {
    return {
      view: singleSegment,
      productId: null,
      variantId: null,
      color: null,
      categorySlug: singleSegment === 'products' ? queryCategory : null,
      brandName: singleSegment === 'products' ? queryBrand : null,
      searchQuery: singleSegment === 'products' ? querySearch : '',
      collectionPreset: singleSegment === 'products' ? collectionPreset : 'all',
      ...(singleSegment === 'wishlist' && (sharedWishlist.shareId || sharedItemsJoined)
        ? {
            sharedWishlistId: sharedWishlist.shareId,
            sharedWishlistItems: sharedItemsJoined,
          }
        : {}),
      ...(lang ? { lang } : {}),
    };
  }

  if (normalizedPath === '/' && (sharedWishlist.shareId || sharedItemsJoined)) {
    return {
      view: 'wishlist',
      productId: null,
      variantId: null,
      color: null,
      categorySlug: null,
      brandName: null,
      searchQuery: '',
      collectionPreset: 'all',
      sharedWishlistId: sharedWishlist.shareId,
      sharedWishlistItems: sharedItemsJoined,
      ...(lang ? { lang } : {}),
    };
  }

  if (queryCategory || queryBrand || querySearch || collectionPreset !== 'all') {
    return {
      view: 'products',
      productId: null,
      variantId: null,
      color: null,
      categorySlug: queryCategory,
      brandName: queryBrand,
      searchQuery: querySearch,
      collectionPreset,
      ...(lang ? { lang } : {}),
    };
  }

  return {
    view: 'home',
    productId: null,
    variantId: null,
    color: null,
    categorySlug: null,
    brandName: null,
    searchQuery: '',
    collectionPreset: 'all',
    ...(lang ? { lang } : {}),
  };
}

export function inferOgImageMimeType(imageUrl: string): string | undefined {
  const clean = imageUrl.split('?')[0].split('#')[0].trim().toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  return undefined;
}

function resolveActiveVariantForProduct(
  product: Product,
  selectedVariantId?: string | null
): ProductVariant | undefined {
  if (!selectedVariantId || !Array.isArray(product.variants)) return undefined;
  return product.variants.find((v) => v.id === selectedVariantId);
}

/**
 * Normalizes whitespace and trims descriptions cleanly without leaving dangling punctuation.
 */
export function truncateMetaDescription(
  raw: string,
  maxLength: number = MAX_META_DESCRIPTION_LENGTH
): string {
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (!normalized || normalized.length <= maxLength) {
    return normalized;
  }

  const sliceLimit = Math.max(20, maxLength - 1);
  const sliced = normalized.slice(0, sliceLimit);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed =
    lastSpace >= Math.floor(sliceLimit * 0.6) ? sliced.slice(0, lastSpace) : sliced;

  return `${trimmed.replace(/[,:;.\-–—·\s]+$/, '')}…`;
}

function formatUsdPrice(price: number): string {
  const numeric = Number(price);
  if (!Number.isFinite(numeric)) return '$0';
  return Number.isInteger(numeric) ? `$${numeric}` : `$${numeric.toFixed(2)}`;
}

const MAX_PRODUCT_TITLE_LENGTH = 65;

const BRAND_AR_ALIASES: Record<string, readonly string[]> = {
  apple: ['أبل', 'ابل', 'آبل'],
  samsung: ['سامسونج', 'سامسونغ'],
  xiaomi: ['شاومي'],
  sony: ['سوني'],
  tecno: ['تكنو'],
  anker: ['أنكر', 'انكر'],
  jbl: ['جيه بي ال', 'جي بي ال', 'جيه بي إل'],
  baseus: ['بيسوس', 'باسوس'],
  huawei: ['هواوي'],
  honor: ['هونر'],
  oppo: ['أوبو', 'اوبو'],
  vivo: ['فيفو'],
  infinix: ['إنفينكس', 'انفنكس', 'إنفينيكس'],
  'green lion': ['غرين ليون', 'جرين ليون'],
  ugreen: ['يوجرين', 'يوغرين'],
  hoco: ['هوكو'],
  oraimo: ['أورايمو', 'اورايمو'],
  logitech: ['لوجيتك', 'لوجيتيك'],
  razer: ['ريزر'],
  hyperx: ['هايبر إكس', 'هايبر اكس'],
  dji: ['دي جي آي', 'دي جي اي'],
  kingston: ['كينغستون', 'كينجستون'],
  sandisk: ['سانديسك'],
  'tp-link': ['تي بي لينك'],
  doogee: ['دوجي'],
  acefast: ['إيسفاست', 'ايسفاست'],
  foneng: ['فونينج', 'فونينغ'],
  yesido: ['يسيدو'],
  lito: ['ليتو'],
};

function stripHtmlAndNormalize(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleContainsBrand(text: string, brand: string | undefined | null): boolean {
  const cleanBrand = (brand || '').trim().toLowerCase();
  if (!cleanBrand) return true;
  const lowerText = text.toLowerCase();
  if (lowerText.includes(cleanBrand)) return true;
  const aliases = BRAND_AR_ALIASES[cleanBrand];
  if (aliases && aliases.some((alias) => lowerText.includes(alias.toLowerCase()))) {
    return true;
  }
  return false;
}

function extractFirstCleanSentence(text: string): string {
  const clean = stripHtmlAndNormalize(text);
  if (!clean) return '';
  const match = clean.match(/^(.+?[.!؟!])(?:\s|$)/);
  return (match?.[1] || clean).trim();
}

function compactTitleSubject(subject: string, maxLength: number): string {
  const normalized = stripHtmlAndNormalize(subject);
  if (normalized.length <= maxLength) return normalized;
  const sliceLimit = Math.max(12, maxLength - 1);
  const sliced = normalized.slice(0, sliceLimit);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed =
    lastSpace >= Math.floor(sliceLimit * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.replace(/[,:;.\-–—·/|\s]+$/, '')}…`;
}

/**
 * Generates an SEO-friendly product page title within 60 characters while avoiding
 * duplicate EN/AR brand repetition and preserving the full `| {storeName}` suffix.
 */
export function buildProductPageTitle(
  product: Product,
  lang: Language,
  storeName: string,
  activeVariant?: ProductVariant,
  selectedColor?: string | null
): string {
  const cleanStoreName = (storeName || 'ON ALAA STORE').replace(/\s+/g, ' ').trim();
  const baseName = (lang === 'ar' ? product.nameAr || product.name : product.name)
    .replace(/\s+/g, ' ')
    .trim();
  const cleanVariantName = (activeVariant?.name || '').replace(/\s+/g, ' ').trim();
  const variantLabel =
    cleanVariantName && !baseName.toLowerCase().includes(cleanVariantName.toLowerCase())
      ? cleanVariantName
      : undefined;
  const cleanColor = (selectedColor || '').replace(/\s+/g, ' ').trim();
  const colorLabel =
    cleanColor &&
    !baseName.toLowerCase().includes(cleanColor.toLowerCase()) &&
    cleanColor.toLowerCase() !== (variantLabel || '').toLowerCase()
      ? cleanColor
      : undefined;

  const descriptorParts = [baseName, variantLabel, colorLabel].filter(Boolean);
  let fullSubject = descriptorParts.join(' – ');
  const includesBrand = titleContainsBrand(fullSubject, product.brand);

  const suffix = ` | ${cleanStoreName}`;
  const brandedSuffix = ` | ${stripHtmlAndNormalize(product.brand)} – ${cleanStoreName}`;
  const chosenSuffix =
    !includesBrand && fullSubject.length + brandedSuffix.length <= MAX_PRODUCT_TITLE_LENGTH
      ? brandedSuffix
      : suffix;

  const maxSubjectLen = Math.max(16, MAX_PRODUCT_TITLE_LENGTH - chosenSuffix.length);
  if (fullSubject.length > maxSubjectLen) {
    // Drop verbose color suffix before truncating core model/variant name
    const withoutColor = [baseName, variantLabel].filter(Boolean).join(' – ');
    if (withoutColor.length <= maxSubjectLen) {
      fullSubject = withoutColor;
    } else if (baseName.length <= maxSubjectLen) {
      fullSubject = baseName;
    } else {
      fullSubject = compactTitleSubject(withoutColor, maxSubjectLen);
    }
  }

  return `${fullSubject}${chosenSuffix}`;
}

/**
 * Builds a concise, index-ready product-level meta description targeting 120–160 characters
 * containing product title, variant/color, price/discount, stock availability, SKU, warranty,
 * and Lebanon-wide purchase CTA.
 */
export function buildProductMetaDescription(
  product: Product,
  lang: Language,
  storeName: string,
  activeVariant?: ProductVariant,
  selectedColor?: string | null
): string {
  const cleanStoreName = stripHtmlAndNormalize(storeName) || 'ON ALAA STORE';
  const localizedName = stripHtmlAndNormalize(
    lang === 'ar' ? product.nameAr || product.name : product.name
  );
  const localizedDesc = stripHtmlAndNormalize(
    lang === 'ar'
      ? product.descriptionAr || product.description || ''
      : product.description || ''
  );

  const effectivePrice =
    activeVariant && Number.isFinite(activeVariant.price) && activeVariant.price >= 0
      ? activeVariant.price
      : product.price;
  const effectiveStock =
    activeVariant && typeof activeVariant.stock === 'number' && Number.isFinite(activeVariant.stock)
      ? activeVariant.stock
      : product.stock;
  const effectiveSku = stripHtmlAndNormalize(activeVariant?.sku || product.sku || '');

  const priceLabel = formatUsdPrice(effectivePrice);
  const hasDiscount = Number(product.originalPrice) > Number(effectivePrice);
  const discountPct = hasDiscount
    ? (!activeVariant && product.discountPercentage) ||
      Math.round(((product.originalPrice - effectivePrice) / product.originalPrice) * 100)
    : 0;

  const firstSpec =
    Array.isArray(product.specifications) && product.specifications.length > 0
      ? stripHtmlAndNormalize(
          `${product.specifications[0].label}: ${product.specifications[0].value}`
        )
      : '';
  const firstSentence = extractFirstCleanSentence(localizedDesc);

  const cleanVariantName = stripHtmlAndNormalize(activeVariant?.name);
  const cleanColor = stripHtmlAndNormalize(selectedColor);
  const extraOptionParts: string[] = [];
  if (cleanVariantName && !localizedName.toLowerCase().includes(cleanVariantName.toLowerCase())) {
    extraOptionParts.push(cleanVariantName);
  }
  if (
    cleanColor &&
    !localizedName.toLowerCase().includes(cleanColor.toLowerCase()) &&
    cleanColor.toLowerCase() !== cleanVariantName.toLowerCase()
  ) {
    extraOptionParts.push(cleanColor);
  }
  const optionSuffix = extraOptionParts.length > 0 ? ` (${extraOptionParts.join(', ')})` : '';
  const hasBrand = titleContainsBrand(localizedName, product.brand);

  const appendIfFits = (base: string, addition: string): string => {
    const cleanAdd = stripHtmlAndNormalize(addition);
    if (!cleanAdd) return base;
    const punct = /[.!?؟…]$/.test(cleanAdd) ? cleanAdd : `${cleanAdd}.`;
    const candidate = `${base} ${punct}`;
    return candidate.length <= MAX_META_DESCRIPTION_LENGTH ? candidate : base;
  };

  if (lang === 'ar') {
    const stockLabel = effectiveStock > 0 ? 'متوفر' : 'غير متوفر حالياً';
    const warrantyLabel =
      product.warrantyMonths > 0 ? `كفالة ${product.warrantyMonths} شهر` : 'منتج أصلي';
    const discountPart = discountPct > 0 ? ` (خصم ${discountPct}%)` : '';
    const skuPart = effectiveSku ? ` · SKU: ${effectiveSku}` : '';
    const brandSegment = hasBrand || !product.brand ? '' : ` من ${product.brand.trim()}`;
    let candidate = `${localizedName}${optionSuffix}${brandSegment} بسعر ${priceLabel}${discountPart} — ${stockLabel} مع ${warrantyLabel}${skuPart}.`;

    if (candidate.length < MIN_TARGET_META_DESCRIPTION_LENGTH) {
      candidate = appendIfFits(candidate, `اطلب الآن من ${cleanStoreName} مع توصيل سريع في لبنان`);
    }
    if (candidate.length < MIN_TARGET_META_DESCRIPTION_LENGTH) {
      candidate = appendIfFits(candidate, `توصيل سريع لجميع مناطق لبنان`);
    }
    if (candidate.length < MIN_TARGET_META_DESCRIPTION_LENGTH) {
      candidate = appendIfFits(candidate, `متوفر في ${cleanStoreName} لبنان`);
    }
    if (candidate.length < MIN_TARGET_META_DESCRIPTION_LENGTH) {
      candidate = appendIfFits(candidate, firstSentence);
    }
    if (candidate.length < MIN_TARGET_META_DESCRIPTION_LENGTH) {
      candidate = appendIfFits(candidate, firstSpec);
    }
    return truncateMetaDescription(candidate, MAX_META_DESCRIPTION_LENGTH);
  }

  const stockLabel = effectiveStock > 0 ? 'In Stock' : 'Out of Stock';
  const warrantyLabel =
    product.warrantyMonths > 0 ? `${product.warrantyMonths}-mo warranty` : 'Genuine stock';
  const discountPart = discountPct > 0 ? ` (${discountPct}% off)` : '';
  const skuPart = effectiveSku ? ` · SKU ${effectiveSku}` : '';
  const brandPrefix = hasBrand || !product.brand ? '' : `${product.brand.trim()} `;

  let candidate = `${brandPrefix}${localizedName}${optionSuffix} — ${priceLabel}${discountPart}, ${stockLabel}, ${warrantyLabel}${skuPart}.`;

  // Prefer complete phrases/CTAs over mid-word truncated tails
  if (candidate.length < MIN_TARGET_META_DESCRIPTION_LENGTH) {
    candidate = appendIfFits(candidate, `Shop ${cleanStoreName} Lebanon`);
  }
  if (candidate.length < MIN_TARGET_META_DESCRIPTION_LENGTH) {
    candidate = appendIfFits(candidate, firstSpec);
  }
  if (candidate.length < MIN_TARGET_META_DESCRIPTION_LENGTH) {
    candidate = appendIfFits(candidate, firstSentence);
  }
  if (
    candidate.length < MIN_TARGET_META_DESCRIPTION_LENGTH &&
    !candidate.toLowerCase().includes('lebanon')
  ) {
    candidate = appendIfFits(candidate, `Fast Lebanon delivery`);
  }
  if (candidate.length < MIN_TARGET_META_DESCRIPTION_LENGTH && product.category) {
    candidate = appendIfFits(candidate, `Genuine ${product.category}`);
  }
  if (candidate.length < MIN_TARGET_META_DESCRIPTION_LENGTH) {
    candidate = appendIfFits(candidate, `Official brand warranty & genuine stock`);
  }
  if (candidate.length <= 132 && !candidate.toLowerCase().includes('lebanon')) {
    candidate = appendIfFits(candidate, `Fast Lebanon delivery`);
  }

  return truncateMetaDescription(candidate, MAX_META_DESCRIPTION_LENGTH);
}

/**
 * Resolves the highest-priority valid non-data Open Graph image and accessible alt text
 * dynamically for product pages (including active variant/color & automated OG card fallback),
 * category/brand filters, flash offers, and store sections.
 */
export function resolveDynamicOgImage(params: {
  currentView: string;
  activeProduct?: Product;
  selectedVariantId?: string | null;
  selectedColor?: string | null;
  activeCategory?: Category;
  selectedBrandName?: string | null;
  products: Product[];
  brands?: Brand[];
  logoUrl: string;
  origin: string;
  lang: Language;
  storeName: string;
}): ResolvedOgImage {
  const cleanOrigin = params.origin.replace(/\/+$/, '');
  const trimmedLogo = (params.logoUrl || '').trim();
  const isCustomBrandBanner =
    Boolean(trimmedLogo) &&
    !trimmedLogo.endsWith(LEGACY_SQUARE_LOGO_PATH) &&
    !trimmedLogo.endsWith(DEFAULT_OG_IMAGE_PATH);
  const customBannerUrl = isCustomBrandBanner
    ? resolveSchemaUrl(trimmedLogo, cleanOrigin)
    : undefined;
  const catalogBannerUrl = customBannerUrl || `${cleanOrigin}${DEFAULT_OG_IMAGE_PATH}`;
  const catalogBannerAlt =
    params.lang === 'ar'
      ? `${params.storeName} — كتالوج الهواتف واللابتوبات وشواحن GaN والصوتيات في لبنان`
      : `${params.storeName} Brand Catalog — Flagship Smartphones, MacBooks, GaN Chargers & Audio Gear in Lebanon`;

  if (params.currentView === 'product-detail' && params.activeProduct) {
    const product = params.activeProduct;
    const localizedName =
      params.lang === 'ar' ? product.nameAr || product.name : product.name;
    const activeVariant = resolveActiveVariantForProduct(product, params.selectedVariantId);

    // 1. Prioritize explicitly selected variant or color image if non-data
    const activeVariantImage = resolveSchemaUrl(activeVariant?.image, cleanOrigin);
    if (activeVariantImage) {
      const label = [localizedName, activeVariant?.name].filter(Boolean).join(' – ');
      return {
        url: activeVariantImage,
        alt: `${label} (${product.brand}) — ${params.storeName}`,
        type: inferOgImageMimeType(activeVariantImage),
      };
    }

    if (params.selectedColor) {
      const colorImageRaw = resolveColorShowcaseImage(product, params.selectedColor);
      const resolvedColorImg = resolveSchemaUrl(colorImageRaw, cleanOrigin);
      if (resolvedColorImg) {
        return {
          url: resolvedColorImg,
          alt: `${localizedName} – ${params.selectedColor} (${product.brand}) — ${params.storeName}`,
          type: inferOgImageMimeType(resolvedColorImg),
        };
      }
    }

    // 2. Fallback through all valid non-data product/color/variant images
    const productImages = collectProductSchemaImages(product, cleanOrigin);
    if (productImages.length > 0) {
      return {
        url: productImages[0],
        alt: `${localizedName} (${product.brand}) — ${params.storeName}`,
        type: inferOgImageMimeType(productImages[0]),
      };
    }

    // 3. Automated product-specific dynamic OG image endpoint (serves decoded inline image or 1200x630 SVG card)
    const variantQuery = activeVariant
      ? `?variant=${encodeURIComponent(activeVariant.id)}`
      : '';
    return {
      url: `${cleanOrigin}/api/seo/og-image/${encodeURIComponent(product.id)}${variantQuery}`,
      alt: `${localizedName} (${product.brand}) — ${params.storeName}`,
      width: '1200',
      height: '630',
    };
  }

  if (params.currentView === 'products') {
    const explicitCatImage = resolveSchemaUrl(params.activeCategory?.image, cleanOrigin);
    if (explicitCatImage) {
      const catTitle = params.activeCategory
        ? params.lang === 'ar'
          ? params.activeCategory.nameAr
          : params.activeCategory.name
        : params.storeName;
      return {
        url: explicitCatImage,
        alt: `${catTitle} — ${params.storeName}`,
        type: inferOgImageMimeType(explicitCatImage),
      };
    }

    const hasExplicitFilter = Boolean(params.activeCategory || params.selectedBrandName);
    if (hasExplicitFilter) {
      const matchingInventory = selectInventoryProductsForSchema(params.products, {
        currentView: 'products',
        activeCategory: params.activeCategory,
        selectedBrandName: params.selectedBrandName,
        maxItems: 8,
      });

      for (const candidate of matchingInventory) {
        const imgs = collectProductSchemaImages(candidate, cleanOrigin);
        if (imgs.length > 0) {
          const subject = params.activeCategory
            ? params.lang === 'ar'
              ? params.activeCategory.nameAr
              : params.activeCategory.name
            : params.selectedBrandName || candidate.name;
          return {
            url: imgs[0],
            alt: `${subject} — ${candidate.name} | ${params.storeName}`,
            type: inferOgImageMimeType(imgs[0]),
          };
        }
      }
    }

    if (params.selectedBrandName) {
      const brandMeta = params.brands?.find(
        (b) => b.name.toLowerCase() === params.selectedBrandName!.toLowerCase()
      );
      const brandLogo = resolveSchemaUrl(brandMeta?.logo, cleanOrigin);
      if (brandLogo) {
        return {
          url: brandLogo,
          alt: `${params.selectedBrandName} Authorized Tech — ${params.storeName}`,
          type: inferOgImageMimeType(brandLogo),
        };
      }
    }
  }

  if (params.currentView === 'offers') {
    const topOffers = selectInventoryProductsForSchema(params.products, {
      currentView: 'offers',
      maxItems: 6,
    });
    for (const offerProd of topOffers) {
      const imgs = collectProductSchemaImages(offerProd, cleanOrigin);
      if (imgs.length > 0) {
        return {
          url: imgs[0],
          alt: `Flash Tech Deal: ${offerProd.name} ($${offerProd.price}) — ${params.storeName}`,
          type: inferOgImageMimeType(imgs[0]),
        };
      }
    }
  }

  return {
    url: catalogBannerUrl,
    alt: catalogBannerAlt,
    type: inferOgImageMimeType(catalogBannerUrl) || 'image/jpeg',
    ...(!customBannerUrl ? { width: '1376', height: '768' } : {}),
  };
}

function summarizeCatalogBrands(
  products: Product[],
  brands?: Brand[],
  maxCount = 5
): string {
  const seen = new Set<string>();
  const names: string[] = [];

  for (const b of brands || []) {
    const clean = b?.name?.trim();
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      names.push(clean);
    }
    if (names.length >= maxCount) break;
  }

  if (names.length < maxCount) {
    for (const p of products) {
      if (p.isPublished === false) continue;
      const clean = p?.brand?.trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        names.push(clean);
      }
      if (names.length >= maxCount) break;
    }
  }

  if (names.length === 0) {
    return 'Apple, Samsung, Xiaomi, Anker, JBL & Baseus';
  }
  return names.length >= maxCount ? `${names.join(', ')} & more` : names.join(', ');
}

function summarizeTopProductNames(products: Product[], lang: Language, maxCount = 2): string {
  return products
    .slice(0, maxCount)
    .map((p) => (lang === 'ar' ? p.nameAr || p.name : p.name))
    .filter(Boolean)
    .join(', ');
}

/**
 * Computes complete route-level SEO tags (title, specific meta description, canonical URL,
 * dynamic OG image + alt, product OG meta properties, robots directive) across storefront and admin views.
 */
export function buildRouteSeoMetadata(params: RouteSeoMetadataParams): RouteSeoMetadata {
  const cleanOrigin = params.origin.replace(/\/+$/, '');
  const storeName = params.storeName || 'ON ALAA STORE';
  const publishedProducts = params.products.filter((p) => p.isPublished !== false);
  const resolvedCategory =
    params.activeCategory ||
    (params.selectedCategorySlug
      ? params.categories.find(
          (c) => c.slug.toLowerCase() === params.selectedCategorySlug!.trim().toLowerCase()
        )
      : undefined);

  const ogImage = resolveDynamicOgImage({
    currentView: params.currentView,
    activeProduct: params.activeProduct,
    selectedVariantId: params.selectedVariantId,
    selectedColor: params.selectedColor,
    activeCategory: resolvedCategory,
    selectedBrandName: params.selectedBrandName,
    products: params.products,
    brands: params.brands,
    logoUrl: params.logoUrl,
    origin: cleanOrigin,
    lang: params.lang,
    storeName,
  });

  let pageTitle = `${storeName} | Online Tech Store Based in Chouf • Delivery to All Lebanon`;
  let metaDescription = truncateMetaDescription(
    `Shop authentic smartphones, laptops, GaN fast chargers, and audio gear at ${storeName} with official warranty and delivery across all Lebanon.`
  );
  let canonicalUrl = `${cleanOrigin}${params.pathname && params.pathname !== '/' ? params.pathname : '/'}`;
  let ogType = 'website';
  let robots = 'index, follow';
  let productMeta: ProductOgMetaFields | undefined;
  let twitterLabels: TwitterLabelPair[] | undefined;

  const isArabic = params.lang === 'ar';
  const featuredBrandSummary = summarizeCatalogBrands(publishedProducts, params.brands);
  const defaultCatalogTwitterLabels: TwitterLabelPair[] = isArabic
    ? [
        { label: 'أبرز العلامات', data: featuredBrandSummary },
        {
          label: 'الكتالوج والتوصيل',
          data:
            publishedProducts.length > 0
              ? `${publishedProducts.length} منتج أصلي • توصيل لجميع لبنان`
              : 'كفالة رسمية • توصيل لجميع مناطق لبنان',
        },
      ]
    : [
        { label: 'Featured Brands', data: featuredBrandSummary },
        {
          label: 'Catalog & Delivery',
          data:
            publishedProducts.length > 0
              ? `${publishedProducts.length} Genuine Products • All Lebanon`
              : 'Official Brand Warranty • All Lebanon Delivery',
        },
      ];

  switch (params.currentView) {
    case 'product-detail':
      if (params.activeProduct) {
        const activeVariant = resolveActiveVariantForProduct(
          params.activeProduct,
          params.selectedVariantId
        );
        const effectivePrice =
          activeVariant && Number.isFinite(activeVariant.price) && activeVariant.price >= 0
            ? activeVariant.price
            : Number(params.activeProduct.price) || 0;
        const effectiveStock =
          activeVariant &&
          typeof activeVariant.stock === 'number' &&
          Number.isFinite(activeVariant.stock)
            ? activeVariant.stock
            : params.activeProduct.stock;
        const effectiveSku = (activeVariant?.sku || params.activeProduct.sku || '').trim();
        const hasDiscount = Number(params.activeProduct.originalPrice) > Number(effectivePrice);
        const discountPct = hasDiscount
          ? (!activeVariant && params.activeProduct.discountPercentage) ||
            Math.round(
              ((params.activeProduct.originalPrice - effectivePrice) /
                params.activeProduct.originalPrice) *
                100
            )
          : 0;
        const priceDisplay = `${formatUsdPrice(effectivePrice)} USD${
          discountPct > 0 ? ` (-${discountPct}%)` : ''
        }`;
        const warrantyLabel =
          params.activeProduct.warrantyMonths > 0
            ? isArabic
              ? `كفالة ${params.activeProduct.warrantyMonths} شهر`
              : `${params.activeProduct.warrantyMonths}-mo Warranty`
            : isArabic
            ? 'أصلي 100%'
            : '100% Genuine';

        pageTitle = buildProductPageTitle(
          params.activeProduct,
          params.lang,
          storeName,
          activeVariant,
          params.selectedColor
        );
        metaDescription = buildProductMetaDescription(
          params.activeProduct,
          params.lang,
          storeName,
          activeVariant,
          params.selectedColor
        );
        canonicalUrl = buildCanonicalProductUrl(cleanOrigin, params.activeProduct.id);
        ogType = 'product';
        const hasVariants =
          Array.isArray(params.activeProduct.variants) &&
          params.activeProduct.variants.length > 0;
        productMeta = {
          priceAmount: Number(effectivePrice).toFixed(2),
          priceCurrency: 'USD',
          ...(hasDiscount
            ? {
                salePriceAmount: Number(effectivePrice).toFixed(2),
                salePriceCurrency: 'USD',
                originalPriceAmount: Number(params.activeProduct.originalPrice).toFixed(2),
                originalPriceCurrency: 'USD',
              }
            : {}),
          availability: effectiveStock > 0 ? 'in stock' : 'out of stock',
          brand: params.activeProduct.brand,
          category: params.activeProduct.category,
          condition: 'new',
          ...(effectiveSku ? { sku: effectiveSku } : {}),
          ...(hasVariants ? { itemGroupId: params.activeProduct.id } : {}),
        };
        twitterLabels = isArabic
          ? [
              { label: 'السعر', data: priceDisplay },
              {
                label: 'العلامة والتوفر',
                data: `${params.activeProduct.brand} • ${
                  effectiveStock > 0 ? 'متوفر' : 'نفذت الكمية'
                } (${warrantyLabel})`,
              },
            ]
          : [
              { label: 'Price', data: priceDisplay },
              {
                label: 'Brand & Availability',
                data: `${params.activeProduct.brand} • ${
                  effectiveStock > 0 ? 'In Stock' : 'Out of Stock'
                } (${warrantyLabel})`,
              },
            ];
      }
      break;

    case 'products': {
      const matchingSlice = selectInventoryProductsForSchema(params.products, {
        currentView: 'products',
        activeCategory: resolvedCategory,
        selectedBrandName: params.selectedBrandName,
        maxItems: 24,
      });
      const sampleNames = summarizeTopProductNames(matchingSlice, params.lang, 2);
      const effectiveCategorySlug = resolvedCategory?.slug || params.selectedCategorySlug || null;

      if (params.searchQuery && params.searchQuery.trim()) {
        const q = params.searchQuery.trim();
        pageTitle =
          params.lang === 'ar'
            ? `نتائج البحث "${q}" | ${storeName}`
            : `Search "${q}" | ${storeName}`;
        metaDescription = truncateMetaDescription(
          params.lang === 'ar'
            ? sampleNames
              ? `نتائج البحث عن "${q}" في ${storeName}: ${sampleNames}. منتجات أصلية بكفالة وتوصيل لجميع المناطق في لبنان.`
              : `تصفح الأجهزة والإلكترونيات المطابقة لـ "${q}" في ${storeName} مع كفالة رسمية وتوصيل سريع في لبنان.`
            : sampleNames
            ? `Search results for "${q}" at ${storeName}: ${sampleNames}. Authentic tech with warranty and fast Lebanon delivery.`
            : `Browse matching electronics for "${q}" at ${storeName} with official warranty and Lebanon delivery.`
        );
        canonicalUrl = `${cleanOrigin}${buildDynamicNavigationPath({
          currentView: 'products',
          categorySlug: effectiveCategorySlug,
          brandName: params.selectedBrandName,
          searchQuery: q,
        })}`;
        robots = 'noindex, follow';
      } else if (resolvedCategory) {
        const catTitle =
          params.lang === 'ar' ? resolvedCategory.nameAr : resolvedCategory.name;
        const countLabel = matchingSlice.length > 0 ? `${matchingSlice.length} ` : '';
        pageTitle =
          params.lang === 'ar'
            ? `${catTitle} في لبنان | ${storeName}`
            : `${catTitle} in Lebanon | ${storeName}`;
        metaDescription = truncateMetaDescription(
          params.lang === 'ar'
            ? sampleNames
              ? `تسوّق ${countLabel}${catTitle} في ${storeName} — بما فيها ${sampleNames}. كفالة رسمية وتوصيل سريع لجميع مناطق لبنان.`
              : `اكتشف أفضل ${catTitle} الأصلية أونلاين في ${storeName} مع كفالة رسمية وتوصيل سريع لجميع مناطق لبنان.`
            : sampleNames
            ? `Explore ${countLabel}${catTitle} at ${storeName} — including ${sampleNames}. Official warranty and fast delivery across Lebanon.`
            : `Browse genuine ${catTitle} online at ${storeName} with official warranty and fast delivery to all Lebanon.`
        );
        canonicalUrl = `${cleanOrigin}${buildDynamicNavigationPath({
          currentView: 'products',
          categorySlug: resolvedCategory.slug,
        })}`;
        twitterLabels = isArabic
          ? [
              {
                label: 'القسم',
                data: `${catTitle}${matchingSlice.length > 0 ? ` (${matchingSlice.length} منتج)` : ''}`,
              },
              { label: 'الكفالة والتوصيل', data: 'كفالة رسمية • توصيل لجميع لبنان' },
            ]
          : [
              {
                label: 'Category',
                data: `${catTitle}${matchingSlice.length > 0 ? ` (${matchingSlice.length} Items)` : ''}`,
              },
              { label: 'Warranty & Delivery', data: 'Official Brand Warranty • All Lebanon' },
            ];
      } else if (params.selectedBrandName) {
        pageTitle =
          params.lang === 'ar'
            ? `أجهزة ومنتجات ${params.selectedBrandName} الأصلية | ${storeName}`
            : `${params.selectedBrandName} Tech & Devices | ${storeName}`;
        metaDescription = truncateMetaDescription(
          params.lang === 'ar'
            ? sampleNames
              ? `تسوق منتجات ${params.selectedBrandName} الأصلية في ${storeName} (${sampleNames}). كفالة مضمونة وتوصيل في لبنان.`
              : `اكتشف أجهزة وإكسسوارات ${params.selectedBrandName} الرسمية في ${storeName} مع كفالة وتوصيل لجميع المناطق.`
            : sampleNames
            ? `Shop official ${params.selectedBrandName} gear at ${storeName} (${sampleNames}). 100% genuine warranty & Lebanon delivery.`
            : `Explore official ${params.selectedBrandName} devices and accessories at ${storeName} with warranty and Lebanon delivery.`
        );
        canonicalUrl = `${cleanOrigin}${buildDynamicNavigationPath({
          currentView: 'products',
          brandName: params.selectedBrandName,
        })}`;
        twitterLabels = isArabic
          ? [
              {
                label: 'علامة معتمدة',
                data: `${params.selectedBrandName}${matchingSlice.length > 0 ? ` (${matchingSlice.length} منتج)` : ''}`,
              },
              { label: 'الأصالة والضمان', data: 'أصلي 100% • كفالة رسمية' },
            ]
          : [
              {
                label: 'Authorized Brand',
                data: `${params.selectedBrandName}${matchingSlice.length > 0 ? ` (${matchingSlice.length} Items)` : ''}`,
              },
              { label: 'Authenticity', data: '100% Genuine • Official Warranty' },
            ];
      } else if (params.productCollectionPreset === 'new') {
        pageTitle =
          params.lang === 'ar'
            ? `أحدث الإصدارات والتقنيات | ${storeName}`
            : `New Tech Arrivals & Latest Releases | ${storeName}`;
        metaDescription = truncateMetaDescription(
          params.lang === 'ar'
            ? `اكتشف أحدث الهواتف الذكية واللابتوبات والإكسسوارات التي وصلت حديثاً إلى ${storeName} مع كفالة رسمية وتوصيل سريع في لبنان.`
            : `Discover newly arrived flagship smartphones, laptops, and accessories at ${storeName} with official warranty and fast Lebanon delivery.`
        );
        canonicalUrl = `${cleanOrigin}${buildDynamicNavigationPath({
          currentView: 'products',
          collectionPreset: 'new',
        })}`;
        twitterLabels = defaultCatalogTwitterLabels;
      } else if (params.productCollectionPreset === 'bestseller') {
        pageTitle =
          params.lang === 'ar'
            ? `الأكثر مبيعاً في لبنان | ${storeName}`
            : `Best-Selling Electronics in Lebanon | ${storeName}`;
        metaDescription = truncateMetaDescription(
          params.lang === 'ar'
            ? `تصفح أكثر الأجهزة التقنية مبيعاً وتقييماً في ${storeName} مع كفالة حقيقية وتوصيل لجميع المناطق اللبنانية.`
            : `Shop top-rated, best-selling smartphones, fast chargers, and audio gear at ${storeName} with official warranty across Lebanon.`
        );
        canonicalUrl = `${cleanOrigin}${buildDynamicNavigationPath({
          currentView: 'products',
          collectionPreset: 'bestseller',
        })}`;
        twitterLabels = defaultCatalogTwitterLabels;
      } else {
        pageTitle =
          params.lang === 'ar'
            ? `كتالوج الإلكترونيات والأجهزة الذكية | ${storeName}`
            : `All Electronics & Tech Catalog | ${storeName}`;
        metaDescription = truncateMetaDescription(
          params.lang === 'ar'
            ? sampleNames
              ? `تصفح ${publishedProducts.length} منتج تقني أصلي في ${storeName} — أبرزها ${sampleNames}. كفالة رسمية وتوصيل لجميع المناطق في لبنان.`
              : `اكتشف كتالوج ${storeName} الشامل للهواتف الذكية واللابتوبات والشواحن السريعة مع توصيل لجميع مناطق لبنان.`
            : sampleNames
            ? `Browse ${publishedProducts.length} genuine tech products at ${storeName} — featuring ${sampleNames}. Official warranty & Lebanon delivery.`
            : `Explore our comprehensive online catalog of smartphones, laptops, GaN chargers, and tech accessories with delivery to all Lebanon.`
        );
        canonicalUrl = `${cleanOrigin}/products`;
        twitterLabels = defaultCatalogTwitterLabels;
      }
      break;
    }

    case 'categories':
      pageTitle =
        params.lang === 'ar'
          ? `جميع أقسام الإلكترونيات (${params.categories.length}) | ${storeName}`
          : `All ${params.categories.length} Electronic Departments | ${storeName}`;
      metaDescription = truncateMetaDescription(
        params.lang === 'ar'
          ? `استعرض ${params.categories.length} قسماً للإلكترونيات و${publishedProducts.length} منتجاً متوفراً في ${storeName}: هواتف ذكية، شواحن GaN، قيمنغ وصوتيات.`
          : `Discover ${params.categories.length} electronics departments & ${publishedProducts.length} stocked items at ${storeName}: smartphones, GaN chargers, gaming gear & audio.`
      );
      canonicalUrl = `${cleanOrigin}/categories`;
      twitterLabels = isArabic
        ? [
            { label: 'الأقسام', data: `${params.categories.length} قسم متخصص` },
            { label: 'المتوفر', data: `${publishedProducts.length} منتج أصلي • لبنان` },
          ]
        : [
            { label: 'Departments', data: `${params.categories.length} Tech Categories` },
            { label: 'Inventory', data: `${publishedProducts.length} Genuine Items • Lebanon` },
          ];
      break;

    case 'brands':
      pageTitle =
        params.lang === 'ar'
          ? `العلامات التجارية المعتمدة | Apple, Samsung, Anker | ${storeName}`
          : `Authorized Tech Brands | Apple, Samsung, Xiaomi, Anker | ${storeName}`;
      metaDescription = truncateMetaDescription(
        params.lang === 'ar'
          ? `تسوق من ${params.brands?.length || 12}+ علامة تجارية عالمية معتمدة في ${storeName}: Apple وSamsung وXiaomi وAnker وJBL وBaseus مع كفالة.`
          : `Shop ${params.brands?.length || 12}+ top electronics brands at ${storeName} in Lebanon: Apple, Samsung, Xiaomi, Anker, JBL & Baseus with official warranty.`
      );
      canonicalUrl = `${cleanOrigin}/brands`;
      twitterLabels = defaultCatalogTwitterLabels;
      break;

    case 'offers': {
      const offerProducts = selectInventoryProductsForSchema(params.products, {
        currentView: 'offers',
        maxItems: 24,
      });
      const offerSample = summarizeTopProductNames(offerProducts, params.lang, 2);
      const maxDiscount = offerProducts.reduce((best, p) => {
        const pct =
          p.discountPercentage ||
          (p.originalPrice > p.price
            ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100)
            : 0);
        return Math.max(best, pct);
      }, 0);
      pageTitle =
        params.lang === 'ar'
          ? `عروض وحسومات حصرية على الإلكترونيات | ${storeName}`
          : `Exclusive Tech Offers & Flash Deals | ${storeName}`;
      metaDescription = truncateMetaDescription(
        params.lang === 'ar'
          ? offerSample
            ? `وفّر${maxDiscount > 0 ? ` حتى ${maxDiscount}%` : ''} على ${offerProducts.length} عرضاً مباشراً في ${storeName}: ${offerSample}. توصيل سريع في لبنان.`
            : `عروض يومية وحسومات مميزة على الهواتف الذكية والباور بانك والإكسسوارات في ${storeName} مع توصيل سريع لجميع المناطق.`
          : offerSample
          ? `Save${maxDiscount > 0 ? ` up to ${maxDiscount}%` : ''} on ${offerProducts.length} live deals at ${storeName}: ${offerSample}. Fast Lebanon delivery.`
          : `Curated daily discounts and flash deals on flagship smartphones, power banks, and tech accessories at ${storeName} across Lebanon.`
      );
      canonicalUrl = `${cleanOrigin}/offers`;
      twitterLabels = isArabic
        ? [
            {
              label: 'عروض مباشرة',
              data: `${offerProducts.length} عرض${maxDiscount > 0 ? ` (خصم حتى ${maxDiscount}%)` : ''}`,
            },
            { label: 'الدفع والتوصيل', data: 'كاش دولار وWhish • توصيل لبنان' },
          ]
        : [
            {
              label: 'Live Deals',
              data: `${offerProducts.length} Offers${maxDiscount > 0 ? ` (Up to ${maxDiscount}% Off)` : ''}`,
            },
            { label: 'Checkout', data: 'Cash USD & Whish • Lebanon Delivery' },
          ];
      break;
    }

    case 'videos':
      pageTitle =
        params.lang === 'ar'
          ? `مراجعات وفيديوهات الأجهزة التقنية | ${storeName}`
          : `Tech Video Reviews & Unboxings | ${storeName}`;
      metaDescription = truncateMetaDescription(
        params.lang === 'ar'
          ? `شاهد مراجعات فيديو وفتح علب أحدث الهواتف الذكية والإكسسوارات المتوفرة في ${storeName} قبل الشراء مع توصيل لجميع المناطق.`
          : `Watch hands-on product videos, unboxings, and charging benchmarks for featured electronics at ${storeName} before you order across Lebanon.`
      );
      canonicalUrl = `${cleanOrigin}/videos`;
      twitterLabels = defaultCatalogTwitterLabels;
      break;

    case '3d-showcase':
      pageTitle =
        params.lang === 'ar'
          ? `عارض 3D التفاعلي للهواتف الرائدة والماك بوك | ${storeName}`
          : `Interactive 3D Model Viewer: Flagship Smartphones & MacBooks | ${storeName}`;
      metaDescription = truncateMetaDescription(
        params.lang === 'ar'
          ? `استكشف أحدث الهواتف الذكية الرائدة وأجهزة ماك بوك بتقنية ثلاثية الأبعاد 3D في ${storeName} مع مقارنة الألوان والأسعار المباشرة بالدولار والليرة وتوصيل لجميع لبنان.`
          : `Inspect Flagship Smartphones and MacBooks in interactive 3D at ${storeName} — switch finishes, inspect internal hardware layers, and order across Lebanon.`
      );
      canonicalUrl = `${cleanOrigin}/3d-showcase`;
      twitterLabels = defaultCatalogTwitterLabels;
      break;

    case 'services':
      pageTitle =
        params.lang === 'ar'
          ? `خدمات Touch وAlfa وWhish Money | ${storeName}`
          : `Touch Telecom & Whish Money Hub | ${storeName}`;
      metaDescription = truncateMetaDescription(
        `Official telecom and Whish Money support at ${storeName} (Chouf): Touch & Alfa line renewal and digital wallet help open 10:00 AM – 10:00 PM.`
      );
      canonicalUrl = `${cleanOrigin}/services`;
      twitterLabels = defaultCatalogTwitterLabels;
      break;

    case 'warranty':
      pageTitle =
        params.lang === 'ar'
          ? `التحقق من الكفالة الرسمية عبر IMEI والرقم التسلسلي | ${storeName}`
          : `Official Warranty Verification — IMEI & Serial Checker | ${storeName}`;
      metaDescription = truncateMetaDescription(
        params.lang === 'ar'
          ? `تحقق من صحة رقم IMEI أو الرقم التسلسلي وحالة كفالة جهازك الرسمية لدى ${storeName} في الشوف ولكل مناطق لبنان.`
          : `Verify your device IMEI checksum, serial number, SKU, or order ID to check official warranty coverage status at ${storeName} across Lebanon.`
      );
      canonicalUrl = `${cleanOrigin}/warranty`;
      twitterLabels = defaultCatalogTwitterLabels;
      break;

    case 'trade-in':
      pageTitle =
        params.lang === 'ar'
          ? `حاسبة استبدال الهاتف والترقية | ${storeName}`
          : `Phone Trade-In Estimator & Upgrade Calculator | ${storeName}`;
      metaDescription = truncateMetaDescription(
        params.lang === 'ar'
          ? `احسب قيمة هاتفك الحالي بالدولار والليرة اللبنانية واطلب الترقية إلى هاتف جديد من ${storeName} في لبنان.`
          : `Estimate your old phone trade-in value in USD and LBP and calculate your upgrade balance toward any new smartphone at ${storeName} in Lebanon.`
      );
      canonicalUrl = `${cleanOrigin}/trade-in`;
      twitterLabels = defaultCatalogTwitterLabels;
      break;

    case 'track-order':
      pageTitle =
        params.lang === 'ar'
          ? `تتبّع طلبك | التوصيل لجميع مناطق لبنان | ${storeName}`
          : `Track Your Order | All Lebanon Delivery | ${storeName}`;
      metaDescription = truncateMetaDescription(
        `Track your ${storeName} order in real time. Enter your order ID (e.g., OAA-2027-1001) for instant courier updates across all Lebanon.`
      );
      canonicalUrl = `${cleanOrigin}/track-order`;
      twitterLabels = defaultCatalogTwitterLabels;
      break;

    case 'wishlist':
      pageTitle =
        params.lang === 'ar'
          ? `قائمة المفضلة | ${storeName}`
          : `Saved Tech Wishlist | ${storeName}`;
      metaDescription = truncateMetaDescription(
        `Review your saved smartphones, laptops, and electronics favorites at ${storeName} for quick Lebanon delivery checkout.`
      );
      canonicalUrl = `${cleanOrigin}/wishlist`;
      robots = 'noindex, follow';
      break;

    case 'cart':
    case 'checkout':
    case 'order-confirmation':
      pageTitle = `Secure Fresh Cash Checkout | ${storeName}`;
      metaDescription = truncateMetaDescription(
        `Complete your ${storeName} electronics purchase with Cash on Delivery or Whish Money. Dispatched from Chouf across Lebanon.`
      );
      canonicalUrl = `${cleanOrigin}/${params.currentView}`;
      robots = 'noindex, nofollow';
      break;

    case 'admin':
      pageTitle = `Central Management Portal | ${storeName}`;
      metaDescription = truncateMetaDescription(
        `${storeName} Central Management & Inventory Control Portal.`
      );
      canonicalUrl = `${cleanOrigin}/admin`;
      robots = 'noindex, nofollow';
      break;

    case 'contact':
      pageTitle = `Contact Online Store (Chouf) | ${storeName} (70 773 067)`;
      metaDescription = truncateMetaDescription(
        `Contact ${storeName} in Chouf for Lebanon-wide tech delivery. Open 10:00 AM – 10:00 PM daily. Call or WhatsApp 70 773 067.`
      );
      canonicalUrl = `${cleanOrigin}/contact`;
      twitterLabels = defaultCatalogTwitterLabels;
      break;

    case 'policy-terms':
    case 'policy-privacy':
    case 'policy-returns':
    case 'policy-delivery':
    case 'policy-warranty': {
      const policyTitles: Record<string, { en: string; ar: string; desc: string }> = {
        'policy-terms': {
          en: `Terms & Conditions | ${storeName}`,
          ar: `الشروط والأحكام | ${storeName}`,
          desc: `Read the official terms and conditions of purchase, pricing, and warranty coverage at ${storeName} across Lebanon.`,
        },
        'policy-privacy': {
          en: `Privacy Policy | ${storeName}`,
          ar: `سياسة الخصوصية | ${storeName}`,
          desc: `Learn how ${storeName} protects your order details, contact preferences, and privacy when shopping online in Lebanon.`,
        },
        'policy-returns': {
          en: `Return & Warranty Policy | ${storeName}`,
          ar: `سياسة الاسترجاع والكفالة | ${storeName}`,
          desc: `Review return eligibility, 3-day exchange terms, and official brand warranty support at ${storeName} in Chouf, Lebanon.`,
        },
        'policy-delivery': {
          en: `Lebanon Delivery & Shipping Policy | ${storeName}`,
          ar: `سياسة الشحن والتوصيل في لبنان | ${storeName}`,
          desc: `Fast same-day and next-day courier delivery across Chouf, Beirut, Mount Lebanon, and all governorates from ${storeName}.`,
        },
        'policy-warranty': {
          en: `Official Warranty Policy | ${storeName}`,
          ar: `سياسة الكفالة والضمان الرسمي | ${storeName}`,
          desc: `Official 12 to 24-month brand warranty terms, coverage, and replacement support for authentic electronics at ${storeName} in Lebanon.`,
        },
      };
      const entry = policyTitles[params.currentView];
      pageTitle = params.lang === 'ar' ? entry.ar : entry.en;
      metaDescription = truncateMetaDescription(entry.desc);
      canonicalUrl = `${cleanOrigin}/${params.currentView}`;
      twitterLabels = defaultCatalogTwitterLabels;
      break;
    }

    default: {
      const featuredNames = summarizeTopProductNames(
        selectInventoryProductsForSchema(params.products, {
          currentView: 'home',
          maxItems: 4,
        }),
        params.lang,
        2
      );
      pageTitle =
        params.lang === 'ar'
          ? `${storeName} | متجر إلكترونيات في الشوف • توصيل لجميع مناطق لبنان`
          : `${storeName} | Flagship Tech & Mobile Catalog Lebanon`;
      metaDescription = truncateMetaDescription(
        params.lang === 'ar'
          ? featuredNames
            ? `تسوّق ${publishedProducts.length} منتجاً تقنياً أصلياً في ${storeName} (الشوف): ${featuredNames} والمزيد مع كفالة رسمية وتوصيل لجميع مناطق لبنان.`
            : `متجر إلكترونيات موثوق في الشوف، لبنان. هواتف ذكية، شواحن سريعة، صوتيات وكفالة رسمية مع توصيل لجميع المناطق.`
          : featuredNames
          ? `Explore ${publishedProducts.length} genuine items at ${storeName}: ${featuredNames} & more with official warranty and all-Lebanon delivery.`
          : `Explore the ${storeName} catalog in Lebanon: flagship smartphones, MacBooks, GaN chargers & audio gear with official warranty and all-Lebanon delivery.`
      );
      canonicalUrl = `${cleanOrigin}/`;
      twitterLabels = defaultCatalogTwitterLabels;
      break;
    }
  }

  const isIndexableSocialView = !robots.startsWith('noindex');

  return {
    pageTitle,
    metaDescription,
    canonicalUrl,
    ogType,
    ogLocale: isArabic ? 'ar_LB' : 'en_US',
    ogAlternateLocale: isArabic ? 'en_US' : 'ar_LB',
    ogImage: ogImage.url,
    ogImageAlt: ogImage.alt,
    ...(ogImage.type ? { ogImageType: ogImage.type } : {}),
    ...(ogImage.width ? { ogImageWidth: ogImage.width } : {}),
    ...(ogImage.height ? { ogImageHeight: ogImage.height } : {}),
    ...(isIndexableSocialView ? { ogSeeAlso: DEFAULT_INSTAGRAM_URL } : {}),
    ...(isIndexableSocialView
      ? {
          businessContact: {
            locality: 'Chouf',
            region: 'Mount Lebanon',
            countryName: 'Lebanon',
            phoneNumber: '+96170773067',
          },
        }
      : {}),
    twitterCard: 'summary_large_image',
    twitterSite: DEFAULT_TWITTER_HANDLE,
    twitterCreator: DEFAULT_TWITTER_HANDLE,
    ...(isIndexableSocialView && twitterLabels ? { twitterLabels } : {}),
    ...(productMeta ? { productMeta } : {}),
    robots,
  };
}
