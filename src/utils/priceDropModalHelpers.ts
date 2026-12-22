import { formatPriceDropUsd, normalizeSubscribedPrice } from './priceDropAlertHelpers';
import {
  computeTargetPriceFromPercent,
  validateWhatsAppAlertPhone,
} from './whatsappPriceAlertHelpers';
import { validatePriceDropEmail } from './priceDropAlertHelpers';

export type PriceDropAlertChannel = 'email' | 'phone';

export const PRICE_DROP_DISCOUNT_PRESETS = [0, 5, 10, 15, 20] as const;

export interface PriceDropTargetOption {
  percent: number;
  targetPrice?: number;
  labelEn: string;
  labelAr: string;
}

export interface PriceDropContactValidationResult {
  valid: boolean;
  normalizedValue: string;
  errorEn?: string;
  errorAr?: string;
  suggestedChannel?: PriceDropAlertChannel;
}

/**
 * Detects whether a user's input string looks like an email address or a phone number.
 */
export function detectLikelyContactChannel(value: string): PriceDropAlertChannel | null {
  const trimmed = (typeof value === 'string' ? value : '').trim();
  if (!trimmed) return null;

  if (trimmed.includes('@')) {
    return 'email';
  }

  // Only digits, +, spaces, hyphens, parentheses with at least 6 digits
  if (/^[0-9+\s()-]+$/.test(trimmed)) {
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length >= 6) {
      return 'phone';
    }
  }

  return null;
}

/**
 * Validates a contact value for the selected channel and suggests switching
 * when the customer types a valid-looking value belonging to the other channel.
 */
export function validateContactForChannel(
  channel: PriceDropAlertChannel,
  rawValue: string
): PriceDropContactValidationResult {
  const detected = detectLikelyContactChannel(rawValue);

  if (channel === 'email') {
    const check = validatePriceDropEmail(rawValue);
    if (check.valid) {
      return { valid: true, normalizedValue: check.normalizedEmail };
    }
    if (detected === 'phone' && validateWhatsAppAlertPhone(rawValue).valid) {
      return {
        valid: false,
        normalizedValue: rawValue.trim(),
        suggestedChannel: 'phone',
        errorEn: 'That looks like a phone number. Switch to Phone / WhatsApp to receive alerts by phone.',
        errorAr: 'يبدو أن هذا رقم هاتف. انتقل إلى خيار الهاتف / واتساب لتفعيل التنبيه.',
      };
    }
    return {
      valid: false,
      normalizedValue: check.normalizedEmail,
      errorEn: check.errorEn,
      errorAr: check.errorAr,
    };
  }

  const phoneCheck = validateWhatsAppAlertPhone(rawValue);
  if (phoneCheck.valid) {
    return { valid: true, normalizedValue: phoneCheck.normalizedPhone };
  }
  if (detected === 'email' && validatePriceDropEmail(rawValue).valid) {
    return {
      valid: false,
      normalizedValue: rawValue.trim().toLowerCase(),
      suggestedChannel: 'email',
      errorEn: 'That looks like an email address. Switch to Email to receive email alerts.',
      errorAr: 'يبدو أن هذا بريد إلكتروني. انتقل إلى خيار البريد الإلكتروني لتفعيل التنبيه.',
    };
  }
  return {
    valid: false,
    normalizedValue: phoneCheck.normalizedPhone,
    errorEn: phoneCheck.errorEn,
    errorAr: phoneCheck.errorAr,
  };
}

/**
 * Builds discount target preset options for a given active USD price.
 */
export function computePriceDropTargetOptions(activePrice: number): PriceDropTargetOption[] {
  const base = normalizeSubscribedPrice(activePrice);
  return PRICE_DROP_DISCOUNT_PRESETS.map((percent) => ({
    percent,
    targetPrice:
      percent > 0 && base > 0 ? computeTargetPriceFromPercent(base, percent) : undefined,
    labelEn: percent === 0 ? 'Any drop' : `-${percent}%`,
    labelAr: percent === 0 ? 'أي خصم' : `-${percent}%`,
  }));
}

/**
 * Resolves the effective target price for phone/WhatsApp alerts.
 */
export function resolveCustomOrPresetTargetPrice(params: {
  activePrice: number;
  isCustomMode: boolean;
  customTargetPrice: string;
  selectedDiscountPercent: number;
}): number | undefined {
  if (params.isCustomMode) {
    const trimmed = params.customTargetPrice.trim();
    if (!trimmed) return undefined;
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) ? numeric : NaN;
  }

  if (params.selectedDiscountPercent > 0) {
    const computed = computeTargetPriceFromPercent(
      params.activePrice,
      params.selectedDiscountPercent
    );
    return computed > 0 ? computed : undefined;
  }

  return undefined;
}

/**
 * Formats a concise watch-threshold summary line for confirmation views.
 */
export function formatAlertTriggerLabel(params: {
  subscribedPrice: number;
  targetPrice?: number;
  lang: 'en' | 'ar';
}): string {
  if (typeof params.targetPrice === 'number' && Number.isFinite(params.targetPrice) && params.targetPrice > 0) {
    return `≤ ${formatPriceDropUsd(params.targetPrice)}`;
  }
  const baseLabel = formatPriceDropUsd(params.subscribedPrice);
  return params.lang === 'ar' ? `أقل من ${baseLabel}` : `Below ${baseLabel}`;
}
