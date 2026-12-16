import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_CATEGORIES, INITIAL_PRODUCTS } from '../data/initialData';
import type { Product } from '../types';
import {
  PHONE_STORY_BEATS,
  PREVIEWER_FINISH_SWATCHES,
  extractPhoneBulletSpecs,
  findMatchingCatalogColorName,
  getMobilePhoneProducts,
  getPreviewerFinishSwatchById,
  isMobilePhoneProduct,
  matchPreviewerSwatchIdFromColorName,
  resolveActivePhoneSelection,
  resolvePhoneCameraStyle,
  resolvePhoneFinishVisual,
  resolvePhoneModel3dUrl,
} from './mobilePhoneShowcase';

test('getMobilePhoneProducts strictly filters live Phones category items and excludes accessories', () => {
  const phones = getMobilePhoneProducts(INITIAL_PRODUCTS, INITIAL_CATEGORIES);
  assert.ok(phones.length >= 6, 'should return all published Mobile Phones products');
  assert.ok(phones.every((p) => p.category === 'Phones' && p.isPublished));
  assert.ok(phones.some((p) => p.id === 'prod-iphone16promax'));
  assert.ok(phones.some((p) => p.id === 'prod-tecno-spark-50c'));
  assert.ok(phones.some((p) => p.id === 'prod-s25ultra'));

  const unpublishedPhone: Product = {
    ...phones[0],
    id: 'prod-draft-phone',
    isPublished: false,
  };
  const customAliasPhone: Product = {
    ...phones[0],
    id: 'prod-mobile-alias',
    category: 'Mobile Phones',
    isPublished: true,
  };
  const filtered = getMobilePhoneProducts([unpublishedPhone, customAliasPhone], INITIAL_CATEGORIES);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'prod-mobile-alias');

  assert.equal(isMobilePhoneProduct(customAliasPhone, INITIAL_CATEGORIES), true);
  assert.equal(
    isMobilePhoneProduct({ category: 'Smartphones', isPublished: true }, INITIAL_CATEGORIES),
    true
  );
  assert.equal(
    isMobilePhoneProduct({ category: 'الهواتف الذكية', isPublished: true }, INITIAL_CATEGORIES),
    true
  );
  assert.equal(
    isMobilePhoneProduct({ category: 'Audio', isPublished: true }, INITIAL_CATEGORIES),
    false
  );
  assert.equal(isMobilePhoneProduct(unpublishedPhone, INITIAL_CATEGORIES), false);
});

test('resolvePhoneFinishVisual maps catalog color labels to distinct calibrated PBR finishes', () => {
  const desert = resolvePhoneFinishVisual('Desert Titanium');
  assert.equal(desert.bodyHex, '#B99A7B');
  assert.ok(desert.metalness >= 0.85);

  const burgundy = resolvePhoneFinishVisual('Burgundy');
  assert.equal(burgundy.bodyHex, '#7A2436');
  assert.ok(burgundy.clearcoat >= 0.7);

  const orange = resolvePhoneFinishVisual('Orange');
  assert.equal(orange.bodyHex, '#D85E27');

  const cosmicBlue = resolvePhoneFinishVisual('Cosmic Blue');
  assert.equal(cosmicBlue.bodyHex, '#1E4E8C');

  const customHex = resolvePhoneFinishVisual('Emerald Edition', '#1F7A5C');
  assert.equal(customHex.bodyHex, '#1F7A5C');
});

