import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertLbpToUsd,
  convertUsdToLbp,
  DEFAULT_PARALLEL_LBP_RATE,
  formatCompactRateLabel,
  formatLbpNumber,
  formatShortMobileRateLabel,
  formatUsdInputValue,
  MAX_PARALLEL_LBP_RATE,
  MIN_PARALLEL_LBP_RATE,
  parsePositiveAmount,
  parseStoredLbpRatePref,
  sanitizeLbpRate,
  sanitizeNumericInput,
  serializeLbpRatePref,
} from './currencyRateHelpers';

test('sanitizeLbpRate bounds invalid, negative, and out-of-range rates safely', () => {
  assert.equal(sanitizeLbpRate(89500), 89500);
  assert.equal(sanitizeLbpRate('90,200'), 90200);
  assert.equal(sanitizeLbpRate(-500), DEFAULT_PARALLEL_LBP_RATE);
  assert.equal(sanitizeLbpRate('abc'), DEFAULT_PARALLEL_LBP_RATE);
  assert.equal(sanitizeLbpRate(100), MIN_PARALLEL_LBP_RATE);
  assert.equal(sanitizeLbpRate(5_000_000), MAX_PARALLEL_LBP_RATE);
});

test('convertUsdToLbp and convertLbpToUsd convert accurately two-way', () => {
  assert.equal(convertUsdToLbp(1, 89500), 89500);
  assert.equal(convertUsdToLbp(100, 89500), 8950000);
  assert.equal(convertUsdToLbp(12.5, 90000), 1125000);
  assert.equal(convertUsdToLbp(-10, 89500), 0);

  assert.equal(convertLbpToUsd(8950000, 89500), 100);
  assert.equal(convertLbpToUsd(44750, 89500), 0.5);
  assert.equal(convertLbpToUsd(0, 89500), 0);
});

test('sanitizeNumericInput preserves valid decimals and strips non-numeric chars', () => {
  assert.equal(sanitizeNumericInput('$1,249.99', true), '1249.99');
  assert.equal(sanitizeNumericInput('.5', true), '0.5');
  assert.equal(sanitizeNumericInput('12.3.4', true), '12.34');
  assert.equal(sanitizeNumericInput('8,950,000', false), '8950000');
  assert.equal(sanitizeNumericInput('123.45', false), '12345');
  assert.equal(parsePositiveAmount('1,250.5'), 1250.5);
});

test('format helpers produce crisp EN/AR labels and localized grouping', () => {
  assert.equal(formatLbpNumber(8950000), '8,950,000');
  assert.equal(formatUsdInputValue(100), '100');
  assert.equal(formatUsdInputValue(12.5), '12.50');
  assert.equal(formatCompactRateLabel(89500, 'en'), '1$ = 89,500 L.L.');
  assert.equal(formatCompactRateLabel(89500, 'ar'), '1$ = 89,500 ل.ل');
  assert.equal(formatShortMobileRateLabel(89500, 'en'), '89.5K L.L.');
  assert.equal(formatShortMobileRateLabel(90000, 'ar'), '90K ل.ل');
});

test('parseStoredLbpRatePref and serializeLbpRatePref handle persistence cleanly', () => {
  const encoded = serializeLbpRatePref({ customRate: 90200, lastUsdAmount: '250' });
  const parsed = parseStoredLbpRatePref(encoded);
  assert.equal(parsed.customRate, 90200);
  assert.equal(parsed.lastUsdAmount, '250');

  assert.deepEqual(parseStoredLbpRatePref('not-json'), { customRate: null });
  assert.deepEqual(parseStoredLbpRatePref(null), { customRate: null });
});
