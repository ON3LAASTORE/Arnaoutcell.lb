import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNextGenResponsiveSources,
  buildImageSrcSetAttributes,
  resolveImageLoadingConfig,
  resolveExplicitImageDimensions,
  shouldDeferMediaDownload,
} from './webVitalsHelpers';

test('buildNextGenResponsiveSources disables third-party external CDN srcSets and skips data/blob/external URLs', () => {
  for (const url of [
    'https://images.unsplash.com/photo-1695048133142-1a20484d2569',
    'https://cdn.example.com/device.png',
    '/on-alaa-store-profile.png',
    'data:image/png;base64,iVBORw0',
    'blob:https://example.com/123',
    '',
  ]) {
    const res = buildNextGenResponsiveSources(url, '(max-width: 768px) 100vw, 33vw');
    assert.equal(res.isResponsiveSupported, false);
    assert.equal(res.sizes, '(max-width: 768px) 100vw, 33vw');
    assert.equal(res.avifSrcSet, '');
    assert.equal(res.webpSrcSet, '');
    assert.equal(res.fallbackSrcSet, '');
  }
});

test('buildImageSrcSetAttributes emits responsive srcSet for local assets while skipping external, data, and blob URIs', () => {
  assert.deepEqual(
    buildImageSrcSetAttributes(
      'https://images.unsplash.com/photo-1598327105666-5b89351aff97',
      '(max-width: 640px) 50vw, 25vw',
      800
    ),
    {}
  );

  const localProduct = buildImageSrcSetAttributes(
    '/images/tecno_spark_black_1795262250150.jpg',
    '(max-width: 640px) 50vw, 25vw',
    800
  );
  assert.equal(localProduct.avifSrcSet, undefined);
  assert.equal(localProduct.srcSet, '/images/tecno_spark_black_1795262250150.jpg 800w');
  assert.equal(localProduct.sizes, '(max-width: 640px) 50vw, 25vw');

  const localBrand = buildImageSrcSetAttributes('/images/brand logo.png', '140px', 240);
  assert.equal(localBrand.srcSet, '/images/brand%20logo.png 240w');
  assert.equal(localBrand.sizes, '140px');

  assert.deepEqual(buildImageSrcSetAttributes('https://cdn.example.com/brand.png', '140px', 240), {});
  assert.deepEqual(buildImageSrcSetAttributes('data:image/png;base64,abc,def', '64px', 64), {});
  assert.deepEqual(buildImageSrcSetAttributes('blob:https://example.com/id', '64px', 64), {});
  assert.deepEqual(buildImageSrcSetAttributes('', '64px', 64), {});
});

test('resolveImageLoadingConfig avoids contradictory lazy + high fetchPriority combinations', () => {
  assert.deepEqual(resolveImageLoadingConfig(false), {
    loading: 'lazy',
    decoding: 'async',
    fetchPriority: 'low',
  });
  assert.deepEqual(resolveImageLoadingConfig(true), {
    loading: 'eager',
    decoding: 'sync',
    fetchPriority: 'high',
  });
  assert.deepEqual(resolveImageLoadingConfig(true, 'lazy'), {
    loading: 'lazy',
    decoding: 'async',
    fetchPriority: 'low',
  });
  assert.deepEqual(resolveImageLoadingConfig(false, 'eager'), {
    loading: 'eager',
    decoding: 'async',
    fetchPriority: 'low',
  });
});

test('resolveExplicitImageDimensions provides non-zero HTML dimensions and aspectRatio for CLS prevention', () => {
  assert.deepEqual(resolveExplicitImageDimensions(undefined, undefined), {
    width: 800,
    height: 800,
    aspectRatio: '800 / 800',
  });

  assert.deepEqual(resolveExplicitImageDimensions(48, 48), {
    width: 48,
    height: 48,
    aspectRatio: '48 / 48',
  });

  assert.deepEqual(resolveExplicitImageDimensions('640', undefined, 16, 9), {
    width: 640,
    height: 360,
    aspectRatio: '640 / 360',
  });

  assert.deepEqual(resolveExplicitImageDimensions(0, -10, 400, 300), {
    width: 400,
    height: 300,
    aspectRatio: '400 / 300',
  });
});

test('shouldDeferMediaDownload defers non-priority offscreen media cleanly', () => {
  assert.equal(shouldDeferMediaDownload(false, false), true);
  assert.equal(shouldDeferMediaDownload(false, true), false);
  assert.equal(shouldDeferMediaDownload(true, false), false);
  assert.equal(shouldDeferMediaDownload(true, true), false);
});
