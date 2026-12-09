import { Brand, Language, Product } from '../types';
import {
  DEFAULT_FULL_RES_FALLBACK_IMAGE,
  resolveFullResolutionImageUrl,
} from './imageResolutionHelpers';

export interface BrandShowcaseProductVisual {
  id: string;
  title: string;
  imageUrl: string;
}

export interface BrandShowcaseBannerItem {
  brand: Brand;
  displayName: string;
  itemCount: number;
  productVisuals: BrandShowcaseProductVisual[];
  ariaLabel: string;
}

export const BRAND_SHOWCASE_FALLBACK_VISUALS: Record<string, string[]> = {
  apple: [
    '/images/flagship_phone_studio_1796822590299.jpg',
    '/images/pro_laptop_studio_1796822590428.jpg',
    '/images/smartwatch_ultra_studio_1796822591377.jpg',
  ],
  samsung: [
    '/images/flagship_phone_studio_1796822590299.jpg',
    '/images/cat_banner_phones_1794926015025.jpg',
    '/images/smartwatch_ultra_studio_1796822591377.jpg',
  ],
  xiaomi: [
    '/images/cat_banner_smart_home_1794926016257.jpg',
    '/images/flagship_phone_studio_1796822590299.jpg',
    '/images/smartwatch_ultra_studio_1796822591377.jpg',
  ],
  redmi: [
    '/images/cat_banner_phones_1794926015025.jpg',
    '/images/flagship_phone_studio_1796822590299.jpg',
    '/images/tecno_spark_black_1795262250150.jpg',
  ],
  oppo: [
    '/images/flagship_phone_studio_1796822590299.jpg',
    '/images/cat_banner_phones_1794926015025.jpg',
    '/images/tecno_spark_gray_1795262247676.jpg',
  ],
  sony: [
    '/images/anc_headphones_studio_1796822590636.jpg',
    '/images/cat_banner_audio_1794926015357.jpg',
    '/images/pro_laptop_studio_1796822590428.jpg',
  ],
  anker: [
    '/images/gan_powerbank_studio_1796822590757.jpg',
    '/images/cat_banner_power_gadgets_1794926015997.jpg',
    '/images/anc_headphones_studio_1796822590636.jpg',
  ],
  jbl: [
    '/images/anc_headphones_studio_1796822590636.jpg',
    '/images/cat_banner_audio_1794926015357.jpg',
    '/images/gan_powerbank_studio_1796822590757.jpg',
  ],
  'green lion': [
    '/images/smartwatch_ultra_studio_1796822591377.jpg',
    '/images/cat_banner_wearables_1794926014940.jpg',
    '/images/anc_headphones_studio_1796822590636.jpg',
  ],
  porodo: [
    '/images/pro_laptop_studio_1796822590428.jpg',
    '/images/cat_banner_laptops_1794926015514.jpg',
    '/images/cat_banner_power_gadgets_1794926015997.jpg',
  ],
  ugreen: [
    '/images/gan_powerbank_studio_1796822590757.jpg',
    '/images/cat_banner_power_gadgets_1794926015997.jpg',
    '/images/cat_banner_laptops_1794926015514.jpg',
  ],
  baseus: [
    '/images/gan_powerbank_studio_1796822590757.jpg',
    '/images/cat_banner_power_gadgets_1794926015997.jpg',
    '/images/anc_headphones_studio_1796822590636.jpg',
  ],
  acefast: [
    '/images/anc_headphones_studio_1796822590636.jpg',
    '/images/cat_banner_audio_1794926015357.jpg',
    '/images/gan_powerbank_studio_1796822590757.jpg',
  ],
  dji: [
    '/images/cat_banner_power_gadgets_1794926015997.jpg',
    '/images/cat_banner_smart_home_1794926016257.jpg',
    '/images/pro_laptop_studio_1796822590428.jpg',
  ],
  logitech: [
    '/images/cat_banner_laptops_1794926015514.jpg',
    '/images/pro_laptop_studio_1796822590428.jpg',
    '/images/anc_headphones_studio_1796822590636.jpg',
  ],
  razer: [
    '/images/pro_laptop_studio_1796822590428.jpg',
    '/images/cat_banner_laptops_1794926015514.jpg',
    '/images/anc_headphones_studio_1796822590636.jpg',
  ],
  huawei: [
    '/images/smartwatch_ultra_studio_1796822591377.jpg',
    '/images/flagship_phone_studio_1796822590299.jpg',
    '/images/pro_laptop_studio_1796822590428.jpg',
  ],
  honor: [
    '/images/flagship_phone_studio_1796822590299.jpg',
    '/images/cat_banner_phones_1794926015025.jpg',
    '/images/smartwatch_ultra_studio_1796822591377.jpg',
  ],
};

