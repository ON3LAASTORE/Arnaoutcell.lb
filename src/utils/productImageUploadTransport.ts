import { getApiFetchCredentials, resolveApiUrl } from './apiUrlHelpers';

export interface UploadTransportResult {
  url: string;
  path?: string;
  storagePath?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageMode?: 'server' | 'inline_fallback';
}

export interface ProductImageUploadProgressEvent {
  loaded: number;
  total: number;
  percent: number;
}

export interface ProductImageUploadTransportDeps {
  uploadBlob: Blob;
  uploadFileName: string;
  endpointUrl?: string;
  fetchFn?: typeof fetch;
  onUploadProgress?: (event: ProductImageUploadProgressEvent) => void;
  onAbortReady?: (abortFn: () => void) => void;
  hasAdminToken: () => boolean;
  ensureAdminSession: () => Promise<{ authenticated: boolean }>;
  onSessionExpired: () => void;
  getHeaders: (extra?: Record<string, string>) => Record<string, string>;
  blobToDataUrl: (blob: Blob) => Promise<string>;
  buildOfflineInlineFallback?: () => Promise<UploadTransportResult>;
  retryDelayMs?: number;
  fallbackErrorMessage?: string;
}

export function computeUploadProgressPercent(loaded: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  if (!Number.isFinite(loaded) || loaded <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((loaded / total) * 100)));
}

class UploadHttpError extends Error {
  status: number;
  retryable: boolean;
  code?: string;
  constructor(
    status: number,
    message: string,
    options?: { retryable?: boolean; code?: string }
  ) {
    super(message);
    this.name = 'UploadHttpError';
    this.status = status;
    this.retryable = options?.retryable ?? status >= 500;
    this.code = options?.code;
  }
}

export function isTransientNetworkFetchError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof UploadHttpError) {
    if (err.code === 'storage/canceled') return false;
    return err.status >= 500 || err.retryable;
  }
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('econnreset') ||
    msg.includes('err_connection') ||
    msg.includes('err_http2')
  );
}

function sendXhrUploadRequest(params: {
  url: string;
  headers: Record<string, string>;
  body: FormData | string;
  totalBytes: number;
  onUploadProgress?: (event: ProductImageUploadProgressEvent) => void;
  onAbortReady?: (abortFn: () => void) => void;
}): Promise<Response> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', params.url, true);
    xhr.withCredentials = true;

    for (const [key, value] of Object.entries(params.headers)) {
      if (value !== undefined && value !== null) {
        xhr.setRequestHeader(key, value);
      }
    }

    params.onAbortReady?.(() => {
      try {
        xhr.abort();
      } catch {
        // Ignore abort cleanup error
      }
    });

    const fallbackTotal = Math.max(1, params.totalBytes || 1);
    params.onUploadProgress?.({ loaded: 0, total: fallbackTotal, percent: 5 });

    xhr.upload.onprogress = (ev) => {
      const total = ev.lengthComputable && ev.total > 0 ? ev.total : fallbackTotal;
      const loaded = Math.min(total, Math.max(0, ev.loaded));
      params.onUploadProgress?.({
        loaded,
        total,
        percent: Math.min(99, Math.max(5, computeUploadProgressPercent(loaded, total))),
      });
    };

    xhr.onload = () => {
      const contentType = xhr.getResponseHeader('content-type') || 'application/json';
      const headers = new Headers();
      if (contentType) {
        headers.set('Content-Type', contentType);
      }
      params.onUploadProgress?.({
        loaded: fallbackTotal,
        total: fallbackTotal,
        percent: 100,
      });
      resolve(
        new Response(xhr.responseText || '', {
          status: xhr.status || 200,
          headers,
        })
      );
    };

    xhr.onerror = () => {
      reject(new TypeError('Failed to fetch'));
    };

    xhr.onabort = () => {
      reject(
        new UploadHttpError(499, 'Image upload was canceled.', {
          retryable: false,
          code: 'storage/canceled',
        })
      );
    };

    xhr.send(params.body);
  });
}

