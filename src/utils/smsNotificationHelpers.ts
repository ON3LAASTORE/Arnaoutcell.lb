import type { Order, OrderStatus, SimulatedSmsNotification } from '../types';

export const SMS_SIMULATION_LOG_KEY = 'oaa_simulated_sms_log_v1';
export const MAX_STORED_SMS_LOGS = 50;

export const PENDING_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set<OrderStatus>([
  'new',
  'confirmed',
  'preparing',
  'ready_for_delivery',
  'out_for_delivery',
]);

/**
 * Returns true strictly when an order transitions from an active/pending status to `delivered`.
 * Prevents duplicate simulated SMS dispatches on `delivered -> delivered` or invalid transitions from `cancelled`/`returned`.
 */
export function shouldTriggerDeliverySms(
  oldStatus: OrderStatus,
  newStatus: OrderStatus
): boolean {
  if (newStatus !== 'delivered') return false;
  return PENDING_ORDER_STATUSES.has(oldStatus);
}

/**
 * Normalizes Lebanese and international phone numbers into clean SMS recipient formatting.
 */
export function normalizeLebanonPhoneForSms(rawPhone: string): string {
  const trimmed = (rawPhone || '').trim();
  if (!trimmed) return '+961 70 000 000';

  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return trimmed;

  let local = '';
  if (digits.startsWith('961') && digits.length >= 10 && digits.length <= 11) {
    local = digits.slice(3);
  } else if (digits.startsWith('0') && digits.length === 8) {
    local = digits.slice(1);
  } else if (digits.length >= 7 && digits.length <= 8) {
    local = digits;
  }

  if (local.length === 7) {
    return `+961 ${local.slice(0, 1)} ${local.slice(1, 4)} ${local.slice(4)}`;
  }
  if (local.length === 8) {
    return `+961 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}`;
  }

  return trimmed.startsWith('+') ? trimmed : `+${digits}`;
}

/**
 * Masks the middle digits of a phone number for public-facing order tracking pages.
 */
export function maskPhoneNumberForDisplay(rawPhone: string): string {
  const formatted = normalizeLebanonPhoneForSms(rawPhone);
  const digits = formatted.replace(/\D/g, '');
  if (digits.length < 6) return formatted;
  const last3 = digits.slice(-3);
  if (digits.startsWith('961')) {
    return `+961 •• ••• ${last3}`;
  }
  return `••• ••• ${last3}`;
}

/**
 * Computes SMS character length and standard GSM-7 (160/153) vs UCS-2 Unicode (70/67) segment count.
 */
export function calculateSmsMetrics(text: string): {
  charCount: number;
  segmentCount: number;
  encoding: 'GSM-7' | 'UCS-2';
} {
  const charCount = (text || '').length;
  const isUnicode = /[^\u0000-\u007F]/.test(text || '');
  if (isUnicode) {
    const segmentCount = charCount === 0 ? 0 : charCount <= 70 ? 1 : Math.ceil(charCount / 67);
    return { charCount, segmentCount, encoding: 'UCS-2' };
  }
  const segmentCount = charCount === 0 ? 0 : charCount <= 160 ? 1 : Math.ceil(charCount / 153);
  return { charCount, segmentCount, encoding: 'GSM-7' };
}

