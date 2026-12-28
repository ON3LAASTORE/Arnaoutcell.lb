import { Language, Product, ProductSpec } from '../types';
import { getProductColorNames } from './colorVariantHelpers';
import { computeProductPricingMetrics, ProductPricingMetrics } from './productCardHelpers';

export const ALL_SPECS_GROUP_KEY = '__all__';

export interface NormalizedSpecRow {
  id: string;
  group: string;
  label: string;
  value: string;
}

export interface QuickSpecsViewModel {
  displayTitle: string;
  brandLabel: string;
  sku: string;
  barcode: string | null;
  categoryLabel: string;
  pricing: ProductPricingMetrics;
  ratingDecimal: string;
  reviewCount: number;
  inStock: boolean;
  isLowStock: boolean;
  stockCount: number;
  stockLabel: string;
  warrantyMonths: number;
  warrantyLabel: string;
  summarySnippet: string | null;
  technicalSpecs: NormalizedSpecRow[];
  coreMetaSpecs: NormalizedSpecRow[];
  groups: string[];
  showGroupTabs: boolean;
  colorNames: string[];
  variantLabels: string[];
  hasTechnicalSpecs: boolean;
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ');
}

function resolveDefaultGroupLabel(lang: Language): string {
  return lang === 'ar' ? 'عام' : 'General';
}

function buildSummarySnippet(rawText: string | undefined, maxLength = 220): string | null {
  if (!rawText || typeof rawText !== 'string') return null;
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  if (cleaned.length <= maxLength) return cleaned;
  const sliced = cleaned.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(' ');
  const cutoff = lastSpace > maxLength * 0.6 ? lastSpace : maxLength;
  return `${sliced.slice(0, cutoff).trimEnd()}…`;
}

/**
 * Normalizes raw product specifications into trimmed, non-empty rows with a stable group name.
 */
export function normalizeProductSpecs(
  specifications: readonly ProductSpec[] | undefined,
  lang: Language
): NormalizedSpecRow[] {
  if (!Array.isArray(specifications)) return [];
  const defaultGroup = resolveDefaultGroupLabel(lang);
  const rows: NormalizedSpecRow[] = [];

  specifications.forEach((spec, idx) => {
    const label = typeof spec?.label === 'string' ? spec.label.trim() : '';
    const value = typeof spec?.value === 'string' ? spec.value.trim() : '';
    if (!label || !value) return;
    const rawGroup = typeof spec?.group === 'string' ? spec.group.trim() : '';
    rows.push({
      id: `spec-${idx}-${normalizeKey(label).replace(/\s+/g, '-') || 'row'}`,
      group: rawGroup || defaultGroup,
      label,
      value,
    });
  });

  return rows;
}

/**
 * Extracts distinct specification group names preserving encounter order.
 */
export function extractSpecGroups(specs: readonly NormalizedSpecRow[]): string[] {
  const seen = new Set<string>();
  const groups: string[] = [];
  for (const spec of specs) {
    const key = spec.group.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    groups.push(spec.group);
  }
  return groups;
}

/**
 * Filters specification rows by group key (`__all__` returns all rows).
 */
export function filterSpecsByGroup(
  specs: readonly NormalizedSpecRow[],
  selectedGroup: string
): NormalizedSpecRow[] {
  if (!selectedGroup || selectedGroup === ALL_SPECS_GROUP_KEY) {
    return [...specs];
  }
  const target = selectedGroup.trim().toLowerCase();
  return specs.filter((spec) => spec.group.trim().toLowerCase() === target);
}

/**
 * Builds the complete, deterministic view model for the Quick Specifications Modal,
 * gracefully handling missing technical specs by providing deduplicated core metadata rows.
 */
