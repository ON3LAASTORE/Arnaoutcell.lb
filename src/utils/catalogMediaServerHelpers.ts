import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const CATALOG_MEDIA_MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10MB
export const CATALOG_ATTACHMENT_MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15MB

export interface ParsedImageUpload {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

export interface ValidatedCatalogImage {
  valid: true;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
  buffer: Buffer;
}

export interface InvalidCatalogImage {
  valid: false;
  error: string;
  statusCode: number;
  code?: string;
}

export type CatalogImageValidationResult = ValidatedCatalogImage | InvalidCatalogImage;

export interface ValidatedCatalogAttachment {
  valid: true;
  mimeType: string;
  extension: string;
  originalFileName: string;
  buffer: Buffer;
}

export interface InvalidCatalogAttachment {
  valid: false;
  error: string;
  statusCode: number;
  code: string;
}

export type CatalogAttachmentValidationResult =
  | ValidatedCatalogAttachment
  | InvalidCatalogAttachment;

const CONTENT_TYPE_TO_MIME: Record<string, 'image/jpeg' | 'image/png' | 'image/webp'> = {
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'image/png': 'image/png',
  'image/webp': 'image/webp',
};

/**
 * Inspects leading binary magic bytes to determine real image format safely.
 */
export function detectImageMimeFromMagicBytes(
  buffer: Buffer
): { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; extension: 'jpg' | 'png' | 'webp' } | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: 'png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  }

  // WebP: "RIFF" + 4 bytes + "WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: 'webp' };
  }

  return null;
}

/**
 * Validates binary image payload size, claimed MIME (if present), and magic-byte signature.
 */
export function validateUploadedImageBuffer(
  buffer: Buffer,
  claimedMimeType?: string,
  maxBytes: number = CATALOG_MEDIA_MAX_UPLOAD_BYTES
): CatalogImageValidationResult {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return {
      valid: false,
      statusCode: 400,
      error: 'Uploaded image file is empty. Please choose a valid JPG, PNG, or WebP image.',
    };
  }

  if (buffer.length > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      valid: false,
      statusCode: 413,
      error: `Image size exceeds the ${maxMb}MB upload limit. Please select a smaller file.`,
    };
  }

  if (claimedMimeType && claimedMimeType !== 'application/octet-stream') {
    const normalizedClaimed = claimedMimeType.split(';')[0].trim().toLowerCase();
    if (normalizedClaimed && !CONTENT_TYPE_TO_MIME[normalizedClaimed]) {
      return {
        valid: false,
        statusCode: 400,
        error: 'Invalid image format. Please upload JPG, PNG, or WebP images only.',
      };
    }
  }

  const detected = detectImageMimeFromMagicBytes(buffer);
  if (!detected) {
    return {
      valid: false,
      statusCode: 400,
      error: 'Unsupported or corrupted image file. Please upload a valid JPG, PNG, or WebP image.',
    };
  }

  return {
    valid: true,
    mimeType: detected.mimeType,
    extension: detected.extension,
    buffer,
  };
}

/**
 * Parses any single-file `multipart/form-data` binary payload cleanly using Buffer boundaries
 * so binary bytes (images, PDFs, DOCXs, ZIPs) remain bit-exact without UTF-8 corruption.
 */
