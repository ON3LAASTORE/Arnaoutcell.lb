import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_CSS_TRANSITION_CLASS,
  THEME_STORAGE_KEY,
  THEME_TRANSITION_DURATION_MS,
  THEME_VT_ACTIVE_CLASS,
  applyDocumentThemeClass,
  computeMaxRevealRadius,
  createThemeTransitionController,
  getThemeTransitionOrigin,
  shouldAnimateThemeSwitch,
  ThemeRootTarget,
  ThemeTransitionDocumentLike,
  ThemeTransitionWindowLike,
} from './themeTransitionHelpers';

function createMockRoot(): ThemeRootTarget & { classes: Set<string>; vars: Record<string, string> } {
  const classes = new Set<string>();
  const vars: Record<string, string> = {};
  return {
    classes,
    vars,
    dataset: {},
    classList: {
      add: (...tokens: string[]) => tokens.forEach((t) => classes.add(t)),
      remove: (...tokens: string[]) => tokens.forEach((t) => classes.delete(t)),
    },
    style: {
      setProperty: (name: string, value: string) => {
        vars[name] = value;
      },
      removeProperty: (name: string) => {
        delete vars[name];
      },
    },
  };
}

function createMockStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

function createFakeWindow(reducedMotion = false): ThemeTransitionWindowLike & {
  flushAllTimers: () => void;
  pendingCount: () => number;
} {
  let nextId = 1;
  const timers = new Map<number, () => void>();
  return {
    innerWidth: 1440,
    innerHeight: 900,
    matchMedia: (query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reducedMotion : false,
    }),
    setTimeout: (cb: () => void) => {
      const id = nextId++;
      timers.set(id, cb);
      return id;
    },
    clearTimeout: (id: number) => {
      timers.delete(id);
    },
    pendingCount: () => timers.size,
    flushAllTimers: () => {
      const callbacks = Array.from(timers.values());
      timers.clear();
      callbacks.forEach((cb) => cb());
    },
  };
}

test('computeMaxRevealRadius calculates exact corner hypotenuse', () => {
  assert.equal(computeMaxRevealRadius(0, 0, 300, 400), 500);
  assert.equal(computeMaxRevealRadius(1440, 0, 1440, 900), Math.ceil(Math.hypot(1440, 900)));
});

test('getThemeTransitionOrigin extracts center from element rect, pointer coords, or defaults to viewport center', () => {
  const fromEl = getThemeTransitionOrigin(
    {
      getBoundingClientRect: () => ({ left: 1000, top: 20, width: 40, height: 20 }),
    },
    { width: 1440, height: 900 }
  );
  assert.equal(fromEl.x, 1020);
  assert.equal(fromEl.y, 30);
  assert.equal(fromEl.radius, Math.ceil(Math.hypot(1020, 870)));

  const fromCoords = getThemeTransitionOrigin({ x: 200, y: 150 }, { width: 1000, height: 800 });
  assert.equal(fromCoords.x, 200);
  assert.equal(fromCoords.y, 150);

  const fallbackCenter = getThemeTransitionOrigin(undefined, { width: 1200, height: 800 });
  assert.equal(fallbackCenter.x, 600);
  assert.equal(fallbackCenter.y, 400);
});

test('shouldAnimateThemeSwitch respects prefers-reduced-motion media query', () => {
  assert.equal(shouldAnimateThemeSwitch(createFakeWindow(false)), true);
  assert.equal(shouldAnimateThemeSwitch(createFakeWindow(true)), false);
  assert.equal(shouldAnimateThemeSwitch(null), true);
});

test('applyDocumentThemeClass syncs .dark class, dataset.theme, and storage', () => {
  const root = createMockRoot();
  const storage = createMockStorage();

  applyDocumentThemeClass(true, root, storage);
  assert.equal(root.classes.has('dark'), true);
  assert.equal(root.dataset?.theme, 'dark');
  assert.equal(storage.map.get(THEME_STORAGE_KEY), 'dark');

  applyDocumentThemeClass(false, root, storage);
  assert.equal(root.classes.has('dark'), false);
  assert.equal(root.dataset?.theme, 'light');
  assert.equal(storage.map.get(THEME_STORAGE_KEY), 'light');
});