function getCustomerFirstName(fullName: string, fallback: string): string {
  const cleaned = (fullName || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return fallback;
  return cleaned.split(' ')[0];
}

function generateSmsSimulationId(sentAtIso: string): string {
  const compact = sentAtIso.replace(/\D/g, '').slice(2, 14) || '000000000000';
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `SMS-${compact}-${rand}`;
}

export interface BuildDeliverySmsOptions {
  previousStatus?: OrderStatus;
  storeName?: string;
  storeNameAr?: string;
  storePhone?: string;
  sentAtIso?: string;
}

/**
 * Builds a complete bilingual simulated SMS notification payload for a delivered order.
 */
export function buildDeliverySmsSimulation(
  order: Pick<Order, 'id' | 'customer' | 'items' | 'total'>,
  options: BuildDeliverySmsOptions = {}
): SimulatedSmsNotification {
  const sentAtIso = options.sentAtIso || new Date().toISOString();
  const previousStatus: OrderStatus = options.previousStatus || 'out_for_delivery';
  const storeName = (options.storeName || 'ON ALAA STORE').trim();
  const storeNameAr = (options.storeNameAr || 'أون علاء ستور').trim();
  const storePhone = (options.storePhone || '70 773 067').trim();

  const recipientName = (order.customer?.fullName || 'Customer').trim();
  const firstNameEn = getCustomerFirstName(recipientName, 'Customer');
  const firstNameAr = getCustomerFirstName(recipientName, 'عميلنا العزيز');
  const recipientPhone = normalizeLebanonPhoneForSms(order.customer?.phone || '');
  const cityArea = (order.customer?.cityArea || '').trim();
  const itemCount = Array.isArray(order.items)
    ? order.items.reduce((sum, item) => sum + Math.max(0, Number(item.quantity) || 0), 0)
    : 0;
  const totalFormatted = Number.isFinite(Number(order.total)) ? Number(order.total) : 0;

  const itemsClauseEn = itemCount > 0 ? ` (${itemCount} ${itemCount === 1 ? 'item' : 'items'}, $${totalFormatted})` : ` ($${totalFormatted})`;
  const areaClauseEn = cityArea ? ` in ${cityArea}` : '';

  const messageEn =
    `${storeName}: Hi ${firstNameEn}, your order ${order.id}${itemsClauseEn} has been delivered${areaClauseEn}. ` +
    `Your official warranty is now active! Need help? Call ${storePhone}.`;

  const itemsClauseAr = itemCount > 0 ? ` (${itemCount} قطعة، $${totalFormatted})` : ` ($${totalFormatted})`;
  const areaClauseAr = cityArea ? ` في ${cityArea}` : '';

  const messageAr =
    `${storeNameAr}: مرحباً ${firstNameAr}، تم تسليم طلبك رقم ${order.id}${itemsClauseAr}${areaClauseAr} بنجاح. ` +
    `تم تفعيل كفالتك الرسمية. للمساعدة: ${storePhone}.`;

  const enMetrics = calculateSmsMetrics(messageEn);
  const arMetrics = calculateSmsMetrics(messageAr);

  return {
    id: generateSmsSimulationId(sentAtIso),
    orderId: order.id,
    recipientName,
    recipientPhone,
    previousStatus,
    newStatus: 'delivered',
    channel: 'sms_simulation',
    deliveryStatus: 'simulated_sent',
    messageEn,
    messageAr,
    enCharCount: enMetrics.charCount,
    enSegments: enMetrics.segmentCount,
    arCharCount: arMetrics.charCount,
    arSegments: arMetrics.segmentCount,
    sentAtIso,
  };
}

/**
 * Safely parses stored simulated SMS log entries from localStorage.
 */
export function parseStoredSmsNotifications(raw: string | null): SimulatedSmsNotification[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is SimulatedSmsNotification =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof entry.id === 'string' &&
        typeof entry.orderId === 'string' &&
        typeof entry.recipientPhone === 'string' &&
        typeof entry.messageEn === 'string' &&
        typeof entry.sentAtIso === 'string'
    );
  } catch {
    return [];
  }
}

/**
 * Prepends a simulated SMS log entry, deduplicating by ID and capping the total history length.
 */
export function upsertSmsNotification(
  existing: SimulatedSmsNotification[],
  next: SimulatedSmsNotification,
  maxItems = MAX_STORED_SMS_LOGS
): SimulatedSmsNotification[] {
  const safeMax = Math.max(1, maxItems);
  const filtered = (Array.isArray(existing) ? existing : []).filter((entry) => entry.id !== next.id);
  return [next, ...filtered].slice(0, safeMax);
}
