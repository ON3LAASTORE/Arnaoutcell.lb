import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  XCircle,
  ClipboardCheck,
  Ban,
  Calendar,
  PackageCheck,
  Loader2,
  X,
  Phone,
  Database,
  QrCode,
  Copy,
  Check,
  Printer,
  ChevronDown,
  Smartphone,
  History,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { WhatsApp3DIcon } from './icons/ThreeDIcons';
import { LazyImage } from './LazyImage';
import { lookupWarrantyInFirestore } from '../services/warrantyFirestoreService';
import { parseScannedWarrantyCode } from '../utils/qrPayloadParser';
import { ChunkErrorBoundary } from './ChunkErrorBoundary';
import { safeLazy } from '../utils/lazyImportHelpers';
import {
  RECENT_WARRANTY_LOOKUPS_KEY,
  RecentWarrantyLookupEntry,
  WarrantyInputKind,
  buildWarrantySummaryCopyText,
  classifyWarrantyInput,
  formatImeiSegments,
  parseRecentWarrantyLookups,
  sanitizeVerificationInput,
  upsertRecentWarrantyLookup,
  validateImei,
  type ImeiValidationResult,
} from '../utils/imeiWarrantyHelpers';
import {
  SAMPLE_WARRANTY_LOOKUPS,
  WarrantyCoverageStatus,
  WarrantyLookupResult,
  calculateWarrantyPeriod,
  formatWarrantyDate,
} from '../utils/warrantyCheckerHelpers';

const WarrantyQrScannerModal = safeLazy(
  () => import('./WarrantyQrScannerModal'),
  'WarrantyQrScannerModal'
);

export interface WarrantyCheckerToolProps {
  /** When rendered on the dedicated /warranty page, omits the top section divider & extra top margin. */
  standalone?: boolean;
}

const SAMPLE_TEST_IMEI = '356938035643809';