function waitMs(ms: number): Promise<void> {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pickNonEmptyString(...candidates: unknown[]): string {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  return '';
}

interface ParsedUploadPayload {
  success?: boolean;
  url?: string;
  secure_url?: string;
  imageUrl?: string;
  assetUrl?: string;
  fileUrl?: string;
  publicUrl?: string;
  path?: string;
  storagePath?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  code?: string;
  error?: string;
  message?: string;
  data?: {
    url?: string;
    secure_url?: string;
    imageUrl?: string;
    publicUrl?: string;
    path?: string;
    storagePath?: string;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
  };
  file?: {
    url?: string;
    secure_url?: string;
    imageUrl?: string;
    path?: string;
    storagePath?: string;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
  };
  result?: {
    url?: string;
    secure_url?: string;
    imageUrl?: string;
    path?: string;
    storagePath?: string;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
  };
}

function extractUploadPayloadDetails(payload: ParsedUploadPayload) {
  const url = pickNonEmptyString(
    payload.url,
    payload.secure_url,
    payload.imageUrl,
    payload.assetUrl,
    payload.fileUrl,
    payload.publicUrl,
    payload.path,
    payload.data?.url,
    payload.data?.secure_url,
    payload.data?.imageUrl,
    payload.data?.publicUrl,
    payload.data?.path,
    payload.file?.url,
    payload.file?.secure_url,
    payload.file?.imageUrl,
    payload.file?.path,
    payload.result?.url,
    payload.result?.secure_url,
    payload.result?.imageUrl,
    payload.result?.path
  );

  const path = pickNonEmptyString(
    payload.path,
    payload.data?.path,
    payload.file?.path,
    payload.result?.path,
    url
  );

  const storagePath = pickNonEmptyString(
    payload.storagePath,
    payload.data?.storagePath,
    payload.file?.storagePath,
    payload.result?.storagePath
  );

  const fileName = pickNonEmptyString(
    payload.fileName,
    payload.data?.fileName,
    payload.file?.fileName,
    payload.result?.fileName
  );

  const mimeType = pickNonEmptyString(
    payload.mimeType,
    payload.data?.mimeType,
    payload.file?.mimeType,
    payload.result?.mimeType
  );

  const rawSize =
    payload.sizeBytes ??
    payload.data?.sizeBytes ??
    payload.file?.sizeBytes ??
    payload.result?.sizeBytes;

  return {
    url,
    path,
    storagePath,
    fileName,
    mimeType,
    sizeBytes: Number(rawSize) || 0,
  };
}

async function parseUploadResponse(
  response: Response,
  fallbackFileName: string,
  fallbackMimeType: string,
  fallbackSizeBytes: number
): Promise<UploadTransportResult> {
  if (response.status === 401) {
    throw new UploadHttpError(
      401,
      'Administrator authentication required. Please sign in again to upload product images.'
    );
  }

  const contentType = (response.headers?.get?.('content-type') || '').toLowerCase();
  const rawBody = await response.text().catch(() => '');
  const trimmedBody = rawBody.trim();
  const bodyPreview = trimmedBody.slice(0, 180);

  let payload: ParsedUploadPayload | null = null;
  let jsonParseError: unknown = null;

  const looksLikeHtml =
    contentType.includes('text/html') ||
    /^<!doctype\s+html/i.test(trimmedBody) ||
    /^<html[\s>]/i.test(trimmedBody);

  if (trimmedBody && !looksLikeHtml) {
    try {
      const parsed = JSON.parse(trimmedBody);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        payload = parsed as ParsedUploadPayload;
      }
    } catch (err) {
      jsonParseError = err;
    }
  }

  const isRouteNotFoundStatus = response.status === 404 || response.status === 405;

  if (!payload) {
    console.warn('[ProductImageUpload] Unexpected non-JSON upload response:', {
      status: response.status,
      contentType: contentType || 'unknown',
      url: response.url || 'unknown',
      looksLikeHtml,
      parseError: jsonParseError instanceof Error ? jsonParseError.message : undefined,
      bodyPreview,
    });
    const diagnosticMessage = isRouteNotFoundStatus
      ? `Store Server upload endpoint is unreachable (HTTP ${response.status}). Check /api/[...route].ts deployment or VITE_STORE_SERVER_URL.`
      : looksLikeHtml
      ? `Upload endpoint returned HTML instead of JSON (HTTP ${response.status}).`
      : `Upload endpoint returned an unexpected non-JSON response (HTTP ${response.status}).`;
    throw new UploadHttpError(response.status || 502, diagnosticMessage, {
      retryable: response.ok || response.status >= 500 || isRouteNotFoundStatus,
      code: isRouteNotFoundStatus ? 'SERVER_UPLOAD_ROUTE_NOT_FOUND' : undefined,
    });
  }

  const extracted = extractUploadPayloadDetails(payload);
  const serverError = pickNonEmptyString(payload.error, payload.message);

  if (!response.ok || payload.success === false) {
    console.warn('[ProductImageUpload] Upload endpoint rejected request:', {
      status: response.status,
      contentType: contentType || 'unknown',
      success: payload.success,
      error: serverError || undefined,
      payloadKeys: Object.keys(payload),
    });
    const isExplicitValidationFailure =
      !isRouteNotFoundStatus &&
      ((response.status >= 400 && response.status < 500) ||
        (payload.success === false && Boolean(serverError)));
    throw new UploadHttpError(
      response.status || 500,
      serverError || `Failed to upload product file (HTTP ${response.status}).`,
      {
        retryable:
          isRouteNotFoundStatus ||
          (!isExplicitValidationFailure && (response.status >= 500 || response.ok)),
        code: isRouteNotFoundStatus ? 'SERVER_UPLOAD_ROUTE_NOT_FOUND' : payload.code,
      }
    );
  }

  if (!extracted.url) {
    console.warn('[ProductImageUpload] HTTP upload succeeded without an image URL field:', {
      status: response.status,
      contentType: contentType || 'unknown',
      url: response.url || 'unknown',
      payloadKeys: Object.keys(payload),
      bodyPreview,
    });
    throw new UploadHttpError(
      response.status || 502,
      serverError || `Upload response missing URL (HTTP ${response.status}).`,
      { retryable: true }
    );
  }

  return {
    url: extracted.url,
    path: extracted.path || extracted.url,
    storagePath: extracted.storagePath || '',
    fileName: extracted.fileName || fallbackFileName,
    mimeType: extracted.mimeType || fallbackMimeType || 'image/jpeg',
    sizeBytes: extracted.sizeBytes || fallbackSizeBytes,
    storageMode: 'server',
  };
}