function scoreProductForBrandShowcase(product: Product): number {
  let score = 0;
  if (product.stock > 0) score += 10;
  if (product.isBestSeller) score += 5;
  if (product.isSpecialOffer) score += 4;
  if (product.isFeatured) score += 3;
  if (product.isNewArrival) score += 2;
  return score;
}

/**
 * Maps brands and live store products into structured horizontal banner items
 * featuring local or uploaded product photography clusters instead of external URLs.
 */
export function buildBrandShowcaseBanners(
  brands: Brand[],
  products: Product[],
  options: {
    featuredOnly?: boolean;
    limit?: number;
    visualsPerBrand?: number;
    lang?: Language;
  } = {}
): BrandShowcaseBannerItem[] {
  const {
    featuredOnly = false,
    limit,
    visualsPerBrand = 3,
    lang = 'en',
  } = options;

  const publishedProducts = products.filter((p) => p.isPublished !== false);
  const safeVisualCount = Math.max(1, Math.min(4, visualsPerBrand));

  // Build map of normalized brand name -> ranked matching products
  const productsByBrand = new Map<string, Product[]>();
  for (const product of publishedProducts) {
    const key = (product.brand || '').trim().toLowerCase();
    if (!key) continue;
    const list = productsByBrand.get(key) || [];
    list.push(product);
    productsByBrand.set(key, list);
  }

  for (const [key, list] of productsByBrand.entries()) {
    list.sort((a, b) => scoreProductForBrandShowcase(b) - scoreProductForBrandShowcase(a));
    productsByBrand.set(key, list);
  }

  let candidateBrands = featuredOnly
    ? [...brands].sort((a, b) => {
        const aMatches = (productsByBrand.get(a.name.trim().toLowerCase()) || []).length;
        const bMatches = (productsByBrand.get(b.name.trim().toLowerCase()) || []).length;
        const aFeatured = a.featured ? 1 : 0;
        const bFeatured = b.featured ? 1 : 0;
        if (bFeatured !== aFeatured) return bFeatured - aFeatured;
        if ((bMatches > 0 ? 1 : 0) !== (aMatches > 0 ? 1 : 0)) {
          return (bMatches > 0 ? 1 : 0) - (aMatches > 0 ? 1 : 0);
        }
        return (b.productCount || 0) - (a.productCount || 0);
      })
    : [...brands];

  if (typeof limit === 'number' && limit > 0) {
    candidateBrands = candidateBrands.slice(0, limit);
  }

  return candidateBrands.map((brand) => {
    const key = brand.name.trim().toLowerCase();
    const matchedProducts = productsByBrand.get(key) || [];
    const seenUrls = new Set<string>();
    const visuals: BrandShowcaseProductVisual[] = [];

    // 1. Pull local/uploaded product images from the live catalog first
    for (const prod of matchedProducts) {
      if (visuals.length >= safeVisualCount) break;
      const candidateImages = Array.isArray(prod.images) ? prod.images : [];
      for (const imgUrl of candidateImages) {
        if (!imgUrl || typeof imgUrl !== 'string') continue;
        const normalized = resolveFullResolutionImageUrl(imgUrl);
        if (!normalized || seenUrls.has(normalized)) continue;
        seenUrls.add(normalized);
        visuals.push({
          id: `${prod.id}-${visuals.length}`,
          title: lang === 'ar' && prod.nameAr ? prod.nameAr : prod.name,
          imageUrl: normalized,
        });
        break; // one representative visual per distinct product before reusing gallery shots
      }
    }

    // 2. If fewer than safeVisualCount distinct products exist, allow secondary images from matched products
    if (visuals.length < safeVisualCount) {
      for (const prod of matchedProducts) {
        if (visuals.length >= safeVisualCount) break;
        const candidateImages = Array.isArray(prod.images) ? prod.images : [];
        for (const imgUrl of candidateImages) {
          if (visuals.length >= safeVisualCount) break;
          if (!imgUrl || typeof imgUrl !== 'string') continue;
          const normalized = resolveFullResolutionImageUrl(imgUrl);
          if (!normalized || seenUrls.has(normalized)) continue;
          seenUrls.add(normalized);
          visuals.push({
            id: `${prod.id}-extra-${visuals.length}`,
            title: lang === 'ar' && prod.nameAr ? prod.nameAr : prod.name,
            imageUrl: normalized,
          });
        }
      }
    }

    // 3. Top up with curated local brand visuals & sanitized brand logo so external URLs never appear
    const fallbackPool = [
      ...(BRAND_SHOWCASE_FALLBACK_VISUALS[key] || []),
      brand.logo,
      DEFAULT_FULL_RES_FALLBACK_IMAGE,
      '/images/cat_banner_phones_1794926015025.jpg',
      '/images/cat_banner_power_gadgets_1794926015997.jpg',
    ]
      .map((u) => resolveFullResolutionImageUrl(u))
      .filter((u): u is string => Boolean(u));

    for (let i = 0; i < fallbackPool.length && visuals.length < safeVisualCount; i++) {
      const normalized = fallbackPool[i];
      if (seenUrls.has(normalized)) continue;
      seenUrls.add(normalized);
      visuals.push({
        id: `${brand.id}-fallback-${i}`,
        title: `${brand.name} Product`,
        imageUrl: normalized,
      });
    }

    const sanitizedBrand: Brand = {
      ...brand,
      logo: resolveFullResolutionImageUrl(brand.logo) || DEFAULT_FULL_RES_FALLBACK_IMAGE,
    };

    const itemCount =
      matchedProducts.length > 0
        ? Math.max(matchedProducts.length, brand.productCount || 0)
        : brand.productCount || 0;

    return {
      brand: sanitizedBrand,
      displayName: brand.name,
      itemCount,
      productVisuals: visuals,
      ariaLabel:
        lang === 'ar'
          ? `تصفح منتجات ${brand.name} (${itemCount} منتج)`
          : `Browse ${brand.name} products (${itemCount} items)`,
    };
  });
}

