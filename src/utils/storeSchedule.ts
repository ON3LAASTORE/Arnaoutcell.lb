/**
 * Store Opening Hours & Real-time Schedule Utilities
 * 
 * Target Schedule:
 * ON AlAA STORE — Online Store based in Chouf, Lebanon
 * Open daily 10:00 AM – 10:00 PM (12 hours continuous, 7 days a week)
 * Timezone: Asia/Beirut (Lebanon Standard Time / Daylight Time)
 */

import type { StoreHolidayHourEntry, StoreOpeningSchedule } from '../types/index.ts';

export const DEFAULT_STORE_OPEN_TIME = '10:00';
export const DEFAULT_STORE_CLOSE_TIME = '22:00';

export interface ScheduleCalculationResult {
  isOpen: boolean;
  durationHours: number;
  openMinutes: number;
  closeMinutes: number;
  spansMidnight: boolean;
  statusBadgeEn: string;
  statusBadgeAr: string;
  nextEventTextEn: string;
  nextEventTextAr: string;
  formattedHoursEn: string;
  formattedHoursAr: string;
  currentLebanonTime: string;
  currentLebanonTimeFormatted: string;
  currentMinutes: number;
  minutesUntilChange: number;
  timeRemainingTextEn: string;
  timeRemainingTextAr: string;
  operatingHoursLabel: string;
  operatingHoursLabelAr: string;
}

/**
 * Parses time string like "08:00" or "8:00 AM" into total minutes from midnight (0 - 1439)
 */
export function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  
  // Format "08:00" or "01:00" or "8:00 AM"
  const colonMatch = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (colonMatch) {
    let hours = parseInt(colonMatch[1], 10);
    const minutes = parseInt(colonMatch[2], 10);
    const meridiem = colonMatch[3]?.toUpperCase();

    if (meridiem === 'PM' && hours < 12) hours += 12;
    if (meridiem === 'AM' && hours === 12) hours = 0;

    return hours * 60 + minutes;
  }

  return 0;
}

/**
 * Calculates continuous operating duration in hours.
 * For example:
 * - Open 10:00 (10 AM) to Close 01:00 (1 AM next day):
 *   openMinutes = 600 (10h), closeMinutes = 60 (1h)
 *   Duration = (1440 - 600) + 60 = 840 + 60 = 900 minutes = 15.0 hours
 */
export function calculateScheduleDuration(openTime: string, closeTime: string): { durationHours: number; spansMidnight: boolean } {
  const openMinutes = parseTimeToMinutes(openTime);
  const closeMinutes = parseTimeToMinutes(closeTime);

  let totalMinutes = 0;
  let spansMidnight = false;

  if (closeMinutes <= openMinutes) {
    // Spans past midnight
    spansMidnight = true;
    totalMinutes = (1440 - openMinutes) + closeMinutes;
  } else {
    totalMinutes = closeMinutes - openMinutes;
  }

  const durationHours = Math.round((totalMinutes / 60) * 10) / 10;
  return { durationHours, spansMidnight };
}

/**
 * Formats 24h string "10:00" to "10:00 AM" and "01:00" to "1:00 AM"
 */
export function formatTimeDisplay(timeStr: string, lang: 'en' | 'ar' = 'en'): string {
  const mins = parseTimeToMinutes(timeStr);
  const hours24 = Math.floor(mins / 60);
  const minutes = mins % 60;

  const hours12 = hours24 % 12 || 12;
  const ampm = hours24 < 12 ? (lang === 'ar' ? 'ص' : 'AM') : (lang === 'ar' ? 'م' : 'PM');
  const minPad = `:${minutes.toString().padStart(2, '0')}`;

  return `${hours12}${minPad} ${ampm}`;
}

/**
 * Gets current hour, minute and formatted time string in Lebanon timezone (Asia/Beirut)
 */
export function getLebanonTimeParts(now: Date = new Date(), timezone = 'Asia/Beirut'): {
  currentMinutes: number;
  formatted12h: string;
  hour: number;
  minute: number;
} {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const hPart = parts.find((p) => p.type === 'hour')?.value;
    const mPart = parts.find((p) => p.type === 'minute')?.value;
    if (hPart !== undefined && mPart !== undefined) {
      let h = parseInt(hPart, 10);
      if (h === 24) h = 0;
      const m = parseInt(mPart, 10);
      const currentMinutes = h * 60 + m;

      // 12-hour formatted representation
      const h12 = h % 12 || 12;
      const ampm = h < 12 ? 'AM' : 'PM';
      const formatted12h = `${h12}:${m.toString().padStart(2, '0')} ${ampm}`;

      return { currentMinutes, formatted12h, hour: h, minute: m };
    }
  } catch {
    // Fallback if Intl timeZone not supported
  }

  const h = now.getHours();
  const m = now.getMinutes();
  const h12 = h % 12 || 12;
  const ampm = h < 12 ? 'AM' : 'PM';
  return {
    currentMinutes: h * 60 + m,
    formatted12h: `${h12}:${m.toString().padStart(2, '0')} ${ampm}`,
    hour: h,
    minute: m,
  };
}

