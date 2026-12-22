import React from 'react';
import {
  WINTER_THEME_ENABLED,
  resolveHolidayBannerText,
  resolveSnowfallToggleLabel,
} from '../utils/winterThemeHelpers';

export interface WinterThemeBannerProps {
  lang: 'en' | 'ar';
  snowfallEnabled?: boolean;
  onToggleSnowfall?: () => void;
}

/**
 * Isolated seasonal holiday announcement bar rendered at the very top of the page,
 * above AnnouncementBar and the sticky Navbar. Non-sticky so sticky header offsets stay intact.
 */
export const WinterThemeBanner: React.FC<WinterThemeBannerProps> = ({
  lang,
  snowfallEnabled = true,
  onToggleSnowfall,
}) => {
  if (!WINTER_THEME_ENABLED) {
    return null;
  }

  const message = resolveHolidayBannerText(lang);
  const toggleLabel = resolveSnowfallToggleLabel(snowfallEnabled, lang);

  return (
    <div
      role="region"
      data-testid="winter-holiday-banner"
      aria-label={
        lang === 'ar'
          ? 'تهنئة موسم الأعياد من ON ALAA STORE'
          : 'Holiday greeting from ON ALAA STORE'
      }
      className="winter-banner-surface relative z-50 w-full text-white border-b border-[#7DD3FC]/30 overflow-hidden"
    >
      {/* Lightweight frosted sheen overlay (paused under prefers-reduced-motion) */}
      <div
        aria-hidden="true"
        className="winter-banner-shimmer pointer-events-none absolute inset-0"
      />

      <div className="relative z-10 max-w-7xl mx-auto px-2 sm:px-6 lg:px-8 py-1.5 sm:py-2 flex items-center justify-center gap-3 min-h-[34px] sm:min-h-[38px]">
        <p className="text-[10px] sm:text-[13px] font-semibold tracking-normal sm:tracking-wide text-center leading-snug text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.28)] whitespace-nowrap sm:whitespace-normal">
          {message}
        </p>

        {onToggleSnowfall && (
          <button
            type="button"
            data-testid="winter-snow-toggle"
            aria-pressed={snowfallEnabled}
            aria-label={toggleLabel}
            onClick={onToggleSnowfall}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white/12 hover:bg-white/22 text-[#E0F2FE] border border-[#BAE6FD]/30 backdrop-blur-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7DD3FC]"
          >
            <span aria-hidden="true" className="leading-none">
              ❄️
            </span>
            <span>{toggleLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
};

export default WinterThemeBanner;
