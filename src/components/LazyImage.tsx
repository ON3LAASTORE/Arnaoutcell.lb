import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  DEFAULT_FULL_RES_FALLBACK_IMAGE,
  resolveFullResolutionImageUrl,
  stripRestrictiveImageAttributes,
} from '../utils/imageResolutionHelpers';
import { LOCAL_SAFE_FALLBACK_ASSET } from '../utils/localAssetRecovery';
import {
  DEFAULT_INTERSECTION_THRESHOLD,
  DEFAULT_VIEWPORT_ROOT_MARGIN,
  isInlineMediaUrl,
  observeElementInViewport,
  resolveLazyImageSyncDecision,
} from '../utils/lazyLoadingHelpers';
import {
  buildImageSrcSetAttributes,
  resolveExplicitImageDimensions,
  resolveImageLoadingConfig,
} from '../utils/webVitalsHelpers';

export interface LazyImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  /**
   * When true, bypasses intersection observation and loads immediately with high priority.
   * Use for critical above-the-fold content (e.g. Navbar StoreLogo, Hero visual, ProductDetailPage main image).
   */
  priority?: boolean;
  /**
   * Margin around the root. Default '0px' so images only load when entering the viewport.
   */
  rootMargin?: string;
  /**
   * Intersection threshold (default 0.01).
   */
  threshold?: number | number[];
  /**
   * Fallback image URL on loading error.
   */
  fallbackSrc?: string;
  /**
   * Ordered multi-stage fallback candidates tried before fallbackSrc / final local asset fallback.
   */
  fallbackCandidates?: string[];
  /**
   * Responsive sizes descriptor used for AVIF/WebP srcSet candidate selection.
   */
  responsiveSizes?: string;
  /**
   * Explicit fallback intrinsic width/height for CLS prevention when width/height props are omitted.
   */
  fallbackWidth?: number;
  fallbackHeight?: number;
  /**
   * Outer wrapper container CSS classes.
   */
  wrapperClassName?: string;
  /**
   * Callback fired once image finishes downloading.
   */
  onLoaded?: () => void;
}