export function parseMultipartFileUpload(
  bodyBuffer: Buffer,
  contentTypeHeader: string | undefined,
  defaultFileName: string = 'uploaded-file.bin'
): ParsedImageUpload | null {
  if (!Buffer.isBuffer(bodyBuffer) || bodyBuffer.length === 0 || !contentTypeHeader) {
    return null;
  }

  const boundaryMatch = contentTypeHeader.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  const rawBoundary = (boundaryMatch?.[1] || boundaryMatch?.[2] || '').trim();
  if (!rawBoundary) {
    return null;
  }

  const boundaryMarker = Buffer.from(`--${rawBoundary}`, 'latin1');
  const crlfCrlf = Buffer.from('\r\n\r\n', 'latin1');

  let searchOffset = 0;
  while (searchOffset < bodyBuffer.length) {
    const partStart = bodyBuffer.indexOf(boundaryMarker, searchOffset);
    if (partStart < 0) break;

    const afterBoundaryIdx = partStart + boundaryMarker.length;
    // Final boundary "--"
    if (
      bodyBuffer[afterBoundaryIdx] === 0x2d &&
      bodyBuffer[afterBoundaryIdx + 1] === 0x2d
    ) {
      break;
    }

    const headerStart =
      bodyBuffer[afterBoundaryIdx] === 0x0d && bodyBuffer[afterBoundaryIdx + 1] === 0x0a
        ? afterBoundaryIdx + 2
        : afterBoundaryIdx;

    const headerEnd = bodyBuffer.indexOf(crlfCrlf, headerStart);
    if (headerEnd < 0) break;

    const headersText = bodyBuffer.subarray(headerStart, headerEnd).toString('utf8');
    const dataStart = headerEnd + crlfCrlf.length;
    const nextBoundaryIdx = bodyBuffer.indexOf(boundaryMarker, dataStart);
    if (nextBoundaryIdx < 0) break;

    // Strip trailing CRLF before next boundary
    let dataEnd = nextBoundaryIdx;
    if (dataEnd >= 2 && bodyBuffer[dataEnd - 2] === 0x0d && bodyBuffer[dataEnd - 1] === 0x0a) {
      dataEnd -= 2;
    }

    const dispMatch = headersText.match(/content-disposition:\s*[^\r\n]+/i);
    const filenameMatch = dispMatch?.[0].match(/filename\*?=(?:UTF-8''|"([^"]*)"|([^;\r\n\s]+))/i);
    if (filenameMatch) {
      const mimeMatch = headersText.match(/content-type:\s*([^\r\n;]+)/i);
      const rawEncodedName = filenameMatch[1] ?? filenameMatch[2] ?? defaultFileName;
      let decodedName = rawEncodedName;
      try {
        decodedName = decodeURIComponent(rawEncodedName);
      } catch {
        decodedName = rawEncodedName;
      }
      const rawName = path.basename(decodedName || defaultFileName);
      return {
        fileName: rawName || defaultFileName,
        mimeType: (mimeMatch?.[1] || 'application/octet-stream').trim().toLowerCase(),
        buffer: bodyBuffer.subarray(dataStart, dataEnd),
      };
    }

    searchOffset = nextBoundaryIdx;
  }

  return null;
}

/**
 * Parses a single-file `multipart/form-data` binary image payload cleanly using Buffer boundaries.
 */
export function parseMultipartImageUpload(
  bodyBuffer: Buffer,
  contentTypeHeader: string | undefined
): ParsedImageUpload | null {
  return parseMultipartFileUpload(bodyBuffer, contentTypeHeader, 'product-image.jpg');
}

/**
 * Decodes a Base64 image data URL (`data:image/(png|jpeg|jpg|webp);base64,...`) into a Buffer.
 */
export function parseDataUrlImageUpload(
  dataUrl: string,
  fileName: string = 'product-image'
): ParsedImageUpload | null {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.trim().match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;

  const mimeType = CONTENT_TYPE_TO_MIME[match[1].toLowerCase()];
  if (!mimeType) return null;

  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  return {
    fileName: path.basename(fileName || 'product-image'),
    mimeType,
    buffer,
  };
}

const ATTACHMENT_EXT_TO_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.zip': 'application/zip',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

/**
 * Decodes a Base64 data URL (`data:<mime>;base64,...`) for product attachments.
 */
