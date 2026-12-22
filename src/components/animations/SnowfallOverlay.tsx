import React, { useEffect, useRef } from 'react';
import {
  createSnowflakes,
  Snowflake,
  stepSnowflake,
} from '../../utils/snowfallHelpers';

export interface SnowfallOverlayProps {
  /** Number of snowflakes on desktop (automatically scaled on mobile) */
  density?: number;
  /** Snow color (supports hex, rgb, rgba) */
  color?: string;
  /** Base downward speed multiplier */
  speed?: number;
  /** Optional extra Tailwind classes */
  className?: string;
}

export const SnowfallOverlay: React.FC<SnowfallOverlayProps> = ({
  density = 55,
  color = '#ffffff',
  speed = 1,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    let animationFrameId = 0;
    let isRunning = false;
    let snowflakes: Snowflake[] = [];
    let width = window.innerWidth;
    let height = window.innerHeight;

    const syncCanvasDimensions = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      snowflakes = createSnowflakes(width, height, density, speed);
    };

    const stopAnimation = () => {
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = 0;
      }
      isRunning = false;
      ctx.clearRect(0, 0, width, height);
    };

    let tick = 0;
    let lastDrawTime = 0;
    const minFrameMs = 32;
    const render = (now = 0) => {
      if (!isRunning) return;
      if (document.hidden) {
        animationFrameId = 0;
        return;
      }
      if (now - lastDrawTime >= minFrameMs) {
        lastDrawTime = now;
        tick += 0.03;
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = color;

        for (const flake of snowflakes) {
          stepSnowflake(flake, tick, width, height);

          ctx.beginPath();
          ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
          ctx.globalAlpha = flake.opacity;
          ctx.fill();
        }

        ctx.globalAlpha = 1;
      }
      animationFrameId = requestAnimationFrame(render);
    };

    const startAnimation = () => {
      if (motionQuery?.matches || document.hidden) {
        stopAnimation();
        return;
      }
      if (isRunning) return;
      isRunning = true;
      lastDrawTime = 0;
      syncCanvasDimensions();
      animationFrameId = requestAnimationFrame(render);
    };

    const handleResize = () => {
      if (!isRunning) return;
      syncCanvasDimensions();
    };

    const handleMotionPreferenceChange = () => {
      if (motionQuery?.matches) {
        stopAnimation();
      } else {
        startAnimation();
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopAnimation();
      } else {
        startAnimation();
      }
    };

    window.addEventListener('resize', handleResize);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (motionQuery) {
      motionQuery.addEventListener?.('change', handleMotionPreferenceChange);
    }

    startAnimation();

    return () => {
      stopAnimation();
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (motionQuery) {
        motionQuery.removeEventListener?.('change', handleMotionPreferenceChange);
      }
    };
  }, [density, color, speed]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="snowfall-overlay"
      className={`pointer-events-none fixed inset-0 z-30 h-full w-full ${className}`.trim()}
    />
  );
};

export default SnowfallOverlay;
