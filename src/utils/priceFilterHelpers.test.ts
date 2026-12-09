import test from 'node:test';
import assert from 'node:assert/strict';
import {
  matchesPriceFilter,
  countProductsPerTier,
  computeCatalogPriceBounds,
  clampMinPriceUpdate,
  clampMaxPriceUpdate,
  computeSliderRangePercentages,
  getPriceSliderTicks,
  formatUsdPriceRangeLabel,
  formatUsdCounterValue,
  interpolateAnimatedPrice,
  computeThumbCenterOffsetCss,
  isThumbRippleActive,
  isActiveTrackPulseVisible,
  PRICE_COUNT_ANIMATION_MS,
  PRICE_BADGE_HIGHLIGHT_MS,
  SLIDER_THUMB_RADIUS_PX,
  SLIDER_RIPPLE_PULSE_MS,
  DEFAULT_MAX_PRICE,
} from './priceFilterHelpers';

const SAMPLE_ITEMS = [
  { price: 25, isPublished: true },
  { price: 49, isPublished: true },
  { price: 80, isPublished: true },
  { price: 250, isPublished: true },
  { price: 650, isPublished: true },
  { price: 1199, isPublished: true },
  { price: 1750, isPublished: true },
  { price: 2000, isPublished: false }, // should be ignored in counts
];

test('matchesPriceFilter checks min and max price limits inclusively', () => {
  assert.equal(matchesPriceFilter(100, 50, 200), true);
  assert.equal(matchesPriceFilter(50, 50, 200), true);
  assert.equal(matchesPriceFilter(200, 50, 200), true);
  assert.equal(matchesPriceFilter(40, 50, 200), false);
  assert.equal(matchesPriceFilter(250, 50, 200), false);
});

test('matchesPriceFilter filters by selected budget tier checkboxes', () => {
  const selectedTiers = ['under-50', '800-1500'];

  assert.equal(matchesPriceFilter(25, 0, 3000, selectedTiers), true);
  assert.equal(matchesPriceFilter(1000, 0, 3000, selectedTiers), true);
  assert.equal(matchesPriceFilter(80, 0, 3000, selectedTiers), false);
  assert.equal(matchesPriceFilter(300, 0, 3000, selectedTiers), false);
  assert.equal(matchesPriceFilter(1800, 0, 3000, selectedTiers), false);
});

test('countProductsPerTier computes accurate item counts for each budget range', () => {
  const counts = countProductsPerTier(SAMPLE_ITEMS);
  assert.equal(counts['under-50'], 2);
  assert.equal(counts['50-150'], 1);
  assert.equal(counts['150-400'], 1);
  assert.equal(counts['400-800'], 1);
  assert.equal(counts['800-1500'], 1);
  assert.equal(counts['1500-plus'], 1);
});

test('computeCatalogPriceBounds keeps default $3000 ceiling and expands for higher published prices', () => {
  assert.deepEqual(computeCatalogPriceBounds(SAMPLE_ITEMS), {
    minBound: 0,
    maxBound: DEFAULT_MAX_PRICE,
  });

  assert.deepEqual(
    computeCatalogPriceBounds([
      { price: 3450, isPublished: true },
      { price: 4999, isPublished: false },
    ]),
    {
      minBound: 0,
      maxBound: 3500,
    }
  );
});

test('clampMinPriceUpdate and clampMaxPriceUpdate enforce gap and bounds safely', () => {
  assert.equal(clampMinPriceUpdate(200, 500), 200);
  assert.equal(clampMinPriceUpdate(-50, 500), 0);
  assert.equal(clampMinPriceUpdate(495, 500, 0, 25), 475);
  assert.equal(clampMinPriceUpdate(Number.NaN, 500), 0);

  assert.equal(clampMaxPriceUpdate(900, 200, 3000), 900);
  assert.equal(clampMaxPriceUpdate(5000, 200, 3000), 3000);
  assert.equal(clampMaxPriceUpdate(210, 200, 3000, 25), 225);
  assert.equal(clampMaxPriceUpdate(Number.NaN, 200, 3000), 3000);
});

test('computeSliderRangePercentages computes exact percentages inside [0, 100]', () => {
  assert.deepEqual(computeSliderRangePercentages(0, 3000, 0, 3000), {
    startPercent: 0,
    endPercent: 100,
    widthPercent: 100,
  });

  assert.deepEqual(computeSliderRangePercentages(750, 1500, 0, 3000), {
    startPercent: 25,
    endPercent: 50,
    widthPercent: 25,
  });

  assert.deepEqual(computeSliderRangePercentages(-100, 5000, 0, 3000), {
    startPercent: 0,
    endPercent: 100,
    widthPercent: 100,
  });
});

test('getPriceSliderTicks and formatUsdPriceRangeLabel return clean USD formatting', () => {
  assert.deepEqual(getPriceSliderTicks(0, 3000), [0, 750, 1500, 3000]);
  assert.equal(formatUsdPriceRangeLabel(150, 1250), '$150 – $1,250 USD');
});

test('interpolateAnimatedPrice eases smoothly up and down between bounds and formats USD counter values', () => {
  assert.equal(PRICE_COUNT_ANIMATION_MS > 0 && PRICE_COUNT_ANIMATION_MS <= 350, true);
  assert.equal(PRICE_BADGE_HIGHLIGHT_MS >= PRICE_COUNT_ANIMATION_MS, true);

  assert.equal(interpolateAnimatedPrice(100, 500, 0), 100);
  assert.equal(interpolateAnimatedPrice(100, 500, 1), 500);
  const midUp = interpolateAnimatedPrice(100, 500, 0.5);
  assert.equal(midUp > 300 && midUp < 500, true);

  const midDown = interpolateAnimatedPrice(1500, 300, 0.5);
  assert.equal(midDown < 900 && midDown > 300, true);

  assert.equal(formatUsdCounterValue(0), '$0');
  assert.equal(formatUsdCounterValue(1499.6), '$1,500');
  assert.equal(formatUsdCounterValue(-20), '$0');
});

test('computeThumbCenterOffsetCss and isThumbRippleActive align and toggle thumb ripple halos accurately', () => {
  assert.equal(SLIDER_THUMB_RADIUS_PX, 10);
  assert.equal(SLIDER_RIPPLE_PULSE_MS > 0, true);

  assert.equal(computeThumbCenterOffsetCss(0), 'calc(10px + (100% - 20px) * 0.0000)');
  assert.equal(computeThumbCenterOffsetCss(50), 'calc(10px + (100% - 20px) * 0.5000)');
  assert.equal(computeThumbCenterOffsetCss(100), 'calc(10px + (100% - 20px) * 1.0000)');
  assert.equal(computeThumbCenterOffsetCss(-25), 'calc(10px + (100% - 20px) * 0.0000)');
  assert.equal(computeThumbCenterOffsetCss(150), 'calc(10px + (100% - 20px) * 1.0000)');

  assert.equal(isThumbRippleActive('min', 'min', null), true);
  assert.equal(isThumbRippleActive('max', 'min', null), false);
  assert.equal(isThumbRippleActive('max', null, 'max'), true);
  assert.equal(isThumbRippleActive('min', null, null), false);

  assert.equal(isActiveTrackPulseVisible('min', null), true);
  assert.equal(isActiveTrackPulseVisible('max', null), true);
  assert.equal(isActiveTrackPulseVisible(null, 'min'), true);
  assert.equal(isActiveTrackPulseVisible(null, null), false);
});
