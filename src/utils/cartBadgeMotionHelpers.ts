export interface CartActivitySnapshot {
  cartCount: number;
  activitySeq: number;
}

export type CartBounceChannel = 'idle' | 'a' | 'b';

export const CART_BADGE_BOUNCE_DURATION_MS = 760;

export type CartBadgeMotionTransform = {
  y: number;
  scale: number;
  rotate: number;
};

export type CartBadgeSpringTransition = {
  type?: 'spring';
  stiffness?: number;
  damping?: number;
  mass?: number;
  duration?: number;
};

export interface CartBadgeRingConfig {
  initialScale: number;
  targetScale: number;
  initialOpacity: number;
  targetOpacity: number;
  duration: number;
}

export interface CartBadgeSpringConfig {
  enabled: boolean;
  durationMs: number;
  badgeInitial: CartBadgeMotionTransform;
  badgeTarget: CartBadgeMotionTransform;
  badgeTransition: CartBadgeSpringTransition;
  iconInitial: CartBadgeMotionTransform;
  iconTarget: CartBadgeMotionTransform;
  iconTransition: CartBadgeSpringTransition;
  ring: CartBadgeRingConfig;
}

export interface CartBadgePulseRingKeyframes {
  scale: number[];
  opacity: number[];
  times: number[];
  duration: number;
  delay: number;
}

export interface CartBadgeBounceKeyframes {
  y: number[];
  scale: number[];
  rotate: number[];
  times: number[];
  duration: number;
}

export interface CartBadgePulseConfig {
  enabled: boolean;
  durationMs: number;
  badge: CartBadgeBounceKeyframes;
  icon: CartBadgeBounceKeyframes;
  primaryRing: CartBadgePulseRingKeyframes;
  secondaryRing: CartBadgePulseRingKeyframes;
}

export function shouldTriggerCartBadgeBounce(
  prev: CartActivitySnapshot | null | undefined,
  next: CartActivitySnapshot
): boolean {
  if (!prev) {
    return false;
  }

  return next.activitySeq > prev.activitySeq || next.cartCount !== prev.cartCount;
}

export function isCartCountIncrease(
  prev: CartActivitySnapshot | null | undefined,
  next: CartActivitySnapshot
): boolean {
  if (!prev) {
    return false;
  }

  return next.cartCount > prev.cartCount;
}

export function nextCartBounceChannel(current: CartBounceChannel): 'a' | 'b' {
  return current === 'a' ? 'b' : 'a';
}

export function resolveCartBadgeSpringConfig(
  reducedMotion?: boolean | null
): CartBadgeSpringConfig {
  if (reducedMotion) {
    return {
      enabled: false,
      durationMs: 0,
      badgeInitial: { y: 0, scale: 1, rotate: 0 },
      badgeTarget: { y: 0, scale: 1, rotate: 0 },
      badgeTransition: { duration: 0 },
      iconInitial: { y: 0, scale: 1, rotate: 0 },
      iconTarget: { y: 0, scale: 1, rotate: 0 },
      iconTransition: { duration: 0 },
      ring: {
        initialScale: 1,
        targetScale: 1,
        initialOpacity: 0,
        targetOpacity: 0,
        duration: 0,
      },
    };
  }

  return {
    enabled: true,
    durationMs: CART_BADGE_BOUNCE_DURATION_MS,
    badgeInitial: { y: -9, scale: 1.44, rotate: -10 },
    badgeTarget: { y: 0, scale: 1, rotate: 0 },
    badgeTransition: {
      type: 'spring',
      stiffness: 520,
      damping: 11,
      mass: 0.72,
    },
    iconInitial: { y: -3, scale: 1.14, rotate: -10 },
    iconTarget: { y: 0, scale: 1, rotate: 0 },
    iconTransition: {
      type: 'spring',
      stiffness: 460,
      damping: 13,
      mass: 0.75,
    },
    ring: {
      initialScale: 0.88,
      targetScale: 1.95,
      initialOpacity: 0.78,
      targetOpacity: 0,
      duration: 0.56,
    },
  };
}

export function resolveCartBadgePulseKeyframes(
  reducedMotion?: boolean | null
): CartBadgePulseConfig {
  if (reducedMotion) {
    return {
      enabled: false,
      durationMs: 0,
      badge: { y: [0], scale: [1], rotate: [0], times: [0], duration: 0 },
      icon: { y: [0], scale: [1], rotate: [0], times: [0], duration: 0 },
      primaryRing: { scale: [1], opacity: [0], times: [0], duration: 0, delay: 0 },
      secondaryRing: { scale: [1], opacity: [0], times: [0], duration: 0, delay: 0 },
    };
  }

  return {
    enabled: true,
    durationMs: CART_BADGE_BOUNCE_DURATION_MS,
    badge: {
      y: [0, -10, 2, -4, 0],
      scale: [1, 1.5, 0.92, 1.2, 1],
      rotate: [0, -12, 8, -3, 0],
      times: [0, 0.24, 0.48, 0.72, 1],
      duration: 0.68,
    },
    icon: {
      y: [0, -5, 1, -2, 0],
      scale: [1, 1.22, 0.95, 1.08, 1],
      rotate: [0, -14, 10, -4, 0],
      times: [0, 0.24, 0.48, 0.74, 1],
      duration: 0.62,
    },
    primaryRing: {
      scale: [0.9, 1.75, 2.25],
      opacity: [0.95, 0.55, 0],
      times: [0, 0.45, 1],
      duration: 0.64,
      delay: 0,
    },
    secondaryRing: {
      scale: [0.95, 1.85, 2.6],
      opacity: [0.75, 0.35, 0],
      times: [0, 0.45, 1],
      duration: 0.72,
      delay: 0.12,
    },
  };
}

export function resolveCartBadgeRemovalPulseKeyframes(
  reducedMotion?: boolean | null
): CartBadgePulseConfig {
  if (reducedMotion) {
    return resolveCartBadgePulseKeyframes(true);
  }

  return {
    enabled: true,
    durationMs: 560,
    badge: {
      y: [0, 2, -4, 0],
      scale: [1, 0.84, 1.22, 1],
      rotate: [0, 6, -4, 0],
      times: [0, 0.25, 0.62, 1],
      duration: 0.5,
    },
    icon: {
      y: [0, 2, -2, 0],
      scale: [1, 0.92, 1.08, 1],
      rotate: [0, 6, -4, 0],
      times: [0, 0.26, 0.64, 1],
      duration: 0.46,
    },
    primaryRing: {
      scale: [1, 1.45, 1.85],
      opacity: [0.7, 0.32, 0],
      times: [0, 0.45, 1],
      duration: 0.48,
      delay: 0,
    },
    secondaryRing: {
      scale: [1],
      opacity: [0],
      times: [0],
      duration: 0,
      delay: 0,
    },
  };
}

export interface CartDrawerScaleConfig {
  enabled: boolean;
  durationMs: number;
  scale: number[];
  y: number[];
  times: number[];
  duration: number;
}

export function resolveCartDrawerScaleConfig(
  reducedMotion?: boolean | null
): CartDrawerScaleConfig {
  if (reducedMotion) {
    return {
      enabled: false,
      durationMs: 0,
      scale: [1],
      y: [0],
      times: [0],
      duration: 0,
    };
  }

  return {
    enabled: true,
    durationMs: 480,
    scale: [1, 1.38, 0.94, 1.1, 1],
    y: [0, -4, 1, -2, 0],
    times: [0, 0.3, 0.56, 0.8, 1],
    duration: 0.48,
  };
}
