import type { OrderStatus } from '../types';
import { calculateSmsMetrics, maskPhoneNumberForDisplay } from './smsNotificationHelpers';

export const ALLOWED_SMS_ORDER_STATUSES: readonly OrderStatus[] = [
  'new',
  'confirmed',
  'preparing',
  'ready_for_delivery',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'returned',
] as const;

const ALLOWED_STATUS_SET = new Set<string>(ALLOWED_SMS_ORDER_STATUSES);

const ORDER_ID_SAFE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{3,63}$/i;
const E164_PHONE_PATTERN = /^\+[1-9]\d{6,14}$/;

export type TwilioSmsDeliveryMode = 'twilio_live' | 'twilio_preview';
export type TwilioSmsDispatchStatus =
  | 'queued'
  | 'sent'
  | 'preview_logged'
  | 'failed';

export interface TwilioSmsDispatchRecord {
  id: string;
  orderId: string;
  status: OrderStatus;
  recipientPhoneMasked: string;
  lang: 'en' | 'ar';
  body: string;
  charCount: number;
  segmentCount: number;
  encoding: 'GSM-7' | 'UCS-2';
  deliveryMode: TwilioSmsDeliveryMode;
  dispatchStatus: TwilioSmsDispatchStatus;
  twilioMessageSid?: string;
  errorMessage?: string;
  triggerSource: 'subscribe' | 'manual_trigger' | 'status_update';
  createdAt: string;
}

export interface TwilioConfigSummary {
  configured: boolean;
  mode: 'live' | 'preview';
  fromNumberMasked: string | null;
}

export interface TwilioServerConfig {
  accountSid: string;
  authToken: string;
  fromNumber: string;
  messagingServiceSid: string;
  configured: boolean;
}

/**
 * Validates and normalizes a Track Order reference ID (e.g. OAA-2027-1001).
 */
export function sanitizeOrderIdForSms(rawOrderId: unknown): string | null {
  if (typeof rawOrderId !== 'string') return null;
  const cleaned = rawOrderId.trim().toUpperCase();
  if (!ORDER_ID_SAFE_PATTERN.test(cleaned)) return null;
  return cleaned;
}

/**
 * Validates an OrderStatus value against the strict allowlist.
 */
export function sanitizeOrderStatusForSms(rawStatus: unknown): OrderStatus | null {
  if (typeof rawStatus !== 'string') return null;
  const cleaned = rawStatus.trim().toLowerCase();
  if (!ALLOWED_STATUS_SET.has(cleaned)) return null;
  return cleaned as OrderStatus;
}

/**
 * Converts Lebanese (e.g. `70 773 067`, `03 123 456`, `+961 70 773 067`) and international
 * phone numbers into strict E.164 format (`+96170773067`) required by Twilio's Messages API.
 * Returns null if invalid.
 */
export function normalizePhoneToE164(rawPhone: unknown): string | null {
  if (typeof rawPhone !== 'string') return null;
  const trimmed = rawPhone.trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  // Handle 00 international prefix
  let candidate = '';
  if (!hasPlus && digits.startsWith('00') && digits.length >= 9) {
    candidate = `+${digits.slice(2)}`;
  } else if (hasPlus) {
    candidate = `+${digits}`;
  } else if (digits.startsWith('961') && digits.length >= 10 && digits.length <= 11) {
    candidate = `+${digits}`;
  } else if (digits.startsWith('0') && digits.length === 8) {
    // Lebanese landline / legacy 03 prefix
    candidate = `+961${digits.slice(1)}`;
  } else if (digits.length >= 7 && digits.length <= 8) {
    // Lebanese local mobile / landline without leading 0 or country code
    candidate = `+961${digits}`;
  } else if (digits.length >= 9 && digits.length <= 15) {
    candidate = `+${digits}`;
  }

  return E164_PHONE_PATTERN.test(candidate) ? candidate : null;
}

/**
 * Safely masks a Twilio sender number (or Messaging Service label) for public status endpoints.
 */
export function maskTwilioSender(fromNumber: string, messagingServiceSid: string): string | null {
  if (fromNumber && fromNumber.trim()) {
    return maskPhoneNumberForDisplay(fromNumber.trim());
  }
  if (messagingServiceSid && messagingServiceSid.trim()) {
    const sid = messagingServiceSid.trim();
    const tail = sid.length >= 4 ? sid.slice(-4) : sid;
    return `MSG-SVC ••••${tail}`;
  }
  return null;
}

/**
 * Reads Twilio configuration from an env record without leaking raw secrets in summary helpers.
 */
