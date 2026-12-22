import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractMediaDisplayName,
  isMediaLibraryImageItem,
  mergeMediaLibraryItems,
  upsertMediaLibraryItem,
} from './catalogMediaLibraryHelpers';

test('isMediaLibraryImageItem classifies images and document files accurately', () => {
  assert.equal(
    isMediaLibraryImageItem({
      fileName: 'prod-img-1797940378482-8a94455cbd2f.png',
      url: '/api/catalog/media/prod-img-1797940378482-8a94455cbd2f.png',
      mimeType: 'image/png',
    }),
    true
  );
  assert.equal(
    isMediaLibraryImageItem({
      fileName: 'prod-att-1797939896722-4a3889ee6b33-99181ea6_removalai_p.png',
      url: '/api/catalog/attachments/prod-att-1797939896722-4a3889ee6b33-99181ea6_removalai_p.png',
      mimeType: 'image/png',
      kind: 'image',
    }),
    true
  );
  assert.equal(
    isMediaLibraryImageItem({
      fileName: 'prod-att-1797939896722-abc123-warranty-sheet.pdf',
      url: '/api/catalog/attachments/prod-att-1797939896722-abc123-warranty-sheet.pdf',
      mimeType: 'application/pdf',
      kind: 'file',
    }),
    false
  );
  assert.equal(
    isMediaLibraryImageItem({
      fileName: 'manual.pdf',
      url: '/api/catalog/attachments/manual.pdf',
      mimeType: 'application/pdf',
    }),
    false
  );
});

test('extractMediaDisplayName strips generated prod-att prefixes cleanly', () => {
  assert.equal(
    extractMediaDisplayName({
      fileName: 'prod-att-1797939896722-4a3889ee6b33-iphone-16-front.png',
    }),
    'iphone-16-front.png'
  );
  assert.equal(
    extractMediaDisplayName({
      fileName: 'prod-att-1797939896722-4a3889ee6b33-iphone-16-front.png',
      displayName: 'iPhone 16 Front.png',
    }),
    'iPhone 16 Front.png'
  );
  assert.equal(
    extractMediaDisplayName({
      fileName: 'prod-img-1797940378482-8a94455cbd2f.png',
    }),
    'prod-img-1797940378482-8a94455cbd2f.png'
  );
});

test('mergeMediaLibraryItems deduplicates by URL, preserves richer metadata, and sorts newest first', () => {
  const olderMedia = {
    fileName: 'prod-img-1796000000000-aaa111.jpg',
    url: '/api/catalog/media/prod-img-1796000000000-aaa111.jpg',
    sizeBytes: 12000,
    uploadedAtMs: 1796000000000,
    mimeType: 'image/jpeg',
    source: 'media' as const,
    kind: 'image' as const,
  };
  const attachmentImage = {
    fileName: 'prod-att-1797939896722-4a3889ee6b33-front.png',
    url: '/api/catalog/attachments/prod-att-1797939896722-4a3889ee6b33-front.png',
    sizeBytes: 90773,
    uploadedAtMs: 1797939896722,
    mimeType: 'image/png',
    source: 'attachment' as const,
    kind: 'image' as const,
  };
  const enrichedAttachment = {
    ...attachmentImage,
    displayName: 'Front Photo.png',
    sizeBytes: 0,
  };

  const merged = mergeMediaLibraryItems([olderMedia, attachmentImage], [enrichedAttachment]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].url, attachmentImage.url);
  assert.equal(merged[0].sizeBytes, 90773);
  assert.equal(merged[0].displayName, 'Front Photo.png');
  assert.equal(merged[1].url, olderMedia.url);
});

test('upsertMediaLibraryItem places newly uploaded item at the top without duplicates', () => {
  const existing = [
    {
      fileName: 'prod-img-1796000000000-aaa111.jpg',
      url: '/api/catalog/media/prod-img-1796000000000-aaa111.jpg',
      sizeBytes: 12000,
      uploadedAtMs: 1796000000000,
      mimeType: 'image/jpeg',
      source: 'media' as const,
      kind: 'image' as const,
    },
  ];
  const uploaded = {
    fileName: 'prod-att-1798000000000-bbb222-side.png',
    url: '/api/catalog/attachments/prod-att-1798000000000-bbb222-side.png',
    sizeBytes: 45000,
    uploadedAtMs: 1798000000000,
    mimeType: 'image/png',
    source: 'attachment' as const,
    kind: 'image' as const,
    displayName: 'side.png',
  };

  const updated = upsertMediaLibraryItem(existing, uploaded);
  assert.deepEqual(
    updated.map((item) => item.url),
    [uploaded.url, existing[0].url]
  );

  const deduped = upsertMediaLibraryItem(updated, uploaded);
  assert.equal(deduped.length, 2);
});
