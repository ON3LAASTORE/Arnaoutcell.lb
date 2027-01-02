import {
  deleteObject,
  getDownloadURL,
  getMetadata,
  list,
  ref,
  uploadBytesResumable,
  UploadMetadata,
  UploadTaskSnapshot,
} from 'firebase/storage';
import { auth, getFirebaseStorageBucket, storage } from '../firebase';
import { compressAndResizeProductImage } from '../utils/imageCompression';
import {
  GALLERY_IMAGE_MAX_DIMENSION,
  GALLERY_IMAGE_TARGET_MAX_BYTES,
} from '../utils/imageCompressionHelpers';
import {
  PRODUCT_UPLOAD_MAX_IMAGE_SIZE,
  validateImageFile,
} from '../utils/imageUploadHelpers';
import {
  buildProductStoragePath,
  computeUploadProgress,
  extractFirebaseStorageErrorDetails,
  FirebaseImageUploadStage,
  formatFirebaseStorageErrorMessage,
  formatFirebaseStorageSyncErrorMessage,
} from '../utils/firebaseStorageUploadHelpers';
import { isFirebaseStorageUrl } from '../utils/productMediaHelpers';
import {
  getAdminApiHeaders,
  getAdminApiToken,
  restoreAdminApiSession,
} from './authService';
import { getApiFetchCredentials, resolveApiUrl } from '../utils/apiUrlHelpers';

export const PRODUCT_ATTACHMENT_MAX_SIZE = 15 * 1024 * 1024; // 15 MB

const ALLOWED_ATTACHMENT_EXTENSIONS = new Set([
  '.pdf',
  '.txt',
  '.csv',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.zip',
  '.json',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
]);

export interface FirebaseStorageUploadProgressEvent {
  stage: FirebaseImageUploadStage;
  percent: number;
  bytesTransferred: number;
  totalBytes: number;
  storagePath: string;
}

export interface DirectFirebaseUploadOptions {
  file: File;
  productId?: string | null;
  maxSizeBytes?: number;
  optimizeLargeImages?: boolean;
  skipCompression?: boolean;
  onProgress?: (event: FirebaseStorageUploadProgressEvent) => void;
  onTaskCreated?: (cancelUpload: () => void) => void;
}

export interface DirectFirebaseUploadResult {
  downloadUrl: string;
  storagePath: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  bucket: string;
}

export class FirebaseStorageUploadError extends Error {
  code?: string;
  storagePath?: string;

  constructor(message: string, code?: string, storagePath?: string) {
    super(message);
    this.name = 'FirebaseStorageUploadError';
    this.code = code;
    this.storagePath = storagePath;
  }
}

function getSafeBrowserLocationInfo(): { origin: string; hostname: string } {
  if (typeof window === 'undefined' || !window.location) {
    return { origin: '', hostname: '' };
  }
  return {
    origin: window.location.origin || '',
    hostname: window.location.hostname || '',
  };
}

function logFirebaseStorageError(
  operation: 'list' | 'getDownloadURL' | 'getMetadata' | 'uploadBytesResumable' | 'deleteObject',
  error: unknown,
  context: { bucket: string; storagePath: string }
) {
  const details = extractFirebaseStorageErrorDetails(error);
  const { origin } = getSafeBrowserLocationInfo();
  const user = auth.currentUser;
  console.error(`[Firebase Storage] ${operation} failed`, {
    code: details.code || '(none)',
    message: details.message || '(empty)',
    httpStatus: details.httpStatus,
    serverResponse: details.serverResponse,
    customData: details.customData,
    bucket: context.bucket || '(unset)',
    storagePath: context.storagePath || '(unset)',
    authUid: user?.uid || null,
    authEmail: user?.email || null,
    emailVerified: user?.emailVerified ?? false,
    origin: origin || null,
  });
  return details;
}

