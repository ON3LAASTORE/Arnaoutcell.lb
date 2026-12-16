import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArSnapshotFilename,
  computeContainPlacement,
  computeObjectCoverRect,
  formatArHudCaption,
} from './arSnapshotHelpers';

test('buildArSnapshotFilename creates clean sanitized PNG filenames with finish, storage, and preset', () => {
  assert.equal(
    buildArSnapshotFilename({
      brand: 'Apple',
      productName: 'Apple iPhone 16 Pro Max 256GB Desert Titanium',
      colorName: 'Desert Titanium',
      storageLabel: '256GB',
      presetId: 'three-quarter',
    }),
    'on-alaa-apple-iphone-16-pro-max-256gb-desert-titanium-ar-snapshot.png'
  );

  assert.equal(
    buildArSnapshotFilename({
      brand: 'Samsung',
      productName: 'Galaxy S25 Ultra',
      colorName: 'Titanium Gray',
      storageLabel: '512GB',
      presetId: 'back-cameras',
    }),
    'on-alaa-samsung-galaxy-s25-ultra-titanium-gray-512gb-back-cameras-ar-snapshot.png'
  );

  assert.equal(
    buildArSnapshotFilename({
      productName: '   ',
    }),
    'on-alaa-flagship-phone-ar-snapshot.png'
  );
});

test('computeObjectCoverRect crops wider and taller camera feeds symmetrically without stretching', () => {
  // Wider source (1920x1080 = 16:9) into 1200x900 (4:3) -> crop horizontal sides
  const wide = computeObjectCoverRect(1920, 1080, 1200, 900);
  assert.equal(wide.sy, 0);
  assert.equal(wide.sh, 1080);
  assert.equal(Math.round(wide.sw), 1440);
  assert.equal(Math.round(wide.sx), 240);
  assert.equal(wide.dw, 1200);
  assert.equal(wide.dh, 900);

  // Taller portrait camera (1080x1920) into 1200x900 -> crop vertical top/bottom
  const tall = computeObjectCoverRect(1080, 1920, 1200, 900);
  assert.equal(tall.sx, 0);
  assert.equal(tall.sw, 1080);
  assert.equal(Math.round(tall.sh), 810);
  assert.equal(Math.round(tall.sy), 555);
});

test('computeContainPlacement centers 3D canvas cleanly within padded snapshot bounds', () => {
  const placed = computeContainPlacement(600, 400, 1200, 900, 0.1);
  assert.ok(placed.dx > 0);
  assert.ok(placed.dy >= 0);
  assert.ok(placed.dw <= 1200 * 0.8 + 0.01);
  assert.ok(placed.dh <= 900 * 0.8 + 0.01);
  assert.equal(Math.round((placed.dw / placed.dh) * 100), Math.round((600 / 400) * 100));
});

test('formatArHudCaption returns localized EN and AR HUD labels', () => {
  const en = formatArHudCaption({
    productName: 'Apple iPhone 16 Pro Max',
    colorName: 'Desert Titanium',
    storageLabel: '256GB',
    presetLabel: 'Cameras',
    lang: 'en',
  });
  assert.match(en.badge, /AR SNAPSHOT/);
  assert.equal(en.headline, 'Apple iPhone 16 Pro Max');
  assert.equal(en.subline, 'Desert Titanium · 256GB · Cameras');

  const ar = formatArHudCaption({
    productName: 'Samsung Galaxy S25 Ultra',
    lang: 'ar',
  });
  assert.match(ar.badge, /AR/);
  assert.match(ar.subline, /1:1/);
});
