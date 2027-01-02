import assert from 'node:assert/strict';
import test from 'node:test';
import type { Category } from '../types';
import {
  AR_AMBIENT_DEFAULT,
  AR_AMBIENT_MAX,
  AR_AMBIENT_MIN,
  AR_DEFAULT_SCALE,
  AR_MAX_SCALE,
  AR_MIN_SCALE,
  AR_SHADOW_DEFAULT,
  AR_SHADOW_MAX,
  AR_SHADOW_MIN,
  buildAdjustedArLightingPreset,
  buildArDeskSpecSummary,
  buildArWhatsAppInquiryUrl,
  clampArAmbientIntensity,
  clampArPlacementScale,
  clampArShadowIntensity,
  computeArShadowOverlayStyle,
  formatArPercentReadout,
  formatArScaleBadge,
  isEligibleForArRoomPreview,
  resolveArCameraDistanceForScale,
  resolveArRoomDeviceKind,
  resolveArRoomModelKey,
  stepArPlacementScale,
} from './arRoomPreviewHelpers';
import { getStudioLightingPreset } from './smartphone3dPreviewHelpers';

const TEST_CATEGORIES: Category[] = [
  { id: 'cat-phones', name: 'Mobile Phones', nameAr: 'الهواتف الذكية', slug: 'phones', image: '', iconName: 'Smartphone', displayOrder: 1 },
  { id: 'cat-laptops', name: 'Laptops', nameAr: 'أجهزة لابتوب', slug: 'laptops', image: '', iconName: 'Laptop', displayOrder: 2 },
  { id: 'cat-chargers', name: 'Chargers', nameAr: 'الشواحن', slug: 'chargers', image: '', iconName: 'Zap', displayOrder: 3 },
  { id: 'cat-cases', name: 'Cases', nameAr: 'الأغطية', slug: 'cases', image: '', iconName: 'Shield', displayOrder: 4 },
  { id: 'cat-audio', name: 'Audio', nameAr: 'الصوتيات', slug: 'audio', image: '', iconName: 'Headphones', displayOrder: 5 },
];

test('isEligibleForArRoomPreview allows published smartphones including flagship and budget models', () => {
  assert.equal(
    isEligibleForArRoomPreview(
      { id: 'prod-iphone16pm', name: 'iPhone 16 Pro Max 256GB', brand: 'Apple', category: 'Mobile Phones', isPublished: true },
      TEST_CATEGORIES
    ),
    true
  );
  assert.equal(
    isEligibleForArRoomPreview(
      { id: 'prod-tecno', name: 'Tecno Spark 50C', brand: 'Tecno', category: 'phones', isPublished: true },
      TEST_CATEGORIES
    ),
    true
  );
  assert.equal(
    isEligibleForArRoomPreview(
      { id: 'prod-s25u', name: 'Samsung Galaxy S25 Ultra', brand: 'Samsung', category: 'الهواتف الذكية', isPublished: true },
      TEST_CATEGORIES
    ),
    true
  );
});

test('isEligibleForArRoomPreview allows MacBooks and Windows laptops', () => {
  assert.equal(
    isEligibleForArRoomPreview(
      { id: 'prod-mbp16', name: 'MacBook Pro 16" M4 Max', brand: 'Apple', category: 'Laptops', isPublished: true },
      TEST_CATEGORIES
    ),
    true
  );
  assert.equal(
    isEligibleForArRoomPreview(
      { id: 'prod-mba15', name: 'MacBook Air 15" M4', brand: 'Apple', category: 'MacBooks', isPublished: true },
      TEST_CATEGORIES
    ),
    true
  );
  assert.equal(
    isEligibleForArRoomPreview(
      { id: 'prod-xps14', name: 'Dell XPS 14 OLED Laptop', brand: 'Dell', category: 'Laptops', isPublished: true },
      TEST_CATEGORIES
    ),
    true
  );
  assert.equal(
    isEligibleForArRoomPreview(
      { id: 'prod-thinkpad', name: 'Lenovo ThinkPad X1 Carbon', brand: 'Lenovo', category: 'Computers', isPublished: true },
      TEST_CATEGORIES
    ),
    true
  );
});