/**
 * Checks if the store is currently open based on target timezone (Asia/Beirut).
 * Handles overnight schedules accurately so 12:30 AM is recognized as OPEN when closing is 1:00 AM.
 * Calculates remaining time until closing or opening.
 */
export function checkStoreOpenStatus(
  schedule?: Partial<StoreOpeningSchedule>,
  now: Date = new Date()
): ScheduleCalculationResult {
  const openTime = schedule?.openTime || DEFAULT_STORE_OPEN_TIME;
  const closeTime = schedule?.closeTime || DEFAULT_STORE_CLOSE_TIME;
  const timezone = schedule?.timezone || 'Asia/Beirut';
  const daysOpenEn = schedule?.daysOpenEn || 'Monday – Sunday';
  const daysOpenAr = schedule?.daysOpenAr || 'الإثنين – الأحد';

  const { durationHours, spansMidnight } = calculateScheduleDuration(openTime, closeTime);
  const openMinutes = parseTimeToMinutes(openTime);
  const closeMinutes = parseTimeToMinutes(closeTime);

  // Get current hour and minute in configured store timezone (Asia/Beirut)
  const { currentMinutes, formatted12h } = getLebanonTimeParts(now, timezone);

  let isOpen = false;
  let minutesUntilChange = 0;

  if (spansMidnight) {
    // Open from openMinutes (e.g. 600 = 10:00 AM) through midnight (1440) until closeMinutes (e.g. 60 = 1:00 AM)
    if (currentMinutes >= openMinutes) {
      // Current time is between 10:00 AM and 11:59 PM
      isOpen = true;
      minutesUntilChange = (1440 - currentMinutes) + closeMinutes;
    } else if (currentMinutes < closeMinutes) {
      // Current time is between 12:00 AM midnight and 1:00 AM closing
      isOpen = true;
      minutesUntilChange = closeMinutes - currentMinutes;
    } else {
      // Current time is between 1:00 AM and 10:00 AM (store is closed)
      isOpen = false;
      minutesUntilChange = openMinutes - currentMinutes;
    }
  } else {
    isOpen = currentMinutes >= openMinutes && currentMinutes < closeMinutes;
    if (isOpen) {
      minutesUntilChange = closeMinutes - currentMinutes;
    } else {
      if (currentMinutes < openMinutes) {
        minutesUntilChange = openMinutes - currentMinutes;
      } else {
        minutesUntilChange = (1440 - currentMinutes) + openMinutes;
      }
    }
  }

  // Format remaining time in hours & minutes
  const remainingHours = Math.floor(minutesUntilChange / 60);
  const remainingMins = minutesUntilChange % 60;

  const timeRemainingTextEn = isOpen
    ? remainingHours > 0
      ? `Closes in ${remainingHours}h ${remainingMins}m`
      : `Closes in ${remainingMins}m`
    : remainingHours > 0
      ? `Opens in ${remainingHours}h ${remainingMins}m`
      : `Opens in ${remainingMins}m`;

  const timeRemainingTextAr = isOpen
    ? remainingHours > 0
      ? `يغلق خلال ${remainingHours} س و ${remainingMins} د`
      : `يغلق خلال ${remainingMins} دقيقة`
    : remainingHours > 0
      ? `يفتح خلال ${remainingHours} س و ${remainingMins} د`
      : `يفتح خلال ${remainingMins} دقيقة`;

  const openDisplayEn = formatTimeDisplay(openTime, 'en');
  const closeDisplayEn = formatTimeDisplay(closeTime, 'en');
  const openDisplayAr = formatTimeDisplay(openTime, 'ar');
  const closeDisplayAr = formatTimeDisplay(closeTime, 'ar');

  const formattedHoursEn = `${daysOpenEn}: ${openDisplayEn} – ${closeDisplayEn}`;
  const formattedHoursAr = `${daysOpenAr}: ${openDisplayAr} – ${closeDisplayAr}`;

  const statusBadgeEn = isOpen
    ? `OPEN NOW • Closes at ${closeDisplayEn}`
    : `CLOSED NOW • Opens at ${openDisplayEn}`;

  const statusBadgeAr = isOpen
    ? `مفتوح الآن • يغلق عند ${closeDisplayAr}`
    : `مغلق الآن • يفتح عند ${openDisplayAr}`;

  const nextEventTextEn = isOpen
    ? `Open today until ${closeDisplayEn} (${durationHours} Hours Daily)`
    : `Opens at ${openDisplayEn} (${durationHours} Hours Daily)`;

  const nextEventTextAr = isOpen
    ? `مفتوح اليوم حتى ${closeDisplayAr} (${durationHours} ساعة يومياً)`
    : `يفتح عند ${openDisplayAr} (${durationHours} ساعة يومياً)`;

  return {
    isOpen,
    durationHours,
    openMinutes,
    closeMinutes,
    spansMidnight,
    statusBadgeEn,
    statusBadgeAr,
    nextEventTextEn,
    nextEventTextAr,
    formattedHoursEn,
    formattedHoursAr,
    currentLebanonTime: formatted12h,
    currentLebanonTimeFormatted: formatted12h,
    currentMinutes,
    minutesUntilChange,
    timeRemainingTextEn,
    timeRemainingTextAr,
    operatingHoursLabel: `Open ${durationHours} hours`,
    operatingHoursLabelAr: `مفتوح ${durationHours} ساعة`,
  };
}

