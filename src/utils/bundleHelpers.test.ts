import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_PRODUCTS } from '../data/initialData';
import type { Product } from '../types';
import {
  calculateBundlePricing,
  formatUsdPrice,
  isSafeBundleImageUrl,
  resolveAccessoryDiscountPct,
  resolveBundlesFromCatalog,
  validateAndSanitizeBundleDefinitions,
} from './bundleHelpers';
import { resolveCartItemUnitPrice } from './checkoutHelpers';

test('resolveBundlesFromCatalog resolves all curated bundles from initial catalog and filters by category', () => {
  const all = resolveBundlesFromCatalog(INITIAL_PRODUCTS, 'all');
  assert.equal(all.length, 4);

  const phones = resolveBundlesFromCatalog(INITIAL_PRODUCTS, 'phones');
  assert.equal(phones.length, 2);
  assert.ok(phones.every((b) => b.definition.category === 'phones'));

  const macbooks = resolveBundlesFromCatalog(INITIAL_PRODUCTS, 'macbooks');
  assert.equal(macbooks.length, 2);
  assert.ok(macbooks.every((b) => b.definition.category === 'macbooks'));
});

test('resolveBundlesFromCatalog omits out-of-stock base devices and unavailable accessories', () => {
  const modified: Product[] = INITIAL_PRODUCTS.map((p) => {
    if (p.id === 'prod-iphone16promax') return { ...p, stock: 0 };
    if (p.id === 'prod-lito-dplus') return { ...p, isPublished: false };
    return p;
  });

  const resolved = resolveBundlesFromCatalog(modified, 'all');
  assert.equal(resolved.length, 3);
  assert.ok(!resolved.some((b) => b.baseProduct.id === 'prod-iphone16promax'));
});

test('resolveAccessoryDiscountPct applies progressive tiers capped at bundle maximum', () => {
  assert.equal(resolveAccessoryDiscountPct(0, 3, 25), 0);
  assert.equal(resolveAccessoryDiscountPct(1, 3, 25), 10);
  assert.equal(resolveAccessoryDiscountPct(2, 3, 25), 15);
  assert.equal(resolveAccessoryDiscountPct(3, 3, 25), 25);

  // 2-item pack capped at 15%
  assert.equal(resolveAccessoryDiscountPct(1, 2, 15), 10);
  assert.equal(resolveAccessoryDiscountPct(2, 2, 15), 15);
});

test('calculateBundlePricing computes exact totals and savings across partial and full selections', () => {
  const [iphoneBundle] = resolveBundlesFromCatalog(INITIAL_PRODUCTS, 'phones');
  const allIds = iphoneBundle.accessories.map((a) => a.id);

  // Full 3-item pack gets 25% off accessories ($45 + $25 + $9 = $79 retail)
  const full = calculateBundlePricing(iphoneBundle, allIds);
  assert.equal(full.accessoryDiscountPct, 25);
  assert.equal(full.devicePrice, 1249);
  assert.equal(full.accessoriesRetailTotal, 79);
  assert.equal(full.accessoriesDiscountedTotal, 59.25);
  assert.equal(full.regularTotal, 1328);
  assert.equal(full.bundleTotal, 1308.25);
  assert.equal(full.savings, 19.75);
  assert.equal(full.nextTierHintEn, null);

  // 1-item selection gets 10% off $45 = $40.50
  const single = calculateBundlePricing(iphoneBundle, [allIds[0]]);
  assert.equal(single.accessoryDiscountPct, 10);
  assert.equal(single.accessoriesDiscountedTotal, 40.5);
  assert.equal(single.savings, 4.5);
  assert.match(single.nextTierHintEn || '', /2 more accessories.*25%/);

  // 0-item selection charges base device only with zero discount
  const none = calculateBundlePricing(iphoneBundle, []);
  assert.equal(none.accessoryDiscountPct, 0);
  assert.equal(none.bundleTotal, 1249);
  assert.equal(none.savings, 0);
});

