import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateScannedCouponPayload,
  formatCouponSavingsSummary,
  isValidCouponQrImageFile,
  mapCouponCameraErrorToMessage,
  normalizeCouponToken,
  parseScannedCouponCode,
} from './couponQrHelpers';

test('normalizeCouponToken strips hash, spaces, and uppercases', () => {
  assert.equal(normalizeCouponToken('  #onalaa 10  '), 'ONALAA10');
  assert.equal(normalizeCouponToken('freeship'), 'FREESHIP');
});

test('parseScannedCouponCode parses JSON coupon payloads', () => {
  const res = parseScannedCouponCode('{"coupon":"onalaa10","campaign":"summer"}');
  assert.deepEqual(res, {
    couponCode: 'ONALAA10',
    sourceFormat: 'json',
    rawText: '{"coupon":"onalaa10","campaign":"summer"}',
  });

  const res2 = parseScannedCouponCode('{"promoCode":"freeship"}');
  assert.equal(res2?.couponCode, 'FREESHIP');
  assert.equal(res2?.sourceFormat, 'json');
});

test('parseScannedCouponCode parses standard and hash-routed URLs', () => {
  const standard = parseScannedCouponCode('https://onalaastore.com/checkout?promo=welcome10&ref=qr');
  assert.equal(standard?.couponCode, 'WELCOME10');
  assert.equal(standard?.sourceFormat, 'url');

  const hashUrl = parseScannedCouponCode('https://onalaastore.com/#/cart?coupon=CHOUF10');
  assert.equal(hashUrl?.couponCode, 'CHOUF10');
  assert.equal(hashUrl?.sourceFormat, 'url');
});

test('parseScannedCouponCode parses English and Arabic labeled flyer text', () => {
  const en = parseScannedCouponCode('ON ALAA STORE\nPROMO CODE: onalaa10\nValid in Lebanon');
  assert.equal(en?.couponCode, 'ONALAA10');
  assert.equal(en?.sourceFormat, 'labeled');

  const ar = parseScannedCouponCode('كود الخصم: FREESHIP');
  assert.equal(ar?.couponCode, 'FREESHIP');
  assert.equal(ar?.sourceFormat, 'labeled');
});

test('parseScannedCouponCode finds known embedded tokens and falls back to plain token', () => {
  const embedded = parseScannedCouponCode('Enjoy 10% off today with WELCOME10 at checkout!');
  assert.equal(embedded?.couponCode, 'WELCOME10');
  assert.equal(embedded?.sourceFormat, 'embedded');

  const plain = parseScannedCouponCode('  summer25  ');
  assert.equal(plain?.couponCode, 'SUMMER25');
  assert.equal(plain?.sourceFormat, 'plain');

  assert.equal(parseScannedCouponCode('   '), null);
});

test('evaluateScannedCouponPayload validates real discount and rejects unknown codes', () => {
  const valid10 = evaluateScannedCouponPayload('{"code":"ONALAA10"}', 500, 4);
  assert.equal(valid10.parsed?.couponCode, 'ONALAA10');
  assert.equal(valid10.validation?.isValid, true);
  assert.equal(valid10.validation?.discount, 50);

  const freeShip = evaluateScannedCouponPayload('https://onalaastore.com/#/checkout?coupon=FREESHIP', 200, 4);
  assert.equal(freeShip.validation?.isValid, true);
  assert.equal(freeShip.validation?.discount, 4);

  const invalid = evaluateScannedCouponPayload('FAKE99', 500, 4);
  assert.equal(invalid.parsed?.couponCode, 'FAKE99');
  assert.equal(invalid.validation?.isValid, false);
  assert.equal(invalid.validation?.discount, 0);
});

test('isValidCouponQrImageFile enforces type/ext and 10MB limit', () => {
  assert.equal(isValidCouponQrImageFile({ type: 'image/png', name: 'qr.png', size: 2048 }), true);
  assert.equal(isValidCouponQrImageFile({ type: '', name: 'coupon.WEBP', size: 1024 }), true);
  assert.equal(isValidCouponQrImageFile({ type: 'application/pdf', name: 'doc.pdf', size: 1024 }), false);
  assert.equal(isValidCouponQrImageFile({ type: 'image/png', name: 'empty.png', size: 0 }), false);
  assert.equal(isValidCouponQrImageFile({ type: 'image/png', name: 'huge.png', size: 12 * 1024 * 1024 }), false);
});

test('formatCouponSavingsSummary produces localized labels', () => {
  assert.equal(formatCouponSavingsSummary('ONALAA10', 45, 'en'), 'You save $45 USD');
  assert.equal(formatCouponSavingsSummary('ONALAA10', 45, 'ar'), 'خصم بقيمة -$45 USD');
  assert.equal(formatCouponSavingsSummary('FREESHIP', 4, 'en'), 'Free Delivery (-$4 USD)');
  assert.equal(formatCouponSavingsSummary('FREESHIP', 4, 'ar'), 'توصيل مجاني (-$4 USD)');
});

test('mapCouponCameraErrorToMessage returns coupon-tailored EN/AR messages', () => {
  const denied = new Error('Permission denied');
  denied.name = 'NotAllowedError';
  const enMsg = mapCouponCameraErrorToMessage(denied, 'en');
  assert.equal(enMsg.reason, 'permission_denied');
  assert.match(enMsg.detail, /coupon QR/i);

  const arMsg = mapCouponCameraErrorToMessage(denied, 'ar');
  assert.equal(arMsg.reason, 'permission_denied');
  assert.match(arMsg.detail, /كوبون QR/);
});
