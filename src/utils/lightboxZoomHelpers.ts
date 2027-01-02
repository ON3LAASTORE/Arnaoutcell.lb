export const LIGHTBOX_MIN_ZOOM = 1;
export const LIGHTBOX_MAX_ZOOM = 4;
export const LIGHTBOX_ZOOM_STEP = 0.5;
export const LIGHTBOX_DOUBLE_CLICK_ZOOM = 2;

export interface LightboxPanOffset {
  x: number;
  y: number;
}

export interface LightboxStageSize {
  width: number;
  height: number;
}

/**
 * Clamps a lightbox zoom factor into `[LIGHTBOX_MIN_ZOOM, LIGHTBOX_MAX_ZOOM]`
 * and rounds to two decimals to avoid floating-point drift.
 */
export function clampZoom(
  zoom: number,
  minZoom: number = LIGHTBOX_MIN_ZOOM,
  maxZoom: number = LIGHTBOX_MAX_ZOOM
): number {
  if (!Number.isFinite(zoom)) return minZoom;
  const clamped = Math.min(maxZoom, Math.max(minZoom, zoom));
  return Math.round(clamped * 100) / 100;
}

/**
 * Increments or decrements the zoom level by a step value.
 */
export function stepZoom(
  currentZoom: number,
  direction: 'in' | 'out',
  step: number = LIGHTBOX_ZOOM_STEP
): number {
  const safeStep = Number.isFinite(step) && step > 0 ? step : LIGHTBOX_ZOOM_STEP;
  const delta = direction === 'in' ? safeStep : -safeStep;
  return clampZoom(currentZoom + delta);
}

/**
 * Applies a mouse wheel delta to the current zoom level.
 * Negative deltaY zooms in; positive deltaY zooms out.
 */
export function wheelZoom(currentZoom: number, deltaY: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return clampZoom(currentZoom);
  const magnitude = Math.min(0.6, Math.max(0.15, Math.abs(deltaY) / 400));
  const next = deltaY < 0 ? currentZoom + magnitude : currentZoom - magnitude;
  return clampZoom(next);
}

/**
 * Toggles between 1x fit view and zoomed inspection view.
 */
export function toggleZoom(
  currentZoom: number,
  targetZoom: number = LIGHTBOX_DOUBLE_CLICK_ZOOM
): number {
  return clampZoom(currentZoom) > LIGHTBOX_MIN_ZOOM + 0.01
    ? LIGHTBOX_MIN_ZOOM
    : clampZoom(targetZoom);
}

/**
 * Clamps pan offsets so a zoomed image stays within reasonable stage bounds
 * and resets strictly to `{ x: 0, y: 0 }` at 1x zoom.
 */
export function clampPan(
  pan: LightboxPanOffset,
  zoom: number,
  stage: LightboxStageSize
): LightboxPanOffset {
  const safeZoom = clampZoom(zoom);
  if (safeZoom <= LIGHTBOX_MIN_ZOOM) {
    return { x: 0, y: 0 };
  }
  const safeWidth = Number.isFinite(stage.width) && stage.width > 0 ? stage.width : 0;
  const safeHeight = Number.isFinite(stage.height) && stage.height > 0 ? stage.height : 0;
  const maxX = Math.max(0, (safeWidth * (safeZoom - 1)) / 2);
  const maxY = Math.max(0, (safeHeight * (safeZoom - 1)) / 2);

  const rawX = Number.isFinite(pan.x) ? pan.x : 0;
  const rawY = Number.isFinite(pan.y) ? pan.y : 0;

  return {
    x: Math.round(Math.min(maxX, Math.max(-maxX, rawX)) * 10) / 10,
    y: Math.round(Math.min(maxY, Math.max(-maxY, rawY)) * 10) / 10,
  };
}

/**
 * Computes wrap-around gallery navigation index for Previous / Next buttons.
 */
export function getNextLightboxIndex(
  currentIndex: number,
  total: number,
  direction: 'prev' | 'next'
): number {
  if (!Number.isInteger(total) || total <= 0) return -1;
  if (total === 1) return 0;
  const safeIndex =
    Number.isInteger(currentIndex) && currentIndex >= 0 && currentIndex < total
      ? currentIndex
      : 0;
  return direction === 'next'
    ? (safeIndex + 1) % total
    : (safeIndex - 1 + total) % total;
}

/**
 * Formats a zoom factor as a clean whole-percentage readout (e.g., `200%`).
 */
export function formatZoomPercent(zoom: number): string {
  return `${Math.round(clampZoom(zoom) * 100)}%`;
}
