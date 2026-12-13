import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { resolveScrollRevealConfig } from '../../utils/visualEffectsHelpers';

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  index?: number;
  delaySec?: number;
  staggerSec?: number;
  yOffsetPx?: number;
  testId?: string;
}

export const ScrollReveal: React.FC<ScrollRevealProps> = ({
  children,
  className = '',
  index = 0,
  delaySec = 0,
  staggerSec = 0.055,
  yOffsetPx = 16,
  testId,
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
  const config = resolveScrollRevealConfig({
    index,
    reducedMotion: prefersReducedMotion,
    baseDelaySec: delaySec,
    staggerSec,
    yOffsetPx,
  });

  return (
    <motion.div
      data-testid={testId}
      data-scroll-reveal={prefersReducedMotion ? 'reduced' : 'active'}
      initial={prefersReducedMotion ? false : { opacity: config.initialOpacity, y: config.initialY }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={
        prefersReducedMotion
          ? { duration: 0 }
          : {
              duration: config.durationSec,
              delay: config.delaySec,
              ease: [0.16, 1, 0.3, 1],
            }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
};
