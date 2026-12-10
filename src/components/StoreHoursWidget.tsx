import React, { useEffect, useId, useState } from 'react';
import { Calendar, Clock } from 'lucide-react';
import {
  resolveSpecialHolidayHours,
  resolveStoreHoursWidgetData,
  type StoreHoursWidgetViewModel,
} from '../utils/storeSchedule';
import type { StoreOpeningSchedule } from '../types';

export type StoreHoursTab = 'daily' | 'holiday';

export interface StoreHoursWidgetProps {
  schedule?: Partial<StoreOpeningSchedule>;
  isArabic?: boolean;
  variant?: 'footer' | 'contact';
  testId?: string;
  className?: string;
}

export const StoreHoursWidget: React.FC<StoreHoursWidgetProps> = ({
  schedule,
  isArabic = false,
  variant = 'footer',
  testId,
  className = '',
}) => {
  const lang = isArabic ? 'ar' : 'en';
  const [activeTab, setActiveTab] = useState<StoreHoursTab>('daily');
  const [data, setData] = useState<StoreHoursWidgetViewModel>(() =>
    resolveStoreHoursWidgetData(schedule, lang)
  );
  const baseId = useId();
  const dailyTabId = `${baseId}-tab-daily`;
  const holidayTabId = `${baseId}-tab-holiday`;
  const dailyPanelId = `${baseId}-panel-daily`;
  const holidayPanelId = `${baseId}-panel-holiday`;

  useEffect(() => {
    setData(resolveStoreHoursWidgetData(schedule, lang));
    const interval = setInterval(() => {
      setData(resolveStoreHoursWidgetData(schedule, lang));
    }, 20000);

    return () => clearInterval(interval);
  }, [schedule, lang]);

  const holidayRows = resolveSpecialHolidayHours(schedule, lang);

  const dailyLabel = isArabic ? 'ساعات العمل اليومية' : 'Daily Hours';
  const holidayLabel = isArabic ? 'ساعات العطل' : 'Holiday Hours';

  if (variant === 'footer') {
    const widgetId = testId || 'footer-store-hours-widget';
    return (
      <section
        data-testid={widgetId}
        aria-label={isArabic ? 'ساعات العمل والحالة المباشرة' : 'Store Hours and Live Status'}
        className={`rounded-2xl bg-white/[0.04] border border-white/[0.09] p-4 space-y-3 ${className}`}
      >
        {/* Top Live Status Bar */}
        <div className="flex items-center justify-between gap-2.5 flex-wrap">
          <div className="inline-flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
              {data.isOpen && (
                <span className="motion-reduce:animate-none animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              )}
              <span
                className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                  data.isOpen ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
            </span>
            <span
              className={`text-xs font-bold tracking-wide ${
                data.isOpen ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {data.statusShortLabel}
            </span>
          </div>

          <span className="text-xs font-medium text-[#CBD5E1] tabular-nums">
            {data.countdownText}
          </span>
        </div>

        {/* Segmented Schedule Mode Tabs */}
        <div
          role="tablist"
          aria-label={isArabic ? 'جدول ساعات العمل' : 'Store Hours Schedule Tabs'}
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/[0.06]"
        >
          <button
            id={dailyTabId}
            type="button"
            role="tab"
            aria-selected={activeTab === 'daily'}
            aria-controls={dailyPanelId}
            data-testid={`${widgetId}-tab-daily`}
            onClick={() => setActiveTab('daily')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] ${
              activeTab === 'daily'
                ? 'bg-white text-[#161A1D] shadow-xs font-bold'
                : 'text-[#CBD5E1] hover:text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{dailyLabel}</span>
          </button>

          <button
            id={holidayTabId}
            type="button"
            role="tab"
            aria-selected={activeTab === 'holiday'}
            aria-controls={holidayPanelId}
            data-testid={`${widgetId}-tab-holiday`}
            onClick={() => setActiveTab('holiday')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] ${
              activeTab === 'holiday'
                ? 'bg-white text-[#161A1D] shadow-xs font-bold'
                : 'text-[#CBD5E1] hover:text-white'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{holidayLabel}</span>
          </button>
        </div>

        {/* Tab Panels */}
        {activeTab === 'daily' ? (
          <div
            id={dailyPanelId}
            role="tabpanel"
            aria-labelledby={dailyTabId}
            data-testid={`${widgetId}-panel-daily`}
            className="space-y-0.5"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-[#9CA3AF] font-medium">
                {data.daysRangeText}
              </span>
              <span className="text-[11px] text-[#38BDF8] font-medium tabular-nums">
                {data.durationLabel}
              </span>
            </div>
            <p
              dir={isArabic ? 'rtl' : 'ltr'}
              className="text-sm font-bold text-white tabular-nums tracking-tight text-left rtl:text-right"
            >
              {data.hoursRangeText}
            </p>
          </div>
        ) : (
          <div
            id={holidayPanelId}
            role="tabpanel"
            aria-labelledby={holidayTabId}
            data-testid={`${widgetId}-panel-holiday`}
            className="space-y-2"
          >
            <ul className="divide-y divide-white/[0.08]">
              {holidayRows.map((row) => (
                <li
                  key={row.id}
                  className="py-2 first:pt-0 last:pb-0 flex items-baseline justify-between gap-3 text-xs"
                >
                  <span className="font-medium text-[#E5E7EB] leading-snug">
                    {row.title}
                  </span>
                  <span
                    dir={isArabic ? 'rtl' : 'ltr'}
                    className={`tabular-nums shrink-0 font-semibold ${
                      row.isClosed ? 'text-amber-300' : 'text-[#38BDF8]'
                    }`}
                  >
                    {row.hours}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Beirut Live Clock Footer Line */}
        <div className="pt-2.5 border-t border-white/[0.08] flex items-center justify-between gap-2 text-[11.5px] text-[#9CA3AF]">
          <span className="inline-flex items-center gap-1.5 text-[#D1D5DB] tabular-nums">
            <Clock className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
            <span>{data.lebanonTimeText}</span>
          </span>
          <span className="text-[#9CA3AF]">{data.onlineOrdersLabel}</span>
        </div>
      </section>
    );
  }

  const widgetId = testId || 'contact-store-hours-widget';
  return (
    <section
      data-testid={widgetId}
      aria-label={isArabic ? 'ساعات العمل والحالة المباشرة' : 'Store Hours and Live Status'}
      className={`rounded-2xl p-4 sm:p-5 border transition-colors space-y-3.5 ${
        data.isOpen
          ? 'bg-emerald-50/75 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/60'
          : 'bg-amber-50/75 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900/60'
      } ${className}`}
    >
      {/* Status Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
            {data.isOpen && (
              <span className="motion-reduce:animate-none animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            )}
            <span
              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                data.isOpen ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
          </span>
          <span
            className={`text-xs font-bold tracking-wide ${
              data.isOpen
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-amber-700 dark:text-amber-300'
            }`}
          >
            {data.statusShortLabel}
          </span>
          <span
            aria-hidden="true"
            className="text-slate-300 dark:text-slate-600"
          >
            ·
          </span>
          <span className="text-xs font-semibold text-[#172033] dark:text-slate-200 tabular-nums">
            {data.countdownText}
          </span>
        </div>

        <span className="text-[11px] font-semibold text-[#64748B] dark:text-slate-300 tabular-nums">
          {data.durationLabel}
        </span>
      </div>

      {/* Segmented Tabs: Daily Hours vs Special Holiday Hours */}
      <div
        role="tablist"
        aria-label={isArabic ? 'جدول ساعات العمل' : 'Store Hours Schedule Tabs'}
        className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/[0.05] dark:bg-white/[0.06]"
      >
        <button
          id={dailyTabId}
          type="button"
          role="tab"
          aria-selected={activeTab === 'daily'}
          aria-controls={dailyPanelId}
          data-testid={`${widgetId}-tab-daily`}
          onClick={() => setActiveTab('daily')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] ${
            activeTab === 'daily'
              ? 'bg-white dark:bg-[#1E293B] text-[#172033] dark:text-white shadow-xs font-bold'
              : 'text-[#475569] dark:text-slate-300 hover:text-[#172033] dark:hover:text-white'
          }`}
        >
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{dailyLabel}</span>
        </button>

        <button
          id={holidayTabId}
          type="button"
          role="tab"
          aria-selected={activeTab === 'holiday'}
          aria-controls={holidayPanelId}
          data-testid={`${widgetId}-tab-holiday`}
          onClick={() => setActiveTab('holiday')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] ${
            activeTab === 'holiday'
              ? 'bg-white dark:bg-[#1E293B] text-[#172033] dark:text-white shadow-xs font-bold'
              : 'text-[#475569] dark:text-slate-300 hover:text-[#172033] dark:hover:text-white'
          }`}
        >
          <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{holidayLabel}</span>
        </button>
      </div>

      {/* Tab Content */}
      {activeTab === 'daily' ? (
        <div
          id={dailyPanelId}
          role="tabpanel"
          aria-labelledby={dailyTabId}
          data-testid={`${widgetId}-panel-daily`}
          className="flex items-start gap-3"
        >
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              data.isOpen
                ? 'bg-emerald-100/90 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-100/90 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
            }`}
          >
            <Clock className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-baseline justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold text-[#64748B] dark:text-slate-400">
                {isArabic ? 'ساعات العمل اليومية' : 'Daily Opening Hours'}
              </span>
              <span className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                {data.daysRangeText}
              </span>
            </div>
            <p
              dir={isArabic ? 'rtl' : 'ltr'}
              className="text-sm sm:text-[15px] font-black text-[#172033] dark:text-white tabular-nums text-left rtl:text-right"
            >
              {data.hoursRangeText}
            </p>
            <p className="text-[11px] text-[#64748B] dark:text-slate-400">
              {data.statusTitle}
            </p>
          </div>
        </div>
      ) : (
        <div
          id={holidayPanelId}
          role="tabpanel"
          aria-labelledby={holidayTabId}
          data-testid={`${widgetId}-panel-holiday`}
          className="space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#172033] dark:text-white">
              {isArabic ? 'مواعيد العمل خلال العطل الرسمية' : 'Special Holiday Opening Hours'}
            </span>
            <span className="text-[11px] text-[#64748B] dark:text-slate-400">
              {isArabic ? 'بتوقيت بيروت' : 'Beirut Time'}
            </span>
          </div>

          <ul
            className={`divide-y ${
              data.isOpen
                ? 'divide-emerald-200/70 dark:divide-emerald-900/50'
                : 'divide-amber-200/70 dark:divide-amber-900/50'
            }`}
          >
            {holidayRows.map((row) => (
              <li
                key={row.id}
                className="py-2 first:pt-0.5 last:pb-0.5 flex items-baseline justify-between gap-3 text-xs"
              >
                <span className="font-semibold text-[#172033] dark:text-slate-200">
                  {row.title}
                </span>
                <span
                  dir={isArabic ? 'rtl' : 'ltr'}
                  className={`tabular-nums shrink-0 font-bold ${
                    row.isClosed
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {row.hours}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Beirut Clock & Online Orders Strip */}
      <div
        className={`pt-2.5 border-t flex items-center justify-between gap-2 flex-wrap text-[11px] ${
          data.isOpen
            ? 'border-emerald-200/70 dark:border-emerald-900/50'
            : 'border-amber-200/70 dark:border-amber-900/50'
        }`}
      >
        <span className="font-semibold text-[#007AFF] dark:text-[#38BDF8] tabular-nums">
          {data.lebanonTimeText}
        </span>
        <span className="font-medium text-[#64748B] dark:text-slate-300">
          {data.onlineOrdersLabel}
        </span>
      </div>
    </section>
  );
};