/**
 * Migrates any legacy 8:00 AM / 01:00 AM / 15-hour / 17-hour schedule strings persisted in storage to 10:00 AM – 10:00 PM daily.
 */
export function hasLegacyScheduleText(text?: string): boolean {
  if (!text) return false;
  return /8:00|08:00|09:30|1:00\s*(AM|ص)|01:00|بعد منتصف الليل|1[57]\s*(hours?|hrs?|ساعة)|saida/i.test(text);
}

export function migrateOpeningSchedule(
  savedSchedule: Partial<StoreOpeningSchedule> | undefined,
  defaultSchedule: StoreOpeningSchedule
): StoreOpeningSchedule {
  if (!savedSchedule) return defaultSchedule;

  const isLegacyOpenTime = savedSchedule.openTime === '08:00' || savedSchedule.openTime === '8:00';
  const isLegacyCloseTime =
    (savedSchedule.closeTime === '01:00' || savedSchedule.closeTime === '1:00') &&
    defaultSchedule.closeTime === DEFAULT_STORE_CLOSE_TIME;
  const hasLegacyMsg =
    hasLegacyScheduleText(savedSchedule.customMessageEn) ||
    hasLegacyScheduleText(savedSchedule.customMessageAr);

  return {
    ...defaultSchedule,
    ...savedSchedule,
    openTime: isLegacyOpenTime ? defaultSchedule.openTime : (savedSchedule.openTime || defaultSchedule.openTime),
    closeTime: isLegacyCloseTime ? defaultSchedule.closeTime : (savedSchedule.closeTime || defaultSchedule.closeTime),
    customMessageEn: hasLegacyMsg
      ? defaultSchedule.customMessageEn
      : (savedSchedule.customMessageEn || defaultSchedule.customMessageEn),
    customMessageAr: hasLegacyMsg
      ? defaultSchedule.customMessageAr
      : (savedSchedule.customMessageAr || defaultSchedule.customMessageAr),
  };
}

export interface StoreHoursWidgetViewModel {
  isOpen: boolean;
  statusTitle: string;
  statusShortLabel: string;
  countdownText: string;
  hoursRangeText: string;
  daysRangeText: string;
  durationLabel: string;
  lebanonTimeText: string;
  openDisplay: string;
  closeDisplay: string;
  onlineOrdersLabel: string;
  timezoneLabel: string;
}

