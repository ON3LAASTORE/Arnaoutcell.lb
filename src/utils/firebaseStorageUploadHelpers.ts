import { Product, ProductMediaFile } from '../types';
import { sanitizeProductId } from './adminProductFormHelpers';
import {
  DEFAULT_FULL_RES_FALLBACK_IMAGE,
  resolveFullResolutionImageUrl,
} from './imageResolutionHelpers';
import {
  sanitizeColorImagesForFirestore,
  sanitizeMediaFilesForFirestore,
  sanitizeProductColorsForFirestore,
  sanitizeProductImagesForFirestore,
} from './firestorePayloadHelpers';
import { isStructuredColorOption } from './colorVariantHelpers';
import { syncMediaFilesWithGalleryAndColors } from './productMediaHelpers';

export type FirebaseImageUploadStage =
  | 'idle'
  | 'preparing'
  | 'uploading'
  | 'mapping'
  | 'success'
  | 'canceled'
  | 'error';

export interface UploadProgressSnapshot {
  percent: number;
  bytesTransferred: number;
  totalBytes: number;
}

export interface ProductImageUploadMappingOptions {
  setAsPrimary?: boolean;
  isNewDraft?: boolean;
  maxImages?: number;
  targetColorName?: string;
  uploadedMedia?: ProductMediaFile;
}

/**
 * Sanitizes an arbitrary local filename into a safe Firebase Storage object key leaf.
 */
export function sanitizeStorageFileName(rawFileName?: string): string {
  if (!rawFileName || typeof rawFileName !== 'string') {
    return 'product-image.jpg';
  }
  const trimmed = rawFileName.trim();
  if (!trimmed) return 'product-image.jpg';

  const lastDot = trimmed.lastIndexOf('.');
  const rawBase = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
  const rawExt = lastDot > 0 ? trimmed.slice(lastDot).toLowerCase() : '.jpg';

  const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(rawExt) ? rawExt : '.jpg';
  const safeBase = rawBase
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

  return `${safeBase || 'product-image'}${safeExt}`;
}

/**
 * Sanitizes an attachment filename into a safe Firebase Storage key leaf.
 */
export function sanitizeAttachmentFileName(rawFileName?: string): string {
  if (!rawFileName || typeof rawFileName !== 'string') {
    return 'attachment.pdf';
  }
  const trimmed = rawFileName.trim();
  if (!trimmed) return 'attachment.pdf';

  const lastDot = trimmed.lastIndexOf('.');
  const rawBase = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
  const rawExt = lastDot > 0 ? trimmed.slice(lastDot).toLowerCase() : '.pdf';
  const allowedExts = [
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
  ];
  const safeExt = allowedExts.includes(rawExt) ? rawExt : '.bin';
  const safeBase = rawBase
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

  return `${safeBase || 'attachment'}${safeExt}`;
}

/**
 * Builds a deterministic, collision-resistant Firebase Storage object path under `products/{productId}/`.
 */
export function buildProductStoragePath(
  productIdOrDraft?: string | null,
  fileName?: string,
  nowMs: number = Date.now(),
  randomToken?: string,
  subfolder?: 'attachments'
): string {
  const safeTs = Number.isFinite(nowMs) && nowMs > 0 ? Math.floor(nowMs) : Date.now();
  const folder =
    typeof productIdOrDraft === 'string' && productIdOrDraft.trim().length > 0
      ? sanitizeProductId(productIdOrDraft, safeTs)
      : 'draft-uploads';
  const suffix =
    typeof randomToken === 'string' && randomToken.trim().length > 0
      ? randomToken.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 8);
  const safeFile =
    subfolder === 'attachments'
      ? sanitizeAttachmentFileName(fileName)
      : sanitizeStorageFileName(fileName);

  if (subfolder === 'attachments') {
    return `products/${folder}/attachments/${safeTs}-${suffix}-${safeFile}`;
  }
  return `products/${folder}/${safeTs}-${suffix}-${safeFile}`;
}

