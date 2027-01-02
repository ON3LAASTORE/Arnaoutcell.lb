export const FILTER_COUNT_PULSE_DURATION_MS = 560;

/**
 * Builds a deterministic signature for the currently filtered & sorted product results.
 * Used to detect when filter results actually change after initial mount.
 */
export function buildFilteredResultsSignature(
  products: ReadonlyArray<{ id: string }>
): string {
  if (!Array.isArray(products) || products.length === 0) {
    return '0:';
  }
  const ids = products.map((item) => item.id).join(',');
  return `${products.length}:${ids}`;
}

/**
 * Returns true only when filter results transition from a previously recorded
 * signature to a new signature (suppressing spurious pulse on initial mount).
 */
export function shouldPulseFilterCountBadge(
  previousSignature: string | null,
  nextSignature: string
): boolean {
  if (previousSignature === null) {
    return false;
  }
  return previousSignature !== nextSignature;
}

/**
 * Formats the localized label inside the filtered product count badge.
 */
export function formatFilteredProductCountLabel(
  count: number,
  lang: 'en' | 'ar'
): string {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.round(count)) : 0;
  const formattedCount = safeCount.toLocaleString('en-US');
  if (lang === 'ar') {
    return `${formattedCount} منتج`;
  }
  return safeCount === 1 ? '1 product' : `${formattedCount} products`;
}

export interface CatalogActiveFilterState {
  selectedCategorySlug: string | null | undefined;
  selectedBrandName: string | null | undefined;
  searchQuery: string | null | undefined;
  productCollectionPreset: string | null | undefined;
  hasCustomPriceRange: boolean;
  selectedBudgetTiers: ReadonlyArray<string> | null | undefined;
  onlyInStock: boolean;
  onlyOffers: boolean;
}

/**
 * Counts how many distinct catalog filters are currently active.
 * Matches ProductsPage's `hasActiveFilters` logic (each selected budget tier counts individually).
 */
export function countActiveCatalogFilters(state: CatalogActiveFilterState): number {
  let count = 0;
  if (typeof state.selectedCategorySlug === 'string' && state.selectedCategorySlug.trim().length > 0) {
    count += 1;
  }
  if (typeof state.selectedBrandName === 'string' && state.selectedBrandName.trim().length > 0) {
    count += 1;
  }
  if (typeof state.searchQuery === 'string' && state.searchQuery.trim().length > 0) {
    count += 1;
  }
  if (
    typeof state.productCollectionPreset === 'string' &&
    state.productCollectionPreset.trim().length > 0 &&
    state.productCollectionPreset.trim() !== 'all'
  ) {
    count += 1;
  }
  if (state.hasCustomPriceRange) {
    count += 1;
  }
  if (Array.isArray(state.selectedBudgetTiers)) {
    count += state.selectedBudgetTiers.filter((t) => typeof t === 'string' && t.trim().length > 0).length;
  }
  if (state.onlyInStock) {
    count += 1;
  }
  if (state.onlyOffers) {
    count += 1;
  }
  return count;
}

/**
 * Formats the localized label for the active filter count badge.
 */
export function formatActiveFilterCountBadgeLabel(
  activeCount: number,
  lang: 'en' | 'ar'
): string {
  const safeCount = Number.isFinite(activeCount) ? Math.max(0, Math.round(activeCount)) : 0;
  if (lang === 'ar') {
    return safeCount === 1 ? 'تصفية واحدة نشطة' : `${safeCount} تصفيات نشطة`;
  }
  return safeCount === 1 ? '1 active filter' : `${safeCount} active filters`;
}

/**
 * Formats the localized label for the one-click Reset / Clear All Filters pill button.
 */
export function formatResetAllFiltersLabel(
  activeCount: number,
  lang: 'en' | 'ar'
): string {
  const safeCount = Number.isFinite(activeCount) ? Math.max(0, Math.round(activeCount)) : 0;
  if (lang === 'ar') {
    return safeCount > 0 ? `إعادة ضبط (${safeCount})` : 'إعادة ضبط الكل';
  }
  return safeCount > 0 ? `Reset all (${safeCount})` : 'Reset all';
}