export function resolveStoreHoursWidgetData(
  schedule?: Partial<StoreOpeningSchedule>,
  lang: 'en' | 'ar' = 'en',
  now: Date = new Date()
): StoreHoursWidgetViewModel {
  const openTime = schedule?.openTime || DEFAULT_STORE_OPEN_TIME;
  const closeTime = schedule?.closeTime || DEFAULT_STORE_CLOSE_TIME;
  const normalized: Partial<StoreOpeningSchedule> = {
    ...schedule,
    openTime,
    closeTime,
    daysOpenEn: schedule?.daysOpenEn || 'Monday – Sunday',
    daysOpenAr: schedule?.daysOpenAr || 'الإثنين – الأحد',
    timezone: schedule?.timezone || 'Asia/Beirut',
  };
  const calc = checkStoreOpenStatus(normalized, now);
  const openDisplay = formatTimeDisplay(openTime, lang);
  const closeDisplay = formatTimeDisplay(closeTime, lang);
  const hoursRangeText = `${openDisplay} – ${closeDisplay}`;
  const isArabic = lang === 'ar';

  return {
    isOpen: calc.isOpen,
    statusTitle: isArabic
      ? calc.isOpen
        ? 'مفتوح الآن • نستقبل طلباتكم واستفساراتكم'
        : 'مغلق حالياً • العمل يومياً 10:00 ص – 10:00 م'
      : calc.isOpen
        ? 'Open Now • Store & Support Active'
        : 'Closed Now • Open Daily 10:00 AM – 10:00 PM',
    statusShortLabel: isArabic
      ? calc.isOpen
        ? 'مفتوح الآن'
        : 'مغلق الآن'
      : calc.isOpen
        ? 'OPEN NOW'
        : 'CLOSED NOW',
    countdownText: isArabic ? calc.timeRemainingTextAr : calc.timeRemainingTextEn,
    hoursRangeText,
    daysRangeText: isArabic
      ? `${normalized.daysOpenAr} (يومياً)`
      : `${normalized.daysOpenEn} (Daily)`,
    durationLabel: isArabic
      ? `${calc.durationHours} ساعة يومياً`
      : `${calc.durationHours} Hours Daily`,
    lebanonTimeText: isArabic
      ? `توقيت بيروت: ${calc.currentLebanonTimeFormatted}`
      : `Beirut Time: ${calc.currentLebanonTimeFormatted}`,
    openDisplay,
    closeDisplay,
    onlineOrdersLabel: isArabic
      ? 'الطلبات أونلاين متاحة 24/7'
      : 'Online Orders: 24/7',
    timezoneLabel: normalized.timezone || 'Asia/Beirut',
  };
}

export interface ResolvedHolidayHourRow {
  id: string;
  title: string;
  hours: string;
  statusTag: string;
  isClosed: boolean;
}

export const DEFAULT_SPECIAL_HOLIDAY_HOURS: StoreHolidayHourEntry[] = [
  {
    id: 'public-holidays',
    titleEn: 'Public & National Holidays',
    titleAr: 'العطل الرسمية والوطنية',
    hoursEn: '12:00 PM – 8:00 PM',
    hoursAr: '12:00 م – 8:00 م',
    statusTagEn: 'Holiday Hours',
    statusTagAr: 'دوام العطل',
    isClosed: false,
  },
  {
    id: 'eve-holidays',
    titleEn: "Christmas & New Year's Eve",
    titleAr: 'عشية الميلاد ورأس السنة',
    hoursEn: '10:00 AM – 6:00 PM',
    hoursAr: '10:00 ص – 6:00 م',
    statusTagEn: 'Early Close',
    statusTagAr: 'إغلاق مبكر',
    isClosed: false,
  },
  {
    id: 'eid-day-1',
    titleEn: 'Eid Al-Fitr & Eid Al-Adha (Day 1)',
    titleAr: 'أول أيام عيد الفطر والأضحى',
    hoursEn: 'Closed (Online 24/7)',
    hoursAr: 'مغلق — أونلاين 24/7',
    statusTagEn: 'Closed',
    statusTagAr: 'مغلق',
    isClosed: true,
  },
  {
    id: 'eid-days-2-3',
    titleEn: 'Eid Days 2–3 & Holiday Weekends',
    titleAr: 'أيام العيد ٢–٣ وعطل نهاية الأسبوع',
    hoursEn: '11:00 AM – 10:00 PM',
    hoursAr: '11:00 ص – 10:00 م',
    statusTagEn: 'Open',
    statusTagAr: 'مفتوح',
    isClosed: false,
  },
];

export function resolveSpecialHolidayHours(
  schedule?: Partial<StoreOpeningSchedule>,
  lang: 'en' | 'ar' = 'en'
): ResolvedHolidayHourRow[] {
  const source =
    Array.isArray(schedule?.holidayHours) && schedule.holidayHours.length > 0
      ? schedule.holidayHours
      : DEFAULT_SPECIAL_HOLIDAY_HOURS;

  const isArabic = lang === 'ar';

  return source.map((item) => ({
    id: item.id,
    title: isArabic ? item.titleAr : item.titleEn,
    hours: isArabic ? item.hoursAr : item.hoursEn,
    statusTag: isArabic ? item.statusTagAr : item.statusTagEn,
    isClosed: Boolean(item.isClosed),
  }));
}
