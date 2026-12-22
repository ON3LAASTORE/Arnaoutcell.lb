import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPriceDropAlertDocId,
  buildPriceDropAlertPayload,
  formatPriceDropConfirmation,
  formatPriceDropUsd,
  formatVariantSummary,
  resolveSafePriceDropImageUrl,
  validatePriceDropEmail,
} from './priceDropAlertHelpers';
import { Product } from '../types';

const sampleProduct: Product = {
  id: 'prod-tecno-spark-50c',
  name: 'TECNO SPARK 50C 256GB 4+4GB RAM',
  nameAr: 'تكنو سبارك 50C سعة 256 جيجابايت',
  brand: 'Tecno',
  category: 'Smartphones',
  sku: 'TEC-SPK50C-256',
  originalPrice: 149,
  price: 129,
  stock: 15,
  images: ['/images/products/tecno_spark_50c.png'],
  description: 'Sample smartphone',
  specifications: [],
  warrantyMonths: 12,
  rating: 4.8,
  reviewCount: 12,
  soldCount: 40,
  isPublished: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};

describe('priceDropAlertHelpers', () => {
  it('validates and normalizes customer emails cleanly', () => {
    const emptyRes = validatePriceDropEmail('   ');
    assert.equal(emptyRes.valid, false);
    assert.ok(emptyRes.errorEn);
    assert.ok(emptyRes.errorAr);

    const invalidRes = validatePriceDropEmail('bad-email@domain');
    assert.equal(invalidRes.valid, false);

    const validRes = validatePriceDropEmail('  Buyer.Name+Deals@Example.COM ');
    assert.equal(validRes.valid, true);
    assert.equal(validRes.normalizedEmail, 'buyer.name+deals@example.com');
  });

  it('builds deterministic Firestore-safe document IDs within 128 chars', () => {
    const docId = buildPriceDropAlertDocId(
      'prod-tecno-spark-50c',
      'User.One+tag@gmail.com'
    );
    assert.match(docId, /^[a-zA-Z0-9_-]+$/);
    assert.ok(docId.length > 0 && docId.length <= 128);
    assert.equal(docId, 'prod-tecno-spark-50c__user_one_tag_gmail_com');

    const longId = buildPriceDropAlertDocId('p'.repeat(90), `${'a'.repeat(100)}@example.com`);
    assert.match(longId, /^[a-zA-Z0-9_-]+$/);
    assert.ok(longId.length <= 128);
  });

  it('omits oversized or data URI images and keeps clean URLs within blueprint limits', () => {
    const dataUri = 'data:image/png;base64,' + 'A'.repeat(2500);
    assert.equal(resolveSafePriceDropImageUrl([dataUri]), undefined);
    assert.equal(
      resolveSafePriceDropImageUrl([dataUri, '/images/products/tecno_spark_50c.png']),
      '/images/products/tecno_spark_50c.png'
    );
  });

  it('builds a schema-compliant PriceDropAlertPayload matching firestore.rules bounds', () => {
    const payload = buildPriceDropAlertPayload({
      product: {
        ...sampleProduct,
        images: ['data:image/jpeg;base64,' + 'B'.repeat(2000)],
      },
      email: 'Customer@Example.com',
      lang: 'ar',
      activePrice: 119.5,
      selectedVariantId: 'var-256-black',
      selectedVariantLabel: formatVariantSummary({
        selectedColor: 'Midnight Black',
        selectedCapacity: '256GB',
      }),
      activeSku: 'TEC-SPK50C-BLK',
      activeImageUrl: '/images/products/tecno_spark_50c.png',
      source: 'product_page',
      createdAt: '2026-12-01T10:00:00.000Z',
    });

    assert.equal(payload.id, 'prod-tecno-spark-50c__customer_example_com');
    assert.equal(payload.productId, 'prod-tecno-spark-50c');
    assert.equal(payload.email, 'customer@example.com');
    assert.equal(payload.lang, 'ar');
    assert.equal(payload.status, 'pending');
    assert.equal(payload.subscribedPrice, 119.5);
    assert.equal(payload.variantId, 'var-256-black');
    assert.equal(payload.variantLabel, 'Midnight Black · 256GB');
    assert.equal(payload.productSku, 'TEC-SPK50C-BLK');
    assert.equal(payload.productImage, '/images/products/tecno_spark_50c.png');
    assert.equal(payload.source, 'product_page');
    assert.equal(payload.createdAt, '2026-12-01T10:00:00.000Z');
    assert.equal('notifiedAt' in payload, false);
  });

  it('formats USD price labels and bilingual confirmations accurately', () => {
    assert.equal(formatPriceDropUsd(129), '$129');
    assert.equal(formatPriceDropUsd(129.95), '$129.95');
    assert.equal(formatPriceDropUsd(1124.1), '$1,124.10');

    const freshMsg = formatPriceDropConfirmation({
      email: 'test@example.com',
      productName: 'TECNO SPARK 50C',
      subscribedPrice: 129,
      alreadySubscribed: false,
    });
    assert.ok(freshMsg.messageEn.includes('$129'));
    assert.ok(freshMsg.messageAr.includes('$129'));

    const dupMsg = formatPriceDropConfirmation({
      email: 'test@example.com',
      productName: 'TECNO SPARK 50C',
      subscribedPrice: 129,
      alreadySubscribed: true,
    });
    assert.ok(dupMsg.messageEn.includes('already tracking'));
    assert.ok(dupMsg.messageAr.includes('مسبقاً'));
  });
});
