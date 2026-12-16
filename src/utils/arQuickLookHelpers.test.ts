import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAndroidSceneViewerIntentUrl,
  buildArUsdzFilename,
  buildIosQuickLookHref,
  detectArQuickLookPlatform,
} from './arQuickLookHelpers';

test('detectArQuickLookPlatform classifies iOS, iPadOS, Android, and Desktop browsers cleanly', () => {
  assert.equal(
    detectArQuickLookPlatform({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
      supportsRelAr: true,
    }),
    'ios-quicklook'
  );

  assert.equal(
    detectArQuickLookPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
      maxTouchPoints: 5,
      supportsRelAr: true,
    }),
    'ios-quicklook'
  );

  assert.equal(
    detectArQuickLookPlatform({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 9 Pro) AppleWebKit/537.36 Chrome/130.0',
      supportsRelAr: false,
    }),
    'android-scene-viewer'
  );

  assert.equal(
    detectArQuickLookPlatform({
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0',
      maxTouchPoints: 0,
      supportsRelAr: false,
    }),
    'web-ar-stage'
  );
});

test('buildArUsdzFilename creates clean filesystem-safe .usdz filenames', () => {
  assert.equal(
    buildArUsdzFilename({
      brand: 'Apple',
      productName: 'Apple iPhone 16 Pro Max',
      colorName: 'Desert Titanium',
    }),
    'on-alaa-apple-iphone-16-pro-max-desert-titanium.usdz'
  );

  assert.equal(
    buildArUsdzFilename({
      brand: 'Samsung',
      productName: 'Galaxy S26 Ultra',
      colorName: 'Black',
    }),
    'on-alaa-samsung-galaxy-s26-ultra-black.usdz'
  );
});

test('buildIosQuickLookHref and buildAndroidSceneViewerIntentUrl format AR launch URLs accurately', () => {
  assert.equal(
    buildIosQuickLookHref('blob:https://example.com/abc-123'),
    'blob:https://example.com/abc-123#allowsContentScaling=1'
  );
  assert.equal(buildIosQuickLookHref(''), '');

  assert.equal(
    buildAndroidSceneViewerIntentUrl({
      modelUrl: '/models/phone.glb',
      title: 'Phone',
    }),
    null
  );

  const intentUrl = buildAndroidSceneViewerIntentUrl({
    modelUrl: 'https://cdn.example.com/iphone16.glb',
    title: 'iPhone 16 Pro Max',
    fallbackUrl: 'https://onalaa.example.com/3d-showcase',
  });
  assert.ok(intentUrl && intentUrl.startsWith('intent://arvr.google.com/scene-viewer/1.0?'));
  assert.match(intentUrl!, /mode=ar_preferred/);
  assert.match(intentUrl!, /browser_fallback_url=/);
});