function formatDiagnosticPayload(details: ReturnType<typeof extractFirebaseStorageErrorDetails>, bucket: string, folderPath: string): string {
  const lines = [
    `Bucket: ${bucket || '(unset)'}`,
    `Folder: ${folderPath}`,
    `Code: ${details.code || 'unknown'}`,
    ...(details.httpStatus ? [`HTTP Status: ${details.httpStatus}`] : []),
    ...(details.serverResponse ? [`Server Response: ${details.serverResponse}`] : []),
    ...(details.customData ? [`Custom Data: ${JSON.stringify(details.customData)}`] : []),
    ...(details.message ? [`Message: ${details.message}`] : []),
  ];
  return lines.join('\n');
}

export function validateAttachmentFile(
  file: File | null | undefined,
  maxSizeBytes: number = PRODUCT_ATTACHMENT_MAX_SIZE
): { valid: boolean; error?: string } {
  if (!file) {
    return { valid: false, error: 'Please select a valid attachment file.' };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'Selected attachment file is empty.' };
  }
  if (file.size > maxSizeBytes) {
    const maxMb = Math.max(1, Math.round(maxSizeBytes / (1024 * 1024)));
    return { valid: false, error: `Attachment exceeds maximum size limit of ${maxMb} MB.` };
  }
  const lowerName = (file.name || '').trim().toLowerCase();
  const dotIdx = lowerName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : '';
  if (!ext || !ALLOWED_ATTACHMENT_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error:
        'Unsupported attachment format. Allowed formats: PDF, DOC, DOCX, XLS, XLSX, TXT, CSV, ZIP, JSON, JPG, PNG, WebP.',
    };
  }
  return { valid: true };
}

let cachedBucketAvailability: { bucket: string; available: boolean; checkedAt: number } | null =
  null;

/**
 * Checks via the backend proxy whether the configured Firebase Storage bucket exists (non-404),
 * avoiding noisy browser console 404 errors when Firebase Storage has not been enabled yet.
 */
export async function isFirebaseStorageBucketAvailable(): Promise<boolean> {
  const bucket = getFirebaseStorageBucket();
  if (!bucket) return false;

  const now = Date.now();
  if (
    cachedBucketAvailability &&
    cachedBucketAvailability.bucket === bucket &&
    now - cachedBucketAvailability.checkedAt < 60_000
  ) {
    return cachedBucketAvailability.available;
  }

  try {
    if (!getAdminApiToken()) {
      await restoreAdminApiSession();
    }
    const headers = getAdminApiHeaders();
    const url = resolveApiUrl('/api/catalog/storage-status');
    const res = await fetch(url, {
      method: 'GET',
      headers,
      credentials: getApiFetchCredentials(url),
      cache: 'no-store',
    });
    if (!res.ok) {
      // Do not falsely report unavailable if admin API status check itself failed;
      // let the Firebase SDK attempt and surface real auth/bucket errors cleanly.
      return true;
    }
    const data = (await res.json()) as { success?: boolean; available?: boolean };
    const available = data?.success ? Boolean(data.available) : true;
    cachedBucketAvailability = { bucket, available, checkedAt: now };
    return available;
  } catch {
    return true;
  }
}

