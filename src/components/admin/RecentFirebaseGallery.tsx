import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  ImageOff,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  X,
  ZoomIn,
} from 'lucide-react';
import { formatFileSize } from '../../utils/imageUploadHelpers';
import {
  filterRecentFirebaseImages,
  formatRelativeUploadTime,
  RecentFirebaseImageItem,
} from '../../utils/recentFirebaseImagesHelpers';
import FirebaseLightboxZoomModal from './FirebaseLightboxZoomModal';

export interface RecentFirebaseGalleryProps {
  items: readonly RecentFirebaseImageItem[];
  selectedImages?: readonly string[];
  lang: 'en' | 'ar';
  activeProductId?: string;
  defaultOpen?: boolean;
  isSyncing?: boolean;
  syncError?: string | null;
  syncErrorDetails?: string | null;
  onSyncProductFolder?: () => void;
  onAttachImage?: (item: RecentFirebaseImageItem, options?: { setAsPrimary?: boolean }) => void;
  onCopyUrl?: (url: string) => void;
}

export const RecentFirebaseGallery: React.FC<RecentFirebaseGalleryProps> = ({
  items,
  selectedImages = [],
  lang,
  activeProductId,
  defaultOpen = true,
  isSyncing = false,
  syncError = null,
  syncErrorDetails = null,
  onSyncProductFolder,
  onAttachImage,
  onCopyUrl,
}) => {
  const isAr = lang === 'ar';
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [searchQuery, setSearchQuery] = useState('');
  const [previewItem, setPreviewItem] = useState<RecentFirebaseImageItem | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const [showErrorDetails, setShowErrorDetails] = useState(false);

  const filteredItems = useMemo(
    () => filterRecentFirebaseImages(items, searchQuery),
    [items, searchQuery]
  );

  const selectedSet = useMemo(() => new Set(selectedImages), [selectedImages]);
  const primaryUrl = selectedImages[0] || '';

  const handleCopy = async (url: string) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(url);
      }
      setCopiedUrl(url);
      onCopyUrl?.(url);
      window.setTimeout(() => {
        setCopiedUrl((current) => (current === url ? null : current));
      }, 1800);
    } catch {
      onCopyUrl?.(url);
    }
  };

  const markBroken = (url: string) => {
    setBrokenUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const previewIsAttached = previewItem ? selectedSet.has(previewItem.url) : false;
  const previewIsPrimary = previewItem ? primaryUrl === previewItem.url : false;

  return (
    <div
      data-testid="recent-firebase-gallery"
      dir={isAr ? 'rtl' : 'ltr'}
      className="rounded-xl bg-white border border-[#DCE5F0] overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#F8FAFC] border-b border-[#E8EFF6]">
        <button
          type="button"
          data-testid="recent-firebase-gallery-toggle"
          onClick={() => setIsOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 text-xs font-bold text-[#172033] hover:text-[#007AFF] transition-colors cursor-pointer min-w-0"
        >
          <span className="w-6 h-6 rounded-lg bg-[#EAF3FF] text-[#007AFF] flex items-center justify-center shrink-0">
            <Cloud className="w-3.5 h-3.5" />
          </span>
          <span className="truncate">
            {isAr
              ? 'معرض صور Firebase المرفوعة حديثاً'
              : 'Recent Firebase Storage Images'}
          </span>
          <span className="px-1.5 py-0.5 rounded-md bg-white border border-[#DCE5F0] text-[10px] font-bold text-[#475569] tabular-nums shrink-0">
            {items.length}
          </span>
          {isOpen ? (
            <ChevronUp className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
          )}
        </button>

        {isOpen && onSyncProductFolder && activeProductId && (
          <button
            type="button"
            data-testid="recent-firebase-sync-btn"
            onClick={onSyncProductFolder}
            disabled={isSyncing}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-[#EAF3FF] border border-[#DCE5F0] hover:border-[#007AFF] text-[11px] font-semibold text-[#334155] hover:text-[#007AFF] transition-colors cursor-pointer disabled:opacity-50"
            title={
              isAr
                ? `مزامنة مجلد المنتج products/${activeProductId}`
                : `Sync Storage folder products/${activeProductId}`
            }
          >
            {isSyncing ? (
              <Loader2 className="w-3 h-3 animate-spin text-[#007AFF]" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            <span>
              {isSyncing
                ? isAr
                  ? 'جارٍ المزامنة...'
                  : 'Syncing...'
                : isAr
                ? 'مزامنة المجلد'
                : 'Sync Folder'}
            </span>
          </button>
        )}
      </div>

      {/* Body */}
      {isOpen && (
        <div className="p-3 space-y-2.5">
          {syncError && (
            <div
              role="alert"
              data-testid="recent-firebase-sync-error"
              className="px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-900 space-y-1.5"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-bold text-amber-950">
                    {isAr
                      ? 'تعذرت مزامنة مجلد Firebase Storage'
                      : 'Firebase Storage sync failed'}
                  </p>
                  <p className="leading-relaxed break-words">{syncError}</p>
                  {items.length > 0 && (
                    <p className="text-[10.5px] text-amber-800/90">
                      {isAr
                        ? 'تم الاحتفاظ بجميع الصور المحمّلة سابقاً دون حذف أو تغيير.'
                        : 'Previously loaded images remain preserved below.'}
                    </p>
                  )}
                </div>
              </div>

              {(syncErrorDetails || (onSyncProductFolder && activeProductId)) && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {onSyncProductFolder && activeProductId && (
                    <button
                      type="button"
                      onClick={onSyncProductFolder}
                      disabled={isSyncing}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-[10.5px] font-semibold text-amber-900 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                      <span>{isAr ? 'إعادة المحاولة' : 'Retry Sync'}</span>
                    </button>
                  )}
                  {syncErrorDetails && (
                    <button
                      type="button"
                      data-testid="recent-firebase-error-details-toggle"
                      onClick={() => setShowErrorDetails((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-100/70 hover:bg-amber-100 border border-amber-300/80 text-[10.5px] font-semibold text-amber-900 transition-colors cursor-pointer"
                    >
                      <span>
                        {showErrorDetails
                          ? isAr
                            ? 'إخفاء التفاصيل التقنية'
                            : 'Hide Technical Details'
                          : isAr
                          ? 'عرض التفاصيل التقنية'
                          : 'Technical Details'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {showErrorDetails && syncErrorDetails && (
                <pre
                  dir="ltr"
                  data-testid="recent-firebase-error-details"
                  className="mt-1 p-2 rounded-lg bg-white/90 border border-amber-200 text-[10px] leading-snug text-slate-700 font-mono whitespace-pre-wrap break-all max-h-40 overflow-y-auto"
                >
                  {syncErrorDetails}
                </pre>
              )}
            </div>
          )}

          {items.length > 6 && (
            <div className="relative">
              <Search
                className={`w-3.5 h-3.5 text-[#94A3B8] absolute top-1/2 -translate-y-1/2 ${
                  isAr ? 'right-2.5' : 'left-2.5'
                }`}
              />
              <input
                type="text"
                data-testid="recent-firebase-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isAr
                    ? 'بحث باسم الصورة أو المنتج...'
                    : 'Filter by filename or product...'
                }
                className={`w-full py-1.5 rounded-lg bg-[#F8FAFC] border border-[#DCE5F0] focus:border-[#007AFF] focus:bg-white text-[11px] text-[#172033] placeholder:text-[#94A3B8] outline-none transition-colors ${
                  isAr ? 'pr-8 pl-7' : 'pl-8 pr-7'
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={isAr ? 'مسح البحث' : 'Clear filter'}
                  className={`absolute top-1/2 -translate-y-1/2 p-0.5 text-[#94A3B8] hover:text-[#475569] cursor-pointer ${
                    isAr ? 'left-2' : 'right-2'
                  }`}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {items.length === 0 ? (
            syncError ? null : (
              <div className="py-5 px-3 text-center space-y-1">
                <p className="text-xs font-semibold text-[#475569]">
                  {isAr
                    ? 'لا توجد صور مرفوعة إلى Firebase Storage بعد.'
                    : 'No Firebase Storage images uploaded yet.'}
                </p>
                <p className="text-[11px] text-[#94A3B8]">
                  {isAr
                    ? 'ستظهر الصور التي ترفعها هنا مباشرة للمعاينة السريعة وإعادة الإرفاق.'
                    : 'Photos you upload will appear here instantly for quick preview and reuse.'}
                </p>
              </div>
            )
          ) : filteredItems.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#64748B]">
              {isAr
                ? 'لا توجد صور تطابق كلمة البحث.'
                : 'No recent Firebase images match your filter.'}
            </p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2 max-h-56 overflow-y-auto pr-0.5">
              {filteredItems.map((item) => {
                const isAttached = selectedSet.has(item.url);
                const isPrimary = primaryUrl === item.url;
                const isBroken = Boolean(brokenUrls[item.url]);
                const isCopied = copiedUrl === item.url;

                return (
                  <div
                    key={item.storagePath || item.url}
                    data-testid="recent-firebase-gallery-item"
                    className={`group relative rounded-xl border overflow-hidden bg-[#F8FAFC] transition-all ${
                      isPrimary
                        ? 'border-[#007AFF] ring-1 ring-[#007AFF]/30'
                        : isAttached
                        ? 'border-emerald-400'
                        : 'border-[#DCE5F0] hover:border-[#007AFF]'
                    }`}
                  >
                    <div className="relative aspect-square bg-[#F1F5F9] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="block w-full h-full cursor-pointer focus:outline-none"
                        title={
                          isAr
                            ? `معاينة ${item.fileName}`
                            : `Quick preview ${item.fileName}`
                        }
                      >
                        {isBroken ? (
                          <div className="w-full h-full flex flex-col items-center justify-center text-[#94A3B8] p-1">
                            <ImageOff className="w-4 h-4 mb-0.5" />
                            <span className="text-[9px] truncate max-w-full">
                              {isAr ? 'غير متاح' : 'Unavailable'}
                            </span>
                          </div>
                        ) : (
                          <img
                            src={item.url}
                            alt={item.fileName}
                            loading="lazy"
                            onError={() => markBroken(item.url)}
                            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                          />
                        )}
                      </button>

                      {/* Status Badge */}
                      {(isPrimary || isAttached) && (
                        <span
                          className={`absolute top-1 ${
                            isAr ? 'right-1' : 'left-1'
                          } px-1.5 py-0.5 rounded-md text-[9px] font-bold text-white shadow-sm pointer-events-none ${
                            isPrimary ? 'bg-[#007AFF]' : 'bg-emerald-600'
                          }`}
                        >
                          {isPrimary
                            ? isAr
                              ? 'رئيسية'
                              : 'Main'
                            : isAr
                            ? 'مرفقة'
                            : 'Added'}
                        </span>
                      )}

                      {/* Quick hover actions */}
                      <div className="absolute inset-x-1 bottom-1.5 flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          aria-label={isAr ? 'تكبير ومعاينة الصورة' : 'Zoom preview image'}
                          title={isAr ? 'معاينة وتكبير' : 'Open zoom lightbox'}
                          className="w-6 h-6 rounded-lg bg-[#0F172A]/80 hover:bg-[#0F172A] text-white flex items-center justify-center cursor-pointer shadow-sm"
                        >
                          <ZoomIn className="w-3 h-3" />
                        </button>
                        {onAttachImage && (
                          <button
                            type="button"
                            onClick={() => onAttachImage(item)}
                            aria-label={
                              isAttached
                                ? isAr
                                  ? 'إضافة مرة أخرى / تحديث'
                                  : 'Already attached'
                                : isAr
                                ? 'إرفاق بالمنتج'
                                : 'Attach to product'
                            }
                            title={
                              isAttached
                                ? isAr
                                  ? 'مرفقة بالمنتج'
                                  : 'Attached to product'
                                : isAr
                                ? 'إرفاق سريع بالمنتج'
                                : 'Quick attach to product'
                            }
                            className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer shadow-sm text-white ${
                              isAttached
                                ? 'bg-emerald-600 hover:bg-emerald-700'
                                : 'bg-[#007AFF] hover:bg-[#0066D6]'
                            }`}
                          >
                            {isAttached ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleCopy(item.url)}
                          aria-label={isAr ? 'نسخ الرابط' : 'Copy URL'}
                          title={isAr ? 'نسخ رابط Firebase' : 'Copy Firebase URL'}
                          className="w-6 h-6 rounded-lg bg-[#0F172A]/80 hover:bg-[#0F172A] text-white flex items-center justify-center cursor-pointer shadow-sm"
                        >
                          {isCopied ? (
                            <Check className="w-3 h-3 text-emerald-300" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Caption */}
                    <div className="px-1.5 py-1 bg-white border-t border-[#E8EFF6]">
                      <p
                        className="text-[9.5px] font-semibold text-[#172033] truncate"
                        title={item.fileName}
                      >
                        {item.fileName}
                      </p>
                      <p className="text-[8.5px] text-[#94A3B8] truncate tabular-nums">
                        {formatRelativeUploadTime(item.uploadedAt, lang)}
                        {typeof item.sizeBytes === 'number' && item.sizeBytes > 0
                          ? ` · ${formatFileSize(item.sizeBytes)}`
                          : ''}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Lightbox Zoom Modal */}
      {previewItem && (
        <FirebaseLightboxZoomModal
          items={filteredItems}
          activeItem={previewItem}
          lang={lang}
          isAttached={previewIsAttached}
          isPrimary={previewIsPrimary}
          isBroken={Boolean(brokenUrls[previewItem.url])}
          isCopied={copiedUrl === previewItem.url}
          onMarkBroken={markBroken}
          onSelectItem={setPreviewItem}
          onClose={() => setPreviewItem(null)}
          onCopyUrl={(url) => void handleCopy(url)}
          onAttachImage={onAttachImage}
        />
      )}
    </div>
  );
};

export default RecentFirebaseGallery;
