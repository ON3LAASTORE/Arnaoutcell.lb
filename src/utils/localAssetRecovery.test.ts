import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProductImageCandidates,
  clearBundledLocalAssetsForTesting,
  getBundledCategoryFallbackImage,
  getBundledLocalAssetUrl,
  isLocalOrBundledAssetPath,
  LOCAL_SAFE_FALLBACK_ASSET,
  normalizeLocalAssetPath,
  recoverProductLocalImages,
  registerBundledLocalAssets,
} from './localAssetRecovery';
import { Product } from '../types';

function makeBaseProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-tecno-spark-50c',
    name: 'Tecno Spark 50C',
    nameAr: 'تكنو سبارك 50C',
    brand: 'Tecno',
    category: 'Phones',
    sku: 'TEC-SPK50C',
    originalPrice: 220,
    price: 190,
    discountPercentage: 14,
    stock: 15,
    lowStockThreshold: 3,
    images: [],
    description: 'Smartphone',
    specifications: [],
    warrantyMonths: 12,
    isFeatured: true,
    isPublished: true,
    rating: 4.9,
    reviewCount: 0,
    reviews: [],
    createdAt: '2026-11-18',
    ...overrides,
  };
}

test('normalizeLocalAssetPath repairs broken prefixes, slashes, and known filename extensions', () => {
  clearBundledLocalAssetsForTesting();
  assert.equal(
    normalizeLocalAssetPath('public\\images\\tecno_spark_black_1795262250150.JPG'),
    '/images/tecno_spark_black_1795262250150.jpg'
  );
  assert.equal(
    normalizeLocalAssetPath('./images/tecno_spark_gray_1795262247676.jpeg'),
    '/images/tecno_spark_gray_1795262247676.jpg'
  );
  assert.equal(
    normalizeLocalAssetPath('https://old-preview.example.com/images/tecno_spark_burgundy_1795262248491.jpg'),
    '/images/tecno_spark_burgundy_1795262248491.jpg'
  );
  assert.equal(
    normalizeLocalAssetPath('https://old-preview.example.com/api/catalog/media/prod-img-123.jpg'),
    '/api/catalog/media/prod-img-123.jpg'
  );
  assert.equal(
    normalizeLocalAssetPath('api/catalog/media/prod-img-999.webp'),
    '/api/catalog/media/prod-img-999.webp'
  );
  assert.equal(
    normalizeLocalAssetPath('public/videos/oppo-reno16-series-5g.mp4'),
    '/videos/oppo-reno16-series-5g.mp4'
  );
  assert.equal(
    normalizeLocalAssetPath('https://images.unsplash.com/photo-1610945265064-0e34e5519bbf'),
    'https://images.unsplash.com/photo-1610945265064-0e34e5519bbf'
  );
  assert.equal(
    normalizeLocalAssetPath('/api/catalog/media/prod-img-1795961016432-c30e08d82b6f.webp'),
    '/api/catalog/media/prod-img-1796038084421-3d7aab380708.jpg'
  );
  assert.equal(
    normalizeLocalAssetPath('https://old-preview.example.com/api/catalog/media/prod-img-1795961016432-c30e08d82b6f.webp'),
    '/api/catalog/media/prod-img-1796038084421-3d7aab380708.jpg'
  );
  assert.equal(
    normalizeLocalAssetPath('/api/catalog/media/prod-img-1796314744503-483d7a5c7c64.jpg'),
    '/api/catalog/media/prod-img-1796569703502-a29177000f73.jpg'
  );
  assert.equal(
    normalizeLocalAssetPath('https://assets.mixkit.co/videos/preview/mixkit-hands-holding-a-modern-smartphone-with-a-blank-green-screen-42999-large.mp4'),
    '/videos/oppo-reno16-series-5g.mp4'
  );
});

