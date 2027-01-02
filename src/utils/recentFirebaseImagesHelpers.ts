import { Product } from '../types';
import {
  extractStoragePathFromFirebaseUrl,
  isFirebaseStorageUrl,
} from './productMediaHelpers';
import { safeStorageSetItem, StorageLike } from './storageQuotaHelpers';

export const RECENT_FIREBASE_IMAGES_STORAGE_KEY = 'on_alaa_recent_firebase_uploads_v1';
export const MAX_RECENT_FIREBASE_IMAGES = 18;

const NON_IMAGE_EXTENSION_RE = /\.(pdf|txt|csv|doc|docx|xls|xlsx|zip|json|mp4|mov|webm|avi)$/i;

export interface RecentFirebaseImageItem {
  url: string;
  storagePath: string;
  fileName: string;
  productId?: string;
  productName?: string;
  sizeBytes?: number;
  uploadedAt: string;
  contentType?: string;
}

function normalizeIsoDate(raw: unknown): string {
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return new Date(parsed).toISOString();
    }
  }
  return new Date(0).toISOString();
}

function deriveFileName(url: string, storagePath: string, provided?: string): string {
  const cleanProvided = typeof provided === 'string' ? provided.trim() : '';
  if (cleanProvided) return cleanProvided;
  if (storagePath) {
    const segment = storagePath.split('/').pop()?.trim();
    if (segment) return segment;
  }
  try {
    const parsed = new URL(url);
    const decoded = decodeURIComponent(parsed.pathname.split('/').pop() || '');
    if (decoded) return decoded;
  } catch {
    // Ignore malformed URL fallback
  }
  return 'firebase-image.jpg';
}

function isLikelyImageEntry(params: {
  url: string;
  storagePath: string;
  fileName: string;
  contentType?: string;
}): boolean {
  const { url, storagePath, fileName, contentType } = params;
  if (contentType && contentType.trim()) {
    const lowerType = contentType.trim().toLowerCase();
    if (!lowerType.startsWith('image/')) {
      return false;
    }
  }
  const pathLower = storagePath.toLowerCase();
  const nameLower = fileName.toLowerCase();
  if (pathLower.includes('/attachments/') && NON_IMAGE_EXTENSION_RE.test(pathLower)) {
    return false;
  }
  if (NON_IMAGE_EXTENSION_RE.test(nameLower) || NON_IMAGE_EXTENSION_RE.test(pathLower)) {
    return false;
  }
  const urlWithoutQuery = url.split('?')[0].toLowerCase();
  if (NON_IMAGE_EXTENSION_RE.test(urlWithoutQuery)) {
    return false;
  }
  return true;
}

function normalizeItem(
  raw: unknown,
  fallbackUploadedAt?: string
): RecentFirebaseImageItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  const url = typeof candidate.url === 'string' ? candidate.url.trim() : '';
  if (!url || !isFirebaseStorageUrl(url)) return null;

  const rawStoragePath =
    typeof candidate.storagePath === 'string' ? candidate.storagePath.trim() : '';
  const storagePath = rawStoragePath || extractStoragePathFromFirebaseUrl(url);
  const fileName = deriveFileName(
    url,
    storagePath,
    typeof candidate.fileName === 'string' ? candidate.fileName : undefined
  );
  const contentType =
    typeof candidate.contentType === 'string' && candidate.contentType.trim()
      ? candidate.contentType.trim()
      : undefined;

  if (!isLikelyImageEntry({ url, storagePath, fileName, contentType })) {
    return null;
  }

  const sizeBytes =
    typeof candidate.sizeBytes === 'number' &&
    Number.isFinite(candidate.sizeBytes) &&
    candidate.sizeBytes >= 0
      ? candidate.sizeBytes
      : undefined;

  const productId =
    typeof candidate.productId === 'string' && candidate.productId.trim()
      ? candidate.productId.trim()
      : undefined;

  const productName =
    typeof candidate.productName === 'string' && candidate.productName.trim()
      ? candidate.productName.trim()
      : undefined;

  const uploadedAt =
    typeof candidate.uploadedAt === 'string' && Number.isFinite(Date.parse(candidate.uploadedAt))
      ? new Date(Date.parse(candidate.uploadedAt)).toISOString()
      : fallbackUploadedAt || new Date(0).toISOString();

  return {
    url,
    storagePath,
    fileName,
    uploadedAt,
    ...(productId ? { productId } : {}),
    ...(productName ? { productName } : {}),
    ...(sizeBytes !== undefined ? { sizeBytes } : {}),
    ...(contentType ? { contentType } : {}),
  };
}

