import { getApp, getApps, initializeApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, setPersistence } from 'firebase/auth';
import { getStorage } from 'firebase/storage';
import {
  initializeFirestore,
  getFirestore,
  doc,
  getDocFromServer,
  enableNetwork,
  disableNetwork,
  memoryLocalCache,
  setLogLevel,
  Firestore,
} from 'firebase/firestore';
import rawFirebaseConfig from '../firebase-applet-config.json';
import { resolveAndValidateFirebaseConfig } from './utils/firebaseConfigHelpers';
import {
  clearFirestoreQuotaCooldown,
  isFirestoreInQuotaCooldown,
  isFirestoreQuotaExceededError,
  markFirestoreQuotaExceeded,
  probeFirestoreAvailability,
  withTimeout,
} from './utils/firestoreQuotaHelpers';
import { purgeStaleFirestoreWebStorageKeys } from './utils/storageQuotaHelpers';
import {
  emitPermissionDenied,
  inferPermissionDeniedFromFirestoreError,
  isFirestorePermissionDeniedError,
} from './utils/permissionDeniedHelpers';

const viteEnv = ((import.meta as { env?: Record<string, string | undefined> }).env ?? {});

const firebaseConfig = resolveAndValidateFirebaseConfig(rawFirebaseConfig, {
  VITE_FIREBASE_API_KEY: viteEnv.VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN: viteEnv.VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID: viteEnv.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_STORAGE_BUCKET: viteEnv.VITE_FIREBASE_STORAGE_BUCKET,
  VITE_FIREBASE_MESSAGING_SENDER_ID: viteEnv.VITE_FIREBASE_MESSAGING_SENDER_ID,
  VITE_FIREBASE_APP_ID: viteEnv.VITE_FIREBASE_APP_ID,
  VITE_FIREBASE_MEASUREMENT_ID: viteEnv.VITE_FIREBASE_MEASUREMENT_ID,
  VITE_FIREBASE_DATABASE_ID: viteEnv.VITE_FIREBASE_DATABASE_ID,
});

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const firebaseApp = app;

// Suppress internal transport reconnection log notices while keeping actionable errors
if (typeof window !== 'undefined') {
  try {
    setLogLevel('error');
  } catch {
    // Ignore if not supported in the current environment
  }
}

/**
 * Configure Firestore with in-memory local cache and WebChannel long polling.
 * Avoids persistentMultipleTabManager's WebStorageSharedClientState, which writes
 * `firestore_mutations_*` payloads to window.localStorage and throws QuotaExceededError /
 * INTERNAL ASSERTION FAILED (ID: b815) when browser storage nears its 5MB ceiling.
 * Storefront offline resilience is handled separately by our compacted storage cache.
 */
function createFirestoreInstance(): Firestore {
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const isBrowser = typeof window !== 'undefined';

  if (!isBrowser) {
    try {
      return initializeFirestore(app, {}, databaseId);
    } catch {
      return getFirestore(app, databaseId);
    }
  }

  // Reclaim any legacy `firestore_mutations_*` / `firestore_clients_*` bloat already in localStorage
  try {
    purgeStaleFirestoreWebStorageKeys(window.localStorage);
  } catch {
    // Ignore restricted storage access
  }

  try {
    return initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
        experimentalForceLongPolling: true,
        experimentalLongPollingOptions: {
          timeoutSeconds: 25,
        },
      },
      databaseId
    );
  } catch {
    return getFirestore(app, databaseId);
  }
}

// CRITICAL: The app will break without this line
export const db = createFirestoreInstance();
export const auth = getAuth(app);
if (typeof window !== 'undefined') {
  setPersistence(auth, browserLocalPersistence).catch(() => {
    // Fallback if storage persistence is restricted by the browser
  });
}
const configuredStorageBucket = firebaseConfig.storageBucket?.trim();
export const storage = configuredStorageBucket
  ? getStorage(
      app,
      configuredStorageBucket.startsWith('gs://')
        ? configuredStorageBucket
        : `gs://${configuredStorageBucket}`
    )
  : getStorage(app);

export function getFirebaseStorageBucket(): string {
  return configuredStorageBucket || '';
}

// Connection and online state tracking
let isOnlineState = typeof navigator !== 'undefined' ? navigator.onLine : true;

// Setup automatic network reconnection handlers
if (typeof window !== 'undefined') {
  window.addEventListener('online', async () => {
    isOnlineState = true;
    try {
      await enableNetwork(db);
    } catch {
      // Ignore background reconnect errors
    }
  });

  window.addEventListener('offline', async () => {
    isOnlineState = false;
    try {
      await disableNetwork(db);
    } catch {
      // Ignore background disconnect errors
    }
  });
}

/**
 * Proactively forces Firestore to reconnect to the cloud database.
 */
export async function reconnectFirestore(options?: {
  clearQuotaCooldown?: boolean;
}): Promise<boolean> {
  if (options?.clearQuotaCooldown !== false) {
    clearFirestoreQuotaCooldown();
  }
  try {
    await enableNetwork(db);
    isOnlineState = true;
    return true;
  } catch (err) {
    console.warn('Firestore manual reconnect attempt notice:', err);
    return false;
  }
}

export function getIsOnline(): boolean {
  return isOnlineState;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  if (isFirestorePermissionDeniedError(error)) {
    emitPermissionDenied(
      inferPermissionDeniedFromFirestoreError(
        error,
        operationType,
        path,
        auth.currentUser
          ? {
              email: auth.currentUser.email || undefined,
              name: auth.currentUser.displayName || undefined,
              emailVerified: auth.currentUser.emailVerified,
            }
          : null
      )
    );
  }

  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// On-demand connection check (does not auto-fire on every boot to preserve free-tier daily read quota)
export async function testConnection(): Promise<boolean> {
  const availability = await probeFirestoreAvailability();
  if (!availability.available || isFirestoreInQuotaCooldown()) {
    return false;
  }
  try {
    await withTimeout(
      getDocFromServer(doc(db, 'test', 'connection')),
      3500,
      'Firestore connection test timed out.'
    );
    return true;
  } catch (error) {
    if (isFirestoreQuotaExceededError(error)) {
      markFirestoreQuotaExceeded();
      console.warn('Firestore daily read quota reached; continuing in resilient local cache mode.');
      return false;
    }
    if (error instanceof Error && (error.message.includes('the client is offline') || error.message.includes('unavailable'))) {
      console.warn('Firestore offline notice: running with resilient local store & auto-reconnect enabled.');
    }
    return false;
  }
}

export default app;
