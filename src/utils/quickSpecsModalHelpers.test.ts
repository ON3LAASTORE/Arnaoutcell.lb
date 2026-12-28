import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SPECS_GROUP_KEY,
  buildQuickSpecsViewModel,
  extractSpecGroups,
  filterSpecsByGroup,
  normalizeProductSpecs,
} from './quickSpecsModalHelpers';
import { Product } from '../types';

const SAMPLE_PRODUCT: Product = {
  id: 'prod-specs-test',
  sku: 'APL-IP16PM-256',
  barcode: '195949038221',
  name: 'Apple iPhone 16 Pro Max 256GB',
  nameAr: 'آيفون 16 برو ماكس 256 جيجابايت',
  brand: 'Apple',
  category: 'Phones',
  subcategory: 'Flagship Phones',
  originalPrice: 1399,
  price: 1249,
  discountPercentage: 11,
  stock: 2,
  lowStockThreshold: 3,
  images: ['/images/phone.jpg'],
  description:
    'Powered by Apple A18 Pro chip with titanium enclosure, 48MP Fusion camera system with 5x optical zoom, and longest battery life ever in an iPhone.',
  descriptionAr: 'معالج A18 Pro الفائق مع هيكل تيتانيوم وكاميرا 48 ميجابكسل وبطارية تدوم طوال اليوم.',
  specifications: [
    { group: 'Performance', label: 'Chipset', value: 'Apple A18 Pro (3nm)' },
    { group: 'Display', label: 'Display Type', value: '6.9" OLED 120Hz' },
    { group: 'Performance', label: 'RAM', value: '8GB Unified' },
    { group: '   ', label: ' ', value: 'ignored blank label' },
    { group: 'Battery', label: 'Capacity', value: '4685 mAh' },
  ],
  colors: ['Desert Titanium', 'Black Titanium'],
  variants: [
    { id: 'v1', name: '256GB', price: 1249, stock: 2, sku: 'APL-256' },
    { id: 'v2', name: '512GB', price: 1449, stock: 1, sku: 'APL-512' },
    { id: 'v3', name: '256GB', price: 1249, stock: 0, sku: 'APL-256-B' },
  ],
  warrantyMonths: 12,
  isPublished: true,
  rating: 4.9,
  reviewCount: 14,
  createdAt: '2026-09-15',
};

test('normalizeProductSpecs trims values, drops empty rows, and assigns default group', () => {
  const rows = normalizeProductSpecs(
    [
      { group: 'Display', label: ' Size ', value: ' 6.9 inch ' },
      { label: 'Weight', value: '227g' },
      { label: '', value: 'empty label' },
      { label: 'Empty value', value: '   ' },
    ],
    'en'
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].group, 'Display');
  assert.equal(rows[0].label, 'Size');
  assert.equal(rows[0].value, '6.9 inch');
  assert.equal(rows[1].group, 'General');
  assert.equal(rows[1].label, 'Weight');
});

test('extractSpecGroups and filterSpecsByGroup handle case-insensitive unique groups', () => {
  const rows = normalizeProductSpecs(SAMPLE_PRODUCT.specifications, 'en');
  const groups = extractSpecGroups(rows);
  assert.deepEqual(groups, ['Performance', 'Display', 'Battery']);

  assert.equal(filterSpecsByGroup(rows, ALL_SPECS_GROUP_KEY).length, 4);
  const perfRows = filterSpecsByGroup(rows, 'performance');
  assert.equal(perfRows.length, 2);
  assert.equal(perfRows[0].label, 'Chipset');
  assert.equal(perfRows[1].label, 'RAM');
});

test('buildQuickSpecsViewModel exposes groups, pricing, low stock, deduplicated variants, and EN/AR labels', () => {
  const vmEn = buildQuickSpecsViewModel(SAMPLE_PRODUCT, 'en');
  assert.equal(vmEn.hasTechnicalSpecs, true);
  assert.equal(vmEn.showGroupTabs, true);
  assert.deepEqual(vmEn.groups, ['Performance', 'Display', 'Battery']);
  assert.equal(vmEn.isLowStock, true);
  assert.equal(vmEn.stockLabel, 'Low Stock (2 left)');
  assert.equal(vmEn.pricing.formattedSalePrice, '$1249');
  assert.equal(vmEn.pricing.discountPercent, 11);
  assert.equal(vmEn.categoryLabel, 'Phones · Flagship Phones');
  assert.deepEqual(vmEn.variantLabels, ['256GB', '512GB']);
  assert.deepEqual(vmEn.colorNames, ['Desert Titanium', 'Black Titanium']);
  assert.ok(vmEn.coreMetaSpecs.some((m) => m.label === 'Model / SKU' && m.value === 'APL-IP16PM-256'));

  const vmAr = buildQuickSpecsViewModel(SAMPLE_PRODUCT, 'ar');
  assert.equal(vmAr.displayTitle, 'آيفون 16 برو ماكس 256 جيجابايت');
  assert.equal(vmAr.warrantyLabel, 'كفالة 12 شهراً');
  assert.equal(vmAr.stockLabel, 'متوفر (2 قطع فقط)');
});

test('buildQuickSpecsViewModel gracefully falls back to core metadata and summary when specs are empty', () => {
  const bareProduct: Product = {
    ...SAMPLE_PRODUCT,
    id: 'prod-bare',
    specifications: [],
    stock: 0,
    warrantyMonths: 0,
    colors: [],
    variants: [],
  };
  const vm = buildQuickSpecsViewModel(bareProduct, 'en');
  assert.equal(vm.hasTechnicalSpecs, false);
  assert.equal(vm.showGroupTabs, false);
  assert.equal(vm.inStock, false);
  assert.equal(vm.stockLabel, 'Out of Stock');
  assert.equal(vm.warrantyLabel, 'Store Authenticity Guarantee');
  assert.ok(vm.coreMetaSpecs.length >= 4);
  assert.ok(vm.summarySnippet && vm.summarySnippet.includes('Apple A18 Pro'));
});

test('buildQuickSpecsViewModel avoids duplicating metadata rows already present in technical specs', () => {
  const productWithOverlap: Product = {
    ...SAMPLE_PRODUCT,
    specifications: [
      { group: 'General', label: 'Brand', value: 'Apple Inc.' },
      { group: 'General', label: 'Warranty', value: '2 Years Official' },
    ],
  };
  const vm = buildQuickSpecsViewModel(productWithOverlap, 'en');
  assert.equal(
    vm.coreMetaSpecs.some((row) => row.label === 'Brand'),
    false
  );
  assert.equal(
    vm.coreMetaSpecs.some((row) => row.label === 'Warranty'),
    false
  );
});
