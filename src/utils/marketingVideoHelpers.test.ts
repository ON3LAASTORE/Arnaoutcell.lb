import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACEFAST_E71_VIDEO_PATH,
  findMatchingProductIdForVideoPreset,
  isAcefastE71Product,
  LOCAL_MARKETING_VIDEO_PRESETS,
  resolveLinkedProductForVideo,
  slugifyLocalVideoFilename,
} from './marketingVideoHelpers';
import { Product } from '../types';

function makeProduct(overrides: Partial<Product>): Product {
  return {
    id: 'prod-test',
    name: 'Test Product',
    nameAr: 'منتج',
    brand: 'TestBrand',
    category: 'Accessories',
    sku: 'TEST-1',
    price: 29,
    stock: 5,
    description: '',
    descriptionAr: '',
    images: ['/images/flagship_phone_studio_1796822590299.jpg'],
    specifications: [],
    isPublished: true,
    isFeatured: false,
    isNewArrival: false,
    isBestSeller: false,
    isSpecialOffer: false,
    rating: 4.9,
    reviewCount: 0,
    reviews: [],
    createdAt: '2026-01-01',
    ...overrides,
  } as Product;
}

test('slugifyLocalVideoFilename normalizes uploaded names and maps ACEFAST E71 aliases', () => {
  assert.equal(slugifyLocalVideoFilename('acefast E71 holder (1).mp4'), ACEFAST_E71_VIDEO_PATH);
  assert.equal(
    slugifyLocalVideoFilename('C:\\Downloads\\acefast_E71_holder__1__b1e017d5.mp4'),
    ACEFAST_E71_VIDEO_PATH
  );
  assert.equal(slugifyLocalVideoFilename('My New Demo Video!.MP4'), '/videos/my-new-demo-video.mp4');
  assert.equal(slugifyLocalVideoFilename('demo-clip.webm'), '/videos/demo-clip.webm');
});

test('presets use strictly local /videos/ and /images/ paths', () => {
  for (const preset of LOCAL_MARKETING_VIDEO_PRESETS) {
    assert.ok(preset.videoUrl.startsWith('/videos/'));
    assert.ok(preset.thumbnail.startsWith('/images/'));
    assert.ok(!/^https?:\/\//i.test(preset.videoUrl));
  }
});

test('isAcefastE71Product and findMatchingProductIdForVideoPreset match ACEFAST E71 listings', () => {
  const products = [
    makeProduct({ id: 'prod-1', name: 'Apple iPhone 16 Pro Max', brand: 'Apple', sku: 'IP16PM' }),
    makeProduct({
      id: 'prod-e71',
      name: 'ACEFAST E71 magnetic detachable phone grip',
      brand: 'ACEFAST',
      sku: 'ACE-E71',
    }),
  ];

  assert.equal(isAcefastE71Product(products[0]), false);
  assert.equal(isAcefastE71Product(products[1]), true);
  assert.equal(findMatchingProductIdForVideoPreset(products, 'acefast-e71'), 'prod-e71');
});

test('resolveLinkedProductForVideo prefers explicit id and falls back to ACEFAST E71 match', () => {
  const products = [
    makeProduct({ id: 'prod-1', name: 'Sony WH-1000XM5', brand: 'Sony', sku: 'XM5' }),
    makeProduct({
      id: 'prod-e71',
      name: 'ACEFAST E71 magnetic detachable phone grip',
      brand: 'ACEFAST',
      sku: 'ACE-E71',
    }),
  ];

  assert.equal(
    resolveLinkedProductForVideo(
      { linkedProductIds: ['prod-1'], videoUrl: ACEFAST_E71_VIDEO_PATH, title: 'Custom' },
      products
    )?.id,
    'prod-1'
  );

  assert.equal(
    resolveLinkedProductForVideo(
      { linkedProductIds: [], videoUrl: ACEFAST_E71_VIDEO_PATH, title: 'Hands-on' },
      products
    )?.id,
    'prod-e71'
  );
});
