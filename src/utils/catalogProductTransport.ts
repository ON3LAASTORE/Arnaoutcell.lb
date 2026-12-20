import type { Product } from '../types';
import { getApiFetchCredentials, resolveApiUrl } from './apiUrlHelpers';
import { enforceFirestoreProductPayloadLimit, getUtf8ByteLength } from './firestorePayloadHelpers';

export interface CatalogServerMutationResult {
  ok: boolean;
  errorMessage?: string;
}

export interface CatalogProductTransportBaseDeps {
  fetchFn?: typeof fetch;
  hasAdminToken: () => boolean;
  ensureAdminSession: () => Promise<{ authenticated: boolean }>;
  onSessionExpired: () => void;
  getHeaders: (extra?: Record<string, string>) => Record<string, string>;
}

export interface SaveCatalogProductTransportDeps extends CatalogProductTransportBaseDeps {
  product: Product;
  syncedToFirestore: boolean;
}

export interface DeleteCatalogProductTransportDeps extends CatalogProductTransportBaseDeps {
  productId: string;
}

const SERVER_SAFE_SAVE_PAYLOAD_BYTES = 4_000_000;

interface ParsedMutationJson {
  success?: boolean;
  code?: string;
  error?: string;
  message?: string;
  errors?: string[];
}

function summarizeNonJsonBody(raw: string): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';
  return collapsed.length > 180 ? `${collapsed.slice(0, 177)}...` : collapsed;
}

async function parseMutationResponse(
  response: Response
): Promise<{
  kind: 'ok' | 'unauthorized' | 'retry_route' | 'error';
  errorMessage?: string;
}> {
  if (response.status === 401) {
    return { kind: 'unauthorized' };
  }

  const contentType = (response.headers?.get?.('content-type') || '').toLowerCase();
  const rawBody = await response.text().catch(() => '');
  const trimmedBody = rawBody.trim();
  const looksLikeHtml =
    contentType.includes('text/html') ||
    /^<!doctype\s+html/i.test(trimmedBody) ||
    /^<html[\s>]/i.test(trimmedBody);

  let payload: ParsedMutationJson | null = null;
  if (trimmedBody && !looksLikeHtml) {
    try {
      const parsed = JSON.parse(trimmedBody);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        payload = parsed as ParsedMutationJson;
      }
    } catch {
      payload = null;
    }
  }

  const jsonErrorMessage =
    payload?.error ||
    payload?.message ||
    (Array.isArray(payload?.errors) && typeof payload.errors[0] === 'string'
      ? payload.errors[0]
      : '');

  if (response.status === 404 || response.status === 405) {
    return {
      kind: 'retry_route',
      errorMessage:
        jsonErrorMessage ||
        `Server returned status ${response.status}`,
    };
  }

  if (!payload) {
    if (response.ok && !looksLikeHtml && !trimmedBody) {
      return { kind: 'ok' };
    }
    if (looksLikeHtml) {
      return {
        kind: 'retry_route',
        errorMessage: `Endpoint returned HTML instead of JSON (HTTP ${response.status}).`,
      };
    }
    const snippet = summarizeNonJsonBody(trimmedBody);
    return {
      kind: 'error',
      errorMessage: snippet
        ? `Server returned status ${response.status}: ${snippet}`
        : `Server returned status ${response.status}`,
    };
  }

  if (!response.ok || payload.success !== true) {
    const codeSuffix = payload.code && !jsonErrorMessage ? ` (${payload.code})` : '';
    return {
      kind: 'error',
      errorMessage:
        jsonErrorMessage ||
        `Server returned status ${response.status}${codeSuffix}`,
    };
  }

  return { kind: 'ok' };
}

