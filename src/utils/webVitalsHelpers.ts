export const RESPONSIVE_IMAGE_WIDTHS = [320, 640, 1280, 1920, 3840] as const;

export const DEFAULT_RESPONSIVE_SIZES =
  '(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 100vw';

export interface NextGenResponsiveSources {
  isResponsiveSupported: boolean;
  avifSrcSet: string;
  webpSrcSet: string;
  fallbackSrcSet: string;
  sizes: string;
}

export interface ImageSrcSetAttributes {
  avifSrcSet?: string;
  webpSrcSet?: string;
  srcSet?: string;
  sizes?: string;
}

export interface ImageLoadingConfig {
  loading: 'eager' | 'lazy';
  decoding: 'sync' | 'async';
  fetchPriority: 'high' | 'low' | 'auto';
}

export interface ExplicitImageDimensions {
  width: number;
  height: number;
  aspectRatio: string;
}

function isNextGenCdnUrl(_src: string): boolean {
  return false;
}

function buildSizedCdnUrl(baseUrl: string, _width: number, _format?: 'avif' | 'webp'): string {
  return baseUrl;
}

/**
 * Generates next-generation AVIF & WebP <picture> srcSet candidates when explicitly available locally.
 * External third-party image CDNs are disabled so the app only loads bundled/uploaded local assets.
 */
export function buildNextGenResponsiveSources(
  resolvedSrc: string,
  customSizes?: string
): NextGenResponsiveSources {
  const trimmed = typeof resolvedSrc === 'string' ? resolvedSrc.trim() : '';
  const sizes = customSizes?.trim() || DEFAULT_RESPONSIVE_SIZES;

  if (!isNextGenCdnUrl(trimmed)) {
    return {
      isResponsiveSupported: false,
      avifSrcSet: '',
      webpSrcSet: '',
      fallbackSrcSet: '',
      sizes,
    };
  }

  const avifSrcSet = RESPONSIVE_IMAGE_WIDTHS.map(
    (w) => `${buildSizedCdnUrl(trimmed, w, 'avif')} ${w}w`
  ).join(', ');

  const webpSrcSet = RESPONSIVE_IMAGE_WIDTHS.map(
    (w) => `${buildSizedCdnUrl(trimmed, w, 'webp')} ${w}w`
  ).join(', ');

  const fallbackSrcSet = RESPONSIVE_IMAGE_WIDTHS.map(
    (w) => `${buildSizedCdnUrl(trimmed, w)} ${w}w`
  ).join(', ');

  return {
    isResponsiveSupported: true,
    avifSrcSet,
    webpSrcSet,
    fallbackSrcSet,
    sizes,
  };
}

function isSrcSetEligibleUrl(src: string): boolean {
  if (!src) return false;
  const lower = src.toLowerCase();
  if (lower.startsWith('data:') || lower.startsWith('blob:')) {
    return false;
  }
  return src.startsWith('/') && !src.startsWith('//');
}

function sanitizeSrcSetCandidateUrl(src: string): string {
  return src.replace(/,/g, '%2C').replace(/\s+/g, '%20');
}

/**
 * Builds complete responsive srcSet & sizes attributes for any image source.
 * Uses multi-width AVIF/WebP/fallback descriptors for supported CDNs and falls back
 * to a valid width-descriptor srcSet + sizes for local/external product & brand assets
 * (safely skipping inline data: and blob: URIs whose commas break srcset parsing).
 */
export function buildImageSrcSetAttributes(
  resolvedSrc: string,
  customSizes?: string,
  intrinsicWidth = 800
): ImageSrcSetAttributes {
  const trimmed = typeof resolvedSrc === 'string' ? resolvedSrc.trim() : '';
  if (!trimmed) {
    return {};
  }

  const nextGen = buildNextGenResponsiveSources(trimmed, customSizes);
  if (nextGen.isResponsiveSupported) {
    return {
      avifSrcSet: nextGen.avifSrcSet,
      webpSrcSet: nextGen.webpSrcSet,
      srcSet: nextGen.fallbackSrcSet,
      sizes: nextGen.sizes,
    };
  }

  if (!isSrcSetEligibleUrl(trimmed)) {
    return {};
  }

  const safeWidth = Math.max(1, Math.round(intrinsicWidth || 800));
  const safeUrl = sanitizeSrcSetCandidateUrl(trimmed);
  return {
    srcSet: `${safeUrl} ${safeWidth}w`,
    sizes: nextGen.sizes,
  };
}

/**
 * Resolves coherent loading, decoding, and fetchPriority hints without
 * emitting contradictory loading="lazy" + fetchPriority="high" attributes.
 */
export function resolveImageLoadingConfig(
  priority: boolean,
  explicitLoading?: 'eager' | 'lazy',
  explicitDecoding?: 'sync' | 'async' | 'auto',
  explicitFetchPriority?: 'high' | 'low' | 'auto'
): ImageLoadingConfig {
  const loading: 'eager' | 'lazy' = explicitLoading || (priority ? 'eager' : 'lazy');
  const decoding: 'sync' | 'async' =
    explicitDecoding === 'sync' || explicitDecoding === 'async'
      ? explicitDecoding
      : loading === 'eager' && priority
      ? 'sync'
      : 'async';
  const fetchPriority: 'high' | 'low' | 'auto' =
    explicitFetchPriority ||
    (loading === 'lazy' ? 'low' : priority ? 'high' : 'low');

  return { loading, decoding, fetchPriority };
}

function parsePositiveDimension(value: number | string | undefined): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  }
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null;
  }
  return null;
}

/**
 * Resolves explicit numeric HTML width and height attributes along with a valid
 * CSS aspectRatio reservation to prevent Cumulative Layout Shift (CLS) while images decode.
 */
export function resolveExplicitImageDimensions(
  width?: number | string,
  height?: number | string,
  fallbackWidth = 800,
  fallbackHeight = 800
): ExplicitImageDimensions {
  const parsedW = parsePositiveDimension(width);
  const parsedH = parsePositiveDimension(height);

  const safeFallbackW = Math.max(1, Math.round(fallbackWidth || 800));
  const safeFallbackH = Math.max(1, Math.round(fallbackHeight || 800));

  const finalW = parsedW ?? safeFallbackW;
  const finalH = parsedH ?? (parsedW ? Math.round((parsedW * safeFallbackH) / safeFallbackW) : safeFallbackH);

  return {
    width: finalW,
    height: finalH,
    aspectRatio: `${finalW} / ${finalH}`,
  };
}

/**
 * Determines whether heavy media elements (offscreen videos or lower-page embeds)
 * should defer network buffering until intersecting the viewport.
 */
export function shouldDeferMediaDownload(priority: boolean, isInView: boolean): boolean {
  return !priority && !isInView;
}