test('isEligibleForArRoomPreview strictly excludes accessories and unpublished items', () => {
  const excluded = [
    { id: 'acc-1', name: 'iPhone 16 Pro MagSafe Silicone Case', brand: 'Apple', category: 'Cases', isPublished: true },
    { id: 'acc-2', name: 'ACEFAST E71 Magnetic Camera Grip Phone Holder', brand: 'ACEFAST', category: 'Mobile Phones', isPublished: true },
    { id: 'acc-3', name: 'Tempered Glass Screen Protector for Galaxy S25', brand: 'Spigen', category: 'Mobile Phones', isPublished: true },
    { id: 'acc-4', name: 'MacBook Pro 16" Neoprene Sleeve', brand: 'Incase', category: 'Laptops', isPublished: true },
    { id: 'acc-5', name: 'USB-C 8-in-1 Hub Dock for MacBook', brand: 'Anker', category: 'Laptops', isPublished: true },
    { id: 'acc-6', name: '65W GaN Fast Charger', brand: 'Anker', category: 'Chargers', isPublished: true },
    { id: 'acc-7', name: 'AirPods Pro 2', brand: 'Apple', category: 'Audio', isPublished: true },
    { id: 'acc-8', name: 'Laptop Cooling Pad Stand', brand: 'Baseus', category: 'Laptops', isPublished: true },
    { id: 'acc-9', name: 'iPhone 16 Pro Max (Draft)', brand: 'Apple', category: 'Mobile Phones', isPublished: false },
  ];

  for (const item of excluded) {
    assert.equal(
      isEligibleForArRoomPreview(item, TEST_CATEGORIES),
      false,
      `Expected ${item.id} (${item.name}) to be excluded`
    );
  }
});

test('resolveArRoomDeviceKind and resolveArRoomModelKey map phones and laptops accurately', () => {
  const phone = { id: 'p1', name: 'iPhone 16 Pro Max', brand: 'Apple', category: 'Mobile Phones', isPublished: true };
  const macbook = { id: 'm1', name: 'MacBook Pro 16" M4', brand: 'Apple', category: 'Laptops', isPublished: true };
  const winLaptop = { id: 'w1', name: 'ASUS Zenbook 14 OLED', brand: 'ASUS', category: 'Laptops', isPublished: true };

  assert.equal(resolveArRoomDeviceKind(phone, TEST_CATEGORIES), 'smartphone');
  assert.equal(resolveArRoomModelKey(phone, TEST_CATEGORIES), 'titanium-slate');

  assert.equal(resolveArRoomDeviceKind(macbook, TEST_CATEGORIES), 'macbook');
  assert.equal(resolveArRoomModelKey(macbook, TEST_CATEGORIES), 'macbook-pro');

  assert.equal(resolveArRoomDeviceKind(winLaptop, TEST_CATEGORIES), 'macbook');
  assert.equal(resolveArRoomModelKey(winLaptop, TEST_CATEGORIES), 'macbook-pro');
});

test('scale clamping, stepping, and camera distance behave predictably', () => {
  assert.equal(clampArPlacementScale(0.2), AR_MIN_SCALE);
  assert.equal(clampArPlacementScale(2.8), AR_MAX_SCALE);
  assert.equal(clampArPlacementScale(Number.NaN), AR_DEFAULT_SCALE);
  assert.equal(stepArPlacementScale(1.0, 'up'), 1.1);
  assert.equal(stepArPlacementScale(1.0, 'down'), 0.9);
  assert.equal(stepArPlacementScale(1.3, 'reset'), 1.0);
  assert.equal(formatArScaleBadge(1), '1.0×');

  const dist1x = resolveArCameraDistanceForScale('smartphone', 1.0);
  const distBigger = resolveArCameraDistanceForScale('smartphone', 1.3);
  assert.equal(distBigger < dist1x, true);

  const laptopDist = resolveArCameraDistanceForScale('macbook', 1.0);
  assert.equal(laptopDist > dist1x, true);
});

test('buildArDeskSpecSummary extracts display sizes and computes desk footprints in EN and AR', () => {
  const mac16 = buildArDeskSpecSummary(
    { name: 'MacBook Pro 16" M4 Max', specifications: [{ group: 'Display', label: 'Screen Size', value: '16.2 inch Liquid Retina XDR' }] },
    'macbook',
    'en'
  );
  assert.equal(mac16.widthCm, 35.6);
  assert.equal(mac16.footprintAreaCm2 > 800, true);
  assert.match(mac16.deskFitNote, /35\.6/);

  const phoneAr = buildArDeskSpecSummary(
    { name: 'iPhone 16 Pro Max', specifications: [{ group: 'Display', label: 'Display', value: '6.9-inch OLED' }] },
    'smartphone',
    'ar'
  );
  assert.equal(phoneAr.widthCm, 7.8);
  assert.match(phoneAr.deskFitNote, /6\.9/);
});