/**
 * Computes clamped integer progress percentage (0..100) from Firebase Storage snapshot counts.
 */
export function computeUploadProgress(
  bytesTransferred: number,
  totalBytes: number
): UploadProgressSnapshot {
  const safeTotal =
    typeof totalBytes === 'number' && Number.isFinite(totalBytes) && totalBytes > 0
      ? Math.round(totalBytes)
      : 0;
  const safeTransferred =
    typeof bytesTransferred === 'number' && Number.isFinite(bytesTransferred) && bytesTransferred > 0
      ? Math.round(bytesTransferred)
      : 0;

  if (safeTotal <= 0) {
    return {
      percent: 0,
      bytesTransferred: safeTransferred,
      totalBytes: 0,
    };
  }

  const clampedTransferred = Math.min(safeTotal, Math.max(0, safeTransferred));
  const rawPercent = Math.round((clampedTransferred / safeTotal) * 100);
  const percent = Math.min(100, Math.max(0, rawPercent));

  return {
    percent,
    bytesTransferred: clampedTransferred,
    totalBytes: safeTotal,
  };
}

/**
 * Validates whether a returned URL is a clean public URL suitable for mapping into Firestore.
 */
export function isPublicProductImageUrl(url: string): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return Boolean(resolveFullResolutionImageUrl(trimmed));
}

/**
 * Maps a newly uploaded public image URL into a product's `images` gallery array,
 * replacing untouched default placeholder photos on new drafts and preventing duplicates.
 */
export function mapUploadedImageUrlToProductImages(
  currentImages: readonly string[] | undefined | null,
  uploadedUrl: string,
  options?: ProductImageUploadMappingOptions
): string[] {
  const trimmedUrl = typeof uploadedUrl === 'string' ? uploadedUrl.trim() : '';
  if (!trimmedUrl) {
    return Array.isArray(currentImages) ? [...currentImages] : [];
  }

  const resolvedUrl = resolveFullResolutionImageUrl(trimmedUrl);
  const existing = Array.isArray(currentImages)
    ? currentImages
        .filter((img): img is string => typeof img === 'string' && img.trim().length > 0)
        .map((img) => resolveFullResolutionImageUrl(img.trim()))
        .filter((img): img is string => Boolean(img))
    : [];

  if (!resolvedUrl) {
    return existing;
  }

  const maxImages = Math.max(1, Math.min(30, options?.maxImages ?? 30));

  const withoutPlaceholder =
    resolvedUrl !== DEFAULT_FULL_RES_FALLBACK_IMAGE
      ? existing.filter((img) => img !== DEFAULT_FULL_RES_FALLBACK_IMAGE)
      : existing;

  const deduplicated = withoutPlaceholder.filter((img) => img !== resolvedUrl);

  const ordered = options?.setAsPrimary
    ? [resolvedUrl, ...deduplicated]
    : [...deduplicated, resolvedUrl];

  return ordered.slice(0, maxImages);
}

/**
 * Produces updated product media fields and a Firestore-valid partial patch (`isValidProduct`)
 * mapping the uploaded public Firebase Storage URL and storage metadata onto the product document.
 */