export interface BrandCardMotionVariantSet {
  card: {
    rest: { y: number; scale: number };
    hover: { y: number; scale: number; transition?: Record<string, unknown> };
    tap: { y: number; scale: number; transition?: Record<string, unknown> };
  };
  arrow: {
    rest: { x: number; scale: number };
    hover: { x: number; scale: number; transition?: Record<string, unknown> };
    tap: { x: number; scale: number; transition?: Record<string, unknown> };
  };
  getSlotVariants: (slotIndex: number) => {
    rest: { y: number; scale: number; rotate: number };
    hover: {
      y: number;
      scale: number;
      rotate: number;
      transition?: Record<string, unknown>;
    };
    tap: { y: number; scale: number; rotate: number; transition?: Record<string, unknown> };
  };
}

export const BRAND_SHOWCASE_SPRING = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 24,
  mass: 0.7,
};

export const BRAND_SHOWCASE_TAP_SPRING = {
  type: 'spring' as const,
  stiffness: 480,
  damping: 30,
};

/**
 * Generates coordinated Framer Motion spring variants for brand showcase cards,
 * navigation arrows (LTR/RTL aware), and staggered product thumbnail slots.
 * Honors prefers-reduced-motion cleanly.
 */
export function buildBrandCardMotionVariants(options: {
  lang?: Language;
  reducedMotion?: boolean;
  enableSpringHover?: boolean;
} = {}): BrandCardMotionVariantSet {
  const { lang = 'en', reducedMotion = false, enableSpringHover = true } = options;

  if (reducedMotion || !enableSpringHover) {
    return {
      card: {
        rest: { y: 0, scale: 1 },
        hover: { y: 0, scale: 1 },
        tap: { y: 0, scale: 1 },
      },
      arrow: {
        rest: { x: 0, scale: 1 },
        hover: { x: 0, scale: 1 },
        tap: { x: 0, scale: 1 },
      },
      getSlotVariants: () => ({
        rest: { y: 0, scale: 1, rotate: 0 },
        hover: { y: 0, scale: 1, rotate: 0 },
        tap: { y: 0, scale: 1, rotate: 0 },
      }),
    };
  }

  const arrowShift = lang === 'ar' ? -7 : 7;
  const tapArrowShift = lang === 'ar' ? -4 : 4;

  return {
    card: {
      rest: { y: 0, scale: 1 },
      hover: {
        y: -4,
        scale: 1.012,
        transition: BRAND_SHOWCASE_SPRING,
      },
      tap: {
        y: -1,
        scale: 0.992,
        transition: BRAND_SHOWCASE_TAP_SPRING,
      },
    },
    arrow: {
      rest: { x: 0, scale: 1 },
      hover: {
        x: arrowShift,
        scale: 1.08,
        transition: {
          type: 'spring',
          stiffness: 420,
          damping: 22,
          mass: 0.65,
        },
      },
      tap: {
        x: tapArrowShift,
        scale: 0.96,
        transition: BRAND_SHOWCASE_TAP_SPRING,
      },
    },
    getSlotVariants: (slotIndex: number) => {
      const safeIndex = Math.max(0, Math.floor(slotIndex));
      const isCenterSlot = safeIndex === 1;
      const hoverY = isCenterSlot ? -7 : -5;
      const hoverScale = isCenterSlot ? 1.06 : 1.04;
      const hoverRotate = safeIndex === 0 ? -1.5 : safeIndex === 2 ? 1.5 : 0;

      return {
        rest: { y: 0, scale: 1, rotate: 0 },
        hover: {
          y: hoverY,
          scale: hoverScale,
          rotate: hoverRotate,
          transition: {
            ...BRAND_SHOWCASE_SPRING,
            delay: Number((safeIndex * 0.025).toFixed(3)),
          },
        },
        tap: {
          y: -1,
          scale: 0.985,
          rotate: 0,
          transition: BRAND_SHOWCASE_TAP_SPRING,
        },
      };
    },
  };
}

