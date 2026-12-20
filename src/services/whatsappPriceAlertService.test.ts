import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  getLocalWhatsAppPriceAlerts,
  hasLocalWhatsAppPriceAlert,
  subscribeToWhatsAppPriceAlert,
} from './whatsappPriceAlertService';
import type { WhatsAppPriceDropAlertPayload } from '../utils/whatsappPriceAlertHelpers';
import { clearFirestoreQuotaCooldown } from '../utils/firestoreQuotaHelpers';
import type { Product } from '../types';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

const sampleProduct: Product = {
  id: 'prod-macbook-m4',
  name: 'MacBook Pro 14 M4',
  nameAr: 'ماك بوك برو 14 M4',
  brand: 'Apple',
  category: 'Laptops',
  sku: 'APL-MBP14-M4',
  originalPrice: 1799,
  price: 1699,
  stock: 4,
  images: ['/images/products/macbook_pro.png'],
  description: 'Apple Silicon laptop',
  specifications: [],
  warrantyMonths: 12,
  rating: 5,
  reviewCount: 7,
  isPublished: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};

describe('whatsappPriceAlertService', () => {
  let memoryStorage: Storage;

  beforeEach(() => {
    memoryStorage = createMemoryStorage();
    clearFirestoreQuotaCooldown(memoryStorage);
  });

  it('rejects invalid phone numbers and target prices >= current price before calling Firestore', async () => {
    let called = false;
    const badPhone = await subscribeToWhatsAppPriceAlert(
      { product: sampleProduct, whatsappPhone: '123', lang: 'en' },
      { storage: memoryStorage, writeAlert: async () => { called = true; } }
    );
    assert.equal(called, false);
    assert.equal(badPhone.success, false);
    assert.equal(badPhone.errorCode, 'invalid-phone');

    const badTarget = await subscribeToWhatsAppPriceAlert(
      {
        product: sampleProduct,
        whatsappPhone: '70 123 456',
        activePrice: 1699,
        targetPrice: 1699,
        lang: 'en',
      },
      { storage: memoryStorage, writeAlert: async () => { called = true; } }
    );
    assert.equal(called, false);
    assert.equal(badTarget.success, false);
    assert.equal(badTarget.errorCode, 'invalid-target-price');
  });

  it('persists valid WhatsApp alert to Firestore and deduplicates identical resubmissions', async () => {
    const written: WhatsAppPriceDropAlertPayload[] = [];
    const deps = {
      storage: memoryStorage,
      nowIso: () => '2026-12-20T05:00:00.000Z',
      writeAlert: async (payload: WhatsAppPriceDropAlertPayload) => {
        written.push(payload);
      },
    };

    const first = await subscribeToWhatsAppPriceAlert(
      {
        product: sampleProduct,
        whatsappPhone: '70 555 666',
        customerName: 'Nadia',
        activePrice: 1699,
        targetPrice: 1529.1,
        discountThresholdPercent: 10,
      },
      deps
    );
    assert.equal(first.success, true);
    assert.equal(first.alreadySubscribed, false);
    assert.equal(first.persistedToFirestore, true);
    assert.equal(written.length, 1);
    assert.equal(written[0].whatsappPhone, '+961 70 555 666');
    assert.equal(written[0].targetPrice, 1529.1);

    const dup = await subscribeToWhatsAppPriceAlert(
      {
        product: sampleProduct,
        whatsappPhone: '+961 70 555 666',
        activePrice: 1699,
        targetPrice: 1529.1,
      },
      deps
    );
    assert.equal(dup.success, true);
    assert.equal(dup.alreadySubscribed, true);
    assert.equal(written.length, 1);
    assert.equal(
      hasLocalWhatsAppPriceAlert(
        {
          productId: sampleProduct.id,
          whatsappPhone: '70 555 666',
          activePrice: 1699,
          targetPrice: 1529.1,
        },
        memoryStorage
      ),
      true
    );
  });

  it('queues alert locally with honest feedback when Firestore hits quota limit', async () => {
    const result = await subscribeToWhatsAppPriceAlert(
      {
        product: sampleProduct,
        whatsappPhone: '71 888 999',
        activePrice: 1699,
        targetPrice: 1500,
      },
      {
        storage: memoryStorage,
        writeAlert: async () => {
          throw { code: 'resource-exhausted', message: 'Quota exceeded' };
        },
      }
    );

    assert.equal(result.success, true);
    assert.equal(result.persistedToFirestore, false);
    assert.equal(result.queuedLocally, true);
    assert.match(result.messageEn, /saved on this device/i);
    assert.equal(getLocalWhatsAppPriceAlerts(memoryStorage).length, 1);
  });
});
