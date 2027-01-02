import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectRecentFirebaseImages,
  filterRecentFirebaseImages,
  formatRelativeUploadTime,
  parseStoredRecentFirebaseImages,
  recordRecentFirebaseImage,
  removeRecentFirebaseImage,
  RecentFirebaseImageItem,
} from './recentFirebaseImagesHelpers.ts';

const fbUrl = (path: string, token = 'abc') =>
  `https://firebasestorage.googleapis.com/v0/b/gen-lang-client-0031383285.firebasestorage.app/o/${encodeURIComponent(
    path
  )}?alt=media&token=${token}`;

test('parseStoredRecentFirebaseImages handles malformed JSON and strips non-Firebase/non-image items', () => {
  assert.deepEqual(parseStoredRecentFirebaseImages(null), []);
  assert.deepEqual(parseStoredRecentFirebaseImages('not-json'), []);
  assert.deepEqual(parseStoredRecentFirebaseImages('{"foo":1}'), []);

  const raw = JSON.stringify([
    {
      url: fbUrl('products/p1/phone.webp'),
      fileName: 'phone.webp',
      uploadedAt: '2026-12-01T10:00:00.000Z',
      contentType: 'image/webp',
    },
    {
      url: 'https://example.com/external.jpg',
      fileName: 'external.jpg',
      uploadedAt: '2026-12-02T10:00:00.000Z',
    },
    {
      url: fbUrl('products/p1/attachments/manual.pdf'),
      fileName: 'manual.pdf',
      contentType: 'application/pdf',
      uploadedAt: '2026-12-03T10:00:00.000Z',
    },
    {
      url: 'data:image/png;base64,AAA',
      fileName: 'inline.png',
      uploadedAt: '2026-12-04T10:00:00.000Z',
    },
  ]);

  const parsed = parseStoredRecentFirebaseImages(raw);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].fileName, 'phone.webp');
  assert.equal(parsed[0].storagePath, 'products/p1/phone.webp');
});

test('recordRecentFirebaseImage puts newest first, deduplicates by storagePath/url, and caps length', () => {
  const first: RecentFirebaseImageItem = {
    url: fbUrl('products/p1/a.jpg', 't1'),
    storagePath: 'products/p1/a.jpg',
    fileName: 'a.jpg',
    uploadedAt: '2026-12-01T10:00:00.000Z',
  };
  const second: RecentFirebaseImageItem = {
    url: fbUrl('products/p1/b.jpg', 't2'),
    storagePath: 'products/p1/b.jpg',
    fileName: 'b.jpg',
    uploadedAt: '2026-12-01T11:00:00.000Z',
  };

  let list = recordRecentFirebaseImage([], first, 2);
  list = recordRecentFirebaseImage(list, second, 2);
  assert.equal(list.length, 2);
  assert.equal(list[0].fileName, 'b.jpg');

  // Re-uploading same storagePath with a fresh token updates and moves it to front
  list = recordRecentFirebaseImage(
    list,
    {
      url: fbUrl('products/p1/a.jpg', 't3'),
      storagePath: 'products/p1/a.jpg',
      fileName: 'a.jpg',
      uploadedAt: '2026-12-01T12:00:00.000Z',
    },
    2
  );
  assert.equal(list.length, 2);
  assert.equal(list[0].fileName, 'a.jpg');
  assert.ok(list[0].url.includes('token=t3'));

  // Adding a third enforces cap of 2
  list = recordRecentFirebaseImage(
    list,
    {
      url: fbUrl('products/p1/c.jpg'),
      storagePath: 'products/p1/c.jpg',
      fileName: 'c.jpg',
      uploadedAt: '2026-12-01T13:00:00.000Z',
    },
    2
  );
  assert.equal(list.length, 2);
  assert.deepEqual(
    list.map((i) => i.fileName),
    ['c.jpg', 'a.jpg']
  );
});

test('removeRecentFirebaseImage removes by storagePath or url', () => {
  const items: RecentFirebaseImageItem[] = [
    {
      url: fbUrl('products/p1/a.jpg'),
      storagePath: 'products/p1/a.jpg',
      fileName: 'a.jpg',
      uploadedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      url: fbUrl('products/p1/b.jpg'),
      storagePath: 'products/p1/b.jpg',
      fileName: 'b.jpg',
      uploadedAt: '2026-12-01T11:00:00.000Z',
    },
  ];
  assert.equal(
    removeRecentFirebaseImage(items, { storagePath: 'products/p1/a.jpg' }).length,
    1
  );
  assert.equal(
    removeRecentFirebaseImage(items, { url: fbUrl('products/p1/b.jpg') }).length,
    1
  );
});

