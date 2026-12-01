import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  getLocalConfirmedPriceDropAlerts,
  hasConfirmedLocalPriceDropAlert,
  subscribeToPriceDropAlert,
} from './priceDropAlertService';
import { PriceDropAlertPayload } from '../utils/priceDropAlertHelpers';
import {
  clearFirestoreQuotaCooldown,
  markFirestoreQuotaExceeded,
} from '../utils/firestoreQuotaHelpers';
import { Product } from '../types';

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
  id: 'prod-samsung-s26-ultra',
  name: 'Samsung Galaxy S26 Ultra',
  nameAr: 'سامسونج جالاكسي S26 ألترا',
  brand: 'Samsung',
  category: 'Smartphones',
  sku: 'SAM-S26U-256',
  originalPrice: 1299,
  price: 1199,
  stock: 8,
  images: ['/images/products/samsung_s26_ultra.png'],
  description: 'Flagship Android smartphone',
  specifications: [],
  warrantyMonths: 12,
  rating: 4.9,
  reviewCount: 18,
  soldCount: 25,
  isPublished: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};

describe('priceDropAlertService', () => {
  let memoryStorage: Storage;

  beforeEach(() => {
    memoryStorage = createMemoryStorage();
    clearFirestoreQuotaCooldown(memoryStorage);
  });

  it('rejects invalid email addresses before calling Firestore', async () => {
    let called = false;
    const result = await subscribeToPriceDropAlert(
      {
        product: sampleProduct,
        email: 'invalid-address@',
        lang: 'en',
      },
      {
        storage: memoryStorage,
        writeAlert: async () => {
          called = true;
        },
      }
    );

    assert.equal(called, false);
    assert.equal(result.success, false);
    assert.equal(result.errorCode, 'invalid-email');
    assert.equal(result.persistedToFirestore, false);
  });

  it('saves valid price drop alert to Firestore and caches confirmation locally', async () => {
    const captured: PriceDropAlertPayload[] = [];
    const result = await subscribeToPriceDropAlert(
      {
        product: sampleProduct,
        email: '  Deals.Hunter@Example.com ',
        lang: 'en',
        activePrice: 1149,
        selectedVariantId: 'var-512-titanium',
        selectedVariantLabel: 'Titanium Black · 512GB',
        activeSku: 'SAM-S26U-512',
        source: 'product_page',
      },
      {
        storage: memoryStorage,
        nowIso: () => '2026-12-01T12:00:00.000Z',
        writeAlert: async (payload) => {
          captured.push(payload);
        },
      }
    );

    assert.equal(result.success, true);
    assert.equal(result.alreadySubscribed, false);
    assert.equal(result.persistedToFirestore, true);
    assert.equal(result.subscribedPrice, 1149);
    assert.equal(result.email, 'deals.hunter@example.com');
    assert.equal(captured.length, 1);
    assert.equal(captured[0].id, 'prod-samsung-s26-ultra__deals_hunter_example_com');
    assert.equal(captured[0].status, 'pending');
    assert.equal(captured[0].subscribedPrice, 1149);
    assert.equal(captured[0].variantId, 'var-512-titanium');

    assert.equal(
      hasConfirmedLocalPriceDropAlert(
        {
          productId: sampleProduct.id,
          email: 'deals.hunter@example.com',
          activePrice: 1149,
          variantId: 'var-512-titanium',
        },
        memoryStorage
      ),
      true
    );
  });

  it('avoids duplicate Firestore writes for identical price/variant, but updates Firestore when price changes', async () => {
    let writeCount = 0;
    const savedPrices: number[] = [];

    const deps = {
      storage: memoryStorage,
      writeAlert: async (payload: PriceDropAlertPayload) => {
        writeCount += 1;
        savedPrices.push(payload.subscribedPrice);
      },
    };

    const first = await subscribeToPriceDropAlert(
      {
        product: sampleProduct,
        email: 'buyer@example.com',
        activePrice: 1199,
      },
      deps
    );
    assert.equal(first.success, true);
    assert.equal(writeCount, 1);

    // Repeat with same price -> local deduplication
    const duplicate = await subscribeToPriceDropAlert(
      {
        product: sampleProduct,
        email: 'buyer@example.com',
        activePrice: 1199,
      },
      deps
    );
    assert.equal(duplicate.success, true);
    assert.equal(duplicate.alreadySubscribed, true);
    assert.equal(writeCount, 1);

    // Repeat when product price changed -> updates Firestore threshold
    const updated = await subscribeToPriceDropAlert(
      {
        product: sampleProduct,
        email: 'buyer@example.com',
        activePrice: 1099,
      },
      deps
    );
    assert.equal(updated.success, true);
    assert.equal(updated.alreadySubscribed, false);
    assert.equal(writeCount, 2);
    assert.deepEqual(savedPrices, [1199, 1099]);
  });

  it('still attempts Firestore write even during read-quota cooldown', async () => {
    markFirestoreQuotaExceeded({ storage: memoryStorage });

    try {
      let writeCalled = false;
      const res = await subscribeToPriceDropAlert(
        {
          product: sampleProduct,
          email: 'cooldown@example.com',
          activePrice: 1199,
        },
        {
          storage: memoryStorage,
          writeAlert: async () => {
            writeCalled = true;
          },
        }
      );

      assert.equal(writeCalled, true);
      assert.equal(res.success, true);
      assert.equal(res.persistedToFirestore, true);
    } finally {
      clearFirestoreQuotaCooldown(memoryStorage);
    }
  });

  it('does not cache false success when network or quota write fails, allowing immediate retry', async () => {
    let attempts = 0;
    const failingResult = await subscribeToPriceDropAlert(
      {
        product: sampleProduct,
        email: 'retry@example.com',
        activePrice: 1199,
      },
      {
        storage: memoryStorage,
        writeAlert: async () => {
          attempts += 1;
          throw new Error('offline');
        },
      }
    );

    assert.equal(failingResult.success, false);
    assert.equal(failingResult.errorCode, 'write-failed');
    assert.equal(getLocalConfirmedPriceDropAlerts(memoryStorage).length, 0);

    const quotaResult = await subscribeToPriceDropAlert(
      {
        product: sampleProduct,
        email: 'retry@example.com',
        activePrice: 1199,
      },
      {
        storage: memoryStorage,
        writeAlert: async () => {
          attempts += 1;
          const quotaErr = Object.assign(new Error('Quota exceeded'), {
            code: 'resource-exhausted',
          });
          throw quotaErr;
        },
      }
    );

    assert.equal(quotaResult.success, false);
    assert.equal(quotaResult.errorCode, 'quota-exceeded');
    assert.equal(getLocalConfirmedPriceDropAlerts(memoryStorage).length, 0);

    const recoveryResult = await subscribeToPriceDropAlert(
      {
        product: sampleProduct,
        email: 'retry@example.com',
        activePrice: 1199,
      },
      {
        storage: memoryStorage,
        writeAlert: async () => {
          attempts += 1;
        },
      }
    );

    assert.equal(attempts, 3);
    assert.equal(recoveryResult.success, true);
    assert.equal(getLocalConfirmedPriceDropAlerts(memoryStorage).length, 1);
  });

  it('invokes permission error handler with price_drop_alerts path on permission-denied', async () => {
    let capturedPath = '';
    const result = await subscribeToPriceDropAlert(
      {
        product: sampleProduct,
        email: 'perm@example.com',
        activePrice: 1199,
      },
      {
        storage: memoryStorage,
        writeAlert: async () => {
          throw Object.assign(new Error('Missing or insufficient permissions'), {
            code: 'permission-denied',
          });
        },
        onPermissionError: (_err, path) => {
          capturedPath = path;
        },
      }
    );

    assert.equal(capturedPath, 'price_drop_alerts/prod-samsung-s26-ultra__perm_example_com');
    assert.equal(result.success, false);
    assert.equal(result.errorCode, 'permission-denied');
    assert.equal(getLocalConfirmedPriceDropAlerts(memoryStorage).length, 0);
  });
});
