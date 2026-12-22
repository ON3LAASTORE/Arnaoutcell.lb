import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  FileText,
  Link2,
  Loader2,
  Search,
  Star,
  X,
} from 'lucide-react';
import { Product } from '../../types';
import { saveProductAsync } from '../../services/storageService';
import {
  extractMediaDisplayName,
  isMediaLibraryImageItem,
  UploadedMediaLibraryItem,
} from '../../utils/catalogMediaLibraryHelpers';
import {
  applyMediaItemToProduct,
  isMediaItemAttachedToProduct,
} from '../../utils/bulkMediaAttachHelpers';
import { formatFileSize } from '../../utils/imageUploadHelpers';
import { DEFAULT_FULL_RES_FALLBACK_IMAGE } from '../../utils/imageResolutionHelpers';
import { LazyImage } from '../LazyImage';

interface BulkAttachMediaModalProps {
  isOpen: boolean;
  lang: 'en' | 'ar';
  mediaItem: UploadedMediaLibraryItem | null;
  products: Product[];
  onClose: () => void;
  onCompleted: (summary: {
    attachedCount: number;
    skippedCount: number;
    failedNames: string[];
  }) => void;
}

export const BulkAttachMediaModal: React.FC<BulkAttachMediaModalProps> = ({
  isOpen,
  lang,
  mediaItem,
  products,
  onClose,
  onCompleted,
}) => {
  const [search, setSearch] = useState('');
  const [onlyUnattached, setOnlyUnattached] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [setAsPrimary, setSetAsPrimary] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [resultSummary, setResultSummary] = useState<{
    attachedCount: number;
    skippedCount: number;
    failedNames: string[];
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSearch('');
    setOnlyUnattached(false);
    setSelectedIds([]);
    setSetAsPrimary(false);
    setIsSaving(false);
    setProgress(null);
    setErrorMessage('');
    setResultSummary(null);
  }, [isOpen, mediaItem?.url]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  const isImage = useMemo(() => isMediaLibraryImageItem(mediaItem), [mediaItem]);
  const mediaLabel = useMemo(
    () => (mediaItem ? extractMediaDisplayName(mediaItem) : ''),
    [mediaItem]
  );

  const attachedSet = useMemo(() => {
    const set = new Set<string>();
    if (!mediaItem) return set;
    for (const p of products) {
      if (isMediaItemAttachedToProduct(p, mediaItem)) {
        set.add(p.id);
      }
    }
    return set;
  }, [products, mediaItem]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (onlyUnattached && attachedSet.has(p.id)) {
        return false;
      }
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.nameAr || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.id || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, onlyUnattached, attachedSet]);

  if (!isOpen || !mediaItem) return null;

  const selectedSet = new Set(selectedIds);
  const toggleProduct = (productId: string) => {
    setSelectedIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const handleSelectAllVisible = () => {
    const visibleIds = filteredProducts.map((p) => p.id);
    setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  const handleApply = async () => {
    if (selectedIds.length === 0 || isSaving) return;
    setIsSaving(true);
    setErrorMessage('');
    setResultSummary(null);

    const targets = products.filter((p) => selectedSet.has(p.id));
    setProgress({ done: 0, total: targets.length });

    let attachedCount = 0;
    let skippedCount = 0;
    const failedNames: string[] = [];

    for (let i = 0; i < targets.length; i += 1) {
      const target = targets[i];
      const applied = applyMediaItemToProduct(target, mediaItem, {
        setAsPrimary: isImage && setAsPrimary,
      });

      if (!applied.changed) {
        skippedCount += 1;
        setProgress({ done: i + 1, total: targets.length });
        continue;
      }

      const result = await saveProductAsync(applied.product);
      if (result.ok) {
        attachedCount += 1;
      } else {
        failedNames.push(target.name || target.id);
      }
      setProgress({ done: i + 1, total: targets.length });
    }

    setIsSaving(false);
    const summary = { attachedCount, skippedCount, failedNames };
    setResultSummary(summary);
    onCompleted(summary);

    if (failedNames.length > 0) {
      setErrorMessage(
        lang === 'ar'
          ? `فشل حفظ الملف لبعض المنتجات: ${failedNames.join('، ')}`
          : `Failed to save for: ${failedNames.join(', ')}`
      );
    } else if (attachedCount > 0 || skippedCount > 0) {
      setSelectedIds([]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-3 sm:p-4"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-attach-media-title"
        data-testid="bulk-attach-media-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-[#DCE5F0] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#DCE5F0] bg-[#F8FAFC]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#EAF3FF] border border-[#BAE6FD] flex items-center justify-center text-[#007AFF] shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="bulk-attach-media-title"
                className="text-sm sm:text-base font-black text-[#172033] truncate"
              >
                {lang === 'ar'
                  ? 'إرفاق الملف بعدة منتجات'
                  : 'Attach Media to Multiple Products'}
              </h2>
              <p className="text-[11px] text-[#64748B] truncate">
                {lang === 'ar'
                  ? 'اختر المنتجات التي تريد إضافة هذا الملف إليها دفعة واحدة.'
                  : 'Select one or more catalog products to receive this uploaded file.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#172033] hover:bg-slate-200/60 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Media Preview */}
        <div className="px-5 py-3 border-b border-[#DCE5F0] bg-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-xl border border-[#DCE5F0] bg-[#F5F8FC] overflow-hidden flex items-center justify-center shrink-0">
              {isImage ? (
                <LazyImage
                  src={mediaItem.url}
                  alt={mediaLabel}
                  width={48}
                  height={48}
                  responsiveSizes="48px"
                  priority={true}
                  loading="eager"
                  wrapperClassName="w-full h-full flex items-center justify-center"
                  className="w-full h-full object-contain p-0.5"
                />
              ) : (
                <FileText className="w-6 h-6 text-[#007AFF]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#172033] truncate max-w-[280px] sm:max-w-[360px]">
                {mediaLabel}
              </div>
              <div className="text-[11px] text-[#64748B] flex items-center gap-2">
                <span>{isImage ? (lang === 'ar' ? 'صورة' : 'Image') : (lang === 'ar' ? 'مرفق' : 'File')}</span>
                {mediaItem.sizeBytes > 0 && (
                  <>
                    <span>•</span>
                    <span className="font-mono">{formatFileSize(mediaItem.sizeBytes)}</span>
                  </>
                )}
                <span>•</span>
                <span>
                  {attachedSet.size}{' '}
                  {lang === 'ar' ? 'منتج مرتبط حالياً' : 'currently attached'}
                </span>
              </div>
            </div>
          </div>

          {isImage && (
            <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#172033] cursor-pointer select-none bg-[#F5F8FC] border border-[#DCE5F0] px-2.5 py-1.5 rounded-xl">
              <input
                type="checkbox"
                checked={setAsPrimary}
                onChange={(e) => setSetAsPrimary(e.target.checked)}
                className="rounded border-slate-300 text-[#007AFF] focus:ring-[#007AFF]"
              />
              <Star className="w-3.5 h-3.5 text-amber-500" />
              <span>{lang === 'ar' ? 'تعيين كصورة رئيسية' : 'Set as primary (#1)'}</span>
            </label>
          )}
        </div>

        {/* Search & Filters */}
        <div className="px-5 py-3 border-b border-[#DCE5F0] bg-[#F8FAFC] space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 rtl:left-auto rtl:right-3" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                data-testid="bulk-attach-search-input"
                placeholder={
                  lang === 'ar'
                    ? 'ابحث بالاسم أو الماركة أو الرمز...'
                    : 'Search products by name, brand, SKU, or category...'
                }
                className="w-full bg-white border border-[#DCE5F0] rounded-xl pl-9 pr-3 rtl:pl-3 rtl:pr-9 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
              />
            </div>
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-[#DCE5F0] text-xs font-medium text-[#334155] cursor-pointer whitespace-nowrap select-none">
              <input
                type="checkbox"
                checked={onlyUnattached}
                onChange={(e) => setOnlyUnattached(e.target.checked)}
                className="rounded border-slate-300 text-[#007AFF] focus:ring-[#007AFF]"
              />
              <span>{lang === 'ar' ? 'غير المرتبطة فقط' : 'Unattached only'}</span>
            </label>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#64748B]">
            <span>
              {lang === 'ar'
                ? `تم تحديد ${selectedIds.length} من ${filteredProducts.length} ظاهر`
                : `${selectedIds.length} selected • ${filteredProducts.length} shown`}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleSelectAllVisible}
                disabled={filteredProducts.length === 0 || isSaving}
                className="font-bold text-[#007AFF] hover:underline cursor-pointer disabled:opacity-40"
              >
                {lang === 'ar' ? 'تحديد الكل' : 'Select visible'}
              </button>
              <button
                type="button"
                onClick={handleClearSelection}
                disabled={selectedIds.length === 0 || isSaving}
                className="font-semibold text-[#64748B] hover:text-[#172033] cursor-pointer disabled:opacity-40"
              >
                {lang === 'ar' ? 'مسح' : 'Clear'}
              </button>
            </div>
          </div>
        </div>

        {/* Notices */}
        {(errorMessage || resultSummary) && (
          <div className="px-5 pt-3 space-y-2">
            {errorMessage && (
              <div
                role="alert"
                className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-[#DC2626] flex items-center gap-2 font-medium"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}
            {resultSummary && resultSummary.attachedCount > 0 && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-[#16A34A] flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'ar'
                    ? `تم إرفاق الملف بـ ${resultSummary.attachedCount} منتج بنجاح${
                        resultSummary.skippedCount > 0
                          ? ` (تم تخطي ${resultSummary.skippedCount} مرتبط مسبقاً)`
                          : ''
                      }.`
                    : `Updated ${resultSummary.attachedCount} product${
                        resultSummary.attachedCount === 1 ? '' : 's'
                      }${
                        resultSummary.skippedCount > 0
                          ? ` (${resultSummary.skippedCount} already attached)`
                          : ''
                      }.`}
                </span>
              </div>
            )}
            {resultSummary &&
              resultSummary.attachedCount === 0 &&
              resultSummary.skippedCount > 0 &&
              resultSummary.failedNames.length === 0 && (
                <div className="p-2.5 rounded-xl bg-[#EAF3FF] border border-[#BAE6FD] text-xs text-[#0369A1] font-medium">
                  {lang === 'ar'
                    ? 'جميع المنتجات المحددة تحتوي بالفعل على هذا الملف.'
                    : 'All selected products already have this file attached.'}
                </div>
              )}
          </div>
        )}

        {/* Product Checklist */}
        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-1.5 min-h-[200px]">
          {filteredProducts.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#64748B]">
              {lang === 'ar'
                ? 'لا توجد منتجات مطابقة للبحث.'
                : 'No products match the current filter.'}
            </div>
          ) : (
            filteredProducts.map((product) => {
              const isSelected = selectedSet.has(product.id);
              const alreadyAttached = attachedSet.has(product.id);
              return (
                <label
                  key={product.id}
                  data-testid={`bulk-attach-product-${product.id}`}
                  className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#007AFF] bg-[#EAF3FF]/60'
                      : 'border-[#DCE5F0] bg-white hover:bg-[#F5F8FC]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={isSaving}
                      onChange={() => toggleProduct(product.id)}
                      className="rounded border-slate-300 text-[#007AFF] focus:ring-[#007AFF] shrink-0"
                    />
                    <LazyImage
                      src={product.images?.[0] || DEFAULT_FULL_RES_FALLBACK_IMAGE}
                      alt={product.name || 'Product'}
                      width={38}
                      height={38}
                      responsiveSizes="38px"
                      priority={false}
                      loading="lazy"
                      wrapperClassName="w-9 h-9 rounded-lg border border-[#DCE5F0] bg-[#F8FAFC] overflow-hidden shrink-0"
                      className="w-full h-full object-cover"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#172033] truncate">
                        {lang === 'ar' && product.nameAr ? product.nameAr : product.name}
                      </div>
                      <div className="text-[10px] text-[#64748B] truncate">
                        {product.brand}
                        {product.sku ? ` • ${product.sku}` : ''} • ${product.price}
                      </div>
                    </div>
                  </div>
                  {alreadyAttached && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-[#16A34A] border border-emerald-200 shrink-0">
                      <Check className="w-3 h-3" />
                      {lang === 'ar' ? 'مرتبط' : 'Attached'}
                    </span>
                  )}
                </label>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#DCE5F0] bg-[#F8FAFC] flex items-center justify-between gap-3">
          <div className="text-[11px] font-medium text-[#64748B]">
            {progress && isSaving
              ? lang === 'ar'
                ? `جارٍ الحفظ ${progress.done} من ${progress.total}...`
                : `Saving ${progress.done} of ${progress.total}...`
              : lang === 'ar'
              ? 'يتم الحفظ مباشرة على الكتالوج المباشر'
              : 'Saves directly to the live catalog'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white border border-[#DCE5F0] text-xs font-semibold text-[#172033] hover:bg-slate-100 cursor-pointer disabled:opacity-50"
            >
              {lang === 'ar' ? 'إغلاق' : 'Close'}
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0 || isSaving}
              data-testid="bulk-attach-submit-btn"
              onClick={handleApply}
              className="px-4 py-2 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {lang === 'ar'
                  ? `إرفاق بـ ${selectedIds.length} منتج`
                  : `Attach to ${selectedIds.length} Product${selectedIds.length === 1 ? '' : 's'}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
