import test from 'node:test';
import assert from 'node:assert/strict';
import type { Category, Product } from '../types';
import {
  buildHomeCategoryTabs,
  filterHomeProductsByCategory,
  getPublishedHomeProducts,
} from './homeProductsHelpers';

function makeProduct(overrides: Partial<Product> & { id: string; name: string; category: string }): Product {
  return {
    brand: 'ON ALAA',
    sku: overrides.id,
    originalPrice: 100,
    price: 90,
    stock: 5,
    images: [],
    description: '',
    specifications: [],
    warrantyMonths: 12,
    isFeatured: false,
    isNewArrival: false,
    isBestSeller: false,
    isSpecialOffer: false,
    isPublished: true,
    rating: 5,
    reviewCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const sampleCategories: Category[] = [
  { id: 'c1', name: 'Phones', nameAr: 'الهواتف الذكية', slug: 'phones', image: '', description: '', iconName: 'Smartphone', displayOrder: 1 },
  { id: 'c2', name: 'Audio', nameAr: 'الصوتيات', slug: 'audio', image: '', description: '', iconName: 'Headphones', displayOrder: 2 },
];

test('getPublishedHomeProducts excludes unpublished items and orders in-stock first stably', () => {
  const input = [
    makeProduct({ id: 'p1', name: 'OOS Phone', category: 'phones', stock: 0 }),
    makeProduct({ id: 'p2', name: 'Hidden', category: 'phones', stock: 10, isPublished: false }),
    makeProduct({ id: 'p3', name: 'In Stock A', category: 'audio', stock: 2 }),
    makeProduct({ id: 'p4', name: 'In Stock B', category: 'phones', stock: 8 }),
  ];

  const result = getPublishedHomeProducts(input);
  assert.deepEqual(
    result.map((p) => p.id),
    ['p3', 'p4', 'p1']
  );
});

test('buildHomeCategoryTabs returns All plus top categories localized in EN and AR', () => {
  const input = [
    makeProduct({ id: 'p1', name: 'Phone 1', category: 'phones' }),
    makeProduct({ id: 'p2', name: 'Phone 2', category: 'Phones' }),
    makeProduct({ id: 'p3', name: 'Earbuds', category: 'audio' }),
  ];

  const enTabs = buildHomeCategoryTabs(input, sampleCategories, 'en', 5);
  assert.equal(enTabs[0].key, 'all');
  assert.equal(enTabs[0].count, 3);
  assert.equal(enTabs[1].key, 'phones');
  assert.equal(enTabs[1].label, 'Phones');
  assert.equal(enTabs[1].count, 2);

  const arTabs = buildHomeCategoryTabs(input, sampleCategories, 'ar', 5);
  assert.equal(arTabs[0].label, 'الكل');
  assert.equal(arTabs[1].label, 'الهواتف الذكية');
  assert.equal(arTabs[2].label, 'الصوتيات');
});

test('filterHomeProductsByCategory matches all or normalized category slug/name', () => {
  const input = [
    makeProduct({ id: 'p1', name: 'Phone 1', category: 'Phones' }),
    makeProduct({ id: 'p2', name: 'Earbuds', category: 'audio' }),
  ];

  assert.equal(filterHomeProductsByCategory(input, 'all', sampleCategories).length, 2);
  assert.deepEqual(
    filterHomeProductsByCategory(input, 'phones', sampleCategories).map((p) => p.id),
    ['p1']
  );
  assert.deepEqual(
    filterHomeProductsByCategory(input, 'Audio', sampleCategories).map((p) => p.id),
    ['p2']
  );
});
