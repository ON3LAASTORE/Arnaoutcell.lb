import { safeStorageSetItem, StorageLike } from './storageQuotaHelpers';

export const THEME_STORAGE_KEY = 'arnaout_theme';
export const THEME_TRANSITION_DURATION_MS = 440;
export const THEME_CSS_TRANSITION_CLASS = 'oaa-theme-transitioning';
export const THEME_VT_ACTIVE_CLASS = 'oaa-vt-active';

export type ThemeTransitionSource =
  | { getBoundingClientRect?: () => { left: number; top: number; width: number; height: number } }
  | { x: number; y: number }
  | {
      currentTarget?: {
        getBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
      } | null;
      clientX?: number;
      clientY?: number;
    }
  | null
  | undefined;

export interface ViewportSize {
  width: number;
  height: number;
}

export interface ThemeTransitionOrigin {
  x: number;
  y: number;
  radius: number;
}

export interface ThemeRootTarget {
  classList: {
    add: (...tokens: string[]) => void;
    remove: (...tokens: string[]) => void;
  };
  style?: {
    setProperty: (name: string, value: string) => void;
    removeProperty?: (name: string) => void;
  };
  dataset?: Record<string, string | undefined>;
}

export interface ViewTransitionLike {
  ready?: Promise<unknown>;
  finished: Promise<unknown>;
  skipTransition?: () => void;
}

export interface ThemeTransitionDocumentLike {
  documentElement?: ThemeRootTarget | null;
  startViewTransition?: (updateCallback: () => void | Promise<void>) => ViewTransitionLike;
}

export interface ThemeTransitionWindowLike {
  innerWidth?: number;
  innerHeight?: number;
  matchMedia?: (query: string) => { matches: boolean };
  setTimeout: (cb: () => void, ms: number) => number;
  clearTimeout: (id: number) => void;
}

export interface ThemeTransitionController {
  run: (params: {
    nextIsDark: boolean;
    applyUpdate: () => void;
    source?: ThemeTransitionSource;
    doc?: ThemeTransitionDocumentLike | null;
    win?: ThemeTransitionWindowLike | null;
    storage?: StorageLike | null;
    onSettled?: () => void;
  }) => 'reduced-motion' | 'view-transition' | 'css-fallback' | 'immediate';
  cleanup: (doc?: ThemeTransitionDocumentLike | null, win?: ThemeTransitionWindowLike | null) => void;
}

export function normalizeViewportSize(viewport?: Partial<ViewportSize> | null): ViewportSize {
  const width =
    typeof viewport?.width === 'number' && Number.isFinite(viewport.width) && viewport.width > 0
      ? viewport.width
      : 1440;
  const height =
    typeof viewport?.height === 'number' && Number.isFinite(viewport.height) && viewport.height > 0
      ? viewport.height
      : 900;
  return { width, height };
}

export function computeMaxRevealRadius(
  x: number,
  y: number,
  viewportWidth: number,
  viewportHeight: number
): number {
  const safeX = Number.isFinite(x) ? x : viewportWidth / 2;
  const safeY = Number.isFinite(y) ? y : viewportHeight / 2;
  const maxX = Math.max(Math.abs(safeX), Math.abs(viewportWidth - safeX));
  const maxY = Math.max(Math.abs(safeY), Math.abs(viewportHeight - safeY));
  return Math.ceil(Math.hypot(maxX, maxY));
}

