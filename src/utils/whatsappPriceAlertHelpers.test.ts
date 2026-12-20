import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateWhatsAppAlertPhone,
  buildWhatsAppPriceAlertDocId,
  computeTargetPriceFromPercent,
  buildWhatsAppPriceAlertPayload,
  buildWhatsAppOptInUrl,
  formatWhatsAppAlertConfirmation,
} from './whatsappPriceAlertHelpers';
import type { Product } from '../types';

const sampleProduct: Product = {
  id: 'prod-iphone-16-pm',
  name: 'Apple iPhone 16 Pro Max',
  nameAr: 'آيفون 16 برو ماكس',
  brand: 'Apple',
  category: 'Smartphones',
  sku: 'APL-16PM-256',
  originalPrice: 1399,
  price: 1299,
  stock: 5,
  images: ['data:image/png;base64,abc', '/images/products/iphone_16_pm.png'],
  description: 'Flagship phone',
  specifications: [],
  warrantyMonths: 12,
  rating: 4.9,
  reviewCount: 10,
  isPublished: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};

test('validateWhatsAppAlertPhone normalizes Lebanese and international numbers and rejects invalid input', () => {
  assert.equal(validateWhatsAppAlertPhone('').valid, false);
  assert.equal(validateWhatsAppAlertPhone('70-abc-222').valid, false);
  assert.equal(validateWhatsAppAlertPhone('1234').valid, false);

  const lbLocal = validateWhatsAppAlertPhone('70 773 067');
  assert.equal(lbLocal.valid, true);
  assert.equal(lbLocal.normalizedPhone, '+961 70 773 067');
  assert.equal(lbLocal.e164Digits, '96170773067');

  const lbZero = validateWhatsAppAlertPhone('03123456');
  assert.equal(lbZero.valid, true);
  assert.equal(lbZero.normalizedPhone, '+961 3 123 456');
  assert.equal(lbZero.e164Digits, '9613123456');

  const intl = validateWhatsAppAlertPhone('+1 (555) 234-5678');
  assert.equal(intl.valid, true);
  assert.equal(intl.normalizedPhone, '+15552345678');
});

test('computeTargetPriceFromPercent computes rounded target USD price cleanly', () => {
  assert.equal(computeTargetPriceFromPercent(1000, 10), 900);
  assert.equal(computeTargetPriceFromPercent(1299, 15), 1104.15);
  assert.equal(computeTargetPriceFromPercent(500, 0), 500);
  assert.equal(computeTargetPriceFromPercent(0, 10), 0);
});

test('buildWhatsAppPriceAlertDocId and payload comply strictly with Firestore schema bounds', () => {
  const docId = buildWhatsAppPriceAlertDocId('prod-iphone-16-pm', '+961 70 773 067');
  assert.match(docId, /^[a-zA-Z0-9_-]+$/);
  assert.equal(docId, 'wa_prod-iphone-16-pm__96170773067');

  const payload = buildWhatsAppPriceAlertPayload({
    product: sampleProduct,
    whatsappPhone: '+961 70 773 067',
    customerName: 'Rami',
    targetPrice: 1169.1,
    discountThresholdPercent: 10,
    selectedVariantId: 'var-256-desert',
    selectedVariantLabel: 'Desert Titanium · 256GB',
    lang: 'en',
    createdAt: '2026-12-20T05:00:00.000Z',
  });

  assert.equal(payload.channel, 'whatsapp');
  assert.equal(payload.status, 'pending');
  assert.equal(payload.notifiedAt, undefined);
  assert.equal(payload.subscribedPrice, 1299);
  assert.equal(payload.targetPrice, 1169.1);
  assert.equal(payload.discountThresholdPercent, 10);
  assert.equal(payload.customerName, 'Rami');
  // Skips inline data URI image
  assert.equal(payload.productImage, '/images/products/iphone_16_pm.png');
});

test('buildWhatsAppOptInUrl generates valid pre-filled EN and AR wa.me URLs', () => {
  const payload = buildWhatsAppPriceAlertPayload({
    product: sampleProduct,
    whatsappPhone: '+961 70 111 222',
    targetPrice: 1150,
    selectedVariantLabel: '256GB',
  });

  const enUrl = buildWhatsAppOptInUrl('70 773 067', payload, 'en');
  assert.ok(enUrl.startsWith('https://wa.me/96170773067?text='));
  assert.ok(decodeURIComponent(enUrl).includes('Apple iPhone 16 Pro Max'));
  assert.ok(decodeURIComponent(enUrl).includes('$1,150'));

  const arUrl = buildWhatsAppOptInUrl('+961 70 773 067', payload, 'ar');
  assert.ok(arUrl.startsWith('https://wa.me/96170773067?text='));
  assert.ok(decodeURIComponent(arUrl).includes('آيفون 16 برو ماكس'));
});

test('formatWhatsAppAlertConfirmation distinguishes fresh, duplicate, and local-queued states', () => {
  const fresh = formatWhatsAppAlertConfirmation({
    whatsappPhone: '+961 70 111 222',
    productName: 'iPhone 16 Pro',
    subscribedPrice: 1099,
    targetPrice: 999,
  });
  assert.match(fresh.messageEn, /activated/);
  assert.match(fresh.messageEn, /\$999/);

  const dup = formatWhatsAppAlertConfirmation({
    whatsappPhone: '+961 70 111 222',
    productName: 'iPhone 16 Pro',
    subscribedPrice: 1099,
    alreadySubscribed: true,
  });
  assert.match(dup.messageEn, /already subscribed/);

  const local = formatWhatsAppAlertConfirmation({
    whatsappPhone: '+961 70 111 222',
    productName: 'iPhone 16 Pro',
    subscribedPrice: 1099,
    queuedLocally: true,
  });
  assert.match(local.messageEn, /saved on this device/);
});
