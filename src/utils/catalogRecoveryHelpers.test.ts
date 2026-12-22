import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  listCatalogAttachmentFiles,
  listCatalogMediaFiles,
  reconcileCatalogStoreWithDiskMedia,
  resolveCatalogProductAliasId,
} from './catalogRecoveryHelpers';
import type { CatalogOverlayRecord } from './catalogMergeHelpers';

function makeTempMediaDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'on-alaa-recovery-test-'));
}

test('listCatalogMediaFiles filters tiny <=500B test fixtures and sorts newest first', () => {
  const dir = makeTempMediaDir();
  try {
    fs.writeFileSync(path.join(dir, 'prod-img-1795956765819-e4015a3e3c8b.png'), Buffer.alloc(78, 1));
    fs.writeFileSync(path.join(dir, 'prod-img-1796038398835-2b6fea5d9347.webp'), Buffer.alloc(1200, 2));
    fs.writeFileSync(path.join(dir, 'prod-img-1796118998987-6cc13c97a26d.jpg'), Buffer.alloc(2400, 3));
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'ignore');

    const files = listCatalogMediaFiles(dir);
    assert.deepEqual(
      files.map((f) => f.fileName),
      [
        'prod-img-1796118998987-6cc13c97a26d.jpg',
        'prod-img-1796038398835-2b6fea5d9347.webp',
      ]
    );
    assert.equal(files[0].url, '/api/catalog/media/prod-img-1796118998987-6cc13c97a26d.jpg');
    assert.equal(files[0].mimeType, 'image/jpeg');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('listCatalogAttachmentFiles lists uploaded image and document attachments newest-first with safe filtering', () => {
  const dir = makeTempMediaDir();
  try {
    fs.writeFileSync(path.join(dir, '.hidden.png'), Buffer.alloc(1200, 1));
    fs.writeFileSync(path.join(dir, 'tiny-fixture.png'), Buffer.alloc(200, 1));
    fs.writeFileSync(path.join(dir, 'script.exe'), Buffer.alloc(2000, 1));
    fs.writeFileSync(
      path.join(dir, 'prod-att-1797939896722-4a3889ee6b33-product-front.png'),
      Buffer.alloc(1600, 2)
    );
    fs.writeFileSync(
      path.join(dir, 'prod-att-1797940268707-8b9857c3278b-user-manual.pdf'),
      Buffer.alloc(2400, 3)
    );

    const files = listCatalogAttachmentFiles(dir);
    assert.deepEqual(
      files.map((f) => f.fileName),
      [
        'prod-att-1797940268707-8b9857c3278b-user-manual.pdf',
        'prod-att-1797939896722-4a3889ee6b33-product-front.png',
      ]
    );
    assert.equal(files[0].url, '/api/catalog/attachments/prod-att-1797940268707-8b9857c3278b-user-manual.pdf');
    assert.equal(files[0].source, 'attachment');
    assert.equal(files[0].kind, 'file');
    assert.equal(files[0].displayName, 'user-manual.pdf');
    assert.equal(files[0].uploadedAtMs, 1797940268707);

    assert.equal(files[1].url, '/api/catalog/attachments/prod-att-1797939896722-4a3889ee6b33-product-front.png');
    assert.equal(files[1].source, 'attachment');
    assert.equal(files[1].kind, 'image');
    assert.equal(files[1].displayName, 'product-front.png');
    assert.equal(files[1].uploadedAtMs, 1797939896722);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('reconcileCatalogStoreWithDiskMedia restores lost products and reattaches orphaned photos idempotently while respecting deletedIds', () => {
  const dir = makeTempMediaDir();
  try {
    fs.writeFileSync(path.join(dir, 'prod-img-1796118998987-6cc13c97a26d.jpg'), Buffer.alloc(1500, 1));
    fs.writeFileSync(path.join(dir, 'prod-img-1796116068443-b5e0b0d421c9.png'), Buffer.alloc(1500, 2));
    fs.writeFileSync(path.join(dir, 'prod-img-1796038398835-2b6fea5d9347.webp'), Buffer.alloc(1500, 3));

    const store: { records: CatalogOverlayRecord[]; deletedIds: string[] } = {
      records: [],
      deletedIds: ['prod-1795958017209'],
    };

    const firstPass = reconcileCatalogStoreWithDiskMedia(store, dir);
    assert.equal(firstPass.changed, true);
    assert.deepEqual(firstPass.addedIds, ['prod-oppo-reno12-pro', 'prod-1796039827971']);
    assert.equal(store.records.length, 2);

    const bagRec = store.records.find((r) => r.product.id === 'prod-oppo-reno12-pro');
    assert.equal(bagRec?.mergeMediaIntoCloud, true);
    assert.equal(bagRec?.syncedToFirestore, true);

    const acefastRec = store.records.find((r) => r.product.id === 'prod-1796039827971');
    assert.equal(acefastRec?.syncedToFirestore, false);
    assert.deepEqual(acefastRec?.product.images, [
      '/api/catalog/media/prod-img-1796116068443-b5e0b0d421c9.png',
    ]);

    // Second pass must be a no-op
    const secondPass = reconcileCatalogStoreWithDiskMedia(store, dir);
    assert.equal(secondPass.changed, false);
    assert.equal(store.records.length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('resolveCatalogProductAliasId maps legacy 9 IN 1 HUB alias ID to canonical Firestore ID', () => {
  assert.equal(resolveCatalogProductAliasId('prod-1796073864112'), 'prod-1795438698720');
  assert.equal(resolveCatalogProductAliasId('prod-other'), 'prod-other');
});
