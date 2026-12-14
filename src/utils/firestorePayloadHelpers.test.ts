import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enforceFirestoreProductPayloadLimit,
  sanitizeMediaFilesForFirestore,
  sanitizeProductAttachmentsForFirestore,
} from './firestorePayloadHelpers';
import { syncMediaFilesWithGalleryAndColors } from './productMediaHelpers';

test('sanitizeProductAttachmentsForFirestore preserves Firebase, Store Server, and compact inline attachments in order', () => {
  const input = [
    {
      id: 'att-2',
      name: 'warranty-card.pdf',
      url: '/api/catalog/attachments/prod-att-123-warranty.pdf',
      storagePath: 'attachments/prod-att-123-warranty.pdf',
      contentType: 'application/pdf',
      sizeBytes: 4096,
      source: 'server',
      order: 2,
      uploadedAt: '2026-12-14T00:00:00.000Z',
    },
    {
      id: 'att-0',
      name: 'acefast-e27-manual.pdf',
      url: 'https://firebasestorage.googleapis.com/v0/b/gen-lang-client-0031383285.firebasestorage.app/o/products%2Fprod-1794751431611%2Fattachments%2Fmanual.pdf?alt=media&token=abc',
      storagePath: 'products/prod-1794751431611/attachments/manual.pdf',
      contentType: 'application/pdf',
      sizeBytes: 12000,
      bucket: 'gen-lang-client-0031383285.firebasestorage.app',
      source: 'firebase',
      order: 0,
      uploadedAt: '2026-12-14T00:00:00.000Z',
    },
    {
      id: 'att-bad-js',
      name: 'xss.pdf',
      url: 'javascript:alert(1)',
      storagePath: '',
      order: 1,
    },
  ];

  const sanitized = sanitizeProductAttachmentsForFirestore(input);
  assert.equal(sanitized.length, 2);
  assert.equal(sanitized[0].id, 'att-0');
  assert.equal(sanitized[0].storagePath, 'products/prod-1794751431611/attachments/manual.pdf');
  assert.equal(sanitized[0].source, 'firebase');
  assert.equal(sanitized[0].order, 0);

  assert.equal(sanitized[1].id, 'att-2');
  assert.equal(sanitized[1].url, '/api/catalog/attachments/prod-att-123-warranty.pdf');
  assert.equal(sanitized[1].storagePath, 'attachments/prod-att-123-warranty.pdf');
  assert.equal(sanitized[1].source, 'server');
  assert.equal(sanitized[1].order, 1);
});

test('syncMediaFilesWithGalleryAndColors promotes primary (#1) role and retains storagePath metadata', () => {
  const primaryServerUrl = '/api/catalog/media/prod-img-1794-acefast.jpg';
  const firebaseGalleryUrl =
    'https://firebasestorage.googleapis.com/v0/b/gen-lang-client-0031383285.firebasestorage.app/o/products%2Fprod-1794751431611%2Fangle.jpg?alt=media&token=xyz';

  const synced = syncMediaFilesWithGalleryAndColors({
    existingMediaFiles: [
      {
        id: 'media-1',
        url: primaryServerUrl,
        storagePath: 'media/prod-img-1794-acefast.jpg',
        fileName: 'acefast-e27-manual-suction-cup-magnetic-phone-holder.jpg',
        role: 'gallery',
        order: 1,
        uploadedAt: '2026-12-14T00:00:00.000Z',
        source: 'server',
      },
    ],
    images: [primaryServerUrl, firebaseGalleryUrl],
    colorImages: { Black: primaryServerUrl },
  });

  assert.equal(synced.length, 2);
  assert.equal(synced[0].url, primaryServerUrl);
  assert.equal(synced[0].role, 'main');
  assert.equal(synced[0].order, 0);
  assert.equal(synced[0].storagePath, 'media/prod-img-1794-acefast.jpg');
  assert.equal(synced[0].source, 'server');

  assert.equal(synced[1].url, firebaseGalleryUrl);
  assert.equal(synced[1].role, 'gallery');
  assert.equal(synced[1].order, 1);
  assert.equal(synced[1].storagePath, 'products/prod-1794751431611/angle.jpg');
  assert.equal(synced[1].source, 'firebase');

  const sanitizedMedia = sanitizeMediaFilesForFirestore(synced);
  assert.equal(sanitizedMedia.mediaFiles.length, 2);
  assert.equal(sanitizedMedia.mediaFiles[0].storagePath, 'media/prod-img-1794-acefast.jpg');
});

test('enforceFirestoreProductPayloadLimit keeps attachments and server/firebase media metadata intact', () => {
  const result = enforceFirestoreProductPayloadLimit({
    id: 'prod-1794751431611',
    name: 'ACEFAST E27 Magnetic Car Holder',
    brand: 'ACEFAST',
    category: 'Car Accessories',
    price: 19,
    stock: 25,
    images: ['/api/catalog/media/prod-img-acefast.jpg'],
    mediaFiles: [
      {
        id: 'm1',
        url: '/api/catalog/media/prod-img-acefast.jpg',
        storagePath: 'media/prod-img-acefast.jpg',
        fileName: 'acefast-e27.jpg',
        role: 'main',
        order: 0,
        uploadedAt: '2026-12-14T00:00:00.000Z',
        source: 'server',
      },
    ],
    attachments: [
      {
        id: 'a1',
        name: 'user-manual.pdf',
        url: '/api/catalog/attachments/prod-att-manual.pdf',
        storagePath: 'attachments/prod-att-manual.pdf',
        contentType: 'application/pdf',
        sizeBytes: 2048,
        order: 0,
        uploadedAt: '2026-12-14T00:00:00.000Z',
        source: 'server',
      },
    ],
  });

  const mediaFiles = result.payload.mediaFiles as Array<{ storagePath: string }>;
  const attachments = result.payload.attachments as Array<{ url: string; storagePath: string }>;
  assert.equal(mediaFiles[0].storagePath, 'media/prod-img-acefast.jpg');
  assert.equal(attachments[0].url, '/api/catalog/attachments/prod-att-manual.pdf');
  assert.equal(attachments[0].storagePath, 'attachments/prod-att-manual.pdf');
});
