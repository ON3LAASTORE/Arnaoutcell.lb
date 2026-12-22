import React from 'react';
import { WINTER_THEME_ENABLED } from '../utils/winterThemeHelpers';

export interface WinterAccentProps {
  className?: string;
  size?: 'xs' | 'sm' | 'md';
}

const SIZE_CLASSES: Record<NonNullable<WinterAccentProps['size']>, string> = {
  xs: 'text-[11px] leading-none',
  sm: 'text-xs leading-none',
  md: 'text-sm leading-none',
};

/**
 * Subtle decorative snowflake glyph tied to the global WINTER_THEME_ENABLED flag.
 * Set WINTER_THEME_ENABLED = false in winterThemeHelpers.ts to remove all accents site-wide.
 */
export const WinterAccent: React.FC<WinterAccentProps> = ({
  className = '',
  size = 'sm',
}) => {
  if (!WINTER_THEME_ENABLED) {
    return null;
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-block select-none opacity-85 pointer-events-none ${SIZE_CLASSES[size]} ${className}`.trim()}
    >
      ❄️
    </span>
  );
};

export default WinterAccent;
