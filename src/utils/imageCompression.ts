import { FOUR_K_MAX_WIDTH, preserveDimensionsUpToFourK } from './imageResolutionHelpers';
import {
  GALLERY_IMAGE_INITIAL_QUALITY,
  GALLERY_IMAGE_MAX_DIMENSION,
  GALLERY_IMAGE_TARGET_MAX_BYTES,
  buildCompressionDimensionSteps,
  buildCompressionQualitySteps,
  computeCompressionSavingsPercent,
  computeResizedDimensions,
  estimateDataUrlBinaryBytes,
  isSvgImage,
  replaceFileExtensionForMime,
  shouldCompressGalleryImage,
} from './imageCompressionHelpers';

export interface ImageCompressionOptions {
  maxDimension?: number;
  maxDataUrlLength?: number;
  initialQuality?: number;
  preferPng?: boolean;
  preserveOriginal?: boolean;
}

export interface ProductImageCompressionOptions {
  maxDimension?: number;
  targetMaxBytes?: number;
  maxDataUrlLength?: number;
  initialQuality?: number;
  preferWebp?: boolean;
}

export interface PreparedProductImageResult {
  file: File;
  dataUrl?: string;
  wasOptimized: boolean;
  originalBytes: number;
  compressedBytes: number;
  originalWidth?: number;
  originalHeight?: number;
  width?: number;
  height?: number;
  contentType: string;
  savingsPercent: number;
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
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

function readRawDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image file'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode uploaded image'));
    img.src = src;
  });
}

/**
 * Reads uploaded images at full original resolution (preserving up to 4K 3840x2160
 * without downscaling or lossy compression by default). Explicit callers that opt out
 * of preserveOriginal retain up to 4K dimensions at high quality.
 */
export async function optimizeUploadedImage(
  file: File,
  options?: ImageCompressionOptions
): Promise<string> {
  const rawDataUrl = await readRawDataUrl(file);
  const maxDataUrlLength = options?.maxDataUrlLength ?? 2_000_000;
  const preserveOriginal = options?.preserveOriginal ?? (options?.maxDataUrlLength ? false : true);

  // Preserve SVGs and explicitly preserved raw uploads untouched
  if (
    preserveOriginal ||
    isSvgImage(file.type, file.name) ||
    typeof document === 'undefined'
  ) {
    return rawDataUrl;
  }

  const initialMaxDim = options?.maxDimension ?? FOUR_K_MAX_WIDTH;
  const initialQuality = options?.initialQuality ?? 0.86;

  try {
    const img = await loadImage(rawDataUrl);
    const naturalW = img.width || initialMaxDim;
    const naturalH = img.height || initialMaxDim;

    // Fast path: already fits requested dimension ceiling AND byte budget
    if (naturalW <= initialMaxDim && naturalH <= initialMaxDim && rawDataUrl.length <= maxDataUrlLength) {
      return rawDataUrl;
    }

    const mime =
      options?.preferPng
        ? 'image/png'
        : file.type === 'image/png' && rawDataUrl.length <= maxDataUrlLength
        ? 'image/png'
        : 'image/jpeg';

    const dimensionSteps = [
      initialMaxDim,
      Math.min(initialMaxDim, 1280),
      Math.min(initialMaxDim, 960),
      Math.min(initialMaxDim, 720),
    ].filter((dim, idx, arr) => dim > 0 && arr.indexOf(dim) === idx);

    const qualitySteps = mime === 'image/png' ? [1.0] : [initialQuality, 0.78, 0.66, 0.54, 0.42];

    let bestCandidate = rawDataUrl;

    for (const dimLimit of dimensionSteps) {
      const { width: targetWidth, height: targetHeight } = preserveDimensionsUpToFourK(
        naturalW,
        naturalH,
        dimLimit,
        dimLimit
      );

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const ctx = canvas.getContext('2d');
      if (!ctx) return bestCandidate;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
      } else {
        ctx.clearRect(0, 0, targetWidth, targetHeight);
      }
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      for (const q of qualitySteps) {
        const encoded =
          mime === 'image/png'
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL(mime, q);

        if (encoded.length < bestCandidate.length) {
          bestCandidate = encoded;
        }
        if (encoded.length <= maxDataUrlLength) {
          return encoded;
        }
      }
    }

    // Final WebP fallback if JPEG still exceeded maxDataUrlLength
    const { width: finalW, height: finalH } = preserveDimensionsUpToFourK(naturalW, naturalH, 720, 720);
    const fallbackCanvas = document.createElement('canvas');
    fallbackCanvas.width = finalW;
    fallbackCanvas.height = finalH;
    const fCtx = fallbackCanvas.getContext('2d');
    if (fCtx) {
      fCtx.drawImage(img, 0, 0, finalW, finalH);
      const webpCandidate = fallbackCanvas.toDataURL('image/webp', 0.55);
      if (webpCandidate.length < bestCandidate.length) {
        bestCandidate = webpCandidate;
      }
    }

    return bestCandidate;
  } catch {
    return rawDataUrl;
  }
}

