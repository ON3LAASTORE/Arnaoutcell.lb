import test from 'node:test';
import assert from 'node:assert/strict';
import {
  commitStorageUploads,
  createUploadCancellationRegistry,
  deduplicateCleanupTargets,
  DEFAULT_STAGED_ORPHAN_GRACE_MS,
  markStorageCleanupRetryEntries,
  partitionPendingStorageLedger,
  PENDING_STORAGE_CLEANUP_LEDGER_KEY,
  readPendingStorageCleanupLedger,
  stagePendingStorageUploads,
  StorageLike,
} from './storageCleanupHelpers';
import type { Product } from '../types';

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, val) => {
      store.set(key, val);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

test('deduplicateCleanupTargets filters non-Firebase media and merges url + storagePath', () => {
  const fbUrl =
    'https://firebasestorage.googleapis.com/v0/b/my-bucket/o/products%2Fp1%2Fhero.webp?alt=media';
  const result = deduplicateCleanupTargets([
    { url: '/images/local.jpg' },
    { url: 'data:image/png;base64,AAAA' },
    { url: 'https://images.unsplash.com/photo-123' },
    { url: fbUrl },
    { storagePath: 'products/p1/hero.webp' },
    { storagePath: 'products/p1/attachments/manual.pdf' },
  ]);

  assert.equal(result.nonFirebaseCount, 3);
  assert.equal(result.firebaseTargets.length, 2);
  assert.deepEqual(result.firebaseTargets[0], {
    url: fbUrl,
    storagePath: 'products/p1/hero.webp',
  });
  assert.deepEqual(result.firebaseTargets[1], {
    storagePath: 'products/p1/attachments/manual.pdf',
  });
});

test('stagePendingStorageUploads and commitStorageUploads manage persistent cleanup ledger safely', () => {
  const storage = createMemoryStorage();
  const imgUrl =
    'https://firebasestorage.googleapis.com/v0/b/my-bucket/o/products%2Fp10%2Fmain.jpg?alt=media';
  const unusedUrl =
    'https://firebasestorage.googleapis.com/v0/b/my-bucket/o/products%2Fp10%2Funused.jpg?alt=media';

  stagePendingStorageUploads(
    [
      { url: imgUrl, storagePath: 'products/p10/main.jpg' },
      { url: unusedUrl, storagePath: 'products/p10/unused.jpg' },
    ],
    { productId: 'p10', reason: 'staged', nowMs: 1000 },
    storage
  );

  assert.equal(readPendingStorageCleanupLedger(storage).length, 2);

  commitStorageUploads([{ storagePath: 'products/p10/main.jpg' }], storage);
  const remaining = readPendingStorageCleanupLedger(storage);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].storagePath, 'products/p10/unused.jpg');

  commitStorageUploads([{ url: unusedUrl }], storage);
  assert.equal(readPendingStorageCleanupLedger(storage).length, 0);
  assert.equal(storage.getItem(PENDING_STORAGE_CLEANUP_LEDGER_KEY), null);
});

test('partitionPendingStorageLedger protects saved catalog files, active sessions, and fresh staged entries', () => {
  const storage = createMemoryStorage();
  const savedUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp1%2Fsaved.webp?alt=media';
  const orphanFailedUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp1%2Ffailed.webp?alt=media';
  const staleAbandonedUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp1%2Fstale.webp?alt=media';
  const activeFreshUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp1%2Ffresh.webp?alt=media';

  stagePendingStorageUploads(
    [
      { url: savedUrl, storagePath: 'products/p1/saved.webp' },
      { url: staleAbandonedUrl, storagePath: 'products/p1/stale.webp' },
    ],
    { productId: 'p1', reason: 'staged', nowMs: 1_000 },
    storage
  );
  stagePendingStorageUploads(
    [{ url: activeFreshUrl, storagePath: 'products/p1/fresh.webp' }],
    { productId: 'p1', reason: 'staged', nowMs: 1_000 + DEFAULT_STAGED_ORPHAN_GRACE_MS },
    storage
  );
  markStorageCleanupRetryEntries(
    [{ target: { url: orphanFailedUrl, storagePath: 'products/p1/failed.webp' }, error: 'offline' }],
    { productId: 'p1', nowMs: 1_000 + DEFAULT_STAGED_ORPHAN_GRACE_MS },
    storage
  );

  const activeProducts: Partial<Product>[] = [
    {
      id: 'p1',
      images: [savedUrl],
    },
  ];

  const partitioned = partitionPendingStorageLedger(
    readPendingStorageCleanupLedger(storage),
    activeProducts,
    {
      activeSessionKeys: new Set(['products/p1/fresh.webp']),
      nowMs: 1_000 + DEFAULT_STAGED_ORPHAN_GRACE_MS + 1000,
    }
  );

  assert.deepEqual(
    partitioned.committedCatalogTargets.map((t) => t.storagePath),
    ['products/p1/saved.webp']
  );
  assert.deepEqual(
    partitioned.sweepableTargets.map((t) => t.storagePath).sort(),
    ['products/p1/failed.webp', 'products/p1/stale.webp']
  );
  assert.deepEqual(
    partitioned.retainedEntries.map((t) => t.storagePath),
    ['products/p1/fresh.webp']
  );
});

test('createUploadCancellationRegistry invalidates tokens and invokes active upload cancel callbacks', () => {
  const registry = createUploadCancellationRegistry();
  const initialGen = registry.getGeneration();
  let cancelledCount = 0;

  const unregisterFirst = registry.registerCancelTask(() => {
    cancelledCount += 1;
  });
  registry.registerCancelTask(() => {
    cancelledCount += 10;
  });

  assert.equal(registry.getActiveTaskCount(), 2);
  assert.equal(registry.isStale(initialGen), false);

  unregisterFirst();
  assert.equal(registry.getActiveTaskCount(), 1);

  const triggered = registry.cancelAllActiveUploads();
  assert.equal(triggered, 1);
  assert.equal(cancelledCount, 10);
  assert.equal(registry.isStale(initialGen), true);
  assert.equal(registry.getActiveTaskCount(), 0);
});
