import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanProductFaqForFirestore,
  DEFAULT_PRODUCT_FAQS,
  getAvailableFaqTopics,
  isValidProductFaqId,
  ProductFaqRecord,
  resolveProductFaqsForProduct,
  validateProductFaqPayload,
} from './productFaqHelpers';
import { Product } from '../types';

function makeSampleProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-iphone16promax',
    name: 'iPhone 16 Pro Max',
    nameAr: 'آيفون 16 برو ماكس',
    brand: 'Apple',
    category: 'Smartphones',
    sku: 'APL-16PM-256',
    originalPrice: 1299,
    price: 1199,
    stock: 6,
    images: ['/images/products/iphone16.jpg'],
    description: 'Flagship titanium smartphone.',
    specifications: [],
    variants: [
      { id: 'v-256', name: '256GB', price: 1199, stock: 4, sku: 'APL-16PM-256' },
      { id: 'v-512', name: '512GB', price: 1399, stock: 2, sku: 'APL-16PM-512' },
    ],
    colors: ['Desert Titanium', 'Black Titanium'],
    warrantyMonths: 18,
    warrantyTerms: 'Official Apple MEA service center support included.',
    isPublished: true,
    rating: 4.9,
    reviewCount: 12,
    createdAt: '2025-01-10T00:00:00.000Z',
    ...overrides,
  };
}

