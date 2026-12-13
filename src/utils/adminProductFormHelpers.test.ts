import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdminProductRecord,
  sanitizeProductId,
  validateAdminProductForm,
} from './adminProductFormHelpers';
import type { Product } from '../types';

test('sanitizeProductId generates firestore-safe IDs', () => {
  assert.equal(sanitizeProductId('prod-1732600000'), 'prod-1732600000');
  assert.equal(sanitizeProductId('  iPhone 17 / Pro Max! '), 'iPhone-17-Pro-Max');
  assert.match(sanitizeProductId('   ', 12345), /^prod-12345$/);
});

test('validateAdminProductForm rejects missing required fields and invalid numbers', () => {
  const missingResult = validateAdminProductForm({
    name: '   ',
    brand: '',
    category: 'Phones',
    sku: '  ',
    price: -10,
    originalPrice: 100,
    stock: 'abc',
  });

  assert.equal(missingResult.valid, false);
  if (!missingResult.valid) {
    assert.ok(missingResult.errors.some((e) => e.includes('Product name')));
    assert.ok(missingResult.errors.some((e) => e.includes('SKU')));
    assert.ok(missingResult.errors.some((e) => e.includes('Brand')));
    assert.ok(missingResult.errors.some((e) => e.includes('Selling price')));
    assert.ok(missingResult.errors.some((e) => e.includes('Stock quantity')));
  }
});

test('buildAdminProductRecord coerces numeric fields, computes discount, and preserves existing metadata', () => {
  const existing: Product = {
    id: 'prod-existing-1',
    name: 'Old Name',
    brand: 'Apple',
    category: 'Phones',
    sku: 'SKU-OLD',
    originalPrice: 1200,
    price: 1000,
    stock: 4,
    images: ['https://example.com/old.jpg'],
    description: 'Old description',
    specifications: [],
    warrantyMonths: 12,
    isPublished: true,
    rating: 4.8,
    reviewCount: 14,
    soldCount: 22,
    createdAt: '2026-01-01T00:00:00.000Z',
  };

  const built = buildAdminProductRecord(
    {
      name: '  iPhone 17 Pro  ',
      brand: 'Apple',
      category: 'Phones',
      sku: 'OAA-IP17P',
      price: '999',
      originalPrice: '1249',
      stock: '15.4',
      lowStockThreshold: '4',
      warrantyMonths: '24',
      isSpecialOffer: true,
      isFeatured: true,
      isPublished: true,
    },
    { existingProduct: existing, nowMs: 1_750_000_000_000 }
  );

  assert.equal(built.ok, true);
  if (built.ok) {
    assert.equal(built.product.id, 'prod-existing-1');
    assert.equal(built.product.name, 'iPhone 17 Pro');
    assert.equal(built.product.price, 999);
    assert.equal(built.product.originalPrice, 1249);
    assert.equal(built.product.discountPercentage, 20);
    assert.equal(built.product.stock, 15);
    assert.equal(built.product.lowStockThreshold, 4);
    assert.equal(built.product.warrantyMonths, 24);
    assert.equal(built.product.rating, 4.8);
    assert.equal(built.product.reviewCount, 14);
    assert.equal(built.product.soldCount, 22);
    assert.equal(built.product.createdAt, '2026-01-01T00:00:00.000Z');
    assert.equal(built.product.isSpecialOffer, true);
    assert.equal(built.product.isFeatured, true);
    assert.equal(built.product.isPublished, true);
  }
});

test('buildAdminProductRecord preserves intentionally empty images array when all photos are deleted', () => {
  const built = buildAdminProductRecord({
    name: 'No Photo Product',
    brand: 'Apple',
    category: 'Phones',
    sku: 'NO-IMG-1',
    price: 299,
    originalPrice: 299,
    stock: 5,
    images: [],
  });

  assert.equal(built.ok, true);
  if (built.ok) {
    assert.deepEqual(built.product.images, []);
    assert.deepEqual(built.product.mediaFiles, []);
    assert.deepEqual(built.product.attachments, []);
  }
});

test('buildAdminProductRecord uses draftId and preserves ordered mediaFiles with storagePath and attachments', () => {
  const heroUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fdraft-abc%2Fhero.webp?alt=media';
  const galleryUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fdraft-abc%2Fangle.webp?alt=media';
  const pdfUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fdraft-abc%2Fattachments%2Fguide.pdf?alt=media';

  const built = buildAdminProductRecord(
    {
      name: 'MacBook Pro 16',
      brand: 'Apple',
      category: 'Laptops',
      sku: 'MBP-16',
      price: 2499,
      originalPrice: 2699,
      stock: 4,
      images: [heroUrl, galleryUrl],
      mediaFiles: [
        {
          id: 'm2',
          url: galleryUrl,
          storagePath: 'products/draft-abc/angle.webp',
          fileName: 'angle.webp',
          role: 'main',
          order: 0,
          uploadedAt: '2026-12-01T00:00:00.000Z',
          source: 'firebase',
        },
        {
          id: 'm1',
          url: heroUrl,
          storagePath: 'products/draft-abc/hero.webp',
          fileName: 'hero.webp',
          role: 'gallery',
          order: 1,
          uploadedAt: '2026-12-01T00:00:00.000Z',
          source: 'firebase',
        },
      ],
      attachments: [
        {
          id: 'att-1',
          name: 'guide.pdf',
          url: pdfUrl,
          storagePath: 'products/draft-abc/attachments/guide.pdf',
          contentType: 'application/pdf',
          sizeBytes: 42000,
          order: 0,
          uploadedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
    },
    { draftId: 'draft-abc' }
  );

  assert.equal(built.ok, true);
  if (built.ok) {
    assert.equal(built.product.id, 'draft-abc');
    assert.deepEqual(built.product.images, [heroUrl, galleryUrl]);
    assert.equal(built.product.mediaFiles?.length, 2);
    assert.equal(built.product.mediaFiles?.[0].url, heroUrl);
    assert.equal(built.product.mediaFiles?.[0].role, 'main');
    assert.equal(built.product.mediaFiles?.[0].order, 0);
    assert.equal(built.product.mediaFiles?.[1].url, galleryUrl);
    assert.equal(built.product.mediaFiles?.[1].role, 'gallery');
    assert.equal(built.product.mediaFiles?.[1].order, 1);
    assert.equal(built.product.attachments?.length, 1);
    assert.equal(
      built.product.attachments?.[0].storagePath,
      'products/draft-abc/attachments/guide.pdf'
    );
  }
});
