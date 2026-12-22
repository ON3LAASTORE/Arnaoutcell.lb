export const WINTER_THEME_ENABLED = true;

export const HOLIDAY_BANNER_MESSAGE_EN =
  '❄️ Merry Christmas & Happy New Year from ON ALAA STORE ❄️';

export const HOLIDAY_BANNER_MESSAGE_AR =
  '❄️ ميلاد مجيد وسنة جديدة سعيدة من ON ALAA STORE ❄️';

export const SNOWFALL_PREF_STORAGE_KEY = 'oaa_winter_snowfall_enabled';

/**
 * Returns the localized holiday greeting text for the top winter banner.
 */
export function resolveHolidayBannerText(lang: 'en' | 'ar'): string {
  return lang === 'ar' ? HOLIDAY_BANNER_MESSAGE_AR : HOLIDAY_BANNER_MESSAGE_EN;
}

/**
 * Determines whether decorative winter animations (snowfall/shimmer) should run.
 */
export function shouldAnimateWinterEffects(
  prefersReducedMotion: boolean,
  enabled: boolean = WINTER_THEME_ENABLED
): boolean {
  return Boolean(enabled) && !prefersReducedMotion;
}

/**
 * Reads persisted snowfall preference safely (defaults to enabled during winter theme).
 */
export function parseStoredSnowfallPref(raw: string | null | undefined): boolean {
  if (raw === '0' || raw === 'false') return false;
  return true;
}

/**
 * Accessible label for the optional snowfall toggle control in the holiday banner.
 */
export function resolveSnowfallToggleLabel(
  isSnowEnabled: boolean,
  lang: 'en' | 'ar'
): string {
  if (lang === 'ar') {
    return isSnowEnabled ? 'إيقاف تساقط الثلج' : 'تشغيل تساقط الثلج';
  }
  return isSnowEnabled ? 'Pause snow' : 'Show snow';
}