export function parseDataUrlAttachmentUpload(
  dataUrl: string,
  fileName: string = 'attachment.pdf'
): ParsedImageUpload | null {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.trim().match(/^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;

  const mimeType = match[1].trim().toLowerCase();
  const cleanPayload = match[2].replace(/\s+/g, '');
  if (!cleanPayload) return null;

  const buffer = Buffer.from(cleanPayload, 'base64');
  return {
    fileName: path.basename(fileName || 'attachment.pdf'),
    mimeType,
    buffer,
  };
}

/**
 * Validates product attachment payloads (PDF, DOC, DOCX, XLS, XLSX, TXT, CSV, ZIP, JSON, JPG, PNG, WebP)
 * against max size, allowed extension, and binary signature checks where applicable.
 */
export function validateUploadedAttachmentBuffer(
  buffer: Buffer,
  fileName: string,
  claimedMimeType?: string,
  maxBytes: number = CATALOG_ATTACHMENT_MAX_UPLOAD_BYTES
): CatalogAttachmentValidationResult {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return {
      valid: false,
      statusCode: 400,
      code: 'ATTACHMENT_EMPTY',
      error: 'Uploaded attachment file is empty. Please choose a valid document or image.',
    };
  }

  if (buffer.length > maxBytes) {
    const maxMb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
    return {
      valid: false,
      statusCode: 413,
      code: 'ATTACHMENT_TOO_LARGE',
      error: `Attachment exceeds maximum size limit of ${maxMb} MB.`,
    };
  }

  const cleanName = path.basename((fileName || '').trim() || 'attachment.pdf');
  const rawExt = path.extname(cleanName).toLowerCase();
  const canonicalMime = ATTACHMENT_EXT_TO_MIME[rawExt];
  if (!rawExt || !canonicalMime) {
    return {
      valid: false,
      statusCode: 400,
      code: 'ATTACHMENT_UNSUPPORTED_TYPE',
      error:
        'Unsupported attachment format. Allowed formats: PDF, DOC, DOCX, XLS, XLSX, TXT, CSV, ZIP, JSON, JPG, PNG, WebP.',
    };
  }

  if (rawExt === '.pdf') {
    const header = buffer.subarray(0, 8).toString('ascii');
    if (!header.includes('%PDF-')) {
      return {
        valid: false,
        statusCode: 400,
        code: 'ATTACHMENT_INVALID_PDF',
        error: 'Uploaded PDF file does not match a valid PDF document signature.',
      };
    }
  } else if (rawExt === '.jpg' || rawExt === '.jpeg' || rawExt === '.png' || rawExt === '.webp') {
    const detected = detectImageMimeFromMagicBytes(buffer);
    if (!detected) {
      return {
        valid: false,
        statusCode: 400,
        code: 'ATTACHMENT_INVALID_IMAGE',
        error: 'Unsupported or corrupted image attachment. Please upload a valid JPG, PNG, or WebP file.',
      };
    }
  } else if (rawExt === '.zip' || rawExt === '.docx' || rawExt === '.xlsx') {
    const isZipMagic =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      ((buffer[2] === 0x03 && buffer[3] === 0x04) || (buffer[2] === 0x05 && buffer[3] === 0x06));
    if (!isZipMagic) {
      return {
        valid: false,
        statusCode: 400,
        code: 'ATTACHMENT_INVALID_ARCHIVE',
        error: `Uploaded ${rawExt.toUpperCase()} file has an invalid archive header.`,
      };
    }
  } else if (rawExt === '.txt' || rawExt === '.csv' || rawExt === '.json') {
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    if (sample.includes(0x00)) {
      return {
        valid: false,
        statusCode: 400,
        code: 'ATTACHMENT_INVALID_TEXT',
        error: `Uploaded ${rawExt.toUpperCase()} file contains invalid binary data.`,
      };
    }
  }

  const normalizedClaimed = typeof claimedMimeType === 'string'
    ? claimedMimeType.split(';')[0].trim().toLowerCase()
    : '';
  const finalMimeType =
    normalizedClaimed && normalizedClaimed !== 'application/octet-stream'
      ? normalizedClaimed
      : canonicalMime.split(';')[0].trim();

  return {
    valid: true,
    mimeType: finalMimeType,
    extension: rawExt.slice(1),
    originalFileName: cleanName,
    buffer,
  };
}

/**
 * Persists a validated image buffer inside `mediaDir` with a safe generated filename
 * and returns its public `/api/catalog/media/...` route URL and relative storagePath.
 */
export function persistCatalogMediaFile(
  mediaDir: string,
  validated: ValidatedCatalogImage
): { fileName: string; filePath: string; publicUrl: string; storagePath: string } {
  fs.mkdirSync(mediaDir, { recursive: true });
  const randomSuffix = crypto.randomBytes(6).toString('hex');
  const fileName = `prod-img-${Date.now()}-${randomSuffix}.${validated.extension}`;
  const filePath = path.join(mediaDir, fileName);
  fs.writeFileSync(filePath, validated.buffer);

  return {
    fileName,
    filePath,
    publicUrl: `/api/catalog/media/${fileName}`,
    storagePath: `media/${fileName}`,
  };
}

