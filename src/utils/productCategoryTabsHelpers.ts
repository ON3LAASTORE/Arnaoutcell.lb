import { Category, Language, Product } from '../types';
import { filterProductsByCategorySlug } from './globalSearchHelpers';
import { normalizeSearchTerm } from './searchSuggestions';

export interface InventoryCategoryTab {
  id: string;
  slug: string | null;
  labelEn: string;
  labelAr: string;
  count: number;
}

const FALLBACK_ARABIC_CATEGORY_LABELS: Record<string, string> = {
  audio: 'الصوتيات والسماعات',
  'charging-power': 'الشحن والطاقة',
  'holders-mounts': 'الحوامل وقواعد التثبيت',
  'screen-protectors': 'حماية الشاشة',
  accessories: 'الإكسسوارات',
};

export function toCategoryTabSlug(value: string): string {
  return normalizeSearchTerm(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function findMatchingCatalogCategory(
  rawCategory: string,
  categories: readonly Category[]
): Category | undefined {
  const normRaw = normalizeSearchTerm(rawCategory);
  const slugRaw = toCategoryTabSlug(rawCategory);
  if (!normRaw && !slugRaw) return undefined;

  return categories.find((cat) => {
    const catNameNorm = normalizeSearchTerm(cat.name);
    const catSlugNorm = normalizeSearchTerm(cat.slug);
    return (
      catNameNorm === normRaw ||
      catSlugNorm === normRaw ||
      toCategoryTabSlug(cat.name) === slugRaw ||
      toCategoryTabSlug(cat.slug) === slugRaw
    );
  });
}

function formatFallbackArabicLabel(slug: string, rawName: string): string {
  return FALLBACK_ARABIC_CATEGORY_LABELS[slug] || rawName;
}

/**
 * Builds the ordered list of horizontal category filter tabs for the current published inventory.
 * Always includes an "All" tab first, followed by categories that have published products
 * (and preserves `selectedCategorySlug` if externally active even with 0 matching items).
 */
export function buildInventoryCategoryTabs(
  products: readonly Product[],
  categories: readonly Category[],
  selectedCategorySlug: string | null = null
): InventoryCategoryTab[] {
  const publishedProducts = products.filter((p) => p && p.isPublished !== false);

  const canonicalCategoryBySlug = new Map<string, Category>();
  const orderedCategories = [...categories].sort((a, b) => {
    const orderA =
      typeof a.displayOrder === 'number' && Number.isFinite(a.displayOrder) ? a.displayOrder : 999;
    const orderB =
      typeof b.displayOrder === 'number' && Number.isFinite(b.displayOrder) ? b.displayOrder : 999;
    if (orderA !== orderB) return orderA - orderB;
    return a.name.localeCompare(b.name);
  });

  for (const cat of orderedCategories) {
    if (!cat?.slug) continue;
    const slugKey = toCategoryTabSlug(cat.slug);
    if (slugKey && !canonicalCategoryBySlug.has(slugKey)) {
      canonicalCategoryBySlug.set(slugKey, cat);
    }
  }

  const discoveredExtraBySlug = new Map<
    string,
    { slug: string; nameEn: string; nameAr: string }
  >();

  for (const prod of publishedProducts) {
    const rawCategory = (prod.category || '').trim();
    if (!rawCategory) continue;

    const matchedCatalog = findMatchingCatalogCategory(rawCategory, orderedCategories);
    if (matchedCatalog) continue;

    const fallbackSlug = toCategoryTabSlug(rawCategory);
    if (!fallbackSlug || canonicalCategoryBySlug.has(fallbackSlug)) continue;

    if (!discoveredExtraBySlug.has(fallbackSlug)) {
      discoveredExtraBySlug.set(fallbackSlug, {
        slug: fallbackSlug,
        nameEn: rawCategory,
        nameAr: formatFallbackArabicLabel(fallbackSlug, rawCategory),
      });
    }
  }

  const tabs: InventoryCategoryTab[] = [
    {
      id: 'all',
      slug: null,
      labelEn: 'All',
      labelAr: 'الكل',
      count: publishedProducts.length,
    },
  ];

  const normalizedSelectedSlug = selectedCategorySlug ? toCategoryTabSlug(selectedCategorySlug) : null;
  const addedSlugs = new Set<string>();

  for (const cat of orderedCategories) {
    const catSlug = toCategoryTabSlug(cat.slug);
    if (!catSlug || addedSlugs.has(catSlug)) continue;

    const matchingCount = filterProductsByCategorySlug(
      publishedProducts,
      orderedCategories,
      cat.slug
    ).length;

    const isSelected = normalizedSelectedSlug === catSlug;
    if (matchingCount > 0 || isSelected) {
      addedSlugs.add(catSlug);
      tabs.push({
        id: cat.id || `cat-${catSlug}`,
        slug: cat.slug,
        labelEn: cat.name,
        labelAr: cat.nameAr || cat.name,
        count: matchingCount,
      });
    }
  }

  const extraEntries = Array.from(discoveredExtraBySlug.values()).sort((a, b) =>
    a.nameEn.localeCompare(b.nameEn)
  );

  for (const extra of extraEntries) {
    if (addedSlugs.has(extra.slug)) continue;
    const matchingCount = filterProductsByCategorySlug(
      publishedProducts,
      orderedCategories,
      extra.slug
    ).length;
    const isSelected = normalizedSelectedSlug === extra.slug;
    if (matchingCount > 0 || isSelected) {
      addedSlugs.add(extra.slug);
      tabs.push({
        id: `cat-${extra.slug}`,
        slug: extra.slug,
        labelEn: extra.nameEn,
        labelAr: extra.nameAr,
        count: matchingCount,
      });
    }
  }

  if (normalizedSelectedSlug && !addedSlugs.has(normalizedSelectedSlug)) {
    const fallbackName = normalizedSelectedSlug
      .split('-')
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
    tabs.push({
      id: `cat-${normalizedSelectedSlug}`,
      slug: selectedCategorySlug,
      labelEn: fallbackName || selectedCategorySlug || 'Category',
      labelAr: formatFallbackArabicLabel(normalizedSelectedSlug, fallbackName || 'القسم'),
      count: 0,
    });
  }

  return tabs;
}

/**
 * Resolves the localized display label for an active category slug, including categories
 * derived directly from inventory items outside the canonical category list.
 */
export function resolveActiveCategoryTabLabel(
  tabs: readonly InventoryCategoryTab[],
  selectedCategorySlug: string | null,
  lang: Language
): string | null {
  if (!selectedCategorySlug) return null;
  const targetNorm = toCategoryTabSlug(selectedCategorySlug);
  const match = tabs.find(
    (tab) => tab.slug !== null && toCategoryTabSlug(tab.slug) === targetNorm
  );
  if (!match) return null;
  return lang === 'ar' ? match.labelAr || match.labelEn : match.labelEn;
}

/**
 * Computes the next tab index for roving keyboard navigation inside a horizontal tablist.
 */
export function getNextCategoryTabIndex(
  currentIndex: number,
  key: string,
  total: number,
  isRtl = false
): number | null {
  if (total <= 0) return null;

  if (key === 'Home') return 0;
  if (key === 'End') return total - 1;

  const moveForwardKey = isRtl ? 'ArrowLeft' : 'ArrowRight';
  const moveBackwardKey = isRtl ? 'ArrowRight' : 'ArrowLeft';

  if (key === moveForwardKey) {
    return (currentIndex + 1) % total;
  }
  if (key === moveBackwardKey) {
    return (currentIndex - 1 + total) % total;
  }
  return null;
}