test('buildArWhatsAppInquiryUrl builds normalized Lebanon delivery inquiry links', () => {
  const url = buildArWhatsAppInquiryUrl({
    productName: 'MacBook Pro 16" M4',
    colorName: 'Space Black',
    unitPrice: 2499,
    deviceKind: 'macbook',
    lang: 'en',
    whatsappNumber: '70 773 067',
    storeName: 'ON ALAA STORE',
  });

  assert.match(url, /^https:\/\/wa\.me\/96170773067\?text=/);
  const decoded = decodeURIComponent(url.split('?text=')[1]);
  assert.match(decoded, /MacBook Pro 16" M4/);
  assert.match(decoded, /Lebanon/i);
  assert.match(decoded, /Space Black/);
});

test('ambient lighting and shadow intensity clamping and formatting work accurately', () => {
  assert.equal(clampArAmbientIntensity(0.01), AR_AMBIENT_MIN);
  assert.equal(clampArAmbientIntensity(3.5), AR_AMBIENT_MAX);
  assert.equal(clampArAmbientIntensity(Number.NaN), AR_AMBIENT_DEFAULT);

  assert.equal(clampArShadowIntensity(-0.4), AR_SHADOW_MIN);
  assert.equal(clampArShadowIntensity(2.0), AR_SHADOW_MAX);
  assert.equal(clampArShadowIntensity(Number.NaN), AR_SHADOW_DEFAULT);

  assert.equal(formatArPercentReadout(1.0), '100%');
  assert.equal(formatArPercentReadout(0.65), '65%');
  assert.equal(formatArPercentReadout(0), '0%');
});

test('buildAdjustedArLightingPreset scales lights and contrast without mutating base preset', () => {
  const base = getStudioLightingPreset('daylight');
  const origExposure = base.exposure;
  const origKey = base.keyIntensity;
  const origFill = base.fillIntensity;

  const dim = buildAdjustedArLightingPreset(base, 0.3, 0.9);
  const bright = buildAdjustedArLightingPreset(base, 1.5, 0.2);

  assert.equal(base.exposure, origExposure);
  assert.equal(base.keyIntensity, origKey);
  assert.equal(base.fillIntensity, origFill);

  assert.equal(bright.exposure > dim.exposure, true);
  assert.equal(bright.envIntensity > dim.envIntensity, true);
  assert.equal(bright.keyIntensity > dim.keyIntensity, true);
  assert.equal(bright.fillIntensity > dim.fillIntensity, true);

  // At equal ambient, higher shadow deepens key-to-fill contrast ratio
  const softShadow = buildAdjustedArLightingPreset(base, 1.0, 0.1);
  const crispShadow = buildAdjustedArLightingPreset(base, 1.0, 0.95);
  assert.equal(
    crispShadow.keyIntensity / crispShadow.fillIntensity >
      softShadow.keyIntensity / softShadow.fillIntensity,
    true
  );
});

test('computeArShadowOverlayStyle scales grounded desk shadow by device, scale, ambient, and shadow sliders', () => {
  const zeroShadow = computeArShadowOverlayStyle({
    shadowIntensity: 0,
    ambientIntensity: 1.0,
    deviceKind: 'smartphone',
    deskScale: 1.0,
  });
  assert.equal(zeroShadow.opacity, 0);

  const fullShadowPhone = computeArShadowOverlayStyle({
    shadowIntensity: 1.0,
    ambientIntensity: 1.0,
    deviceKind: 'smartphone',
    deskScale: 1.0,
  });
  const fullShadowLaptop = computeArShadowOverlayStyle({
    shadowIntensity: 1.0,
    ambientIntensity: 1.0,
    deviceKind: 'macbook',
    deskScale: 1.0,
  });
  const zoomedLaptop = computeArShadowOverlayStyle({
    shadowIntensity: 1.0,
    ambientIntensity: 1.0,
    deviceKind: 'macbook',
    deskScale: 1.3,
  });

  assert.equal(fullShadowPhone.opacity > 0.7, true);
  assert.equal(fullShadowLaptop.widthPercent > fullShadowPhone.widthPercent, true);
  assert.equal(zoomedLaptop.widthPercent > fullShadowLaptop.widthPercent, true);

  const dimRoom = computeArShadowOverlayStyle({
    shadowIntensity: 0.65,
    ambientIntensity: 0.3,
    deviceKind: 'macbook',
    deskScale: 1.0,
  });
  const brightRoom = computeArShadowOverlayStyle({
    shadowIntensity: 0.65,
    ambientIntensity: 1.5,
    deviceKind: 'macbook',
    deskScale: 1.0,
  });
  assert.equal(brightRoom.backdropBrightness > dimRoom.backdropBrightness, true);
});