/**
 * Persists a validated attachment buffer inside `attachmentsDir` with a safe generated filename
 * and returns its `/api/catalog/attachments/...` URL and relative `attachments/...` storagePath.
 */
export function persistCatalogAttachmentFile(
  attachmentsDir: string,
  validated: ValidatedCatalogAttachment
): { fileName: string; filePath: string; publicUrl: string; storagePath: string } {
  fs.mkdirSync(attachmentsDir, { recursive: true });
  const randomSuffix = crypto.randomBytes(6).toString('hex');
  const rawStem = path.basename(
    validated.originalFileName,
    path.extname(validated.originalFileName)
  );
  const safeStem = rawStem
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const fileName = `prod-att-${Date.now()}-${randomSuffix}-${safeStem || 'file'}.${validated.extension}`;
  const filePath = path.join(attachmentsDir, fileName);
  fs.writeFileSync(filePath, validated.buffer);

  return {
    fileName,
    filePath,
    publicUrl: `/api/catalog/attachments/${fileName}`,
    storagePath: `attachments/${fileName}`,
  };
}

/**
 * Safely resolves a requested attachment filename inside `attachmentsDir`, blocking traversal.
 */
export function resolveSafeCatalogAttachmentPath(
  attachmentsDir: string,
  requestedFileName: string
): { filePath: string; mimeType: string; downloadName: string } | null {
  if (typeof requestedFileName !== 'string') return null;
  const raw = requestedFileName.trim();
  if (!raw || raw.includes('/') || raw.includes('\\') || raw.includes('..')) {
    return null;
  }
  const clean = path.basename(raw);
  if (!/^[a-zA-Z0-9._-]+$/.test(clean)) {
    return null;
  }

  const ext = path.extname(clean).toLowerCase();
  const mimeType = ATTACHMENT_EXT_TO_MIME[ext];
  if (!mimeType) {
    return null;
  }

  const resolvedDir = path.resolve(attachmentsDir);
  const resolvedTarget = path.resolve(resolvedDir, clean);
  if (!resolvedTarget.startsWith(resolvedDir + path.sep)) {
    return null;
  }

  return {
    filePath: resolvedTarget,
    mimeType,
    downloadName: clean,
  };
}

/**
 * Safely resolves a requested media filename inside `mediaDir`, blocking traversal.
 */
export function resolveSafeCatalogMediaPath(
  mediaDir: string,
  requestedFileName: string
): { filePath: string; mimeType: string } | null {
  if (typeof requestedFileName !== 'string') return null;
  const raw = requestedFileName.trim();
  if (!raw || raw.includes('/') || raw.includes('\\') || raw.includes('..')) {
    return null;
  }
  const clean = path.basename(raw);
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(clean)) {
    return null;
  }

  const ext = path.extname(clean).toLowerCase();
  const mimeType =
    ext === '.png'
      ? 'image/png'
      : ext === '.webp'
      ? 'image/webp'
      : 'image/jpeg';

  const resolvedDir = path.resolve(mediaDir);
  const resolvedTarget = path.resolve(resolvedDir, clean);
  if (!resolvedTarget.startsWith(resolvedDir + path.sep)) {
    return null;
  }

  return { filePath: resolvedTarget, mimeType };
}

export const LEGACY_CATALOG_MEDIA_FILE_ALIASES: Record<string, string> = {
  'prod-img-1795961016432-c30e08d82b6f.webp': 'prod-img-1796038084421-3d7aab380708.jpg',
  'prod-img-1796314744503-483d7a5c7c64.jpg': 'prod-img-1796569703502-a29177000f73.jpg',
};

/**
 * Resolves an existing file in `mediaDir`, falling back cleanly to `LEGACY_CATALOG_MEDIA_FILE_ALIASES`
 * when a legacy filename was orphaned on disk but its valid replacement exists.
 */
