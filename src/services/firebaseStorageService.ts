import {
  getDownloadURL,
  ref,
  uploadBytesResumable,
  UploadMetadata,
  UploadTaskSnapshot,
} from 'firebase/storage';
import { getFirebaseStorageBucket, storage } from '../firebase';
import { optimizeUploadedImage } from '../utils/imageCompression';
import {
  PRODUCT_UPLOAD_MAX_IMAGE_SIZE,
  validateImageFile,
} from '../utils/imageUploadHelpers';
import {
  buildProductStoragePath,
  computeUploadProgress,
  FirebaseImageUploadStage,
  formatFirebaseStorageErrorMessage,
} from '../utils/firebaseStorageUploadHelpers';
import {
  getAdminApiHeaders,
  getAdminApiToken,
  restoreAdminApiSession,
} from './authService';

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

function dataUrlToBlob(dataUrl: string): Blob | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  try {
    const mime = match[1];
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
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
    const res = await fetch('/api/catalog/storage-status', {
      method: 'GET',
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) {
      return false;
    }
    const data = (await res.json()) as { success?: boolean; available?: boolean };
    const available = Boolean(data?.success && data?.available);
    cachedBucketAvailability = { bucket, available, checkedAt: now };
    return available;
  } catch {
    return false;
  }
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

  // Optionally optimize very large images (> 1.5MB) while retaining crisp high-resolution clarity
  if (optimizeLargeImages && file.size > 1500 * 1024 && typeof document !== 'undefined') {
    try {
      const optimizedDataUrl = await optimizeUploadedImage(file, {
        maxDimension: 2400,
        maxDataUrlLength: 2_000_000,
        initialQuality: 0.9,
        preserveOriginal: false,
      });
      const converted = dataUrlToBlob(optimizedDataUrl);
      if (converted && converted.size > 0 && converted.size < file.size) {
        uploadBlob = converted;
        if (
          converted.type === 'image/jpeg' &&
          !uploadFileName.toLowerCase().endsWith('.jpg') &&
          !uploadFileName.toLowerCase().endsWith('.jpeg')
        ) {
          uploadFileName = uploadFileName.replace(/\.[^.]+$/, '') + '.jpg';
        }
      }
    } catch {
      // Fall back to uploading original File bytes directly
    }
  }

  const storagePath = buildProductStoragePath(productId, uploadFileName);
  const storageRef = ref(storage, storagePath);
  const contentType = uploadBlob.type || file.type || 'image/jpeg';
  const metadata: UploadMetadata = {
    contentType,
    cacheControl: 'public, max-age=31536000',
    customMetadata: {
      originalFileName: (file.name || uploadFileName).slice(0, 128),
      ...(productId ? { productId: String(productId).slice(0, 128) } : {}),
    },
  };

  onProgress?.({
    stage: 'uploading',
    percent: 0,
    bytesTransferred: 0,
    totalBytes: uploadBlob.size,
    storagePath,
  });

  const uploadTask = uploadBytesResumable(storageRef, uploadBlob, metadata);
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
        const code =
          error && typeof error === 'object' && 'code' in error
            ? String((error as { code?: unknown }).code || '')
            : undefined;
        const message = formatFirebaseStorageErrorMessage(error, bucket);
        reject(new FirebaseStorageUploadError(message, code, storagePath));
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
          onProgress?.({
            stage: 'mapping',
            percent: 100,
            bytesTransferred: uploadBlob.size,
            totalBytes: uploadBlob.size,
            storagePath,
          });
          resolve({
            downloadUrl,
            storagePath,
            fileName: uploadFileName,
            contentType,
            sizeBytes: uploadBlob.size,
            bucket,
          });
        } catch (urlErr: unknown) {
          const code =
            urlErr && typeof urlErr === 'object' && 'code' in urlErr
              ? String((urlErr as { code?: unknown }).code || '')
              : undefined;
          reject(
            new FirebaseStorageUploadError(
              formatFirebaseStorageErrorMessage(urlErr, bucket),
              code,
              storagePath
            )
          );
        }
      }
    );
  });
}
