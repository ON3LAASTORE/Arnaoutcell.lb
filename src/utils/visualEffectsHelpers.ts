/**
 * Pure calculation and capability resolution helpers for 3D backdrop,
 * interactive spatial card tilt, scroll reveal timing, and smooth page transitions.
 */

export type Visual3DMode = 'webgl' | 'fallback';

export type ViewportDensityTier =
  | 'mobile-compact'
  | 'tablet'
  | 'desktop'
  | 'qhd-4k'
  | 'ultrawide-8k';

export interface SpatialTransformInput {
  pointerX: number;
  pointerY: number;
  width: number;
  height: number;
  maxTiltDeg?: number;
  scaleOnHover?: number;
  hoverSupported: boolean;
  reducedMotion: boolean;
  isHovered: boolean;
}

export interface SpatialTransformOutput {
  transform: string;
  glowXPercent: number;
  glowYPercent: number;
  glowOpacity: number;
  tiltX: number;
  tiltY: number;
}

export interface ScrollRevealInput {
  index?: number;
  reducedMotion: boolean;
  baseDelaySec?: number;
  staggerSec?: number;
  yOffsetPx?: number;
}

export interface PageTransitionOutput {
  initialOpacity: number;
  initialY: number;
  animateOpacity: number;
  animateY: number;
  durationSec: number;
}

/**
 * Determines whether the WebGL 3D stage should mount or render the static CSS fallback.
 */
export function shouldEnableInteractive3D(params: {
  webglSupported: boolean;
  prefersReducedMotion: boolean;
  contextLost?: boolean;
}): Visual3DMode {
  if (!params.webglSupported || params.prefersReducedMotion || params.contextLost) {
    return 'fallback';
  }
  return 'webgl';
}

/**
 * Classifies horizontal viewport widths across the 360px to 8K (7680px) envelope
 * so 3D spatial scaling and layout rhythm adapt without crowding or tiny islands.
 */
export function computeResponsiveFrameDensity(viewportWidthPx: number): ViewportDensityTier {
  const safeWidth = Number.isFinite(viewportWidthPx) && viewportWidthPx > 0 ? viewportWidthPx : 1280;
  if (safeWidth < 640) return 'mobile-compact';
  if (safeWidth < 1024) return 'tablet';
  if (safeWidth < 2160) return 'desktop';
  if (safeWidth < 3840) return 'qhd-4k';
  return 'ultrawide-8k';
}

/**
 * Computes GPU-composited 3D perspective tilt transform and specular glow coordinates.
 * Automatically disables pointer tilt on touch devices and reduced-motion environments.
 */
export function computeSpatialCardTransform(input: SpatialTransformInput): SpatialTransformOutput {
  const {
    pointerX,
    pointerY,
    width,
    height,
    maxTiltDeg = 6,
    scaleOnHover = 1.015,
    hoverSupported,
    reducedMotion,
    isHovered,
  } = input;

  if (!hoverSupported || reducedMotion || !isHovered || width <= 0 || height <= 0) {
    return {
      transform: 'perspective(960px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)',
      glowXPercent: 50,
      glowYPercent: 50,
      glowOpacity: 0,
      tiltX: 0,
      tiltY: 0,
    };
  }

  const clampedMaxTilt = Math.min(Math.max(maxTiltDeg, 0), 14);
  const clampedScale = Math.min(Math.max(scaleOnHover, 1), 1.06);

  const normX = Math.min(Math.max((pointerX / width) * 2 - 1, -1), 1);
  const normY = Math.min(Math.max((pointerY / height) * 2 - 1, -1), 1);

  const tiltX = Number((-normY * clampedMaxTilt).toFixed(2));
  const tiltY = Number((normX * clampedMaxTilt).toFixed(2));
  const glowXPercent = Math.round(((normX + 1) / 2) * 100);
  const glowYPercent = Math.round(((normY + 1) / 2) * 100);

  return {
    transform: `perspective(960px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) scale3d(${clampedScale}, ${clampedScale}, 1)`,
    glowXPercent,
    glowYPercent,
    glowOpacity: 1,
    tiltX,
    tiltY,
  };
}

