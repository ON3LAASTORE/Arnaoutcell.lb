/**
 * Pure utilities for classifying Firestore errors (quota exhaustion vs permission vs network)
 * and managing short-term quota cooldowns so the storefront gracefully falls back to
 * local/cached data without throwing uncaught exceptions or spamming exhausted projects.
 */

import { getApiFetchCredentials, resolveApiUrl } from './apiUrlHelpers';

export const FIRESTORE_QUOTA_COOLDOWN_KEY = 'arnaout_firestore_quota_cooldown_until';
export const DEFAULT_FIRESTORE_QUOTA_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes

export type FirestoreErrorCategory = 'quota' | 'permission' | 'network' | 'unknown';

let memoryQuotaCooldownUntil = 0;

function extractErrorDetails(error: unknown): { code: string; message: string } {
  if (!error) {
    return { code: '', message: '' };
  }
  if (typeof error === 'string') {
    return { code: '', message: error.toLowerCase() };
  }
  if (typeof error === 'object') {
    const maybeErr = error as { code?: unknown; message?: unknown; name?: unknown };
    const code = typeof maybeErr.code === 'string' ? maybeErr.code.toLowerCase() : '';
    const message =
      typeof maybeErr.message === 'string'
        ? maybeErr.message.toLowerCase()
        : String(error).toLowerCase();
    return { code, message };
  }
  return { code: '', message: String(error).toLowerCase() };
}

export function isFirestoreQuotaExceededError(error: unknown): boolean {
  const { code, message } = extractErrorDetails(error);
  if (code === 'resource-exhausted' || code === 'firestore/resource-exhausted') {
    return true;
  }
  return (
    message.includes('quota limit exceeded') ||
    message.includes('quota exceeded') ||
    message.includes('free daily read units') ||
    message.includes('resource-exhausted') ||
    message.includes('resource_exhausted')
  );
}

export function isFirestorePermissionError(error: unknown): boolean {
  const { code, message } = extractErrorDetails(error);
  if (code === 'permission-denied' || code === 'firestore/permission-denied') {
    return true;
  }
  return (
    message.includes('missing or insufficient permissions') ||
    message.includes('permission-denied') ||
    message.includes('permission denied')
  );
}

export function isFirestoreNetworkError(error: unknown): boolean {
  const { code, message } = extractErrorDetails(error);
  if (
    code === 'unavailable' ||
    code === 'firestore/unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted'
  ) {
    return true;
  }
  return (
    message.includes('the client is offline') ||
    message.includes('offline') ||
    message.includes('unavailable') ||
    message.includes('transport') ||
    message.includes('network-request-failed') ||
    message.includes('failed to fetch') ||
    message.includes('deadline-exceeded')
  );
}

export function classifyFirestoreError(error: unknown): FirestoreErrorCategory {
  if (isFirestoreQuotaExceededError(error)) return 'quota';
  if (isFirestorePermissionError(error)) return 'permission';
  if (isFirestoreNetworkError(error)) return 'network';
  return 'unknown';
}

function getDefaultStorages(): Storage[] {
  const stores: Storage[] = [];
  if (typeof window === 'undefined') return stores;
  try {
    if (window.localStorage) stores.push(window.localStorage);
  } catch {
    // Restricted storage environment
  }
  try {
    if (window.sessionStorage) stores.push(window.sessionStorage);
  } catch {
    // Restricted storage environment
  }
  return stores;
}

export function markFirestoreQuotaExceeded(options?: {
  nowMs?: number;
  cooldownMs?: number;
  storage?: Storage | null;
}): number {
  const nowMs = options?.nowMs ?? Date.now();
  const cooldownMs = Math.max(0, options?.cooldownMs ?? DEFAULT_FIRESTORE_QUOTA_COOLDOWN_MS);
  const until = nowMs + cooldownMs;
  memoryQuotaCooldownUntil = Math.max(memoryQuotaCooldownUntil, until);

  const targets: Storage[] =
    options && 'storage' in options
      ? options.storage
        ? [options.storage]
        : []
      : getDefaultStorages();

  for (const storage of targets) {
    try {
      storage.setItem(FIRESTORE_QUOTA_COOLDOWN_KEY, String(memoryQuotaCooldownUntil));
    } catch {
      // Ignore restricted storage write
    }
  }
  return memoryQuotaCooldownUntil;
}

export function getFirestoreQuotaCooldownUntil(storage?: Storage | null): number {
  let until = memoryQuotaCooldownUntil;
  const targets: Storage[] =
    storage !== undefined ? (storage ? [storage] : []) : getDefaultStorages();

  for (const resolvedStorage of targets) {
    try {
      const raw = resolvedStorage.getItem(FIRESTORE_QUOTA_COOLDOWN_KEY);
      if (raw) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed > until) {
          until = parsed;
          memoryQuotaCooldownUntil = parsed;
        }
      }
    } catch {
      // Ignore storage read failure
    }
  }
  return until;
}

export function isFirestoreInQuotaCooldown(options?: {
  nowMs?: number;
  storage?: Storage | null;
}): boolean {
  const nowMs = options?.nowMs ?? Date.now();
  const until = getFirestoreQuotaCooldownUntil(options?.storage);
  return until > nowMs;
}

export function getFirestoreQuotaCooldownRemainingMs(options?: {
  nowMs?: number;
  storage?: Storage | null;
}): number {
  const nowMs = options?.nowMs ?? Date.now();
  const until = getFirestoreQuotaCooldownUntil(options?.storage);
  return Math.max(0, until - nowMs);
}

