import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { resolvePageTransitionConfig } from '../../utils/visualEffectsHelpers';

interface PageTransitionShellProps {
  viewKey: string;
  children: React.ReactNode;
  className?: string;
}

export const PageTransitionShell: React.FC<PageTransitionShellProps> = ({
  viewKey,
  children,
  className = '',
}) => {
  const motionReduced = Boolean(useReducedMotion());
  const [mediaReduced, setMediaReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setMediaReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const prefersReducedMotion = motionReduced || mediaReduced;
  const config = resolvePageTransitionConfig({
    reducedMotion: prefersReducedMotion,
  });

  return (
    <motion.div
      key={viewKey}
      data-testid="page-transition-shell"
      data-view={viewKey}
      data-transition-mode={prefersReducedMotion ? 'reduced' : 'smooth'}
      initial={prefersReducedMotion ? false : { opacity: config.initialOpacity, y: config.initialY }}
      animate={{ opacity: config.animateOpacity, y: config.animateY }}
      transition={
        prefersReducedMotion
          ? { duration: 0 }
          : {
              duration: config.durationSec,
              ease: [0.16, 1, 0.3, 1],
            }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
};
