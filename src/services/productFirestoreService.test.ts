import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanProductForFirestore, mapFirestoreDocToProduct } from './productFirestoreService';
import { cleanCategoryForFirestore } from './categoryFirestoreService';
import type { Category, Product } from '../types';

test('cleanProductForFirestore preserves warrantyMonths: 0 and enforces firestore.rules bounds', () => {
  const dirtyProduct: Product = {
    id: 'prod-test-1',
    name: '  ' + 'X'.repeat(300) + '  ',
    brand: '   ',
    category: '  ' + 'C'.repeat(90) + ' ',
    sku: '',
    price: -25,
    originalPrice: 5_000_000,
    discountPercentage: 150,
    stock: Number.NaN,
    lowStockThreshold: -4,
    images: [],
    description: '',
    specifications: [],
    colors: [],
    warrantyMonths: 0,
    isSpecialOffer: false,
    isFeatured: true,
    isNewArrival: true,
    isBestSeller: false,
    isPublished: true,
    rating: 9,
    reviewCount: -2,
    createdAt: '',
  };

  const cleaned = cleanProductForFirestore(dirtyProduct);
  assert.equal(cleaned.warrantyMonths, 0);
  assert.equal(String(cleaned.name).length, 255);
  assert.equal(cleaned.brand, 'ON ALAA STORE');
  assert.equal(String(cleaned.category).length, 64);
  assert.equal(cleaned.sku, 'prod-test-1');
  assert.equal(cleaned.price, 0);
  assert.equal(cleaned.originalPrice, 1_000_000);
  assert.equal(cleaned.discountPercentage, 100);
  assert.equal(cleaned.stock, 0);
  assert.equal(cleaned.lowStockThreshold, 0);
  assert.equal(cleaned.rating, 5);
  assert.equal(cleaned.reviewCount, 0);
  assert.deepEqual(cleaned.images, []);

  const roundTripped = mapFirestoreDocToProduct('prod-test-1', cleaned);
  assert.equal(roundTripped.warrantyMonths, 0);
  assert.deepEqual(roundTripped.images, []);
});

test('cleanCategoryForFirestore generates non-empty valid slug for Arabic-only category names', () => {
  const arabicCategory: Category = {
    id: 'cat-arabic-1',
    name: 'هواتف ذكية',
    nameAr: 'هواتف ذكية',
    slug: '',
    iconName: 'Smartphone',
    displayOrder: 1,
    subcategories: ['أندرويد'],
  };

  const cleaned = cleanCategoryForFirestore(arabicCategory);
  assert.equal(cleaned.id, 'cat-arabic-1');
  assert.equal(cleaned.slug, 'cat-arabic-1');
  assert.equal(cleaned.name, 'هواتف ذكية');
});

test('cleanProductForFirestore and mapFirestoreDocToProduct round-trip Firebase Storage mediaFiles and attachments in order', () => {
  const mainUrl =
    'https://firebasestorage.googleapis.com/v0/b/gen-lang-client-0031383285.firebasestorage.app/o/products%2Fp99%2Fmain.webp?alt=media&token=1';
  const secondUrl =
    'https://firebasestorage.googleapis.com/v0/b/gen-lang-client-0031383285.firebasestorage.app/o/products%2Fp99%2Fsecond.webp?alt=media&token=2';
  const manualUrl =
    'https://firebasestorage.googleapis.com/v0/b/gen-lang-client-0031383285.firebasestorage.app/o/products%2Fp99%2Fattachments%2Fmanual.pdf?alt=media&token=3';

  const product: Product = {
    id: 'p99',
    name: 'Galaxy S26 Ultra',
    brand: 'Samsung',
    category: 'Phones',
    sku: 'SAM-S26U',
    price: 1299,
    originalPrice: 1399,
    discountPercentage: 7,
    stock: 8,
    lowStockThreshold: 2,
    images: [mainUrl, secondUrl],
    mediaFiles: [
      {
        id: 'm1',
        url: mainUrl,
        storagePath: 'products/p99/main.webp',
        fileName: 'main.webp',
        contentType: 'image/webp',
        sizeBytes: 120000,
        role: 'main',
        order: 0,
        uploadedAt: '2026-12-01T00:00:00.000Z',
        source: 'firebase',
      },
      {
        id: 'm2',
        url: secondUrl,
        storagePath: 'products/p99/second.webp',
        fileName: 'second.webp',
        contentType: 'image/webp',
        sizeBytes: 98000,
        role: 'gallery',
        order: 1,
        uploadedAt: '2026-12-01T00:00:00.000Z',
        source: 'firebase',
      },
    ],
    attachments: [
      {
        id: 'att-1',
        name: 'manual.pdf',
        url: manualUrl,
        storagePath: 'products/p99/attachments/manual.pdf',
        contentType: 'application/pdf',
        sizeBytes: 512000,
        order: 0,
        uploadedAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    description: 'Flagship phone',
    specifications: [],
    warrantyMonths: 12,
    isSpecialOffer: false,
    isFeatured: true,
    isNewArrival: true,
    isBestSeller: false,
    isPublished: true,
    rating: 5,
    reviewCount: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
  };

  const cleaned = cleanProductForFirestore(product);
  assert.deepEqual(cleaned.images, [mainUrl, secondUrl]);
  assert.ok(Array.isArray(cleaned.mediaFiles));
  assert.equal((cleaned.mediaFiles as Array<{ storagePath: string }>)[0].storagePath, 'products/p99/main.webp');
  assert.equal((cleaned.mediaFiles as Array<{ storagePath: string }>)[1].storagePath, 'products/p99/second.webp');
  assert.ok(Array.isArray(cleaned.attachments));
  assert.equal(
    (cleaned.attachments as Array<{ storagePath: string }>)[0].storagePath,
    'products/p99/attachments/manual.pdf'
  );

  const hydrated = mapFirestoreDocToProduct('p99', cleaned);
  assert.deepEqual(hydrated.images, [mainUrl, secondUrl]);
  assert.equal(hydrated.mediaFiles?.length, 2);
  assert.equal(hydrated.mediaFiles?.[0].url, mainUrl);
  assert.equal(hydrated.mediaFiles?.[1].url, secondUrl);
  assert.equal(hydrated.attachments?.length, 1);
  assert.equal(hydrated.attachments?.[0].url, manualUrl);
  assert.equal(hydrated.attachments?.[0].storagePath, 'products/p99/attachments/manual.pdf');
});
