import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFirestoreProductImagePatch,
  buildProductStoragePath,
  computeUploadProgress,
  formatFirebaseStorageErrorMessage,
  isPublicProductImageUrl,
  mapUploadedImageUrlToProductImages,
  sanitizeStorageFileName,
  shouldFallbackToStoreServerUpload,
} from './firebaseStorageUploadHelpers';
import { DEFAULT_FULL_RES_FALLBACK_IMAGE, resolveFullResolutionImageUrl } from './imageResolutionHelpers';
import { Product } from '../types';

const LOCAL_UPLOAD_MEDIA_URL = '/api/catalog/media/prod-img-12345-hero.webp';
const EXTERNAL_FIREBASE_URL =
  'https://firebasestorage.googleapis.com/v0/b/gen-lang-client-0031383285.firebasestorage.app/o/products%2Fprod-123%2Fhero.webp?alt=media&token=abc123-def456';

function createSampleProduct(overrides?: Partial<Product>): Product {
  return {
    id: 'prod-123',
    name: 'iPhone 17 Pro',
    nameAr: 'آيفون 17 برو',
    brand: 'Apple',
    category: 'Phones',
    sku: 'OAA-IP17P',
    price: 1199,
    originalPrice: 1299,
    discountPercentage: 8,
    stock: 12,
    lowStockThreshold: 3,
    images: ['/images/tecno_spark_black_1795262250150.jpg'],
    description: 'Flagship smartphone',
    descriptionAr: 'هاتف رائد',
    specifications: [],
    colors: [
      { id: 'color-black', name: 'Black Titanium', hex: '#111827', imageUrl: '' },
      { id: 'color-desert', name: 'Desert Titanium', hex: '#C2A88B', imageUrl: '' },
    ],
    colorImages: {},
    variants: [
      { id: 'v1', name: '256GB', price: 1199, stock: 6, sku: 'OAA-IP17P-256', color: 'Black Titanium' },
    ],
    isSpecialOffer: false,
    isFeatured: true,
    isNewArrival: true,
    isBestSeller: false,
    isPublished: true,
    warrantyMonths: 12,
    rating: 5,
    reviewCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('sanitizeStorageFileName normalizes filenames and keeps supported extensions', () => {
  assert.equal(sanitizeStorageFileName('My Phone Photo (1).PNG'), 'my-phone-photo-1.png');
  assert.equal(sanitizeStorageFileName('banner image.webp'), 'banner-image.webp');
  assert.equal(sanitizeStorageFileName('unsafe/../../file.exe'), 'unsafe-file.jpg');
  assert.equal(sanitizeStorageFileName(''), 'product-image.jpg');
});

test('buildProductStoragePath scopes uploads under products/{productId}/ cleanly', () => {
  const pathWithId = buildProductStoragePath('OAA IP17P', 'Hero Shot.JPG', 1770000000000, 'x9y8');
  assert.equal(pathWithId, 'products/OAA-IP17P/1770000000000-x9y8-hero-shot.jpg');

  const draftPath = buildProductStoragePath(undefined, 'test.png', 1770000000001, 'k1m2');
  assert.equal(draftPath, 'products/draft-uploads/1770000000001-k1m2-test.png');
  const attachmentPath = buildProductStoragePath(
    'OAA IP17P',
    'User Manual (v2).PDF',
    1770000000002,
    'a1b2',
    'attachments'
  );
  assert.equal(
    attachmentPath,
    'products/OAA-IP17P/attachments/1770000000002-a1b2-user-manual-v2.pdf'
  );
});

test('computeUploadProgress computes clamped 0..100 percentages safely', () => {
  assert.deepEqual(computeUploadProgress(0, 0), {
    percent: 0,
    bytesTransferred: 0,
    totalBytes: 0,
  });

  assert.deepEqual(computeUploadProgress(325, 1000), {
    percent: 33,
    bytesTransferred: 325,
    totalBytes: 1000,
  });

  assert.deepEqual(computeUploadProgress(1500, 1000), {
    percent: 100,
    bytesTransferred: 1000,
    totalBytes: 1000,
  });

  assert.deepEqual(computeUploadProgress(-50, 1000), {
    percent: 0,
    bytesTransferred: 0,
    totalBytes: 1000,
  });
});

test('local uploaded media paths and trusted Firebase Storage URLs pass validation while untrusted external URLs are rejected', () => {
  assert.equal(isPublicProductImageUrl(LOCAL_UPLOAD_MEDIA_URL), true);
  assert.equal(resolveFullResolutionImageUrl(LOCAL_UPLOAD_MEDIA_URL), LOCAL_UPLOAD_MEDIA_URL);
  assert.equal(isPublicProductImageUrl(EXTERNAL_FIREBASE_URL), true);
  assert.equal(resolveFullResolutionImageUrl(EXTERNAL_FIREBASE_URL), EXTERNAL_FIREBASE_URL);
  assert.equal(
    isPublicProductImageUrl('https://images.unsplash.com/photo-1695048133142-1a20484d2569'),
    false
  );
  assert.equal(
    resolveFullResolutionImageUrl('https://images.unsplash.com/photo-1695048133142-1a20484d2569'),
    ''
  );
});

test('mapUploadedImageUrlToProductImages replaces untouched placeholder on new drafts and supports primary promotion', () => {
  const draftWithFallback = [DEFAULT_FULL_RES_FALLBACK_IMAGE];
  const afterDraftUpload = mapUploadedImageUrlToProductImages(draftWithFallback, LOCAL_UPLOAD_MEDIA_URL, {
    isNewDraft: true,
  });
  assert.deepEqual(afterDraftUpload, [LOCAL_UPLOAD_MEDIA_URL]);

  const existing = ['/images/tecno_spark_black_1795262250150.jpg', '/images/tecno_spark_gray_1795262247676.jpg'];
  const appended = mapUploadedImageUrlToProductImages(existing, LOCAL_UPLOAD_MEDIA_URL);
  assert.deepEqual(appended, [
    '/images/tecno_spark_black_1795262250150.jpg',
    '/images/tecno_spark_gray_1795262247676.jpg',
    LOCAL_UPLOAD_MEDIA_URL,
  ]);

  const promoted = mapUploadedImageUrlToProductImages(appended, LOCAL_UPLOAD_MEDIA_URL, {
    setAsPrimary: true,
  });
  assert.deepEqual(promoted, [
    LOCAL_UPLOAD_MEDIA_URL,
    '/images/tecno_spark_black_1795262250150.jpg',
    '/images/tecno_spark_gray_1795262247676.jpg',
  ]);
});

test('buildFirestoreProductImagePatch maps Firebase/local URL and storagePath to images, mediaFiles, and color variant fields', () => {
  const product = createSampleProduct();
  const patch = buildFirestoreProductImagePatch(product, EXTERNAL_FIREBASE_URL, {
    setAsPrimary: true,
    targetColorName: 'Black Titanium',
    uploadedMedia: {
      id: 'media-fb-1',
      url: EXTERNAL_FIREBASE_URL,
      storagePath: 'products/prod-123/hero.webp',
      fileName: 'hero.webp',
      role: 'main',
      order: 0,
      uploadedAt: '2026-12-01T00:00:00.000Z',
      source: 'firebase',
    },
  });

  assert.deepEqual(patch.nextImages, [EXTERNAL_FIREBASE_URL, '/images/tecno_spark_black_1795262250150.jpg']);
  assert.equal(patch.nextColorImages['Black Titanium'], EXTERNAL_FIREBASE_URL);
  const firstColor = patch.nextColors?.[0];
  assert.equal(
    typeof firstColor === 'object' && firstColor !== null ? firstColor.imageUrl : '',
    EXTERNAL_FIREBASE_URL
  );
  assert.equal(patch.nextVariants?.[0]?.image, EXTERNAL_FIREBASE_URL);
  assert.equal(patch.nextMediaFiles[0]?.storagePath, 'products/prod-123/hero.webp');
  assert.equal(patch.nextMediaFiles[0]?.role, 'main');
  assert.deepEqual(patch.firestorePatch.images, patch.nextImages);
  assert.ok(Array.isArray(patch.firestorePatch.mediaFiles));
  assert.equal(
    (patch.firestorePatch.colorImages as Record<string, string>)['Black Titanium'],
    EXTERNAL_FIREBASE_URL
  );
});

test('formatFirebaseStorageErrorMessage produces actionable messages for Firebase Storage error codes', () => {
  assert.match(
    formatFirebaseStorageErrorMessage({ code: 'storage/unauthorized' }),
    /Permission denied/i
  );
  assert.match(
    formatFirebaseStorageErrorMessage({ code: 'storage/unauthenticated' }),
    /authentication is required/i
  );
  assert.match(
    formatFirebaseStorageErrorMessage({ code: 'storage/canceled' }),
    /canceled/i
  );
  assert.match(
    formatFirebaseStorageErrorMessage({ code: 'storage/retry-limit-exceeded' }),
    /timed out/i
  );
  assert.match(
    formatFirebaseStorageErrorMessage(
      { code: 'storage/unknown' },
      'gen-lang-client-0031383285.firebasestorage.app'
    ),
    /Firebase Console/i
  );
  assert.match(
    formatFirebaseStorageErrorMessage({ code: 'storage/bucket-not-found' }),
    /store server fallback/i
  );
});

test('mapUploadedImageUrlToProductImages replaces placeholder photos even when editing existing products', () => {
  const editWithFallback = [DEFAULT_FULL_RES_FALLBACK_IMAGE, '/images/tecno_spark_gray_1795262247676.jpg'];
  const afterEditUpload = mapUploadedImageUrlToProductImages(editWithFallback, LOCAL_UPLOAD_MEDIA_URL, {
    isNewDraft: false,
  });
  assert.deepEqual(afterEditUpload, ['/images/tecno_spark_gray_1795262247676.jpg', LOCAL_UPLOAD_MEDIA_URL]);

  const editOnlyFallback = [DEFAULT_FULL_RES_FALLBACK_IMAGE];
  const promotedOrFirst = mapUploadedImageUrlToProductImages(editOnlyFallback, LOCAL_UPLOAD_MEDIA_URL, {
    isNewDraft: false,
  });
  assert.deepEqual(promotedOrFirst, [LOCAL_UPLOAD_MEDIA_URL]);
});

test('shouldFallbackToStoreServerUpload detects unprovisioned/unauthenticated Storage errors without swallowing user cancelation', () => {
  assert.equal(shouldFallbackToStoreServerUpload({ code: 'storage/unknown' }), true);
  assert.equal(shouldFallbackToStoreServerUpload({ code: 'storage/bucket-not-found' }), true);
  assert.equal(shouldFallbackToStoreServerUpload({ code: 'storage/no-default-bucket' }), true);
  assert.equal(shouldFallbackToStoreServerUpload({ code: 'storage/unauthenticated' }), true);
  assert.equal(shouldFallbackToStoreServerUpload({ code: 'storage/unauthorized' }), true);
  assert.equal(shouldFallbackToStoreServerUpload(new Error('HTTP 404 Not Found')), true);
  assert.equal(shouldFallbackToStoreServerUpload({ code: 'storage/canceled' }), false);
  assert.equal(shouldFallbackToStoreServerUpload({ code: 'storage/invalid-file' }), false);
});
