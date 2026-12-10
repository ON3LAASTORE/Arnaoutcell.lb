import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTimeToMinutes,
  calculateScheduleDuration,
  checkStoreOpenStatus,
  getLebanonTimeParts,
  formatTimeDisplay,
  migrateOpeningSchedule,
  resolveStoreHoursWidgetData,
  resolveSpecialHolidayHours,
  DEFAULT_SPECIAL_HOLIDAY_HOURS,
} from './storeSchedule.ts';

test('parseTimeToMinutes parses 24h and 12h formats', () => {
  assert.equal(parseTimeToMinutes('10:00'), 600);
  assert.equal(parseTimeToMinutes('22:00'), 1320);
  assert.equal(parseTimeToMinutes('01:00'), 60);
  assert.equal(parseTimeToMinutes('13:30'), 810);
  assert.equal(parseTimeToMinutes('10:00 AM'), 600);
  assert.equal(parseTimeToMinutes('10:00 PM'), 1320);
  assert.equal(parseTimeToMinutes('1:00 AM'), 60);
});

test('formatTimeDisplay formats 24h strings cleanly in EN and AR', () => {
  assert.equal(formatTimeDisplay('10:00', 'en'), '10:00 AM');
  assert.equal(formatTimeDisplay('22:00', 'en'), '10:00 PM');
  assert.equal(formatTimeDisplay('01:00', 'en'), '1:00 AM');
  assert.equal(formatTimeDisplay('10:00', 'ar'), '10:00 ص');
  assert.equal(formatTimeDisplay('22:00', 'ar'), '10:00 م');
});

test('calculateScheduleDuration calculates 12-hour daily operation for 10:00 AM to 10:00 PM', () => {
  const result = calculateScheduleDuration('10:00', '22:00');
  assert.equal(result.durationHours, 12);
  assert.equal(result.spansMidnight, false);
});

test('calculateScheduleDuration handles explicit overnight schedules accurately', () => {
  const result = calculateScheduleDuration('10:00', '01:00');
  assert.equal(result.durationHours, 15);
  assert.equal(result.spansMidnight, true);
});

test('getLebanonTimeParts parses timezone correctly', () => {
  const testDate = new Date('2026-10-15T12:00:00Z');
  const parts = getLebanonTimeParts(testDate, 'UTC');
  assert.equal(parts.hour, 12);
  assert.equal(parts.minute, 0);
  assert.equal(parts.currentMinutes, 720);
});

test('checkStoreOpenStatus defaults to 10:00 AM – 10:00 PM daily (12 hours) and evaluates boundaries', () => {
  // 09:30 AM -> CLOSED, 30m until 10:00 AM open
  const beforeOpenStatus = checkStoreOpenStatus(
    { timezone: 'UTC' },
    new Date('2026-10-16T09:30:00Z')
  );
  assert.equal(beforeOpenStatus.isOpen, false);
  assert.equal(beforeOpenStatus.durationHours, 12);
  assert.equal(beforeOpenStatus.openMinutes, 600);
  assert.equal(beforeOpenStatus.closeMinutes, 1320);
  assert.equal(beforeOpenStatus.minutesUntilChange, 30);
  assert.ok(beforeOpenStatus.statusBadgeEn.includes('10:00 AM'));
  assert.equal(beforeOpenStatus.formattedHoursEn, 'Monday – Sunday: 10:00 AM – 10:00 PM');

  // 10:00 AM -> OPEN (exact opening boundary)
  const exactOpenStatus = checkStoreOpenStatus(
    { timezone: 'UTC' },
    new Date('2026-10-16T10:00:00Z')
  );
  assert.equal(exactOpenStatus.isOpen, true);
  assert.equal(exactOpenStatus.minutesUntilChange, 720);

  // 09:30 PM (21:30) -> OPEN, 30m left until 10:00 PM
  const eveningStatus = checkStoreOpenStatus(
    { timezone: 'UTC' },
    new Date('2026-10-16T21:30:00Z')
  );
  assert.equal(eveningStatus.isOpen, true);
  assert.equal(eveningStatus.operatingHoursLabel, 'Open 12 hours');
  assert.equal(eveningStatus.minutesUntilChange, 30);
  assert.ok(eveningStatus.timeRemainingTextEn.includes('30m'));
  assert.ok(eveningStatus.statusBadgeEn.includes('10:00 PM'));

  // 10:00 PM (22:00) -> CLOSED (exact closing boundary), 12h until 10:00 AM next day
  const exactCloseStatus = checkStoreOpenStatus(
    { timezone: 'UTC' },
    new Date('2026-10-16T22:00:00Z')
  );
  assert.equal(exactCloseStatus.isOpen, false);
  assert.equal(exactCloseStatus.minutesUntilChange, 720);
  assert.ok(exactCloseStatus.timeRemainingTextEn.includes('12h 0m'));
});

