import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSharedWishlistSnapshot,
  loadSharedWishlistSnapshot,
} from './sharedWishlistService';
import {
  clearFirestoreQuotaCooldown,
  resetFirestoreProbeCache,
} from '../utils/firestoreQuotaHelpers';

test('createSharedWishlistSnapshot persists to /api/wishlists and loadSharedWishlistSnapshot resolves cleanly across browsers when Firestore read quota is exceeded', async () => {
  clearFirestoreQuotaCooldown();
  resetFirestoreProbeCache();

  const stored = new Map<string, { id: string; productIds: string[]; lang: string; createdAt: string }>();

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();

    if (url.endsWith('/api/firestore/status')) {
      return new Response(
        JSON.stringify({ success: true, available: false, quotaExceeded: true, checkedAt: Date.now() }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.endsWith('/api/wishlists') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body || '{}')) as {
        id: string;
        productIds: string[];
        lang: string;
        createdAt: string;
      };
      stored.set(body.id, body);
      return new Response(JSON.stringify({ success: true, record: body }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const match = url.match(/\/api\/wishlists\/([^/?]+)/);
    if (match && (!init?.method || init.method === 'GET')) {
      const id = decodeURIComponent(match[1]);
      const found = stored.get(id) || null;
      return new Response(
        JSON.stringify({ success: true, found: Boolean(found), record: found }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ success: false }), { status: 404 });
  }) as typeof fetch;

  const created = await createSharedWishlistSnapshot({
    productIds: ['prod-iphone16promax', 'prod-s25ultra'],
    lang: 'en',
    origin: 'https://onalaastore.com',
    fetchFn: mockFetch,
  });

  assert.equal(created.success, true);
  assert.equal(created.persistedToServer, true);
  assert.equal(created.usedUrlFallback, false);
  assert.equal(
    created.shareUrl,
    `https://onalaastore.com/wishlist?share=${created.shareId}`
  );

  const loaded = await loadSharedWishlistSnapshot(created.shareId, [], { fetchFn: mockFetch });
  assert.equal(loaded.found, true);
  assert.equal(loaded.source, 'server');
  assert.deepEqual(loaded.record?.productIds, ['prod-iphone16promax', 'prod-s25ultra']);

  // Fallback recovery when both server and Firestore cannot find an unknown ID
  const fallbackLoaded = await loadSharedWishlistSnapshot(
    'wl_missing_share_id_1234',
    ['prod-iphone16promax'],
    { fetchFn: mockFetch }
  );
  assert.equal(fallbackLoaded.found, true);
  assert.equal(fallbackLoaded.source, 'url-fallback');
  assert.deepEqual(fallbackLoaded.record?.productIds, ['prod-iphone16promax']);

  clearFirestoreQuotaCooldown();
  resetFirestoreProbeCache();
});
