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
