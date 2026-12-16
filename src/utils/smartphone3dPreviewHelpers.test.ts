import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_CATEGORIES, INITIAL_PRODUCTS } from '../data/initialData';
import type { Product } from '../types';
import {
  DEFAULT_STUDIO_LIGHTING_MODE,
  DEFAULT_STUDIO_MATERIAL_FINISH_MODE,
  SMARTPHONE_3D_MAX_ZOOM_DISTANCE,
  SMARTPHONE_3D_MIN_ZOOM_DISTANCE,
  SMARTPHONE_3D_PRESETS,
  STUDIO_LIGHTING_PRESETS,
  STUDIO_MATERIAL_FINISH_PRESETS,
  blendHexColors,
  clampSmartphone3dZoomDistance,
  getSmartphone3dPresetById,
  getStudioLightingPreset,
  getStudioMaterialFinishPreset,
  isFlagshipSmartphoneProduct,
  shouldEnableSmartphone3dToggle,
  stepSmartphone3dZoom,
} from './smartphone3dPreviewHelpers';

test('isFlagshipSmartphoneProduct enables flagship phones and excludes budget/rugged/non-phone items', () => {
  const byId = new Map(INITIAL_PRODUCTS.map((p) => [p.id, p]));

  assert.equal(isFlagshipSmartphoneProduct(byId.get('prod-iphone16promax'), INITIAL_CATEGORIES), true);
  assert.equal(isFlagshipSmartphoneProduct(byId.get('prod-s25ultra'), INITIAL_CATEGORIES), true);
  assert.equal(isFlagshipSmartphoneProduct(byId.get('prod-oppo-find-x8-pro'), INITIAL_CATEGORIES), true);
  assert.equal(isFlagshipSmartphoneProduct(byId.get('prod-oppo-reno12-pro'), INITIAL_CATEGORIES), true);
  assert.equal(isFlagshipSmartphoneProduct(byId.get('prod-oppo-reno16-series-5g'), INITIAL_CATEGORIES), true);

  // Non-flagship phones and accessories must stay photo-only
  assert.equal(isFlagshipSmartphoneProduct(byId.get('prod-tecno-spark-50c'), INITIAL_CATEGORIES), false);
  assert.equal(isFlagshipSmartphoneProduct(byId.get('prod-doogee-s110'), INITIAL_CATEGORIES), false);
  assert.equal(isFlagshipSmartphoneProduct(byId.get('prod-macbookprom4'), INITIAL_CATEGORIES), false);
  assert.equal(isFlagshipSmartphoneProduct(byId.get('prod-sonywh1000xm5'), INITIAL_CATEGORIES), false);
  assert.equal(isFlagshipSmartphoneProduct(null, INITIAL_CATEGORIES), false);
});

test('isFlagshipSmartphoneProduct handles admin-created flagship phones and rejects phone accessories named after flagships', () => {
  const adminFlagship: Pick<
    Product,
    'id' | 'name' | 'brand' | 'category' | 'subcategory' | 'price' | 'isPublished'
  > = {
    id: 'prod-custom-s25-ultra',
    name: 'Samsung Galaxy S25 Ultra 1TB',
    brand: 'Samsung',
    category: 'Phones',
    subcategory: 'Smartphones',
    price: 1499,
    isPublished: true,
  };
  assert.equal(isFlagshipSmartphoneProduct(adminFlagship, INITIAL_CATEGORIES), true);

  const misCategorizedTemperedGlass: Pick<
    Product,
    'id' | 'name' | 'brand' | 'category' | 'subcategory' | 'price' | 'isPublished'
  > = {
    id: 'prod-glass-16pm',
    name: 'iPhone 16 Pro Max Tempered Glass Screen Protector',
    brand: 'Green Lion',
    category: 'Phones',
    subcategory: 'Flagship Phones',
    price: 15,
    isPublished: true,
  };
  assert.equal(isFlagshipSmartphoneProduct(misCategorizedTemperedGlass, INITIAL_CATEGORIES), false);

  const ruggedFlagshipBlocked: Pick<
    Product,
    'id' | 'name' | 'brand' | 'category' | 'subcategory' | 'price' | 'isPublished'
  > = {
    id: 'prod-rugged-ultra',
    name: 'Outdoor Tank Ultra',
    brand: 'DOOGEE',
    category: 'Phones',
    subcategory: 'Rugged Phones',
    price: 399,
    isPublished: true,
  };
  assert.equal(isFlagshipSmartphoneProduct(ruggedFlagshipBlocked, INITIAL_CATEGORIES), false);
});