function getCenterFromRectTarget(
  target: { getBoundingClientRect?: () => { left: number; top: number; width: number; height: number } } | null | undefined
): { x: number; y: number } | null {
  if (!target || typeof target.getBoundingClientRect !== 'function') return null;
  try {
    const rect = target.getBoundingClientRect();
    if (
      rect &&
      Number.isFinite(rect.left) &&
      Number.isFinite(rect.top) &&
      Number.isFinite(rect.width) &&
      Number.isFinite(rect.height) &&
      (rect.width > 0 || rect.height > 0)
    ) {
      return {
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top + rect.height / 2),
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function getThemeTransitionOrigin(
  source?: ThemeTransitionSource,
  viewport?: Partial<ViewportSize> | null
): ThemeTransitionOrigin {
  const { width, height } = normalizeViewportSize(viewport);
  let x = Math.round(width / 2);
  let y = Math.round(height / 2);

  if (source && typeof source === 'object') {
    if ('x' in source && 'y' in source && typeof source.x === 'number' && typeof source.y === 'number') {
      if (Number.isFinite(source.x) && Number.isFinite(source.y)) {
        x = Math.round(source.x);
        y = Math.round(source.y);
      }
    } else if ('currentTarget' in source || 'clientX' in source || 'clientY' in source) {
      const targetCenter = getCenterFromRectTarget(source.currentTarget);
      if (targetCenter) {
        x = targetCenter.x;
        y = targetCenter.y;
      } else if (
        typeof source.clientX === 'number' &&
        typeof source.clientY === 'number' &&
        Number.isFinite(source.clientX) &&
        Number.isFinite(source.clientY) &&
        (source.clientX !== 0 || source.clientY !== 0)
      ) {
        x = Math.round(source.clientX);
        y = Math.round(source.clientY);
      }
    } else if ('getBoundingClientRect' in source) {
      const elCenter = getCenterFromRectTarget(source);
      if (elCenter) {
        x = elCenter.x;
        y = elCenter.y;
      }
    }
  }

  const clampedX = Math.max(0, Math.min(width, x));
  const clampedY = Math.max(0, Math.min(height, y));

  return {
    x: clampedX,
    y: clampedY,
    radius: computeMaxRevealRadius(clampedX, clampedY, width, height),
  };
}

export function shouldAnimateThemeSwitch(
  win?: Pick<ThemeTransitionWindowLike, 'matchMedia'> | null
): boolean {
  if (!win || typeof win.matchMedia !== 'function') return true;
  try {
    return !win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return true;
  }
}

export function applyDocumentThemeClass(
  isDark: boolean,
  rootEl?: ThemeRootTarget | null,
  storage?: StorageLike | null
): boolean {
  if (rootEl) {
    if (isDark) {
      rootEl.classList.add('dark');
    } else {
      rootEl.classList.remove('dark');
    }
    if (rootEl.dataset) {
      rootEl.dataset.theme = isDark ? 'dark' : 'light';
    }
  }
  const persisted = safeStorageSetItem(storage, THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
  return persisted.ok;
}

export function createThemeTransitionController(
  durationMs: number = THEME_TRANSITION_DURATION_MS
): ThemeTransitionController {
  let fallbackTimerId: number | null = null;
  let vtSafetyTimerId: number | null = null;
  let activeRunToken = 0;

  const clearTimers = (win?: ThemeTransitionWindowLike | null) => {
    if (fallbackTimerId !== null && win) {
      win.clearTimeout(fallbackTimerId);
    }
    if (vtSafetyTimerId !== null && win) {
      win.clearTimeout(vtSafetyTimerId);
    }
    fallbackTimerId = null;
    vtSafetyTimerId = null;
  };

  const clearTransitionClasses = (rootEl?: ThemeRootTarget | null) => {
    if (!rootEl) return;
    rootEl.classList.remove(THEME_CSS_TRANSITION_CLASS);
    rootEl.classList.remove(THEME_VT_ACTIVE_CLASS);
    rootEl.style?.removeProperty?.('--theme-transition-x');
    rootEl.style?.removeProperty?.('--theme-transition-y');
    rootEl.style?.removeProperty?.('--theme-transition-r');
    if (rootEl.dataset) {
      delete rootEl.dataset.themeTransitioning;
    }
  };

  return {
    run({ nextIsDark, applyUpdate, source, doc, win, storage, onSettled }) {
      activeRunToken += 1;
      const runToken = activeRunToken;
      const rootEl = doc?.documentElement ?? null;

      clearTimers(win);

      if (!doc || !rootEl) {
        applyUpdate();
        applyDocumentThemeClass(nextIsDark, rootEl, storage);
        onSettled?.();
        return 'immediate';
      }

      if (!shouldAnimateThemeSwitch(win)) {
        clearTransitionClasses(rootEl);
        applyUpdate();
        applyDocumentThemeClass(nextIsDark, rootEl, storage);
        onSettled?.();
        return 'reduced-motion';
      }

      const origin = getThemeTransitionOrigin(source, {
        width: win?.innerWidth,
        height: win?.innerHeight,
      });

      rootEl.style?.setProperty('--theme-transition-x', `${origin.x}px`);
      rootEl.style?.setProperty('--theme-transition-y', `${origin.y}px`);
      rootEl.style?.setProperty('--theme-transition-r', `${origin.radius}px`);
      if (rootEl.dataset) {
        rootEl.dataset.themeTransitioning = 'true';
      }

      const canUseViewTransition = typeof doc.startViewTransition === 'function';

      if (canUseViewTransition) {
        try {
          rootEl.classList.remove(THEME_CSS_TRANSITION_CLASS);
          rootEl.classList.add(THEME_VT_ACTIVE_CLASS);

          const transition = doc.startViewTransition!(() => {
            applyUpdate();
            applyDocumentThemeClass(nextIsDark, rootEl, storage);
          });

          const finalizeVt = () => {
            if (runToken !== activeRunToken) return;
            clearTimers(win);
            clearTransitionClasses(rootEl);
            onSettled?.();
          };

          if (win) {
            vtSafetyTimerId = win.setTimeout(finalizeVt, durationMs + 160);
          }

          if (transition && typeof transition.finished?.then === 'function') {
            transition.finished.then(finalizeVt, finalizeVt);
          } else {
            finalizeVt();
          }

          return 'view-transition';
        } catch {
          rootEl.classList.remove(THEME_VT_ACTIVE_CLASS);
        }
      }

      // Smooth CSS color/surface interpolation fallback
      rootEl.classList.remove(THEME_VT_ACTIVE_CLASS);
      rootEl.classList.add(THEME_CSS_TRANSITION_CLASS);
      applyUpdate();
      applyDocumentThemeClass(nextIsDark, rootEl, storage);

      if (win) {
        fallbackTimerId = win.setTimeout(() => {
          if (runToken !== activeRunToken) return;
          fallbackTimerId = null;
          clearTransitionClasses(rootEl);
          onSettled?.();
        }, durationMs);
      } else {
        clearTransitionClasses(rootEl);
        onSettled?.();
      }

      return 'css-fallback';
    },

    cleanup(doc, win) {
      activeRunToken += 1;
      clearTimers(win);
      clearTransitionClasses(doc?.documentElement ?? null);
    },
  };
}