/**
 * Computes compositor-only scroll reveal timing with automatic reduced-motion bypass.
 */
export function resolveScrollRevealConfig(input: ScrollRevealInput): {
  initialY: number;
  initialOpacity: number;
  delaySec: number;
  durationSec: number;
} {
  if (input.reducedMotion) {
    return {
      initialY: 0,
      initialOpacity: 1,
      delaySec: 0,
      durationSec: 0,
    };
  }

  const safeIndex = Math.max(0, Math.min(input.index ?? 0, 12));
  const baseDelay = input.baseDelaySec ?? 0;
  const stagger = input.staggerSec ?? 0.06;
  const yOffset = Math.max(0, Math.min(input.yOffsetPx ?? 18, 36));

  return {
    initialY: yOffset,
    initialOpacity: 0,
    delaySec: Number((baseDelay + safeIndex * stagger).toFixed(3)),
    durationSec: 0.42,
  };
}

/**
 * Computes smooth crossfade / tiny elevation transition between app views.
 */
export function resolvePageTransitionConfig(params: {
  reducedMotion: boolean;
  durationSec?: number;
}): PageTransitionOutput {
  if (params.reducedMotion) {
    return {
      initialOpacity: 1,
      initialY: 0,
      animateOpacity: 1,
      animateY: 0,
      durationSec: 0,
    };
  }

  return {
    initialOpacity: 0,
    initialY: 8,
    animateOpacity: 1,
    animateY: 0,
    durationSec: params.durationSec ?? 0.22,
  };
}

export interface ParallaxTiltInput {
  pointerX: number;
  pointerY: number;
  width: number;
  height: number;
  maxTiltDeg?: number;
  maxMediaShiftPx?: number;
  hoverSupported: boolean;
  reducedMotion: boolean;
  isHovered: boolean;
}

export interface ParallaxTiltOutput {
  normX: number;
  normY: number;
  rotateX: number;
  rotateY: number;
  mediaOffsetX: number;
  mediaOffsetY: number;
  glareXPercent: number;
  glareYPercent: number;
}

/**
 * Computes normalized pointer coordinates, 3D tilt angles, inner-media parallax shift,
 * and glare coordinates for product card hover depth tilt. Zeroes cleanly when disabled.
 */
export function computeParallaxTiltOffsets(input: ParallaxTiltInput): ParallaxTiltOutput {
  const {
    pointerX,
    pointerY,
    width,
    height,
    maxTiltDeg = 6,
    maxMediaShiftPx = 8,
    hoverSupported,
    reducedMotion,
    isHovered,
  } = input;

  if (!hoverSupported || reducedMotion || !isHovered || width <= 0 || height <= 0) {
    return {
      normX: 0,
      normY: 0,
      rotateX: 0,
      rotateY: 0,
      mediaOffsetX: 0,
      mediaOffsetY: 0,
      glareXPercent: 50,
      glareYPercent: 50,
    };
  }

  const clampedTilt = Math.min(Math.max(maxTiltDeg, 0), 12);
  const clampedShift = Math.min(Math.max(maxMediaShiftPx, 0), 18);

  const normX = Number(Math.min(Math.max((pointerX / width) * 2 - 1, -1), 1).toFixed(4));
  const normY = Number(Math.min(Math.max((pointerY / height) * 2 - 1, -1), 1).toFixed(4));

  return {
    normX,
    normY,
    rotateX: Number((-normY * clampedTilt).toFixed(2)),
    rotateY: Number((normX * clampedTilt).toFixed(2)),
    mediaOffsetX: Number((normX * clampedShift).toFixed(2)),
    mediaOffsetY: Number((normY * clampedShift).toFixed(2)),
    glareXPercent: Math.round(((normX + 1) / 2) * 100),
    glareYPercent: Math.round(((normY + 1) / 2) * 100),
  };
}