function getDedupeKey(item: Pick<RecentFirebaseImageItem, 'url' | 'storagePath'>): string {
  return item.storagePath ? `path:${item.storagePath}` : `url:${item.url}`;
}

function getItemTimestamp(item: RecentFirebaseImageItem): number {
  const ts = Date.parse(item.uploadedAt);
  return Number.isFinite(ts) ? ts : 0;
}

function mergeItemRecords(
  existing: RecentFirebaseImageItem,
  incoming: RecentFirebaseImageItem
): RecentFirebaseImageItem {
  const existingTs = getItemTimestamp(existing);
  const incomingTs = getItemTimestamp(incoming);
  const primary = incomingTs >= existingTs ? incoming : existing;
  const secondary = primary === incoming ? existing : incoming;

  return {
    url: primary.url || secondary.url,
    storagePath: primary.storagePath || secondary.storagePath,
    fileName: primary.fileName || secondary.fileName,
    uploadedAt: normalizeIsoDate(primary.uploadedAt || secondary.uploadedAt),
    ...(primary.productId || secondary.productId
      ? { productId: primary.productId || secondary.productId }
      : {}),
    ...(primary.productName || secondary.productName
      ? { productName: primary.productName || secondary.productName }
      : {}),
    ...(primary.sizeBytes !== undefined || secondary.sizeBytes !== undefined
      ? { sizeBytes: primary.sizeBytes ?? secondary.sizeBytes }
      : {}),
    ...(primary.contentType || secondary.contentType
      ? { contentType: primary.contentType || secondary.contentType }
      : {}),
  };
}

export function parseStoredRecentFirebaseImages(
  raw: string | null | undefined,
  maxItems: number = MAX_RECENT_FIREBASE_IMAGES
): RecentFirebaseImageItem[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const byKey = new Map<string, RecentFirebaseImageItem>();
    for (const entry of parsed) {
      const normalized = normalizeItem(entry);
      if (!normalized) continue;
      const key = getDedupeKey(normalized);
      const prev = byKey.get(key);
      byKey.set(key, prev ? mergeItemRecords(prev, normalized) : normalized);
    }
    return Array.from(byKey.values())
      .sort((a, b) => getItemTimestamp(b) - getItemTimestamp(a))
      .slice(0, Math.max(1, maxItems));
  } catch {
    return [];
  }
}

export function readRecentFirebaseImages(
  storage: Pick<StorageLike, 'getItem'> | null | undefined
): RecentFirebaseImageItem[] {
  if (!storage) return [];
  try {
    return parseStoredRecentFirebaseImages(
      storage.getItem(RECENT_FIREBASE_IMAGES_STORAGE_KEY)
    );
  } catch {
    return [];
  }
}

export function persistRecentFirebaseImages(
  storage: StorageLike | null | undefined,
  items: readonly RecentFirebaseImageItem[]
): boolean {
  if (!storage) return false;
  const trimmed = items.slice(0, MAX_RECENT_FIREBASE_IMAGES);
  const res = safeStorageSetItem(
    storage,
    RECENT_FIREBASE_IMAGES_STORAGE_KEY,
    JSON.stringify(trimmed)
  );
  return res.ok;
}

export function recordRecentFirebaseImage(
  current: readonly RecentFirebaseImageItem[],
  item: Partial<RecentFirebaseImageItem> & { url: string },
  maxItems: number = MAX_RECENT_FIREBASE_IMAGES
): RecentFirebaseImageItem[] {
  const normalized = normalizeItem(
    {
      ...item,
      uploadedAt: item.uploadedAt || new Date().toISOString(),
    },
    new Date().toISOString()
  );
  if (!normalized) return [...current];

  const filtered = current.filter((entry) => {
    if (normalized.storagePath && entry.storagePath === normalized.storagePath) return false;
    if (entry.url === normalized.url) return false;
    return true;
  });

  return [normalized, ...filtered].slice(0, Math.max(1, maxItems));
}

export function removeRecentFirebaseImage(
  current: readonly RecentFirebaseImageItem[],
  target: { url?: string; storagePath?: string }
): RecentFirebaseImageItem[] {
  const cleanUrl = typeof target.url === 'string' ? target.url.trim() : '';
  const cleanPath = typeof target.storagePath === 'string' ? target.storagePath.trim() : '';
  if (!cleanUrl && !cleanPath) return [...current];

  return current.filter((entry) => {
    if (cleanPath && entry.storagePath === cleanPath) return false;
    if (cleanUrl && entry.url === cleanUrl) return false;
    return true;
  });
}

