import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearProductFaqServiceCache,
  fetchPublishedProductFaqs,
  mapFirestoreDocToProductFaq,
} from './productFaqService';
import { ProductFaqRecord } from '../utils/productFaqHelpers';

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
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('productFaqService', () => {
  beforeEach(() => {
    clearProductFaqServiceCache();
  });

  it('fetches cloud FAQs and caches them for subsequent calls within TTL', async () => {
    const storage = createMemoryStorage();
    let cloudCalls = 0;
    const sampleDocs: ProductFaqRecord[] = [
      {
        id: 'faq-cloud-1',
        questionEn: 'Cloud FAQ?',
        questionAr: 'سؤال سحابي؟',
        answerEn: 'Yes, synced from Firestore.',
        answerAr: 'نعم، متزامن من فايرستور.',
        topic: 'warranty',
        displayOrder: 5,
        isPublished: true,
      },
    ];

    const first = await fetchPublishedProductFaqs(undefined, {
      storage,
      now: () => 1_000_000,
      fetchCloudDocs: async () => {
        cloudCalls += 1;
        return sampleDocs;
      },
    });

    assert.equal(first.source, 'firestore');
    assert.equal(first.fromCache, false);
    assert.equal(first.faqs.length, 1);
    assert.equal(cloudCalls, 1);

    const second = await fetchPublishedProductFaqs(undefined, {
      storage,
      now: () => 1_000_000 + 60_000,
      fetchCloudDocs: async () => {
        cloudCalls += 1;
        return [];
      },
    });

    assert.equal(second.source, 'cache');
    assert.equal(second.fromCache, true);
    assert.equal(second.faqs.length, 1);
    assert.equal(cloudCalls, 1);
  });

  it('returns local source cleanly when Firestore has zero FAQ documents', async () => {
    const storage = createMemoryStorage();
    const res = await fetchPublishedProductFaqs(undefined, {
      storage,
      fetchCloudDocs: async () => [],
    });

    assert.equal(res.source, 'local');
    assert.equal(res.fromCache, false);
    assert.deepEqual(res.faqs, []);
  });

  it('handles quota errors and quota cooldown without crashing', async () => {
    const storage = createMemoryStorage();
    let quotaMarked = false;

    const quotaRes = await fetchPublishedProductFaqs(undefined, {
      storage,
      isQuotaLimited: () => false,
      onQuotaExceeded: () => {
        quotaMarked = true;
      },
      fetchCloudDocs: async () => {
        const err = new Error('Quota exceeded for free daily read units') as Error & { code?: string };
        err.code = 'resource-exhausted';
        throw err;
      },
    });

    assert.equal(quotaMarked, true);
    assert.equal(quotaRes.source, 'local');
    assert.equal(quotaRes.fromCache, true);

    let skippedFetchCalled = false;
    const cooldownRes = await fetchPublishedProductFaqs(undefined, {
      storage,
      isQuotaLimited: () => true,
      fetchCloudDocs: async () => {
        skippedFetchCalled = true;
        return [];
      },
    });
    assert.equal(skippedFetchCalled, false);
    assert.equal(cooldownRes.source, 'local');
  });

  it('falls back cleanly on unavailable errors without marking quota cooldown', async () => {
    const storage = createMemoryStorage();
    let quotaMarked = false;

    const res = await fetchPublishedProductFaqs(undefined, {
      storage,
      isQuotaLimited: () => false,
      onQuotaExceeded: () => {
        quotaMarked = true;
      },
      fetchCloudDocs: async () => {
        const err = new Error('Firestore is currently unavailable.') as Error & { code?: string };
        err.code = 'unavailable';
        throw err;
      },
    });

    assert.equal(quotaMarked, false);
    assert.equal(res.source, 'local');
    assert.equal(res.fromCache, true);
  });

  it('surfaces permission-denied errors through onPermissionError hook', async () => {
    const storage = createMemoryStorage();
    let reportedPath = '';

    const res = await fetchPublishedProductFaqs(undefined, {
      storage,
      onPermissionError: (_err, path) => {
        reportedPath = path;
      },
      fetchCloudDocs: async () => {
        const err = new Error('Missing or insufficient permissions') as Error & { code?: string };
        err.code = 'permission-denied';
        throw err;
      },
    });

    assert.equal(reportedPath, 'product_faqs');
    assert.equal(res.fromCache, true);
  });

  it('maps valid and malformed Firestore documents safely', () => {
    const valid = mapFirestoreDocToProductFaq('faq-test-1', {
      questionEn: 'Includes adapter?',
      answerEn: 'Cable included in the sealed box.',
      topic: 'shipping',
      displayOrder: 12.6,
      isPublished: true,
    });
    assert.ok(valid);
    assert.equal(valid.id, 'faq-test-1');
    assert.equal(valid.questionAr, 'Includes adapter?');
    assert.equal(valid.displayOrder, 13);

    const invalid = mapFirestoreDocToProductFaq('../invalid', {
      questionEn: '',
      answerEn: '',
    });
    assert.equal(invalid, null);
  });
});
