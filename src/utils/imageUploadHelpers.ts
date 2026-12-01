/**
 * Image upload validation and formatting utilities
 */

export const DEFAULT_MAX_IMAGE_SIZE = 2 * 1024 * 1024; // 2MB
export const PRODUCT_UPLOAD_MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB for real product photography uploads
export const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
const ALLOWED_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

export interface ImageValidationResult {
  valid: boolean;
  error?: string;
}

function hasAllowedImageExtension(fileName?: string): boolean {
  if (!fileName || typeof fileName !== 'string') return false;
  const lower = fileName.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx < 0) return false;
  return ALLOWED_IMAGE_EXTENSIONS.has(lower.slice(dotIdx));
}

/**
 * Validates file size and MIME type (plus extension fallback) for product image uploads.
 */
export function validateImageFile(
  file: { size: number; type: string; name?: string },
  maxSizeBytes: number = DEFAULT_MAX_IMAGE_SIZE
): ImageValidationResult {
  if (!file) {
    return { valid: false, error: 'No file selected.' };
  }

  if (typeof file.size !== 'number' || !Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      error: 'The selected image file appears to be empty. Please choose another image.',
    };
  }

  const maxMb = Math.max(1, Math.round(maxSizeBytes / (1024 * 1024)));

  if (file.size > maxSizeBytes) {
    return {
      valid: false,
      error: `Image size exceeds ${maxMb}MB limit. Please choose a smaller file.`,
    };
  }

  const normalizedType = typeof file.type === 'string' ? file.type.trim().toLowerCase() : '';
  if (normalizedType) {
    if (!ALLOWED_IMAGE_TYPES.includes(normalizedType)) {
      return {
        valid: false,
        error: 'Invalid file format. Please upload PNG, JPEG, or WebP images only.',
      };
    }
  } else if (!hasAllowedImageExtension(file.name)) {
    return {
      valid: false,
      error: 'Invalid file format. Please upload PNG, JPEG, or WebP images only.',
    };
  }

  return { valid: true };
}

/**
 * Formats byte size into human readable string (KB / MB).
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