test('controller uses startViewTransition when supported and cleans up on finish', async () => {
  const root = createMockRoot();
  const storage = createMockStorage();
  const win = createFakeWindow(false);
  let resolveFinished!: () => void;
  const finishedPromise = new Promise<void>((resolve) => {
    resolveFinished = resolve;
  });

  let updatedState = false;
  let settledCount = 0;

  const doc: ThemeTransitionDocumentLike = {
    documentElement: root,
    startViewTransition: (cb) => {
      cb();
      return { finished: finishedPromise };
    },
  };

  const controller = createThemeTransitionController(THEME_TRANSITION_DURATION_MS);
  const mode = controller.run({
    nextIsDark: true,
    applyUpdate: () => {
      updatedState = true;
    },
    source: { x: 1320, y: 48 },
    doc,
    win,
    storage,
    onSettled: () => {
      settledCount += 1;
    },
  });

  assert.equal(mode, 'view-transition');
  assert.equal(updatedState, true);
  assert.equal(root.classes.has('dark'), true);
  assert.equal(root.classes.has(THEME_VT_ACTIVE_CLASS), true);
  assert.equal(root.vars['--theme-transition-x'], '1320px');
  assert.equal(root.vars['--theme-transition-y'], '48px');
  assert.equal(settledCount, 0);

  resolveFinished();
  await finishedPromise;
  // Microtask flush
  await Promise.resolve();

  assert.equal(root.classes.has(THEME_VT_ACTIVE_CLASS), false);
  assert.equal(root.vars['--theme-transition-x'], undefined);
  assert.equal(settledCount, 1);
});

test('controller falls back to CSS transition class when startViewTransition is unavailable and handles rapid toggles', () => {
  const root = createMockRoot();
  const storage = createMockStorage();
  const win = createFakeWindow(false);
  const doc: ThemeTransitionDocumentLike = {
    documentElement: root,
  };

  let dark = false;
  let settled = 0;
  const controller = createThemeTransitionController(400);

  const mode1 = controller.run({
    nextIsDark: true,
    applyUpdate: () => {
      dark = true;
    },
    doc,
    win,
    storage,
    onSettled: () => {
      settled += 1;
    },
  });

  assert.equal(mode1, 'css-fallback');
  assert.equal(dark, true);
  assert.equal(root.classes.has('dark'), true);
  assert.equal(root.classes.has(THEME_CSS_TRANSITION_CLASS), true);
  assert.equal(win.pendingCount(), 1);

  // Rapid second toggle replaces the pending timer without premature cleanup
  const mode2 = controller.run({
    nextIsDark: false,
    applyUpdate: () => {
      dark = false;
    },
    doc,
    win,
    storage,
    onSettled: () => {
      settled += 1;
    },
  });

  assert.equal(mode2, 'css-fallback');
  assert.equal(dark, false);
  assert.equal(root.classes.has('dark'), false);
  assert.equal(win.pendingCount(), 1);
  assert.equal(settled, 0);

  win.flushAllTimers();
  assert.equal(root.classes.has(THEME_CSS_TRANSITION_CLASS), false);
  assert.equal(settled, 1);
});

test('controller bypasses animations when prefers-reduced-motion is enabled', () => {
  const root = createMockRoot();
  const storage = createMockStorage();
  const win = createFakeWindow(true);
  let startVtCalled = false;

  const doc: ThemeTransitionDocumentLike = {
    documentElement: root,
    startViewTransition: () => {
      startVtCalled = true;
      return { finished: Promise.resolve() };
    },
  };

  const controller = createThemeTransitionController();
  const mode = controller.run({
    nextIsDark: true,
    applyUpdate: () => {},
    doc,
    win,
    storage,
  });

  assert.equal(mode, 'reduced-motion');
  assert.equal(startVtCalled, false);
  assert.equal(root.classes.has('dark'), true);
  assert.equal(root.classes.has(THEME_VT_ACTIVE_CLASS), false);
  assert.equal(root.classes.has(THEME_CSS_TRANSITION_CLASS), false);
});
