import type { Language } from '../types';
import type { WarrantyCoverageStatus } from './warrantyCheckerHelpers';

export const RECENT_WARRANTY_LOOKUPS_KEY = 'oaa_recent_warranty_lookups';
export const MAX_RECENT_WARRANTY_LOOKUPS = 5;

export type WarrantyInputKind =
  | 'empty'
  | 'order_id'
  | 'imei_valid'
  | 'imei_invalid_checksum'
  | 'serial_or_sku';

export interface ImeiValidationResult {
  isImeiCandidate: boolean;
  isValid: boolean;
  normalized: string;
  tac: string | null;
  serialSegment: string | null;
  checkDigit: number | null;
  expectedCheckDigit: number | null;
  errorCode: 'none' | 'not_15_digits' | 'invalid_checksum';
}

export interface RecentWarrantyLookupEntry {
  query: string;
  inputKind: Exclude<WarrantyInputKind, 'empty'>;
  statusLabelEn: string;
  statusLabelAr: string;
  checkedAtIso: string;
}

/**
 * Strips leading '#', trims whitespace, and collapses spaces/hyphens for 15-digit IMEI
 * strings while preserving hyphens inside Order IDs and SKUs (e.g. OAA-2027-1001).
 */
export function sanitizeVerificationInput(raw: string): string {
  const cleaned = raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ');
  if (!cleaned) return '';

  const compactDigits = cleaned.replace(/[\s-]/g, '');
  if (/^\d{14,16}$/.test(compactDigits)) {
    return compactDigits;
  }
  return cleaned;
}

/**
 * Computes the standard GSMA / ISO/IEC 7812 Luhn check digit for the first 14 digits of an IMEI.
 */
export function computeImeiLuhnCheckDigit(first14Digits: string): number | null {
  if (!/^\d{14}$/.test(first14Digits)) return null;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let digit = Number(first14Digits[i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return (10 - (sum % 10)) % 10;
}

/**
 * Validates a 15-digit IMEI number against the GSMA Luhn checksum and decomposes
 * it into its mathematical TAC (8 digits), SNR (6 digits), and Check Digit (1 digit).
 */
export function validateImei(raw: string): ImeiValidationResult {
  const compact = raw.trim().replace(/[\s-]/g, '');
  if (!/^\d+$/.test(compact) || compact.length < 14 || compact.length > 16) {
    return {
      isImeiCandidate: false,
      isValid: false,
      normalized: raw.trim(),
      tac: null,
      serialSegment: null,
      checkDigit: null,
      expectedCheckDigit: null,
      errorCode: 'not_15_digits',
    };
  }

  if (compact.length !== 15) {
    return {
      isImeiCandidate: true,
      isValid: false,
      normalized: compact,
      tac: compact.length >= 8 ? compact.slice(0, 8) : null,
      serialSegment: compact.length >= 14 ? compact.slice(8, 14) : null,
      checkDigit: null,
      expectedCheckDigit: compact.length === 14 ? computeImeiLuhnCheckDigit(compact) : null,
      errorCode: 'not_15_digits',
    };
  }

  const first14 = compact.slice(0, 14);
  const actualCheckDigit = Number(compact[14]);
  const expectedCheckDigit = computeImeiLuhnCheckDigit(first14);
  const isValid = expectedCheckDigit === actualCheckDigit;

  return {
    isImeiCandidate: true,
    isValid,
    normalized: compact,
    tac: compact.slice(0, 8),
    serialSegment: compact.slice(8, 14),
    checkDigit: actualCheckDigit,
    expectedCheckDigit,
    errorCode: isValid ? 'none' : 'invalid_checksum',
  };
}

/**
 * Classifies customer verification input so the UI can show tailored IMEI checksum
 * diagnostics, Order ID lookup feedback, or Serial/Barcode/SKU verification guidance.
 */
export function classifyWarrantyInput(raw: string): WarrantyInputKind {
  const normalized = sanitizeVerificationInput(raw);
  if (!normalized) return 'empty';
  if (/^(OAA|ARN|ORD)-/i.test(normalized)) return 'order_id';

  const imei = validateImei(normalized);
  if (imei.isImeiCandidate && normalized.length === 15) {
    return imei.isValid ? 'imei_valid' : 'imei_invalid_checksum';
  }
  return 'serial_or_sku';
}

/**
 * Formats a verified 15-digit IMEI into readable GSMA segments: AA-BBBBBB-CCCCCC-D.
 */
export function formatImeiSegments(imei15: string): string {
  const digits = imei15.replace(/\D/g, '');
  if (digits.length !== 15) return imei15;
  return `${digits.slice(0, 2)}-${digits.slice(2, 8)}-${digits.slice(8, 14)}-${digits.slice(14)}`;
}

/**
 * Builds a clean copyable plain-text verification receipt for customer sharing or WhatsApp claims.
 */
export function buildWarrantySummaryCopyText(params: {
  query: string;
  productName: string;
  status: WarrantyCoverageStatus;
  statusLabel: string;
  warrantyMonths: number;
  startDateLabel: string;
  expiryDateLabel: string;
  remainingLabel: string;
  lang: Language;
  imeiFormatted?: string;
}): string {
  const lines =
    params.lang === 'ar'
      ? [
          'ON ALAA STORE — ملخص التحقق الرسمي من الكفالة',
          `الرمز / الرقم: ${params.query}`,
          ...(params.imeiFormatted ? [`IMEI: ${params.imeiFormatted}`] : []),
          `الجهاز: ${params.productName}`,
          `الحالة: ${params.statusLabel}`,
          `مدة الكفالة: ${params.warrantyMonths} شهراً`,
          `تاريخ البداية: ${params.startDateLabel}`,
          `تاريخ الانتهاء: ${params.expiryDateLabel}`,
          `المدة المتبقية: ${params.remainingLabel}`,
          'الدعم الفني (واتساب): 70 773 067',
        ]
      : [
          'ON ALAA STORE — Official Warranty Verification Summary',
          `Code / Reference: ${params.query}`,
          ...(params.imeiFormatted ? [`IMEI: ${params.imeiFormatted}`] : []),
          `Device: ${params.productName}`,
          `Status: ${params.statusLabel}`,
          `Coverage Term: ${params.warrantyMonths} Months`,
          `Start Date: ${params.startDateLabel}`,
          `Expiry Date: ${params.expiryDateLabel}`,
          `Remaining: ${params.remainingLabel}`,
          'Support (WhatsApp): 70 773 067',
        ];
  return lines.join('\n');
}

/**
 * Safely parses recent verification history from localStorage JSON.
 */
export function parseRecentWarrantyLookups(raw: string | null): RecentWarrantyLookupEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry): entry is RecentWarrantyLookupEntry => {
        if (!entry || typeof entry !== 'object') return false;
        const rec = entry as Record<string, unknown>;
        return (
          typeof rec.query === 'string' &&
          rec.query.trim().length > 0 &&
          typeof rec.checkedAtIso === 'string'
        );
      })
      .slice(0, MAX_RECENT_WARRANTY_LOOKUPS);
  } catch {
    return [];
  }
}

/**
 * Inserts or promotes a verification entry at the front of the history list with deduplication.
 */
export function upsertRecentWarrantyLookup(
  existing: RecentWarrantyLookupEntry[],
  next: RecentWarrantyLookupEntry,
  maxItems: number = MAX_RECENT_WARRANTY_LOOKUPS
): RecentWarrantyLookupEntry[] {
  const key = next.query.trim().toLowerCase();
  const deduped = existing.filter((item) => item.query.trim().toLowerCase() !== key);
  return [next, ...deduped].slice(0, Math.max(1, maxItems));
}
