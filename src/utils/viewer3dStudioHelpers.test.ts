import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_CATEGORIES, INITIAL_PRODUCTS } from '../data/initialData';
import type { Product } from '../types';
import {
  MACBOOK_ARCHITECTURE_COMPONENTS,
  MACBOOK_FINISH_SWATCHES,
  MACBOOK_STORY_BEATS,
  extractDeviceBulletSpecs,
  getDeviceInternalArchitectureParts,
  getStandalone3dViewerProducts,
  isMacbookProduct,
  matchMacbookSwatchIdFromColorName,
  resolveDeviceCameraPresets,
  resolveMacbookFinishVisual,
  resolveViewerDeviceKind,
  resolveViewerModelKey,
} from './viewer3dStudioHelpers';

test('isMacbookProduct identifies published MacBooks and excludes sleeves/bags/accessories', () => {
  const mbp = INITIAL_PRODUCTS.find((p) => p.id === 'prod-macbookprom4')!;
  const mba = INITIAL_PRODUCTS.find((p) => p.id === 'prod-macbookair15m4')!;
  const iphone = INITIAL_PRODUCTS.find((p) => p.id === 'prod-iphone16promax')!;

  assert.equal(isMacbookProduct(mbp, INITIAL_CATEGORIES), true);
  assert.equal(isMacbookProduct(mba, INITIAL_CATEGORIES), true);
  assert.equal(isMacbookProduct(iphone, INITIAL_CATEGORIES), false);

  const sleeve: Pick<Product, 'id' | 'name' | 'brand' | 'category' | 'subcategory' | 'isPublished'> = {
    id: 'prod-mac-sleeve',
    name: 'Leather MacBook Pro 16 Sleeve Case',
    brand: 'Apple',
    category: 'Laptops',
    subcategory: 'MacBooks',
    isPublished: true,
  };
  assert.equal(isMacbookProduct(sleeve, INITIAL_CATEGORIES), false);

  const unpublishedMac: Product = {
    ...mbp,
    id: 'prod-mac-draft',
    isPublished: false,
  };
  assert.equal(isMacbookProduct(unpublishedMac, INITIAL_CATEGORIES), false);
});

test('getStandalone3dViewerProducts filters Flagship Smartphones, MacBooks, and combined All lineup accurately', () => {
  const all = getStandalone3dViewerProducts(INITIAL_PRODUCTS, INITIAL_CATEGORIES, 'all');
  const smartphones = getStandalone3dViewerProducts(INITIAL_PRODUCTS, INITIAL_CATEGORIES, 'smartphones');
  const macbooks = getStandalone3dViewerProducts(INITIAL_PRODUCTS, INITIAL_CATEGORIES, 'macbooks');

  assert.ok(smartphones.length >= 5, 'includes flagship smartphones');
  assert.ok(smartphones.some((p) => p.id === 'prod-iphone16promax'));
  assert.ok(smartphones.some((p) => p.id === 'prod-s25ultra'));
  assert.ok(smartphones.every((p) => p.category === 'Phones'));

  assert.ok(macbooks.length >= 2, 'includes MacBook Pro and MacBook Air flagships');
  assert.ok(macbooks.some((p) => p.id === 'prod-macbookprom4'));
  assert.ok(macbooks.some((p) => p.id === 'prod-macbookair15m4'));

  assert.equal(all.length, smartphones.length + macbooks.length);
  const uniqueIds = new Set(all.map((p) => p.id));
  assert.equal(uniqueIds.size, all.length);
});