test('collectRecentFirebaseImages merges stored uploads and product media/images, deduplicates, and sorts newest first', () => {
  const stored: RecentFirebaseImageItem[] = [
    {
      url: fbUrl('products/p2/latest.webp', 'fresh'),
      storagePath: 'products/p2/latest.webp',
      fileName: 'latest.webp',
      sizeBytes: 120000,
      uploadedAt: '2026-12-20T09:00:00.000Z',
    },
    {
      url: fbUrl('products/p1/hero.png', 'oldtoken'),
      storagePath: 'products/p1/hero.png',
      fileName: 'hero.png',
      uploadedAt: '2026-12-10T09:00:00.000Z',
    },
  ];

  const products = [
    {
      id: 'p1',
      name: 'iPhone 17 Pro',
      updatedAt: '2026-12-15T09:00:00.000Z',
      images: [
        fbUrl('products/p1/hero.png', 'newtoken'),
        'https://cdn.example.com/skip-me.jpg',
      ],
      mediaFiles: [
        {
          id: 'm1',
          url: fbUrl('products/p1/hero.png', 'newtoken'),
          storagePath: 'products/p1/hero.png',
          fileName: 'hero.png',
          sizeBytes: 250000,
          role: 'main' as const,
          order: 0,
          uploadedAt: '2026-12-15T09:00:00.000Z',
          source: 'firebase' as const,
        },
        {
          id: 'm2',
          url: fbUrl('products/p1/spec.pdf'),
          storagePath: 'products/p1/spec.pdf',
          fileName: 'spec.pdf',
          contentType: 'application/pdf',
          role: 'gallery' as const,
          order: 1,
          uploadedAt: '2026-12-16T09:00:00.000Z',
          source: 'firebase' as const,
        },
      ],
    },
  ];

  const collected = collectRecentFirebaseImages(products, stored, 10);
  assert.equal(collected.length, 2);
  assert.equal(collected[0].fileName, 'latest.webp');
  assert.equal(collected[1].fileName, 'hero.png');
  assert.equal(collected[1].productName, 'iPhone 17 Pro');
  assert.equal(collected[1].sizeBytes, 250000);
  assert.ok(collected[1].url.includes('token=newtoken'));
});

test('filterRecentFirebaseImages matches filename, product name, and storagePath case-insensitively', () => {
  const items: RecentFirebaseImageItem[] = [
    {
      url: fbUrl('products/p1/titanium.webp'),
      storagePath: 'products/p1/titanium.webp',
      fileName: 'titanium.webp',
      productName: 'Galaxy S26 Ultra',
      uploadedAt: '2026-12-20T09:00:00.000Z',
    },
    {
      url: fbUrl('products/p2/watch.png'),
      storagePath: 'products/p2/watch.png',
      fileName: 'watch.png',
      productName: 'Apple Watch',
      uploadedAt: '2026-12-19T09:00:00.000Z',
    },
  ];

  assert.equal(filterRecentFirebaseImages(items, '').length, 2);
  assert.equal(filterRecentFirebaseImages(items, 'galaxy').length, 1);
  assert.equal(filterRecentFirebaseImages(items, 'WATCH').length, 1);
  assert.equal(filterRecentFirebaseImages(items, 'products/p1').length, 1);
  assert.equal(filterRecentFirebaseImages(items, 'nonexistent').length, 0);
});

test('formatRelativeUploadTime returns concise EN/AR labels', () => {
  const now = Date.parse('2026-12-20T12:00:00.000Z');
  assert.equal(formatRelativeUploadTime('2026-12-20T11:59:40.000Z', 'en', now), 'Just now');
  assert.equal(formatRelativeUploadTime('2026-12-20T11:59:40.000Z', 'ar', now), 'الآن');
  assert.equal(formatRelativeUploadTime('2026-12-20T11:45:00.000Z', 'en', now), '15m ago');
  assert.equal(formatRelativeUploadTime('2026-12-20T09:00:00.000Z', 'en', now), '3h ago');
  assert.equal(formatRelativeUploadTime('2026-12-17T12:00:00.000Z', 'en', now), '3d ago');
});
