import { Language } from '../types';

export const DEFAULT_PARALLEL_LBP_RATE = 89500;
export const MIN_PARALLEL_LBP_RATE = 1000;
export const MAX_PARALLEL_LBP_RATE = 1_000_000;
export const LBP_RATE_PREF_STORAGE_KEY = 'onalaa_lbp_rate_pref_v1';

export type RateDirection = 'USD_TO_LBP' | 'LBP_TO_USD';

export interface LiveLbpRateState {
  liveRate: number;
  customRate: number | null;
  effectiveRate: number;
  source: 'live' | 'fallback' | 'custom';
  fetchedAt: string | null;
}

export interface StoredLbpRatePref {
  customRate: number | null;
  lastUsdAmount?: string;
}

export function sanitizeLbpRate(
  value: unknown,
  fallback: number = DEFAULT_PARALLEL_LBP_RATE
): number {
  const safeFallback =
    typeof fallback === 'number' &&
    Number.isFinite(fallback) &&
    fallback >= MIN_PARALLEL_LBP_RATE &&
    fallback <= MAX_PARALLEL_LBP_RATE
      ? Math.round(fallback)
      : DEFAULT_PARALLEL_LBP_RATE;

  if (typeof value === 'string') {
    const cleaned = value.replace(/[,\s]/g, '');
    if (!cleaned) return safeFallback;
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) return safeFallback;
    return Math.min(
      MAX_PARALLEL_LBP_RATE,
      Math.max(MIN_PARALLEL_LBP_RATE, Math.round(parsed))
    );
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value <= 0) return safeFallback;
    return Math.min(
      MAX_PARALLEL_LBP_RATE,
      Math.max(MIN_PARALLEL_LBP_RATE, Math.round(value))
    );
  }

  return safeFallback;
}

export function sanitizeNumericInput(raw: string, allowDecimal: boolean): string {
  const trimmed = String(raw || '').replace(/,/g, '').trim();
  if (!trimmed) return '';

  let result = '';
  let hasDot = false;
  for (const ch of trimmed) {
    if (ch >= '0' && ch <= '9') {
      result += ch;
    } else if (allowDecimal && ch === '.' && !hasDot) {
      hasDot = true;
      result += result.length === 0 ? '0.' : '.';
    }
  }
  return result.slice(0, 14);
}

export function parsePositiveAmount(raw: string): number {
  const cleaned = String(raw || '').replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

export function convertUsdToLbp(
  usdAmount: number,
  rate: number = DEFAULT_PARALLEL_LBP_RATE
): number {
  const safeUsd = Number.isFinite(usdAmount) && usdAmount > 0 ? usdAmount : 0;
  const safeRate = sanitizeLbpRate(rate);
  return Math.round(safeUsd * safeRate);
}

export function convertLbpToUsd(
  lbpAmount: number,
  rate: number = DEFAULT_PARALLEL_LBP_RATE
): number {
  const safeLbp = Number.isFinite(lbpAmount) && lbpAmount > 0 ? lbpAmount : 0;
  const safeRate = sanitizeLbpRate(rate);
  return Number((safeLbp / safeRate).toFixed(2));
}

export function formatLbpNumber(amount: number): string {
  const safe = Number.isFinite(amount) && amount >= 0 ? Math.round(amount) : 0;
  return safe.toLocaleString('en-US');
}

export function formatUsdInputValue(amount: number): string {
  const safe = Number.isFinite(amount) && amount >= 0 ? amount : 0;
  if (safe === 0) return '0';
  const rounded = Number(safe.toFixed(2));
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

export function formatCompactRateLabel(rate: number, lang: Language): string {
  const safeRate = sanitizeLbpRate(rate);
  const unit = lang === 'ar' ? 'ل.ل' : 'L.L.';
  return `1$ = ${safeRate.toLocaleString('en-US')} ${unit}`;
}

export function formatShortMobileRateLabel(rate: number, lang: Language): string {
  const safeRate = sanitizeLbpRate(rate);
  const unit = lang === 'ar' ? 'ل.ل' : 'L.L.';
  const inThousands = safeRate / 1000;
  const compactNum = Number.isInteger(inThousands)
    ? `${inThousands}K`
    : `${Number(inThousands.toFixed(1))}K`;
  return `${compactNum} ${unit}`;
}

export function parseStoredLbpRatePref(raw: string | null): StoredLbpRatePref {
  if (!raw) return { customRate: null };
  try {
    const parsed = JSON.parse(raw) as Partial<StoredLbpRatePref> | null;
    if (!parsed || typeof parsed !== 'object') return { customRate: null };
    const customRate =
      typeof parsed.customRate === 'number' &&
      Number.isFinite(parsed.customRate) &&
      parsed.customRate >= MIN_PARALLEL_LBP_RATE &&
      parsed.customRate <= MAX_PARALLEL_LBP_RATE
        ? Math.round(parsed.customRate)
        : null;
    const lastUsdAmount =
      typeof parsed.lastUsdAmount === 'string'
        ? sanitizeNumericInput(parsed.lastUsdAmount, true)
        : undefined;
    return {
      customRate,
      ...(lastUsdAmount !== undefined ? { lastUsdAmount } : {}),
    };
  } catch {
    return { customRate: null };
  }
}

export function serializeLbpRatePref(pref: StoredLbpRatePref): string {
  return JSON.stringify({
    customRate:
      typeof pref.customRate === 'number' && Number.isFinite(pref.customRate)
        ? sanitizeLbpRate(pref.customRate)
        : null,
    ...(pref.lastUsdAmount !== undefined
      ? { lastUsdAmount: sanitizeNumericInput(pref.lastUsdAmount, true) }
      : {}),
  });
}