export function collectRecentFirebaseImages(
  products: ReadonlyArray<Partial<Product>>,
  storedUploads: readonly RecentFirebaseImageItem[] = [],
  maxItems: number = MAX_RECENT_FIREBASE_IMAGES
): RecentFirebaseImageItem[] {
  const byKey = new Map<string, RecentFirebaseImageItem>();

  const upsert = (item: RecentFirebaseImageItem) => {
    // Match by storagePath OR url to avoid duplicate cards when download token differs
    let existingKey: string | null = null;
    const directKey = getDedupeKey(item);
    if (byKey.has(directKey)) {
      existingKey = directKey;
    } else {
      for (const [k, existing] of byKey.entries()) {
        if (
          existing.url === item.url ||
          (item.storagePath && existing.storagePath === item.storagePath)
        ) {
          existingKey = k;
          break;
        }
      }
    }

    if (existingKey) {
      const merged = mergeItemRecords(byKey.get(existingKey)!, item);
      byKey.delete(existingKey);
      byKey.set(getDedupeKey(merged), merged);
    } else {
      byKey.set(directKey, item);
    }
  };

  for (const stored of storedUploads) {
    const normalized = normalizeItem(stored);
    if (normalized) upsert(normalized);
  }

  for (const product of products || []) {
    if (!product || typeof product !== 'object') continue;
    const productName =
      typeof product.name === 'string' && product.name.trim()
        ? product.name.trim()
        : undefined;
    const productId =
      typeof product.id === 'string' && product.id.trim()
        ? product.id.trim()
        : undefined;
    const maybeUpdatedAt = (product as Partial<Product> & { updatedAt?: unknown }).updatedAt;
    const productUpdatedAt =
      typeof maybeUpdatedAt === 'string' && Number.isFinite(Date.parse(maybeUpdatedAt))
        ? new Date(Date.parse(maybeUpdatedAt)).toISOString()
        : typeof product.createdAt === 'string' && Number.isFinite(Date.parse(product.createdAt))
        ? new Date(Date.parse(product.createdAt)).toISOString()
        : undefined;

    if (Array.isArray(product.mediaFiles)) {
      for (const media of product.mediaFiles) {
        if (!media || typeof media !== 'object') continue;
        if (media.source !== 'firebase' && !isFirebaseStorageUrl(media.url || '')) continue;
        const normalized = normalizeItem(
          {
            url: media.url,
            storagePath: media.storagePath,
            fileName: media.fileName,
            sizeBytes: media.sizeBytes,
            contentType: media.contentType,
            uploadedAt: media.uploadedAt || productUpdatedAt,
            productId,
            productName,
          },
          productUpdatedAt
        );
        if (normalized) upsert(normalized);
      }
    }

    if (Array.isArray(product.images)) {
      for (const rawUrl of product.images) {
        if (typeof rawUrl !== 'string' || !isFirebaseStorageUrl(rawUrl)) continue;
        const normalized = normalizeItem(
          {
            url: rawUrl,
            uploadedAt: productUpdatedAt,
            productId,
            productName,
          },
          productUpdatedAt
        );
        if (normalized) upsert(normalized);
      }
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => getItemTimestamp(b) - getItemTimestamp(a))
    .slice(0, Math.max(1, maxItems));
}

export function filterRecentFirebaseImages(
  items: readonly RecentFirebaseImageItem[],
  query: string
): RecentFirebaseImageItem[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return [...items];
  return items.filter((item) => {
    const fileMatch = item.fileName.toLowerCase().includes(q);
    const productMatch = (item.productName || '').toLowerCase().includes(q);
    const pathMatch = item.storagePath.toLowerCase().includes(q);
    return fileMatch || productMatch || pathMatch;
  });
}

export function formatRelativeUploadTime(
  isoDate: string,
  lang: 'en' | 'ar',
  nowMs: number = Date.now()
): string {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts) || ts <= 0) {
    return lang === 'ar' ? 'غير محدد' : 'Recently';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) {
    return lang === 'ar' ? 'الآن' : 'Just now';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return lang === 'ar' ? `منذ ${diffMin} د` : `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return lang === 'ar' ? `منذ ${diffHr} س` : `${diffHr}h ago`;
  }
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) {
    return lang === 'ar' ? `منذ ${diffDays} ي` : `${diffDays}d ago`;
  }
  try {
    return new Date(ts).toLocaleDateString(lang === 'ar' ? 'ar-LB' : 'en-US', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}