export const WarrantyCheckerTool: React.FC<WarrantyCheckerToolProps> = ({
  standalone = false,
}) => {
  const { lang, products } = useShop();
  const isAr = lang === 'ar';

  const [queryInput, setQueryInput] = useState('');
  const [customPurchaseDate, setCustomPurchaseDate] = useState('');
  const [estimatorTermMonths, setEstimatorTermMonths] = useState<12 | 24>(12);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [result, setResult] = useState<WarrantyLookupResult | null>(null);
  const [checkedQuery, setCheckedQuery] = useState('');
  const [checkedInputKind, setCheckedInputKind] = useState<WarrantyInputKind>('empty');
  const [imeiInfo, setImeiInfo] = useState<ImeiValidationResult | null>(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scannedCodeNotice, setScannedCodeNotice] = useState<string | null>(null);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [recentLookups, setRecentLookups] = useState<RecentWarrantyLookupEntry[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      return parseRecentWarrantyLookups(localStorage.getItem(RECENT_WARRANTY_LOOKUPS_KEY));
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!copiedId) return;
    const timer = window.setTimeout(() => setCopiedId(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedId]);

  const persistRecentLookup = (entry: RecentWarrantyLookupEntry) => {
    setRecentLookups((prev) => {
      const next = upsertRecentWarrantyLookup(prev, entry);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(RECENT_WARRANTY_LOOKUPS_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
      }
      return next;
    });
  };

  const clearRecentLookups = () => {
    setRecentLookups([]);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(RECENT_WARRANTY_LOOKUPS_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  };

  const copyText = async (text: string, token: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedId(token);
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'true');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedId(token);
    } catch {
      // Silent fallback
    }
  };

  const liveInputKind = classifyWarrantyInput(queryInput);
  const liveImeiCheck = queryInput.trim() ? validateImei(queryInput) : null;

  const runLookup = async (rawQuery: string, purchaseDateOverride?: string) => {
    const sanitized = sanitizeVerificationInput(rawQuery);
    if (!sanitized) return;

    const kind = classifyWarrantyInput(sanitized);
    const parsedImei = validateImei(sanitized);

    setCheckedQuery(sanitized);
    setCheckedInputKind(kind);
    setImeiInfo(parsedImei.isImeiCandidate ? parsedImei : null);
    setLookupError(null);

    // Reject malformed 15-digit IMEI check digit immediately with clear diagnostics
    if (kind === 'imei_invalid_checksum') {
      setResult(null);
      setHasSearched(true);
      persistRecentLookup({
        query: sanitized,
        inputKind: kind,
        statusLabelEn: 'Invalid IMEI checksum',
        statusLabelAr: 'رقم IMEI غير مطابق',
        checkedAtIso: new Date().toISOString(),
      });
      return;
    }

    setIsSearching(true);
    try {
      const effectiveDate =
        purchaseDateOverride !== undefined ? purchaseDateOverride : customPurchaseDate;
      const found = await lookupWarrantyInFirestore(
        sanitized,
        products,
        effectiveDate || undefined
      );
      setResult(found);
      setHasSearched(true);

      if (found && found.items.length > 0) {
        const primaryStatus = found.items[0].calculation.status;
        const labels: Record<WarrantyCoverageStatus, { en: string; ar: string }> = {
          active: { en: 'Valid', ar: 'سارية' },
          expiring_soon: { en: 'Expiring Soon', ar: 'قريبة الانتهاء' },
          expired: { en: 'Expired', ar: 'منتهية' },
          claimed: { en: 'Claimed', ar: 'تمت المطالبة' },
          pending_activation: { en: 'Pending Delivery', ar: 'قيد التفعيل' },
          cancelled_void: { en: 'Void', ar: 'ملغاة' },
          coverage_info_only: { en: 'Policy Verified', ar: 'تغطية معتمدة' },
        };
        persistRecentLookup({
          query: found.query,
          inputKind: kind === 'empty' ? 'serial_or_sku' : kind,
          statusLabelEn: labels[primaryStatus].en,
          statusLabelAr: labels[primaryStatus].ar,
          checkedAtIso: new Date().toISOString(),
        });
      } else if (kind === 'imei_valid') {
        persistRecentLookup({
          query: sanitized,
          inputKind: 'imei_valid',
          statusLabelEn: 'IMEI Format Valid',
          statusLabelAr: 'IMEI صالح شكلياً',
          checkedAtIso: new Date().toISOString(),
        });
      }
    } catch (err) {
      console.warn('Warranty check notice:', err);
      setLookupError(
        isAr
          ? 'تعذر إتمام الفحص حالياً. يرجى المحاولة مرة أخرى أو التواصل عبر واتساب \u206670 773 067\u2069.'
          : 'Unable to complete the check right now. Please try again or contact support on 70 773 067.'
      );
      setResult(null);
      setHasSearched(true);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setScannedCodeNotice(null);
    runLookup(queryInput);
  };

  const handleSampleClick = (sampleQuery: string) => {
    setScannedCodeNotice(null);
    setQueryInput(sampleQuery);
    setCustomPurchaseDate('');
    runLookup(sampleQuery, '');
  };

  const handleClear = () => {
    setQueryInput('');
    setCustomPurchaseDate('');
    setResult(null);
    setHasSearched(false);
    setLookupError(null);
    setScannedCodeNotice(null);
    setImeiInfo(null);
    setCheckedQuery('');
    setCheckedInputKind('empty');
  };

  const handleQrDetected = (rawPayload: string) => {
    setIsScannerOpen(false);
    const parsed = parseScannedWarrantyCode(rawPayload);
    if (!parsed) return;
    setQueryInput(parsed.lookupValue);
    setCustomPurchaseDate('');
    setScannedCodeNotice(parsed.lookupValue);
    runLookup(parsed.lookupValue, '');
  };

  const handleCustomDateChange = (nextDate: string) => {
    setCustomPurchaseDate(nextDate);
    if (!result || result.matchType === 'order_id') return;

    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        coverageStartSource: nextDate ? 'custom_purchase_date' : 'catalog_policy',
        items: prev.items.map((item) => ({
          ...item,
          calculation: calculateWarrantyPeriod({
            startDateIso: nextDate ? new Date(`${nextDate}T00:00:00Z`).toISOString() : null,
            warrantyMonths: item.calculation.warrantyMonths,
          }),
        })),
      };
    });
  };

  const getStatusMeta = (
    status: WarrantyCoverageStatus,
    expiryDateIso?: string | null,
    claimInfo?: {
      status: 'claimed' | 'in_service' | 'replaced';
      claimedAt: string;
      claimReference?: string;
      resolution?: string;
      resolutionAr?: string;
    }
  ) => {
    switch (status) {
      case 'active':
        return {
          shortLabel: isAr ? 'سارية (صالح)' : 'Valid',
          title: isAr ? 'الكفالة سارية المفعول' : 'Valid Warranty',
          summary: expiryDateIso
            ? isAr
              ? `تغطية كاملة سارية حتى ${formatWarrantyDate(expiryDateIso, lang)} ضد عيوب التصنيع.`
              : `Full official protection active through ${formatWarrantyDate(expiryDateIso, lang)}.`
            : isAr
            ? 'كفالة المتجر الرسمية سارية المفعول ضد عيوب التصنيع.'
            : 'Official store warranty is active and valid.',
          badgeClasses:
            'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700/70',
          bannerClasses:
            'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/60',
          iconWrapClasses:
            'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60',
          titleClasses: 'text-emerald-900 dark:text-emerald-200',
          barClass: 'bg-emerald-500',
          icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
          largeIcon: <CheckCircle2 className="w-5 h-5 shrink-0" />,
        };
      case 'expiring_soon':
        return {
          shortLabel: isAr ? 'سارية · قريبة الانتهاء' : 'Valid · Expiring Soon',
          title: isAr ? 'الكفالة سارية وتنتهي قريباً' : 'Valid Warranty (Expiring Soon)',
          summary: expiryDateIso
            ? isAr
              ? `متبقي 30 يوماً أو أقل — تنتهي التغطية في ${formatWarrantyDate(expiryDateIso, lang)}.`
              : `30 days or fewer remaining — coverage expires on ${formatWarrantyDate(expiryDateIso, lang)}.`
            : isAr
            ? 'تنتهي فترة الكفالة خلال أقل من شهر.'
            : 'Warranty period ends within 30 days.',
          badgeClasses:
            'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700/70',
          bannerClasses:
            'bg-amber-50/70 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/60',
          iconWrapClasses:
            'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-700/60',
          titleClasses: 'text-amber-900 dark:text-amber-200',
          barClass: 'bg-amber-500',
          icon: <AlertTriangle className="w-4 h-4 shrink-0" />,
          largeIcon: <AlertTriangle className="w-5 h-5 shrink-0" />,
        };
      case 'expired':
        return {
          shortLabel: isAr ? 'منتهية الصلاحية' : 'Expired',
          title: isAr ? 'انتهت مدة الكفالة' : 'Warranty Expired',
          summary: expiryDateIso
            ? isAr
              ? `انتهت فترة التغطية المجانية في ${formatWarrantyDate(expiryDateIso, lang)}. تتوفر خدمات صيانة مدفوعة في المتجر.`
              : `Coverage period ended on ${formatWarrantyDate(expiryDateIso, lang)}. Paid repair support remains available.`
            : isAr
            ? 'انتهت فترة الكفالة الرسمية لهذا الجهاز.'
            : 'Official warranty coverage period has ended for this item.',
          badgeClasses:
            'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700/70',
          bannerClasses:
            'bg-rose-50/70 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/60',
          iconWrapClasses:
            'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-700/60',
          titleClasses: 'text-rose-900 dark:text-rose-200',
          barClass: 'bg-rose-500',
          icon: <XCircle className="w-4 h-4 shrink-0" />,
          largeIcon: <XCircle className="w-5 h-5 shrink-0" />,
        };
      case 'claimed':
        return {
          shortLabel: isAr ? 'تمت المطالبة' : 'Claimed',
          title: isAr ? 'تمت المطالبة بالكفالة واستيفاؤها' : 'Warranty Claimed',
          summary: claimInfo
            ? isAr
              ? `تم تنفيذ المطالبة ${claimInfo.claimReference ? `(${claimInfo.claimReference}) ` : ''}بتاريخ ${formatWarrantyDate(claimInfo.claimedAt, lang)}${claimInfo.resolutionAr ? ` — ${claimInfo.resolutionAr}` : '.'}`
              : `Claim ${claimInfo.claimReference ? `#${claimInfo.claimReference} ` : ''}processed on ${formatWarrantyDate(claimInfo.claimedAt, lang)}${claimInfo.resolution ? ` — ${claimInfo.resolution}` : '.'}`
            : isAr
            ? 'تمت معالجة مطالبة الكفالة لهذا الجهاز مسبقاً.'
            : 'Warranty entitlement for this item has already been claimed and serviced.',
          badgeClasses:
            'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700/70',
          bannerClasses:
            'bg-indigo-50/70 dark:bg-indigo-950/35 border-indigo-200 dark:border-indigo-800/60',
          iconWrapClasses:
            'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-700/60',
          titleClasses: 'text-indigo-900 dark:text-indigo-200',
          barClass: 'bg-indigo-500',
          icon: <ClipboardCheck className="w-4 h-4 shrink-0" />,
          largeIcon: <ClipboardCheck className="w-5 h-5 shrink-0" />,
        };
      case 'pending_activation':
        return {
          shortLabel: isAr ? 'قيد التفعيل' : 'Pending Delivery',
          title: isAr ? 'تبدأ الكفالة فور التسليم' : 'Activates Upon Delivery',
          summary: isAr
            ? 'الطلب قيد التجهيز أو التوصيل؛ يبدأ احتساب مدة الكفالة الرسمية من يوم الاستلام.'
            : 'Order is in transit; your official warranty coverage starts automatically upon delivery.',
          badgeClasses:
            'bg-[#EAF3FF] dark:bg-[#172540] text-[#007AFF] dark:text-[#38BDF8] border-[#93C5FD] dark:border-[#1E3A5F]',
          bannerClasses:
            'bg-[#EAF3FF]/70 dark:bg-[#172540]/60 border-[#BAE6FD] dark:border-[#1E3A5F]',
          iconWrapClasses:
            'bg-[#DBEAFE] dark:bg-[#1E3A5F] text-[#007AFF] dark:text-[#38BDF8] border-[#93C5FD] dark:border-[#1E3A5F]',
          titleClasses: 'text-[#0F294A] dark:text-[#E0F2FE]',
          barClass: 'bg-[#007AFF]',
          icon: <Clock className="w-4 h-4 shrink-0" />,
          largeIcon: <Clock className="w-5 h-5 shrink-0" />,
        };
      case 'cancelled_void':
        return {
          shortLabel: isAr ? 'ملغاة' : 'Void',
          title: isAr
            ? 'الكفالة ملغاة (طلب ملغى / مرتجع)'
            : 'Warranty Void (Cancelled / Returned)',
          summary: isAr
            ? 'تم إلغاء هذا الطلب أو إرجاعه ولا تشمله تغطية الكفالة.'
            : 'This order was cancelled or returned and does not carry active warranty coverage.',
          badgeClasses:
            'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600',
          bannerClasses:
            'bg-slate-100/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700',
          iconWrapClasses:
            'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600',
          titleClasses: 'text-slate-900 dark:text-slate-100',
          barClass: 'bg-slate-400',
          icon: <Ban className="w-4 h-4 shrink-0" />,
          largeIcon: <Ban className="w-5 h-5 shrink-0" />,
        };
      case 'coverage_info_only':
        return {
          shortLabel: isAr ? 'تغطية معتمدة' : 'Valid Policy · Add Date',
          title: isAr
            ? 'الجهاز مشمول بالكفالة — أدخل تاريخ الفاتورة'
            : 'Eligible Coverage · Enter Purchase Date',
          summary: isAr
            ? 'تم التحقق من فترة الكفالة القياسية لهذا المنتج. اختر تاريخ الشراء أعلاه لعرض الحالة النهائية (سارية / منتهية).'
            : 'Product verified in catalog. Select your invoice date above to check whether your coverage is Valid or Expired.',
          badgeClasses:
            'bg-[#EAF3FF] dark:bg-[#172540] text-[#007AFF] dark:text-[#38BDF8] border-[#93C5FD] dark:border-[#1E3A5F]',
          bannerClasses:
            'bg-[#EAF3FF]/70 dark:bg-[#172540]/60 border-[#BAE6FD] dark:border-[#1E3A5F]',
          iconWrapClasses:
            'bg-[#DBEAFE] dark:bg-[#1E3A5F] text-[#007AFF] dark:text-[#38BDF8] border-[#93C5FD] dark:border-[#1E3A5F]',
          titleClasses: 'text-[#0F294A] dark:text-[#E0F2FE]',
          barClass: 'bg-[#007AFF]',
          icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
          largeIcon: <ShieldCheck className="w-5 h-5 shrink-0" />,
        };
    }
  };

  const formatRemainingDuration = (months: number, extraDays: number, totalDays: number) => {
    if (totalDays <= 0) {
      return isAr ? '0 يوم متبقي' : '0 days left';
    }
    if (isAr) {
      if (months > 0) {
        return extraDays > 0
          ? `${months} شهر و ${extraDays} يوم (${totalDays} يوم)`
          : `${months} شهر (${totalDays} يوم)`;
      }
      return `${totalDays} يوم متبقي`;
    }
    if (months > 0) {
      const mLabel = months === 1 ? 'mo' : 'mos';
      const dLabel = extraDays === 1 ? 'day' : 'days';
      return extraDays > 0
        ? `${months} ${mLabel}, ${extraDays} ${dLabel} (${totalDays}d left)`
        : `${months} ${mLabel} (${totalDays}d left)`;
    }
    return `${totalDays} ${totalDays === 1 ? 'day' : 'days'} remaining`;
  };

  const imeiEstimate =
    customPurchaseDate && checkedInputKind === 'imei_valid'
      ? calculateWarrantyPeriod({
          startDateIso: new Date(`${customPurchaseDate}T00:00:00Z`).toISOString(),
          warrantyMonths: estimatorTermMonths,
        })
      : null;

  return (
    <section
      data-testid="warranty-checker-section"
      aria-labelledby="warranty-checker-heading"
      className={
        standalone
          ? 'w-full'
          : 'mt-16 sm:mt-20 pt-14 border-t border-[#DCE5F0] dark:border-[#1E293B]'
      }
    >
      <div className="max-w-4xl mx-auto rounded-3xl bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] p-5 sm:p-8 md:p-10 shadow-xs">
        {/* Tool Header */}
        <div className="text-center max-w-2xl mx-auto mb-8 space-y-2.5">
          <div className="text-xs font-semibold text-[#007AFF] dark:text-[#38BDF8] inline-flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              {isAr
                ? 'التحقق الرسمي من الكفالة · الرقم التسلسلي أو IMEI'
                : 'Official Warranty Verification · Serial & IMEI Check'}
            </span>
          </div>
          {standalone ? (
            <h1
              id="warranty-checker-heading"
              className="scroll-mt-24 text-2xl sm:text-4xl font-black text-[#172033] dark:text-[#F8FAFC] tracking-tight text-balance"
            >
              {isAr ? 'تحقّق من كفالة جهازك الرسمية' : 'Verify Your Device Warranty Coverage'}
            </h1>
          ) : (
            <h2
              id="warranty-checker-heading"
              className="scroll-mt-24 text-2xl sm:text-3xl font-black text-[#172033] dark:text-[#F8FAFC] tracking-tight text-balance"
            >
              {isAr ? 'فحص فترة الكفالة المتبقية' : 'Check Your Remaining Warranty'}
            </h2>
          )}
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 leading-relaxed">
            {isAr
              ? 'أدخل رقم IMEI المكوّن من 15 رقماً، أو الرقم التسلسلي / الباركود / SKU، أو رقم طلبك (مثل OAA-2027-1001) للتحقق الفوري من صحة الرقم وحالة التغطية.'
              : 'Enter a 15-digit IMEI, device Serial Number / Barcode / SKU, or Order ID (e.g. OAA-2027-1001) to validate your device number and check coverage status.'}
          </p>
        </div>

        {/* Lookup Form */}
        <form onSubmit={handleSubmit} className="space-y-3 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="warranty-lookup-input"
              className="block text-xs font-bold text-[#172033] dark:text-slate-200"
            >
              {isAr
                ? 'رقم IMEI أو الرقم التسلسلي / الباركود / رقم الطلب'
                : 'IMEI Number, Serial / Barcode / SKU, or Order ID'}
            </label>

            {queryInput.trim().length > 0 && (
              <span
                data-testid="warranty-live-input-hint"
                className={`text-[11px] font-semibold tabular-nums ${
                  liveInputKind === 'imei_valid'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : liveInputKind === 'imei_invalid_checksum'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-[#64748B] dark:text-slate-400'
                }`}
              >
                {liveInputKind === 'imei_valid'
                  ? isAr
                    ? '15 رقماً · رقم IMEI صحيح (Checksum مطابق)'
                    : '15-digit IMEI · Valid GSMA checksum'
                  : liveInputKind === 'imei_invalid_checksum'
                  ? isAr
                    ? `15 رقماً · خطأ في رقم التحقق (المتوقع ${liveImeiCheck?.expectedCheckDigit})`
                    : `15-digit IMEI · Checksum mismatch (expected ${liveImeiCheck?.expectedCheckDigit})`
                  : liveInputKind === 'order_id'
                  ? isAr
                    ? 'تم التعرف كـ رقم طلب'
                    : 'Detected: Order ID'
                  : isAr
                  ? 'تم التعرف كـ رقم تسلسلي / باركود / SKU'
                  : 'Detected: Serial / Barcode / SKU'}
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#64748B] dark:text-slate-400 absolute left-4 rtl:left-auto rtl:right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="warranty-lookup-input"
                data-testid="warranty-lookup-input"
                type="text"
                autoComplete="off"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder={
                  isAr
                    ? 'IMEI (15 رقماً) أو تسلسلي أو رقم طلب'
                    : 'IMEI (15 digits), Serial, or Order ID'
                }
                dir="ltr"
                className="w-full bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] rounded-2xl pl-11 pr-10 rtl:pl-10 rtl:pr-11 py-3.5 text-xs sm:text-sm font-mono tabular-nums text-[#172033] dark:text-[#F8FAFC] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#38BDF8] transition-colors"
              />
              {queryInput && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label={isAr ? 'مسح البحث' : 'Clear warranty search'}
                  className="absolute right-3 rtl:right-auto rtl:left-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-[#64748B] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsScannerOpen(true)}
                aria-label={isAr ? 'مسح رمز QR بالكاميرا' : 'Scan QR code with camera'}
                className="px-4 py-3.5 rounded-2xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] dark:hover:border-[#38BDF8] text-[#172033] dark:text-[#F8FAFC] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <QrCode className="w-4 h-4 text-[#007AFF] dark:text-[#38BDF8]" />
                <span>{isAr ? 'مسح QR' : 'Scan QR'}</span>
              </button>

              <button
                type="submit"
                data-testid="warranty-check-submit-btn"
                disabled={isSearching || !queryInput.trim()}
                className="flex-1 sm:flex-initial px-6 py-3.5 rounded-2xl bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm shadow-[#007AFF]/25 whitespace-nowrap shrink-0"
              >
                {isSearching ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isAr ? 'جاري الفحص...' : 'Checking...'}</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>{isAr ? 'فحص الكفالة' : 'Check Warranty'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {scannedCodeNotice && (
            <div
              role="status"
              data-testid="qr-scanned-notice"
              className="px-3.5 py-2 rounded-xl bg-[#EAF3FF] dark:bg-[#172540] border border-[#BAE6FD] dark:border-[#1E3A5F] text-xs text-[#0F294A] dark:text-[#E0F2FE] flex items-center gap-2"
            >
              <QrCode className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8] shrink-0" />
              <span>
                {isAr ? 'تمت قراءة الرمز بنجاح:' : 'Scanned code from sticker:'}{' '}
                <strong dir="ltr" className="font-mono">
                  {scannedCodeNotice}
                </strong>
              </span>
            </div>
          )}
        </form>

        {/* Sample Lookups + How to Find IMEI Toggle */}
        <div className="mt-4 flex flex-col gap-3 print:hidden">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B] dark:text-slate-400">
            <span className="font-semibold me-1">
              {isAr ? 'أمثلة سريعة:' : 'Quick samples:'}
            </span>
            {SAMPLE_WARRANTY_LOOKUPS.map((sample) => (
              <button
                key={sample.query}
                type="button"
                data-testid={`sample-warranty-${sample.query}`}
                onClick={() => handleSampleClick(sample.query)}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] dark:hover:border-[#38BDF8] text-[#007AFF] dark:text-[#38BDF8] font-mono transition-colors cursor-pointer whitespace-nowrap"
              >
                {isAr ? sample.labelAr : sample.labelEn}
              </button>
            ))}
            <button
              type="button"
              data-testid="sample-imei-btn"
              onClick={() => handleSampleClick(SAMPLE_TEST_IMEI)}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] dark:hover:border-[#38BDF8] text-[#172033] dark:text-slate-200 font-mono transition-colors cursor-pointer whitespace-nowrap"
            >
              {isAr ? 'IMEI تجريبي' : `IMEI: ${SAMPLE_TEST_IMEI}`}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              data-testid="toggle-imei-guide-btn"
              aria-expanded={isGuideOpen}
              onClick={() => setIsGuideOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] dark:text-slate-300 hover:text-[#007AFF] dark:hover:text-[#38BDF8] transition-colors cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isAr
                  ? 'كيف أجد رقم IMEI أو الرقم التسلسلي لجهازي؟'
                  : 'How to find your device IMEI or serial number'}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isGuideOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>

          {isGuideOpen && (
            <div
              data-testid="imei-finder-guide"
              className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs"
            >
              <div className="space-y-1.5">
                <p className="font-bold text-[#172033] dark:text-[#F8FAFC]">
                  {isAr ? '1. رمز الاتصال السريع' : '1. Dial Code (Any Phone)'}
                </p>
                <p className="text-[#64748B] dark:text-slate-400 leading-relaxed">
                  {isAr
                    ? 'افتح تطبيق الهاتف واطلب الرمز التالي لإظهار رقم IMEI فوراً على الشاشة:'
                    : 'Open your Phone dialer and type this code to display your IMEI instantly:'}
                </p>
                <div className="inline-flex items-center gap-2 pt-0.5">
                  <code
                    dir="ltr"
                    className="px-2.5 py-1 rounded-lg bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] font-mono font-bold text-[#007AFF] dark:text-[#38BDF8]"
                  >
                    *#06#
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText('*#06#', 'dial-code')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#64748B] dark:text-slate-300 hover:text-[#007AFF] cursor-pointer"
                  >
                    {copiedId === 'dial-code' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{isAr ? 'تم النسخ' : 'Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{isAr ? 'نسخ' : 'Copy'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="font-bold text-[#172033] dark:text-[#F8FAFC]">
                  {isAr ? '2. من إعدادات الجهاز' : '2. Device Settings'}
                </p>
                <p className="text-[#64748B] dark:text-slate-400 leading-relaxed">
                  {isAr
                    ? 'آيفون: الإعدادات ← عام ← حول (Serial / IMEI). أندرويد: الإعدادات ← حول الهاتف ← الحالة.'
                    : 'iPhone: Settings → General → About. Android: Settings → About phone → Status / IMEI.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="font-bold text-[#172033] dark:text-[#F8FAFC]">
                  {isAr ? '3. ملصق العلبة والفاتورة' : '3. Retail Box & Invoice'}
                </p>
                <p className="text-[#64748B] dark:text-slate-400 leading-relaxed">
                  {isAr
                    ? 'تجد الرقم التسلسلي أو الباركود خلف العلبة أو استخدم زر «مسح QR» أعلاه للقراءة المباشرة.'
                    : 'Check the barcode sticker on the original box or invoice, or tap “Scan QR” above to capture it.'}
                </p>
              </div>
            </div>
          )}

          {/* Recent Checks Strip */}
          {recentLookups.length > 0 && !hasSearched && (
            <div
              data-testid="recent-warranty-lookups"
              className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE5F0]/80 dark:border-[#1E293B] text-[11px]"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 font-semibold text-[#64748B] dark:text-slate-400">
                  <History className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? 'فحوصاتك الأخيرة:' : 'Recent checks:'}</span>
                </span>
                {recentLookups.map((item) => (
                  <button
                    key={item.query}
                    type="button"
                    onClick={() => handleSampleClick(item.query)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] dark:hover:border-[#38BDF8] text-[#172033] dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    <span dir="ltr" className="font-mono font-semibold">
                      {item.query}
                    </span>
                    <span className="text-[#64748B] dark:text-slate-400">
                      · {isAr ? item.statusLabelAr : item.statusLabelEn}
                    </span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={clearRecentLookups}
                className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isAr ? 'مسح السجل' : 'Clear'}
              </button>
            </div>
          )}
        </div>

        {/* Lookup Results */}
        {hasSearched && (
          <div className="mt-8 space-y-5" aria-live="polite">
            {lookupError ? (
              <div className="p-6 rounded-2xl bg-white dark:bg-[#0E1726] border border-rose-200 dark:border-rose-900/60 text-center space-y-2">
                <AlertTriangle className="w-7 h-7 text-rose-500 mx-auto" />
                <p className="text-xs sm:text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">
                  {lookupError}
                </p>
              </div>
            ) : checkedInputKind === 'imei_invalid_checksum' && imeiInfo ? (
              /* Invalid 15-Digit IMEI Checksum Diagnostic */
              <div
                role="alert"
                data-testid="imei-invalid-checksum-card"
                className="p-6 sm:p-7 rounded-2xl bg-white dark:bg-[#0E1726] border border-rose-200 dark:border-rose-900/60 space-y-4"
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                    <XCircle className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <h3 className="text-sm sm:text-base font-black text-rose-900 dark:text-rose-200">
                      {isAr
                        ? 'رقم IMEI غير صحيح (فشل التحقق الرياضي Luhn)'
                        : 'Invalid IMEI Number (Luhn Checksum Failed)'}
                    </h3>
                    <p className="text-xs text-[#475569] dark:text-slate-300 leading-relaxed">
                      {isAr
                        ? 'الرقم الذي أدخلته مكوّن من 15 رقماً لكن رقم التحقق الأخير لا يتطابق مع معيار GSMA العالمي. يرجى مراجعة الرقم عبر طلب *#06#.'
                        : 'This 15-digit number does not pass the standard GSMA Luhn check digit verification. Please re-check your IMEI by dialing *#06# on the device.'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#DCE5F0]/80 dark:border-[#1E293B] text-xs">
                  <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0]/80 dark:border-[#1E293B]">
                    <span className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                      {isAr ? 'الرقم المدخل' : 'Entered IMEI'}
                    </span>
                    <span
                      dir="ltr"
                      className="mt-1 block font-mono font-bold tabular-nums text-[#172033] dark:text-[#F8FAFC]"
                    >
                      {formatImeiSegments(imeiInfo.normalized)}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0]/80 dark:border-[#1E293B]">
                    <span className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                      {isAr ? 'رقم التحقق المدخل' : 'Entered Check Digit'}
                    </span>
                    <span className="mt-1 block font-mono font-black tabular-nums text-rose-600 dark:text-rose-400">
                      {imeiInfo.checkDigit}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0]/80 dark:border-[#1E293B]">
                    <span className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                      {isAr ? 'رقم التحقق المتوقع' : 'Expected Check Digit'}
                    </span>
                    <span className="mt-1 block font-mono font-black tabular-nums text-emerald-700 dark:text-emerald-400">
                      {imeiInfo.expectedCheckDigit}
                    </span>
                  </div>
                </div>
              </div>
            ) : result ? (
              <div className="space-y-4">
                {/* Summary Banner */}
                <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#EAF3FF] dark:bg-[#172540] border border-[#BAE6FD] dark:border-[#1E3A5F] text-[#007AFF] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
                      <PackageCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[#64748B] dark:text-slate-400">
                          {result.matchType === 'order_id'
                            ? isAr
                              ? 'رقم الطلب:'
                              : 'Order Reference:'
                            : isAr
                            ? 'تمت مطابقة الجهاز:'
                            : 'Matched Product Code:'}
                        </span>
                        <span
                          dir="ltr"
                          className="font-mono text-sm font-black tabular-nums text-[#172033] dark:text-[#F8FAFC]"
                        >
                          {result.query}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                        <Database className="w-3 h-3 text-[#007AFF] dark:text-[#38BDF8] shrink-0" />
                        <span>
                          {result.dataSource === 'firestore'
                            ? isAr
                              ? 'تم التحقق مباشرة من قاعدة بيانات Firestore'
                              : 'Verified via store Firestore database'
                            : isAr
                            ? 'تم التحقق من سجل الطلبات المحلي المتزامن'
                            : 'Verified via synced local store record'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {result.items.length === 1 && (() => {
                      const primaryCalc = result.items[0].calculation;
                      const summaryStatus = getStatusMeta(
                        primaryCalc.status,
                        primaryCalc.expiryDateIso,
                        primaryCalc.claimInfo
                      );
                      return (
                        <span
                          role="status"
                          data-testid="warranty-summary-status"
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border whitespace-nowrap ${summaryStatus.badgeClasses}`}
                        >
                          {summaryStatus.icon}
                          <span>{summaryStatus.shortLabel}</span>
                        </span>
                      );
                    })()}
                    {result.orderDateIso && (
                      <div className="text-xs text-[#64748B] dark:text-slate-400 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#007AFF]" />
                        <span>
                          {isAr ? 'تاريخ الطلب:' : 'Order Date:'}{' '}
                          <strong className="text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                            {formatWarrantyDate(result.orderDateIso, lang)}
                          </strong>
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => typeof window !== 'undefined' && window.print()}
                      className="print:hidden px-3 py-1.5 rounded-xl bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] text-[#172033] dark:text-[#F8FAFC] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#007AFF]" />
                      <span>{isAr ? 'طباعة' : 'Print'}</span>
                    </button>
                  </div>
                </div>

                {/* Purchase Date Estimator for Serial / Barcode / SKU lookups */}
                {result.matchType !== 'order_id' && (
                  <div className="print:hidden p-4 sm:p-5 rounded-2xl bg-[#EAF3FF]/70 dark:bg-[#0E1726] border border-[#BAE6FD] dark:border-[#1E293B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <label
                        htmlFor="warranty-purchase-date"
                        className="block text-xs font-bold text-[#172033] dark:text-[#F8FAFC]"
                      >
                        {isAr
                          ? 'أدخل تاريخ الشراء / الفاتورة لحساب الأيام المتبقية بدقة:'
                          : 'Enter your invoice / purchase date to calculate exact remaining days:'}
                      </label>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                        {isAr
                          ? 'أو أدخل رقم طلبك أعلاه (مثل OAA-2027-1001) للتحقق التلقائي من تاريخ التسليم.'
                          : 'Or enter your Order ID above (e.g. OAA-2027-1001) for automatic delivery-date verification.'}
                      </p>
                    </div>
                    <input
                      id="warranty-purchase-date"
                      type="date"
                      value={customPurchaseDate}
                      max={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => handleCustomDateChange(e.target.value)}
                      dir="ltr"
                      className="bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] rounded-xl px-3.5 py-2 text-xs font-mono text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF] shrink-0"
                    />
                  </div>
                )}

                {/* Per-Item Warranty Breakdown Cards */}
                <div className="space-y-3">
                  {result.items.map((item, idx) => {
                    const statusMeta = getStatusMeta(
                      item.calculation.status,
                      item.calculation.expiryDateIso,
                      item.calculation.claimInfo
                    );
                    const hasComputedDates =
                      item.calculation.status === 'active' ||
                      item.calculation.status === 'expiring_soon' ||
                      item.calculation.status === 'expired';
                    const isClaimed = item.calculation.status === 'claimed';
                    const displayName =
                      isAr && item.productNameAr ? item.productNameAr : item.productName;
                    const startDateLabel = formatWarrantyDate(item.calculation.startDateIso, lang);
                    const expiryDateLabel =
                      isClaimed && item.calculation.claimInfo?.claimedAt
                        ? formatWarrantyDate(item.calculation.claimInfo.claimedAt, lang)
                        : item.calculation.expiryDateIso
                        ? formatWarrantyDate(item.calculation.expiryDateIso, lang)
                        : item.calculation.status === 'cancelled_void'
                        ? '—'
                        : isAr
                        ? 'يُحدد عند الفاتورة'
                        : 'Set on Invoice';
                    const remainingLabel = isClaimed
                      ? isAr
                        ? item.calculation.claimInfo?.status === 'replaced'
                          ? 'تم الاستبدال'
                          : item.calculation.claimInfo?.status === 'in_service'
                          ? 'قيد الصيانة'
                          : 'تمت المطالبة'
                        : item.calculation.claimInfo?.status === 'replaced'
                        ? 'Replaced'
                        : item.calculation.claimInfo?.status === 'in_service'
                        ? 'In Service'
                        : 'Claim Fulfilled'
                      : hasComputedDates
                      ? formatRemainingDuration(
                          item.calculation.remainingMonthsApprox,
                          item.calculation.remainingExtraDays,
                          item.calculation.remainingDays
                        )
                      : item.calculation.status === 'pending_activation'
                      ? `${item.calculation.warrantyMonths} ${isAr ? 'شهراً كاملة' : 'Full Months'}`
                      : item.calculation.status === 'cancelled_void'
                      ? isAr
                        ? 'غير مشمول'
                        : 'Void'
                      : `${item.calculation.warrantyMonths} ${isAr ? 'شهراً' : 'Months'}`;

                    const copyToken = `summary-${item.productId}-${idx}`;
                    const copyPayload = buildWarrantySummaryCopyText({
                      query: result.query,
                      productName: displayName,
                      status: item.calculation.status,
                      statusLabel: statusMeta.shortLabel,
                      warrantyMonths: item.calculation.warrantyMonths,
                      startDateLabel,
                      expiryDateLabel,
                      remainingLabel,
                      lang,
                      imeiFormatted: imeiInfo?.isValid
                        ? formatImeiSegments(imeiInfo.normalized)
                        : undefined,
                    });

                    const whatsappMessage = encodeURIComponent(
                      item.calculation.status === 'expired'
                        ? `Hello ON ALAA STORE, I checked warranty for ${result.query} (${item.productName}) which is expired, and would like to inquire about paid repair options.`
                        : isClaimed && item.calculation.claimInfo?.claimReference
                        ? `Hello ON ALAA STORE, I am following up on warranty claim ${item.calculation.claimInfo.claimReference} for ${result.query} (${item.productName}).`
                        : `Hello ON ALAA STORE, I checked warranty for ${result.query} (${item.productName}) and would like support regarding my warranty coverage.`
                    );

                    return (
                      <div
                        key={`${item.productId}-${idx}`}
                        data-warranty-status={item.calculation.status}
                        className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] space-y-4 shadow-xs"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="flex items-start gap-3.5 min-w-0">
                            {item.image && (
                              <LazyImage
                                src={item.image}
                                alt={displayName}
                                width={56}
                                height={56}
                                responsiveSizes="56px"
                                loading="lazy"
                                wrapperClassName="w-14 h-14 rounded-xl overflow-hidden border border-[#DCE5F0] dark:border-[#1E293B] bg-[#F8FAFC] shrink-0"
                                className="w-full h-full object-cover"
                              />
                            )}
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#007AFF] dark:text-[#38BDF8]">
                                <span>{item.brand}</span>
                                {item.sku && (
                                  <span dir="ltr" className="font-mono text-[#64748B] dark:text-slate-400">
                                    · SKU: {item.sku}
                                  </span>
                                )}
                                {item.barcode && (
                                  <span dir="ltr" className="font-mono text-[#64748B] dark:text-slate-400">
                                    · SN: {item.barcode}
                                  </span>
                                )}
                              </div>
                              <h3 className="font-bold text-sm sm:text-base text-[#172033] dark:text-[#F8FAFC] leading-snug">
                                {displayName}
                              </h3>
                              {(item.color || item.variantName || item.quantity > 1) && (
                                <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                                  {[
                                    item.color,
                                    item.variantName,
                                    item.quantity > 1 ? `Qty: ${item.quantity}` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              )}
                            </div>
                          </div>

                          <span
                            role="status"
                            data-testid="warranty-item-status-badge"
                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-extrabold border shrink-0 self-start whitespace-nowrap ${statusMeta.badgeClasses}`}
                          >
                            {statusMeta.icon}
                            <span>{statusMeta.shortLabel}</span>
                          </span>
                        </div>

                        {/* Visual Status Indicator Banner */}
                        <div
                          role="status"
                          data-testid="warranty-status-indicator"
                          className={`p-3.5 sm:p-4 rounded-xl border flex items-start sm:items-center gap-3.5 ${statusMeta.bannerClasses}`}
                        >
                          <div
                            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${statusMeta.iconWrapClasses}`}
                          >
                            {statusMeta.largeIcon}
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`text-xs sm:text-sm font-black ${statusMeta.titleClasses}`}>
                                {statusMeta.title}
                              </span>
                              {isClaimed && item.calculation.claimInfo?.claimReference && (
                                <span
                                  dir="ltr"
                                  className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#0E1726]/80 border border-indigo-200 dark:border-indigo-700/60 font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
                                >
                                  {item.calculation.claimInfo.claimReference}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#475569] dark:text-slate-300 leading-relaxed">
                              {statusMeta.summary}
                            </p>
                          </div>
                        </div>

                        {/* Warranty Metrics Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#DCE5F0]/70 dark:border-[#1E293B]">
                          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0]/80 dark:border-[#1E293B]">
                            <span className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                              {isAr ? 'مدة الكفالة' : 'Coverage Term'}
                            </span>
                            <span className="mt-1 block text-sm font-black tabular-nums text-[#172033] dark:text-[#F8FAFC]">
                              {item.calculation.warrantyMonths} {isAr ? 'شهراً' : 'Months'}
                            </span>
                          </div>

                          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0]/80 dark:border-[#1E293B]">
                            <span className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                              {isAr ? 'بداية الكفالة' : 'Warranty Start'}
                            </span>
                            <span className="mt-1 block text-xs sm:text-sm font-bold tabular-nums text-[#172033] dark:text-[#F8FAFC]">
                              {startDateLabel}
                            </span>
                          </div>

                          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0]/80 dark:border-[#1E293B]">
                            <span className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                              {isClaimed
                                ? isAr
                                  ? 'تاريخ المطالبة'
                                  : 'Claimed On'
                                : isAr
                                ? 'تاريخ الانتهاء'
                                : 'Expires On'}
                            </span>
                            <span className="mt-1 block text-xs sm:text-sm font-bold tabular-nums text-[#172033] dark:text-[#F8FAFC]">
                              {expiryDateLabel}
                            </span>
                          </div>

                          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0]/80 dark:border-[#1E293B]">
                            <span className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                              {isClaimed
                                ? isAr
                                  ? 'حالة المطالبة'
                                  : 'Claim Outcome'
                                : isAr
                                ? 'الفترة المتبقية'
                                : 'Time Remaining'}
                            </span>
                            <span
                              className={`mt-1 block text-xs sm:text-sm font-black tabular-nums ${
                                item.calculation.status === 'expired'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : isClaimed
                                  ? 'text-indigo-600 dark:text-indigo-400'
                                  : item.calculation.status === 'expiring_soon'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-[#007AFF] dark:text-[#38BDF8]'
                              }`}
                            >
                              {remainingLabel}
                            </span>
                          </div>
                        </div>

                        {/* Remaining Progress Bar */}
                        {hasComputedDates && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                              <span>
                                {item.calculation.status === 'expired'
                                  ? isAr
                                    ? 'انتهت مدة الكفالة بالكامل'
                                    : 'Warranty Period Elapsed'
                                  : isAr
                                  ? 'نسبة الكفالة المتبقية'
                                  : 'Remaining Warranty Period'}
                              </span>
                              <span
                                dir="ltr"
                                className={`font-mono tabular-nums ${
                                  item.calculation.status === 'expired'
                                    ? 'text-rose-600 dark:text-rose-400 font-bold'
                                    : 'text-[#172033] dark:text-[#F8FAFC]'
                                }`}
                              >
                                {item.calculation.percentRemaining}%
                              </span>
                            </div>
                            <div
                              role="progressbar"
                              aria-valuenow={item.calculation.percentRemaining}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={
                                isAr ? 'نسبة الكفالة المتبقية' : 'Remaining warranty percentage'
                              }
                              className={`w-full h-2.5 rounded-full overflow-hidden ${
                                item.calculation.status === 'expired'
                                  ? 'bg-rose-100 dark:bg-rose-950/60'
                                  : 'bg-slate-200 dark:bg-slate-800'
                              }`}
                            >
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${statusMeta.barClass}`}
                                style={{ width: `${item.calculation.percentRemaining}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {isClaimed && (
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/50 text-[11px] text-indigo-800 dark:text-indigo-200">
                            <span className="font-semibold">
                              {isAr
                                ? 'سجل الكفالة: تم استخدام تغطية الكفالة الرسمية لهذا الطلب'
                                : 'Coverage Log: Official warranty entitlement fulfilled for this record'}
                            </span>
                            <span dir="ltr" className="font-mono font-bold">
                              {item.calculation.claimInfo?.claimReference || 'CLAIMED'}
                            </span>
                          </div>
                        )}

                        {/* Official Terms & Actions */}
                        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                          {(() => {
                            const hasArabicTerms =
                              Boolean(item.warrantyTerms) &&
                              /[\u0600-\u06FF]/.test(item.warrantyTerms || '');
                            const displayTerms = isAr
                              ? hasArabicTerms
                                ? item.warrantyTerms
                                : `كفالة رسمية لمدة ${item.calculation.warrantyMonths} شهراً من متجر \u2066ON ALAA STORE\u2069 ضد عيوب التصنيع والأعطال المصنعية.`
                              : item.warrantyTerms ||
                                'Official ON ALAA STORE warranty covering verified manufacturing defects.';

                            return (
                              <p
                                dir={isAr ? 'rtl' : 'ltr'}
                                className="text-[#64748B] dark:text-slate-400 leading-relaxed"
                              >
                                {displayTerms}
                              </p>
                            );
                          })()}
                          <div className="print:hidden flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => copyText(copyPayload, copyToken)}
                              className="px-3 py-1.5 rounded-xl bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] text-[#172033] dark:text-[#F8FAFC] font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {copiedId === copyToken ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>{isAr ? 'تم النسخ' : 'Copied'}</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 text-[#007AFF]" />
                                  <span>{isAr ? 'نسخ الملخص' : 'Copy Summary'}</span>
                                </>
                              )}
                            </button>
                            <a
                              href="tel:70773067"
                              className="px-3 py-1.5 rounded-xl bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-[#F8FAFC] font-bold flex items-center gap-1.5 hover:border-[#007AFF] transition-colors whitespace-nowrap"
                            >
                              <Phone className="w-3.5 h-3.5 text-[#007AFF]" />
                              <span dir="ltr">70 773 067</span>
                            </a>
                            <a
                              href={`https://wa.me/96170773067?text=${whatsappMessage}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 transition-colors shadow-xs whitespace-nowrap"
                            >
                              <WhatsApp3DIcon size={15} />
                              <span>
                                {item.calculation.status === 'expired'
                                  ? isAr
                                    ? 'طلب صيانة مدفوعة'
                                    : 'Paid Repair Help'
                                  : isClaimed
                                  ? isAr
                                    ? 'متابعة المطالبة'
                                    : 'Claim Follow-up'
                                  : isAr
                                  ? 'طلب دعم الكفالة'
                                  : 'Warranty Claim'}
                              </span>
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : checkedInputKind === 'imei_valid' && imeiInfo ? (
              /* Valid 15-digit IMEI Format & GSMA Checksum Verified (No direct online order link yet) */
              <div
                data-testid="imei-valid-card"
                className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] space-y-5 shadow-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <h3 className="text-sm sm:text-base font-black text-[#172033] dark:text-[#F8FAFC]">
                        {isAr
                          ? 'رقم IMEI صالح واجتاز التحقق الرياضي (GSMA Luhn)'
                          : 'Valid 15-Digit IMEI (GSMA Luhn Verified)'}
                      </h3>
                      <p className="text-xs text-[#64748B] dark:text-slate-400 leading-relaxed">
                        {isAr
                          ? 'لم يُعثر على طلب إلكتروني مرتبط مباشرة بهذا الـ IMEI بعد. يمكنك تقدير التغطية من تاريخ الفاتورة أو تأكيد السجل عبر واتساب المتجر.'
                          : 'No direct online order record is linked to this IMEI yet. Estimate coverage using your invoice date below or verify your paper receipt on WhatsApp.'}
                      </p>
                    </div>
                  </div>
                  <span
                    role="status"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700/70 text-emerald-800 dark:text-emerald-300 text-xs font-extrabold whitespace-nowrap self-start sm:self-center"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isAr ? 'IMEI صالح' : 'Format Verified'}</span>
                  </span>
                </div>

                {/* Real GSMA Structural Breakdown */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#DCE5F0]/80 dark:border-[#1E293B]">
                  <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0]/80 dark:border-[#1E293B] col-span-2 sm:col-span-1">
                    <span className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                      {isAr ? 'الرقم المنسّق' : 'Formatted IMEI'}
                    </span>
                    <span
                      dir="ltr"
                      className="mt-1 block font-mono text-xs font-black tabular-nums text-[#172033] dark:text-[#F8FAFC]"
                    >
                      {formatImeiSegments(imeiInfo.normalized)}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0]/80 dark:border-[#1E293B]">
                    <span className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                      {isAr ? 'رمز الطراز (TAC)' : 'TAC (8 digits)'}
                    </span>
                    <span className="mt-1 block font-mono text-xs font-bold tabular-nums text-[#007AFF] dark:text-[#38BDF8]">
                      {imeiInfo.tac}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0]/80 dark:border-[#1E293B]">
                    <span className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                      {isAr ? 'الرقم التسلسلي (SNR)' : 'Serial (6 digits)'}
                    </span>
                    <span className="mt-1 block font-mono text-xs font-bold tabular-nums text-[#172033] dark:text-[#F8FAFC]">
                      {imeiInfo.serialSegment}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0]/80 dark:border-[#1E293B]">
                    <span className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                      {isAr ? 'رقم التحقق (CD)' : 'Check Digit'}
                    </span>
                    <span className="mt-1 block font-mono text-xs font-black tabular-nums text-emerald-700 dark:text-emerald-400">
                      {imeiInfo.checkDigit} ✓
                    </span>
                  </div>
                </div>

                {/* Invoice Date Estimator */}
                <div className="p-4 rounded-xl bg-[#EAF3FF]/70 dark:bg-[#111A2E] border border-[#BAE6FD] dark:border-[#1E293B] space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <label
                        htmlFor="imei-purchase-date"
                        className="block text-xs font-bold text-[#172033] dark:text-[#F8FAFC]"
                      >
                        {isAr
                          ? 'تقدير الكفالة بناءً على تاريخ الفاتورة:'
                          : 'Estimate coverage window from your invoice date:'}
                      </label>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                        {isAr
                          ? 'اختر مدة الكفالة المذكورة في فاتورتك (12 أو 24 شهراً).'
                          : 'Select your invoice warranty duration (12 or 24 months).'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <div
                        role="group"
                        aria-label={isAr ? 'مدة الكفالة' : 'Warranty term'}
                        className="inline-flex items-center gap-1 p-1 rounded-lg bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B]"
                      >
                        {([12, 24] as const).map((term) => (
                          <button
                            key={term}
                            type="button"
                            aria-pressed={estimatorTermMonths === term}
                            onClick={() => setEstimatorTermMonths(term)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${
                              estimatorTermMonths === term
                                ? 'bg-[#007AFF] text-white'
                                : 'text-[#475569] dark:text-slate-300 hover:text-[#172033]'
                            }`}
                          >
                            {term} {isAr ? 'ش' : 'mo'}
                          </button>
                        ))}
                      </div>
                      <input
                        id="imei-purchase-date"
                        type="date"
                        value={customPurchaseDate}
                        max={new Date().toISOString().slice(0, 10)}
                        onChange={(e) => setCustomPurchaseDate(e.target.value)}
                        dir="ltr"
                        className="bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] rounded-xl px-3 py-1.5 text-xs font-mono text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF]"
                      />
                    </div>
                  </div>

                  {imeiEstimate && (
                    <div className="pt-3 border-t border-[#BAE6FD]/70 dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#172033] dark:text-[#F8FAFC]">
                        {imeiEstimate.status === 'expired'
                          ? isAr
                            ? 'انتهت الفترة المقدّرة في:'
                            : 'Estimated coverage ended on:'
                          : isAr
                          ? 'تستمر الفترة المقدّرة حتى:'
                          : 'Estimated coverage valid through:'}{' '}
                        <strong className="tabular-nums">
                          {formatWarrantyDate(imeiEstimate.expiryDateIso, lang)}
                        </strong>
                      </span>
                      <span
                        className={`font-black tabular-nums ${
                          imeiEstimate.status === 'expired'
                            ? 'text-rose-600 dark:text-rose-400'
                            : imeiEstimate.status === 'expiring_soon'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {imeiEstimate.status === 'expired'
                          ? isAr
                            ? 'منتهية (تقديري)'
                            : 'Expired (Estimate)'
                          : formatRemainingDuration(
                              imeiEstimate.remainingMonthsApprox,
                              imeiEstimate.remainingExtraDays,
                              imeiEstimate.remainingDays
                            )}
                      </span>
                    </div>
                  )}
                </div>

                {/* WhatsApp Invoice Confirmation */}
                <div className="print:hidden flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      copyText(formatImeiSegments(imeiInfo.normalized), 'imei-copy')
                    }
                    className="px-3.5 py-2 rounded-xl bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] text-[#172033] dark:text-[#F8FAFC] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {copiedId === 'imei-copy' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{isAr ? 'تم نسخ IMEI' : 'IMEI Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#007AFF]" />
                        <span>{isAr ? 'نسخ رقم IMEI' : 'Copy Formatted IMEI'}</span>
                      </>
                    )}
                  </button>

                  <a
                    href={`https://wa.me/96170773067?text=${encodeURIComponent(
                      `Hello ON ALAA STORE, I verified my device IMEI (${formatImeiSegments(
                        imeiInfo.normalized
                      )}) and would like to confirm my official store warranty coverage.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-2 transition-colors shadow-xs"
                  >
                    <WhatsApp3DIcon size={16} />
                    <span>
                      {isAr
                        ? 'تأكيد الكفالة عبر واتساب (70773067)'
                        : 'Confirm Coverage on WhatsApp (70773067)'}
                    </span>
                  </a>
                </div>
              </div>
            ) : (
              /* Not Found Guidance */
              <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] text-center space-y-3">
                <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
                <h3 className="font-bold text-sm sm:text-base text-[#172033] dark:text-[#F8FAFC]">
                  {isAr
                    ? 'لم يتم العثور على سجل كفالة مطابق'
                    : 'No matching order, IMEI, or serial record found'}
                </h3>
                <p className="text-xs text-[#64748B] dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                  {isAr
                    ? 'يرجى التأكد من إدخال رقم IMEI صحيح (15 رقماً) أو رقم الطلب (مثل OAA-2027-1001) أو الباركود / SKU، أو التواصل مباشرة مع فريق ON ALAA STORE في الشوف عبر واتساب \u206670 773 067\u2069.'
                    : 'Please verify your 15-digit IMEI, Order ID (e.g. OAA-2027-1001), or product Barcode / SKU, or contact our Chouf support team on WhatsApp at 70 773 067 with your invoice.'}
                </p>
                <div className="pt-1 flex justify-center">
                  <a
                    href={`https://wa.me/96170773067?text=${encodeURIComponent(
                      `Hello ON ALAA STORE, I would like help checking warranty coverage for ${checkedQuery || queryInput}.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-2 transition-colors"
                  >
                    <WhatsApp3DIcon size={16} />
                    <span>
                      {isAr
                        ? 'تحقق عبر واتساب (70773067)'
                        : 'Verify via WhatsApp (70773067)'}
                    </span>
                  </a>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {isScannerOpen && (
        <ChunkErrorBoundary label="qr-scanner">
          <React.Suspense fallback={null}>
            <WarrantyQrScannerModal
              isOpen={isScannerOpen}
              onClose={() => setIsScannerOpen(false)}
              onDetected={handleQrDetected}
              lang={lang}
            />
          </React.Suspense>
        </ChunkErrorBoundary>
      )}
    </section>
  );
};