test('shouldEnableSmartphone3dToggle only enables 3D toggle on full Product Detail Page mode', () => {
  const iphone = INITIAL_PRODUCTS.find((p) => p.id === 'prod-iphone16promax')!;
  const tecno = INITIAL_PRODUCTS.find((p) => p.id === 'prod-tecno-spark-50c')!;

  assert.equal(
    shouldEnableSmartphone3dToggle({ mode: 'page', product: iphone, categories: INITIAL_CATEGORIES }),
    true
  );
  assert.equal(
    shouldEnableSmartphone3dToggle({ mode: 'modal', product: iphone, categories: INITIAL_CATEGORIES }),
    false
  );
  assert.equal(
    shouldEnableSmartphone3dToggle({ mode: 'page', product: tecno, categories: INITIAL_CATEGORIES }),
    false
  );
});

test('SMARTPHONE_3D_PRESETS & bounded zoom stepping return predictable values', () => {
  assert.equal(SMARTPHONE_3D_PRESETS.length, 5);
  const backCam = getSmartphone3dPresetById('back-cameras');
  assert.ok(backCam.azimuth > 2.2, 'Rear camera preset rotates around to expose rear optics');
  assert.equal(backCam.explodeAmount, 0);

  const exploded = getSmartphone3dPresetById('exploded');
  assert.ok(exploded.explodeAmount > 0.5);

  const zoomedIn = stepSmartphone3dZoom(SMARTPHONE_3D_MIN_ZOOM_DISTANCE + 0.1, 'in');
  assert.equal(zoomedIn, SMARTPHONE_3D_MIN_ZOOM_DISTANCE);

  const zoomedOut = stepSmartphone3dZoom(SMARTPHONE_3D_MAX_ZOOM_DISTANCE - 0.1, 'out');
  assert.equal(zoomedOut, SMARTPHONE_3D_MAX_ZOOM_DISTANCE);

  assert.equal(clampSmartphone3dZoomDistance(Number.NaN), SMARTPHONE_3D_PRESETS[0].distance);
});

test('STUDIO_LIGHTING_PRESETS provides Warm, Cool, and Studio Daylight options with distinct temperature values', () => {
  assert.equal(STUDIO_LIGHTING_PRESETS.length, 3);
  assert.deepEqual(
    STUDIO_LIGHTING_PRESETS.map((preset) => preset.id),
    ['warm', 'cool', 'daylight']
  );

  const warm = getStudioLightingPreset('warm');
  const cool = getStudioLightingPreset('cool');
  const daylight = getStudioLightingPreset('daylight');

  assert.equal(warm.id, 'warm');
  assert.equal(cool.id, 'cool');
  assert.equal(daylight.id, DEFAULT_STUDIO_LIGHTING_MODE);

  assert.notEqual(warm.keyColor, cool.keyColor);
  assert.notEqual(cool.keyColor, daylight.keyColor);
  assert.notEqual(warm.rimColor, cool.rimColor);
  assert.ok(warm.exposure > 0 && cool.exposure > 0 && daylight.exposure > 0);

  // Unknown or nullish mode falls back cleanly to daylight
  assert.equal(getStudioLightingPreset(undefined).id, 'daylight');
  assert.equal(getStudioLightingPreset('invalid').id, 'daylight');
});

test('STUDIO_MATERIAL_FINISH_PRESETS exposes Matte Ceramic, Mirror Titanium, and Brushed Carbon with calibrated PBR contrasts', () => {
  assert.equal(STUDIO_MATERIAL_FINISH_PRESETS.length, 3);
  assert.deepEqual(
    STUDIO_MATERIAL_FINISH_PRESETS.map((preset) => preset.id),
    ['matte-ceramic', 'mirror-titanium', 'brushed-carbon']
  );

  const ceramic = getStudioMaterialFinishPreset('matte-ceramic');
  const mirror = getStudioMaterialFinishPreset('mirror-titanium');
  const carbon = getStudioMaterialFinishPreset('brushed-carbon');

  assert.equal(mirror.id, DEFAULT_STUDIO_MATERIAL_FINISH_MODE);
  assert.ok(ceramic.metalness < 0.2 && ceramic.roughness > 0.6, 'Matte Ceramic is non-metallic and matte');
  assert.ok(mirror.metalness > 0.9 && mirror.roughness < 0.15, 'Mirror Titanium is ultra-gloss metallic');
  assert.ok(carbon.anisotropy > 0.7 && carbon.tintMixRatio > 0.5, 'Brushed Carbon uses directional weave');

  assert.equal(getStudioMaterialFinishPreset('unknown').id, DEFAULT_STUDIO_MATERIAL_FINISH_MODE);
  assert.equal(blendHexColors('#000000', '#FFFFFF', 0.5), '#808080');
  assert.equal(blendHexColors('#B99A7B', '#252B36', 0), '#B99A7B');
});
