import { CameraErrorFeedback, mapCameraErrorToMessage } from './qrPayloadParser';
import { PromoValidationResult, validateAndCalculatePromoDiscount } from './checkoutHelpers';

export type CouponQrSourceFormat = 'json' | 'url' | 'labeled' | 'embedded' | 'plain';

export interface ParsedCouponQrPayload {
  couponCode: string;
  sourceFormat: CouponQrSourceFormat;
  rawText: string;
}

export interface CouponQrEvaluation {
  parsed: ParsedCouponQrPayload | null;
  validation: PromoValidationResult | null;
}

const KNOWN_COUPON_PATTERN = /\b(ONALAA10|CHOUF10|WELCOME10|FREESHIP)\b/i;
const LABELED_COUPON_PATTERN =
  /(?:^|[\n\r|,;])\s*(?:coupon|promo(?:\s*code)?|discount(?:\s*code)?|voucher|code|كود(?:\s*الخصم)?|قسيمة)\s*[:=#-]\s*([a-zA-Z0-9_-]{3,40})/i;
const URL_COUPON_KEYS = ['coupon', 'promo', 'promoCode', 'discount', 'discountCode', 'voucher', 'code'];
const JSON_COUPON_KEYS = [
  'coupon',
  'couponCode',
  'promo',
  'promoCode',
  'discountCode',
  'discount',
  'voucher',
  'code',
];

const MAX_QR_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_QR_IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp)$/i;

/**
 * Normalizes a candidate coupon token by trimming whitespace, removing a leading '#',
 * collapsing internal spaces, and uppercasing.
 */
export function normalizeCouponToken(raw: string): string {
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, '').toUpperCase();
}

/**
 * Extracts a clean promotional coupon code from raw QR / barcode payloads:
 * - JSON objects: `{"coupon":"ONALAA10"}`, `{"promoCode":"FREESHIP"}`, `{"code":"WELCOME10"}`
 * - Store URLs (including hash-routed URLs): `https://onalaastore.com/#/checkout?promo=ONALAA10`
 * - Labeled flyer / sticker text: `PROMO: ONALAA10`, `Coupon=FREESHIP`, `كود الخصم: CHOUF10`
 * - Known store coupons embedded in multi-line promotional text
 * - Plain single-line coupon codes
 */
export function parseScannedCouponCode(rawPayload: string): ParsedCouponQrPayload | null {
  if (typeof rawPayload !== 'string') return null;
  const rawText = rawPayload.trim();
  if (!rawText) return null;

  // 1. JSON payload
  if (rawText.startsWith('{') && rawText.endsWith('}')) {
    try {
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      for (const key of JSON_COUPON_KEYS) {
        const value = parsed[key];
        if (typeof value === 'string' && value.trim().length > 0) {
          const couponCode = normalizeCouponToken(value);
          if (couponCode) {
            return { couponCode, sourceFormat: 'json', rawText };
          }
        }
      }
    } catch {
      // Fall through to URL / text parsers
    }
  }

  // 2. URL payload (standard search params + hash-routed query params)
  if (/^https?:\/\//i.test(rawText)) {
    try {
      const url = new URL(rawText);
      const searchSources: URLSearchParams[] = [url.searchParams];

      const hashQueryIdx = url.hash.indexOf('?');
      if (hashQueryIdx >= 0) {
        searchSources.push(new URLSearchParams(url.hash.slice(hashQueryIdx + 1)));
      }

      for (const params of searchSources) {
        for (const key of URL_COUPON_KEYS) {
          const value = params.get(key);
          if (value && value.trim().length > 0) {
            const couponCode = normalizeCouponToken(value);
            if (couponCode) {
              return { couponCode, sourceFormat: 'url', rawText };
            }
          }
        }
      }
    } catch {
      // Fall through
    }
  }

  // 3. Explicit labeled text (English or Arabic)
  const labeledMatch = rawText.match(LABELED_COUPON_PATTERN);
  if (labeledMatch && labeledMatch[1]) {
    const couponCode = normalizeCouponToken(labeledMatch[1]);
    if (couponCode) {
      return { couponCode, sourceFormat: 'labeled', rawText };
    }
  }

  // 4. Known store promo token embedded anywhere inside multi-line text / URL
  const embeddedMatch = rawText.match(KNOWN_COUPON_PATTERN);
  if (embeddedMatch && embeddedMatch[1]) {
    return {
      couponCode: embeddedMatch[1].toUpperCase(),
      sourceFormat: 'embedded',
      rawText,
    };
  }

  // 5. Single-line plain coupon token fallback
  const firstLine = rawText.split(/[\r\n]+/)[0]?.trim() || '';
  const cleanedPlain = normalizeCouponToken(firstLine);
  if (!cleanedPlain || cleanedPlain.length > 64) return null;

  return {
    couponCode: cleanedPlain,
    sourceFormat: 'plain',
    rawText,
  };
}

