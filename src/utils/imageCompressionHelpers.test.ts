import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GALLERY_IMAGE_INLINE_MAX_DATA_URL_CHARS,
  GALLERY_IMAGE_MAX_DIMENSION,
  GALLERY_IMAGE_TARGET_MAX_BYTES,
  buildCompressionDimensionSteps,
  buildCompressionQualitySteps,
  computeCompressionSavingsPercent,
  computeResizedDimensions,
  estimateDataUrlBinaryBytes,
  formatCompressionSummary,
  isSvgImage,
  replaceFileExtensionForMime,
  shouldCompressGalleryImage,
} from './imageCompressionHelpers';

test('computeResizedDimensions scales down oversized images proportionally and never upscales', () => {
  assert.deepEqual(computeResizedDimensions(4000, 3000, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(computeResizedDimensions(1800, 3600, 1600), { width: 800, height: 1600 });
  assert.deepEqual(computeResizedDimensions(1200, 900, 1600), { width: 1200, height: 900 });
  assert.deepEqual(computeResizedDimensions(800, 600, 1600), { width: 800, height: 600 });
});

test('5-image budget constants stay safely below Vercel 4.5MB body and Firestore 750KB limits', () => {
  // 5 photos at binary max + ~35% base64 JSON expansion must stay under Vercel 4.5MB limit
  assert.ok(GALLERY_IMAGE_TARGET_MAX_BYTES * 5 * 1.37 < 4_500_000);
  // 5 inline fallback data URLs must stay under Firestore 750KB safe ceiling
  assert.ok(GALLERY_IMAGE_INLINE_MAX_DATA_URL_CHARS * 5 <= 750_000);
  assert.equal(GALLERY_IMAGE_MAX_DIMENSION, 1600);
});

test('shouldCompressGalleryImage skips SVGs and already-compact images within dimension cap', () => {
  assert.equal(isSvgImage('image/svg+xml', 'icon.svg'), true);
  assert.equal(
    shouldCompressGalleryImage({
      sizeBytes: 120_000,
      width: 1200,
      height: 1200,
      mimeType: 'image/jpeg',
    }),
    false
  );
  assert.equal(
    shouldCompressGalleryImage({
      sizeBytes: 120_000,
      width: 2400,
      height: 1800,
      mimeType: 'image/jpeg',
    }),
    true
  );
  assert.equal(
    shouldCompressGalleryImage({
      sizeBytes: 600_000,
      width: 1200,
      height: 1200,
      mimeType: 'image/png',
    }),
    true
  );
  assert.equal(
    shouldCompressGalleryImage({
      sizeBytes: 900_000,
      width: 3000,
      height: 3000,
      mimeType: 'image/svg+xml',
      fileName: 'logo.svg',
    }),
    false
  );
});

test('dimension and quality ladders are descending and deduplicated', () => {
  const dims = buildCompressionDimensionSteps(1600);
  assert.deepEqual(dims, [1600, 1280, 1024, 800, 640]);

  const smallDims = buildCompressionDimensionSteps(900);
  assert.deepEqual(smallDims, [900, 800, 640]);

  const lossyQ = buildCompressionQualitySteps(0.84, 'image/webp');
  assert.deepEqual(lossyQ, [0.84, 0.78, 0.7, 0.62, 0.54, 0.45]);
  assert.deepEqual(buildCompressionQualitySteps(0.84, 'image/png'), [1.0]);
});

test('replaceFileExtensionForMime, estimateDataUrlBinaryBytes, and savings formatting work accurately', () => {
  assert.equal(replaceFileExtensionForMime('photo.PNG', 'image/webp'), 'photo.webp');
  assert.equal(replaceFileExtensionForMime('holder.d30.png', 'image/jpeg'), 'holder.d30.jpg');
  assert.equal(replaceFileExtensionForMime('raw', 'image/webp'), 'raw.webp');

  const sampleBytes = Buffer.alloc(1024, 7);
  const sampleDataUrl = `data:image/webp;base64,${sampleBytes.toString('base64')}`;
  assert.equal(estimateDataUrlBinaryBytes(sampleDataUrl), 1024);

  assert.equal(computeCompressionSavingsPercent(2_000_000, 200_000), 90);
  assert.equal(computeCompressionSavingsPercent(100_000, 120_000), 0);

  const summaryEn = formatCompressionSummary(
    {
      wasOptimized: true,
      originalBytes: 2 * 1024 * 1024,
      compressedBytes: 200 * 1024,
      width: 1600,
      height: 1200,
      savingsPercent: 90,
    },
    'en'
  );
  assert.match(summaryEn, /2\.00 MB → 200\.0 KB · 1600×1200 \(-90%\)/);

  const summaryAr = formatCompressionSummary(
    {
      wasOptimized: true,
      originalBytes: 2 * 1024 * 1024,
      compressedBytes: 200 * 1024,
      width: 1600,
      height: 1200,
      savingsPercent: 90,
    },
    'ar'
  );
  assert.match(summaryAr, /تم التحسين: 2\.00 MB ← 200\.0 KB · 1600×1200 \(-90%\)/);
  assert.equal(
    formatCompressionSummary(
      { wasOptimized: false, originalBytes: 1000, compressedBytes: 1000, savingsPercent: 0 },
      'en'
    ),
    ''
  );
});