test('formatUsdPrice removes trailing .00 while keeping exact cents', () => {
  assert.equal(formatUsdPrice(1249), '$1,249');
  assert.equal(formatUsdPrice(1308.25), '$1,308.25');
  assert.equal(formatUsdPrice(59.2), '$59.20');
});

test('resolveCartItemUnitPrice applies valid bundleDiscountPct and ignores invalid values', () => {
  const accessory = INITIAL_PRODUCTS.find((p) => p.id === 'prod-anker737')!;
  assert.equal(resolveCartItemUnitPrice({ product: accessory, bundleDiscountPct: 20 }), 95.2);
  assert.equal(resolveCartItemUnitPrice({ product: accessory, bundleDiscountPct: 0 }), 119);
  assert.equal(resolveCartItemUnitPrice({ product: accessory, bundleDiscountPct: 80 }), 119);
  assert.equal(resolveCartItemUnitPrice({ product: accessory }), 119);
});

test('isSafeBundleImageUrl accepts local paths and HTTPS URLs and blocks unsafe schemes', () => {
  assert.equal(isSafeBundleImageUrl('/images/bundle.jpg'), true);
  assert.equal(isSafeBundleImageUrl('https://cdn.example.com/bundle.jpg'), true);
  assert.equal(isSafeBundleImageUrl('//evil.example.com/a.jpg'), false);
  assert.equal(isSafeBundleImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeBundleImageUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeBundleImageUrl('http://insecure.example.com/a.jpg'), false);
});

test('validateAndSanitizeBundleDefinitions sanitizes valid bundles and rejects invalid inputs', () => {
  const valid = validateAndSanitizeBundleDefinitions([
    {
      id: 'bundle-custom-1',
      category: 'phones',
      titleEn: '  Custom Pack  ',
      baseProductId: 'prod-iphone16promax',
      accessoryProductIds: ['prod-iphone16promax', 'prod-anker737', 'prod-anker737'],
      maxAccessoryDiscountPct: 22.4,
      heroImageKey: 'iphone_pack',
      customHeroImageUrl: '/images/flagship_phone_studio_1796822590299.jpg',
      enabled: true,
    },
  ]);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.bundles[0].titleEn, 'Custom Pack');
    assert.equal(valid.bundles[0].titleAr, 'Custom Pack');
    assert.deepEqual(valid.bundles[0].accessoryProductIds, ['prod-anker737']);
    assert.equal(valid.bundles[0].maxAccessoryDiscountPct, 22);
  }

  const badUrl = validateAndSanitizeBundleDefinitions([
    {
      titleEn: 'Bad Image Pack',
      baseProductId: 'prod-iphone16promax',
      accessoryProductIds: ['prod-anker737'],
      maxAccessoryDiscountPct: 15,
      customHeroImageUrl: 'javascript:alert(1)',
    },
  ]);
  assert.equal(badUrl.ok, false);

  const badDiscount = validateAndSanitizeBundleDefinitions([
    {
      titleEn: 'Over Discount',
      baseProductId: 'prod-iphone16promax',
      accessoryProductIds: ['prod-anker737'],
      maxAccessoryDiscountPct: 80,
    },
  ]);
  assert.equal(badDiscount.ok, false);

  const hidden = resolveBundlesFromCatalog(INITIAL_PRODUCTS, 'all', [
    {
      id: 'bundle-hidden',
      category: 'phones',
      titleEn: 'Hidden Pack',
      titleAr: 'مخفية',
      subtitleEn: '',
      subtitleAr: '',
      baseProductId: 'prod-iphone16promax',
      accessoryProductIds: ['prod-anker737'],
      maxAccessoryDiscountPct: 15,
      heroImageKey: 'iphone_pack',
      enabled: false,
    },
  ]);
  assert.equal(hidden.length, 0);
});