/**
 * Parses a raw QR string and evaluates the extracted coupon code against the active cart subtotal
 * and optional delivery fee using the canonical checkout promo validator.
 */
export function evaluateScannedCouponPayload(
  rawPayload: string,
  subtotal: number,
  deliveryFee?: number
): CouponQrEvaluation {
  const parsed = parseScannedCouponCode(rawPayload);
  if (!parsed) {
    return { parsed: null, validation: null };
  }

  const validation = validateAndCalculatePromoDiscount(
    parsed.couponCode,
    subtotal,
    deliveryFee
  );

  return { parsed, validation };
}

/**
 * Validates whether a user-selected file is an acceptable image for QR decoding.
 */
export function isValidCouponQrImageFile(file: {
  type?: string;
  name?: string;
  size?: number;
}): boolean {
  if (!file || typeof file.size !== 'number' || file.size <= 0 || file.size > MAX_QR_IMAGE_BYTES) {
    return false;
  }
  const hasImageMime = typeof file.type === 'string' && file.type.startsWith('image/');
  const hasImageExt = typeof file.name === 'string' && ALLOWED_QR_IMAGE_EXT.test(file.name);
  return hasImageMime || hasImageExt;
}

/**
 * Formats a concise localized savings badge label for a validated coupon code.
 */
export function formatCouponSavingsSummary(
  code: string,
  discount: number,
  lang: 'en' | 'ar'
): string {
  const normalized = normalizeCouponToken(code);
  const safeDiscount = Number.isFinite(discount) && discount > 0 ? discount : 0;

  if (normalized === 'FREESHIP') {
    return lang === 'ar'
      ? safeDiscount > 0
        ? `توصيل مجاني (-$${safeDiscount} USD)`
        : 'توصيل مجاني'
      : safeDiscount > 0
      ? `Free Delivery (-$${safeDiscount} USD)`
      : 'Free Delivery';
  }

  return lang === 'ar'
    ? `خصم بقيمة -$${safeDiscount} USD`
    : `You save $${safeDiscount} USD`;
}

/**
 * Adapts WebRTC camera errors to coupon-scanner-specific EN/AR guidance.
 */
export function mapCouponCameraErrorToMessage(
  error: unknown,
  lang: 'en' | 'ar'
): CameraErrorFeedback {
  const base = mapCameraErrorToMessage(error, lang);
  const isAr = lang === 'ar';

  if (base.reason === 'permission_denied') {
    return {
      ...base,
      detail: isAr
        ? 'يرجى السماح بالوصول إلى الكاميرا من إعدادات المتصفح ثم الضغط على إعادة المحاولة، أو رفع صورة كوبون QR أدناه.'
        : 'Please allow camera permission in your browser settings and retry, or upload a photo of your coupon QR code below.',
    };
  }

  if (base.reason === 'no_camera') {
    return {
      ...base,
      detail: isAr
        ? 'لم نتمكن من العثور على كاميرا متصلة على هذا الجهاز. يمكنك رفع صورة رمز QR للكوبون أو إدخال الكود يدوياً.'
        : 'No active camera was found on this device. You can upload a coupon QR image or enter the promo code manually below.',
    };
  }

  if (base.reason === 'in_use') {
    return {
      ...base,
      detail: isAr
        ? 'الكاميرا مستخدمة في تطبيق أو نافذة أخرى. أغلقها وأعد المحاولة، أو ارفع صورة الكوبون أدناه.'
        : 'Your camera is currently busy in another app or tab. Close it and retry, or upload a coupon QR photo.',
    };
  }

  if (base.reason === 'unsupported') {
    return {
      ...base,
      detail: isAr
        ? 'البث المباشر للكاميرا غير متاح في هذا المتصفح. يمكنك رفع صورة رمز QR للكوبون أو إدخاله يدوياً.'
        : 'Live camera streaming is unavailable in this browser context. You can still upload a coupon QR image or enter it manually.',
    };
  }

  return {
    ...base,
    detail: isAr
      ? 'حدث خطأ أثناء فتح الكاميرا. أعد المحاولة أو ارفع صورة رمز QR للكوبون.'
      : 'Could not start the camera right now. Please try again or upload a coupon QR image.',
  };
}
