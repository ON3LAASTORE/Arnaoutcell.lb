import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInventoryBrandChips,
  formatCatalogPageTitle,
  isBrandChipActive,
  resolveNextBrandFilterSelection,
  toBrandChipSlug,
} from './brandFilterChipsHelpers';
import { INITIAL_BRANDS, INITIAL_CATEGORIES, INITIAL_PRODUCTS } from '../data/initialData';
import type { Brand, Product } from '../types';

const makeProduct = (overrides: Partial<Product>): Product => ({
  id: 'prod-test',
  name: 'Test Device',
  nameAr: 'جهاز تجريبي',
  brand: 'Apple',
  category: 'Phones',
  sku: 'SKU-TEST',
  originalPrice: 550,
  price: 500,
  stock: 5,
  images: [],
  description: 'Test',
  specifications: [],
  colors: [],
  warrantyMonths: 12,
  isPublished: true,
  rating: 4.8,
  reviewCount: 0,
  createdAt: '2026-01-01',
  ...overrides,
});

const sampleBrands: Brand[] = [
  { id: 'b-apple', name: 'Apple', logo: '', description: '', featured: true, productCount: 10 },
  { id: 'b-samsung', name: 'Samsung', logo: '', description: '', featured: true, productCount: 10 },
  { id: 'b-anker', name: 'Anker', logo: '', description: '', featured: true, productCount: 10 },
  { id: 'b-greenlion', name: 'Green Lion', logo: '', description: '', featured: true, productCount: 10 },
];

test('buildInventoryBrandChips prepends All Brands and excludes unpublished or zero-stock brands', () => {
  const products: Product[] = [
    makeProduct({ id: 'p1', brand: 'Samsung', category: 'Phones' }),
    makeProduct({ id: 'p2', brand: 'Samsung', category: 'Phones' }),
    makeProduct({ id: 'p3', brand: 'Apple', category: 'Phones' }),
    makeProduct({ id: 'p4', brand: 'Anker', category: 'Power Banks' }),
    makeProduct({ id: 'p5', brand: 'Green Lion', category: 'Smartwatches', isPublished: false }),
  ];

  const chips = buildInventoryBrandChips(products, sampleBrands);
  assert.equal(chips[0].brandName, null);
  assert.equal(chips[0].labelEn, 'All Brands');
  assert.equal(chips[0].labelAr, 'كافة الماركات');
  assert.equal(chips[0].count, 4);

  assert.deepEqual(
    chips.slice(1).map((c) => ({ brandName: c.brandName, count: c.count })),
    [
      { brandName: 'Samsung', count: 2 },
      { brandName: 'Apple', count: 1 },
      { brandName: 'Anker', count: 1 },
    ]
  );
});

test('buildInventoryBrandChips scopes counts cleanly to the active category and preserves external active brand', () => {
  const chipsPhones = buildInventoryBrandChips(INITIAL_PRODUCTS, INITIAL_BRANDS, {
    categories: INITIAL_CATEGORIES,
    selectedCategorySlug: 'phones',
  });

  const allInPhones = chipsPhones[0].count;
  const sumBrandCountsInPhones = chipsPhones.slice(1).reduce((s, c) => s + c.count, 0);
  assert.equal(allInPhones, sumBrandCountsInPhones);
  assert.ok(chipsPhones.some((c) => c.brandName === 'Apple' && c.count >= 1));
  assert.ok(chipsPhones.some((c) => c.brandName === 'Samsung' && c.count >= 1));

  // If external selected brand has 0 items inside the scoped category, keep its chip visible
  const chipsWithExternal = buildInventoryBrandChips(INITIAL_PRODUCTS, INITIAL_BRANDS, {
    categories: INITIAL_CATEGORIES,
    selectedCategorySlug: 'phones',
    selectedBrandName: 'Logitech',
  });
  const logitechChip = chipsWithExternal.find((c) => c.brandName === 'Logitech');
  assert.ok(logitechChip);
  assert.equal(logitechChip.count, 0);
});

test('resolveNextBrandFilterSelection enables one-tap select and one-tap toggle off', () => {
  assert.equal(resolveNextBrandFilterSelection(null, 'Apple'), 'Apple');
  assert.equal(resolveNextBrandFilterSelection('Apple', 'Samsung'), 'Samsung');
  assert.equal(resolveNextBrandFilterSelection('Apple', 'Apple'), null);
  assert.equal(resolveNextBrandFilterSelection('Apple', 'apple'), null);
  assert.equal(resolveNextBrandFilterSelection('Apple', null), null);
});

test('isBrandChipActive matches active state case-insensitively', () => {
  assert.equal(isBrandChipActive(null, null), true);
  assert.equal(isBrandChipActive(null, 'Apple'), false);
  assert.equal(isBrandChipActive('Apple', 'apple'), true);
  assert.equal(isBrandChipActive('Samsung', 'Apple'), false);
});

test('toBrandChipSlug generates stable URL/testid-safe slugs', () => {
  assert.equal(toBrandChipSlug('Green Lion'), 'green-lion');
  assert.equal(toBrandChipSlug('  UGREEN  '), 'ugreen');
});

test('formatCatalogPageTitle combines active category, brand, and search query cleanly', () => {
  assert.equal(
    formatCatalogPageTitle({
      resolvedCategoryTitle: 'Phones',
      selectedBrandName: 'Apple',
      searchQuery: '',
      activeScopeLabel: null,
      lang: 'en',
    }),
    'Phones · Apple'
  );
  assert.equal(
    formatCatalogPageTitle({
      resolvedCategoryTitle: null,
      selectedBrandName: 'Samsung',
      searchQuery: '',
      activeScopeLabel: null,
      lang: 'en',
    }),
    'Samsung Tech Catalog'
  );
  assert.equal(
    formatCatalogPageTitle({
      resolvedCategoryTitle: null,
      selectedBrandName: null,
      searchQuery: '',
      activeScopeLabel: null,
      lang: 'ar',
    }),
    'كافة المنتجات والإلكترونيات'
  );
});