export interface BrandsEmptyStateCopy {
  title: string;
  description: string;
  browseProductsLabel: string;
  showClearSearch: boolean;
  clearSearchLabel: string;
}

/**
 * Generates localized friendly empty-state copy and CTA labels for BrandsPage,
 * handling both an empty brands catalog and a search query with zero matches.
 */
export function buildBrandsEmptyStateCopy(options: {
  lang?: Language;
  searchQuery?: string;
  totalBrandsCount: number;
}): BrandsEmptyStateCopy {
  const { lang = 'en', searchQuery = '', totalBrandsCount } = options;
  const trimmedQuery = searchQuery.trim();
  const hasActiveSearch = totalBrandsCount > 0 && trimmedQuery.length > 0;

  if (lang === 'ar') {
    return {
      title: hasActiveSearch
        ? 'لم يتم العثور على ماركات مطابقة'
        : 'لا توجد ماركات متاحة حالياً',
      description: hasActiveSearch
        ? `لا توجد ماركات تطابق بحثك "${trimmedQuery}". يمكنك مسح البحث أو تصفح جميع المنتجات المتوفرة في المتجر.`
        : 'لا تتوفر أي ماركات لعرضها في الوقت الحالي. يمكنك استكشاف كافة المنتجات الإلكترونية المتاحة في متجرنا.',
      browseProductsLabel: 'تصفح جميع المنتجات',
      showClearSearch: hasActiveSearch,
      clearSearchLabel: 'عرض كل الماركات',
    };
  }

  return {
    title: hasActiveSearch ? 'No Matching Brands Found' : 'No Brands Currently Available',
    description: hasActiveSearch
      ? `We couldn't find any brand matching "${trimmedQuery}". Clear your search or explore our full electronics catalog instead.`
      : 'There are no brands available to display right now. Browse our complete collection of authentic tech products in store.',
    browseProductsLabel: 'Browse All Products',
    showClearSearch: hasActiveSearch,
    clearSearchLabel: 'Show All Brands',
  };
}