test('recoverProductLocalImages restores missing/inline-fallback local images without overwriting prices or stock', () => {
  clearBundledLocalAssetsForTesting();
  const seed = makeBaseProduct({
    images: [
      '/images/tecno_spark_black_1795262250150.jpg',
      '/images/tecno_spark_gray_1795262247676.jpg',
    ],
    colorImages: {
      Black: '/images/tecno_spark_black_1795262250150.jpg',
      Gray: '/images/tecno_spark_gray_1795262247676.jpg',
    },
  });

  const placeholderUrl = 'https://images.unsplash.com/photo-1598327105666-5b89351aff97';
  const brokenRecord = makeBaseProduct({
    price: 175, // Admin discounted price must be preserved!
    stock: 4, // Live stock count must be preserved!
    images: ['data:image/jpeg;base64,inlinefallback'],
    colors: [
      { id: 'black', name: 'Black', hex: '#111111', imageUrl: '' },
      { id: 'gray', name: 'Gray', hex: '#777777', imageUrl: placeholderUrl },
    ],
    colorImages: {},
  });

  const result = recoverProductLocalImages(brokenRecord, seed, placeholderUrl);
  assert.equal(result.changed, true);
  assert.equal(result.product.price, 175);
  assert.equal(result.product.stock, 4);
  assert.deepEqual(result.product.images, [
    '/images/tecno_spark_black_1795262250150.jpg',
    '/images/tecno_spark_gray_1795262247676.jpg',
  ]);
  assert.equal(
    result.product.colorImages?.Black,
    '/images/tecno_spark_black_1795262250150.jpg'
  );
  assert.deepEqual(result.product.colors, [
    {
      id: 'black',
      name: 'Black',
      hex: '#111111',
      imageUrl: '/images/tecno_spark_black_1795262250150.jpg',
    },
    {
      id: 'gray',
      name: 'Gray',
      hex: '#777777',
      imageUrl: '/images/tecno_spark_gray_1795262247676.jpg',
    },
  ]);
});

test('recoverProductLocalImages never overwrites valid custom uploaded images on server media paths', () => {
  clearBundledLocalAssetsForTesting();
  const seed = makeBaseProduct({
    images: ['/images/tecno_spark_black_1795262250150.jpg'],
  });
  const customRecord = makeBaseProduct({
    images: ['/api/catalog/media/prod-img-custom-1.webp'],
  });
  const result = recoverProductLocalImages(customRecord, seed);
  assert.equal(result.changed, false);
  assert.deepEqual(result.product.images, ['/api/catalog/media/prod-img-custom-1.webp']);
});

test('registerBundledLocalAssets supplies Vite-bundled copies and category fallbacks safely', () => {
  clearBundledLocalAssetsForTesting();
  registerBundledLocalAssets({
    'tecno_spark_black_1795262250150.jpg': '/assets/tecno_spark_black-abc123.jpg',
    'theme:phones': '/assets/cat_banner_phones-xyz789.jpg',
  });

  assert.equal(
    getBundledLocalAssetUrl('/images/tecno_spark_black_1795262250150.jpg'),
    '/assets/tecno_spark_black-abc123.jpg'
  );
  assert.equal(
    getBundledCategoryFallbackImage('Phones'),
    '/assets/cat_banner_phones-xyz789.jpg'
  );
  assert.equal(isLocalOrBundledAssetPath('/images/tecno_spark_black_1795262250150.jpg'), true);
  assert.equal(isLocalOrBundledAssetPath('https://images.unsplash.com/photo-123'), false);

  const candidates = buildProductImageCandidates(
    makeBaseProduct({
      category: 'Phones',
      images: ['/images/tecno_spark_black_1795262250150.jpg'],
    }),
    '/images/tecno_spark_black_1795262250150.jpg',
    'Phones'
  );
  assert.deepEqual(candidates, [
    '/images/tecno_spark_black_1795262250150.jpg',
    '/assets/tecno_spark_black-abc123.jpg',
    '/assets/cat_banner_phones-xyz789.jpg',
    LOCAL_SAFE_FALLBACK_ASSET,
  ]);
  clearBundledLocalAssetsForTesting();
});
