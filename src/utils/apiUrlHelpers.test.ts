import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getApiFetchCredentials,
  isCrossOriginApiUrl,
  isServerCatalogAssetUrl,
  isTrustedStoreServerAssetUrl,
  normalizeStoreServerBaseUrl,
  resolveApiUrl,
} from './apiUrlHelpers';

test('normalizeStoreServerBaseUrl strips trailing slashes and accidental /api suffixes cleanly', () => {
  assert.equal(normalizeStoreServerBaseUrl(''), '');
  assert.equal(normalizeStoreServerBaseUrl('   '), '');
  assert.equal(normalizeStoreServerBaseUrl('https://store.onalaastore.com/'), 'https://store.onalaastore.com');
  assert.equal(normalizeStoreServerBaseUrl('https://store.onalaastore.com/api/'), 'https://store.onalaastore.com');
  assert.equal(normalizeStoreServerBaseUrl('https://store.onalaastore.com/subpath/'), 'https://store.onalaastore.com/subpath');
  assert.equal(normalizeStoreServerBaseUrl('javascript:alert(1)'), '');
});

test('resolveApiUrl preserves same-origin relative routes by default and prefixes VITE_STORE_SERVER_URL when configured', () => {
  assert.equal(resolveApiUrl('/api/catalog/upload-image', { baseUrl: '' }), '/api/catalog/upload-image');
  assert.equal(resolveApiUrl('api/catalog/upload-attachment', { baseUrl: '' }), '/api/catalog/upload-attachment');
  assert.equal(
    resolveApiUrl('/api/catalog/upload-image', { baseUrl: 'https://api.onalaastore.com/' }),
    'https://api.onalaastore.com/api/catalog/upload-image'
  );
  assert.equal(
    resolveApiUrl('https://cdn.onalaastore.com/custom', { baseUrl: 'https://api.onalaastore.com' }),
    'https://cdn.onalaastore.com/custom'
  );
});

test('isCrossOriginApiUrl and getApiFetchCredentials switch cleanly between same-origin and include', () => {
  assert.equal(isCrossOriginApiUrl('/api/catalog/media', 'https://admin.vercel.app'), false);
  assert.equal(
    getApiFetchCredentials('/api/catalog/media', 'https://admin.vercel.app'),
    'same-origin'
  );

  assert.equal(
    isCrossOriginApiUrl('https://admin.vercel.app/api/catalog/media', 'https://admin.vercel.app'),
    false
  );
  assert.equal(
    getApiFetchCredentials('https://admin.vercel.app/api/catalog/media', 'https://admin.vercel.app'),
    'same-origin'
  );

  assert.equal(
    isCrossOriginApiUrl('https://store-api.onrender.com/api/catalog/media', 'https://admin.vercel.app'),
    true
  );
  assert.equal(
    getApiFetchCredentials('https://store-api.onrender.com/api/catalog/media', 'https://admin.vercel.app'),
    'include'
  );
});

test('isTrustedStoreServerAssetUrl and isServerCatalogAssetUrl accept only trusted Store Server media and attachment URLs', () => {
  const baseUrl = 'https://store.onalaastore.com';

  assert.equal(
    isTrustedStoreServerAssetUrl('https://store.onalaastore.com/api/catalog/media/prod-1.jpg', { baseUrl }),
    true
  );
  assert.equal(
    isTrustedStoreServerAssetUrl('https://store.onalaastore.com/api/catalog/attachments/manual.pdf', { baseUrl }),
    true
  );
  assert.equal(
    isTrustedStoreServerAssetUrl('https://evil.example.com/api/catalog/media/prod-1.jpg', { baseUrl }),
    false
  );
  assert.equal(
    isTrustedStoreServerAssetUrl('https://store.onalaastore.com/admin/secret', { baseUrl }),
    false
  );

  assert.equal(isServerCatalogAssetUrl('/api/catalog/media/prod-1.jpg', { baseUrl: '' }), true);
  assert.equal(isServerCatalogAssetUrl('/api/catalog/attachments/manual.pdf', { baseUrl: '' }), true);
  assert.equal(
    isServerCatalogAssetUrl('https://store.onalaastore.com/api/catalog/attachments/manual.pdf', { baseUrl }),
    true
  );
  assert.equal(isServerCatalogAssetUrl('https://evil.example.com/photo.jpg', { baseUrl }), false);
});
