import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanupProductMediaTargets,
  flushPendingStorageCleanupQueue,
  rollbackUploadedMediaOnWriteFailure,
} from './productMediaService';
import { executeFirestoreWriteWithStorageCleanup } from './productFirestoreService';
import {
  DEFAULT_STAGED_ORPHAN_GRACE_MS,
  readPendingStorageCleanupLedger,
  stagePendingStorageUploads,
  StorageLike,
} from '../utils/storageCleanupHelpers';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('rollbackUploadedMediaOnWriteFailure deletes newly uploaded Firebase Storage targets and ignores pre-existing assets', async () => {
  const storage = createMemoryStorage();
  const deletedPaths: string[] = [];

  const imgUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp50%2Fgallery1.webp?alt=media';
  const pdfUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp50%2Fattachments%2Fspec.pdf?alt=media';

  const result = await rollbackUploadedMediaOnWriteFailure({
    productId: 'p50',
    reason: 'firestore_error',
    targets: [
      { url: imgUrl, storagePath: 'products/p50/gallery1.webp' },
      { url: pdfUrl, storagePath: 'products/p50/attachments/spec.pdf' },
      { url: '/images/local-existing.jpg' },
    ],
    deps: {
      storage,
      isAuthenticatedFn: () => true,
      deleteObjectFn: async (target) => {
        if (target.storagePath) deletedPaths.push(target.storagePath);
        return { deleted: true };
      },
    },
  });

  assert.equal(result.attemptedCount, 2);
  assert.equal(result.deletedCount, 2);
  assert.equal(result.skippedCount, 1);
  assert.deepEqual(result.failedPaths, []);
  assert.deepEqual(deletedPaths.sort(), [
    'products/p50/attachments/spec.pdf',
    'products/p50/gallery1.webp',
  ]);
  assert.equal(readPendingStorageCleanupLedger(storage).length, 0);
});

test('cleanupProductMediaTargets queues failed deletions for automated retry and clears them on subsequent flush', async () => {
  const storage = createMemoryStorage();
  let failDeletes = true;
  const deletedOnFlush: string[] = [];

  const firstAttempt = await cleanupProductMediaTargets(
    [
      {
        url: 'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp77%2Fphoto.jpg?alt=media',
        storagePath: 'products/p77/photo.jpg',
      },
    ],
    {
      productId: 'p77',
      queueFailuresForRetry: true,
      deps: {
        storage,
        isAuthenticatedFn: () => true,
        deleteObjectFn: async (target) => {
          if (failDeletes) {
            return { deleted: false, error: 'network unavailable' };
          }
          if (target.storagePath) deletedOnFlush.push(target.storagePath);
          return { deleted: true };
        },
      },
    }
  );

  assert.equal(firstAttempt.deletedCount, 0);
  assert.deepEqual(firstAttempt.failedPaths, ['products/p77/photo.jpg']);
  assert.equal(firstAttempt.queuedRetryCount, 1);
  assert.equal(readPendingStorageCleanupLedger(storage).length, 1);

  // Now network recovers -> flushPendingStorageCleanupQueue deletes the orphan cleanly
  failDeletes = false;
  const flushRes = await flushPendingStorageCleanupQueue([], {
    deps: {
      storage,
      isAuthenticatedFn: () => true,
      deleteObjectFn: async (target) => {
        if (target.storagePath) deletedOnFlush.push(target.storagePath);
        return { deleted: true };
      },
    },
  });

  assert.equal(flushRes.sweptCount, 1);
  assert.equal(flushRes.deletedCount, 1);
  assert.deepEqual(deletedOnFlush, ['products/p77/photo.jpg']);
  assert.equal(readPendingStorageCleanupLedger(storage).length, 0);
});

