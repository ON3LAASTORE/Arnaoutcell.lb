import React, { useEffect, useMemo, useState } from 'react';
import { useShop } from '../context/ShopContext';
import { ProductCard } from '../components/ProductCard';
import {
  ArrowLeft,
  ArrowUpDown,
  BookmarkPlus,
  Check,
  Copy,
  Heart,
  Link2,
  Loader2,
  RotateCcw,
  Send,
  Share2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { WhatsApp3DIcon } from '../components/icons/ThreeDIcons';
import { openExternalUrl } from '../utils/navigation';
import {
  buildWishlistNativeShareData,
  buildWishlistSocialShareUrls,
  computeWishlistPriceBounds,
  copyTextToClipboard,
  extractWishlistBrands,
  filterAndSortWishlistProducts,
  hasActiveWishlistOrganizers,
  sanitizeSharedProductIds,
  WishlistOrganizeOptions,
  WishlistPricePreset,
  WishlistRecencyFilter,
  WishlistSortOption,
} from '../utils/wishlistHelpers';
import {
  createSharedWishlistSnapshot,
  loadSharedWishlistSnapshot,
  prepareSharedWishlistDraft,
  SharedWishlistRecord,
} from '../services/sharedWishlistService';

const DEFAULT_ORGANIZE_OPTIONS: WishlistOrganizeOptions = {
  sortBy: 'recent',
  brand: 'all',
  pricePreset: 'all',
  minPrice: null,
  maxPrice: null,
  recencyFilter: 'all',
};

export const WishlistPage: React.FC = () => {
  const {
    lang,
    t,
    wishlist,
    products,
    setCurrentView,
    sharedWishlistId,
    sharedWishlistItemsParam,
    clearSharedWishlistView,
    importWishlistIds,
  } = useShop();
  const isAr = lang === 'ar';

  const [sortBy, setSortBy] = useState<WishlistSortOption>('recent');
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [pricePreset, setPricePreset] = useState<WishlistPricePreset>('all');
  const [minPriceInput, setMinPriceInput] = useState<string>('');
  const [maxPriceInput, setMaxPriceInput] = useState<string>('');
  const [recencyFilter, setRecencyFilter] = useState<WishlistRecencyFilter>('all');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);

  // Share Wishlist link generation & clipboard state
  const [isGeneratingShare, setIsGeneratingShare] = useState<boolean>(false);
  const [shareFeedback, setShareFeedback] = useState<{
    shareId: string;
    shareUrl: string;
    idsKey: string;
    copied: boolean;
    error?: string;
  } | null>(null);
  const [copiedTimeoutId, setCopiedTimeoutId] = useState<number | null>(null);

  // Shared Wishlist Viewer state (?share=<id> or ?items=...)
  const isViewingSharedWishlist = Boolean(sharedWishlistId || sharedWishlistItemsParam);
  const parsedFallbackIds = useMemo(
    () =>
      sharedWishlistItemsParam
        ? sanitizeSharedProductIds(sharedWishlistItemsParam.split(','))
        : [],
    [sharedWishlistItemsParam]
  );
  const [sharedLoading, setSharedLoading] = useState<boolean>(false);
  const [sharedRecord, setSharedRecord] = useState<SharedWishlistRecord | null>(null);
  const [sharedNotFound, setSharedNotFound] = useState<boolean>(false);
  const [importedSharedState, setImportedSharedState] = useState<{
    done: boolean;
    addedCount: number;
  }>({ done: false, addedCount: 0 });

  useEffect(() => {
    if (!isViewingSharedWishlist) {
      setSharedRecord(null);
      setSharedNotFound(false);
      setSharedLoading(false);
      setImportedSharedState({ done: false, addedCount: 0 });
      return;
    }

    let cancelled = false;
    setSharedNotFound(false);
    setImportedSharedState({ done: false, addedCount: 0 });

    if (parsedFallbackIds.length > 0) {
      setSharedRecord({
        id: sharedWishlistId || 'shared',
        productIds: parsedFallbackIds,
        itemCount: parsedFallbackIds.length,
        lang,
        createdAt: '',
      });
      setSharedLoading(false);
    } else {
      setSharedLoading(true);
    }

    loadSharedWishlistSnapshot(sharedWishlistId, parsedFallbackIds)
      .then((res) => {
        if (cancelled) return;
        if (res.found && res.record) {
          setSharedRecord(res.record);
          setSharedNotFound(false);
        } else {
          setSharedRecord(null);
          setSharedNotFound(true);
        }
      })
      .catch(() => {
        if (cancelled) return;
        if (parsedFallbackIds.length === 0) {
          setSharedRecord(null);
          setSharedNotFound(true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setSharedLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isViewingSharedWishlist, sharedWishlistId, parsedFallbackIds, lang]);

  useEffect(() => {
    return () => {
      if (copiedTimeoutId !== null && typeof window !== 'undefined') {
        window.clearTimeout(copiedTimeoutId);
      }
    };
  }, [copiedTimeoutId]);

  const effectiveSharedRecord = useMemo(() => {
    if (!isViewingSharedWishlist) return null;
    if (sharedRecord) return sharedRecord;
    if (parsedFallbackIds.length > 0) {
      return {
        id: sharedWishlistId || 'shared',
        productIds: parsedFallbackIds,
        itemCount: parsedFallbackIds.length,
        lang,
        createdAt: '',
      } as SharedWishlistRecord;
    }
    return null;
  }, [isViewingSharedWishlist, sharedRecord, parsedFallbackIds, sharedWishlistId, lang]);

  const isSharedSkeletonVisible = sharedLoading && !effectiveSharedRecord;

  const activeOrderIds = useMemo(() => {
    if (isViewingSharedWishlist) {
      return effectiveSharedRecord?.productIds || [];
    }
    return wishlist;
  }, [isViewingSharedWishlist, effectiveSharedRecord, wishlist]);

  const favoritedProducts = useMemo(
    () => products.filter((p) => activeOrderIds.includes(p.id)),
    [products, activeOrderIds]
  );

  const currentWishlistIdsKey = useMemo(
    () => favoritedProducts.map((p) => p.id).join(','),
    [favoritedProducts]
  );

  // Reset stale share panel when the user's saved list changes
  const activeShareFeedback =
    shareFeedback && shareFeedback.idsKey === currentWishlistIdsKey ? shareFeedback : null;

  const availableBrands = useMemo(
    () => extractWishlistBrands(favoritedProducts),
    [favoritedProducts]
  );

  const priceBounds = useMemo(
    () => computeWishlistPriceBounds(favoritedProducts),
    [favoritedProducts]
  );

  const parsedMinPrice =
    minPriceInput.trim() !== '' && Number.isFinite(Number(minPriceInput))
      ? Math.max(0, Number(minPriceInput))
      : null;

  const parsedMaxPrice =
    maxPriceInput.trim() !== '' && Number.isFinite(Number(maxPriceInput))
      ? Math.max(0, Number(maxPriceInput))
      : null;

  const organizeOptions: WishlistOrganizeOptions = {
    sortBy,
    brand: selectedBrand,
    pricePreset,
    minPrice: parsedMinPrice,
    maxPrice: parsedMaxPrice,
    recencyFilter,
  };

  const organizedProducts = useMemo(
    () => filterAndSortWishlistProducts(favoritedProducts, activeOrderIds, organizeOptions),
    [
      favoritedProducts,
      activeOrderIds,
      sortBy,
      selectedBrand,
      pricePreset,
      parsedMinPrice,
      parsedMaxPrice,
      recencyFilter,
    ]
  );

  const hasActiveControls = hasActiveWishlistOrganizers(organizeOptions);

  const activeFilterCount =
    (selectedBrand !== 'all' ? 1 : 0) +
    (pricePreset !== 'all' ? 1 : 0) +
    (parsedMinPrice !== null || parsedMaxPrice !== null ? 1 : 0) +
    (recencyFilter !== 'all' ? 1 : 0);

  const resetOrganizers = () => {
    setSortBy(DEFAULT_ORGANIZE_OPTIONS.sortBy);
    setSelectedBrand(DEFAULT_ORGANIZE_OPTIONS.brand);
    setPricePreset(DEFAULT_ORGANIZE_OPTIONS.pricePreset);
    setMinPriceInput('');
    setMaxPriceInput('');
    setRecencyFilter(DEFAULT_ORGANIZE_OPTIONS.recencyFilter);
  };

  const scheduleCopyReset = (targetUrl: string) => {
    if (typeof window === 'undefined') return;
    if (copiedTimeoutId !== null) {
      window.clearTimeout(copiedTimeoutId);
    }
    const timer = window.setTimeout(() => {
      setShareFeedback((prev) =>
        prev && prev.shareUrl === targetUrl ? { ...prev, copied: false } : prev
      );
      setCopiedTimeoutId(null);
    }, 5000);
    setCopiedTimeoutId(timer);
  };

  const handleShareWishlist = async () => {
    if (favoritedProducts.length === 0 || isGeneratingShare) return;

    // If we already generated a URL for this exact list, simply re-copy it cleanly
    if (activeShareFeedback?.shareUrl) {
      const copied = await copyTextToClipboard(activeShareFeedback.shareUrl);
      setShareFeedback({ ...activeShareFeedback, copied });
      if (copied) {
        scheduleCopyReset(activeShareFeedback.shareUrl);
      }
      return;
    }

    const idsToShare = favoritedProducts.map((p) => p.id);
    const draft = prepareSharedWishlistDraft({
      productIds: idsToShare,
      lang,
    });

    // Copy immediately while click button is still enabled/focused and transient user-activation is live
    const initialCopied = draft.shareUrl ? await copyTextToClipboard(draft.shareUrl) : false;

    setIsGeneratingShare(true);
    try {
      const result = await createSharedWishlistSnapshot({
        productIds: idsToShare,
        lang,
        shareId: draft.shareId,
      });

      if (!result.success || !result.shareUrl) {
        setShareFeedback({
          shareId: '',
          shareUrl: '',
          idsKey: currentWishlistIdsKey,
          copied: false,
          error:
            result.errorMessage ||
            (isAr ? 'تعذر إنشاء رابط المشاركة.' : 'Unable to generate share link.'),
        });
        return;
      }

      const copied =
        result.shareUrl === draft.shareUrl
          ? initialCopied
          : await copyTextToClipboard(result.shareUrl);

      setShareFeedback({
        shareId: result.shareId,
        shareUrl: result.shareUrl,
        idsKey: currentWishlistIdsKey,
        copied,
      });
      if (copied) {
        scheduleCopyReset(result.shareUrl);
      }
    } finally {
      setIsGeneratingShare(false);
    }
  };

  const handleCopyShareUrl = async () => {
    if (!activeShareFeedback?.shareUrl) return;
    const copied = await copyTextToClipboard(activeShareFeedback.shareUrl);
    setShareFeedback({ ...activeShareFeedback, copied });
    if (copied) {
      scheduleCopyReset(activeShareFeedback.shareUrl);
    }
  };

  const canUseNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const activeSocialShareUrls = useMemo(() => {
    if (!activeShareFeedback?.shareUrl) return null;
    return buildWishlistSocialShareUrls({
      itemCount: favoritedProducts.length,
      shareUrl: activeShareFeedback.shareUrl,
      lang,
    });
  }, [activeShareFeedback?.shareUrl, favoritedProducts.length, lang]);

  const handleNativeShare = async () => {
    if (!activeShareFeedback?.shareUrl || !canUseNativeShare) return;
    try {
      await navigator.share(
        buildWishlistNativeShareData({
          itemCount: favoritedProducts.length,
          shareUrl: activeShareFeedback.shareUrl,
          lang,
        })
      );
    } catch {
      // User dismissed share sheet or browser declined the request
    }
  };

  const handleImportSharedItems = () => {
    const ids = favoritedProducts.map((p) => p.id);
    if (ids.length === 0) return;
    const addedCount = importWishlistIds(ids);
    setImportedSharedState({ done: true, addedCount });
  };

  return (
    <div className="py-10 md:py-16 bg-white dark:bg-[#0A0F1D] min-h-[100dvh] w-full transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {isViewingSharedWishlist && !isSharedSkeletonVisible && !sharedNotFound && (
          <div
            data-testid="shared-wishlist-banner"
            className="mb-5 p-4 rounded-2xl bg-[#EAF3FF] dark:bg-[#10203A] border border-[#BFD9FF] dark:border-[#1E3A5F] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-0.5 text-start flex-1 min-w-0">
              <p className="text-xs font-bold text-[#0058CC] dark:text-sky-300 flex items-center gap-1.5">
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isAr ? 'تستعرض الآن قائمة مفضلة مشتركة' : 'Viewing a Shared Wishlist'}
                </span>
              </p>
              <p className="text-xs text-[#475569] dark:text-slate-300">
                {isAr
                  ? 'يمكنك حفظ هذه المنتجات في قائمة المفضلة الخاصة بك أو فرزها وتصفيتها أدناه.'
                  : 'Browse, sort, or save these curated products directly to your own wishlist.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {favoritedProducts.length > 0 && (
                <button
                  type="button"
                  data-testid="import-shared-wishlist-btn"
                  onClick={handleImportSharedItems}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                    importedSharedState.done
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-[#007AFF] text-white hover:bg-[#0066D6]'
                  }`}
                >
                  {importedSharedState.done ? (
                    <Check className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {importedSharedState.done
                      ? isAr
                        ? 'تم الحفظ في مفضلتك'
                        : 'Saved to My Wishlist'
                      : isAr
                      ? 'حفظ الكل في مفضلتك'
                      : 'Save All to My Wishlist'}
                  </span>
                </button>
              )}

              <button
                type="button"
                data-testid="exit-shared-wishlist-btn"
                onClick={clearSharedWishlistView}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'العودة إلى مفضلتي' : 'View My Wishlist'}</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5 pb-4 border-b border-[#DCE5F0] dark:border-[#1E293B]">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2">
              <Heart className="w-6 h-6 text-rose-500 fill-current shrink-0" />
              <span className="tabular-nums">
                {isViewingSharedWishlist
                  ? isAr
                    ? `المفضلة المشتركة (${favoritedProducts.length})`
                    : `Shared Wishlist (${favoritedProducts.length})`
                  : `${t.wishlist} (${favoritedProducts.length})`}
              </span>
            </h1>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
              {isViewingSharedWishlist
                ? isAr
                  ? 'قائمة إلكترونيات وإكسسوارات مختارة تمت مشاركتها عبر رابط عام.'
                  : 'Curated electronics and accessories shared via a public wishlist link.'
                : isAr
                ? 'الأجهزة والملحقات المفضلة لديك المحفوظة للرجوع إليها سريعاً.'
                : 'Your saved electronics and gadgets ready for one-click checkout.'}
            </p>
          </div>

          {favoritedProducts.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <p
                data-testid="wishlist-results-summary"
                className="text-xs font-medium text-[#64748B] dark:text-slate-400 tabular-nums shrink-0"
              >
                {isAr
                  ? `عرض ${organizedProducts.length} من أصل ${favoritedProducts.length} منتج محفوظ`
                  : `Showing ${organizedProducts.length} of ${favoritedProducts.length} saved`}
              </p>

              {!isViewingSharedWishlist && (
                <button
                  type="button"
                  data-testid="share-wishlist-btn"
                  disabled={isGeneratingShare}
                  onClick={handleShareWishlist}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] disabled:opacity-60 disabled:cursor-not-allowed ${
                    activeShareFeedback?.copied
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-[#007AFF] text-white hover:bg-[#0066D6]'
                  }`}
                >
                  {isGeneratingShare ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : activeShareFeedback?.copied ? (
                    <Check className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {isGeneratingShare
                      ? isAr
                        ? 'جاري إنشاء الرابط...'
                        : 'Creating Link...'
                      : activeShareFeedback?.copied
                      ? isAr
                        ? 'تم نسخ الرابط!'
                        : 'Link Copied!'
                      : isAr
                      ? 'مشاركة المفضلة'
                      : 'Share Wishlist'}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {activeShareFeedback && (
          <div
            data-testid="wishlist-share-panel"
            role="status"
            aria-live="polite"
            className="mb-6 p-4 rounded-2xl bg-[#F8FAFC] dark:bg-[#0E1726] border border-[#BFD9FF] dark:border-[#1E3A5F] space-y-3"
          >
            {activeShareFeedback.error ? (
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {activeShareFeedback.error}
              </p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                    <div className="w-8 h-8 rounded-xl bg-[#EAF3FF] dark:bg-[#162742] text-[#007AFF] flex items-center justify-center shrink-0">
                      <Link2 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1 text-start">
                      <p className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">
                        {activeShareFeedback.copied
                          ? isAr
                            ? 'تم إنشاء رابط المشاركة ونسخه إلى الحافظة!'
                            : 'Public wishlist link created & copied to your clipboard!'
                          : isAr
                          ? 'رابط المشاركة العام جاهز'
                          : 'Your unique public wishlist link is ready'}
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                        {isAr
                          ? 'يمكن لأي شخص لديه هذا الرابط استعراض منتجاتك المحفوظة ومشاركتها عبر واتساب أو وسائل التواصل في لبنان.'
                          : 'Anyone with this link can view your saved items list — ready to send via WhatsApp or social media.'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label={isAr ? 'إغلاق لوحة المشاركة' : 'Dismiss share link panel'}
                    onClick={() => setShareFeedback(null)}
                    className="p-2 rounded-xl text-[#64748B] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    dir="ltr"
                    data-testid="wishlist-share-url-input"
                    aria-label={isAr ? 'رابط مشاركة المفضلة العام' : 'Public shared wishlist URL'}
                    value={activeShareFeedback.shareUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 min-w-0 min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-[11px] sm:text-xs font-mono text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF] focus-visible:ring-2 focus-visible:ring-[#007AFF]"
                  />
                  <button
                    type="button"
                    data-testid="wishlist-copy-link-btn"
                    onClick={handleCopyShareUrl}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                      activeShareFeedback.copied
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-[#172033] dark:bg-[#007AFF] text-white hover:opacity-90'
                    }`}
                  >
                    {activeShareFeedback.copied ? (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {activeShareFeedback.copied
                        ? isAr
                          ? 'تم النسخ'
                          : 'Copied!'
                        : isAr
                        ? 'نسخ الرابط'
                        : 'Copy Link'}
                    </span>
                  </button>
                </div>

                {activeSocialShareUrls && (
                  <div className="pt-2.5 border-t border-[#DCE5F0] dark:border-[#1E293B] flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
                    <span className="text-[11px] font-semibold text-[#475569] dark:text-slate-300 text-start sm:me-1">
                      {isAr ? 'إرسال عبر:' : 'Send via:'}
                    </span>

                    <div
                      className={`grid ${
                        canUseNativeShare ? 'grid-cols-2' : 'grid-cols-3'
                      } sm:flex sm:flex-wrap items-center gap-2`}
                    >
                      <button
                        type="button"
                        data-testid="wishlist-share-whatsapp-btn"
                        onClick={() => openExternalUrl(activeSocialShareUrls.whatsapp)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 sm:px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                      >
                        <WhatsApp3DIcon size={18} />
                        <span>{isAr ? 'واتساب' : 'WhatsApp'}</span>
                      </button>

                      <button
                        type="button"
                        data-testid="wishlist-share-telegram-btn"
                        onClick={() => openExternalUrl(activeSocialShareUrls.telegram)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 sm:px-3.5 py-2 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] hover:border-sky-400 dark:hover:border-sky-500 text-[#0284C7] dark:text-sky-400 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                      >
                        <Send className="w-3.5 h-3.5 shrink-0" />
                        <span>{isAr ? 'تيليغرام' : 'Telegram'}</span>
                      </button>

                      <button
                        type="button"
                        data-testid="wishlist-share-facebook-btn"
                        onClick={() => openExternalUrl(activeSocialShareUrls.facebook)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 sm:px-3.5 py-2 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#1877F2] dark:hover:border-blue-500 text-[#1877F2] dark:text-blue-400 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1877F2]"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                          className="w-3.5 h-3.5 fill-current shrink-0"
                        >
                          <path d="M13.5 22v-8.2h2.8l.4-3.2h-3.2V8.6c0-.9.3-1.6 1.6-1.6h1.7V4.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.3v3.2h2.8V22h3.4z" />
                        </svg>
                        <span>{isAr ? 'فيسبوك' : 'Facebook'}</span>
                      </button>

                      {canUseNativeShare && (
                        <button
                          type="button"
                          data-testid="wishlist-share-native-btn"
                          onClick={handleNativeShare}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 sm:px-3.5 py-2 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] hover:bg-[#EAF3FF] dark:hover:bg-slate-800 text-[#172033] dark:text-[#F8FAFC] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
                        >
                          <Share2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{isAr ? 'تطبيقات أخرى' : 'More Apps'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {isSharedSkeletonVisible ? (
          <div
            data-testid="shared-wishlist-loading"
            className="grid grid-cols-2 md:grid-cols-4 gap-4 py-6"
          >
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-72 rounded-2xl bg-[#F5F8FC] dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] animate-pulse"
              />
            ))}
          </div>
        ) : isViewingSharedWishlist && sharedNotFound ? (
          <div
            data-testid="shared-wishlist-not-found"
            className="py-16 text-center bg-[#F5F8FC] dark:bg-[#0E1726] rounded-3xl border border-[#DCE5F0] dark:border-[#1E293B] p-8 max-w-md mx-auto space-y-4"
          >
            <Link2 className="w-11 h-11 text-[#64748B] dark:text-slate-400 mx-auto opacity-60" />
            <h2 className="text-lg font-bold text-[#172033] dark:text-[#F8FAFC]">
              {isAr ? 'تعذر العثور على القائمة المشتركة' : 'Shared Wishlist Not Found'}
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              {isAr
                ? 'قد يكون رابط المفضلة غير صالح أو لم تعد منتجاته متوفرة.'
                : 'This wishlist link may be invalid or no longer available.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={clearSharedWishlistView}
                className="px-5 py-2.5 rounded-xl bg-[#007AFF] text-white font-bold text-xs hover:bg-[#0066D6] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {isAr ? 'عرض مفضلتي' : 'View My Wishlist'}
              </button>
              <button
                type="button"
                onClick={() => setCurrentView('products')}
                className="px-5 py-2.5 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-[#F8FAFC] font-semibold text-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {t.continueShopping}
              </button>
            </div>
          </div>
        ) : (
          <>
            {favoritedProducts.length > 0 && (
              <section
                aria-label={isAr ? 'تنظيم وترتيب قائمة المفضلة' : 'Sort and filter saved wishlist items'}
                data-testid="wishlist-controls-menu"
                className="mb-7 p-4 sm:p-5 rounded-2xl bg-[#F8FAFC] dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] space-y-3 sm:space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">
                    <SlidersHorizontal className="w-4 h-4 text-[#007AFF] shrink-0" />
                    <span>
                      {isAr ? 'فرز وتصفية المنتجات المحفوظة' : 'Sort & Filter Saved Items'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {hasActiveControls && (
                      <button
                        type="button"
                        data-testid="wishlist-reset-filters-btn"
                        onClick={resetOrganizers}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-xs font-semibold text-[#007AFF] hover:bg-[#EAF3FF] dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        <span>{isAr ? 'إعادة ضبط' : 'Reset Filters'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid="wishlist-mobile-filters-toggle"
                      aria-expanded={mobileFiltersOpen}
                      aria-controls="wishlist-filter-fields"
                      onClick={() => setMobileFiltersOpen((prev) => !prev)}
                      className="sm:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] cursor-pointer whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
                    >
                      <span>
                        {mobileFiltersOpen
                          ? isAr
                            ? 'إخفاء الفلاتر'
                            : 'Hide Filters'
                          : isAr
                          ? activeFilterCount > 0
                            ? `تصفية (${activeFilterCount})`
                            : 'الفلاتر'
                          : activeFilterCount > 0
                          ? `Filters (${activeFilterCount})`
                          : 'Filters'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {/* Sort By */}
                  <div className="space-y-1 sm:col-span-2 lg:col-span-1">
                    <label
                      htmlFor="wishlist-sort-select"
                      className="flex items-center gap-1.5 text-[11px] font-semibold text-[#475569] dark:text-slate-300"
                    >
                      <ArrowUpDown className="w-3 h-3 text-[#64748B] shrink-0" />
                      <span>{isAr ? 'ترتيب حسب' : 'Sort By'}</span>
                    </label>
                    <select
                      id="wishlist-sort-select"
                      data-testid="wishlist-sort-select"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as WishlistSortOption)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF] focus-visible:ring-2 focus-visible:ring-[#007AFF] cursor-pointer"
                    >
                      <option value="recent">
                        {isAr ? 'المضاف حديثاً أولاً' : 'Recently Added'}
                      </option>
                      <option value="price_asc">
                        {isAr ? 'السعر: من الأقل للأعلى' : 'Price: Low to High'}
                      </option>
                      <option value="price_desc">
                        {isAr ? 'السعر: من الأعلى للأقل' : 'Price: High to Low'}
                      </option>
                      <option value="brand_asc">
                        {isAr ? 'العلامة التجارية: أ إلى ي' : 'Brand: A to Z'}
                      </option>
                      <option value="brand_desc">
                        {isAr ? 'العلامة التجارية: ي إلى أ' : 'Brand: Z to A'}
                      </option>
                    </select>
                  </div>

                  {/* Brand, Price, Custom Price, Added Date */}
                  <div
                    id="wishlist-filter-fields"
                    className={`${
                      mobileFiltersOpen ? 'grid' : 'hidden sm:grid'
                    } grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 sm:col-span-2 lg:col-span-4 gap-3`}
                  >
                    <div className="space-y-1">
                      <label
                        htmlFor="wishlist-brand-filter"
                        className="block text-[11px] font-semibold text-[#475569] dark:text-slate-300"
                      >
                        {isAr ? 'العلامة التجارية' : 'Brand'}
                      </label>
                      <select
                        id="wishlist-brand-filter"
                        data-testid="wishlist-brand-filter"
                        value={selectedBrand}
                        onChange={(e) => setSelectedBrand(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF] focus-visible:ring-2 focus-visible:ring-[#007AFF] cursor-pointer"
                      >
                        <option value="all">
                          {isAr ? 'جميع العلامات التجارية' : 'All Brands'}
                        </option>
                        {availableBrands.map((b) => (
                          <option key={b.brand} value={b.brand}>
                            {b.brand} ({b.count})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="wishlist-price-filter"
                        className="block text-[11px] font-semibold text-[#475569] dark:text-slate-300"
                      >
                        {isAr ? 'نطاق السعر' : 'Price Range'}
                      </label>
                      <select
                        id="wishlist-price-filter"
                        data-testid="wishlist-price-filter"
                        value={pricePreset}
                        onChange={(e) => setPricePreset(e.target.value as WishlistPricePreset)}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF] focus-visible:ring-2 focus-visible:ring-[#007AFF] cursor-pointer tabular-nums"
                      >
                        <option value="all">{isAr ? 'كل الأسعار' : 'All Prices'}</option>
                        <option value="under_50">{isAr ? 'أقل من $50' : 'Under $50'}</option>
                        <option value="50_200">$50 – $200</option>
                        <option value="200_600">$200 – $600</option>
                        <option value="600_plus">{isAr ? '$600 فأكثر' : '$600+'}</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <span className="block text-[11px] font-semibold text-[#475569] dark:text-slate-300">
                        {isAr ? 'سعر مخصص ($)' : 'Custom Price ($)'}
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          id="wishlist-min-price-input"
                          data-testid="wishlist-min-price-input"
                          type="number"
                          min="0"
                          inputMode="numeric"
                          aria-label={isAr ? 'أقل سعر بالدولار' : 'Minimum price in USD'}
                          placeholder={
                            priceBounds.max > 0 ? `Min ${Math.floor(priceBounds.min)}` : 'Min $'
                          }
                          value={minPriceInput}
                          onChange={(e) => setMinPriceInput(e.target.value)}
                          className="w-full min-h-[40px] px-2.5 py-2 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-xs font-medium text-[#172033] dark:text-[#F8FAFC] placeholder:text-[#94A3B8] tabular-nums focus:outline-none focus:border-[#007AFF] focus-visible:ring-2 focus-visible:ring-[#007AFF]"
                        />
                        <input
                          id="wishlist-max-price-input"
                          data-testid="wishlist-max-price-input"
                          type="number"
                          min="0"
                          inputMode="numeric"
                          aria-label={isAr ? 'أعلى سعر بالدولار' : 'Maximum price in USD'}
                          placeholder={
                            priceBounds.max > 0 ? `Max ${Math.ceil(priceBounds.max)}` : 'Max $'
                          }
                          value={maxPriceInput}
                          onChange={(e) => setMaxPriceInput(e.target.value)}
                          className="w-full min-h-[40px] px-2.5 py-2 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-xs font-medium text-[#172033] dark:text-[#F8FAFC] placeholder:text-[#94A3B8] tabular-nums focus:outline-none focus:border-[#007AFF] focus-visible:ring-2 focus-visible:ring-[#007AFF]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="wishlist-recency-filter"
                        className="block text-[11px] font-semibold text-[#475569] dark:text-slate-300"
                      >
                        {isAr ? 'تاريخ الإضافة' : 'Added Date'}
                      </label>
                      <select
                        id="wishlist-recency-filter"
                        data-testid="wishlist-recency-filter"
                        value={recencyFilter}
                        onChange={(e) => setRecencyFilter(e.target.value as WishlistRecencyFilter)}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF] focus-visible:ring-2 focus-visible:ring-[#007AFF] cursor-pointer"
                      >
                        <option value="all">{isAr ? 'جميع التواريخ' : 'All Saved Dates'}</option>
                        <option value="latest_3">
                          {isAr ? 'أحدث 3 منتجات مضافة' : 'Latest 3 Saved'}
                        </option>
                        <option value="new_arrivals">
                          {isAr ? 'أحدث الوصول للمتجر' : 'New Arrivals Only'}
                        </option>
                      </select>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {favoritedProducts.length > 0 ? (
              organizedProducts.length > 0 ? (
                <div className="oaa-product-grid" data-testid="wishlist-product-grid">
                  {organizedProducts.map((product) => (
                    <ProductCard key={product.id} product={product} layout="grid" />
                  ))}
                </div>
              ) : (
                <div
                  data-testid="wishlist-filtered-empty-state"
                  className="py-16 text-center bg-[#F8FAFC] dark:bg-[#0E1726] rounded-3xl border border-[#DCE5F0] dark:border-[#1E293B] p-8 max-w-md mx-auto space-y-4"
                >
                  <SlidersHorizontal className="w-10 h-10 text-[#64748B] dark:text-slate-400 mx-auto opacity-60" />
                  <h2 className="text-lg font-bold text-[#172033] dark:text-[#F8FAFC]">
                    {isAr
                      ? 'لا توجد منتجات مطابقة للتصفية'
                      : 'No Saved Items Match These Filters'}
                  </h2>
                  <p className="text-xs text-[#64748B] dark:text-slate-400">
                    {isAr
                      ? 'جرّب تغيير نطاق السعر أو العلامة التجارية لعرض المزيد من منتجاتك المحفوظة.'
                      : 'Try adjusting the brand, price range, or added date filter to view your saved products.'}
                  </p>
                  <button
                    type="button"
                    data-testid="wishlist-filtered-reset-btn"
                    onClick={resetOrganizers}
                    className="px-6 py-2.5 rounded-xl bg-[#007AFF] text-white font-bold text-xs hover:bg-[#0066D6] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isAr ? 'إظهار جميع المحفوظات' : 'Reset Filters'}
                  </button>
                </div>
              )
            ) : (
              <div
                data-testid="wishlist-empty-state"
                className="py-20 text-center bg-[#F5F8FC] dark:bg-[#0E1726] rounded-3xl border border-[#DCE5F0] dark:border-[#1E293B] p-8 max-w-md mx-auto space-y-4"
              >
                <Heart className="w-12 h-12 text-[#64748B] dark:text-slate-400 mx-auto opacity-50" />
                <h3 className="text-lg font-bold text-[#172033] dark:text-[#F8FAFC]">
                  {isAr ? 'قائمة المفضلة فارغة حالياً' : 'Your Wishlist is Empty'}
                </h3>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  {isAr
                    ? 'اضغط على أيقونة القلب على أي منتج لحفظه هنا.'
                    : 'Click the heart icon on any electronic item to bookmark it here.'}
                </p>
                <button
                  type="button"
                  onClick={() => setCurrentView('products')}
                  className="px-6 py-2.5 rounded-xl bg-[#007AFF] text-white font-bold text-xs hover:bg-[#0066D6] transition-colors cursor-pointer shadow-xs whitespace-nowrap shrink-0"
                >
                  {t.continueShopping}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
