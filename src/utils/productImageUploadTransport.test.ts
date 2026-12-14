import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeUploadProgressPercent,
  executeProductImageUploadTransport,
} from './productImageUploadTransport';

function createTinyBlob(): Blob {
  return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' });
}

test('proactively restores missing admin token before streaming multipart upload', async () => {
  let hasToken = false;
  let ensureCount = 0;
  let capturedAuthHeader = '';

  const result = await executeProductImageUploadTransport({
    uploadBlob: createTinyBlob(),
    uploadFileName: 'phone.png',
    retryDelayMs: 0,
    hasAdminToken: () => hasToken,
    ensureAdminSession: async () => {
      ensureCount += 1;
      hasToken = true;
      return { authenticated: true };
    },
    onSessionExpired: () => {
      throw new Error('Should not expire session');
    },
    getHeaders: (extra) => {
      capturedAuthHeader = hasToken ? 'Bearer test-token' : '';
      return {
        ...(hasToken ? { Authorization: 'Bearer test-token' } : {}),
        ...(extra || {}),
      };
    },
    blobToDataUrl: async () => 'data:image/png;base64,iVBORw0K',
    fetchFn: (async () =>
      new Response(
        JSON.stringify({
          success: true,
          url: '/api/catalog/media/prod-img-1.png',
          fileName: 'prod-img-1.png',
          mimeType: 'image/png',
          sizeBytes: 8,
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch,
  });

  assert.equal(ensureCount, 1);
  assert.equal(capturedAuthHeader, 'Bearer test-token');
  assert.equal(result.url, '/api/catalog/media/prod-img-1.png');
  assert.equal(result.storageMode, 'server');
});

test('falls back to JSON dataUrl upload seamlessly when multipart fetch throws Failed to fetch', async () => {
  let calls = 0;
  let seenJsonContentType = '';

  const result = await executeProductImageUploadTransport({
    uploadBlob: createTinyBlob(),
    uploadFileName: 'photo.png',
    retryDelayMs: 0,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ Authorization: 'Bearer tok', ...(extra || {}) }),
    blobToDataUrl: async () => 'data:image/png;base64,iVBORw0KGgo=',
    fetchFn: (async (_url, init) => {
      calls += 1;
      if (calls === 1) {
        throw new TypeError('Failed to fetch');
      }
      const headers = (init?.headers || {}) as Record<string, string>;
      seenJsonContentType = headers['Content-Type'] || '';
      return new Response(
        JSON.stringify({
          success: true,
          url: '/api/catalog/media/prod-img-json.png',
          fileName: 'prod-img-json.png',
          mimeType: 'image/png',
          sizeBytes: 8,
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch,
  });

  assert.equal(calls, 2);
  assert.equal(seenJsonContentType, 'application/json');
  assert.equal(result.url, '/api/catalog/media/prod-img-json.png');
  assert.equal(result.storageMode, 'server');
});

test('falls back to Firestore-safe inline image when all upload network requests fail', async () => {
  const result = await executeProductImageUploadTransport({
    uploadBlob: createTinyBlob(),
    uploadFileName: 'photo.png',
    retryDelayMs: 0,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ ...(extra || {}) }),
    blobToDataUrl: async () => 'data:image/png;base64,iVBORw0K',
    buildOfflineInlineFallback: async () => ({
      url: 'data:image/jpeg;base64,/9j/4AAQ',
      fileName: 'photo.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 512,
      storageMode: 'inline_fallback',
    }),
    fetchFn: (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch,
  });

  assert.equal(result.url, 'data:image/jpeg;base64,/9j/4AAQ');
  assert.equal(result.storageMode, 'inline_fallback');
});

test('does NOT mask HTTP 401 auth errors or 400 validation errors with inline fallback', async () => {
  let expiredCalled = false;

  await assert.rejects(
    executeProductImageUploadTransport({
      uploadBlob: createTinyBlob(),
      uploadFileName: 'bad.png',
      retryDelayMs: 0,
      hasAdminToken: () => true,
      ensureAdminSession: async () => ({ authenticated: false }),
      onSessionExpired: () => {
        expiredCalled = true;
      },
      getHeaders: (extra) => ({ ...(extra || {}) }),
      blobToDataUrl: async () => 'data:image/png;base64,iVBORw0K',
      buildOfflineInlineFallback: async () => ({
        url: 'data:image/jpeg;base64,should-not-use',
        fileName: 'bad.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 100,
        storageMode: 'inline_fallback',
      }),
      fetchFn: (async () =>
        new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), {
          status: 401,
        })) as typeof fetch,
    }),
    /Administrator authentication required/
  );
  assert.equal(expiredCalled, true);

  await assert.rejects(
    executeProductImageUploadTransport({
      uploadBlob: createTinyBlob(),
      uploadFileName: 'bad.txt',
      retryDelayMs: 0,
      hasAdminToken: () => true,
      ensureAdminSession: async () => ({ authenticated: true }),
      onSessionExpired: () => {},
      getHeaders: (extra) => ({ ...(extra || {}) }),
      blobToDataUrl: async () => 'data:image/png;base64,iVBORw0K',
      buildOfflineInlineFallback: async () => ({
        url: 'data:image/jpeg;base64,should-not-use',
        fileName: 'bad.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 100,
        storageMode: 'inline_fallback',
      }),
      fetchFn: (async () =>
        new Response(
          JSON.stringify({ success: false, error: 'Unsupported or corrupted image file.' }),
          { status: 400 }
        )) as typeof fetch,
    }),
    /Unsupported or corrupted image file/
  );
});

test('extracts image URL cleanly from HTTP 200 JSON payloads including alternate URL fields', async () => {
  const resultTopLevelImageUrl = await executeProductImageUploadTransport({
    uploadBlob: createTinyBlob(),
    uploadFileName: 'earbuds.png',
    retryDelayMs: 0,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ ...(extra || {}) }),
    blobToDataUrl: async () => 'data:image/png;base64,iVBORw0K',
    fetchFn: (async () =>
      new Response(
        JSON.stringify({
          imageUrl: '/api/catalog/media/earbuds-200.png',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch,
  });

  assert.equal(resultTopLevelImageUrl.url, '/api/catalog/media/earbuds-200.png');
  assert.equal(resultTopLevelImageUrl.storageMode, 'server');

  const resultNestedDataUrl = await executeProductImageUploadTransport({
    uploadBlob: createTinyBlob(),
    uploadFileName: 'watch.png',
    retryDelayMs: 0,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ ...(extra || {}) }),
    blobToDataUrl: async () => 'data:image/png;base64,iVBORw0K',
    fetchFn: (async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            publicUrl: '/api/catalog/media/watch-200.png',
            fileName: 'watch-200.png',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch,
  });

  assert.equal(resultNestedDataUrl.url, '/api/catalog/media/watch-200.png');
  assert.equal(resultNestedDataUrl.fileName, 'watch-200.png');

  const resultSecureUrl = await executeProductImageUploadTransport({
    uploadBlob: createTinyBlob(),
    uploadFileName: 'case.png',
    retryDelayMs: 0,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ ...(extra || {}) }),
    blobToDataUrl: async () => 'data:image/png;base64,iVBORw0K',
    fetchFn: (async () =>
      new Response(
        JSON.stringify({
          secure_url: 'https://cdn.example.com/catalog/case-200.png',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch,
  });

  assert.equal(resultSecureUrl.url, 'https://cdn.example.com/catalog/case-200.png');
});

test('falls back cleanly when endpoint returns HTTP 200 HTML SPA fallback instead of JSON', async () => {
  let calls = 0;
  const result = await executeProductImageUploadTransport({
    uploadBlob: createTinyBlob(),
    uploadFileName: 'photo.png',
    retryDelayMs: 0,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ ...(extra || {}) }),
    blobToDataUrl: async () => 'data:image/png;base64,iVBORw0K',
    buildOfflineInlineFallback: async () => ({
      url: 'data:image/jpeg;base64,/9j/inlinefallback',
      fileName: 'photo.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 128,
      storageMode: 'inline_fallback',
    }),
    fetchFn: (async () => {
      calls += 1;
      return new Response('<!doctype html><html><body>SPA Fallback</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }) as typeof fetch,
  });

  assert.equal(calls, 3);
  assert.equal(result.storageMode, 'inline_fallback');
  assert.equal(result.url, 'data:image/jpeg;base64,/9j/inlinefallback');
});

test('surfaces explicit JSON failure message even on HTTP 200 without masking behind inline fallback', async () => {
  await assert.rejects(
    executeProductImageUploadTransport({
      uploadBlob: createTinyBlob(),
      uploadFileName: 'invalid.png',
      retryDelayMs: 0,
      hasAdminToken: () => true,
      ensureAdminSession: async () => ({ authenticated: true }),
      onSessionExpired: () => {},
      getHeaders: (extra) => ({ ...(extra || {}) }),
      blobToDataUrl: async () => 'data:image/png;base64,iVBORw0K',
      buildOfflineInlineFallback: async () => ({
        url: 'data:image/jpeg;base64,should-not-use',
        fileName: 'invalid.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 100,
        storageMode: 'inline_fallback',
      }),
      fetchFn: (async () =>
        new Response(
          JSON.stringify({ success: false, error: 'Image file exceeds allowed pixel bounds.' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch,
    }),
    /Image file exceeds allowed pixel bounds/
  );
});

test('computes upload progress percentages safely and reports progress milestones', async () => {
  assert.equal(computeUploadProgressPercent(0, 1000), 0);
  assert.equal(computeUploadProgressPercent(450, 1000), 45);
  assert.equal(computeUploadProgressPercent(1500, 1000), 100);
  assert.equal(computeUploadProgressPercent(100, 0), 0);

  const reportedPercents: number[] = [];
  const result = await executeProductImageUploadTransport({
    uploadBlob: createTinyBlob(),
    uploadFileName: 'progress.png',
    retryDelayMs: 0,
    onUploadProgress: (ev) => reportedPercents.push(ev.percent),
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ ...(extra || {}) }),
    blobToDataUrl: async () => 'data:image/png;base64,iVBORw0K',
    fetchFn: (async () =>
      new Response(
        JSON.stringify({
          success: true,
          url: '/api/catalog/media/progress.png',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch,
  });

  assert.equal(result.url, '/api/catalog/media/progress.png');
  assert.equal(reportedPercents.length >= 2, true);
  assert.equal(reportedPercents[0], 5);
  assert.equal(reportedPercents[reportedPercents.length - 1], 100);
});

test('falls back via JSON & inline fallback when server returns HTTP 404 non-JSON HTML and preserves storagePath on success', async () => {
  const seenUrls: string[] = [];
  let attempt = 0;

  const resFrom404Fallback = await executeProductImageUploadTransport({
    uploadBlob: createTinyBlob(),
    uploadFileName: 'acefast-e27-manual-suction-cup-magnetic-phone-holder.jpg',
    endpointUrl: '/api/catalog/upload-attachment',
    retryDelayMs: 0,
    hasAdminToken: () => true,
    ensureAdminSession: async () => ({ authenticated: true }),
    onSessionExpired: () => {},
    getHeaders: (extra) => ({ ...(extra || {}) }),
    blobToDataUrl: async () => 'data:image/png;base64,iVBORw0K',
    fetchFn: (async (url) => {
      seenUrls.push(String(url));
      attempt += 1;
      if (attempt === 1) {
        return new Response('<!doctype html><html><body>404 Not Found</body></html>', {
          status: 404,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      return new Response(
        JSON.stringify({
          success: true,
          url: '/api/catalog/attachments/prod-att-1-acefast.jpg',
          path: '/api/catalog/attachments/prod-att-1-acefast.jpg',
          storagePath: 'attachments/prod-att-1-acefast.jpg',
          fileName: 'prod-att-1-acefast.jpg',
          mimeType: 'image/png',
          sizeBytes: 8,
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch,
  });

  assert.equal(seenUrls.every((u) => u.endsWith('/api/catalog/upload-attachment')), true);
  assert.equal(resFrom404Fallback.url, '/api/catalog/attachments/prod-att-1-acefast.jpg');
  assert.equal(resFrom404Fallback.path, '/api/catalog/attachments/prod-att-1-acefast.jpg');
  assert.equal(resFrom404Fallback.storagePath, 'attachments/prod-att-1-acefast.jpg');
});