describe('productFaqHelpers', () => {
  it('validates all default local FAQs against the Firestore blueprint constraints', () => {
    assert.ok(DEFAULT_PRODUCT_FAQS.length >= 6);
    for (const faq of DEFAULT_PRODUCT_FAQS) {
      const cleaned = cleanProductFaqForFirestore(faq);
      const result = validateProductFaqPayload(cleaned);
      assert.equal(
        result.valid,
        true,
        `Default FAQ ${faq.id} failed blueprint validation: ${result.errors.join(', ')}`
      );
    }
  });

  it('rejects dirty or out-of-bounds FAQ payloads', () => {
    assert.equal(isValidProductFaqId('valid-faq_1'), true);
    assert.equal(isValidProductFaqId('../bad/path'), false);
    assert.equal(isValidProductFaqId(''), false);

    const invalid = validateProductFaqPayload({
      id: 'bad id with spaces',
      questionEn: '',
      questionAr: 'سؤال',
      answerEn: 'Valid answer',
      answerAr: 'إجابة',
      topic: 'unknown_topic',
      displayOrder: -5,
      isPublished: 'yes',
      extraUnexpectedField: true,
    });
    assert.equal(invalid.valid, false);
    assert.ok(invalid.errors.length >= 5);
  });

  it('sanitizes oversized fields and clamps displayOrder in cleanProductFaqForFirestore', () => {
    const cleaned = cleanProductFaqForFirestore({
      id: 'faq-custom-1',
      questionEn: 'Q'.repeat(400),
      questionAr: 'س'.repeat(400),
      answerEn: 'A'.repeat(2500),
      answerAr: 'ج'.repeat(2500),
      topic: 'warranty',
      category: 'Audio',
      displayOrder: 999999,
      isPublished: true,
    });

    assert.equal((cleaned.questionEn as string).length, 300);
    assert.equal((cleaned.answerEn as string).length, 2000);
    assert.equal(cleaned.displayOrder, 10000);
    assert.equal(validateProductFaqPayload(cleaned).valid, true);
  });

  it('interpolates product specs, warranty months, stock status, and variants dynamically', () => {
    const product = makeSampleProduct();
    const faqs = resolveProductFaqsForProduct({
      product,
      lang: 'en',
      storeSettings: { storeName: 'ON ALAA STORE', whatsapp: '70 773 067' },
    });

    const warrantyFaq = faqs.find((f) => f.id === 'faq-pdp-warranty');
    assert.ok(warrantyFaq);
    assert.match(warrantyFaq.answer, /18-month official warranty/i);
    assert.match(warrantyFaq.answer, /Apple MEA service center/i);

    const stockFaq = faqs.find((f) => f.id === 'faq-pdp-availability-variants');
    assert.ok(stockFaq);
    assert.match(stockFaq.answer, /6 units ready for dispatch/i);
    assert.match(stockFaq.answer, /2 capacity\/edition options/i);
    assert.match(stockFaq.answer, /2 finishes/i);
  });

  it('scopes category-specific FAQs cleanly to matching product categories', () => {
    const phoneFaqs = resolveProductFaqsForProduct({
      product: makeSampleProduct({ category: 'Smartphones' }),
      lang: 'en',
    });
    assert.ok(phoneFaqs.some((f) => f.id === 'faq-pdp-smartphone-pta'));
    assert.equal(phoneFaqs.some((f) => f.id === 'faq-pdp-audio-compatibility'), false);

    const audioFaqs = resolveProductFaqsForProduct({
      product: makeSampleProduct({ id: 'prod-airpods', name: 'AirPods Pro 2', category: 'Audio' }),
      lang: 'en',
    });
    assert.ok(audioFaqs.some((f) => f.id === 'faq-pdp-audio-compatibility'));
    assert.equal(audioFaqs.some((f) => f.id === 'faq-pdp-smartphone-pta'), false);
  });

  it('lets Firestore docs override local FAQs, add product-specific FAQs, or unpublish items', () => {
    const product = makeSampleProduct();
    const cloudFaqs: ProductFaqRecord[] = [
      {
        id: 'faq-pdp-lebanon-delivery',
        topic: 'shipping',
        displayOrder: 5,
        isPublished: true,
        questionEn: 'Cloud Override Delivery Question',
        questionAr: 'سؤال التوصيل المحدث من السحابة',
        answerEn: 'Free VIP Chouf courier for {{productName}} today.',
        answerAr: 'توصيل مجاني في الشوف اليوم.',
      },
      {
        id: 'faq-specific-iphone16pm',
        topic: 'product',
        productId: 'prod-iphone16promax',
        displayOrder: 1,
        isPublished: true,
        questionEn: 'Does it include a USB-C braided cable in the box?',
        questionAr: 'هل يتضمن كابل USB-C في العلبة؟',
        answerEn: 'Yes, includes the original Apple USB-C woven cable.',
        answerAr: 'نعم، يتضمن الكابل الأصلي داخل العلبة.',
      },
      {
        id: 'faq-other-product-only',
        topic: 'product',
        productId: 'prod-galaxy-s25',
        displayOrder: 2,
        isPublished: true,
        questionEn: 'Samsung specific question',
        questionAr: 'سؤال خاص بسامسونج',
        answerEn: 'Samsung only',
        answerAr: 'سامسونج فقط',
      },
      {
        id: 'faq-pdp-returns-exchange',
        topic: 'returns',
        displayOrder: 60,
        isPublished: false,
        questionEn: 'Hidden',
        questionAr: 'مخفي',
        answerEn: 'Hidden',
        answerAr: 'مخفي',
      },
    ];

    const resolved = resolveProductFaqsForProduct({
      product,
      cloudFaqs,
      lang: 'en',
    });

    assert.equal(resolved[0].id, 'faq-specific-iphone16pm');
    assert.equal(resolved[0].source, 'firestore');
    assert.equal(resolved[0].isProductSpecific, true);

    const deliveryFaq = resolved.find((f) => f.id === 'faq-pdp-lebanon-delivery');
    assert.ok(deliveryFaq);
    assert.equal(deliveryFaq.source, 'firestore');
    assert.match(deliveryFaq.answer, /Free VIP Chouf courier for iPhone 16 Pro Max today/);

    assert.equal(resolved.some((f) => f.id === 'faq-other-product-only'), false);
    assert.equal(resolved.some((f) => f.id === 'faq-pdp-returns-exchange'), false);
  });

  it('supports Arabic localization and topic filtering', () => {
    const product = makeSampleProduct();
    const allAr = resolveProductFaqsForProduct({ product, lang: 'ar' });
    assert.ok(allAr.some((f) => f.question.includes('آيفون 16 برو ماكس')));

    const topics = getAvailableFaqTopics(allAr, 'ar');
    assert.equal(topics[0].key, 'all');
    assert.equal(topics[0].count, allAr.length);

    const warrantyOnly = resolveProductFaqsForProduct({
      product,
      lang: 'ar',
      topicFilter: 'warranty',
    });
    assert.equal(warrantyOnly.length, 1);
    assert.equal(warrantyOnly[0].topic, 'warranty');
  });
});
