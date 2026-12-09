import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BRAND_SHOWCASE_SPRING,
  buildBrandCardMotionVariants,
  buildBrandShowcaseBanners,
  buildBrandsEmptyStateCopy,
} from './brandShowcaseHelpers';
import { Brand, Product } from '../types';

const BRANDS: Brand[] = [
  {
    id: 'b-apple',
    name: 'Apple',
    logo: '/images/flagship_phone_studio_1796822590299.jpg',
    description: 'iPhones, iPads and Macs',
    featured: true,
    productCount: 38,
  },
  {
    id: 'b-sony',
    name: 'Sony',
    logo: '/images/anc_headphones_studio_1796822590636.jpg',
    description: 'Audio and PlayStation',
    featured: true,
    productCount: 21,
  },
  {
    id: 'b-hoco',
    name: 'Hoco',
    logo: 'https://example.com/hoco-logo.jpg',
    description: 'Everyday cables and stands',
    featured: false,
    productCount: 12,
  },
];

const PRODUCTS: Product[] = [
  {
    id: 'p-iphone16',
    sku: 'APL-16PM',
    name: 'iPhone 16 Pro Max',
    nameAr: 'آيفون 16 برو ماكس',
    brand: 'Apple',
    category: 'Smartphones',
    price: 1149,
    originalPrice: 1249,
    stock: 6,
    images: ['/images/tecno_spark_black_1795262250150.jpg'],
    description: 'Flagship Apple iPhone',
    specifications: [],
    warrantyMonths: 12,
    isPublished: true,
    isBestSeller: true,
    rating: 5,
    reviewCount: 4,
    createdAt: '2026-01-01',
  },
  {
    id: 'p-airpods',
    sku: 'APL-APP2',
    name: 'AirPods Pro 2',
    brand: 'Apple',
    category: 'Audio',
    price: 229,
    originalPrice: 249,
    stock: 10,
    images: ['/images/cat_banner_audio_1794926015357.jpg'],
    description: 'Active Noise Cancellation earbuds',
    specifications: [],
    warrantyMonths: 12,
    isPublished: true,
    isSpecialOffer: true,
    rating: 5,
    reviewCount: 2,
    createdAt: '2026-01-02',
  },
  {
    id: 'p-hidden-apple',
    sku: 'APL-OLD',
    name: 'Unpublished Apple Item',
    brand: 'Apple',
    category: 'Smartphones',
    price: 500,
    originalPrice: 500,
    stock: 0,
    images: ['/images/tecno_spark_gray_1795262247676.jpg'],
    description: 'Hidden product',
    specifications: [],
    warrantyMonths: 12,
    isPublished: false,
    rating: 4,
    reviewCount: 0,
    createdAt: '2026-01-03',
  },
];

test('buildBrandShowcaseBanners matches live published products first and deduplicates images', () => {
  const items = buildBrandShowcaseBanners(BRANDS, PRODUCTS, {
    visualsPerBrand: 3,
    lang: 'en',
  });

  assert.equal(items.length, 3);
  const apple = items[0];
  assert.equal(apple.displayName, 'Apple');
  assert.equal(apple.itemCount, 38);
  assert.equal(apple.productVisuals.length, 3);
  assert.equal(apple.productVisuals[0].imageUrl, '/images/tecno_spark_black_1795262250150.jpg');
  assert.equal(apple.productVisuals[1].imageUrl, '/images/cat_banner_audio_1794926015357.jpg');
  // Unpublished item is excluded; 3rd slot falls back cleanly without duplicating URLs
  assert.notEqual(apple.productVisuals[2].imageUrl, '/images/tecno_spark_gray_1795262247676.jpg');
  const uniqueUrls = new Set(apple.productVisuals.map((v) => v.imageUrl));
  assert.equal(uniqueUrls.size, 3);
  // External brand logo on Hoco is stripped and replaced with local fallback
  const hoco = items[2];
  assert.ok(hoco.brand.logo.startsWith('/'));
  assert.equal(hoco.brand.logo.startsWith('http'), false);
});

test('buildBrandShowcaseBanners respects featuredOnly and limit options and Arabic labels', () => {
  const limited = buildBrandShowcaseBanners(BRANDS, PRODUCTS, {
    featuredOnly: true,
    limit: 2,
    lang: 'ar',
  });

  assert.equal(limited.length, 2);
  assert.ok(limited.every((item) => item.brand.featured));
  assert.ok(limited[0].ariaLabel.includes('Apple'));
  assert.ok(limited[0].ariaLabel.includes('منتج'));
});

test('buildBrandCardMotionVariants configures spring physics, LTR/RTL arrow offsets, and staggered slots', () => {
  const enVariants = buildBrandCardMotionVariants({ lang: 'en', enableSpringHover: true });
  assert.equal(enVariants.card.hover.y, -4);
  assert.equal(enVariants.card.hover.scale, 1.012);
  assert.equal(enVariants.card.hover.transition?.type, BRAND_SHOWCASE_SPRING.type);
  assert.equal(enVariants.arrow.hover.x, 7);

  const slot0 = enVariants.getSlotVariants(0);
  const slot1 = enVariants.getSlotVariants(1);
  const slot2 = enVariants.getSlotVariants(2);
  assert.equal(slot0.hover.rotate, -1.5);
  assert.equal(slot1.hover.y, -7);
  assert.equal(slot1.hover.scale, 1.06);
  assert.equal(slot2.hover.rotate, 1.5);
  assert.equal(slot2.hover.transition?.delay, 0.05);

  const arVariants = buildBrandCardMotionVariants({ lang: 'ar', enableSpringHover: true });
  assert.equal(arVariants.arrow.hover.x, -7);
});

test('buildBrandCardMotionVariants disables transforms when reducedMotion is true or spring is off', () => {
  const reduced = buildBrandCardMotionVariants({ reducedMotion: true, enableSpringHover: true });
  assert.equal(reduced.card.hover.y, 0);
  assert.equal(reduced.card.hover.scale, 1);
  assert.equal(reduced.arrow.hover.x, 0);
  assert.equal(reduced.getSlotVariants(1).hover.y, 0);

  const disabled = buildBrandCardMotionVariants({ enableSpringHover: false });
  assert.equal(disabled.card.hover.y, 0);
  assert.equal(disabled.card.tap.scale, 1);
  assert.equal(disabled.getSlotVariants(2).hover.rotate, 0);
});

test('buildBrandsEmptyStateCopy returns helpful copy and Browse All Products CTA for empty and search-miss states', () => {
  const noBrandsEn = buildBrandsEmptyStateCopy({ lang: 'en', searchQuery: '', totalBrandsCount: 0 });
  assert.equal(noBrandsEn.title, 'No Brands Currently Available');
  assert.equal(noBrandsEn.browseProductsLabel, 'Browse All Products');
  assert.equal(noBrandsEn.showClearSearch, false);

  const noSearchMatchEn = buildBrandsEmptyStateCopy({ lang: 'en', searchQuery: '  Nokiatest  ', totalBrandsCount: 10 });
  assert.equal(noSearchMatchEn.title, 'No Matching Brands Found');
  assert.ok(noSearchMatchEn.description.includes('Nokiatest'));
  assert.equal(noSearchMatchEn.browseProductsLabel, 'Browse All Products');
  assert.equal(noSearchMatchEn.showClearSearch, true);

  const noBrandsAr = buildBrandsEmptyStateCopy({ lang: 'ar', searchQuery: '', totalBrandsCount: 0 });
  assert.equal(noBrandsAr.browseProductsLabel, 'تصفح جميع المنتجات');
  assert.equal(noBrandsAr.showClearSearch, false);
});