export function clearFirestoreQuotaCooldown(storage?: Storage | null): void {
  memoryQuotaCooldownUntil = 0;
  lastLoggedCooldownByScope.clear();
  const targets: Storage[] =
    storage !== undefined ? (storage ? [storage] : []) : getDefaultStorages();

  for (const resolvedStorage of targets) {
    try {
      resolvedStorage.removeItem(FIRESTORE_QUOTA_COOLDOWN_KEY);
    } catch {
      // Ignore storage remove failure
    }
  }
}

const lastLoggedCooldownByScope = new Map<string, number>();

/**
 * Ensures quota fallback warnings emit at most once per cooldown window per scope,
 * preventing repeated console noise across navigation or component re-renders.
 */
export function shouldLogFirestoreQuotaWarning(
  scope: string = 'global',
  storage?: Storage | null
): boolean {
  const cooldownUntil = getFirestoreQuotaCooldownUntil(storage);
  const marker = cooldownUntil > 0 ? cooldownUntil : 1;
  const previous = lastLoggedCooldownByScope.get(scope);
  if (previous === marker) {
    return false;
  }
  lastLoggedCooldownByScope.set(scope, marker);
  return true;
}

export function resetFirestoreQuotaWarningLogs(): void {
  lastLoggedCooldownByScope.clear();
}

export class FirestoreTimeoutError extends Error {
  code: string;
  constructor(message: string = 'Firestore request timed out.') {
    super(message);
    this.name = 'FirestoreTimeoutError';
    this.code = 'deadline-exceeded';
  }
}

/**
 * Bounds any async Firestore call so slow or hung WebChannel connections never stall the UI for 10+ seconds.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string = 'Firestore request timed out.'
): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }
  let timerId: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timerId = setTimeout(() => {
          reject(new FirestoreTimeoutError(timeoutMessage));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

export interface FirestoreAvailabilityResult {
  available: boolean;
  quotaExceeded: boolean;
  checkedAt: number;
  source: 'probe' | 'cache' | 'cooldown' | 'unavailable';
}

const FIRESTORE_PROBE_CACHE_TTL_MS = 45_000;
const AUTO_PROBE_COOLDOWN_MS = 60_000;

let cachedProbeResult: FirestoreAvailabilityResult | null = null;
let inFlightProbePromise: Promise<FirestoreAvailabilityResult> | null = null;

export function resetFirestoreProbeCache(): void {
  cachedProbeResult = null;
  inFlightProbePromise = null;
}

/**
 * Checks `/api/firestore/status` once (cached & deduplicated) before issuing cold Firestore SDK queries
 * so fresh browsers immediately fall back when project daily read quota is exhausted instead of stalling 10s.
 */
export async function probeFirestoreAvailability(options?: {
  force?: boolean;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  storage?: Storage | null;
  nowMs?: number;
}): Promise<FirestoreAvailabilityResult> {
  const nowMs = options?.nowMs ?? Date.now();
  const force = Boolean(options?.force);

  if (!force && isFirestoreInQuotaCooldown({ nowMs, storage: options?.storage })) {
    return {
      available: false,
      quotaExceeded: true,
      checkedAt: nowMs,
      source: 'cooldown',
    };
  }

  if (
    !force &&
    cachedProbeResult &&
    nowMs - cachedProbeResult.checkedAt < FIRESTORE_PROBE_CACHE_TTL_MS
  ) {
    return {
      ...cachedProbeResult,
      source: 'cache',
    };
  }

  const resolvedFetch =
    options?.fetchFn ??
    (typeof window !== 'undefined' && typeof fetch === 'function' ? fetch : undefined);

  if (!resolvedFetch) {
    return {
      available: !isFirestoreInQuotaCooldown({ nowMs, storage: options?.storage }),
      quotaExceeded: isFirestoreInQuotaCooldown({ nowMs, storage: options?.storage }),
      checkedAt: nowMs,
      source: 'unavailable',
    };
  }

  if (!force && inFlightProbePromise) {
    return inFlightProbePromise;
  }

  const runProbe = async (): Promise<FirestoreAvailabilityResult> => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutMs = Math.max(300, options?.timeoutMs ?? 2000);
    const timer = controller
      ? setTimeout(() => {
          controller.abort();
        }, timeoutMs)
      : null;

    try {
      const statusUrl = resolveApiUrl('/api/firestore/status');
      const response = await resolvedFetch(statusUrl, {
        method: 'GET',
        cache: 'no-store',
        credentials: getApiFetchCredentials(statusUrl),
        ...(controller ? { signal: controller.signal } : {}),
      });

      if (!response.ok) {
        return {
          available: true,
          quotaExceeded: false,
          checkedAt: Date.now(),
          source: 'probe',
        };
      }

      const data = (await response.json()) as {
        available?: boolean;
        quotaExceeded?: boolean;
      };
      const quotaExceeded = Boolean(data?.quotaExceeded);
      const available = data?.available !== false && !quotaExceeded;
      const result: FirestoreAvailabilityResult = {
        available,
        quotaExceeded,
        checkedAt: Date.now(),
        source: 'probe',
      };
      cachedProbeResult = result;

      if (quotaExceeded) {
        markFirestoreQuotaExceeded({
          nowMs: result.checkedAt,
          cooldownMs: AUTO_PROBE_COOLDOWN_MS,
          storage: options?.storage,
        });
      } else if (force && available) {
        clearFirestoreQuotaCooldown(options?.storage);
      }

      return result;
    } catch {
      return {
        available: true,
        quotaExceeded: false,
        checkedAt: Date.now(),
        source: 'probe',
      };
    } finally {
      if (timer !== null) {
        clearTimeout(timer);
      }
      inFlightProbePromise = null;
    }
  };

  inFlightProbePromise = runProbe();
  return inFlightProbePromise;
}


