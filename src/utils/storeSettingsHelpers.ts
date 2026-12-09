import { resolveFullResolutionImageUrl } from './imageResolutionHelpers';

export const DEFAULT_STORE_PROFILE_PICTURE = '/on-alaa-store-profile.png';

/**
 * Resolves and migrates legacy store logo URLs to the current local store profile picture
 * while preserving user-uploaded custom images (data/blob URLs or local catalog/public paths)
 * and blocking any external browser/web image URLs.
 */
export function resolveStoreLogoUrl(logoUrl?: string): string {
  const trimmed = typeof logoUrl === 'string' ? logoUrl.trim() : '';
  if (!trimmed) {
    return DEFAULT_STORE_PROFILE_PICTURE;
  }

  if (
    trimmed.includes('m-arnaout-cell-logo') ||
    trimmed === '/on-alaa-logo.svg' ||
    trimmed.endsWith('/on-alaa-logo.svg') ||
    trimmed === '/logo.jpg' ||
    trimmed.endsWith('/logo.jpg')
  ) {
    return DEFAULT_STORE_PROFILE_PICTURE;
  }

  return resolveFullResolutionImageUrl(trimmed) || DEFAULT_STORE_PROFILE_PICTURE;
}
