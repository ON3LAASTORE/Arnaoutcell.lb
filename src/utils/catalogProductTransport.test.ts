import test from 'node:test';
import assert from 'node:assert/strict';
import type { Product } from '../types';
import {
  executeCatalogProductDeleteTransport,
  executeCatalogProductSaveTransport,
  serializeCatalogSaveRequestBody,
} from './catalogProductTransport';

const SAMPLE_PRODUCT: Product = {
  id: 'prod-1795957805013',
  name: 'Samsung Galaxy S26 Ultra',
  nameAr: 'سامسونج جالاكسي S26 الترا',
  brand: 'Samsung',
  category: 'Phones',
  sku: 'SM-S26U-256',
  price: 1199,
  originalPrice: 1299,
  discountPercentage: 8,
  stock: 10,
  images: [],
  description: 'Flagship smartphone',
  isPublished: true,
  rating: 5,
  reviewCount: 0,
  soldCount: 0,
  warrantyMonths: 12,
  colors: [],
  variants: [],
  specifications: [],
  createdAt: '2026-11-29T00:00:00.000Z',
};

test('save transport sends POST /api/catalog/products/:id instead of PUT and restores missing token', async () => {
  let hasToken = false;
  let capturedMethod = '';
  let capturedUrl = '';
  let capturedAuth = '';

  const res = await executeCatalogProductSaveTransport({
    product: SAMPLE_PRODUCT,
    syncedToFirestore: false,
    hasAdminToken: () => hasToken,
    ensureAdminSession: async () => {
      hasToken = true;
      return { authenticated: true };
    },
    onSessionExpired: () => {
      throw new Error('Should not expire');
    },
    getHeaders: (extra) => ({
      ...(hasToken ? { Authorization: 'Bearer admin-tok' } : {}),
      ...(extra || {}),
    }),
    fetchFn: (async (url, init) => {
      capturedUrl = String(url);
      capturedMethod = String(init?.method || '');
      capturedAuth = ((init?.headers || {}) as Record<string, string>).Authorization || '';
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });

  assert.equal(res.ok, true);
  assert.equal(capturedMethod, 'POST');
  assert.equal(capturedUrl, '/api/catalog/products/prod-1795957805013');
  assert.equal(capturedAuth, 'Bearer admin-tok');
});

test('save transport falls back cleanly to /api/catalog/products/save on 405 or 404', async () => {
  const calls: Array<{ url: string; method: string }> = [];

  const res = await executeCatalogProductSaveTransport({
    product: SAMPLE_PRODUCT,
    syncedToFirestore: false,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ Authorization: 'Bearer tok', ...(extra || {}) }),
    fetchFn: (async (url, init) => {
      calls.push({ url: String(url), method: String(init?.method || '') });
      if (calls.length === 1) {
        return new Response('Method Not Allowed', { status: 405 });
      }
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });

  assert.equal(res.ok, true);
  assert.deepEqual(calls, [
    { url: '/api/catalog/products/prod-1795957805013', method: 'POST' },
    { url: '/api/catalog/products/save', method: 'POST' },
  ]);
});

test('save transport does not fall back on 400 validation or 401 auth errors', async () => {
  let expiredCalled = false;

  const authRes = await executeCatalogProductSaveTransport({
    product: SAMPLE_PRODUCT,
    syncedToFirestore: false,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: false }),
    onSessionExpired: () => {
      expiredCalled = true;
    },
    getHeaders: (extra) => ({ ...(extra || {}) }),
    fetchFn: (async () =>
      new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), {
        status: 401,
      })) as typeof fetch,
  });

  assert.equal(authRes.ok, false);
  assert.equal(expiredCalled, true);

  let validationCalls = 0;
  const badRes = await executeCatalogProductSaveTransport({
    product: SAMPLE_PRODUCT,
    syncedToFirestore: false,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ ...(extra || {}) }),
    fetchFn: (async () => {
      validationCalls += 1;
      return new Response(JSON.stringify({ success: false, error: 'Product SKU is required.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });

  assert.equal(validationCalls, 1);
  assert.equal(badRes.ok, false);
  assert.equal(badRes.errorMessage, 'Product SKU is required.');
});

test('delete transport sends POST /:id/delete and falls back to /delete if 405', async () => {
  const calls: Array<{ url: string; method: string }> = [];

  const res = await executeCatalogProductDeleteTransport({
    productId: SAMPLE_PRODUCT.id,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ Authorization: 'Bearer tok', ...(extra || {}) }),
    fetchFn: (async (url, init) => {
      calls.push({ url: String(url), method: String(init?.method || '') });
      if (calls.length === 1) {
        return new Response('', { status: 405 });
      }
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });

  assert.equal(res.ok, true);
  assert.deepEqual(calls, [
    { url: '/api/catalog/products/prod-1795957805013/delete', method: 'POST' },
    { url: '/api/catalog/products/delete', method: 'POST' },
  ]);
});

test('save transport surfaces non-JSON 500 error snippet and JSON code/errors array', async () => {
  const plain500 = await executeCatalogProductSaveTransport({
    product: SAMPLE_PRODUCT,
    syncedToFirestore: false,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ ...(extra || {}) }),
    fetchFn: (async () =>
      new Response('FUNCTION_INVOCATION_FAILED: Read-only filesystem', {
        status: 500,
        headers: { 'Content-Type': 'text/plain' },
      })) as typeof fetch,
  });

  assert.equal(plain500.ok, false);
  assert.match(plain500.errorMessage || '', /Server returned status 500: FUNCTION_INVOCATION_FAILED/);

  const codeOnly500 = await executeCatalogProductSaveTransport({
    product: SAMPLE_PRODUCT,
    syncedToFirestore: false,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ ...(extra || {}) }),
    fetchFn: (async () =>
      new Response(JSON.stringify({ success: false, code: 'EROFS' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch,
  });

  assert.equal(codeOnly500.ok, false);
  assert.equal(codeOnly500.errorMessage, 'Server returned status 500 (EROFS)');

  const errorsArray400 = await executeCatalogProductSaveTransport({
    product: SAMPLE_PRODUCT,
    syncedToFirestore: false,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ ...(extra || {}) }),
    fetchFn: (async () =>
      new Response(JSON.stringify({ success: false, errors: ['Selling price must be valid.'] }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch,
  });

  assert.equal(errorsArray400.ok, false);
  assert.equal(errorsArray400.errorMessage, 'Selling price must be valid.');
});

test('serializeCatalogSaveRequestBody compacts oversized multi-image payloads below limit', () => {
  const largeBase64 = `data:image/jpeg;base64,${'A'.repeat(250_000)}`;
  const heavyProduct: Product = {
    ...SAMPLE_PRODUCT,
    images: [largeBase64, largeBase64, largeBase64, largeBase64, largeBase64],
  };

  const result = serializeCatalogSaveRequestBody(heavyProduct, false, 1_000_000);
  assert.equal(result.wasCompacted, true);
  assert.ok(result.byteLength < 1_000_000);

  const normal = serializeCatalogSaveRequestBody(SAMPLE_PRODUCT, false, 1_000_000);
  assert.equal(normal.wasCompacted, false);
});
