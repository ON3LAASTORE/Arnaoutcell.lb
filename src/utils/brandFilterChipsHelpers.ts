import type { Brand, Category, Language, Product } from '../types';
import { filterProductsByCategorySlug } from './globalSearchHelpers';
import { normalizeSearchTerm } from './searchSuggestions';

export interface BrandFilterChip {
  id: string;
  slug: string;
  brandName: string | null;
  labelEn: string;
  labelAr: string;
  count: number;
}

export interface BuildBrandChipsOptions {
  categories?: readonly Category[];
  selectedCategorySlug?: string | null;
  selectedBrandName?: string | null;
}

export function toBrandChipSlug(brandName: string): string {
  const cleaned = normalizeSearchTerm(brandName)
    .replace(/[^a-z0-9\u0600-\u06ff]+/gi, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'brand';
}

export function isBrandChipActive(
  chipBrandName: string | null,
  selectedBrandName: string | null
): boolean {
  const normSelected = (selectedBrandName || '').trim().toLowerCase();
  if (chipBrandName === null) {
    return !normSelected;
  }
  return normSelected === chipBrandName.trim().toLowerCase();
}

export function resolveNextBrandFilterSelection(
  currentBrandName: string | null,
  clickedBrandName: string | null
): string | null {
  if (!clickedBrandName || !clickedBrandName.trim()) {
    return null;
  }
  const currentNorm = (currentBrandName || '').trim().toLowerCase();
  const clickedNorm = clickedBrandName.trim().toLowerCase();
  if (currentNorm && currentNorm === clickedNorm) {
    return null;
  }
  return clickedBrandName.trim();
}

/**
 * Builds ordered one-tap brand filter chips derived from published inventory.
 * When a category slug is active, counts reflect published products within that category,
 * ordered by inventory count descending and canonical catalog order.
 */
export function buildInventoryBrandChips(
  products: readonly Product[],
  brands: readonly Brand[],
  options: BuildBrandChipsOptions = {}
): BrandFilterChip[] {
  const published = Array.isArray(products)
    ? products.filter((p) => p && p.isPublished !== false)
    : [];

  const { categories = [], selectedCategorySlug = null, selectedBrandName = null } = options;

  const scopedProducts = selectedCategorySlug
    ? filterProductsByCategorySlug(published, [...categories], selectedCategorySlug)
    : published;

  const canonicalBrandByKey = new Map<string, { name: string; order: number }>();
  if (Array.isArray(brands)) {
    brands.forEach((b, idx) => {
      const name = (b?.name || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (!canonicalBrandByKey.has(key)) {
        canonicalBrandByKey.set(key, { name, order: idx });
      }
    });
  }

  const countByKey = new Map<string, { displayName: string; count: number; catalogOrder: number }>();

  for (const prod of scopedProducts) {
    const rawBrand = (prod.brand || '').trim();
    if (!rawBrand) continue;
    const key = rawBrand.toLowerCase();
    const canonical = canonicalBrandByKey.get(key);
    const existing = countByKey.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      countByKey.set(key, {
        displayName: canonical ? canonical.name : rawBrand,
        count: 1,
        catalogOrder: canonical ? canonical.order : 9999,
      });
    }
  }

  const normalizedSelected = (selectedBrandName || '').trim();
  if (normalizedSelected) {
    const selectedKey = normalizedSelected.toLowerCase();
    if (!countByKey.has(selectedKey)) {
      const canonical = canonicalBrandByKey.get(selectedKey);
      countByKey.set(selectedKey, {
        displayName: canonical ? canonical.name : normalizedSelected,
        count: 0,
        catalogOrder: canonical ? canonical.order : 9999,
      });
    }
  }

  const sortedBrandEntries = Array.from(countByKey.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (a.catalogOrder !== b.catalogOrder) return a.catalogOrder - b.catalogOrder;
    return a.displayName.localeCompare(b.displayName);
  });

  const chips: BrandFilterChip[] = [
    {
      id: 'all',
      slug: 'all',
      brandName: null,
      labelEn: 'All Brands',
      labelAr: 'كافة الماركات',
      count: scopedProducts.length,
    },
  ];

  const seenSlugs = new Set<string>(['all']);
  for (const entry of sortedBrandEntries) {
    let slug = toBrandChipSlug(entry.displayName);
    if (seenSlugs.has(slug)) {
      slug = `${slug}-${seenSlugs.size}`;
    }
    seenSlugs.add(slug);

    chips.push({
      id: `brand-${slug}`,
      slug,
      brandName: entry.displayName,
      labelEn: entry.displayName,
      labelAr: entry.displayName,
      count: entry.count,
    });
  }

  return chips;
}

export function formatCatalogPageTitle({
  resolvedCategoryTitle,
  selectedBrandName,
  searchQuery,
  activeScopeLabel,
  lang,
}: {
  resolvedCategoryTitle: string | null;
  selectedBrandName: string | null;
  searchQuery: string;
  activeScopeLabel: string | null;
  lang: Language;
}): string {
  const trimmedQuery = searchQuery.trim();
  if (resolvedCategoryTitle && selectedBrandName && trimmedQuery) {
    return `${resolvedCategoryTitle} · ${selectedBrandName} — "${trimmedQuery}"`;
  }
  if (resolvedCategoryTitle && selectedBrandName) {
    return `${resolvedCategoryTitle} · ${selectedBrandName}`;
  }
  if (resolvedCategoryTitle && trimmedQuery) {
    return `${resolvedCategoryTitle} — "${trimmedQuery}"`;
  }
  if (resolvedCategoryTitle) {
    return resolvedCategoryTitle;
  }
  if (selectedBrandName && trimmedQuery) {
    return `${selectedBrandName} — "${trimmedQuery}"`;
  }
  if (selectedBrandName) {
    return lang === 'ar' ? `منتجات ${selectedBrandName}` : `${selectedBrandName} Tech Catalog`;
  }
  if (trimmedQuery) {
    return activeScopeLabel
      ? `${activeScopeLabel}: "${trimmedQuery}"`
      : `${lang === 'ar' ? 'نتائج البحث عن:' : 'Search Results for:'} "${trimmedQuery}"`;
  }
  return lang === 'ar' ? 'كافة المنتجات والإلكترونيات' : 'All Products & Electronics';
}
