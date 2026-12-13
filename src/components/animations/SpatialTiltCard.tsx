import React, { useEffect, useRef, useState } from 'react';
import { computeSpatialCardTransform } from '../../utils/visualEffectsHelpers';

interface SpatialTiltCardProps {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
  scaleOnHover?: number;
  glowColor?: string;
  showRimGlow?: boolean;
  disabled?: boolean;
  testId?: string;
}

export const SpatialTiltCard: React.FC<SpatialTiltCardProps> = ({
  children,
  className = '',
  maxTilt = 5,
  scaleOnHover = 1.015,
  glowColor = 'rgba(0, 122, 255, 0.16)',
  showRimGlow = true,
  disabled = false,
  testId,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);

  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const [hoverSupported, setHoverSupported] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const hoverMq = window.matchMedia('(hover: hover) and (pointer: fine)');

    const sync = () => {
      setReducedMotion(motionMq.matches);
      setHoverSupported(hoverMq.matches);
    };

    sync();
    motionMq.addEventListener('change', sync);
    hoverMq.addEventListener('change', sync);
    return () => {
      motionMq.removeEventListener('change', sync);
      hoverMq.removeEventListener('change', sync);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const canTilt = !disabled && hoverSupported && !reducedMotion;

  const applyTransform = (pointerX: number, pointerY: number, isHovered: boolean) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const next = computeSpatialCardTransform({
      pointerX,
      pointerY,
      width: rect.width,
      height: rect.height,
      maxTiltDeg: maxTilt,
      scaleOnHover,
      hoverSupported,
      reducedMotion,
      isHovered,
    });

    el.style.transform = next.transform;
    if (glowRef.current) {
      glowRef.current.style.opacity = String(next.glowOpacity);
      glowRef.current.style.background = `radial-gradient(280px circle at ${next.glowXPercent}% ${next.glowYPercent}%, ${glowColor}, transparent 72%)`;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canTilt || e.pointerType !== 'mouse' || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = window.requestAnimationFrame(() => {
      applyTransform(x, y, true);
      rafRef.current = null;
    });
  };

  const handlePointerLeave = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    applyTransform(0, 0, false);
  };

  return (
    <div
      ref={cardRef}
      data-testid={testId}
      data-spatial-tilt={canTilt ? 'active' : 'static'}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`oaa-spatial-card relative [transform-style:preserve-3d] ${className}`}
    >
      {children}
      {showRimGlow && canTilt && (
        <div
          ref={glowRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 rounded-[inherit] opacity-0 transition-opacity duration-300"
        />
      )}
    </div>
  );
};