/**
 * Executes a resilient multi-stage catalog image/attachment upload:
 * 1. Proactively restores an in-memory admin session token when missing before streaming bytes.
 * 2. Uploads via `multipart/form-data` (streaming live byte progress via XMLHttpRequest in browsers,
 *    or `fetchFn` when injected), with one 401 session-refresh retry.
 * 3. On transient network/proxy fetch errors (`Failed to fetch`), 5xx responses, 404/405 missing
 *    serverless proxy routes, or unexpected proxy/SPA HTML responses, falls back to
 *    `application/json` `{ dataUrl, fileName }` transport against the same endpoint (retried once).
 * 4. If the server remains unreachable, invokes `buildOfflineInlineFallback` when provided.
 * Validation/auth/cancel rejections (400, 401, 403, 413, storage/canceled) are surfaced immediately.
 */
export async function executeProductImageUploadTransport(
  deps: ProductImageUploadTransportDeps
): Promise<UploadTransportResult> {
  const fetchFn = deps.fetchFn || fetch;
  const endpointUrl = resolveApiUrl(deps.endpointUrl || '/api/catalog/upload-image');
  const retryDelay = deps.retryDelayMs ?? 350;
  const useXhrProgress = !deps.fetchFn && typeof XMLHttpRequest !== 'undefined';

  if (!deps.hasAdminToken()) {
    try {
      await deps.ensureAdminSession();
    } catch {
      // Proceed cleanly; cookie-based session or 401 handler still applies
    }
  }

  const sendMultipartAttempt = async (): Promise<UploadTransportResult> => {
    const sendOnce = async () => {
      const formData = new FormData();
      formData.append('file', deps.uploadBlob, deps.uploadFileName);

      if (useXhrProgress) {
        return sendXhrUploadRequest({
          url: endpointUrl,
          headers: deps.getHeaders(),
          body: formData,
          totalBytes: deps.uploadBlob.size,
          onUploadProgress: deps.onUploadProgress,
          onAbortReady: deps.onAbortReady,
        });
      }

      const total = Math.max(1, deps.uploadBlob.size || 1);
      deps.onUploadProgress?.({ loaded: 0, total, percent: 5 });
      const res = await fetchFn(endpointUrl, {
        method: 'POST',
        headers: deps.getHeaders(),
        credentials: getApiFetchCredentials(endpointUrl),
        body: formData,
      });
      if (res.ok) {
        deps.onUploadProgress?.({ loaded: total, total, percent: 100 });
      }
      return res;
    };

    let response = await sendOnce();
    if (response.status === 401) {
      const restored = await deps.ensureAdminSession();
      if (restored.authenticated) {
        response = await sendOnce();
      }
    }
    return parseUploadResponse(
      response,
      deps.uploadFileName,
      deps.uploadBlob.type,
      deps.uploadBlob.size
    );
  };

  const sendJsonAttempt = async (dataUrl: string): Promise<UploadTransportResult> => {
    const bodyString = JSON.stringify({
      fileName: deps.uploadFileName,
      dataUrl,
    });
    const sendOnce = async () => {
      if (useXhrProgress) {
        return sendXhrUploadRequest({
          url: endpointUrl,
          headers: deps.getHeaders({ 'Content-Type': 'application/json' }),
          body: bodyString,
          totalBytes: bodyString.length,
          onUploadProgress: deps.onUploadProgress,
          onAbortReady: deps.onAbortReady,
        });
      }

      const total = Math.max(1, bodyString.length || 1);
      deps.onUploadProgress?.({ loaded: 0, total, percent: 25 });
      const res = await fetchFn(endpointUrl, {
        method: 'POST',
        headers: deps.getHeaders({ 'Content-Type': 'application/json' }),
        credentials: getApiFetchCredentials(endpointUrl),
        body: bodyString,
      });
      if (res.ok) {
        deps.onUploadProgress?.({ loaded: total, total, percent: 100 });
      }
      return res;
    };

    let response = await sendOnce();
    if (response.status === 401) {
      const restored = await deps.ensureAdminSession();
      if (restored.authenticated) {
        response = await sendOnce();
      }
    }
    return parseUploadResponse(
      response,
      deps.uploadFileName,
      deps.uploadBlob.type,
      deps.uploadBlob.size
    );
  };

  let lastError: unknown;

  // Stage 1: Standard multipart/form-data upload
  try {
    return await sendMultipartAttempt();
  } catch (err) {
    if (err instanceof UploadHttpError && err.code === 'storage/canceled') {
      throw err;
    }
    if (err instanceof UploadHttpError && err.status === 401) {
      deps.onSessionExpired();
      throw err;
    }
    if (!isTransientNetworkFetchError(err)) {
      throw err;
    }
    lastError = err;
  }

  // Stage 2 & 3: Retry via JSON base64 payload (avoids multipart/proxy HTTP/2 stream resets)
  try {
    const dataUrl = await deps.blobToDataUrl(deps.uploadBlob);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await waitMs(retryDelay * (attempt + 1));
      try {
        return await sendJsonAttempt(dataUrl);
      } catch (err) {
        if (err instanceof UploadHttpError && err.code === 'storage/canceled') {
          throw err;
        }
        if (err instanceof UploadHttpError && err.status === 401) {
          deps.onSessionExpired();
          throw err;
        }
        if (!isTransientNetworkFetchError(err)) {
          throw err;
        }
        lastError = err;
      }
    }
  } catch (dataErr) {
    if (dataErr instanceof UploadHttpError && !dataErr.retryable) {
      throw dataErr;
    }
    lastError = dataErr;
  }

  // Stage 4: Firestore-safe compressed inline Data URL fallback when server upload endpoint is unreachable
  if (deps.buildOfflineInlineFallback && isTransientNetworkFetchError(lastError)) {
    try {
      const total = Math.max(1, deps.uploadBlob.size || 1);
      deps.onUploadProgress?.({ loaded: total, total, percent: 100 });
      return await deps.buildOfflineInlineFallback();
    } catch {
      // Fall through to explicit error message below
    }
  }

  throw new Error(
    lastError instanceof Error
      ? `${deps.fallbackErrorMessage || 'Network error uploading product image'}: ${lastError.message}`
      : deps.fallbackErrorMessage || 'Network error uploading product image. Please retry.'
  );
}