export const LazyImage: React.FC<LazyImageProps> = ({
  src,
  alt,
  priority = false,
  rootMargin = DEFAULT_VIEWPORT_ROOT_MARGIN,
  threshold = DEFAULT_INTERSECTION_THRESHOLD,
  fallbackSrc = DEFAULT_FULL_RES_FALLBACK_IMAGE,
  fallbackCandidates,
  responsiveSizes,
  fallbackWidth = 800,
  fallbackHeight = 800,
  className = '',
  wrapperClassName = '',
  style,
  onLoaded,
  onError,
  width,
  height,
  loading: explicitLoading,
  decoding: explicitDecoding,
  fetchPriority: explicitFetchPriority,
  referrerPolicy: explicitReferrerPolicy,
  ...rest
}) => {
  const resolvedFallbackSrc =
    resolveFullResolutionImageUrl(fallbackSrc) || DEFAULT_FULL_RES_FALLBACK_IMAGE;
  const resolvedSrc = resolveFullResolutionImageUrl(src) || resolvedFallbackSrc;
  const cleanRestProps = stripRestrictiveImageAttributes(rest);

  const candidatesKey = useMemo(
    () => (Array.isArray(fallbackCandidates) ? fallbackCandidates.join('|') : ''),
    [fallbackCandidates]
  );

  const candidateQueue = useMemo(() => {
    const queue: string[] = [];
    const seen = new Set<string>();
    const appendCandidate = (raw?: string | null) => {
      if (typeof raw !== 'string') return;
      const trimmed = raw.trim();
      if (!trimmed) return;
      const resolved = resolveFullResolutionImageUrl(trimmed);
      if (resolved && !seen.has(resolved)) {
        seen.add(resolved);
        queue.push(resolved);
      }
    };

    appendCandidate(resolvedSrc);
    if (Array.isArray(fallbackCandidates)) {
      for (const candidate of fallbackCandidates) {
        appendCandidate(candidate);
      }
    }
    appendCandidate(resolvedFallbackSrc);
    appendCandidate(LOCAL_SAFE_FALLBACK_ASSET);
    return queue;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedSrc, resolvedFallbackSrc, candidatesKey]);

  const primaryCandidate = candidateQueue[0] || resolvedSrc;

  const [isInView, setIsInView] = useState<boolean>(priority);
  const [isLoaded, setIsLoaded] = useState<boolean>(() =>
    Boolean(priority && isInlineMediaUrl(primaryCandidate))
  );
  const [candidateIndex, setCandidateIndex] = useState<number>(0);
  const [currentSrc, setCurrentSrc] = useState<string>(priority ? primaryCandidate : '');
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const lastPrimaryCandidateRef = useRef<string>(priority ? primaryCandidate : '');
  const hasNotifiedLoadRef = useRef<boolean>(false);

  const explicitDimensions = useMemo(
    () => resolveExplicitImageDimensions(width, height, fallbackWidth, fallbackHeight),
    [width, height, fallbackWidth, fallbackHeight]
  );

  const srcSetAttrs = useMemo(
    () =>
      buildImageSrcSetAttributes(
        currentSrc || primaryCandidate,
        responsiveSizes || rest.sizes,
        explicitDimensions.width
      ),
    [currentSrc, primaryCandidate, responsiveSizes, rest.sizes, explicitDimensions.width]
  );

  const loadingConfig = useMemo(
    () =>
      resolveImageLoadingConfig(
        priority,
        explicitLoading ?? (isInView ? 'eager' : undefined),
        explicitDecoding,
        explicitFetchPriority
      ),
    [priority, isInView, explicitLoading, explicitDecoding, explicitFetchPriority]
  );

  // Sync active image source only when primaryCandidate actually changes or element enters view
  useEffect(() => {
    if (!priority && !isInView) {
      return;
    }

    const isDomImageLoaded = Boolean(
      imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0
    );
    const decision = resolveLazyImageSyncDecision({
      currentSrc,
      nextPrimaryCandidate: primaryCandidate,
      lastPrimaryCandidate: lastPrimaryCandidateRef.current,
      isDomImageLoaded,
      candidateIndex,
      currentIsLoaded: isLoaded,
    });

    if (decision.shouldResetQueue) {
      lastPrimaryCandidateRef.current = primaryCandidate;
      hasNotifiedLoadRef.current = false;
      setCandidateIndex(decision.nextCandidateIndex);
      if (currentSrc !== decision.nextSrc) {
        setCurrentSrc(decision.nextSrc);
      }
      if (isLoaded !== decision.nextIsLoaded) {
        setIsLoaded(decision.nextIsLoaded);
      }
    } else if (decision.nextIsLoaded && !isLoaded) {
      setIsLoaded(true);
    }
  }, [primaryCandidate, priority, isInView, currentSrc, candidateIndex, isLoaded]);

  // Handle instantaneously cached images and fire onLoaded once per active src
  useEffect(() => {
    const isDomComplete = Boolean(
      imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0
    );
    if (isDomComplete && !isLoaded) {
      setIsLoaded(true);
    }
    if ((isLoaded || isDomComplete) && !hasNotifiedLoadRef.current && onLoaded) {
      hasNotifiedLoadRef.current = true;
      onLoaded();
    }
  }, [currentSrc, onLoaded, isLoaded]);

  // Observe viewport intersection using shared IntersectionObserver pool
  useEffect(() => {
    if (priority) {
      setIsInView(true);
      setCurrentSrc((prev) => prev || primaryCandidate);
      return;
    }

    if (isInView) {
      return;
    }

    const element = containerRef.current;
    if (!element) return;

    return observeElementInViewport(
      element,
      { rootMargin, threshold },
      () => {
        setIsInView(true);
        setCurrentSrc((prev) => prev || primaryCandidate);
      }
    );
  }, [priority, isInView, rootMargin, threshold, primaryCandidate]);

  const handleImageLoad = (_e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    setIsLoaded(true);
    if (!hasNotifiedLoadRef.current && onLoaded) {
      hasNotifiedLoadRef.current = true;
      onLoaded();
    }
  };

  const handleImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    const nextIdx = candidateIndex + 1;
    if (nextIdx < candidateQueue.length) {
      const nextFallbackSrc = candidateQueue[nextIdx];
      hasNotifiedLoadRef.current = false;
      setCandidateIndex(nextIdx);
      setCurrentSrc(nextFallbackSrc);
      if (isInlineMediaUrl(nextFallbackSrc)) {
        setIsLoaded(true);
      }
      return;
    }
    if (onError) {
      onError(e);
    }
  };

  const hasResponsiveWidth = wrapperClassName.includes('w-');
  const hasResponsiveHeight = wrapperClassName.includes('h-');

  const wrapperStyle: React.CSSProperties = {
    ...style,
    width:
      style?.width ??
      (hasResponsiveWidth
        ? undefined
        : width
        ? typeof width === 'number'
          ? `${width}px`
          : width
        : undefined),
    height:
      style?.height ??
      (hasResponsiveHeight
        ? undefined
        : height
        ? typeof height === 'number'
          ? `${height}px`
          : height
        : undefined),
  };

  const imgStyle: React.CSSProperties = {
    imageRendering: 'high-quality' as React.CSSProperties['imageRendering'],
    ...style,
  };

  const lazyState = isLoaded ? 'loaded' : isInView ? 'loading' : 'deferred';

  return (
    <div
      ref={containerRef}
      data-lazy-state={lazyState}
      data-lazy-priority={priority ? 'true' : 'false'}
      className={`relative isolate overflow-hidden inline-flex items-center justify-center ${wrapperClassName}`}
      style={wrapperStyle}
    >
      {/* Smooth Shimmer Skeleton Placeholder behind non-loaded images */}
      <div
        aria-hidden="true"
        className={`product-card-skeleton absolute inset-0 pointer-events-none rounded-2xl transition-opacity duration-300 ease-out z-0 ${
          isLoaded ? 'opacity-0' : 'opacity-100'
        }`}
      />

      {/* Next-gen AVIF / WebP <picture> element mounts when priority or intersecting viewport */}
      {isInView && currentSrc ? (
        <picture className="w-full h-full flex items-center justify-center relative z-[1]">
          {srcSetAttrs.avifSrcSet && (
            <source
              type="image/avif"
              srcSet={srcSetAttrs.avifSrcSet}
              sizes={srcSetAttrs.sizes}
            />
          )}
          {srcSetAttrs.webpSrcSet && (
            <source
              type="image/webp"
              srcSet={srcSetAttrs.webpSrcSet}
              sizes={srcSetAttrs.sizes}
            />
          )}
          <img
            ref={imgRef}
            src={currentSrc}
            srcSet={srcSetAttrs.srcSet}
            sizes={srcSetAttrs.sizes}
            width={explicitDimensions.width}
            height={explicitDimensions.height}
            alt={alt}
            loading={loadingConfig.loading}
            decoding={loadingConfig.decoding}
            referrerPolicy={explicitReferrerPolicy || 'no-referrer'}
            fetchPriority={loadingConfig.fetchPriority}
            onLoad={handleImageLoad}
            onError={handleImageError}
            style={imgStyle}
            className={`${className} transition-opacity duration-300 ease-out ${
              priority || isLoaded ? 'opacity-100' : 'opacity-0'
            }`}
            {...cleanRestProps}
          />
        </picture>
      ) : null}
    </div>
  );
};

