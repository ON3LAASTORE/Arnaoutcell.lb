import { Category, Language, Product } from '../types';
import { computeProductPricingMetrics, formatUsdAmount } from './productCardHelpers';
import { convertUsdToLbp, formatLbpNumber } from './currencyRateHelpers';
import { getProductColorNames } from './colorVariantHelpers';
import { resolveFullResolutionImageUrl } from './imageResolutionHelpers';
import { getLocalProductFallbackByCategory } from './localAssetRecovery';
import { toCategoryTabSlug } from './productCategoryTabsHelpers';

export const SURPRISE_MIN_PRODUCTS_PER_CATEGORY = 4;
export const SURPRISE_MAX_GLOBE_TILES = 40;
export const SURPRISE_DIVE_DURATION_MS = 1200;
export const SURPRISE_RESET_DURATION_MS = 900;
export const SURPRISE_REVEAL_PAUSE_MS = 320;

export type SurpriseOverlayPhase =
  | 'loading'
  | 'error'
  | 'empty'
  | 'globe'
  | 'diving'
  | 'revealed'
  | 'resetting';

export interface EligibleGiftCategory {
  slug: string;
  nameEn: string;
  nameAr: string;
  products: Product[];
}

export interface SphereTileLayout {
  index: number;
  productId: string;
  imageUrl: string;
  title: string;
  spherePos: [number, number, number];
  gridPos: [number, number, number];
  staggerDelay: number;
}

export interface EditorialCardDisplay {
  id: string;
  title: string;
  brand: string;
  imageUrl: string;
  variantSummary: string | null;
  formattedPrice: string;
  formattedOriginalPrice: string | null;
  formattedLbpPrice: string | null;
  discountPercent: number;
  inStockCount: number;
}

const FALLBACK_AR_CATEGORY_LABELS: Record<string, string> = {
  phones: 'الهواتف الذكية',
  laptops: 'أجهزة اللابتوب',
  'airpods-wireless-earbuds': 'سماعات إيربودز ولاسلكية',
  smartwatches: 'الساعات الذكية',
  tablets: 'الأجهزة اللوحية',
  'power-banks': 'بنوك الطاقة',
  'chargers-adapters': 'شواحن ومحولات',
  cables: 'كابلات ووصلات',
  speakers: 'مكبرات الصوت',
  'computers-gaming': 'الكمبيوتر والجيمنغ',
  headphones: 'سماعات الرأس',
  earphones: 'سماعات الأذن',
  'smart-home-devices': 'أجهزة المنزل الذكي',
  audio: 'الصوتيات',
  'charging-power': 'الشحن والطاقة',
  'holders-mounts': 'الحوامل وقواعد التثبيت',
  'screen-protectors': 'حماية الشاشة',
  accessories: 'الإكسسوارات',
};

/**
 * Resolves localized copy for the Surprise Me gift discovery experience.
 */
