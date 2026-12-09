import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_VIEWPORT_ROOT_MARGIN,
  DEFAULT_INTERSECTION_THRESHOLD,
  observeElementInViewport,
  getActiveObserverPoolSize,
  isAboveTheFold,
  resolveImageSource,
  getRecommendedRootMargin,
  isInlineMediaUrl,
  resolveLazyImageSyncDecision,
} from './lazyLoadingHelpers';

test('strict viewport constants default to 0px rootMargin and 0.01 threshold', () => {
  assert.equal(DEFAULT_VIEWPORT_ROOT_MARGIN, '0px');
  assert.equal(DEFAULT_INTERSECTION_THRESHOLD, 0.01);
});

test('isAboveTheFold correctly flags critical initial items', () => {
  // Default limit = 2
  assert.equal(isAboveTheFold({ index: 0 }), true);
  assert.equal(isAboveTheFold({ index: 1 }), true);
  assert.equal(isAboveTheFold({ index: 2 }), false);
  assert.equal(isAboveTheFold({ index: 5 }), false);

  // Custom limit = 4 (e.g. desktop hero grid)
  assert.equal(isAboveTheFold({ index: 3, viewportItemLimit: 4 }), true);
  assert.equal(isAboveTheFold({ index: 4, viewportItemLimit: 4 }), false);
});

test('resolveImageSource rejects external URLs and resolves empty strings cleanly to local fallback', () => {
  const fallback = '/images/flagship_phone_studio_1796822590299.jpg';

  assert.equal(
    resolveImageSource('/images/pro_laptop_studio_1796822590428.jpg', fallback),
    '/images/pro_laptop_studio_1796822590428.jpg'
  );
  assert.equal(
    resolveImageSource('https://images.unsplash.com/photo-1695048133142-1a20484d2569?w=800&q=80', fallback),
    fallback
  );
  assert.equal(resolveImageSource('', fallback), fallback);
  assert.equal(resolveImageSource('   ', fallback), fallback);
  assert.equal(resolveImageSource(null, fallback), fallback);
  assert.equal(resolveImageSource(undefined, fallback), fallback);
});

test('getRecommendedRootMargin adjusts margin for mobile flick scroll', () => {
  assert.equal(getRecommendedRootMargin(false), '200px 0px');
  assert.equal(getRecommendedRootMargin(true), '300px 0px');
});

test('observeElementInViewport defers loading until element intersects viewport and shares observer pool', () => {
  const instances: Array<{
    callback: IntersectionObserverCallback;
    options?: IntersectionObserverInit;
    observed: Set<Element>;
    unobserved: Element[];
    disconnected: boolean;
  }> = [];

  class MockIntersectionObserver {
    callback: IntersectionObserverCallback;
    options?: IntersectionObserverInit;
    observed = new Set<Element>();
    unobserved: Element[] = [];
    disconnected = false;

    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      this.callback = callback;
      this.options = options;
      instances.push(this);
    }
    observe(el: Element) {
      this.observed.add(el);
    }
    unobserve(el: Element) {
      this.observed.delete(el);
      this.unobserved.push(el);
    }
    disconnect() {
      this.disconnected = true;
      this.observed.clear();
    }
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
    get root() {
      return this.options?.root ?? null;
    }
    get rootMargin() {
      return this.options?.rootMargin ?? '0px';
    }
    get thresholds() {
      return [0.01];
    }
  }

  const elA = { id: 'card-a' } as unknown as Element;
  const elB = { id: 'card-b' } as unknown as Element;
  let loadedA = 0;
  let loadedB = 0;

  const cleanupA = observeElementInViewport(
    elA,
    { rootMargin: '0px', threshold: 0.01 },
    () => {
      loadedA += 1;
    },
    MockIntersectionObserver as unknown as typeof IntersectionObserver
  );
  const cleanupB = observeElementInViewport(
    elB,
    { rootMargin: '0px', threshold: 0.01 },
    () => {
      loadedB += 1;
    },
    MockIntersectionObserver as unknown as typeof IntersectionObserver
  );

  // Shares a single IntersectionObserver instance across elements with matching config
  assert.equal(instances.length, 1);
  assert.equal(getActiveObserverPoolSize(), 1);
  assert.equal(instances[0].options?.rootMargin, '0px');

  // Non-intersecting entry does not trigger loading
  instances[0].callback(
    [{ target: elA, isIntersecting: false, intersectionRatio: 0 } as IntersectionObserverEntry],
    instances[0] as unknown as IntersectionObserver
  );
  assert.equal(loadedA, 0);
  assert.equal(loadedB, 0);

  // Intersecting entry triggers elA once and un-observes it
  instances[0].callback(
    [{ target: elA, isIntersecting: true, intersectionRatio: 0.5 } as IntersectionObserverEntry],
    instances[0] as unknown as IntersectionObserver
  );
  assert.equal(loadedA, 1);
  assert.equal(loadedB, 0);
  assert.equal(instances[0].unobserved.includes(elA), true);
  assert.equal(instances[0].disconnected, false);

  // Unmounting elB cleans up the shared observer completely
  cleanupA();
  cleanupB();
  assert.equal(instances[0].disconnected, true);
  assert.equal(getActiveObserverPoolSize(), 0);
});