async function uploadBlobResumableToFirebaseStorage(params: {
  blob: Blob;
  storagePath: string;
  originalFileName: string;
  finalFileName: string;
  contentType: string;
  bucket: string;
  productId?: string | null;
  onProgress?: (event: FirebaseStorageUploadProgressEvent) => void;
  onTaskCreated?: (cancelUpload: () => void) => void;
}): Promise<DirectFirebaseUploadResult> {
  const {
    blob,
    storagePath,
    originalFileName,
    finalFileName,
    contentType,
    bucket,
    productId,
    onProgress,
    onTaskCreated,
  } = params;

  const storageRef = ref(storage, storagePath);
  const metadata: UploadMetadata = {
    contentType,
    cacheControl: 'public, max-age=31536000',
    customMetadata: {
      originalFileName: originalFileName.slice(0, 128),
      ...(productId ? { productId: String(productId).slice(0, 128) } : {}),
    },
  };

  onProgress?.({
    stage: 'uploading',
    percent: 0,
    bytesTransferred: 0,
    totalBytes: blob.size,
    storagePath,
  });

  const uploadTask = uploadBytesResumable(storageRef, blob, metadata);
  onTaskCreated?.(() => {
    try {
      uploadTask.cancel();
    } catch {
      // Ignore cancel call errors if task already finished
    }
  });

  return new Promise<DirectFirebaseUploadResult>((resolve, reject) => {
    uploadTask.on(
      'state_changed',
      (snapshot: UploadTaskSnapshot) => {
        const progress = computeUploadProgress(snapshot.bytesTransferred, snapshot.totalBytes);
        onProgress?.({
          stage: 'uploading',
          percent: progress.percent,
          bytesTransferred: progress.bytesTransferred,
          totalBytes: progress.totalBytes,
          storagePath,
        });
      },
      (error: unknown) => {
        const details = logFirebaseStorageError('uploadBytesResumable', error, {
          bucket,
          storagePath,
        });
        const message = formatFirebaseStorageErrorMessage(error, bucket);
        reject(new FirebaseStorageUploadError(message, details.code || undefined, storagePath));
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
          onProgress?.({
            stage: 'mapping',
            percent: 100,
            bytesTransferred: blob.size,
            totalBytes: blob.size,
            storagePath,
          });
          resolve({
            downloadUrl,
            storagePath,
            fileName: finalFileName,
            contentType,
            sizeBytes: blob.size,
            bucket,
          });
        } catch (urlErr: unknown) {
          const details = logFirebaseStorageError('getDownloadURL', urlErr, {
            bucket,
            storagePath,
          });
          reject(
            new FirebaseStorageUploadError(
              formatFirebaseStorageErrorMessage(urlErr, bucket),
              details.code || undefined,
              storagePath
            )
          );
        }
      }
    );
  });
}

/**
 * Uploads a product image directly to Firebase Storage using `uploadBytesResumable`,
 * emitting real-time percentage progress snapshots and returning the public download URL.
 */
export async function uploadProductImageToFirebaseStorage(
  options: DirectFirebaseUploadOptions
): Promise<DirectFirebaseUploadResult> {
  const {
    file,
    productId,
    maxSizeBytes = PRODUCT_UPLOAD_MAX_IMAGE_SIZE,
    optimizeLargeImages = true,
    skipCompression = false,
    onProgress,
    onTaskCreated,
  } = options;

  const validation = validateImageFile(file, maxSizeBytes);
  if (!validation.valid) {
    throw new FirebaseStorageUploadError(
      validation.error || 'Invalid product image file.',
      'storage/invalid-file'
    );
  }

  const bucket = getFirebaseStorageBucket();
  if (!bucket) {
    throw new FirebaseStorageUploadError(
      'Firebase Storage bucket is not configured in firebase-applet-config.json.',
      'storage/no-default-bucket'
    );
  }

  let uploadBlob: Blob = file;
  let uploadFileName = file.name || 'product-image.jpg';

  const preliminaryPath = buildProductStoragePath(productId, uploadFileName);
  onProgress?.({
    stage: 'preparing',
    percent: 0,
    bytesTransferred: 0,
    totalBytes: file.size,
    storagePath: preliminaryPath,
  });

  if (optimizeLargeImages && !skipCompression) {
    const prepared = await compressAndResizeProductImage(file, {
      maxDimension: GALLERY_IMAGE_MAX_DIMENSION,
      targetMaxBytes: GALLERY_IMAGE_TARGET_MAX_BYTES,
    });
    uploadBlob = prepared.file;
    uploadFileName = prepared.file.name || uploadFileName;
  }

  const storagePath = buildProductStoragePath(productId, uploadFileName);
  const contentType = uploadBlob.type || file.type || 'image/jpeg';

  return uploadBlobResumableToFirebaseStorage({
    blob: uploadBlob,
    storagePath,
    originalFileName: file.name || uploadFileName,
    finalFileName: uploadFileName,
    contentType,
    bucket,
    productId,
    onProgress,
    onTaskCreated,
  });
}

