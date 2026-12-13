import React, { useEffect } from 'react';
import Lenis from 'lenis';

interface SmoothScrollControllerProps {
  enabled?: boolean;
  resetKey?: string;
}

/**
 * Lightweight desktop smooth wheel scrolling powered by Lenis.
 * Automatically disabled for touch devices, SSR, and prefers-reduced-motion users.
 */
export const SmoothScrollController: React.FC<SmoothScrollControllerProps> = ({
  enabled = true,
  resetKey,
}) => {
  const lenisRef = React.useRef<Lenis | null>(null);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !window.matchMedia) return;

    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointerMq = window.matchMedia('(hover: hover) and (pointer: fine)');

    const mountOrDestroy = () => {
      const allowSmooth = !motionMq.matches && pointerMq.matches;
      if (!allowSmooth) {
        if (lenisRef.current) {
          lenisRef.current.destroy();
          lenisRef.current = null;
        }
        return;
      }

      if (!lenisRef.current) {
        lenisRef.current = new Lenis({
          duration: 1.05,
          easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
          smoothWheel: true,
          syncTouch: false,
          wheelMultiplier: 0.95,
          autoRaf: true,
        });
      }
    };

    mountOrDestroy();
    motionMq.addEventListener('change', mountOrDestroy);
    pointerMq.addEventListener('change', mountOrDestroy);

    return () => {
      motionMq.removeEventListener('change', mountOrDestroy);
      pointerMq.removeEventListener('change', mountOrDestroy);
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
      }
    };
  }, [enabled]);

  useEffect(() => {
    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { immediate: true, force: true });
      lenisRef.current.resize();
    }
  }, [resetKey]);

  return null;
};