test('observeElementInViewport invokes callback immediately when IntersectionObserver is unavailable', () => {
  const el = { id: 'fallback-el' } as unknown as Element;
  let calls = 0;
  const cleanup = observeElementInViewport(el, {}, () => {
    calls += 1;
  }, undefined);
  assert.equal(calls, 1);
  assert.doesNotThrow(() => cleanup());
});

test('resolveLazyImageSyncDecision preserves loaded/fallback state when primary URL is unchanged and resets only on real src change', () => {
  assert.equal(isInlineMediaUrl('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.equal(isInlineMediaUrl('/images/phone.jpg'), false);

  // Unchanged primary candidate keeps already-loaded image visible and retains fallback candidateIndex
  const unchangedCached = resolveLazyImageSyncDecision({
    currentSrc: '/images/phone.jpg',
    nextPrimaryCandidate: '/images/phone.jpg',
    lastPrimaryCandidate: '/images/phone.jpg',
    isDomImageLoaded: true,
    candidateIndex: 0,
    currentIsLoaded: true,
  });
  assert.equal(unchangedCached.shouldResetQueue, false);
  assert.equal(unchangedCached.nextIsLoaded, true);

  const unchangedFallback = resolveLazyImageSyncDecision({
    currentSrc: '/assets/fallback-phone.jpg',
    nextPrimaryCandidate: 'https://cdn.example.com/missing.jpg',
    lastPrimaryCandidate: 'https://cdn.example.com/missing.jpg',
    isDomImageLoaded: true,
    candidateIndex: 1,
    currentIsLoaded: true,
  });
  assert.equal(unchangedFallback.shouldResetQueue, false);
  assert.equal(unchangedFallback.nextSrc, '/assets/fallback-phone.jpg');
  assert.equal(unchangedFallback.nextCandidateIndex, 1);
  assert.equal(unchangedFallback.nextIsLoaded, true);

  // Changing primary src resets queue and marks data/blob immediately loaded
  const swappedToDataUri = resolveLazyImageSyncDecision({
    currentSrc: '/images/old.jpg',
    nextPrimaryCandidate: 'data:image/png;base64,iVBORw0',
    lastPrimaryCandidate: '/images/old.jpg',
    isDomImageLoaded: true,
    candidateIndex: 0,
    currentIsLoaded: true,
  });
  assert.equal(swappedToDataUri.shouldResetQueue, true);
  assert.equal(swappedToDataUri.nextCandidateIndex, 0);
  assert.equal(swappedToDataUri.nextIsLoaded, true);

  // Changing primary src to a brand-new remote URL prepares loading state
  const swappedToRemote = resolveLazyImageSyncDecision({
    currentSrc: '/images/old.jpg',
    nextPrimaryCandidate: '/images/new.jpg',
    lastPrimaryCandidate: '/images/old.jpg',
    isDomImageLoaded: true,
    candidateIndex: 1,
    currentIsLoaded: true,
  });
  assert.equal(swappedToRemote.shouldResetQueue, true);
  assert.equal(swappedToRemote.nextSrc, '/images/new.jpg');
  assert.equal(swappedToRemote.nextCandidateIndex, 0);
  assert.equal(swappedToRemote.nextIsLoaded, false);
});