export function buildFirestoreProductImagePatch(
  product: Product,
  uploadedUrl: string,
  options?: ProductImageUploadMappingOptions
): {
  nextImages: string[];
  nextColorImages: Record<string, string>;
  nextColors: Product['colors'];
  nextVariants: Product['variants'];
  nextMediaFiles: ProductMediaFile[];
  firestorePatch: Record<string, unknown>;
} {
  const resolvedUrl = resolveFullResolutionImageUrl(uploadedUrl.trim());
  if (!resolvedUrl) {
    const cleanExisting = sanitizeProductImagesForFirestore(product.images, {
      maxImagesCount: 30,
      allowEmpty: !Array.isArray(product.images) || product.images.length === 0,
    }).images;
    const cleanColorImages = sanitizeColorImagesForFirestore(product.colorImages).colorImages;
    const existingMedia = sanitizeMediaFilesForFirestore(
      syncMediaFilesWithGalleryAndColors({
        existingMediaFiles: product.mediaFiles,
        images: cleanExisting,
        colorImages: cleanColorImages,
      })
    ).mediaFiles;
    return {
      nextImages: cleanExisting,
      nextColorImages: cleanColorImages,
      nextColors: Array.isArray(product.colors) ? product.colors : [],
      nextVariants: Array.isArray(product.variants) ? product.variants : [],
      nextMediaFiles: existingMedia,
      firestorePatch: { images: cleanExisting, mediaFiles: existingMedia },
    };
  }
  const nextImages = mapUploadedImageUrlToProductImages(product.images, resolvedUrl, options);

  const sanitizedImages = sanitizeProductImagesForFirestore(nextImages, {
    maxImagesCount: 30,
    allowEmpty: nextImages.length === 0,
  }).images;

  const targetColor = options?.targetColorName?.trim();
  const baseColorImages =
    product.colorImages && typeof product.colorImages === 'object'
      ? { ...product.colorImages }
      : {};

  if (targetColor) {
    baseColorImages[targetColor] = resolvedUrl;
  }

  const sanitizedColorImages = sanitizeColorImagesForFirestore(baseColorImages).colorImages;

  const nextColors: Product['colors'] = Array.isArray(product.colors)
    ? product.colors.map((entry) => {
        if (!targetColor) return entry;
        if (typeof entry === 'string') {
          if (entry.trim().toLowerCase() === targetColor.toLowerCase()) {
            return {
              id: `color-${entry.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
              name: entry.trim(),
              imageUrl: resolvedUrl,
            };
          }
          return entry;
        }
        if (
          isStructuredColorOption(entry) &&
          entry.name.trim().toLowerCase() === targetColor.toLowerCase()
        ) {
          return {
            ...entry,
            imageUrl: resolvedUrl,
          };
        }
        return entry;
      })
    : [];

  const nextVariants: Product['variants'] = Array.isArray(product.variants)
    ? product.variants.map((variant) => {
        if (
          targetColor &&
          variant.color &&
          variant.color.trim().toLowerCase() === targetColor.toLowerCase()
        ) {
          return { ...variant, image: resolvedUrl };
        }
        return variant;
      })
    : [];

  const candidateMediaFiles = [
    ...(Array.isArray(product.mediaFiles) ? product.mediaFiles : []),
    ...(options?.uploadedMedia ? [options.uploadedMedia] : []),
  ];
  const syncedMedia = syncMediaFilesWithGalleryAndColors({
    existingMediaFiles: candidateMediaFiles,
    images: sanitizedImages,
    colorImages: sanitizedColorImages,
  });
  const nextMediaFiles = sanitizeMediaFilesForFirestore(syncedMedia).mediaFiles;

  const firestorePatch: Record<string, unknown> = {
    images: sanitizedImages,
    mediaFiles: nextMediaFiles,
  };

  if (targetColor) {
    firestorePatch.colorImages = sanitizedColorImages;
    firestorePatch.colors = sanitizeProductColorsForFirestore(nextColors).colors;
    if (Array.isArray(product.variants)) {
      firestorePatch.variants = nextVariants.slice(0, 50).map((v) => ({
        id: v.id,
        name: v.name,
        price: Number(v.price) || 0,
        stock: Number(v.stock) || 0,
        sku: v.sku || '',
        ...(v.color ? { color: v.color } : {}),
        ...(v.image && resolveFullResolutionImageUrl(v.image)
          ? { image: resolveFullResolutionImageUrl(v.image) }
          : {}),
      }));
    }
  }

  return {
    nextImages: sanitizedImages,
    nextColorImages: sanitizedColorImages,
    nextColors,
    nextVariants,
    nextMediaFiles,
    firestorePatch,
  };
}

export interface FirebaseStorageErrorDetails {
  code: string;
  message: string;
  serverResponse: string | null;
  serverMessage: string | null;
  customData: Record<string, unknown> | null;
  httpStatus: number | null;
  isCorsLike: boolean;
  isAuthLike: boolean;
  isBucketMissing: boolean;
}

/**
 * Detects whether the app is currently running inside an AI Studio / preview iframe host
 * where Firebase Storage CORS or origin rules may differ from the production domain.
 */
export function isPreviewOriginHost(hostname?: string): boolean {
  const host = (hostname || '').trim().toLowerCase();
  if (!host) return false;
  return (
    host === 'dio.google.com' ||
    host.endsWith('.dio.google.com') ||
    host.startsWith('ais-dev-') ||
    host.startsWith('ais-pre-') ||
    host.endsWith('.run.app')
  );
}

function extractHttpStatusFromServerResponse(
  serverResponse: string | null,
  rawMessage: string
): number | null {
  if (serverResponse) {
    try {
      const parsed = JSON.parse(serverResponse) as { error?: { code?: unknown } };
      const code = Number(parsed?.error?.code);
      if (Number.isInteger(code) && code >= 100 && code <= 599) {
        return code;
      }
    } catch {
      // Non-JSON serverResponse; fall back to regex check below
    }
    const match = serverResponse.match(/\b(400|401|403|404|409|412|429|500|502|503)\b/);
    if (match) return Number(match[1]);
  }
  const msgMatch = rawMessage.match(/\b(?:HTTP|status|code)\s*[:=]?\s*(400|401|403|404|409|412|429|500|502|503)\b/i);
  if (msgMatch) return Number(msgMatch[1]);
  return null;
}

function extractServerMessageFromResponse(serverResponse: string | null): string | null {
  if (!serverResponse) return null;
  const trimmed = serverResponse.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as { error?: { message?: unknown } };
    if (typeof parsed?.error?.message === 'string' && parsed.error.message.trim()) {
      return parsed.error.message.trim();
    }
  } catch {
    // Plain text serverResponse
  }
  return trimmed.slice(0, 240);
}

/**
 * Extracts structured diagnostic fields (`code`, `message`, `serverResponse`, `customData`, `httpStatus`)
 * from Firebase Storage SDK errors so callers can log and surface real server causes instead of generic
 * `(storage/unknown)` messages.
 */
export function extractFirebaseStorageErrorDetails(error: unknown): FirebaseStorageErrorDetails {
  const errObj = error && typeof error === 'object' ? (error as Record<string, unknown>) : null;
  const code = errObj && typeof errObj.code === 'string' ? errObj.code.trim() : '';
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : errObj && typeof errObj.message === 'string'
      ? errObj.message
      : '';

  const customData =
    errObj && errObj.customData && typeof errObj.customData === 'object'
      ? (errObj.customData as Record<string, unknown>)
      : null;

  const rawServerResponse =
    errObj && typeof errObj.serverResponse === 'string'
      ? errObj.serverResponse.trim()
      : customData && typeof customData.serverResponse === 'string'
      ? customData.serverResponse.trim()
      : '';
  const serverResponse = rawServerResponse || null;
  const serverMessage = extractServerMessageFromResponse(serverResponse);
  const httpStatus = extractHttpStatusFromServerResponse(serverResponse, message);

  const combinedLower = `${code} ${message} ${serverResponse || ''}`.toLowerCase();
  const isBucketMissing =
    code === 'storage/bucket-not-found' ||
    code === 'storage/no-default-bucket' ||
    httpStatus === 404 ||
    combinedLower.includes('bucket does not exist') ||
    combinedLower.includes('not found');
  const isAuthLike =
    code === 'storage/unauthorized' ||
    code === 'storage/unauthenticated' ||
    httpStatus === 401 ||
    httpStatus === 403 ||
    combinedLower.includes('permission denied');
  const isCorsLike =
    combinedLower.includes('cors') ||
    combinedLower.includes('cross-origin') ||
    combinedLower.includes('failed to fetch') ||
    combinedLower.includes('networkerror');

  return {
    code,
    message,
    serverResponse,
    serverMessage,
    customData,
    httpStatus,
    isCorsLike,
    isAuthLike,
    isBucketMissing,
  };
}

/**
 * Formats a clear, actionable message for the Admin "Recent Firebase Storage" / "Sync Folder" panel,
 * naming the exact Firebase Console setting to check (Storage activation, Storage Rules, CORS, or Auth)
 * rather than showing a generic `(storage/unknown)` payload.
 */
export function formatFirebaseStorageSyncErrorMessage(
  error: unknown,
  context?: {
    bucketName?: string;
    folderPath?: string;
    hostname?: string;
  }
): string {
  const details = extractFirebaseStorageErrorDetails(error);
  const bucketLabel = context?.bucketName ? ` (${context.bucketName})` : '';
  const folderLabel = context?.folderPath ? ` for "${context.folderPath}"` : '';
  const onPreviewHost = isPreviewOriginHost(context?.hostname);
  const serverHint = details.serverMessage
    ? ` Server response: "${details.serverMessage}"${details.httpStatus ? ` (HTTP ${details.httpStatus})` : ''}.`
    : details.httpStatus
    ? ` Server returned HTTP ${details.httpStatus}.`
    : '';

  if (details.code === 'storage/unauthenticated' || details.httpStatus === 401) {
    return `Sign in with a verified admin Google account before syncing Firebase Storage${folderLabel}. Verify Authentication & Storage Rules in Firebase Console.${serverHint}`;
  }

  if (details.code === 'storage/unauthorized' || details.httpStatus === 403) {
    return `Firebase Storage Rules denied list access${folderLabel}${bucketLabel}. In Firebase Console > Storage > Rules, verify your signed-in admin email is verified and allowlisted for "allow list".${serverHint}`;
  }

  if (details.isCorsLike) {
    return onPreviewHost
      ? `Firebase Storage blocked this request due to CORS or network policy from the AI Studio preview origin (${context?.hostname}). Update Storage CORS in Google Cloud / Firebase Console to allow this origin (and dio.google.com).${serverHint}`
      : `Firebase Storage CORS or network policy blocked folder sync${bucketLabel}. Check Storage CORS settings in Google Cloud / Firebase Console.${serverHint}`;
  }

  if (details.isBucketMissing) {
    return `Firebase Storage bucket${bucketLabel} was not found or is not yet activated in Firebase Console (HTTP 404). Open Firebase Console > Build > Storage > Get Started to enable the bucket, then publish Storage Rules.${serverHint}`;
  }

  if (details.code === 'storage/unknown') {
    return onPreviewHost
      ? `Firebase Storage could not sync${folderLabel}${bucketLabel} (storage/unknown). Open Firebase Console to verify: (1) Storage is activated (Get Started), (2) Storage Rules allow admin list, and (3) Storage CORS allows the preview origin (${context?.hostname}).${serverHint}`
      : `Firebase Storage could not sync${folderLabel}${bucketLabel} (storage/unknown). Open Firebase Console to verify Storage is activated, Storage Rules allow admin list, and Storage CORS allows this domain.${serverHint}`;
  }

  if (details.code === 'storage/invalid-argument') {
    return `Invalid Firebase Storage folder path${folderLabel}. Make sure the product has a valid saved ID before syncing.${serverHint}`;
  }

  if (details.code === 'storage/retry-limit-exceeded') {
    return `Firebase Storage sync timed out due to a slow or unstable network connection. Please retry.${serverHint}`;
  }

  return `${details.message || 'Unable to sync Firebase Storage folder.'}${serverHint}`;
}

/**
 * Maps Firebase Storage error codes into clear, actionable admin guidance.
 */
export function formatFirebaseStorageErrorMessage(
  error: unknown,
  bucketName?: string
): string {
  const details = extractFirebaseStorageErrorDetails(error);
  const { code, message: rawMessage } = details;
  const effectiveRaw = rawMessage || 'Firebase Storage upload failed.';
  const serverNote =
    details.serverMessage && !effectiveRaw.includes(details.serverMessage)
      ? ` (Server: ${details.serverMessage}${details.httpStatus ? ` · HTTP ${details.httpStatus}` : ''})`
      : details.httpStatus
      ? ` (HTTP ${details.httpStatus})`
      : '';

  switch (code) {
    case 'storage/unauthorized':
      return `Permission denied by Firebase Storage rules. Sign in with an authorized Google admin account or enable admin write rules in Firebase Storage.${serverNote}`;
    case 'storage/unauthenticated':
      return `Firebase authentication is required to upload directly to Firebase Storage. Sign in with Google in the Admin Portal or use server fallback.${serverNote}`;
    case 'storage/canceled':
      return 'Upload was canceled before completion.';
    case 'storage/retry-limit-exceeded':
      return 'Upload timed out due to an unstable network connection. Please retry.';
    case 'storage/quota-exceeded':
      return 'Firebase Storage quota has been exceeded for this project bucket.';
    case 'storage/no-default-bucket':
    case 'storage/invalid-argument':
      return bucketName
        ? `Firebase Storage bucket (${bucketName}) is not reachable or misconfigured.${serverNote}`
        : `Firebase Storage bucket is not configured in this project.${serverNote}`;
    case 'storage/bucket-not-found':
    case 'storage/unknown':
      return bucketName
        ? `Firebase Storage bucket (${bucketName}) is unreachable or not yet enabled in Firebase Console. Verify Storage is initialized and rules allow writes, or upload via the store server fallback.${serverNote}`
        : `Firebase Storage is unreachable or not yet enabled in Firebase Console. Enable Storage or upload via the store server fallback.${serverNote}`;
    default:
      if (details.isCorsLike) {
        return `Firebase Storage CORS policy blocked browser upload. Configure Storage CORS or use the store server fallback.${serverNote}`;
      }
      if (details.httpStatus === 404 || effectiveRaw.includes('404')) {
        return bucketName
          ? `Firebase Storage bucket (${bucketName}) was not found (404). Enable Storage in Firebase Console or use the store server fallback.${serverNote}`
          : `Firebase Storage bucket was not found (404). Enable Storage in Firebase Console or use the store server fallback.${serverNote}`;
      }
      return effectiveRaw;
  }
}

/**
 * Determines whether a Firebase Storage upload failure is caused by an unprovisioned bucket,
 * missing Firebase auth/rules, or CORS block—in which case the uploader should fall back seamlessly
 * to the store server media endpoint.
 */
export function shouldFallbackToStoreServerUpload(error: unknown): boolean {
  const details = extractFirebaseStorageErrorDetails(error);
  const { code, message: rawMessage } = details;
  const lowerMsg = rawMessage.toLowerCase();

  if (code === 'storage/canceled' || code === 'storage/invalid-file') {
    return false;
  }

  if (
    code === 'storage/unknown' ||
    code === 'storage/bucket-not-found' ||
    code === 'storage/no-default-bucket' ||
    code === 'storage/unauthenticated' ||
    code === 'storage/unauthorized'
  ) {
    return true;
  }

  return (
    details.isBucketMissing ||
    details.isCorsLike ||
    lowerMsg.includes('404') ||
    lowerMsg.includes('cors') ||
    lowerMsg.includes('bucket') ||
    lowerMsg.includes('not yet enabled')
  );
}

