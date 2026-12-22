export type MediaLibrarySource = 'media' | 'attachment' | 'firebase' | 'local';
export type MediaLibraryKind = 'image' | 'file';

export interface UploadedMediaLibraryItem {
  fileName: string;
  url: string;
  sizeBytes: number;
  uploadedAtMs: number;
  mimeType: string;
  source?: MediaLibrarySource;
  kind?: MediaLibraryKind;
  displayName?: string;
  storagePath?: string;
}

const IMAGE_EXT_PATTERN = /\.(jpg|jpeg|png|webp|gif|avif)$/i;

/**
 * Returns true when a media library entry represents a renderable image asset
 * suitable for product galleries and color swatch pickers.
 */
export function isMediaLibraryImageItem(
  item: Pick<UploadedMediaLibraryItem, 'kind' | 'mimeType' | 'fileName' | 'url'> | null | undefined
): boolean {
  if (!item) return false;
  if (item.kind === 'image') return true;
  if (item.kind === 'file') return false;
  const mime = (item.mimeType || '').trim().toLowerCase();
  if (mime.startsWith('image/')) return true;
  if (IMAGE_EXT_PATTERN.test(item.fileName || '')) return true;
  const cleanUrl = (item.url || '').split('?')[0].split('#')[0];
  if (IMAGE_EXT_PATTERN.test(cleanUrl)) return true;
  if ((item.url || '').trim().toLowerCase().startsWith('data:image/')) return true;
  return false;
}

/**
 * Produces a concise human-friendly filename label for uploaded media cards,
 * stripping internal `prod-att-<ts>-<hash>-` or `prod-img-<ts>-<hash>-` prefixes.
 */
export function extractMediaDisplayName(
  item: Pick<UploadedMediaLibraryItem, 'fileName' | 'displayName'>
): string {
  const explicit = (item.displayName || '').trim();
  if (explicit) return explicit;
  const raw = (item.fileName || '').trim();
  if (!raw) return 'file';
  const strippedAtt = raw.replace(/^prod-att-\d{10,16}-[a-f0-9]+-/i, '');
  if (strippedAtt && strippedAtt !== raw) {
    return strippedAtt;
  }
  return raw;
}

/**
 * Merges multiple media library item arrays, deduplicating by canonical URL
 * (preferring later arrays on collision when richer metadata is provided)
 * and sorting newest-first by `uploadedAtMs`.
 */
export function mergeMediaLibraryItems(
  ...lists: ReadonlyArray<ReadonlyArray<UploadedMediaLibraryItem>>
): UploadedMediaLibraryItem[] {
  const byUrl = new Map<string, UploadedMediaLibraryItem>();

  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      if (!raw || typeof raw.url !== 'string') continue;
      const url = raw.url.trim();
      if (!url) continue;

      const prev = byUrl.get(url);
      if (!prev) {
        byUrl.set(url, { ...raw, url });
        continue;
      }

      byUrl.set(url, {
        ...prev,
        ...raw,
        url,
        fileName: raw.fileName || prev.fileName,
        sizeBytes: raw.sizeBytes > 0 ? raw.sizeBytes : prev.sizeBytes,
        uploadedAtMs: Math.max(raw.uploadedAtMs || 0, prev.uploadedAtMs || 0),
        mimeType: raw.mimeType || prev.mimeType,
        displayName: raw.displayName || prev.displayName,
        storagePath: raw.storagePath || prev.storagePath,
        source: raw.source || prev.source,
        kind: raw.kind || prev.kind,
      });
    }
  }

  return Array.from(byUrl.values()).sort((a, b) => {
    const diff = (b.uploadedAtMs || 0) - (a.uploadedAtMs || 0);
    if (diff !== 0) return diff;
    return (a.fileName || '').localeCompare(b.fileName || '');
  });
}

/**
 * Adds or updates a single uploaded item at the front of the library list,
 * deduplicated by URL and sorted newest-first.
 */
export function upsertMediaLibraryItem(
  existing: ReadonlyArray<UploadedMediaLibraryItem>,
  item: UploadedMediaLibraryItem
): UploadedMediaLibraryItem[] {
  return mergeMediaLibraryItems(existing, [item]);
}