export function resolveExistingCatalogMediaPath(
  mediaDir: string,
  requestedFileName: string
): { filePath: string; mimeType: string; recoveredFromAlias?: boolean } | null {
  const direct = resolveSafeCatalogMediaPath(mediaDir, requestedFileName);
  if (!direct) return null;
  if (fs.existsSync(direct.filePath)) {
    return direct;
  }

  const cleanLower = path.basename(requestedFileName.trim()).toLowerCase();
  const aliasFileName = LEGACY_CATALOG_MEDIA_FILE_ALIASES[cleanLower];
  if (!aliasFileName) {
    return null;
  }

  const aliasResolved = resolveSafeCatalogMediaPath(mediaDir, aliasFileName);
  if (!aliasResolved || !fs.existsSync(aliasResolved.filePath)) {
    return null;
  }

  return {
    filePath: aliasResolved.filePath,
    mimeType: aliasResolved.mimeType,
    recoveredFromAlias: true,
  };
}

/**
 * Explicitly known legacy catalog media filenames that are missing from disk
 * and have no confirmed replacement photo. Mapped to a brand-neutral square
 * icon in `public/` so browsers never log 404 console errors or display a
 * wrong product photo. Unknown/traversal filenames continue to return null (404).
 */
export const LEGACY_CATALOG_MEDIA_PUBLIC_FALLBACKS: Record<
  string,
  { fileName: string; mimeType: string }
> = {
  'prod-img-1797777155127-7193a84f354d.webp': {
    fileName: 'icon-512.png',
    mimeType: 'image/png',
  },
};

export function resolveLegacyCatalogMediaPublicFallbackPath(
  publicDir: string,
  requestedFileName: string
): { filePath: string; mimeType: string; recoveredFromPublicFallback: true } | null {
  if (typeof requestedFileName !== 'string' || !requestedFileName.trim()) {
    return null;
  }
  const clean = path.basename(requestedFileName.trim());
  if (
    clean !== requestedFileName.trim() ||
    clean.includes('..') ||
    clean.includes('/') ||
    clean.includes('\\')
  ) {
    return null;
  }
  const fallback = LEGACY_CATALOG_MEDIA_PUBLIC_FALLBACKS[clean.toLowerCase()];
  if (!fallback) {
    return null;
  }
  const resolvedPublicDir = path.resolve(publicDir);
  const resolvedTarget = path.resolve(resolvedPublicDir, fallback.fileName);
  if (
    !resolvedTarget.startsWith(resolvedPublicDir + path.sep) ||
    !fs.existsSync(resolvedTarget)
  ) {
    return null;
  }
  return {
    filePath: resolvedTarget,
    mimeType: fallback.mimeType,
    recoveredFromPublicFallback: true,
  };
}

export interface ProductMediaRecoveryCandidate {
  id?: string;
  images?: unknown;
  colorImages?: unknown;
  colors?: unknown;
  variants?: unknown;
}

/**
 * Decodes, validates, deduplicates (by SHA-256 content hash), and persists a single
 * `data:image/*;base64,...` string to `mediaDir`, returning its `/api/catalog/media/...` URL.
 */
export function persistDataUrlToCatalogMedia(
  mediaDir: string,
  dataUrl: string,
  dedupeCache?: Map<string, string>
): string | null {
  if (typeof dataUrl !== 'string' || !dataUrl.trim().startsWith('data:image/')) {
    return null;
  }

  const parsed = parseDataUrlImageUpload(dataUrl);
  if (!parsed) {
    return null;
  }

  const validated = validateUploadedImageBuffer(
    parsed.buffer,
    parsed.mimeType,
    CATALOG_MEDIA_MAX_UPLOAD_BYTES
  );
  if (!validated.valid) {
    return null;
  }

  const contentHash = crypto.createHash('sha256').update(validated.buffer).digest('hex');
  if (dedupeCache?.has(contentHash)) {
    return dedupeCache.get(contentHash)!;
  }

  const persisted = persistCatalogMediaFile(mediaDir, validated);
  dedupeCache?.set(contentHash, persisted.publicUrl);
  return persisted.publicUrl;
}

/**
 * Promotes any inline `data:image/*` blobs inside a single product record's `images`,
 * `colorImages`, `colors[].imageUrl`, and `variants[].image` fields onto disk in `mediaDir`,
 * preserving all other product fields, prices, stock, and existing file/HTTP URLs.
 */