export function buildQuickSpecsViewModel(
  product: Product,
  lang: Language
): QuickSpecsViewModel {
  const isAr = lang === 'ar';
  const displayTitle = isAr ? product.nameAr || product.name : product.name;
  const brandLabel = (product.brand || '').trim() || 'ON ALAA STORE';
  const sku = (product.sku || product.id || '').trim();
  const barcode =
    typeof product.barcode === 'string' && product.barcode.trim().length > 0
      ? product.barcode.trim()
      : null;

  const categoryParts = [product.category, product.subcategory]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .map((part) => part.trim());
  const categoryLabel = categoryParts.join(' · ') || (isAr ? 'إلكترونيات' : 'Electronics');

  const pricing = computeProductPricingMetrics(product);
  const rawRating =
    typeof product.rating === 'number' && Number.isFinite(product.rating) ? product.rating : 5;
  const stockCount = typeof product.stock === 'number' && Number.isFinite(product.stock) ? product.stock : 0;
  const lowThreshold = typeof product.lowStockThreshold === 'number' ? product.lowStockThreshold : 3;
  const inStock = stockCount > 0;
  const isLowStock = inStock && stockCount <= lowThreshold;

  const stockLabel = !inStock
    ? isAr
      ? 'نفدت الكمية'
      : 'Out of Stock'
    : isLowStock
    ? isAr
      ? `متوفر (${stockCount} قطع فقط)`
      : `Low Stock (${stockCount} left)`
    : isAr
    ? 'متوفر للشحن السريع'
    : 'In Stock · Express Ready';

  const warrantyMonths =
    typeof product.warrantyMonths === 'number' && Number.isFinite(product.warrantyMonths) && product.warrantyMonths > 0
      ? Math.round(product.warrantyMonths)
      : 0;

  const warrantyLabel =
    warrantyMonths > 0
      ? isAr
        ? `كفالة ${warrantyMonths} شهراً`
        : `${warrantyMonths}-Month Warranty`
      : isAr
      ? 'ضمان أصالة المتجر'
      : 'Store Authenticity Guarantee';

  const technicalSpecs = normalizeProductSpecs(product.specifications, lang);
  const groups = extractSpecGroups(technicalSpecs);
  const colorNames = getProductColorNames(product);
  const variantLabels = Array.isArray(product.variants)
    ? product.variants
        .map((v) => (typeof v?.name === 'string' ? v.name.trim() : ''))
        .filter((name, idx, arr) => name.length > 0 && arr.indexOf(name) === idx)
    : [];

  const existingLabels = new Set(technicalSpecs.map((s) => normalizeKey(s.label)));
  const coreMetaSpecs: NormalizedSpecRow[] = [];

  const pushMeta = (id: string, labelEn: string, labelAr: string, value: string | null) => {
    if (!value) return;
    const label = isAr ? labelAr : labelEn;
    if (existingLabels.has(normalizeKey(labelEn)) || existingLabels.has(normalizeKey(labelAr))) {
      return;
    }
    coreMetaSpecs.push({
      id: `meta-${id}`,
      group: isAr ? 'معلومات المنتج' : 'Product Info',
      label,
      value,
    });
  };

  pushMeta('brand', 'Brand', 'العلامة التجارية', brandLabel);
  pushMeta('category', 'Category', 'الفئة', categoryLabel);
  pushMeta('sku', 'Model / SKU', 'رمز المنتج / SKU', sku || null);
  pushMeta('barcode', 'Barcode', 'الباركود', barcode);
  pushMeta('warranty', 'Warranty', 'الكفالة', warrantyLabel);
  if (colorNames.length > 0) {
    pushMeta('colors', 'Colors', 'الألوان المتوفرة', colorNames.join(', '));
  }
  if (variantLabels.length > 0) {
    pushMeta('variants', 'Options', 'الخيارات المتوفرة', variantLabels.join(', '));
  }

  const rawDesc = isAr
    ? product.descriptionAr || product.description
    : product.description || product.descriptionAr;

  return {
    displayTitle,
    brandLabel,
    sku,
    barcode,
    categoryLabel,
    pricing,
    ratingDecimal: rawRating.toFixed(1),
    reviewCount: typeof product.reviewCount === 'number' ? product.reviewCount : 0,
    inStock,
    isLowStock,
    stockCount,
    stockLabel,
    warrantyMonths,
    warrantyLabel,
    summarySnippet: buildSummarySnippet(rawDesc, 210),
    technicalSpecs,
    coreMetaSpecs,
    groups,
    showGroupTabs: groups.length >= 2,
    colorNames,
    variantLabels,
    hasTechnicalSpecs: technicalSpecs.length > 0,
  };
}
