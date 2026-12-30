import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  detectImageMimeFromMagicBytes,
  parseDataUrlAttachmentUpload,
  parseDataUrlImageUpload,
  parseMultipartFileUpload,
  parseMultipartImageUpload,
  persistCatalogAttachmentFile,
  persistCatalogMediaFile,
  promoteProductInlineMediaToDisk,
  recoverCatalogStoreInlineMedia,
  resolveExistingCatalogMediaPath,
  resolveLegacyCatalogMediaPublicFallbackPath,
  resolveSafeCatalogAttachmentPath,
  resolveSafeCatalogMediaPath,
  validateUploadedAttachmentBuffer,
  validateUploadedImageBuffer,
} from './catalogMediaServerHelpers';

const TINY_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const TINY_JPG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const TINY_WEBP = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from('VP8 ', 'ascii'),
]);

test('detectImageMimeFromMagicBytes recognizes PNG, JPEG, and WebP signatures', () => {
  assert.deepEqual(detectImageMimeFromMagicBytes(TINY_PNG), {
    mimeType: 'image/png',
    extension: 'png',
  });
  assert.deepEqual(detectImageMimeFromMagicBytes(TINY_JPG), {
    mimeType: 'image/jpeg',
    extension: 'jpg',
  });
  assert.deepEqual(detectImageMimeFromMagicBytes(TINY_WEBP), {
    mimeType: 'image/webp',
    extension: 'webp',
  });
  assert.equal(detectImageMimeFromMagicBytes(Buffer.from('not-an-image')), null);
});

test('validateUploadedImageBuffer rejects empty, oversized, spoofed, and corrupt buffers', () => {
  assert.equal(validateUploadedImageBuffer(Buffer.alloc(0)).valid, false);
  const oversized = validateUploadedImageBuffer(TINY_PNG, 'image/png', 8);
  assert.equal(oversized.valid, false);
  if (!oversized.valid) assert.equal(oversized.statusCode, 413);

  const spoofedMime = validateUploadedImageBuffer(TINY_PNG, 'image/svg+xml');
  assert.equal(spoofedMime.valid, false);

  const corrupt = validateUploadedImageBuffer(Buffer.from('hello world test'), 'image/jpeg');
  assert.equal(corrupt.valid, false);
});