/**
 * Automatically resizes and compresses product gallery photos client-side before
 * staging/uploading so multi-image saves stay comfortably below Vercel's 4.5 MB
 * serverless body limit and Firestore's 1 MiB document limit.
 */
export async function compressAndResizeProductImage(
  file: File,
  options?: ProductImageCompressionOptions
): Promise<PreparedProductImageResult> {
  const originalBytes = file.size;
  const fallbackMime = file.type || 'image/jpeg';

  if (isSvgImage(file.type, file.name) || typeof document === 'undefined') {
    return {
      file,
      wasOptimized: false,
      originalBytes,
      compressedBytes: originalBytes,
      contentType: fallbackMime,
      savingsPercent: 0,
    };
  }

  const maxDimension = options?.maxDimension ?? GALLERY_IMAGE_MAX_DIMENSION;
  const targetMaxBytes =
    options?.maxDataUrlLength !== undefined
      ? Math.max(16_000, Math.floor((options.maxDataUrlLength * 3) / 4))
      : options?.targetMaxBytes ?? GALLERY_IMAGE_TARGET_MAX_BYTES;
  const maxDataUrlLength = options?.maxDataUrlLength;
  const initialQuality = options?.initialQuality ?? GALLERY_IMAGE_INITIAL_QUALITY;
  const preferWebp = options?.preferWebp !== false;

  try {
    const rawDataUrl = await readRawDataUrl(file);
    const img = await loadImage(rawDataUrl);
    const naturalW = img.naturalWidth || img.width || maxDimension;
    const naturalH = img.naturalHeight || img.height || maxDimension;

    const needsOptimization =
      shouldCompressGalleryImage({
        sizeBytes: originalBytes,
        width: naturalW,
        height: naturalH,
        mimeType: file.type,
        fileName: file.name,
        maxBytes: targetMaxBytes,
        maxDimension,
      }) || (maxDataUrlLength !== undefined && rawDataUrl.length > maxDataUrlLength);

    if (!needsOptimization) {
      return {
        file,
        dataUrl: maxDataUrlLength !== undefined ? rawDataUrl : undefined,
        wasOptimized: false,
        originalBytes,
        compressedBytes: originalBytes,
        originalWidth: naturalW,
        originalHeight: naturalH,
        width: naturalW,
        height: naturalH,
        contentType: fallbackMime,
        savingsPercent: 0,
      };
    }

    const dimensionSteps = buildCompressionDimensionSteps(maxDimension);
    const preferredMimes = preferWebp
      ? (['image/webp', 'image/jpeg'] as const)
      : (['image/jpeg', 'image/webp'] as const);

    let bestDataUrl = rawDataUrl;
    let bestBytes = estimateDataUrlBinaryBytes(rawDataUrl) || originalBytes;
    let bestMime = fallbackMime;
    let bestW = naturalW;
    let bestH = naturalH;

    for (const dimLimit of dimensionSteps) {
      const target = computeResizedDimensions(naturalW, naturalH, dimLimit);
      const canvas = document.createElement('canvas');
      canvas.width = target.width;
      canvas.height = target.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      for (const mime of preferredMimes) {
        if (mime === 'image/jpeg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, target.width, target.height);
        } else {
          ctx.clearRect(0, 0, target.width, target.height);
        }
        ctx.drawImage(img, 0, 0, target.width, target.height);

        const qualitySteps = buildCompressionQualitySteps(initialQuality, mime);
        for (const q of qualitySteps) {
          const encoded = canvas.toDataURL(mime, q);
          // Skip encoder formats unsupported by the browser (e.g., WebP falling back silently to PNG)
          const actualMimeMatch = encoded.match(/^data:([^;]+);base64,/);
          const actualMime = actualMimeMatch?.[1]?.toLowerCase() || '';
          if (actualMime !== mime) {
            break;
          }

          const encodedBytes = estimateDataUrlBinaryBytes(encoded);
          if (
            encodedBytes > 0 &&
            (encodedBytes < bestBytes ||
              ((bestW > maxDimension || bestH > maxDimension) &&
                target.width <= maxDimension &&
                target.height <= maxDimension))
          ) {
            bestDataUrl = encoded;
            bestBytes = encodedBytes;
            bestMime = mime;
            bestW = target.width;
            bestH = target.height;
          }

          const fitsBytes = encodedBytes <= targetMaxBytes;
          const fitsDataUrl =
            maxDataUrlLength === undefined || encoded.length <= maxDataUrlLength;
          if (fitsBytes && fitsDataUrl) {
            const blob = dataUrlToBlob(encoded);
            if (blob && blob.size > 0) {
              const outName = replaceFileExtensionForMime(file.name || 'product-image', mime);
              const outFile = new File([blob], outName, {
                type: mime,
                lastModified: Date.now(),
              });
              const resized = target.width < naturalW || target.height < naturalH;
              const smaller = outFile.size < originalBytes;
              if (!smaller && !resized && (maxDataUrlLength === undefined || rawDataUrl.length <= maxDataUrlLength)) {
                return {
                  file,
                  dataUrl: maxDataUrlLength !== undefined ? rawDataUrl : undefined,
                  wasOptimized: false,
                  originalBytes,
                  compressedBytes: originalBytes,
                  originalWidth: naturalW,
                  originalHeight: naturalH,
                  width: naturalW,
                  height: naturalH,
                  contentType: fallbackMime,
                  savingsPercent: 0,
                };
              }
              return {
                file: outFile,
                dataUrl: encoded,
                wasOptimized: true,
                originalBytes,
                compressedBytes: outFile.size,
                originalWidth: naturalW,
                originalHeight: naturalH,
                width: target.width,
                height: target.height,
                contentType: mime,
                savingsPercent: computeCompressionSavingsPercent(originalBytes, outFile.size),
              };
            }
          }
        }
      }
    }

    // Use smallest candidate found even if source photo was unusually complex
    if (bestDataUrl !== rawDataUrl) {
      const blob = dataUrlToBlob(bestDataUrl);
      if (blob && blob.size > 0) {
        const outName = replaceFileExtensionForMime(file.name || 'product-image', bestMime);
        const outFile = new File([blob], outName, {
          type: bestMime,
          lastModified: Date.now(),
        });
        return {
          file: outFile,
          dataUrl: bestDataUrl,
          wasOptimized: true,
          originalBytes,
          compressedBytes: outFile.size,
          originalWidth: naturalW,
          originalHeight: naturalH,
          width: bestW,
          height: bestH,
          contentType: bestMime,
          savingsPercent: computeCompressionSavingsPercent(originalBytes, outFile.size),
        };
      }
    }

    return {
      file,
      dataUrl: maxDataUrlLength !== undefined ? rawDataUrl : undefined,
      wasOptimized: false,
      originalBytes,
      compressedBytes: originalBytes,
      originalWidth: naturalW,
      originalHeight: naturalH,
      width: naturalW,
      height: naturalH,
      contentType: fallbackMime,
      savingsPercent: 0,
    };
  } catch (err) {
    console.warn('Client-side image compression skipped; using original file:', err);
    return {
      file,
      wasOptimized: false,
      originalBytes,
      compressedBytes: originalBytes,
      contentType: fallbackMime,
      savingsPercent: 0,
    };
  }
}