/**
 * Uploads a product document/manual/spec attachment directly to Firebase Storage
 * under `products/{productId}/attachments/` and returns its download URL & storagePath.
 */
export async function uploadProductAttachmentToFirebaseStorage(
  options: Omit<DirectFirebaseUploadOptions, 'optimizeLargeImages'>
): Promise<DirectFirebaseUploadResult> {
  const {
    file,
    productId,
    maxSizeBytes = PRODUCT_ATTACHMENT_MAX_SIZE,
    onProgress,
    onTaskCreated,
  } = options;

  const validation = validateAttachmentFile(file, maxSizeBytes);
  if (!validation.valid) {
    throw new FirebaseStorageUploadError(
      validation.error || 'Invalid product attachment file.',
      'storage/invalid-file'
    );
  }

  const bucket = getFirebaseStorageBucket();
  if (!bucket) {
    throw new FirebaseStorageUploadError(
      'Firebase Storage bucket is not configured in firebase-applet-config.json.',
      'storage/no-default-bucket'
    );
  }

  const storagePath = buildProductStoragePath(
    productId,
    file.name || 'attachment.pdf',
    Date.now(),
    undefined,
    'attachments'
  );
  onProgress?.({
    stage: 'preparing',
    percent: 0,
    bytesTransferred: 0,
    totalBytes: file.size,
    storagePath,
  });

  const contentType = file.type || 'application/octet-stream';
  return uploadBlobResumableToFirebaseStorage({
    blob: file,
    storagePath,
    originalFileName: file.name || 'attachment.pdf',
    finalFileName: file.name || 'attachment.pdf',
    contentType,
    bucket,
    productId,
    onProgress,
    onTaskCreated,
  });
}

/**
 * Deletes an object from Firebase Storage using an explicit `storagePath` first,
 * falling back to its Firebase Storage download URL (`https://firebasestorage.googleapis.com/...` or `gs://`).
 */
export async function deleteFirebaseStorageObject(target: {
  url?: string;
  storagePath?: string;
}): Promise<{ deleted: boolean; skipped?: boolean; error?: string }> {
  const cleanPath = typeof target.storagePath === 'string' ? target.storagePath.trim() : '';
  const cleanUrl = typeof target.url === 'string' ? target.url.trim() : '';

  const targetRefArg =
    cleanPath && cleanPath.startsWith('products/')
      ? cleanPath
      : cleanUrl && isFirebaseStorageUrl(cleanUrl)
      ? cleanUrl
      : '';

  if (!targetRefArg) {
    return { deleted: false, skipped: true };
  }

  try {
    const objectRef = ref(storage, targetRefArg);
    await deleteObject(objectRef);
    return { deleted: true };
  } catch (err: unknown) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'storage/object-not-found') {
      return { deleted: false, skipped: true };
    }
    logFirebaseStorageError('deleteObject', err, {
      bucket: getFirebaseStorageBucket(),
      storagePath: targetRefArg,
    });
    return {
      deleted: false,
      error: err instanceof Error ? err.message : code || 'Failed to delete Storage file.',
    };
  }
}

export interface ListedFirebaseProductImage {
  url: string;
  storagePath: string;
  fileName: string;
  sizeBytes?: number;
  contentType?: string;
  uploadedAt: string;
  productId: string;
}

export interface ListProductFirebaseImagesResult {
  items: ListedFirebaseProductImage[];
  error?: string;
  errorCode?: string;
  errorDetails?: string;
  folderPath?: string;
}

/**
 * Lists image files stored under `products/{productId}` (matching `storage.rules` list permissions).
 * Never calls `listAll` at `/products` root, which is denied by security rules.
 * Logs complete server response details on error for diagnostics.
 */
