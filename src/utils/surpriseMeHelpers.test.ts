import test from 'node:test';
import assert from 'node:assert/strict';
import { Product, Category } from '../types';
import {
  SURPRISE_MAX_GLOBE_TILES,
  buildEditorialCardDisplay,
  buildEligibleGiftCategories,
  computeFibonacciSphereAndGridLayout,
  easeInOutCubic,
  filterInStockGiftProducts,
  getSurpriseCopy,
  pickRandomEligibleCategory,
  selectGlobeTileProducts,
  shouldBypassSurpriseGlobe,
} from './surpriseMeHelpers';

function makeProduct(overrides: Partial<Product> & { id: string; category: string }): Product {
  return {
    name: `Product ${overrides.id}`,
    brand: 'TestBrand',
    sku: `SKU-${overrides.id}`,
    originalPrice: 200,
    price: 150,
    stock: 5,
    images: [`/images/${overrides.id}.jpg`],
    description: 'Test description',
    specifications: [],
    warrantyMonths: 12,
    isPublished: true,
    rating: 4.8,
    reviewCount: 4,
    createdAt: '2026-10-01',
    ...overrides,
  };
}

const SAMPLE_CATEGORIES: Category[] = [
  { id: 'c1', name: 'Phones', nameAr: 'الهواتف الذكية', slug: 'phones', iconName: 'Smartphone', displayOrder: 1 },
  { id: 'c2', name: 'Audio', nameAr: 'الصوتيات', slug: 'audio', iconName: 'Headphones', displayOrder: 2 },
  { id: 'c3', name: 'Laptops', nameAr: 'أجهزة اللابتوب', slug: 'laptops', iconName: 'Laptop', displayOrder: 3 },
];

test('filterInStockGiftProducts excludes out-of-stock and unpublished items', () => {
  const input = [
    makeProduct({ id: 'p1', category: 'Phones', stock: 3, isPublished: true }),
    makeProduct({ id: 'p2', category: 'Phones', stock: 0, isPublished: true }),
    makeProduct({ id: 'p3', category: 'Phones', stock: -2, isPublished: true }),
    makeProduct({ id: 'p4', category: 'Phones', stock: 10, isPublished: false }),
  ];
  const result = filterInStockGiftProducts(input);
  assert.deepEqual(
    result.map((p) => p.id),
    ['p1']
  );
});

test('buildEligibleGiftCategories requires at least 4 in-stock items per category', () => {
  const input = [
    // Phones: 4 in-stock -> eligible
    makeProduct({ id: 'ph1', category: 'Phones', stock: 2 }),
    makeProduct({ id: 'ph2', category: 'Phones', stock: 1 }),
    makeProduct({ id: 'ph3', category: 'Phones', stock: 5 }),
    makeProduct({ id: 'ph4', category: 'Phones', stock: 3 }),
    makeProduct({ id: 'ph5', category: 'Phones', stock: 0 }), // out of stock ignored
    // Audio: 3 in-stock -> NOT eligible
    makeProduct({ id: 'au1', category: 'Audio', stock: 4 }),
    makeProduct({ id: 'au2', category: 'Audio', stock: 4 }),
    makeProduct({ id: 'au3', category: 'Audio', stock: 4 }),
    makeProduct({ id: 'au4', category: 'Audio', stock: 0 }), // out of stock ignored
    // Laptops: 5 in-stock -> eligible (sorted first)
    makeProduct({ id: 'lp1', category: 'Laptops', stock: 1 }),
    makeProduct({ id: 'lp2', category: 'Laptops', stock: 1 }),
    makeProduct({ id: 'lp3', category: 'Laptops', stock: 1 }),
    makeProduct({ id: 'lp4', category: 'Laptops', stock: 1 }),
    makeProduct({ id: 'lp5', category: 'Laptops', stock: 1 }),
  ];

  const eligible = buildEligibleGiftCategories(input, SAMPLE_CATEGORIES);
  assert.equal(eligible.length, 2);
  assert.equal(eligible[0].slug, 'laptops');
  assert.equal(eligible[0].nameAr, 'أجهزة اللابتوب');
  assert.equal(eligible[0].products.length, 5);
  assert.equal(eligible[1].slug, 'phones');
  assert.equal(eligible[1].products.length, 4);
});

test('pickRandomEligibleCategory excludes previous category when multiple exist', () => {
  const eligible = [
    { slug: 'phones', nameEn: 'Phones', nameAr: 'الهواتف', products: [] },
    { slug: 'audio', nameEn: 'Audio', nameAr: 'الصوتيات', products: [] },
  ];

  // Even when randomFn returns 0 (which normally hits 'phones'), excluding 'phones' must select 'audio'
  const next = pickRandomEligibleCategory(eligible, 'phones', () => 0);
  assert.equal(next?.slug, 'audio');

  // With only 1 category, returns that single category gracefully
  const single = [eligible[0]];
  assert.equal(pickRandomEligibleCategory(single, 'phones', () => 0.5)?.slug, 'phones');
  assert.equal(pickRandomEligibleCategory([], null), null);
});

