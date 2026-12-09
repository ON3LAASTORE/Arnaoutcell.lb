import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectRemovedMediaUrls,
  extractAllProductMediaUrls,
  isFirebaseStorageUrl,
  moveGalleryImage,
  removeGalleryImageAt,
  setPrimaryGalleryImage,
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

test('isFirebaseStorageUrl matches Firebase Storage endpoints and ignores external/data URLs', () => {
  assert.equal(
    isFirebaseStorageUrl('https://firebasestorage.googleapis.com/v0/b/bucket/o/test.png?alt=media'),
    true
  );
  assert.equal(isFirebaseStorageUrl('gs://my-app.appspot.com/products/p1.webp'), true);
  assert.equal(isFirebaseStorageUrl('https://my-app.firebasestorage.app/o/pic.jpg'), true);
  assert.equal(isFirebaseStorageUrl('https://images.unsplash.com/photo-1234'), false);
  assert.equal(isFirebaseStorageUrl('data:image/png;base64,AAAA'), false);
});