export async function listProductFirebaseImages(
  productId: string,
  maxResults: number = 24
): Promise<ListProductFirebaseImagesResult> {
  const safeId = (productId || '').trim().replace(/^\/+|\/+$/g, '');
  if (!safeId || safeId.includes('/') || safeId.includes('..') || safeId.includes('\\')) {
    return {
      items: [],
      error: 'Save this product with a valid ID before syncing its Firebase Storage folder.',
      errorCode: 'storage/invalid-argument',
    };
  }

  const folderPath = `products/${safeId}`;
  const bucket = getFirebaseStorageBucket();
  const { hostname } = getSafeBrowserLocationInfo();

  if (!bucket) {
    return {
      items: [],
      folderPath,
      error:
        'Firebase Storage bucket is not configured. Check "storageBucket" in firebase-applet-config.json or VITE_FIREBASE_STORAGE_BUCKET.',
      errorCode: 'storage/no-default-bucket',
    };
  }

  try {
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
  } catch {
    // Proceed to explicit currentUser check below
  }

  if (!auth.currentUser) {
    return {
      items: [],
      folderPath,
      error:
        'Sign in with your verified admin Google account before syncing Firebase Storage. Storage Rules require an authenticated admin to list folder files.',
      errorCode: 'storage/unauthenticated',
      errorDetails: `Bucket: ${bucket}\nFolder: ${folderPath}\nAuth User: signed out`,
    };
  }

  if (!auth.currentUser.emailVerified) {
    return {
      items: [],
      folderPath,
      error:
        'Your signed-in admin email is not verified. Firebase Storage Rules require email_verified == true to list folder files.',
      errorCode: 'storage/unauthorized',
      errorDetails: `Bucket: ${bucket}\nFolder: ${folderPath}\nAuth Email: ${auth.currentUser.email || '(unknown)'} (unverified)`,
    };
  }

  try {
    const folderRef = ref(storage, folderPath);
    const page = await list(folderRef, { maxResults });

    const settled = await Promise.all(
      page.items.map(async (itemRef): Promise<ListedFirebaseProductImage | null> => {
        try {
          const [url, meta] = await Promise.all([
            getDownloadURL(itemRef),
            getMetadata(itemRef).catch((metaErr: unknown) => {
              logFirebaseStorageError('getMetadata', metaErr, {
                bucket,
                storagePath: itemRef.fullPath,
              });
              return null;
            }),
          ]);
          const contentType = meta?.contentType || undefined;
          if (contentType && !contentType.toLowerCase().startsWith('image/')) {
            return null;
          }
          return {
            url,
            storagePath: itemRef.fullPath,
            fileName: meta?.customMetadata?.originalFileName || itemRef.name,
            ...(typeof meta?.size === 'number' ? { sizeBytes: meta.size } : {}),
            ...(contentType ? { contentType } : {}),
            uploadedAt: meta?.updated || meta?.timeCreated || new Date().toISOString(),
            productId: safeId,
          };
        } catch (itemErr: unknown) {
          logFirebaseStorageError('getDownloadURL', itemErr, {
            bucket,
            storagePath: itemRef.fullPath,
          });
          return null;
        }
      })
    );

    const items = settled
      .filter((entry): entry is ListedFirebaseProductImage => entry !== null)
      .sort((a, b) => Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt));

    return { items, folderPath };
  } catch (err: unknown) {
    const details = logFirebaseStorageError('list', err, {
      bucket,
      storagePath: folderPath,
    });
    if (details.code === 'storage/object-not-found') {
      return { items: [], folderPath };
    }
    return {
      items: [],
      folderPath,
      error: formatFirebaseStorageSyncErrorMessage(err, {
        bucketName: bucket,
        folderPath,
        hostname,
      }),
      errorCode: details.code || 'storage/unknown',
      errorDetails: formatDiagnosticPayload(details, bucket, folderPath),
    };
  }
}

