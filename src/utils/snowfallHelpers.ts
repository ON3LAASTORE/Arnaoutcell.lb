export interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  speedX: number;
  opacity: number;
  swayOffset: number;
}

export const DEFAULT_SNOW_DENSITY = 55;
export const MOBILE_VIEWPORT_BREAKPOINT_PX = 768;
export const MOBILE_SNOW_DENSITY_RATIO = 0.45;

/**
 * Computes snowflake count for a given viewport width, scaling down cleanly on mobile screens.
 */
export function computeSnowflakeCount(
  viewportWidth: number,
  density = DEFAULT_SNOW_DENSITY
): number {
  const safeDensity = Number.isFinite(density) ? Math.max(0, Math.floor(density)) : 0;
  if (viewportWidth < MOBILE_VIEWPORT_BREAKPOINT_PX) {
    return Math.floor(safeDensity * MOBILE_SNOW_DENSITY_RATIO);
  }
  return safeDensity;
}

/**
 * Selects crisp light/dark theme-aware snow color so flakes remain gently visible on light & dark surfaces.
 */
export function resolveSnowfallThemeColor(isDarkMode: boolean): string {
  return isDarkMode ? '#ffffff' : '#7DD3FC';
}

/**
 * Generates an initial field of randomized snowflakes within the canvas viewport bounds.
 */
export function createSnowflakes(
  width: number,
  height: number,
  density = DEFAULT_SNOW_DENSITY,
  speed = 1,
  randomFn: () => number = Math.random
): Snowflake[] {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const safeSpeed = Number.isFinite(speed) ? Math.max(0, speed) : 1;
  const count = computeSnowflakeCount(safeWidth, density);

  return Array.from({ length: count }, () => ({
    x: randomFn() * safeWidth,
    y: randomFn() * safeHeight,
    radius: randomFn() * 2.5 + 1,
    speedY: (randomFn() * 0.8 + 0.4) * safeSpeed,
    speedX: randomFn() * 0.4 - 0.2,
    opacity: randomFn() * 0.55 + 0.25,
    swayOffset: randomFn() * Math.PI * 2,
  }));
}

/**
 * Advances a single snowflake by one frame and wraps smoothly at viewport edges.
 */
export function stepSnowflake(
  flake: Snowflake,
  tick: number,
  width: number,
  height: number,
  randomFn: () => number = Math.random
): void {
  flake.y += flake.speedY;
  flake.x += flake.speedX + Math.sin(tick + flake.swayOffset) * 0.35;

  if (flake.y > height + flake.radius) {
    flake.y = -flake.radius;
    flake.x = randomFn() * width;
  }

  if (flake.x > width + flake.radius) {
    flake.x = -flake.radius;
  } else if (flake.x < -flake.radius) {
    flake.x = width + flake.radius;
  }
}