test('extractPhoneBulletSpecs extracts Display, Camera, Battery, and dynamic Storage bullets', () => {
  const iphone = INITIAL_PRODUCTS.find((p) => p.id === 'prod-iphone16promax')!;
  const specs = extractPhoneBulletSpecs(iphone);
  assert.equal(specs.length, 4);
  assert.match(specs.find((s) => s.key === 'display')!.value, /6\.9".*OLED/i);
  assert.match(specs.find((s) => s.key === 'camera')!.value, /48MP/i);
  assert.match(specs.find((s) => s.key === 'battery')!.value, /4685/i);
  assert.match(specs.find((s) => s.key === 'storage')!.value, /256GB/i);

  const tecno = INITIAL_PRODUCTS.find((p) => p.id === 'prod-tecno-spark-50c')!;
  const tecno256Specs = extractPhoneBulletSpecs(tecno, '256GB');
  assert.equal(tecno256Specs.find((s) => s.key === 'storage')!.value, '256GB');
});

test('resolveActivePhoneSelection synchronizes variants, pricing, color images, and camera geometry style', () => {
  const tecno = INITIAL_PRODUCTS.find((p) => p.id === 'prod-tecno-spark-50c')!;
  const resolved = resolveActivePhoneSelection(tecno, 'Burgundy', 'var-tecno-256');
  assert.equal(resolved.activeColorName, 'Burgundy');
  assert.equal(resolved.activeColorImage, '/images/tecno_spark_burgundy_1795262248491.jpg');
  assert.equal(resolved.activeVariant?.id, 'var-tecno-256');
  assert.equal(resolved.unitPrice, 220);
  assert.equal(resolved.storageLabel, '256GB');
  assert.equal(resolved.inStock, true);
  assert.equal(resolved.finishVisual.bodyHex, '#7A2436');

  const iphone = INITIAL_PRODUCTS.find((p) => p.id === 'prod-iphone16promax')!;
  assert.equal(resolvePhoneCameraStyle(iphone), 'tri-pro');
  const s25 = INITIAL_PRODUCTS.find((p) => p.id === 'prod-s25ultra')!;
  assert.equal(resolvePhoneCameraStyle(s25), 'quad-vertical');
  const findX8 = INITIAL_PRODUCTS.find((p) => p.id === 'prod-oppo-find-x8-pro')!;
  assert.equal(resolvePhoneCameraStyle(findX8), 'halo-ring');
});

test('PHONE_STORY_BEATS defines the 3 required inspection beats cleanly', () => {
  assert.equal(PHONE_STORY_BEATS.length, 3);
  assert.equal(PHONE_STORY_BEATS[0].explodeAmount, 0);
  assert.ok(PHONE_STORY_BEATS[1].cameraAzimuth > 2.0, 'Beat 2 rotates smoothly around to inspect rear camera & frame');
  assert.ok(PHONE_STORY_BEATS[1].cameraDistance < PHONE_STORY_BEATS[0].cameraDistance, 'Beat 2 zooms closer to camera module');
});

test('resolvePhoneModel3dUrl resolves optional .glb/.gltf URLs by id or sku and falls back to undefined', () => {
  const iphone = INITIAL_PRODUCTS.find((p) => p.id === 'prod-iphone16promax')!;
  assert.equal(resolvePhoneModel3dUrl(iphone), undefined);
  assert.equal(
    resolvePhoneModel3dUrl(iphone, { 'prod-iphone16promax': ' /models/iphone-16-pro-max.glb ' }),
    '/models/iphone-16-pro-max.glb'
  );
  assert.equal(
    resolvePhoneModel3dUrl(iphone, { [iphone.sku]: 'https://cdn.example.com/phone.glb' }),
    'https://cdn.example.com/phone.glb'
  );
});

test('PREVIEWER_FINISH_SWATCHES exposes Desert Titanium, Natural Titanium, Black, and White and maps catalog colors cleanly', () => {
  assert.deepEqual(
    PREVIEWER_FINISH_SWATCHES.map((s) => s.labelEn),
    ['Desert Titanium', 'Natural Titanium', 'Black', 'White']
  );
  assert.equal(PREVIEWER_FINISH_SWATCHES.every((s) => /^#[0-9A-Fa-f]{6}$/.test(s.swatchHex)), true);
  assert.equal(getPreviewerFinishSwatchById('black').visual.bodyHex, '#202632');
  assert.equal(getPreviewerFinishSwatchById('white').visual.bodyHex, '#E2E7EE');
  assert.equal(getPreviewerFinishSwatchById('unknown').id, 'natural-titanium');

  assert.equal(matchPreviewerSwatchIdFromColorName('Desert Titanium'), 'desert-titanium');
  assert.equal(matchPreviewerSwatchIdFromColorName('Black Titanium'), 'black');
  assert.equal(matchPreviewerSwatchIdFromColorName('Pearl White'), 'white');
  assert.equal(matchPreviewerSwatchIdFromColorName('Cosmic Blue'), null);

  const iphone = INITIAL_PRODUCTS.find((p) => p.id === 'prod-iphone16promax')!;
  const iphoneSelection = resolveActivePhoneSelection(iphone);
  const blackSwatch = getPreviewerFinishSwatchById('black');
  const whiteSwatch = getPreviewerFinishSwatchById('white');
  assert.equal(
    findMatchingCatalogColorName(iphoneSelection.colorOptions, blackSwatch),
    'Black Titanium'
  );
  assert.equal(
    findMatchingCatalogColorName(iphoneSelection.colorOptions, whiteSwatch),
    'White Titanium'
  );
});


