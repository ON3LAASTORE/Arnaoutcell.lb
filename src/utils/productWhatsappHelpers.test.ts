import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuickOrderWhatsAppMessage,
  buildQuickOrderWhatsAppUrl,
  DEFAULT_WHATSAPP_NUMBER,
  sanitizeWhatsAppPhone,
} from './productWhatsappHelpers';

test('sanitizeWhatsAppPhone formats international, local 8-digit, and fallback numbers cleanly', () => {
  assert.equal(sanitizeWhatsAppPhone('+961 70 773 067'), '96170773067');
  assert.equal(sanitizeWhatsAppPhone('70 773 067'), '96170773067');
  assert.equal(sanitizeWhatsAppPhone(''), DEFAULT_WHATSAPP_NUMBER);
  assert.equal(sanitizeWhatsAppPhone(undefined), DEFAULT_WHATSAPP_NUMBER);
});

test('buildQuickOrderWhatsAppMessage includes product name and current price in English', () => {
  const message = buildQuickOrderWhatsAppMessage({
    productName: 'Samsung Galaxy S26 Ultra',
    currentPrice: 1190,
    selectedColor: 'Titanium Black',
    selectedCapacity: '512GB',
    sku: 'SAM-S26U-512',
    lang: 'en',
  });

  assert.ok(message.includes('Samsung Galaxy S26 Ultra'));
  assert.ok(message.includes('$1,190.00 USD'));
  assert.ok(message.includes('Titanium Black'));
  assert.ok(message.includes('512GB'));
  assert.ok(message.includes('SAM-S26U-512'));
});

test('buildQuickOrderWhatsAppMessage includes quantity & subtotal when quantity > 1 and supports Arabic', () => {
  const message = buildQuickOrderWhatsAppMessage({
    productName: 'سامسونج جالاكسي S26 الترا',
    currentPrice: 1190,
    quantity: 2,
    lang: 'ar',
  });

  assert.ok(message.includes('سامسونج جالاكسي S26 الترا'));
  assert.ok(message.includes('$1,190.00 USD'));
  assert.ok(message.includes('$2,380.00 USD'));
  assert.ok(message.includes('الكمية: 2'));
});

test('buildQuickOrderWhatsAppUrl produces valid wa.me URL decoding back to product name and current price', () => {
  const url = buildQuickOrderWhatsAppUrl({
    productName: 'Apple iPhone 16 Pro Max 256GB',
    currentPrice: 1249,
    storeWhatsapp: '+961 70 773 067',
    lang: 'en',
  });

  assert.ok(url.startsWith('https://wa.me/96170773067?text='));
  const parsed = new URL(url);
  const decoded = parsed.searchParams.get('text') || '';
  assert.ok(decoded.includes('Apple iPhone 16 Pro Max 256GB'));
  assert.ok(decoded.includes('$1,249.00 USD'));
});
