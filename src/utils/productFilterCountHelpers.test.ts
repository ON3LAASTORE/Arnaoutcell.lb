import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFilteredResultsSignature,
  countActiveCatalogFilters,
  FILTER_COUNT_PULSE_DURATION_MS,
  formatActiveFilterCountBadgeLabel,
  formatFilteredProductCountLabel,
  formatResetAllFiltersLabel,
  shouldPulseFilterCountBadge,
} from './productFilterCountHelpers';

test('buildFilteredResultsSignature encodes count and ordered product ids', () => {
  assert.equal(buildFilteredResultsSignature([]), '0:');
  assert.equal(
    buildFilteredResultsSignature([{ id: 'p1' }, { id: 'p2' }]),
    '2:p1,p2'
  );
  assert.equal(
    buildFilteredResultsSignature([{ id: 'p2' }, { id: 'p1' }]),
    '2:p2,p1'
  );
});

test('shouldPulseFilterCountBadge stays false on initial mount and identical signatures', () => {
  const initialSig = buildFilteredResultsSignature([{ id: 'p1' }, { id: 'p2' }]);
  assert.equal(shouldPulseFilterCountBadge(null, initialSig), false);
  assert.equal(shouldPulseFilterCountBadge(initialSig, initialSig), false);
});

test('shouldPulseFilterCountBadge returns true whenever filter results change', () => {
  const initialSig = buildFilteredResultsSignature([{ id: 'p1' }, { id: 'p2' }]);
  const narrowerSig = buildFilteredResultsSignature([{ id: 'p1' }]);
  const swappedSameCountSig = buildFilteredResultsSignature([{ id: 'p3' }]);
  const emptySig = buildFilteredResultsSignature([]);

  assert.equal(shouldPulseFilterCountBadge(initialSig, narrowerSig), true);
  assert.equal(shouldPulseFilterCountBadge(narrowerSig, swappedSameCountSig), true);
  assert.equal(shouldPulseFilterCountBadge(swappedSameCountSig, emptySig), true);
  assert.equal(shouldPulseFilterCountBadge(emptySig, initialSig), true);
});

test('formatFilteredProductCountLabel handles singular, plural, zero, and Arabic labels', () => {
  assert.equal(formatFilteredProductCountLabel(0, 'en'), '0 products');
  assert.equal(formatFilteredProductCountLabel(1, 'en'), '1 product');
  assert.equal(formatFilteredProductCountLabel(1240, 'en'), '1,240 products');
  assert.equal(formatFilteredProductCountLabel(14, 'ar'), '14 منتج');
  assert.ok(FILTER_COUNT_PULSE_DURATION_MS >= 300);
});

test('countActiveCatalogFilters returns 0 when default and counts every active filter', () => {
  assert.equal(
    countActiveCatalogFilters({
      selectedCategorySlug: null,
      selectedBrandName: null,
      searchQuery: '   ',
      productCollectionPreset: 'all',
      hasCustomPriceRange: false,
      selectedBudgetTiers: [],
      onlyInStock: false,
      onlyOffers: false,
    }),
    0
  );

  assert.equal(
    countActiveCatalogFilters({
      selectedCategorySlug: 'phones',
      selectedBrandName: 'Apple',
      searchQuery: 'iphone',
      productCollectionPreset: 'offers',
      hasCustomPriceRange: true,
      selectedBudgetTiers: ['mid', 'flagship', ''],
      onlyInStock: true,
      onlyOffers: true,
    }),
    9
  );
});

test('formatActiveFilterCountBadgeLabel and formatResetAllFiltersLabel localize properly', () => {
  assert.equal(formatActiveFilterCountBadgeLabel(1, 'en'), '1 active filter');
  assert.equal(formatActiveFilterCountBadgeLabel(3, 'en'), '3 active filters');
  assert.equal(formatActiveFilterCountBadgeLabel(1, 'ar'), 'تصفية واحدة نشطة');
  assert.equal(formatActiveFilterCountBadgeLabel(2, 'ar'), '2 تصفيات نشطة');

  assert.equal(formatResetAllFiltersLabel(0, 'en'), 'Reset all');
  assert.equal(formatResetAllFiltersLabel(2, 'en'), 'Reset all (2)');
  assert.equal(formatResetAllFiltersLabel(0, 'ar'), 'إعادة ضبط الكل');
  assert.equal(formatResetAllFiltersLabel(2, 'ar'), 'إعادة ضبط (2)');
});

