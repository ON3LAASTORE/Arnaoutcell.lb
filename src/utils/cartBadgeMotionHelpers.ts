export interface CartActivitySnapshot {
  cartCount: number;
  activitySeq: number;
}

export type CartBounceChannel = 'idle' | 'a' | 'b';

export const CART_BADGE_BOUNCE_DURATION_MS = 650;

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

export function shouldTriggerCartBadgeBounce(
  prev: CartActivitySnapshot | null | undefined,
  next: CartActivitySnapshot
): boolean {
  if (!prev) {
    return false;
  }

  return next.activitySeq > prev.activitySeq || next.cartCount !== prev.cartCount;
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