test('selectGlobeTileProducts caps at 40 tiles and fills evenly when catalog is smaller', () => {
  const large = Array.from({ length: 65 }, (_, i) =>
    makeProduct({ id: `p-${i}`, category: 'Phones', images: [`/images/item-${i}.jpg`] })
  );
  assert.equal(selectGlobeTileProducts(large).length, SURPRISE_MAX_GLOBE_TILES);

  const small = [
    makeProduct({ id: 's1', category: 'Phones', images: ['/images/s1.jpg'] }),
    makeProduct({ id: 's2', category: 'Phones', images: ['/images/s2.jpg'] }),
  ];
  const filled = selectGlobeTileProducts(small, 12);
  assert.equal(filled.length, 12);
});

test('computeFibonacciSphereAndGridLayout produces finite sphere and centered grid positions', () => {
  const items = Array.from({ length: 8 }, (_, i) =>
    makeProduct({ id: `g-${i}`, category: 'Phones' })
  );
  const layout = computeFibonacciSphereAndGridLayout(items, { radius: 1.6, gridCols: 4 });
  assert.equal(layout.length, 8);
  for (const tile of layout) {
    assert.ok(tile.spherePos.every((v) => Number.isFinite(v)));
    assert.ok(tile.gridPos.every((v) => Number.isFinite(v)));
    assert.ok(tile.staggerDelay >= 0 && tile.staggerDelay <= 1);
  }
  // Symmetric X positions on row 0
  assert.equal(layout[0].gridPos[0], -layout[3].gridPos[0]);
});

test('easeInOutCubic satisfies boundary and midpoint properties', () => {
  assert.equal(easeInOutCubic(-0.5), 0);
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(1), 1);
  assert.equal(easeInOutCubic(1.5), 1);
  assert.ok(easeInOutCubic(0.25) < 0.25);
  assert.ok(easeInOutCubic(0.75) > 0.75);
});

test('buildEditorialCardDisplay formats EN/AR titles, RAM/ROM variants, colors, USD and LBP pricing', () => {
  const phone = makeProduct({
    id: 'ph-flagship',
    name: 'Flagship Phone 5G',
    nameAr: 'هاتف رائد 5G',
    category: 'Phones',
    price: 500,
    originalPrice: 600,
    discountPercentage: 17,
    stock: 9,
    colors: ['Titanium Black', 'Silver'],
    specifications: [
      { group: 'Memory', label: 'RAM', value: '12GB' },
      { group: 'Memory', label: 'Internal Storage', value: '256GB' },
    ],
  });

  const en = buildEditorialCardDisplay(phone, 'en', 89500);
  assert.equal(en.title, 'Flagship Phone 5G');
  assert.equal(en.formattedPrice, '$500');
  assert.equal(en.formattedOriginalPrice, '$600');
  assert.equal(en.variantSummary, '12GB / 256GB · 2 colors');
  assert.equal(en.formattedLbpPrice, '44,750,000 L.L.');

  const ar = buildEditorialCardDisplay(phone, 'ar', 89500);
  assert.equal(ar.title, 'هاتف رائد 5G');
  assert.equal(ar.variantSummary, '12GB / 256GB · 2 ألوان');
  assert.equal(ar.formattedLbpPrice, '44,750,000 ل.ل');
});

test('shouldBypassSurpriseGlobe and getSurpriseCopy respect WebGL, reduced motion, and EN/AR', () => {
  assert.equal(shouldBypassSurpriseGlobe({ webglSupported: true, prefersReducedMotion: false }), false);
  assert.equal(shouldBypassSurpriseGlobe({ webglSupported: false, prefersReducedMotion: false }), true);
  assert.equal(shouldBypassSurpriseGlobe({ webglSupported: true, prefersReducedMotion: true }), true);
  assert.equal(
    shouldBypassSurpriseGlobe({ webglSupported: true, prefersReducedMotion: false, contextLost: true }),
    true
  );

  assert.equal(getSurpriseCopy('en').triggerLabel, 'Surprise me');
  assert.equal(getSurpriseCopy('ar').triggerLabel, 'فاجئني');
  assert.equal(getSurpriseCopy('en').rerollCta, 'Surprise me again');
  assert.equal(getSurpriseCopy('ar').rerollCta, 'فاجئني مرة أخرى');
});