test('parseMultipartImageUpload extracts exact binary image bytes without corruption', () => {
  const boundary = '----TestBoundary12345';
  const header = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="earbuds.png"\r\nContent-Type: image/png\r\n\r\n`,
    'latin1'
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'latin1');
  const body = Buffer.concat([header, TINY_PNG, footer]);

  const parsed = parseMultipartImageUpload(body, `multipart/form-data; boundary=${boundary}`);
  assert.ok(parsed);
  assert.equal(parsed.fileName, 'earbuds.png');
  assert.equal(parsed.mimeType, 'image/png');
  assert.equal(Buffer.compare(parsed.buffer, TINY_PNG), 0);
});

test('parseDataUrlImageUpload decodes valid base64 data URIs cleanly', () => {
  const dataUrl = `data:image/png;base64,${TINY_PNG.toString('base64')}`;
  const parsed = parseDataUrlImageUpload(dataUrl, 'earbuds.png');
  assert.ok(parsed);
  assert.equal(parsed.mimeType, 'image/png');
  assert.equal(Buffer.compare(parsed.buffer, TINY_PNG), 0);
  assert.equal(parseDataUrlImageUpload('data:text/html;base64,PGgxPg=='), null);
});

test('persistCatalogMediaFile and resolveSafeCatalogMediaPath store safely and prevent traversal', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onalaa-media-'));
  try {
    const validated = validateUploadedImageBuffer(TINY_JPG, 'image/jpeg');
    assert.equal(validated.valid, true);
    if (!validated.valid) return;

    const saved = persistCatalogMediaFile(tmpDir, validated);
    assert.ok(saved.publicUrl.startsWith('/api/catalog/media/prod-img-'));
    assert.ok(saved.fileName.endsWith('.jpg'));
    assert.equal(fs.existsSync(saved.filePath), true);

    const resolved = resolveSafeCatalogMediaPath(tmpDir, saved.fileName);
    assert.ok(resolved);
    assert.equal(resolved.filePath, saved.filePath);
    assert.equal(resolved.mimeType, 'image/jpeg');

    assert.equal(resolveSafeCatalogMediaPath(tmpDir, '../../etc/passwd'), null);
    assert.equal(resolveSafeCatalogMediaPath(tmpDir, 'bad.svg'), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('recoverCatalogStoreInlineMedia promotes inline product data URIs onto disk and deduplicates identical bytes', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onalaa-recover-'));
  try {
    const jpgDataUrl = `data:image/jpeg;base64,${TINY_JPG.toString('base64')}`;
    const webpDataUrl = `data:image/webp;base64,${TINY_WEBP.toString('base64')}`;
    const store = {
      records: [
        {
          product: {
            id: 'prod-fold-test',
            name: 'Samsung Galaxy Z Fold 8',
            price: 1670,
            stock: 10,
            sku: 'OAA-2585',
            images: [jpgDataUrl, webpDataUrl, '/api/catalog/media/existing.jpg'],
            colors: [{ id: 'c1', name: 'Black', imageUrl: jpgDataUrl }],
            colorImages: { Black: jpgDataUrl },
            variants: [{ id: 'v1', name: '256GB', image: webpDataUrl }],
          },
          updatedAtMs: 123456789,
          syncedToFirestore: false,
        },
        {
          product: {
            id: 'prod-clean',
            name: 'ACEFAST S5',
            price: 20,
            stock: 15,
            images: ['/api/catalog/media/clean.jpg'],
          },
          updatedAtMs: 987654321,
          syncedToFirestore: false,
        },
      ],
      deletedIds: [],
    };

    const result = recoverCatalogStoreInlineMedia(store, tmpDir);
    assert.equal(result.recoveredCount, 5);
    assert.deepEqual(result.updatedProductIds, ['prod-fold-test']);

    const updated = store.records[0].product;
    assert.equal(updated.price, 1670);
    assert.equal(updated.stock, 10);
    assert.equal(updated.sku, 'OAA-2585');
    assert.equal(store.records[0].updatedAtMs, 123456789);
    assert.ok(updated.images[0].startsWith('/api/catalog/media/prod-img-') && updated.images[0].endsWith('.jpg'));
    assert.ok(updated.images[1].startsWith('/api/catalog/media/prod-img-') && updated.images[1].endsWith('.webp'));
    assert.equal(updated.images[2], '/api/catalog/media/existing.jpg');
    assert.equal(updated.colorImages.Black, updated.images[0]);
    assert.equal(updated.colors[0].imageUrl, updated.images[0]);
    assert.equal(updated.variants[0].image, updated.images[1]);

    // Identical base64 payloads across fields only write 2 deduplicated files on disk
    assert.equal(fs.readdirSync(tmpDir).length, 2);

    // Non-inline record remains untouched
    assert.deepEqual(store.records[1].product.images, ['/api/catalog/media/clean.jpg']);

    // Direct single-product promotion also preserves non-image metadata
    const single = promoteProductInlineMediaToDisk(
      { id: 'prod-single', price: 99, images: ['https://example.com/a.jpg'] },
      tmpDir
    );
    assert.equal(single.convertedCount, 0);
    assert.equal(single.product.price, 99);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('resolveExistingCatalogMediaPath and recoverCatalogStoreInlineMedia heal orphaned Silver Shadow alias non-destructively', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onalaa-alias-'));
  try {
    const aliasTargetName = 'prod-img-1796038084421-3d7aab380708.jpg';
    const orphanedName = 'prod-img-1795961016432-c30e08d82b6f.webp';
    fs.writeFileSync(path.join(tmpDir, aliasTargetName), TINY_JPG);

    const resolved = resolveExistingCatalogMediaPath(tmpDir, orphanedName);
    assert.ok(resolved);
    assert.equal(path.basename(resolved.filePath), aliasTargetName);
    assert.equal(resolved.mimeType, 'image/jpeg');
    assert.equal(resolved.recoveredFromAlias, true);

    const store = {
      records: [
        {
          product: {
            id: 'prod-1795961457069',
            name: 'Samsung Galaxy S26 Ultra',
            price: 1190,
            stock: 15,
            images: ['/api/catalog/media/prod-img-1796038084421-3d7aab380708.jpg'],
            colors: [
              {
                id: 'color-silver-shadow',
                name: 'Silver Shadow',
                imageUrl: `/api/catalog/media/${orphanedName}`,
              },
            ],
            colorImages: {
              'Silver Shadow': `/api/catalog/media/${orphanedName}`,
            },
          },
        },
      ],
      deletedIds: [],
    };

    const recovery = recoverCatalogStoreInlineMedia(store, tmpDir);
    assert.equal(recovery.recoveredCount, 2);
    assert.deepEqual(recovery.updatedProductIds, ['prod-1795961457069']);
    assert.equal(
      store.records[0].product.colorImages['Silver Shadow'],
      `/api/catalog/media/${aliasTargetName}`
    );
    assert.equal(
      store.records[0].product.colors[0].imageUrl,
      `/api/catalog/media/${aliasTargetName}`
    );
    assert.equal(store.records[0].product.price, 1190);
    assert.equal(store.records[0].product.stock, 15);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('resolveExistingCatalogMediaPath heals orphaned S26 Ultra Black swatch filename to valid disk image', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onalaa-s26-alias-'));
  try {
    const validTarget = 'prod-img-1796569703502-a29177000f73.jpg';
    const orphanedBlack = 'prod-img-1796314744503-483d7a5c7c64.jpg';
    fs.writeFileSync(path.join(tmpDir, validTarget), TINY_JPG);

    const resolved = resolveExistingCatalogMediaPath(tmpDir, orphanedBlack);
    assert.ok(resolved);
    assert.equal(path.basename(resolved.filePath), validTarget);
    assert.equal(resolved.recoveredFromAlias, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('attachment helpers parse, validate, persist, and safely resolve PDF and TXT files while rejecting bad headers and traversal', () => {
  const pdfBuffer = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF', 'latin1');
  const txtBuffer = Buffer.from('ACEFAST E27 Quick Start Guide\n1. Clean surface.\n', 'utf8');
  const spoofedPdf = Buffer.from('NOT-A-PDF-HEADER', 'utf8');
  const binaryInTxt = Buffer.from([0x41, 0x42, 0x00, 0x43]);

  // Generic multipart extraction
  const boundary = '----AttachBoundary99';
  const header = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="acefast-manual.pdf"\r\nContent-Type: application/pdf\r\n\r\n`,
    'latin1'
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'latin1');
  const parsedMultipart = parseMultipartFileUpload(
    Buffer.concat([header, pdfBuffer, footer]),
    `multipart/form-data; boundary=${boundary}`
  );
  assert.ok(parsedMultipart);
  assert.equal(parsedMultipart.fileName, 'acefast-manual.pdf');
  assert.equal(Buffer.compare(parsedMultipart.buffer, pdfBuffer), 0);

  // Data URL parsing
  const pdfDataUrl = `data:application/pdf;base64,${pdfBuffer.toString('base64')}`;
  const parsedDataUrl = parseDataUrlAttachmentUpload(pdfDataUrl, 'acefast-manual.pdf');
  assert.ok(parsedDataUrl);
  assert.equal(Buffer.compare(parsedDataUrl.buffer, pdfBuffer), 0);

  // Validation checks
  const validPdf = validateUploadedAttachmentBuffer(pdfBuffer, 'acefast-manual.pdf', 'application/pdf');
  assert.equal(validPdf.valid, true);
  const validTxt = validateUploadedAttachmentBuffer(txtBuffer, 'notes.txt', 'text/plain');
  assert.equal(validTxt.valid, true);

  const rejectedSpoof = validateUploadedAttachmentBuffer(spoofedPdf, 'bad.pdf', 'application/pdf');
  assert.equal(rejectedSpoof.valid, false);
  const rejectedBinaryTxt = validateUploadedAttachmentBuffer(binaryInTxt, 'bad.txt', 'text/plain');
  assert.equal(rejectedBinaryTxt.valid, false);
  const rejectedExt = validateUploadedAttachmentBuffer(txtBuffer, 'script.exe', 'application/octet-stream');
  assert.equal(rejectedExt.valid, false);

  // Persistence & traversal protection
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onalaa-att-'));
  try {
    if (!validPdf.valid) return;
    const saved = persistCatalogAttachmentFile(tmpDir, validPdf);
    assert.ok(saved.publicUrl.startsWith('/api/catalog/attachments/prod-att-'));
    assert.ok(saved.storagePath.startsWith('attachments/prod-att-'));
    assert.equal(fs.existsSync(saved.filePath), true);

    const resolved = resolveSafeCatalogAttachmentPath(tmpDir, saved.fileName);
    assert.ok(resolved);
    assert.equal(resolved.filePath, saved.filePath);
    assert.equal(resolved.mimeType, 'application/pdf');

    assert.equal(resolveSafeCatalogAttachmentPath(tmpDir, '../secrets.pdf'), null);
    assert.equal(resolveSafeCatalogAttachmentPath(tmpDir, 'payload.html'), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('promoteProductInlineMediaToDisk skips failed disk writes without throwing', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onalaa-readonly-'));
  const fileAsDir = path.join(tmpDir, 'not-a-directory');
  fs.writeFileSync(fileAsDir, 'blocking file');
  try {
    const jpgDataUrl = `data:image/jpeg;base64,${TINY_JPG.toString('base64')}`;
    const product = {
      id: 'prod-d30-test',
      images: [jpgDataUrl],
      colorImages: { Black: jpgDataUrl },
      colors: [{ name: 'Black', imageUrl: jpgDataUrl }],
      variants: [{ id: 'v1', image: jpgDataUrl }],
    };

    const result = promoteProductInlineMediaToDisk(product, fileAsDir);
    assert.equal(result.convertedCount, 0);
    assert.equal(result.failedCount, 4);
    assert.deepEqual(result.product.images, [jpgDataUrl]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('resolveLegacyCatalogMediaPublicFallbackPath maps only explicitly orphaned filenames and keeps unknown/traversal paths null', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onalaa-pub-fallback-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'icon-512.png'), TINY_PNG);

    const recovered = resolveLegacyCatalogMediaPublicFallbackPath(
      tmpDir,
      'prod-img-1797777155127-7193a84f354d.webp'
    );
    assert.ok(recovered);
    assert.equal(path.basename(recovered.filePath), 'icon-512.png');
    assert.equal(recovered.mimeType, 'image/png');
    assert.equal(recovered.recoveredFromPublicFallback, true);

    assert.equal(
      resolveLegacyCatalogMediaPublicFallbackPath(tmpDir, 'prod-img-unknown-999.webp'),
      null
    );
    assert.equal(
      resolveLegacyCatalogMediaPublicFallbackPath(tmpDir, '../prod-img-1797777155127-7193a84f354d.webp'),
      null
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
