import type { Product } from '../types';

export type BundleCategory = 'all' | 'phones' | 'macbooks';

export type BundleHeroImageKey =
  | 'iphone_pack'
  | 'macbook_pack'
  | 'galaxy_pack'
  | 'macbook_air_pack';

export interface BundleDefinition {
  id: string;
  category: Exclude<BundleCategory, 'all'>;
  titleEn: string;
  titleAr: string;
  subtitleEn: string;
  subtitleAr: string;
  baseProductId: string;
  accessoryProductIds: readonly string[];
  maxAccessoryDiscountPct: number;
  heroImageKey: BundleHeroImageKey;
  customHeroImageUrl?: string;
  enabled?: boolean;
}

export interface ResolvedBundle {
  definition: BundleDefinition;
  baseProduct: Product;
  accessories: Product[];
}

export interface BundlePricingLine {
  product: Product;
  regularPrice: number;
  discountedPrice: number;
  savings: number;
}

export interface BundlePricingSummary {
  devicePrice: number;
  selectedCount: number;
  totalAccessoryCount: number;
  accessoryDiscountPct: number;
  nextTierHintEn: string | null;
  nextTierHintAr: string | null;
  accessoriesRetailTotal: number;
  accessoriesDiscountedTotal: number;
  regularTotal: number;
  bundleTotal: number;
  savings: number;
  selectedLines: BundlePricingLine[];
}

export const CURATED_BUNDLES: readonly BundleDefinition[] = [
  {
    id: 'bundle-iphone16pm-everyday',
    category: 'phones',
    titleEn: 'iPhone 16 Pro Max Power & Glass Pack',
    titleAr: 'باقة آيفون 16 برو ماكس للطاقة والحماية',
    subtitleEn: 'MagSafe power, 65W GaN charging, and 9H curved tempered glass',
    subtitleAr: 'باور بانك ماغ سيف وشاحن 65W وحماية شاشة 9H منحنية',
    baseProductId: 'prod-iphone16promax',
    accessoryProductIds: ['prod-baseusmagsafepb', 'prod-foneng-gan65w', 'prod-lito-dplus'],
    maxAccessoryDiscountPct: 25,
    heroImageKey: 'iphone_pack',
  },
  {
    id: 'bundle-macbookpro16-studio',
    category: 'macbooks',
    titleEn: 'MacBook Pro 16" M4 Studio Desk Pack',
    titleAr: 'باقة ماك بوك برو 16 إنش للاستوديو والمكتب',
    subtitleEn: '140W GaNPrime power bank, 100W desktop hub charger, and wireless mechanical keyboard',
    subtitleAr: 'باور بانك 140W وشاحن مكتبي 100W وكيبورد ميكانيكي لاسلكي',
    baseProductId: 'prod-macbookprom4',
    accessoryProductIds: ['prod-anker737', 'prod-ugreengan100w', 'prod-porodogamingkb'],
    maxAccessoryDiscountPct: 20,
    heroImageKey: 'macbook_pack',
  },
  {
    id: 'bundle-s25ultra-commuter',
    category: 'phones',
    titleEn: 'Galaxy S25 Ultra Audio & Drive Pack',
    titleAr: 'باقة جالاكسي S25 ألترا للصوت والتنقل',
    subtitleEn: 'Transparent TWS earbuds, magnetic car mount, and 65W fast charger',
    subtitleAr: 'سماعات لاسلكية شفافة وحامل سيارة مغناطيسي وشاحن سريع 65W',
    baseProductId: 'prod-s25ultra',
    accessoryProductIds: ['prod-acefast-t8', 'prod-yesido-c100', 'prod-foneng-gan65w'],
    maxAccessoryDiscountPct: 20,
    heroImageKey: 'galaxy_pack',
  },
  {
    id: 'bundle-macbookair15-focus',
    category: 'macbooks',
    titleEn: 'MacBook Air 15" M4 Quiet Work Pack',
    titleAr: 'باقة ماك بوك إير 15 إنش للعمل الهادئ',
    subtitleEn: 'Industry-leading ANC over-ear headphones and 100W 4-port GaN charger',
    subtitleAr: 'سماعات عزل ضوضاء احترافية وشاحن 100W بأربعة منافذ',
    baseProductId: 'prod-macbookair15m4',
    accessoryProductIds: ['prod-sonywh1000xm5', 'prod-ugreengan100w'],
    maxAccessoryDiscountPct: 15,
    heroImageKey: 'macbook_air_pack',
  },
] as const;

function roundCurrency(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount * 100) / 100;
}

/**
 * Formats a USD figure without trailing `.00` for whole dollars while keeping cents exact.
 */