export function promoteProductInlineMediaToDisk<T extends ProductMediaRecoveryCandidate>(
  product: T,
  mediaDir: string,
  dedupeCache: Map<string, string> = new Map()
): { product: T; convertedCount: number; failedCount: number } {
  if (!product || typeof product !== 'object') {
    return { product, convertedCount: 0, failedCount: 0 };
  }

  let convertedCount = 0;
  let failedCount = 0;
  let nextProduct: T = product;
  const ensureCloned = () => {
    if (nextProduct === product) {
      nextProduct = { ...product };
    }
    return nextProduct;
  };

  const tryPersistInlineImage = (dataUrl: string, field: string): string | null => {
    try {
      return persistDataUrlToCatalogMedia(mediaDir, dataUrl, dedupeCache);
    } catch (err) {
      failedCount += 1;
      console.warn(
        `[CatalogMedia] Failed to promote inline image for ${product.id || 'unknown'} (${field}):`,
        err instanceof Error ? err.message : String(err)
      );
      return null;
    }
  };

  if (Array.isArray(product.images)) {
    let imagesChanged = false;
    const nextImages = product.images.map((item, idx) => {
      if (typeof item === 'string' && item.trim().startsWith('data:image/')) {
        const publicUrl = tryPersistInlineImage(item, `images[${idx}]`);
        if (publicUrl) {
          convertedCount += 1;
          imagesChanged = true;
          return publicUrl;
        }
      }
      return item;
    });
    if (imagesChanged) {
      ensureCloned().images = nextImages;
    }
  }

  if (
    product.colorImages &&
    typeof product.colorImages === 'object' &&
    !Array.isArray(product.colorImages)
  ) {
    const colorMap = product.colorImages as Record<string, unknown>;
    let mapChanged = false;
    const nextMap: Record<string, unknown> = { ...colorMap };
    for (const [colorKey, rawUrl] of Object.entries(colorMap)) {
      if (typeof rawUrl === 'string' && rawUrl.trim().startsWith('data:image/')) {
        const publicUrl = tryPersistInlineImage(rawUrl, `colorImages.${colorKey}`);
        if (publicUrl) {
          convertedCount += 1;
          mapChanged = true;
          nextMap[colorKey] = publicUrl;
        }
      }
    }
    if (mapChanged) {
      ensureCloned().colorImages = nextMap;
    }
  }

  if (Array.isArray(product.colors)) {
    let colorsChanged = false;
    const nextColors = product.colors.map((entry, idx) => {
      if (
        entry &&
        typeof entry === 'object' &&
        'imageUrl' in entry &&
        typeof (entry as { imageUrl?: unknown }).imageUrl === 'string' &&
        (entry as { imageUrl: string }).imageUrl.trim().startsWith('data:image/')
      ) {
        const publicUrl = tryPersistInlineImage(
          (entry as { imageUrl: string }).imageUrl,
          `colors[${idx}].imageUrl`
        );
        if (publicUrl) {
          convertedCount += 1;
          colorsChanged = true;
          return { ...(entry as Record<string, unknown>), imageUrl: publicUrl };
        }
      }
      return entry;
    });
    if (colorsChanged) {
      ensureCloned().colors = nextColors;
    }
  }

  if (Array.isArray(product.variants)) {
    let variantsChanged = false;
    const nextVariants = product.variants.map((variant, idx) => {
      if (
        variant &&
        typeof variant === 'object' &&
        'image' in variant &&
        typeof (variant as { image?: unknown }).image === 'string' &&
        (variant as { image: string }).image.trim().startsWith('data:image/')
      ) {
        const publicUrl = tryPersistInlineImage(
          (variant as { image: string }).image,
          `variants[${idx}].image`
        );
        if (publicUrl) {
          convertedCount += 1;
          variantsChanged = true;
          return { ...(variant as Record<string, unknown>), image: publicUrl };
        }
      }
      return variant;
    });
    if (variantsChanged) {
      ensureCloned().variants = nextVariants;
    }
  }

  return { product: nextProduct, convertedCount, failedCount };
}

function healCatalogMediaUrlAlias(
  rawUrl: unknown,
  mediaDir: string
): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  const prefix = '/api/catalog/media/';
  if (!trimmed.toLowerCase().startsWith(prefix)) return null;
  const requested = trimmed.slice(prefix.length);
  const direct = resolveSafeCatalogMediaPath(mediaDir, requested);
  if (direct && fs.existsSync(direct.filePath)) return null;

  const aliasFileName = LEGACY_CATALOG_MEDIA_FILE_ALIASES[path.basename(requested).toLowerCase()];
  if (!aliasFileName) return null;
  const aliasResolved = resolveSafeCatalogMediaPath(mediaDir, aliasFileName);
  if (!aliasResolved || !fs.existsSync(aliasResolved.filePath)) return null;
  return `${prefix}${aliasFileName}`;
}

