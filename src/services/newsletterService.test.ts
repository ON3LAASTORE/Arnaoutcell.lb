import test from 'node:test';
import assert from 'node:assert/strict';
import { subscribeToNewsletter, getLocalSubscribers } from './newsletterService';
import { NewsletterSubscriberPayload } from '../utils/newsletterHelpers';
import {
  clearFirestoreQuotaCooldown,
  markFirestoreQuotaExceeded,
} from '../utils/firestoreQuotaHelpers';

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

test('subscribeToNewsletter writes validated payload to Firestore and caches confirmed subscriber', async () => {
  const storage = createMemoryStorage();
  const writtenPayloads: NewsletterSubscriberPayload[] = [];

  const result = await subscribeToNewsletter('  VIP.Buyer@Chouf.LB ', 'en', 'footer', {
    storage,
    nowIso: () => '2026-11-30T11:30:00.000Z',
    writeSubscriber: async (payload) => {
      writtenPayloads.push(payload);
    },
  });

  assert.equal(result.success, true);
  assert.equal(result.alreadySubscribed, false);
  assert.equal(result.persistedToFirestore, true);
  assert.equal(result.email, 'vip.buyer@chouf.lb');
  assert.deepEqual(writtenPayloads, [
    {
      id: 'vip_buyer_chouf_lb',
      email: 'vip.buyer@chouf.lb',
      subscribedAt: '2026-11-30T11:30:00.000Z',
      lang: 'en',
      source: 'footer',
    },
  ]);
  assert.deepEqual(getLocalSubscribers(storage), ['vip.buyer@chouf.lb']);

  // Duplicate submission uses confirmed local cache
  const duplicateResult = await subscribeToNewsletter('vip.buyer@chouf.lb', 'en', 'footer', {
    storage,
    writeSubscriber: async (payload) => {
      writtenPayloads.push(payload);
    },
  });

  assert.equal(duplicateResult.success, true);
  assert.equal(duplicateResult.alreadySubscribed, true);
  assert.equal(duplicateResult.persistedToFirestore, true);
  assert.equal(writtenPayloads.length, 1);
});

test('subscribeToNewsletter does not skip Firestore write when read-quota cooldown is active', async () => {
  const storage = createMemoryStorage();
  const writtenPayloads: NewsletterSubscriberPayload[] = [];

  markFirestoreQuotaExceeded({ storage });

  try {
    const result = await subscribeToNewsletter('deals@onalaastore.com', 'ar', 'footer', {
      storage,
      nowIso: () => '2026-11-30T12:00:00.000Z',
      writeSubscriber: async (payload) => {
        writtenPayloads.push(payload);
      },
    });

    assert.equal(result.success, true);
    assert.equal(result.persistedToFirestore, true);
    assert.equal(writtenPayloads.length, 1);
    assert.equal(writtenPayloads[0]?.lang, 'ar');
  } finally {
    clearFirestoreQuotaCooldown(storage);
  }
});

test('subscribeToNewsletter does not cache locally when Firestore write fails offline, allowing retry to succeed', async () => {
  const storage = createMemoryStorage();
  let shouldFail = true;
  let writeAttempts = 0;

  const firstAttempt = await subscribeToNewsletter('retry.user@example.com', 'en', 'footer', {
    storage,
    writeSubscriber: async () => {
      writeAttempts += 1;
      if (shouldFail) {
        const err = new Error('Failed to get document because the client is offline.') as Error & {
          code?: string;
        };
        err.code = 'unavailable';
        throw err;
      }
    },
  });

  assert.equal(firstAttempt.success, false);
  assert.equal(firstAttempt.persistedToFirestore, false);
  assert.equal(firstAttempt.errorCode, 'write-failed');
  assert.deepEqual(getLocalSubscribers(storage), []);

  // Retry once connectivity returns
  shouldFail = false;
  const secondAttempt = await subscribeToNewsletter('retry.user@example.com', 'en', 'footer', {
    storage,
    writeSubscriber: async () => {
      writeAttempts += 1;
    },
  });

  assert.equal(secondAttempt.success, true);
  assert.equal(secondAttempt.alreadySubscribed, false);
  assert.equal(secondAttempt.persistedToFirestore, true);
  assert.equal(writeAttempts, 2);
  assert.deepEqual(getLocalSubscribers(storage), ['retry.user@example.com']);
});

test('subscribeToNewsletter returns quota-exceeded failure honestly without caching subscriber', async () => {
  const storage = createMemoryStorage();

  const result = await subscribeToNewsletter('quota@example.com', 'en', 'footer', {
    storage,
    writeSubscriber: async () => {
      const err = new Error('Quota exceeded.') as Error & { code?: string };
      err.code = 'resource-exhausted';
      throw err;
    },
  });

  assert.equal(result.success, false);
  assert.equal(result.persistedToFirestore, false);
  assert.equal(result.errorCode, 'quota-exceeded');
  assert.deepEqual(getLocalSubscribers(storage), []);
});

test('subscribeToNewsletter invokes permission error handler with newsletter_subscribers/{id} path', async () => {
  const storage = createMemoryStorage();
  let capturedPath: string | null = null;

  await assert.rejects(
    () =>
      subscribeToNewsletter('blocked@example.com', 'en', 'footer', {
        storage,
        writeSubscriber: async () => {
          const err = new Error('Missing or insufficient permissions.') as Error & { code?: string };
          err.code = 'permission-denied';
          throw err;
        },
        onPermissionError: (_error, path) => {
          capturedPath = path;
          throw new Error(`Permission denied on ${path}`);
        },
      }),
    /newsletter_subscribers\/blocked_example_com/
  );

  assert.equal(capturedPath, 'newsletter_subscribers/blocked_example_com');
  assert.deepEqual(getLocalSubscribers(storage), []);
});

test('subscribeToNewsletter rejects malformed emails before calling Firestore', async () => {
  const storage = createMemoryStorage();
  let called = false;

  const result = await subscribeToNewsletter('not-valid-email', 'en', 'footer', {
    storage,
    writeSubscriber: async () => {
      called = true;
    },
  });

  assert.equal(result.success, false);
  assert.equal(result.errorCode, 'invalid-email');
  assert.equal(called, false);
  assert.deepEqual(getLocalSubscribers(storage), []);
});