export function getSurpriseCopy(lang: Language) {
  const isAr = lang === 'ar';
  return {
    triggerLabel: isAr ? 'فاجئني' : 'Surprise me',
    triggerAria: isAr
      ? 'افتح اكتشاف الهدايا المفاجئ بالكرة الزجاجية'
      : 'Open Surprise me gift discovery globe',
    eyebrow: isAr ? 'اكتشاف الهدايا المختارة' : 'Curated Gift Discovery',
    globeTitle: isAr ? 'كرة الهدايا الكريستالية' : 'Crystal Gift Globe',
    globeHint: isAr
      ? 'اسحب للتدوير · اضغط للكشف عن قسم مفاجئ'
      : 'Drag to orbit · Tap to reveal a surprise category',
    openCta: isAr ? 'افتح الهدية' : 'Reveal Gift',
    rerollCta: isAr ? 'فاجئني مرة أخرى' : 'Surprise me again',
    browseCategoryCta: isAr ? 'تصفح القسم كاملاً' : 'Explore full category',
    browseAllCta: isAr ? 'تصفح جميع المنتجات' : 'Browse all products',
    closeLabel: isAr ? 'إغلاق' : 'Close',
    loadingTitle: isAr ? 'نُجهّز كرة الهدايا...' : 'Preparing your gift globe...',
    loadingSubtitle: isAr
      ? 'ننتقي لك المنتجات المتوفرة حالياً في المتجر'
      : 'Selecting live in-stock electronics from our store',
    emptyTitle: isAr
      ? 'لا توجد أقسام كافية حالياً'
      : 'Not enough in-stock categories yet',
    emptySubtitle: isAr
      ? 'نحتاج إلى 4 منتجات متوفرة على الأقل داخل القسم لاكتشاف الهدايا.'
      : 'Gift discovery requires at least 4 in-stock items in a category.',
    errorTitle: isAr
      ? 'تعذر تحميل المنتجات'
      : 'Unable to load products',
    errorSubtitle: isAr
      ? 'تحقق من اتصالك بالإنترنت وحاول مجدداً.'
      : 'Please check your connection and try again.',
    retryCta: isAr ? 'إعادة المحاولة' : 'Try again',
    useCachedCta: isAr ? 'عرض الكتالوج المحفوظ' : 'Use saved catalog',
    singleCategoryNote: isAr
      ? 'هذا هو القسم الوحيد حالياً الذي يضم 4 منتجات متوفرة أو أكثر.'
      : 'Only one category currently has 4 or more in-stock items.',
    reducedMotionHint: isAr
      ? 'تم تفعيل العرض السريع لتقليل الحركة'
      : 'Direct editorial view active',
    formatInStockCount: (count: number) =>
      isAr ? `${count} متوفرة الآن` : `${count} in stock`,
    formatCurrencyNote: isAr ? 'الدفع نقداً عند الاستلام · لبنان' : 'Cash on delivery · Lebanon',
    viewProductLabel: isAr ? 'عرض التفاصيل' : 'View product',
  };
}

/**
 * Filters products strictly to published items with positive stock.
 */
export function filterInStockGiftProducts(products: readonly Product[]): Product[] {
  return products.filter((item) => {
    if (!item || item.isPublished === false) return false;
    const stock = typeof item.stock === 'number' && Number.isFinite(item.stock) ? item.stock : 0;
    return stock > 0;
  });
}

function resolveCategoryMetadata(
  rawCategory: string,
  slug: string,
  categories: readonly Category[]
): { nameEn: string; nameAr: string } {
  const matched = categories.find(
    (c) =>
      toCategoryTabSlug(c.slug) === slug ||
      toCategoryTabSlug(c.name) === slug
  );
  if (matched) {
    return {
      nameEn: matched.name || rawCategory,
      nameAr: matched.nameAr || FALLBACK_AR_CATEGORY_LABELS[slug] || matched.name || rawCategory,
    };
  }
  return {
    nameEn: rawCategory,
    nameAr: FALLBACK_AR_CATEGORY_LABELS[slug] || rawCategory,
  };
}

/**
 * Groups in-stock published products by category and returns only categories
 * meeting the minimum threshold (default: >= 4 in-stock items).
 */
export function buildEligibleGiftCategories(
  products: readonly Product[],
  categories: readonly Category[] = [],
  minCount: number = SURPRISE_MIN_PRODUCTS_PER_CATEGORY
): EligibleGiftCategory[] {
  const safeMin = Math.max(1, Math.floor(minCount));
  const inStock = filterInStockGiftProducts(products);
  const buckets = new Map<string, { rawName: string; products: Product[] }>();

  for (const product of inStock) {
    const rawName = (product.category || '').trim();
    if (!rawName) continue;
    const slug = toCategoryTabSlug(rawName);
    if (!slug) continue;

    const existing = buckets.get(slug);
    if (existing) {
      existing.products.push(product);
    } else {
      buckets.set(slug, { rawName, products: [product] });
    }
  }

  const eligible: EligibleGiftCategory[] = [];
  buckets.forEach((bucket, slug) => {
    if (bucket.products.length >= safeMin) {
      const meta = resolveCategoryMetadata(bucket.rawName, slug, categories);
      eligible.push({
        slug,
        nameEn: meta.nameEn,
        nameAr: meta.nameAr,
        products: bucket.products,
      });
    }
  });

  return eligible.sort((a, b) => b.products.length - a.products.length || a.nameEn.localeCompare(b.nameEn));
}