function repairCatalogRecordMissingMediaAliases(
  product: ProductMediaRecoveryCandidate,
  mediaDir: string
): { product: ProductMediaRecoveryCandidate; repairedCount: number } {
  let repairedCount = 0;
  let next = product;
  const clone = () => {
    if (next === product) next = { ...product };
    return next;
  };

  if (Array.isArray(product.images)) {
    let changed = false;
    const updated = product.images.map((item) => {
      const healed = healCatalogMediaUrlAlias(item, mediaDir);
      if (healed) {
        repairedCount += 1;
        changed = true;
        return healed;
      }
      return item;
    });
    if (changed) clone().images = updated;
  }

  if (
    product.colorImages &&
    typeof product.colorImages === 'object' &&
    !Array.isArray(product.colorImages)
  ) {
    const colorMap = product.colorImages as Record<string, unknown>;
    let changed = false;
    const updatedMap: Record<string, unknown> = { ...colorMap };
    for (const [k, v] of Object.entries(colorMap)) {
      const healed = healCatalogMediaUrlAlias(v, mediaDir);
      if (healed) {
        repairedCount += 1;
        changed = true;
        updatedMap[k] = healed;
      }
    }
    if (changed) clone().colorImages = updatedMap;
  }

  if (Array.isArray(product.colors)) {
    let changed = false;
    const updatedColors = product.colors.map((entry) => {
      if (entry && typeof entry === 'object' && 'imageUrl' in entry) {
        const healed = healCatalogMediaUrlAlias(
          (entry as { imageUrl?: unknown }).imageUrl,
          mediaDir
        );
        if (healed) {
          repairedCount += 1;
          changed = true;
          return { ...(entry as Record<string, unknown>), imageUrl: healed };
        }
      }
      return entry;
    });
    if (changed) clone().colors = updatedColors;
  }

  if (Array.isArray(product.variants)) {
    let changed = false;
    const updatedVariants = product.variants.map((variant) => {
      if (variant && typeof variant === 'object' && 'image' in variant) {
        const healed = healCatalogMediaUrlAlias(
          (variant as { image?: unknown }).image,
          mediaDir
        );
        if (healed) {
          repairedCount += 1;
          changed = true;
          return { ...(variant as Record<string, unknown>), image: healed };
        }
      }
      return variant;
    });
    if (changed) clone().variants = updatedVariants;
  }

  return { product: next, repairedCount };
}

/**
 * Scans an in-memory catalog store loaded from `.catalog_products.json` and promotes any
 * inline `data:image/*` strings onto disk inside `mediaDir`, and repairs known orphaned media
 * aliases, leaving existing product IDs, prices, stock counts, timestamps, and valid URLs untouched.
 */
export function recoverCatalogStoreInlineMedia<
  TRecord extends { product: ProductMediaRecoveryCandidate }
>(
  store: { records: TRecord[]; deletedIds?: string[] },
  mediaDir: string
): { recoveredCount: number; updatedProductIds: string[] } {
  if (!store || !Array.isArray(store.records)) {
    return { recoveredCount: 0, updatedProductIds: [] };
  }

  const dedupeCache = new Map<string, string>();
  let recoveredCount = 0;
  const updatedProductIds: string[] = [];

  for (const record of store.records) {
    if (!record || !record.product) continue;
    const { product: promoted, convertedCount } = promoteProductInlineMediaToDisk(
      record.product,
      mediaDir,
      dedupeCache
    );
    const { product: aliasRepaired, repairedCount } = repairCatalogRecordMissingMediaAliases(
      promoted,
      mediaDir
    );
    const totalChanges = convertedCount + repairedCount;
    if (totalChanges > 0) {
      record.product = aliasRepaired;
      recoveredCount += totalChanges;
      if (typeof aliasRepaired.id === 'string' && aliasRepaired.id.trim()) {
        updatedProductIds.push(aliasRepaired.id.trim());
      }
    }
  }

  return { recoveredCount, updatedProductIds };
}

