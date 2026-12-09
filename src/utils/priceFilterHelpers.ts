export interface BudgetTier {
  id: string;
  min: number;
  max: number | null; // null for no upper bound
  labelEn: string;
  labelAr: string;
}

export const DEFAULT_MIN_PRICE = 0;
export const DEFAULT_MAX_PRICE = 3000;
export const PRICE_SLIDER_STEP = 25;
export const MIN_PRICE_RANGE_GAP = 25;
export const PRICE_COUNT_ANIMATION_MS = 220;
export const PRICE_BADGE_HIGHLIGHT_MS = 650;
export const SLIDER_THUMB_RADIUS_PX = 10;
export const SLIDER_RIPPLE_PULSE_MS = 480;

export type PriceThumbBound = 'min' | 'max';

export interface CatalogPriceBounds {
  minBound: number;
  maxBound: number;
}

export const BUDGET_TIERS: BudgetTier[] = [
  { id: 'under-50', min: 0, max: 50, labelEn: 'Under $50', labelAr: 'أقل من $50' },
  { id: '50-150', min: 50, max: 150, labelEn: '$50 – $150', labelAr: '$50 – $150' },
  { id: '150-400', min: 150, max: 400, labelEn: '$150 – $400', labelAr: '$150 – $400' },
  { id: '400-800', min: 400, max: 800, labelEn: '$400 – $800', labelAr: '$400 – $800' },
  { id: '800-1500', min: 800, max: 1500, labelEn: '$800 – $1,500', labelAr: '$800 – $1,500' },
  { id: '1500-plus', min: 1500, max: null, labelEn: '$1,500 & Above', labelAr: '$1,500 فما فوق' },
];

/**
 * Computes USD slider bounds from published inventory, keeping at least $0–$3,000
 * and expanding cleanly if inventory includes higher-priced items.
 */
export function computeCatalogPriceBounds(
  products: ReadonlyArray<{ price: number; isPublished?: boolean }>,
  roundStep = 100
): CatalogPriceBounds {
  let highestPrice = 0;
  for (const p of products) {
    if (p.isPublished === false) continue;
    const val = Number(p.price);
    if (Number.isFinite(val) && val > highestPrice) {
      highestPrice = val;
    }
  }

  const roundedMax =
    highestPrice > DEFAULT_MAX_PRICE
      ? Math.ceil(highestPrice / roundStep) * roundStep
      : DEFAULT_MAX_PRICE;

  return {
    minBound: DEFAULT_MIN_PRICE,
    maxBound: Math.max(DEFAULT_MAX_PRICE, roundedMax),
  };
}

/**
 * Clamps a candidate minimum USD price so it never goes below minBound or crosses currentMax - minGap.
 */
export function clampMinPriceUpdate(
  nextMin: number,
  currentMax: number,
  minBound = DEFAULT_MIN_PRICE,
  minGap = MIN_PRICE_RANGE_GAP
): number {
  const safeMin = Number.isFinite(nextMin) ? Math.round(nextMin) : minBound;
  const ceiling = Math.max(minBound, currentMax - minGap);
  return Math.max(minBound, Math.min(safeMin, ceiling));
}

/**
 * Clamps a candidate maximum USD price so it never exceeds maxBound or drops below currentMin + minGap.
 */
export function clampMaxPriceUpdate(
  nextMax: number,
  currentMin: number,
  maxBound = DEFAULT_MAX_PRICE,
  minGap = MIN_PRICE_RANGE_GAP
): number {
  const safeMax = Number.isFinite(nextMax) ? Math.round(nextMax) : maxBound;
  const floor = Math.min(maxBound, currentMin + minGap);
  return Math.min(maxBound, Math.max(safeMax, floor));
}

/**
 * Computes normalized percentages for positioning the active fill bar on a dual-thumb range slider.
 */
export function computeSliderRangePercentages(
  priceMin: number,
  priceMax: number,
  minBound = DEFAULT_MIN_PRICE,
  maxBound = DEFAULT_MAX_PRICE
): { startPercent: number; endPercent: number; widthPercent: number } {
  const span = Math.max(1, maxBound - minBound);
  const clampedMin = Math.max(minBound, Math.min(priceMin, maxBound));
  const clampedMax = Math.max(clampedMin, Math.min(priceMax, maxBound));

  const startPercent = ((clampedMin - minBound) / span) * 100;
  const endPercent = ((clampedMax - minBound) / span) * 100;

  return {
    startPercent,
    endPercent,
    widthPercent: Math.max(0, endPercent - startPercent),
  };
}

