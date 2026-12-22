import test from 'node:test';
import assert from 'node:assert/strict';
import type { Product } from '../types';
import type { UploadedMediaLibraryItem } from './catalogMediaLibraryHelpers';
import {
  applyMediaItemToProduct,
  isMediaItemAttachedToProduct,
} from './bulkMediaAttachHelpers';

const baseProduct: Product = {
  id: 'prod-test-1',
  name: 'Test Phone',
  nameAr: 'هاتف اختبار',
  brand: 'Apple',
  category: 'smartphones',
  price: 999,
  originalPrice: 1099,
  stock: 5,
  rating: 4.9,
  reviewCount: 10,
  images: ['/images/existing-1.jpg', '/images/existing-2.jpg'],
  description: 'Test description',
  descriptionAr: 'وصف',
  specifications: [],
  isFeatured: false,
  isSpecialOffer: false,
  isNewArrival: false,
  isPublished: true,
  warrantyMonths: 12,
  sku: 'TEST-1',
  createdAt: '2026-12-22T00:00:00.000Z',
};

const imageItem: UploadedMediaLibraryItem = {
  fileName: 'prod-img-1700000000000-new.jpg',
  url: '/api/catalog/media/prod-img-1700000000000-new.jpg',
  sizeBytes: 24576,
  uploadedAtMs: 1700000000000,
  mimeType: 'image/jpeg',
  source: 'media',
  kind: 'image',
};

const pdfItem: UploadedMediaLibraryItem = {
  fileName: 'prod-att-1700000000000-abcd1234-spec-sheet.pdf',
  url: '/api/catalog/attachments/prod-att-1700000000000-abcd1234-spec-sheet.pdf',
  sizeBytes: 51200,
  uploadedAtMs: 1700000000000,
  mimeType: 'application/pdf',
  source: 'attachment',
  kind: 'file',
};

test('applyMediaItemToProduct appends image immutably and syncs mediaFiles', () => {
  assert.equal(isMediaItemAttachedToProduct(baseProduct, imageItem), false);

  const result = applyMediaItemToProduct(baseProduct, imageItem, {
    nowIso: '2026-12-22T00:00:00.000Z',
  });
  assert.equal(result.changed, true);
  assert.equal(result.reason, 'attached');
  assert.deepEqual(result.product.images, [
    '/images/existing-1.jpg',
    '/images/existing-2.jpg',
    imageItem.url,
  ]);
  assert.equal(result.product.mediaFiles?.length, 3);
  // Original product remains untouched
  assert.equal(baseProduct.images.length, 2);
});

test('applyMediaItemToProduct promotes image to primary when setAsPrimary is true', () => {
  const attached = applyMediaItemToProduct(baseProduct, imageItem).product;
  assert.equal(isMediaItemAttachedToProduct(attached, imageItem), true);

  // Repeating without setAsPrimary is a no-op
  const noop = applyMediaItemToProduct(attached, imageItem);
  assert.equal(noop.changed, false);
  assert.equal(noop.reason, 'already_attached');

  // Repeating with setAsPrimary promotes to index 0
  const promoted = applyMediaItemToProduct(attached, imageItem, { setAsPrimary: true });
  assert.equal(promoted.changed, true);
  assert.equal(promoted.reason, 'promoted');
  assert.equal(promoted.product.images[0], imageItem.url);
  assert.equal(promoted.product.mediaFiles?.[0].role, 'main');

  // Repeating again as primary is a no-op
  const alreadyPrimary = applyMediaItemToProduct(promoted.product, imageItem, {
    setAsPrimary: true,
  });
  assert.equal(alreadyPrimary.changed, false);
});

test('applyMediaItemToProduct attaches non-image document to attachments without duplicates', () => {
  assert.equal(isMediaItemAttachedToProduct(baseProduct, pdfItem), false);

  const res1 = applyMediaItemToProduct(baseProduct, pdfItem, {
    nowIso: '2026-12-22T00:00:00.000Z',
  });
  assert.equal(res1.changed, true);
  assert.equal(res1.reason, 'attached');
  assert.equal(res1.product.attachments?.length, 1);
  assert.equal(res1.product.attachments?.[0].name, 'spec-sheet.pdf');
  assert.equal(res1.product.attachments?.[0].url, pdfItem.url);
  assert.equal(res1.product.images.length, 2);

  assert.equal(isMediaItemAttachedToProduct(res1.product, pdfItem), true);
  const res2 = applyMediaItemToProduct(res1.product, pdfItem);
  assert.equal(res2.changed, false);
  assert.equal(res2.reason, 'already_attached');
});