export function readTwilioConfigFromEnv(
  env: Record<string, string | undefined>
): TwilioServerConfig {
  const accountSid = (env.TWILIO_ACCOUNT_SID || '').trim();
  const authToken = (env.TWILIO_AUTH_TOKEN || '').trim();
  const fromNumber = (env.TWILIO_FROM_NUMBER || '').trim();
  const messagingServiceSid = (env.TWILIO_MESSAGING_SERVICE_SID || '').trim();

  const hasValidSender = Boolean(fromNumber || messagingServiceSid);
  const configured = Boolean(accountSid && authToken && hasValidSender);

  return {
    accountSid,
    authToken,
    fromNumber,
    messagingServiceSid,
    configured,
  };
}

/**
 * Produces a public, secret-free summary of Twilio SMS availability.
 */
export function getTwilioPublicConfigSummary(config: TwilioServerConfig): TwilioConfigSummary {
  return {
    configured: config.configured,
    mode: config.configured ? 'live' : 'preview',
    fromNumberMasked: config.configured
      ? maskTwilioSender(config.fromNumber, config.messagingServiceSid)
      : null,
  };
}

export interface BuildOrderStatusSmsOptions {
  orderId: string;
  status: OrderStatus;
  lang: 'en' | 'ar';
  storeName?: string;
  storeNameAr?: string;
  storePhone?: string;
  trackingUrl?: string;
}

const STATUS_SMS_EN: Record<OrderStatus, string> = {
  new: 'has been received and is awaiting confirmation.',
  confirmed: 'is confirmed! Our team is preparing your devices.',
  preparing: 'is being carefully inspected and packed.',
  ready_for_delivery: 'is packed and ready for dispatch with your warranty invoice.',
  out_for_delivery: 'is out for delivery! Please keep your phone nearby.',
  delivered: 'has been delivered. Your official warranty is now active!',
  cancelled: 'has been cancelled. Contact us if you have any questions.',
  returned: 'has been marked as returned. Contact us for assistance.',
};

const STATUS_SMS_AR: Record<OrderStatus, string> = {
  new: 'تم استلامه بنجاح وبانتظار التأكيد.',
  confirmed: 'تم تأكيده! فريقنا يقوم الآن بتجهيز طلبك.',
  preparing: 'قيد الفحص والتغليف الآمن حالياً.',
  ready_for_delivery: 'جاهز للشحن مع فاتورة الكفالة الرسمية.',
  out_for_delivery: 'مع مندوب التوصيل الآن! يرجى إبقاء هاتفك قريباً.',
  delivered: 'تم تسليمه بنجاح! كفالتك الرسمية أصبحت فعالة.',
  cancelled: 'تم إلغاؤه. تواصل معنا لأي استفسار.',
  returned: 'تم تسجيله كمرتجع. تواصل معنا للمساعدة.',
};

/**
 * Generates a strict server-authored bilingual SMS message for any order status.
 * Clients cannot supply arbitrary SMS body text, preventing phishing/open-relay abuse.
 */
export function buildOrderStatusSmsBody(options: BuildOrderStatusSmsOptions): {
  body: string;
  charCount: number;
  segmentCount: number;
  encoding: 'GSM-7' | 'UCS-2';
} {
  const storeName = (options.storeName || 'ON ALAA STORE').trim().slice(0, 40);
  const storeNameAr = (options.storeNameAr || 'أون علاء ستور').trim().slice(0, 40);
  const storePhone = (options.storePhone || '70 773 067').trim().slice(0, 24);
  const orderId = sanitizeOrderIdForSms(options.orderId) || options.orderId.trim().slice(0, 64);

  const safeTrackingUrl = (() => {
    if (!options.trackingUrl) return '';
    try {
      const parsed = new URL(options.trackingUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return ` ${parsed.origin}/track-order`;
      }
      return '';
    } catch {
      return '';
    }
  })();

  const body =
    options.lang === 'ar'
      ? `${storeNameAr}: تحديث الطلب ${orderId} — ${STATUS_SMS_AR[options.status]} للمساعدة: ${storePhone}.${safeTrackingUrl}`
      : `${storeName}: Order ${orderId} ${STATUS_SMS_EN[options.status]} Help: ${storePhone}.${safeTrackingUrl}`;

  const metrics = calculateSmsMetrics(body);
  return {
    body,
    ...metrics,
  };
}

/**
 * Creates a deterministic cooldown dedupe key for preventing rapid repeat SMS dispatches.
 */
export function buildSmsCooldownKey(
  orderId: string,
  status: OrderStatus,
  recipientE164: string
): string {
  return `${orderId.toUpperCase()}::${status}::${recipientE164}`;
}