test('checkStoreOpenStatus supports explicit overnight schedules when configured', () => {
  const schedule = {
    openTime: '10:00',
    closeTime: '01:00',
    timezone: 'UTC',
  };

  const midnightStatus = checkStoreOpenStatus(schedule, new Date('2026-10-16T00:30:00Z'));
  assert.equal(midnightStatus.isOpen, true);
  assert.equal(midnightStatus.durationHours, 15);
  assert.equal(midnightStatus.minutesUntilChange, 30);
});

test('migrateOpeningSchedule upgrades legacy 08:00 and 01:00 default schedules to 10:00 AM – 10:00 PM', () => {
  const defaultSchedule = {
    openTime: '10:00',
    closeTime: '22:00',
    daysOpenEn: 'Monday – Sunday',
    daysOpenAr: 'الإثنين – الأحد',
    displayHours: true,
    customMessageEn: 'OPEN EVERY DAY (10:00 AM – 10:00 PM)',
    customMessageAr: 'مفتوح يومياً (10:00 ص – 10:00 م)',
    timezone: 'Asia/Beirut',
  };

  const migrated = migrateOpeningSchedule(
    {
      openTime: '08:00',
      closeTime: '01:00',
      customMessageEn: 'OPEN EVERY DAY (10:00 AM – 1:00 AM)',
      customMessageAr: 'مفتوح يومياً (10:00 ص – 1:00 ص)',
      timezone: 'Asia/Beirut',
    },
    defaultSchedule
  );

  assert.equal(migrated.openTime, '10:00');
  assert.equal(migrated.closeTime, '22:00');
  assert.ok(migrated.customMessageEn.includes('10:00 PM'));
  assert.ok(migrated.customMessageAr.includes('10:00 م'));
});

test('resolveStoreHoursWidgetData produces bilingual open/closed live view-models for 10:00 AM - 10:00 PM', () => {
  const openVmEn = resolveStoreHoursWidgetData(
    { timezone: 'UTC' },
    'en',
    new Date('2026-10-16T14:15:00Z')
  );
  assert.equal(openVmEn.isOpen, true);
  assert.equal(openVmEn.statusShortLabel, 'OPEN NOW');
  assert.equal(openVmEn.hoursRangeText, '10:00 AM – 10:00 PM');
  assert.equal(openVmEn.durationLabel, '12 Hours Daily');
  assert.equal(openVmEn.countdownText, 'Closes in 7h 45m');
  assert.equal(openVmEn.lebanonTimeText, 'Beirut Time: 2:15 PM');

  const closedVmAr = resolveStoreHoursWidgetData(
    { timezone: 'UTC' },
    'ar',
    new Date('2026-10-16T23:00:00Z')
  );
  assert.equal(closedVmAr.isOpen, false);
  assert.equal(closedVmAr.statusShortLabel, 'مغلق الآن');
  assert.equal(closedVmAr.hoursRangeText, '10:00 ص – 10:00 م');
  assert.equal(closedVmAr.durationLabel, '12 ساعة يومياً');
  assert.ok(closedVmAr.countdownText.includes('يفتح خلال'));
});

test('resolveSpecialHolidayHours returns localized EN/AR holiday rows and supports custom overrides', () => {
  const enRows = resolveSpecialHolidayHours(undefined, 'en');
  assert.equal(enRows.length, DEFAULT_SPECIAL_HOLIDAY_HOURS.length);
  assert.equal(enRows[0].title, 'Public & National Holidays');
  assert.equal(enRows[0].hours, '12:00 PM – 8:00 PM');
  assert.equal(enRows.some((r) => r.isClosed && r.hours.includes('Closed')), true);

  const arRows = resolveSpecialHolidayHours(undefined, 'ar');
  assert.equal(arRows[0].title, 'العطل الرسمية والوطنية');
  assert.equal(arRows[0].hours, '12:00 م – 8:00 م');

  const customRows = resolveSpecialHolidayHours(
    {
      holidayHours: [
        {
          id: 'black-friday',
          titleEn: 'Black Friday Extended',
          titleAr: 'الجمعة البيضاء',
          hoursEn: '9:00 AM – 11:30 PM',
          hoursAr: '9:00 ص – 11:30 م',
          statusTagEn: 'Extended',
          statusTagAr: 'دوام إضافي',
          isClosed: false,
        },
      ],
    },
    'en'
  );
  assert.equal(customRows.length, 1);
  assert.equal(customRows[0].title, 'Black Friday Extended');
  assert.equal(customRows[0].hours, '9:00 AM – 11:30 PM');
});