/**
 * Randomly selects an eligible gift category, excluding the previous category slug
 * whenever at least two eligible categories exist.
 */
export function pickRandomEligibleCategory(
  eligibleCategories: readonly EligibleGiftCategory[],
  previousSlug: string | null = null,
  randomFn: () => number = Math.random
): EligibleGiftCategory | null {
  if (eligibleCategories.length === 0) return null;
  if (eligibleCategories.length === 1) return eligibleCategories[0];

  const pool =
    previousSlug !== null
      ? eligibleCategories.filter((cat) => cat.slug !== previousSlug)
      : eligibleCategories;
  const activePool = pool.length > 0 ? pool : eligibleCategories;
  const rawRand = Number(randomFn());
  const clamped = Number.isFinite(rawRand) ? Math.min(Math.max(rawRand, 0), 0.999999) : 0;
  const index = Math.floor(clamped * activePool.length);
  return activePool[index] || activePool[0];
}

/**
 * Selects up to `maxTiles` (default: 40) products to populate the 3D crystal globe,
 * prioritizing in-stock products with distinct visuals across categories.
 */
export function selectGlobeTileProducts(
  products: readonly Product[],
  maxTiles: number = SURPRISE_MAX_GLOBE_TILES
): Product[] {
  const safeMax = Math.max(0, Math.floor(maxTiles));
  if (safeMax === 0) return [];

  const inStock = filterInStockGiftProducts(products);
  if (inStock.length === 0) return [];

  // Deduplicate by primary product image first so the globe feels rich and varied
  const withPrimaryFirst: Product[] = [];
  const remaining: Product[] = [];
  const seenImages = new Set<string>();

  for (const product of inStock) {
    const rawImg = Array.isArray(product.images) ? product.images[0] : '';
    const resolved = resolveFullResolutionImageUrl(rawImg);
    if (resolved && !seenImages.has(resolved)) {
      seenImages.add(resolved);
      withPrimaryFirst.push(product);
    } else {
      remaining.push(product);
    }
  }

  const ordered = [...withPrimaryFirst, ...remaining];
  if (ordered.length >= safeMax) {
    return ordered.slice(0, safeMax);
  }

  // If fewer than maxTiles unique products exist, repeat gently so the sphere stays evenly draped
  const filled: Product[] = [...ordered];
  let cursor = 0;
  while (filled.length < safeMax) {
    filled.push(ordered[cursor % ordered.length]);
    cursor += 1;
  }
  return filled;
}

/**
 * Computes evenly spaced Fibonacci-sphere positions and corresponding flat editorial
 * grid target coordinates for the sphere-to-grid unroll animation.
 */
export function computeFibonacciSphereAndGridLayout(
  products: readonly Product[],
  options?: {
    radius?: number;
    gridCols?: number;
    tileSpacingX?: number;
    tileSpacingY?: number;
    gridZ?: number;
  }
): SphereTileLayout[] {
  const count = Math.min(products.length, SURPRISE_MAX_GLOBE_TILES);
  if (count === 0) return [];

  const radius = options?.radius ?? 1.6;
  const gridCols = options?.gridCols ?? (count <= 16 ? 4 : 8);
  const rows = Math.ceil(count / gridCols);
  const spacingX = options?.tileSpacingX ?? 0.62;
  const spacingY = options?.tileSpacingY ?? 0.72;
  const gridZ = options?.gridZ ?? 0.45;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  return products.slice(0, count).map((product, i) => {
    const yNorm = count === 1 ? 0 : 1 - (i / (count - 1)) * 2;
    const clampedY = Math.min(Math.max(yNorm, -0.94), 0.94);
    const ringRadius = Math.sqrt(Math.max(0, 1 - clampedY * clampedY));
    const theta = goldenAngle * i;

    const sx = Math.cos(theta) * ringRadius * radius;
    const sy = clampedY * radius * 0.92;
    const sz = Math.sin(theta) * ringRadius * radius;

    const col = i % gridCols;
    const row = Math.floor(i / gridCols);
    const gx = (col - (gridCols - 1) / 2) * spacingX;
    const gy = ((rows - 1) / 2 - row) * spacingY;

    const rawImg = Array.isArray(product.images) ? product.images[0] : '';
    const imageUrl =
      resolveFullResolutionImageUrl(rawImg) ||
      getLocalProductFallbackByCategory(product.category);

    const staggerDelay = count <= 1 ? 0 : (i / (count - 1)) * 0.24;

    return {
      index: i,
      productId: product.id,
      imageUrl,
      title: product.name,
      spherePos: [Number(sx.toFixed(4)), Number(sy.toFixed(4)), Number(sz.toFixed(4))],
      gridPos: [Number(gx.toFixed(4)), Number(gy.toFixed(4)), gridZ],
      staggerDelay: Number(staggerDelay.toFixed(4)),
    };
  });
}

