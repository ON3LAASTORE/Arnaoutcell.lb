import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectRemovedMediaTargets,
  collectRemovedMediaUrls,
  extractAllProductMediaUrls,
  extractStoragePathFromFirebaseUrl,
  isFirebaseStorageUrl,
  moveGalleryImage,
  removeGalleryImageAt,
  setPrimaryGalleryImage,
  syncMediaFilesWithGalleryAndColors,
} from './productMediaHelpers';
import type { Product } from '../types';

test('removeGalleryImageAt deletes target photo and auto-promotes next photo when primary is removed', () => {
  const initial = ['/images/tecno_spark_black_1795262250150.jpg', '/images/tecno_spark_gray_1795262247676.jpg', '/images/tecno_spark_orange_1795262248472.jpg'];
  const afterRemovePrimary = removeGalleryImageAt(initial, 0);
  assert.deepEqual(afterRemovePrimary, ['/images/tecno_spark_gray_1795262247676.jpg', '/images/tecno_spark_orange_1795262248472.jpg']);

  const afterRemoveLast = removeGalleryImageAt(['/images/tecno_spark_gray_1795262247676.jpg'], 0);
  assert.deepEqual(afterRemoveLast, []);
});

test('setPrimaryGalleryImage promotes chosen photo to index 0 without losing others', () => {
  const initial = ['/images/tecno_spark_black_1795262250150.jpg', '/images/tecno_spark_gray_1795262247676.jpg', '/images/tecno_spark_orange_1795262248472.jpg'];
  assert.deepEqual(setPrimaryGalleryImage(initial, 2), [
    '/images/tecno_spark_orange_1795262248472.jpg',
    '/images/tecno_spark_black_1795262250150.jpg',
    '/images/tecno_spark_gray_1795262247676.jpg',
  ]);
  assert.deepEqual(setPrimaryGalleryImage(initial, 0), initial);
});

test('moveGalleryImage swaps positions safely and ignores out-of-range moves', () => {
  const initial = ['a.jpg', 'b.jpg', 'c.jpg'];
  assert.deepEqual(moveGalleryImage(initial, 0, 2), ['b.jpg', 'c.jpg', 'a.jpg']);
  assert.deepEqual(moveGalleryImage(initial, 2, 1), ['a.jpg', 'c.jpg', 'b.jpg']);
  assert.deepEqual(moveGalleryImage(initial, -1, 1), initial);
});

test('collectRemovedMediaUrls identifies removed local catalog media assets and ignores external URLs', () => {
  const prev: Partial<Product> = {
    images: [
      '/api/catalog/media/prod-img-1.jpg',
      '/api/catalog/media/prod-img-2.jpg',
      'https://images.unsplash.com/photo-1234',
    ],
    colorImages: {
      Black: '/api/catalog/media/prod-img-2.jpg',
      Blue: '/api/catalog/media/prod-img-blue.jpg',
    },
  };
  const next: Partial<Product> = {
    images: [],
    colorImages: {
      Black: '/api/catalog/media/prod-img-2.jpg',
    },
  };

  assert.equal(extractAllProductMediaUrls(prev).length, 3);
  const removed = collectRemovedMediaUrls(prev, next);
  assert.deepEqual(removed, [
    '/api/catalog/media/prod-img-1.jpg',
    '/api/catalog/media/prod-img-blue.jpg',
  ]);
});

test('isFirebaseStorageUrl and extractStoragePathFromFirebaseUrl handle Firebase Storage URLs and gs:// paths', () => {
  const fbUrl =
    'https://firebasestorage.googleapis.com/v0/b/gen-lang-client-0031383285.firebasestorage.app/o/products%2Fp1%2Fattachments%2Fmanual.pdf?alt=media&token=xyz';
  assert.equal(isFirebaseStorageUrl(fbUrl), true);
  assert.equal(extractStoragePathFromFirebaseUrl(fbUrl), 'products/p1/attachments/manual.pdf');
  assert.equal(isFirebaseStorageUrl('gs://my-app.appspot.com/products/p1.webp'), true);
  assert.equal(
    extractStoragePathFromFirebaseUrl('gs://my-app.appspot.com/products/p1.webp'),
    'products/p1.webp'
  );
  assert.equal(isFirebaseStorageUrl('https://my-app.firebasestorage.app/o/pic.jpg'), true);
  assert.equal(isFirebaseStorageUrl('https://images.unsplash.com/photo-1234'), false);
  assert.equal(isFirebaseStorageUrl('data:image/png;base64,AAAA'), false);
});

test('collectRemovedMediaTargets tracks deleted images and attachments with storagePath metadata', () => {
  const imgKeepUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp1%2Fkeep.jpg?alt=media';
  const imgDelUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp1%2Fdel.jpg?alt=media';
  const attDelUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp1%2Fattachments%2Fspec.pdf?alt=media';

  const prev: Partial<Product> = {
    images: [imgKeepUrl, imgDelUrl],
    mediaFiles: [
      {
        id: 'm1',
        url: imgKeepUrl,
        storagePath: 'products/p1/keep.jpg',
        fileName: 'keep.jpg',
        role: 'main',
        order: 0,
        uploadedAt: '2026-12-01T00:00:00.000Z',
        source: 'firebase',
      },
      {
        id: 'm2',
        url: imgDelUrl,
        storagePath: 'products/p1/del.jpg',
        fileName: 'del.jpg',
        role: 'gallery',
        order: 1,
        uploadedAt: '2026-12-01T00:00:00.000Z',
        source: 'firebase',
      },
    ],
    attachments: [
      {
        id: 'a1',
        name: 'spec.pdf',
        url: attDelUrl,
        storagePath: 'products/p1/attachments/spec.pdf',
        order: 0,
        uploadedAt: '2026-12-01T00:00:00.000Z',
      },
    ],
  };

  const next: Partial<Product> = {
    images: [imgKeepUrl],
    mediaFiles: [prev.mediaFiles![0]],
    attachments: [],
  };

  const removed = collectRemovedMediaTargets(prev, next);
  assert.deepEqual(
    removed.map((r) => r.storagePath),
    ['products/p1/del.jpg', 'products/p1/attachments/spec.pdf']
  );
});

test('syncMediaFilesWithGalleryAndColors reorders roles and retains storagePath and color images', () => {
  const url1 =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp1%2Fone.webp?alt=media';
  const url2 =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp1%2Ftwo.webp?alt=media';
  const colorUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp1%2Fgold.webp?alt=media';

  const synced = syncMediaFilesWithGalleryAndColors({
    existingMediaFiles: [
      {
        id: 'm1',
        url: url1,
        storagePath: 'products/p1/one.webp',
        fileName: 'one.webp',
        role: 'main',
        order: 0,
        uploadedAt: '2026-12-01T00:00:00.000Z',
        source: 'firebase',
      },
    ],
    images: [url2, url1],
    colorImages: { Gold: colorUrl },
  });

  assert.equal(synced.length, 3);
  assert.equal(synced[0].url, url2);
  assert.equal(synced[0].role, 'main');
  assert.equal(synced[0].order, 0);
  assert.equal(synced[0].storagePath, 'products/p1/two.webp');
  assert.equal(synced[1].url, url1);
  assert.equal(synced[1].role, 'gallery');
  assert.equal(synced[1].order, 1);
  assert.equal(synced[1].storagePath, 'products/p1/one.webp');
  assert.equal(synced[2].url, colorUrl);
  assert.equal(synced[2].role, 'color');
  assert.equal(synced[2].colorName, 'Gold');
  assert.equal(synced[2].storagePath, 'products/p1/gold.webp');
});
