import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInventoryCategoryTabs,
  getNextCategoryTabIndex,
  resolveActiveCategoryTabLabel,
  toCategoryTabSlug,
} from './productCategoryTabsHelpers';
import { INITIAL_CATEGORIES, INITIAL_PRODUCTS } from '../data/initialData';
import type { Category, Product } from '../types';

const sampleCategories: Category[] = [
  {
    id: 'cat-phones',
    name: 'Phones',
    nameAr: 'الهواتف الذكية',
    slug: 'phones',
    iconName: 'Smartphone',
    featured: true,
    displayOrder: 1,
  },
  {
    id: 'cat-laptops',
    name: 'Laptops',
    nameAr: 'أجهزة اللابتوب',
    slug: 'laptops',
    iconName: 'Laptop',
    featured: true,
    displayOrder: 2,
  },
  {
    id: 'cat-tablets',
    name: 'Tablets',
    nameAr: 'الأجهزة اللوحية',
    slug: 'tablets',
    iconName: 'Tablet',
    featured: true,
    displayOrder: 3,
  },
];

const makeProduct = (overrides: Partial<Product>): Product => ({
  id: 'p-1',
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

test('buildInventoryCategoryTabs puts All first and includes only categories with published inventory', () => {
  const products: Product[] = [
    makeProduct({ id: 'p1', category: 'Phones' }),
    makeProduct({ id: 'p2', category: 'Phones' }),
    makeProduct({ id: 'p3', category: 'Laptops' }),
    makeProduct({ id: 'p4', category: 'Tablets', isPublished: false }),
  ];

  const tabs = buildInventoryCategoryTabs(products, sampleCategories);

  assert.equal(tabs.length, 3);
  assert.deepEqual(
    tabs.map((t) => ({ slug: t.slug, labelEn: t.labelEn, count: t.count })),
    [
      { slug: null, labelEn: 'All', count: 3 },
      { slug: 'phones', labelEn: 'Phones', count: 2 },
      { slug: 'laptops', labelEn: 'Laptops', count: 1 },
    ]
  );
});

test('buildInventoryCategoryTabs includes custom inventory categories absent from canonical categories list', () => {
  const products: Product[] = [
    makeProduct({ id: 'p1', category: 'Phones' }),
    makeProduct({ id: 'p2', category: 'Audio' }),
    makeProduct({ id: 'p3', category: 'Screen Protectors' }),
  ];

  const tabs = buildInventoryCategoryTabs(products, sampleCategories);
  const slugs = tabs.map((t) => t.slug);

  assert.equal(tabs[0].count, 3);
  assert.ok(slugs.includes('phones'));
  assert.ok(slugs.includes('audio'));
  assert.ok(slugs.includes('screen-protectors'));

  const audioTab = tabs.find((t) => t.slug === 'audio');
  assert.equal(audioTab?.labelEn, 'Audio');
  assert.equal(audioTab?.count, 1);
});

test('buildInventoryCategoryTabs retains an externally selected empty category so active state stays visible', () => {
  const products: Product[] = [makeProduct({ id: 'p1', category: 'Phones' })];
  const tabs = buildInventoryCategoryTabs(products, sampleCategories, 'tablets');

  const tabletsTab = tabs.find((t) => t.slug === 'tablets');
  assert.ok(tabletsTab);
  assert.equal(tabletsTab.count, 0);
  assert.equal(tabletsTab.labelAr, 'الأجهزة اللوحية');
});

test('buildInventoryCategoryTabs covers every published product in INITIAL_PRODUCTS', () => {
  const tabs = buildInventoryCategoryTabs(INITIAL_PRODUCTS, INITIAL_CATEGORIES);
  const publishedCount = INITIAL_PRODUCTS.filter((p) => p.isPublished !== false).length;

  assert.equal(tabs[0].slug, null);
  assert.equal(tabs[0].count, publishedCount);

  const categorySum = tabs.slice(1).reduce((sum, tab) => sum + tab.count, 0);
  assert.equal(categorySum, publishedCount);
  assert.ok(tabs.some((t) => t.slug === 'phones' && t.count >= 1));
  assert.ok(tabs.some((t) => t.slug === 'laptops' && t.count >= 1));
});

test('resolveActiveCategoryTabLabel resolves localized English and Arabic labels', () => {
  const tabs = buildInventoryCategoryTabs(INITIAL_PRODUCTS, INITIAL_CATEGORIES);
  assert.equal(resolveActiveCategoryTabLabel(tabs, 'phones', 'en'), 'Phones');
  assert.equal(resolveActiveCategoryTabLabel(tabs, 'phones', 'ar'), 'الهواتف الذكية');
  assert.equal(resolveActiveCategoryTabLabel(tabs, 'audio', 'en'), 'Audio');
  assert.equal(resolveActiveCategoryTabLabel(tabs, null, 'en'), null);
});

test('toCategoryTabSlug normalizes category strings cleanly', () => {
  assert.equal(toCategoryTabSlug('Charging & Power'), 'charging-power');
  assert.equal(toCategoryTabSlug('  Screen Protectors '), 'screen-protectors');
});

test('getNextCategoryTabIndex supports LTR, RTL, wrap-around, Home, and End keys', () => {
  assert.equal(getNextCategoryTabIndex(0, 'ArrowRight', 4, false), 1);
  assert.equal(getNextCategoryTabIndex(3, 'ArrowRight', 4, false), 0);
  assert.equal(getNextCategoryTabIndex(0, 'ArrowLeft', 4, false), 3);
  assert.equal(getNextCategoryTabIndex(1, 'ArrowLeft', 4, true), 2);
  assert.equal(getNextCategoryTabIndex(1, 'ArrowRight', 4, true), 0);
  assert.equal(getNextCategoryTabIndex(2, 'Home', 4, false), 0);
  assert.equal(getNextCategoryTabIndex(1, 'End', 4, false), 3);
  assert.equal(getNextCategoryTabIndex(1, 'Enter', 4, false), null);
});