test('resolveViewerDeviceKind & resolveViewerModelKey route MacBooks to macbook-pro and smartphones to titanium-slate', () => {
  const mbp = INITIAL_PRODUCTS.find((p) => p.id === 'prod-macbookprom4')!;
  const iphone = INITIAL_PRODUCTS.find((p) => p.id === 'prod-iphone16promax')!;

  assert.equal(resolveViewerDeviceKind(mbp, INITIAL_CATEGORIES), 'macbook');
  assert.equal(resolveViewerModelKey(mbp, INITIAL_CATEGORIES), 'macbook-pro');

  assert.equal(resolveViewerDeviceKind(iphone, INITIAL_CATEGORIES), 'smartphone');
  assert.equal(resolveViewerModelKey(iphone, INITIAL_CATEGORIES), 'titanium-slate');
});

test('MACBOOK_FINISH_SWATCHES and resolveMacbookFinishVisual calibrate Space Black, Silver, Midnight, and Starlight', () => {
  assert.deepEqual(
    MACBOOK_FINISH_SWATCHES.map((s) => s.id),
    ['space-black', 'silver', 'midnight', 'starlight']
  );

  assert.equal(matchMacbookSwatchIdFromColorName('Space Black'), 'space-black');
  assert.equal(matchMacbookSwatchIdFromColorName('Silver'), 'silver');
  assert.equal(matchMacbookSwatchIdFromColorName('Midnight'), 'midnight');
  assert.equal(matchMacbookSwatchIdFromColorName('Starlight'), 'starlight');

  const spaceBlack = resolveMacbookFinishVisual('Space Black');
  const silver = resolveMacbookFinishVisual('Silver');
  assert.equal(spaceBlack.bodyHex, '#1E232C');
  assert.equal(silver.bodyHex, '#D6DCE5');
  assert.ok(silver.metalness > 0.85);
});

test('extractDeviceBulletSpecs extracts Apple Silicon, Display, Memory & SSD, and Ports for MacBooks', () => {
  const mbp = INITIAL_PRODUCTS.find((p) => p.id === 'prod-macbookprom4')!;
  const macSpecs = extractDeviceBulletSpecs(mbp, 'macbook', '36GB Unified Memory');
  assert.equal(macSpecs.length, 4);
  assert.match(macSpecs.find((s) => s.key === 'processor')!.value, /M4 Pro/i);
  assert.match(macSpecs.find((s) => s.key === 'display')!.value, /Liquid Retina XDR/i);
  assert.match(macSpecs.find((s) => s.key === 'ports')!.value, /Thunderbolt 5/i);
  const memSsd = macSpecs.find((s) => s.key === 'storage')!.value;
  assert.match(memSsd, /36GB Unified Memory/i);
  assert.match(memSsd, /512GB Ultrafast SSD/i);
  assert.doesNotMatch(memSsd, /36GB Unified Memory\s*·\s*36GB Unified Memory/i);

  const mba = INITIAL_PRODUCTS.find((p) => p.id === 'prod-macbookair15m4')!;
  const mbaSpecs = extractDeviceBulletSpecs(mba, 'macbook', '1TB SSD');
  assert.match(mbaSpecs.find((s) => s.key === 'storage')!.value, /1TB SSD/i);
});

test('resolveDeviceCameraPresets & getDeviceInternalArchitectureParts adapt to smartphone vs macbook', () => {
  const macCam = resolveDeviceCameraPresets('macbook');
  const phoneCam = resolveDeviceCameraPresets('smartphone');

  assert.ok(macCam.hero.distance > phoneCam.hero.distance, 'MacBook uses wider framing distance');
  assert.equal(macCam.exploded.explodeAmount, 1);

  const macParts = getDeviceInternalArchitectureParts('macbook');
  const phoneParts = getDeviceInternalArchitectureParts('smartphone');
  assert.equal(macParts.length, MACBOOK_ARCHITECTURE_COMPONENTS.length);
  assert.ok(macParts.some((p) => /Apple Silicon/i.test(p.labelEn)));
  assert.ok(phoneParts.some((p) => /Titanium/i.test(p.labelEn)));
  assert.ok(MACBOOK_STORY_BEATS.length === 3 && MACBOOK_STORY_BEATS[2].explodeAmount > 0.5);
});