async function executeWithAuthAndRouteFallback(
  attempts: Array<{ url: string; method: 'POST' | 'PUT' | 'DELETE'; body?: string }>,
  deps: CatalogProductTransportBaseDeps,
  authExpiredMessage: string,
  networkFallbackMessage: string
): Promise<CatalogServerMutationResult> {
  const fetchFn = deps.fetchFn || fetch;

  if (!deps.hasAdminToken()) {
    try {
      await deps.ensureAdminSession();
    } catch {
      // Cookie session or 401 handler still applies
    }
  }

  let lastErrorMessage = '';

  for (const attempt of attempts) {
    const resolvedUrl = resolveApiUrl(attempt.url);
    const sendOnce = () =>
      fetchFn(resolvedUrl, {
        method: attempt.method,
        headers: deps.getHeaders(
          attempt.body !== undefined ? { 'Content-Type': 'application/json' } : undefined
        ),
        credentials: getApiFetchCredentials(resolvedUrl),
        ...(attempt.body !== undefined ? { body: attempt.body } : {}),
      });

    try {
      let response = await sendOnce();
      if (response.status === 401) {
        const restored = await deps.ensureAdminSession();
        if (restored.authenticated) {
          response = await sendOnce();
        }
      }

      const parsed = await parseMutationResponse(response);
      if (parsed.kind === 'ok') {
        return { ok: true };
      }
      if (parsed.kind === 'unauthorized') {
        deps.onSessionExpired();
        return { ok: false, errorMessage: authExpiredMessage };
      }
      if (parsed.kind === 'retry_route') {
        lastErrorMessage = parsed.errorMessage || lastErrorMessage;
        continue;
      }
      return {
        ok: false,
        errorMessage: parsed.errorMessage || 'Server rejected catalog change.',
      };
    } catch (err) {
      return {
        ok: false,
        errorMessage: err instanceof Error ? err.message : networkFallbackMessage,
      };
    }
  }

  return {
    ok: false,
    errorMessage: lastErrorMessage || networkFallbackMessage,
  };
}

/**
 * Serializes the save request payload and compacts oversized inline media copies
 * if needed so serverless hosts (e.g., Vercel's 4.5 MB body limit) accept multi-image saves.
 */
export function serializeCatalogSaveRequestBody(
  product: Product,
  syncedToFirestore: boolean,
  maxBytes: number = SERVER_SAFE_SAVE_PAYLOAD_BYTES
): { body: string; wasCompacted: boolean; byteLength: number } {
  const initialBody = JSON.stringify({
    id: product.id,
    product,
    syncedToFirestore,
  });
  const initialBytes = getUtf8ByteLength(initialBody);
  if (initialBytes <= maxBytes) {
    return { body: initialBody, wasCompacted: false, byteLength: initialBytes };
  }

  const compacted = enforceFirestoreProductPayloadLimit(
    product as unknown as Record<string, unknown>,
    Math.max(450_000, Math.floor(maxBytes * 0.65))
  );
  const compactedBody = JSON.stringify({
    id: product.id,
    product: compacted.payload,
    syncedToFirestore,
  });
  return {
    body: compactedBody,
    wasCompacted: true,
    byteLength: getUtf8ByteLength(compactedBody),
  };
}

/**
 * Persists a product record using POST endpoints first so reverse proxies / gateways
 * that reject HTTP PUT with 405 Method Not Allowed still succeed seamlessly.
 */
export async function executeCatalogProductSaveTransport(
  deps: SaveCatalogProductTransportDeps
): Promise<CatalogServerMutationResult> {
  const encodedId = encodeURIComponent(deps.product.id);
  const { body: jsonBody, wasCompacted, byteLength } = serializeCatalogSaveRequestBody(
    deps.product,
    deps.syncedToFirestore
  );
  if (wasCompacted) {
    console.warn(
      `[CatalogSave] Compacted oversized inline media payload for "${deps.product.id}" to ${byteLength} bytes before sending to server.`
    );
  }

  return executeWithAuthAndRouteFallback(
    [
      { url: `/api/catalog/products/${encodedId}`, method: 'POST', body: jsonBody },
      { url: '/api/catalog/products/save', method: 'POST', body: jsonBody },
      { url: `/api/catalog/products/${encodedId}`, method: 'PUT', body: jsonBody },
    ],
    deps,
    'Administrator authentication required. Please sign in again to save product changes.',
    'Network error saving catalog product.'
  );
}

/**
 * Deletes a product record using POST endpoints first so reverse proxies / gateways
 * that reject HTTP DELETE with 405 Method Not Allowed still succeed seamlessly.
 */
export async function executeCatalogProductDeleteTransport(
  deps: DeleteCatalogProductTransportDeps
): Promise<CatalogServerMutationResult> {
  const encodedId = encodeURIComponent(deps.productId);
  const jsonBody = JSON.stringify({ id: deps.productId });

  return executeWithAuthAndRouteFallback(
    [
      { url: `/api/catalog/products/${encodedId}/delete`, method: 'POST', body: jsonBody },
      { url: '/api/catalog/products/delete', method: 'POST', body: jsonBody },
      { url: `/api/catalog/products/${encodedId}`, method: 'DELETE' },
    ],
    deps,
    'Administrator authentication required. Please sign in again to delete products.',
    'Network error deleting catalog product.'
  );
}