/**
 * Computes an RTL-safe CSS calc() offset aligning a ripple halo's center with a
 * native HTML <input type="range"> thumb center (which travels across trackWidth - 2*radius).
 */
export function computeThumbCenterOffsetCss(
  percent: number,
  thumbRadiusPx = SLIDER_THUMB_RADIUS_PX
): string {
  const safePercent = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  const safeRadius = Number.isFinite(thumbRadiusPx) && thumbRadiusPx >= 0 ? thumbRadiusPx : 10;
  const ratio = (safePercent / 100).toFixed(4);
  return `calc(${safeRadius}px + (100% - ${safeRadius * 2}px) * ${ratio})`;
}

/**
 * Determines whether the glowing ripple aura for a given slider thumb bound ('min' | 'max') is active.
 */
export function isThumbRippleActive(
  bound: PriceThumbBound,
  draggingThumb: PriceThumbBound | null,
  pulsingThumb: PriceThumbBound | null
): boolean {
  return draggingThumb === bound || pulsingThumb === bound;
}

/**
 * Determines whether the active range track should display its glowing gradient pulse.
 */
export function isActiveTrackPulseVisible(
  draggingThumb: PriceThumbBound | null,
  pulsingThumb: PriceThumbBound | null
): boolean {
  return draggingThumb !== null || pulsingThumb !== null;
}

/**
 * Produces 4 cleanly rounded USD tick values along the slider track.
 */
export function getPriceSliderTicks(
  minBound = DEFAULT_MIN_PRICE,
  maxBound = DEFAULT_MAX_PRICE
): number[] {
  const span = Math.max(100, maxBound - minBound);
  return [
    minBound,
    Math.round(minBound + span * 0.25),
    Math.round(minBound + span * 0.5),
    maxBound,
  ];
}

/**
 * Cubic ease-out interpolation for smooth USD price counter count-up / count-down animations.
 */
export function interpolateAnimatedPrice(
  startValue: number,
  targetValue: number,
  progress: number
): number {
  const safeStart = Number.isFinite(startValue) ? startValue : 0;
  const safeTarget = Number.isFinite(targetValue) ? targetValue : 0;
  if (progress <= 0) return Math.round(safeStart);
  if (progress >= 1) return Math.round(safeTarget);
  const eased = 1 - Math.pow(1 - progress, 3);
  return Math.round(safeStart + (safeTarget - safeStart) * eased);
}

/**
 * Formats an individual USD price counter token (e.g. "$300" or "$1,250").
 */
export function formatUsdCounterValue(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `$${safe.toLocaleString('en-US')}`;
}

/**
 * Formats an active USD min/max price range for compact display.
 */
export function formatUsdPriceRangeLabel(priceMin: number, priceMax: number): string {
  const safeMin = Math.max(0, Math.round(priceMin));
  const safeMax = Math.max(safeMin, Math.round(priceMax));
  return `$${safeMin.toLocaleString('en-US')} – $${safeMax.toLocaleString('en-US')} USD`;
}

/**
 * Checks whether a given price fits inside the active budget tiers and min/max range.
 */
export function matchesPriceFilter(
  price: number,
  minPrice: number,
  maxPrice: number,
  selectedTierIds: string[] = []
): boolean {
  if (price < minPrice || price > maxPrice) {
    return false;
  }

  // If specific budget checkboxes are selected, price must match at least one selected tier
  if (selectedTierIds.length > 0) {
    const activeTiers = BUDGET_TIERS.filter((t) => selectedTierIds.includes(t.id));
    const inAnyTier = activeTiers.some((tier) => {
      if (tier.max === null) {
        return price >= tier.min;
      }
      return price >= tier.min && price <= tier.max;
    });
    if (!inAnyTier) {
      return false;
    }
  }

  return true;
}

/**
 * Counts the number of products that fall into each budget tier.
 */
export function countProductsPerTier(
  products: Array<{ price: number; isPublished?: boolean }>
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const tier of BUDGET_TIERS) {
    counts[tier.id] = 0;
  }

  for (const p of products) {
    if (p.isPublished === false) continue;
    const price = p.price;
    for (const tier of BUDGET_TIERS) {
      if (tier.max === null) {
        if (price >= tier.min) counts[tier.id]++;
      } else {
        if (price >= tier.min && price <= tier.max) counts[tier.id]++;
      }
    }
  }

  return counts;
}
