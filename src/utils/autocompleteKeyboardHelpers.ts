export type AutocompleteNavKey = 'ArrowDown' | 'ArrowUp' | 'Home' | 'End';

export type AutocompleteOptionSection = 'category' | 'brand' | 'product' | null;

/**
 * Computes the next highlighted option index for combobox keyboard navigation.
 * Supports wrap-around ArrowDown/ArrowUp as well as Home/End jumps.
 */
export function getNextAutocompleteIndex(
  currentIndex: number,
  totalItems: number,
  key: AutocompleteNavKey
): number {
  if (!Number.isInteger(totalItems) || totalItems <= 0) {
    return -1;
  }
  if (key === 'Home') {
    return 0;
  }
  if (key === 'End') {
    return totalItems - 1;
  }
  if (key === 'ArrowDown') {
    if (!Number.isInteger(currentIndex) || currentIndex < 0 || currentIndex >= totalItems) {
      return 0;
    }
    return (currentIndex + 1) % totalItems;
  }
  // ArrowUp
  if (!Number.isInteger(currentIndex) || currentIndex <= 0 || currentIndex >= totalItems) {
    return totalItems - 1;
  }
  return currentIndex - 1;
}

/**
 * Builds a stable DOM element ID for an autocomplete option so `aria-activedescendant`
 * accurately tracks keyboard navigation.
 */
export function buildAutocompleteOptionId(
  listboxId: string,
  index: number
): string | undefined {
  const cleanId = (listboxId || '').trim();
  if (!cleanId || !Number.isInteger(index) || index < 0) {
    return undefined;
  }
  return `${cleanId}-option-${index}`;
}

/**
 * Resolves which result section (`category`, `brand`, or `product`) owns a given global index.
 */
export function resolveActiveOptionSection(
  index: number,
  categoryCount: number,
  brandCount: number,
  productCount: number
): AutocompleteOptionSection {
  if (!Number.isInteger(index) || index < 0) return null;
  const safeCats = Math.max(0, categoryCount);
  const safeBrands = Math.max(0, brandCount);
  const safeProducts = Math.max(0, productCount);
  if (index < safeCats) return 'category';
  if (index < safeCats + safeBrands) return 'brand';
  if (index < safeCats + safeBrands + safeProducts) return 'product';
  return null;
}

/**
 * Returns whether the footer keyboard navigation hint strip should be displayed.
 */
export function shouldShowAutocompleteKeyboardHint(
  isOpen: boolean,
  hasQuery: boolean,
  totalItems: number
): boolean {
  return Boolean(isOpen && hasQuery && totalItems > 0);
}