export function formatUsdPrice(amount: number): string {
  const safe = roundCurrency(amount);
  return Number.isInteger(safe)
    ? `$${safe.toLocaleString('en-US')}`
    : `$${safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Resolves curated bundles against live catalog products.
 * Omits any bundle whose base device or entire accessory set is missing, unpublished, or out of stock.
 */
export function resolveBundlesFromCatalog(
  products: readonly Product[],
  categoryFilter: BundleCategory = 'all',
  definitions: readonly BundleDefinition[] = CURATED_BUNDLES
): ResolvedBundle[] {
  const productById = new Map<string, Product>();
  for (const product of products) {
    if (product && product.isPublished !== false) {
      productById.set(product.id, product);
    }
  }

  const resolved: ResolvedBundle[] = [];
  for (const definition of definitions) {
    if (definition.enabled === false) {
      continue;
    }
    if (categoryFilter !== 'all' && definition.category !== categoryFilter) {
      continue;
    }

    const baseProduct = productById.get(definition.baseProductId);
    if (!baseProduct || baseProduct.stock <= 0) {
      continue;
    }

    const accessories: Product[] = [];
    for (const accId of definition.accessoryProductIds) {
      const acc = productById.get(accId);
      if (acc && acc.stock > 0) {
        accessories.push(acc);
      }
    }

    if (accessories.length === 0) {
      continue;
    }

    resolved.push({
      definition,
      baseProduct,
      accessories,
    });
  }

  return resolved;
}

/**
 * Computes progressive accessory pack discount based on how many bundle accessories are selected.
 * - 0 selected: 0%
 * - all selected (complete pack): full maxAccessoryDiscountPct
 * - 1 selected: 10% (capped at maxAccessoryDiscountPct)
 * - 2+ selected (partial pack): 15% (capped at maxAccessoryDiscountPct)
 */
export function resolveAccessoryDiscountPct(
  selectedCount: number,
  totalCount: number,
  maxAccessoryDiscountPct: number
): number {
  const safeMax = Math.max(0, Math.min(50, Math.round(maxAccessoryDiscountPct)));
  if (selectedCount <= 0 || totalCount <= 0 || safeMax <= 0) {
    return 0;
  }
  if (selectedCount >= totalCount) {
    return safeMax;
  }
  if (selectedCount === 1) {
    return Math.min(10, safeMax);
  }
  return Math.min(15, safeMax);
}

/**
 * Calculates exact retail, discounted, and savings figures for a bundle given selected accessory IDs.
 */
export function calculateBundlePricing(
  bundle: ResolvedBundle,
  selectedAccessoryIds: readonly string[]
): BundlePricingSummary {
  const selectedSet = new Set(selectedAccessoryIds);
  const activeAccessories = bundle.accessories.filter((acc) => selectedSet.has(acc.id));
  const totalAccessoryCount = bundle.accessories.length;
  const selectedCount = activeAccessories.length;
  const maxPct = bundle.definition.maxAccessoryDiscountPct;
  const accessoryDiscountPct = resolveAccessoryDiscountPct(
    selectedCount,
    totalAccessoryCount,
    maxPct
  );

  const devicePrice = roundCurrency(Number(bundle.baseProduct.price) || 0);
  const selectedLines: BundlePricingLine[] = [];
  let accessoriesRetailTotal = 0;
  let accessoriesDiscountedTotal = 0;

  for (const product of activeAccessories) {
    const regularPrice = roundCurrency(Number(product.price) || 0);
    const discountedPrice =
      accessoryDiscountPct > 0
        ? roundCurrency(regularPrice * (1 - accessoryDiscountPct / 100))
        : regularPrice;
    const savings = roundCurrency(regularPrice - discountedPrice);

    accessoriesRetailTotal += regularPrice;
    accessoriesDiscountedTotal += discountedPrice;
    selectedLines.push({
      product,
      regularPrice,
      discountedPrice,
      savings,
    });
  }

  accessoriesRetailTotal = roundCurrency(accessoriesRetailTotal);
  accessoriesDiscountedTotal = roundCurrency(accessoriesDiscountedTotal);

  const regularTotal = roundCurrency(devicePrice + accessoriesRetailTotal);
  const bundleTotal = roundCurrency(devicePrice + accessoriesDiscountedTotal);
  const savings = roundCurrency(regularTotal - bundleTotal);

  let nextTierHintEn: string | null = null;
  let nextTierHintAr: string | null = null;
  if (selectedCount < totalAccessoryCount && accessoryDiscountPct < maxPct) {
    const remaining = totalAccessoryCount - selectedCount;
    nextTierHintEn = `Add ${remaining} more ${remaining === 1 ? 'accessory' : 'accessories'} to unlock ${maxPct}% off`;
    nextTierHintAr = `أضف ${remaining === 1 ? 'إكسسواراً واحداً' : `${remaining} إكسسوارات`} للحصول على خصم ${maxPct}%`;
  }

  return {
    devicePrice,
    selectedCount,
    totalAccessoryCount,
    accessoryDiscountPct,
    nextTierHintEn,
    nextTierHintAr,
    accessoriesRetailTotal,
    accessoriesDiscountedTotal,
    regularTotal,
    bundleTotal,
    savings,
    selectedLines,
  };
}

const VALID_HERO_IMAGE_KEYS = new Set<BundleHeroImageKey>([
  'iphone_pack',
  'macbook_pack',
  'galaxy_pack',
  'macbook_air_pack',
]);

/**
 * Generates a safe, URL-friendly bundle identifier from an English title.
 */
export function generateBundleId(titleEn: string): string {
  const slug = (titleEn || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `bundle-${slug || 'pack'}-${suffix}`;
}

/**
 * Validates that a custom bundle hero image URL is a safe relative path or HTTPS URL
 * (rejecting javascript:, data:, or malformed strings).
 */
export function isSafeBundleImageUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Validates and sanitizes an array of admin-authored bundle definitions so both client
 * and Express server enforce identical constraints.
 */
export function validateAndSanitizeBundleDefinitions(
  input: unknown
): { ok: true; bundles: BundleDefinition[] } | { ok: false; error: string } {
  if (!Array.isArray(input)) {
    return { ok: false, error: 'Bundles list must be an array.' };
  }
  if (input.length > 24) {
    return { ok: false, error: 'A maximum of 24 Bundle & Save packs are allowed.' };
  }

  const seenIds = new Set<string>();
  const bundles: BundleDefinition[] = [];

  for (let i = 0; i < input.length; i += 1) {
    const raw = input[i] as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: `Bundle #${i + 1} is invalid.` };
    }

    const titleEn = typeof raw.titleEn === 'string' ? raw.titleEn.trim().slice(0, 120) : '';
    const titleAr = typeof raw.titleAr === 'string' ? raw.titleAr.trim().slice(0, 120) : '';
    const subtitleEn = typeof raw.subtitleEn === 'string' ? raw.subtitleEn.trim().slice(0, 220) : '';
    const subtitleAr = typeof raw.subtitleAr === 'string' ? raw.subtitleAr.trim().slice(0, 220) : '';
    const baseProductId =
      typeof raw.baseProductId === 'string' ? raw.baseProductId.trim().slice(0, 120) : '';

    if (!titleEn) {
      return { ok: false, error: `Bundle #${i + 1} requires an English title.` };
    }
    if (!baseProductId) {
      return { ok: false, error: `Bundle "${titleEn}" requires a base product.` };
    }

    const rawAccessories = Array.isArray(raw.accessoryProductIds) ? raw.accessoryProductIds : [];
    const accessoryProductIds = Array.from(
      new Set(
        rawAccessories
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter((id) => id && id !== baseProductId)
      )
    ).slice(0, 8);

    if (accessoryProductIds.length === 0) {
      return {
        ok: false,
        error: `Bundle "${titleEn}" must include at least 1 accessory product.`,
      };
    }

    const category: Exclude<BundleCategory, 'all'> =
      raw.category === 'macbooks' ? 'macbooks' : 'phones';

    const rawDiscount = Number(raw.maxAccessoryDiscountPct);
    if (!Number.isFinite(rawDiscount) || rawDiscount < 0 || rawDiscount > 50) {
      return {
        ok: false,
        error: `Bundle "${titleEn}" discount must be between 0% and 50%.`,
      };
    }

    const rawHeroKey = typeof raw.heroImageKey === 'string' ? raw.heroImageKey.trim() : '';
    const heroImageKey: BundleHeroImageKey = VALID_HERO_IMAGE_KEYS.has(
      rawHeroKey as BundleHeroImageKey
    )
      ? (rawHeroKey as BundleHeroImageKey)
      : category === 'macbooks'
        ? 'macbook_pack'
        : 'iphone_pack';

    let customHeroImageUrl: string | undefined;
    if (typeof raw.customHeroImageUrl === 'string' && raw.customHeroImageUrl.trim()) {
      if (!isSafeBundleImageUrl(raw.customHeroImageUrl)) {
        return {
          ok: false,
          error: `Bundle "${titleEn}" has an invalid custom image URL. Use a local path or HTTPS URL.`,
        };
      }
      customHeroImageUrl = raw.customHeroImageUrl.trim();
    }

    const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
    const safeId =
      rawId && /^[a-zA-Z0-9_-]{3,80}$/.test(rawId) && !seenIds.has(rawId)
        ? rawId
        : generateBundleId(titleEn);
    seenIds.add(safeId);

    bundles.push({
      id: safeId,
      category,
      titleEn,
      titleAr: titleAr || titleEn,
      subtitleEn,
      subtitleAr: subtitleAr || subtitleEn,
      baseProductId,
      accessoryProductIds,
      maxAccessoryDiscountPct: Math.round(rawDiscount),
      heroImageKey,
      ...(customHeroImageUrl ? { customHeroImageUrl } : {}),
      enabled: raw.enabled !== false,
    });
  }

  return { ok: true, bundles };
}