test('flushPendingStorageCleanupQueue preserves committed catalog assets and sweeps expired uncommitted uploads', async () => {
  const storage = createMemoryStorage();
  const savedUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp2%2Fsaved.webp?alt=media';
  const orphanUrl =
    'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp2%2Forphan.webp?alt=media';

  stagePendingStorageUploads(
    [
      { url: savedUrl, storagePath: 'products/p2/saved.webp' },
      { url: orphanUrl, storagePath: 'products/p2/orphan.webp' },
    ],
    { productId: 'p2', reason: 'staged', nowMs: 1_000 },
    storage
  );

  const deleted: string[] = [];
  const flushOutcome = await flushPendingStorageCleanupQueue(
    [
      {
        id: 'p2',
        images: [savedUrl],
      },
    ],
    {
      nowMs: 1_000 + DEFAULT_STAGED_ORPHAN_GRACE_MS + 5_000,
      deps: {
        storage,
        isAuthenticatedFn: () => true,
        deleteObjectFn: async (target) => {
          if (target.storagePath) deleted.push(target.storagePath);
          return { deleted: true };
        },
      },
    }
  );

  assert.equal(flushOutcome.prunedCommittedCount, 1);
  assert.equal(flushOutcome.sweptCount, 1);
  assert.equal(flushOutcome.deletedCount, 1);
  assert.deepEqual(deleted, ['products/p2/orphan.webp']);
  assert.equal(readPendingStorageCleanupLedger(storage).length, 0);
});

test('executeFirestoreWriteWithStorageCleanup automatically deletes newly uploaded Storage files on Firestore error or AbortSignal cancellation', async () => {
  const storage = createMemoryStorage();
  const newlyUploaded = [
    {
      url: 'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp88%2Fnew1.webp?alt=media',
      storagePath: 'products/p88/new1.webp',
    },
    {
      url: 'https://firebasestorage.googleapis.com/v0/b/bucket/o/products%2Fp88%2Fattachments%2Fguide.pdf?alt=media',
      storagePath: 'products/p88/attachments/guide.pdf',
    },
  ];

  // Case 1: Firestore returns permission/validation error
  const deletedOnError: string[] = [];
  const errResult = await executeFirestoreWriteWithStorageCleanup({
    productId: 'p88',
    cleanupTargetsOnFailure: newlyUploaded,
    writeFn: async () => ({
      persisted: false,
      status: 'error',
      errorMessage: 'Missing or insufficient permissions.',
    }),
    cleanupDeps: {
      storage,
      isAuthenticatedFn: () => true,
      deleteObjectFn: async (t) => {
        if (t.storagePath) deletedOnError.push(t.storagePath);
        return { deleted: true };
      },
    },
  });

  assert.equal(errResult.persisted, false);
  assert.equal(errResult.status, 'error');
  assert.deepEqual(deletedOnError.sort(), [
    'products/p88/attachments/guide.pdf',
    'products/p88/new1.webp',
  ]);

  // Case 2: Write canceled via AbortSignal
  const abortController = new AbortController();
  abortController.abort();
  const deletedOnCancel: string[] = [];
  const cancelResult = await executeFirestoreWriteWithStorageCleanup({
    productId: 'p88',
    cleanupTargetsOnFailure: newlyUploaded,
    signal: abortController.signal,
    writeFn: async () => {
      throw new Error('Should not run Firestore write when already aborted');
    },
    cleanupDeps: {
      storage,
      isAuthenticatedFn: () => true,
      deleteObjectFn: async (t) => {
        if (t.storagePath) deletedOnCancel.push(t.storagePath);
        return { deleted: true };
      },
    },
  });

  assert.equal(cancelResult.persisted, false);
  assert.equal(cancelResult.status, 'canceled');
  assert.deepEqual(deletedOnCancel.sort(), [
    'products/p88/attachments/guide.pdf',
    'products/p88/new1.webp',
  ]);

  // Case 3: Firestore write succeeds -> does NOT delete newly uploaded files and commits ledger
  stagePendingStorageUploads(newlyUploaded, { productId: 'p88', reason: 'staged' }, storage);
  const deletedOnSuccess: string[] = [];
  const okResult = await executeFirestoreWriteWithStorageCleanup({
    productId: 'p88',
    cleanupTargetsOnFailure: newlyUploaded,
    committedTargetsOnSuccess: newlyUploaded,
    writeFn: async () => ({
      persisted: true,
      status: 'saved',
    }),
    cleanupDeps: {
      storage,
      isAuthenticatedFn: () => true,
      deleteObjectFn: async (t) => {
        if (t.storagePath) deletedOnSuccess.push(t.storagePath);
        return { deleted: true };
      },
    },
  });

  assert.equal(okResult.persisted, true);
  assert.equal(okResult.status, 'saved');
  assert.deepEqual(deletedOnSuccess, []);
  assert.equal(readPendingStorageCleanupLedger(storage).length, 0);
});