/**
 * Smooth cubic ease-in-out curve for the ~1.2s camera dive and sphere-to-grid unroll.
 */
export function easeInOutCubic(t: number): number {
  const x = Math.min(Math.max(t, 0), 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Extracts a concise RAM/ROM and color variant summary matching existing storefront conventions.
 */
export function buildEditorialVariantSummary(product: Product, lang: Language): string | null {
  const parts: string[] = [];

  if (Array.isArray(product.variants) && product.variants.length > 0) {
    const firstVar = product.variants[0]?.name?.trim();
    if (firstVar) {
      parts.push(firstVar);
    }
  } else {
    const ramSpec = product.specifications?.find((s) => /\bram\b/i.test(s.label || ''))?.value;
    const storageSpec = product.specifications?.find((s) =>
      /internal storage|storage|rom|capacity/i.test(s.label || '')
    )?.value;
    const combinedSpecs = [ramSpec?.trim(), storageSpec?.trim()]
      .filter((v): v is string => Boolean(v && v.length <= 24))
      .slice(0, 2);
    if (combinedSpecs.length > 0) {
      parts.push(combinedSpecs.join(' / '));
    }
  }

  const colors = getProductColorNames(product);
  if (colors.length === 1) {
    parts.push(colors[0]);
  } else if (colors.length > 1) {
    parts.push(lang === 'ar' ? `${colors.length} ألوان` : `${colors.length} colors`);
  }

  const deduped = Array.from(new Set(parts.map((p) => p.trim()).filter(Boolean)));
  if (deduped.length === 0) return null;
  return deduped.slice(0, 2).join(' · ');
}

/**
 * Normalizes a Product into editorial discovery card display data with formatted USD & LBP prices.
 */
export function buildEditorialCardDisplay(
  product: Product,
  lang: Language,
  lbpRate?: number
): EditorialCardDisplay {
  const pricing = computeProductPricingMetrics(product);
  const rawImg = Array.isArray(product.images) ? product.images[0] : '';
  const imageUrl =
    resolveFullResolutionImageUrl(rawImg) ||
    getLocalProductFallbackByCategory(product.category);

  let formattedLbpPrice: string | null = null;
  if (typeof lbpRate === 'number' && Number.isFinite(lbpRate) && lbpRate > 0 && pricing.salePrice > 0) {
    const lbpVal = convertUsdToLbp(pricing.salePrice, lbpRate);
    formattedLbpPrice = `${formatLbpNumber(lbpVal)} ${lang === 'ar' ? 'ل.ل' : 'L.L.'}`;
  }

  return {
    id: product.id,
    title: lang === 'ar' ? product.nameAr || product.name : product.name,
    brand: (product.brand || product.category || 'ON ALAA STORE').trim(),
    imageUrl,
    variantSummary: buildEditorialVariantSummary(product, lang),
    formattedPrice: `$${formatUsdAmount(pricing.salePrice)}`,
    formattedOriginalPrice: pricing.formattedRegularPrice,
    formattedLbpPrice,
    discountPercent: pricing.discountPercent,
    inStockCount: Math.max(0, Math.round(Number(product.stock) || 0)),
  };
}

/**
 * Determines whether the 3D crystal globe should be bypassed in favor of direct fade into the grid.
 */
export function shouldBypassSurpriseGlobe(params: {
  webglSupported: boolean;
  prefersReducedMotion: boolean;
  contextLost?: boolean;
}): boolean {
  return !params.webglSupported || params.prefersReducedMotion || Boolean(params.contextLost);
}
