import React, { Suspense, useState, useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Check,
  CheckCircle2,
  Heart,
  ShoppingBag,
  Sparkles,
  Send,
  X,
  ArrowRight,
  AlertTriangle,
  ExternalLink,
  Scale,
  Share2,
  ImageOff,
  Box,
  Image as ImageIcon,
  RotateCw,
} from 'lucide-react';
import { Category, Language, Product, ProductColorOption, ProductVariant } from '../types';
import { LazyImage } from './LazyImage';
import { ChunkErrorBoundary } from './ChunkErrorBoundary';
import { NotifyMeControl } from './NotifyMeControl';
import { PriceDropAlertControl } from './PriceDropAlertControl';
import { WhatsApp3DIcon } from './icons/ThreeDIcons';
import {
  shouldEnableSmartphone3dToggle,
  type SmartphonePreviewMode,
} from '../utils/smartphone3dPreviewHelpers';
import { isEligibleForSpinPreviewModal } from '../utils/spinPreviewModalHelpers';

const FlagshipPhone3dViewer = React.lazy(() => import('./three/FlagshipPhone3dViewer'));
import {
  calculateVariantUnitPrice,
  findVariantForColor,
  getProductColorOptions,
  isCapacityAvailableForColor,
  resolveAllowedCapacityForColor,
  resolveColorShowcaseImage,
} from '../utils/colorVariantHelpers';
import { resolveFullResolutionImageUrl } from '../utils/imageResolutionHelpers';
import { buildProductImageCandidates } from '../utils/localAssetRecovery';
import { getApiFetchCredentials, resolveApiUrl } from '../utils/apiUrlHelpers';
import {
  buildCapacityOptions,
  buildLuxuryCarouselImages,
  buildProductOptionsSignature,
  computeLuxurySubtotal,
  findCarouselIndexForColor,
  findColorForCarouselImage,
  formatLuxuryUsdPrice,
  getProductAssistantQuickPrompts,
  resolveSyncedLuxurySelection,
  stepCarouselIndex,
} from '../utils/productLuxuryDetailHelpers';
import {
  fetchProductShareImageFile,
  resolveProductShareImageUrl,
} from '../utils/productShareHelpers';
import { buildQuickOrderWhatsAppUrl } from '../utils/productWhatsappHelpers';

export interface ProductShareTriggerContext {
  activeHeroImageUrl?: string;
  selectedColor?: string;
  selectedVariant?: ProductVariant;
  activePrice: number;
  activeCapacityLabel?: string;
  preloadedImageFile?: File | null;
}

interface ProductLuxuryShowcaseProps {
  product: Product;
  categories?: Category[];
  initialVariantId?: string;
  lang: Language;
  mode: 'modal' | 'page';
  whatsappNumber?: string;
  storeName?: string;
  isFavorited: boolean;
  isCompared: boolean;
  onToggleWishlist: () => void;
  onToggleCompare: () => void;
  onAddToCart: (
    product: Product,
    quantity: number,
    selectedColor?: string,
    selectedVariant?: ProductVariant,
    selectedColorImage?: string,
    colorPriceAdjustment?: number
  ) => void;
  onDirectOrder: (
    product: Product,
    quantity: number,
    selectedColor?: string,
    selectedVariant?: ProductVariant,
    selectedColorImage?: string,
    colorPriceAdjustment?: number
  ) => void;
  onWhatsAppInquiry?: (context: {
    fullTitle: string;
    activePrice: number;
    activeSku: string;
    selectedColor?: string;
    selectedCapacity?: string;
  }) => void;
  onOpenFullPage?: () => void;
  onOpenSpinPreview?: (product: Product) => void;
  onShare?: (context: ProductShareTriggerContext) => void;
  shareCopied?: boolean;
  shareStatus?: 'idle' | 'sharing' | 'shared' | 'copied';
  onSelectionChange?: (selection: { variantId: string | null; color: string | null }) => void;
}

export const ProductLuxuryShowcase: React.FC<ProductLuxuryShowcaseProps> = ({
  product,
  categories,
  initialVariantId,
  lang,
  mode,
  whatsappNumber,
  storeName,
  isFavorited,
  isCompared,
  onToggleWishlist,
  onToggleCompare,
  onAddToCart,
  onOpenFullPage,
  onOpenSpinPreview,
  onShare,
  shareCopied = false,
  shareStatus = 'idle',
  onSelectionChange,
}) => {
  const capacityOptions = buildCapacityOptions(product);
  const colorOptions = getProductColorOptions(product);
  const preselectedVariant = initialVariantId
    ? product.variants?.find((v) => v.id === initialVariantId)
    : undefined;

  const resolveInitialColor = (): string | undefined => {
    if (
      preselectedVariant?.color &&
      colorOptions.some(
        (opt) => opt.name.toLowerCase() === preselectedVariant.color!.trim().toLowerCase()
      )
    ) {
      return (
        colorOptions.find(
          (opt) => opt.name.toLowerCase() === preselectedVariant.color!.trim().toLowerCase()
        )?.name || preselectedVariant.color
      );
    }
    return colorOptions[0]?.name;
  };

  const initialColor = resolveInitialColor();
  const initialColorOption = colorOptions.find((opt) => opt.name === initialColor);
  const initialColorImage =
    initialColorOption?.imageUrl || resolveColorShowcaseImage(product, initialColor);
  const carouselImages = buildLuxuryCarouselImages(product, initialColorImage, {
    includeFallback: false,
  });

  const [carouselIndex, setCarouselIndex] = useState<number>(() =>
    findCarouselIndexForColor(product, carouselImages, initialColor)
  );
  const [selectedColor, setSelectedColor] = useState<string | undefined>(initialColor);
  const [selectedCapacityId, setSelectedCapacityId] = useState<string | undefined>(() => {
    if (preselectedVariant) {
      const capMatch = capacityOptions.find((opt) => opt.variant?.id === preselectedVariant.id);
      if (capMatch && isCapacityAvailableForColor(capMatch.id, initialColorOption)) {
        return capMatch.id;
      }
    }
    return resolveAllowedCapacityForColor(
      capacityOptions,
      capacityOptions[0]?.id,
      initialColorOption
    )?.id;
  });
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | undefined>(() => {
    const allowedInitCap = resolveAllowedCapacityForColor(
      capacityOptions,
      preselectedVariant?.id,
      initialColorOption
    );
    if (preselectedVariant && allowedInitCap?.variant?.id === preselectedVariant.id) {
      return preselectedVariant;
    }
    if (allowedInitCap?.variant) {
      return allowedInitCap.variant;
    }
    const colorVariant = initialColor ? findVariantForColor(product, initialColor) : undefined;
    return colorVariant || product.variants?.[0];
  });
  const [quantity, setQuantity] = useState<number>(1);
  const [justAdded, setJustAdded] = useState<boolean>(false);
  const [mediaPreviewMode, setMediaPreviewMode] = useState<SmartphonePreviewMode>('photos');

  const canShowFlagship3dToggle = shouldEnableSmartphone3dToggle({
    mode,
    product,
    categories,
  });
  const canShowSpinPreviewModalBtn = Boolean(
    onOpenSpinPreview && isEligibleForSpinPreviewModal(product, categories)
  );
  const activeMediaMode: SmartphonePreviewMode = canShowFlagship3dToggle
    ? mediaPreviewMode
    : 'photos';

  // ON ALAA STORE Assistant state
  const [isAssistantOpen, setIsAssistantOpen] = useState<boolean>(false);
  const [assistantInput, setAssistantInput] = useState<string>('');
  const [assistantLoading, setAssistantLoading] = useState<boolean>(false);
  const [assistantAnswer, setAssistantAnswer] = useState<string | null>(null);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [assistantLastQuestion, setAssistantLastQuestion] = useState<string | null>(null);
  const assistantAbortRef = useRef<AbortController | null>(null);
  const addedTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (addedTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(addedTimerRef.current);
        addedTimerRef.current = null;
      }
    };
  }, []);
  const onSelectionChangeRef = useRef(onSelectionChange);
  onSelectionChangeRef.current = onSelectionChange;
  const lastProductIdRef = useRef<string>(product.id);
  const lastNotifiedVariantRef = useRef<string | null>(initialVariantId || null);
  const optionsSignature = buildProductOptionsSignature(product);
  const lastOptionsSignatureRef = useRef<string>(optionsSignature);
  const selectionStateRef = useRef({
    selectedColor,
    selectedCapacityId,
    selectedVariantId: selectedVariant?.id,
    carouselIndex,
    quantity,
  });
  selectionStateRef.current = {
    selectedColor,
    selectedCapacityId,
    selectedVariantId: selectedVariant?.id,
    carouselIndex,
    quantity,
  };

  useEffect(() => {
    const productChanged = lastProductIdRef.current !== product.id;
    const externalVariantChanged =
      (initialVariantId || null) !== lastNotifiedVariantRef.current;
    const optionsChanged = lastOptionsSignatureRef.current !== optionsSignature;

    if (!productChanged && !externalVariantChanged && !optionsChanged) {
      return;
    }

    lastOptionsSignatureRef.current = optionsSignature;

    if (productChanged || externalVariantChanged) {
      lastProductIdRef.current = product.id;

      const nextCaps = buildCapacityOptions(product);
      const nextColorOpts = getProductColorOptions(product);
      const matchedVariant = initialVariantId
        ? product.variants?.find((v) => v.id === initialVariantId)
        : undefined;
      const matchedColorOpt = matchedVariant?.color
        ? nextColorOpts.find(
            (opt) => opt.name.toLowerCase() === matchedVariant.color!.trim().toLowerCase()
          )
        : nextColorOpts[0];
      const nextColor = matchedColorOpt?.name || nextColorOpts[0]?.name;
      const nextColorImg =
        matchedColorOpt?.imageUrl || resolveColorShowcaseImage(product, nextColor);
      const nextImages = buildLuxuryCarouselImages(product, nextColorImg, {
        includeFallback: false,
      });
      const nextColorVariant = nextColor ? findVariantForColor(product, nextColor) : undefined;
      const allowedCap = resolveAllowedCapacityForColor(
        nextCaps,
        matchedVariant?.id || nextCaps[0]?.id,
        matchedColorOpt
      );

      assistantAbortRef.current?.abort();
      setAssistantLoading(false);
      setSelectedColor(nextColor);
      setCarouselIndex(findCarouselIndexForColor(product, nextImages, nextColor));
      setSelectedCapacityId(allowedCap?.id);
      setSelectedVariant(
        allowedCap?.variant || matchedVariant || nextColorVariant || product.variants?.[0]
      );
      setQuantity(1);
      setJustAdded(false);
      if (productChanged) {
        setMediaPreviewMode('photos');
      }
      setIsAssistantOpen(false);
      setAssistantInput('');
      setAssistantAnswer(null);
      setAssistantError(null);
      setAssistantLastQuestion(null);
      return;
    }

    // Same product hydrated/updated asynchronously: re-sync options while preserving valid user picks
    const synced = resolveSyncedLuxurySelection({
      product,
      initialVariantId,
      currentColor: selectionStateRef.current.selectedColor,
      currentCapacityId: selectionStateRef.current.selectedCapacityId,
      currentVariantId: selectionStateRef.current.selectedVariantId,
      currentCarouselIndex: selectionStateRef.current.carouselIndex,
      currentQuantity: selectionStateRef.current.quantity,
    });
    setSelectedColor(synced.selectedColor);
    setSelectedCapacityId(synced.selectedCapacityId);
    setSelectedVariant(synced.selectedVariant);
    setCarouselIndex(synced.carouselIndex);
    setQuantity(synced.quantity);
  }, [product, optionsSignature, initialVariantId]);

  useEffect(() => {
    return () => {
      assistantAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (mode !== 'page' || !onSelectionChangeRef.current) return;
    const nextVarId = selectedVariant?.id || null;
    lastNotifiedVariantRef.current = nextVarId;
    onSelectionChangeRef.current({
      variantId: nextVarId,
      color: selectedColor || null,
    });
  }, [mode, product.id, selectedVariant?.id, selectedColor]);

  const activeColorOption = selectedColor
    ? colorOptions.find((opt) => opt.name === selectedColor)
    : colorOptions[0];
  const activeColorShowcase =
    activeColorOption?.imageUrl || resolveColorShowcaseImage(product, selectedColor);
  const activeImages = buildLuxuryCarouselImages(product, activeColorShowcase, {
    includeFallback: false,
  });
  const safeCarouselIdx =
    carouselIndex >= 0 && carouselIndex < activeImages.length ? carouselIndex : 0;
  const activeHeroImageUrl = activeImages[safeCarouselIdx] || activeImages[0];

  const activeCapacityOption =
    capacityOptions.find((opt) => opt.id === selectedCapacityId) || capacityOptions[0];

  const baseCapacityPrice =
    selectedVariant && Number.isFinite(selectedVariant.price) && selectedVariant.price >= 0
      ? selectedVariant.price
      : activeCapacityOption && Number.isFinite(activeCapacityOption.price)
      ? activeCapacityOption.price
      : Number(product.price) || 0;

  const isColorOnlyVariantSelected = Boolean(
    selectedVariant && selectedVariant.id.startsWith('var-color-')
  );
  const appliedColorAdjustment =
    isColorOnlyVariantSelected || !activeColorOption
      ? 0
      : Number(activeColorOption.priceAdjustment) || 0;

  const activePrice = calculateVariantUnitPrice(
    baseCapacityPrice,
    isColorOnlyVariantSelected ? undefined : activeColorOption
  );

  const activeStock =
    typeof selectedVariant?.stock === 'number' && Number.isFinite(selectedVariant.stock)
      ? selectedVariant.stock
      : Number(product.stock) || 0;

  const activeSku = selectedVariant?.sku || product.sku;
  const isOutOfStock = activeStock <= 0;
  const subtotalAmount = computeLuxurySubtotal(activePrice, quantity);

  const rawTitle = lang === 'ar' ? product.nameAr || product.name : product.name;
  const preparedShareFileRef = useRef<File | null>(null);

  useEffect(() => {
    if (!onShare || typeof window === 'undefined') {
      preparedShareFileRef.current = null;
      return undefined;
    }
    let active = true;
    const shareImgUrl = resolveProductShareImageUrl(product, {
      origin: window.location.origin,
      activeImageUrl: activeHeroImageUrl,
      selectedVariant,
      selectedColor,
    });
    fetchProductShareImageFile(shareImgUrl, rawTitle)
      .then((file) => {
        if (active) {
          preparedShareFileRef.current = file;
        }
      })
      .catch(() => {
        if (active) {
          preparedShareFileRef.current = null;
        }
      });
    return () => {
      active = false;
    };
  }, [onShare, product, activeHeroImageUrl, selectedVariant, selectedColor, rawTitle]);

  const nonColorVariants = (product.variants || []).filter(
    (v) => !v.id.startsWith('var-color-') && !v.color
  );

  const handleSelectColor = (colorOpt: ProductColorOption) => {
    setSelectedColor(colorOpt.name);
    const targetImg = colorOpt.imageUrl || resolveColorShowcaseImage(product, colorOpt.name);
    const nextList = buildLuxuryCarouselImages(product, targetImg, {
      includeFallback: false,
    });
    if (targetImg) {
      const resolvedTarget = resolveFullResolutionImageUrl(targetImg);
      const foundIdx = resolvedTarget ? nextList.findIndex((img) => img === resolvedTarget) : -1;
      setCarouselIndex(foundIdx >= 0 ? foundIdx : 0);
    } else {
      setCarouselIndex(0);
    }

    const allowedCap = resolveAllowedCapacityForColor(
      capacityOptions,
      selectedCapacityId,
      colorOpt
    );
    if (allowedCap) {
      if (allowedCap.id !== selectedCapacityId) {
        setSelectedCapacityId(allowedCap.id);
      }
      if (allowedCap.variant) {
        setSelectedVariant(allowedCap.variant);
        return;
      }
    }

    const colorVariant = findVariantForColor(product, colorOpt.name);
    if (colorVariant && nonColorVariants.length === 0) {
      setSelectedVariant(colorVariant);
    }
  };

  const handleSelectCapacity = (optionId: string) => {
    if (!isCapacityAvailableForColor(optionId, activeColorOption)) return;
    setSelectedCapacityId(optionId);
    const found = capacityOptions.find((opt) => opt.id === optionId);
    if (found?.variant) {
      setSelectedVariant(found.variant);
    }
  };

  const handleCarouselStep = (delta: -1 | 1) => {
    const nextIdx = stepCarouselIndex(safeCarouselIdx, delta, activeImages.length);
    setCarouselIndex(nextIdx);
    const matchedColorName = findColorForCarouselImage(product, activeImages[nextIdx]);
    if (matchedColorName) {
      const matchedOpt = colorOptions.find(
        (opt) => opt.name.toLowerCase() === matchedColorName.toLowerCase()
      );
      setSelectedColor(matchedOpt?.name || matchedColorName);

      if (matchedOpt) {
        const allowedCap = resolveAllowedCapacityForColor(
          capacityOptions,
          selectedCapacityId,
          matchedOpt
        );
        if (allowedCap) {
          if (allowedCap.id !== selectedCapacityId) {
            setSelectedCapacityId(allowedCap.id);
          }
          if (allowedCap.variant) {
            setSelectedVariant(allowedCap.variant);
            return;
          }
        }
      }

      const colorVariant = findVariantForColor(product, matchedColorName);
      if (colorVariant && nonColorVariants.length === 0) {
        setSelectedVariant(colorVariant);
      }
    }
  };

  const handlePrevImage = () => {
    handleCarouselStep(-1);
  };

  const handleNextImage = () => {
    handleCarouselStep(1);
  };

  const handleAddClick = () => {
    if (isOutOfStock) return;
    onAddToCart(
      product,
      quantity,
      selectedColor,
      selectedVariant,
      activeColorShowcase || undefined,
      appliedColorAdjustment
    );
    setJustAdded(true);
    if (addedTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = window.setTimeout(() => {
      setJustAdded(false);
      addedTimerRef.current = null;
    }, 1600);
  };

  const handleAskAssistant = async (promptText: string) => {
    const cleanQ = promptText.trim();
    if (!cleanQ || assistantLoading) return;

    assistantAbortRef.current?.abort();
    const controller = new AbortController();
    assistantAbortRef.current = controller;

    setAssistantLastQuestion(cleanQ);
    setAssistantLoading(true);
    setAssistantError(null);
    setAssistantAnswer(null);
    setIsAssistantOpen(true);

    try {
      const assistantUrl = resolveApiUrl('/api/product-assistant/ask');
      const response = await fetch(assistantUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: getApiFetchCredentials(assistantUrl),
        signal: controller.signal,
        body: JSON.stringify({
          productName: rawTitle,
          brand: product.brand,
          category: product.category,
          price: activePrice,
          selectedColor,
          selectedCapacity: activeCapacityOption?.label,
          warrantyMonths: product.warrantyMonths,
          description: lang === 'ar' ? product.descriptionAr || product.description : product.description,
          specifications: product.specifications || [],
          question: cleanQ,
          lang,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (controller.signal.aborted) return;
      if (!response.ok || !data?.success) {
        setAssistantError(
          data?.error ||
            (lang === 'ar'
              ? 'تعذر الوصول إلى مساعد ON ALAA STORE حالياً.'
              : 'Unable to reach ON ALAA STORE Assistant right now.')
        );
        return;
      }
      setAssistantAnswer(data.answer);
      setAssistantInput('');
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setAssistantError(
        lang === 'ar'
          ? 'حدث خطأ في الاتصال بخادم مساعد ON ALAA STORE.'
          : 'Network error while contacting ON ALAA STORE Assistant.'
      );
    } finally {
      if (!controller.signal.aborted) {
        setAssistantLoading(false);
      }
    }
  };

  const quickPrompts = getProductAssistantQuickPrompts(lang);
  const priceHasVariations =
    capacityOptions.length > 1 &&
    new Set(capacityOptions.map((c) => c.price)).size > 1;

  const productUrl =
    typeof window !== 'undefined' && mode === 'page'
      ? `${window.location.origin}/product/${encodeURIComponent(product.id)}`
      : undefined;

  const quickOrderWhatsAppUrl = buildQuickOrderWhatsAppUrl({
    productName: rawTitle,
    currentPrice: activePrice,
    quantity,
    selectedColor,
    selectedCapacity: activeCapacityOption?.label,
    sku: activeSku,
    productUrl,
    storeWhatsapp: whatsappNumber,
    storeName,
    lang,
  });

  return (
    <div
      className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start bg-white dark:bg-[#0B1120]"
      data-testid={mode === 'modal' ? 'quickview-luxury-layout' : 'pdp-split-layout'}
    >
      {/* LEFT COLUMN: Dedicated 3D Toggle (Flagship Phones) + Clean Pure-White Gallery + Color Thumbnails + Disclaimer */}
      <div className="lg:col-span-6 space-y-6 bg-white dark:bg-[#0B1120]">
        {(canShowFlagship3dToggle || canShowSpinPreviewModalBtn) && (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {canShowFlagship3dToggle && (
              <div
                role="group"
                aria-label={lang === 'ar' ? 'وضع عرض المنتج' : 'Product view mode'}
                data-testid="pdp-media-mode-toggle"
                className="inline-flex items-center p-1 rounded-xl bg-[#F1F5F9] dark:bg-[#111A2E] border border-[#E2E8F0] dark:border-slate-700"
              >
                <button
                  type="button"
                  onClick={() => setMediaPreviewMode('photos')}
                  aria-pressed={activeMediaMode === 'photos'}
                  data-testid="pdp-toggle-photos-btn"
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    activeMediaMode === 'photos'
                      ? 'bg-white dark:bg-[#0A0F2C] text-[#0A0F2C] dark:text-white shadow-xs border border-[#E2E8F0]/80 dark:border-slate-600'
                      : 'text-[#64748B] dark:text-slate-400 hover:text-[#0A0F2C] dark:hover:text-white border border-transparent'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'ar' ? 'الصور' : 'Photos'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMediaPreviewMode('3d')}
                  aria-pressed={activeMediaMode === '3d'}
                  data-testid="pdp-toggle-3d-btn"
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    activeMediaMode === '3d'
                      ? 'bg-[#0A0F2C] dark:bg-[#0070F3] text-white shadow-xs border border-[#0A0F2C] dark:border-[#0070F3]'
                      : 'text-[#64748B] dark:text-slate-400 hover:text-[#0A0F2C] dark:hover:text-white border border-transparent'
                  }`}
                >
                  <Box className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'ar' ? 'معاينة 3D تفاعلية' : 'Interactive 3D'}</span>
                </button>
              </div>
            )}

            {canShowSpinPreviewModalBtn && onOpenSpinPreview && (
              <button
                type="button"
                data-testid="pdp-open-360-spin-modal-btn"
                onClick={() => onOpenSpinPreview(product)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] dark:bg-[#007AFF] hover:bg-[#007AFF] dark:hover:bg-[#0284C7] text-white text-xs font-semibold whitespace-nowrap shrink-0 shadow-xs transition-colors cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ar' ? 'نافذة دوران 360°' : '360° Spin Modal'}</span>
              </button>
            )}
          </div>
        )}

        {activeMediaMode === '3d' ? (
          <ChunkErrorBoundary resetKey={product.id} label="FlagshipPhone3dViewer">
            <Suspense
              fallback={
                <div
                  data-testid="pdp-3d-loading"
                  className="w-full h-[406px] sm:h-[482px] rounded-2xl bg-[#060A13] border border-[#1E293B] flex flex-col items-center justify-center gap-3 text-slate-300"
                >
                  <div className="w-7 h-7 border-2 border-[#38BDF8] border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs font-medium text-slate-300">
                    {lang === 'ar' ? 'جاري تحميل النموذج ثلاثي الأبعاد...' : 'Loading interactive 3D model...'}
                  </span>
                </div>
              }
            >
              <FlagshipPhone3dViewer
                product={product}
                selectedColor={selectedColor}
                selectedColorImage={activeColorShowcase || activeHeroImageUrl}
                selectedStorageLabel={activeCapacityOption?.label}
                lang={lang}
              />
            </Suspense>
          </ChunkErrorBoundary>
        ) : (
          /* Large Clean Product Image Flanked by Subtle ◀ ▶ Navigation */
          <div className="relative bg-white dark:bg-white rounded-2xl border border-transparent dark:border-slate-800 flex items-center justify-center min-h-[260px] sm:min-h-[430px] p-3 sm:p-6 select-none">
            {activeImages.length > 1 && (
              <button
                type="button"
                onClick={handlePrevImage}
                data-testid="pdp-carousel-prev"
                aria-label={lang === 'ar' ? 'الصورة السابقة' : 'Previous image'}
                className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white dark:bg-[#111A2E] border border-[#E2E8F0] dark:border-slate-700 text-[#0A0F2C] dark:text-white hover:border-[#0A0F2C] flex items-center justify-center transition-colors cursor-pointer shadow-xs"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <div
              className="w-full h-[240px] sm:h-[400px] flex items-center justify-center px-10"
              data-testid="pdp-hero-showcase"
            >
              {activeHeroImageUrl ? (
                <LazyImage
                  src={activeHeroImageUrl}
                  fallbackCandidates={buildProductImageCandidates(
                    product,
                    activeHeroImageUrl,
                    product.category
                  )}
                  alt={`${rawTitle}${selectedColor ? ` - ${selectedColor}` : ''}`}
                  priority={true}
                  loading={mode === 'modal' ? 'lazy' : 'eager'}
                  responsiveSizes="(max-width: 1024px) 100vw, 50vw"
                  data-testid={mode === 'modal' ? 'quickview-main-image' : 'pdp-hero-image'}
                  wrapperClassName="w-full h-full flex items-center justify-center"
                  className="max-h-full max-w-full w-auto h-auto object-contain select-none"
                />
              ) : (
                <div
                  data-testid={mode === 'modal' ? 'quickview-no-image-placeholder' : 'pdp-no-image-placeholder'}
                  className="flex flex-col items-center justify-center gap-2 text-[#94A3B8]"
                >
                  <ImageOff className="w-12 h-12 opacity-60" />
                  <span className="text-xs font-semibold">
                    {lang === 'ar' ? 'لا توجد صورة للمنتج' : 'No product photo'}
                  </span>
                </div>
              )}
            </div>

            {activeImages.length > 1 && (
              <button
                type="button"
                onClick={handleNextImage}
                data-testid="pdp-carousel-next"
                aria-label={lang === 'ar' ? 'الصورة التالية' : 'Next image'}
                className="absolute right-1 sm:right-2 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white dark:bg-[#111A2E] border border-[#E2E8F0] dark:border-slate-700 text-[#0A0F2C] dark:text-white hover:border-[#0A0F2C] flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        )}

        {/* Color Selector with Square Rounded Thumbnail Cards Below Hero Image */}
        {colorOptions.length > 0 && (
          <div className="space-y-3" data-testid="pdp-color-swatches">
            <div className="text-xs font-medium text-[#64748B] dark:text-slate-400 flex items-center gap-2 flex-wrap">
              <span>{lang === 'ar' ? 'اللون:' : 'Color:'}</span>
              {selectedColor && (
                <span
                  className="font-semibold text-[#0A0F2C] dark:text-white"
                  data-testid={
                    mode === 'modal' ? 'quickview-active-color-label' : 'pdp-active-color-label'
                  }
                >
                  {selectedColor}
                </span>
              )}
              {appliedColorAdjustment !== 0 && (
                <span dir="ltr" className="text-[11px] font-semibold text-[#0070F3] tabular-nums">
                  ({appliedColorAdjustment > 0 ? '+' : '-'}$
                  {Math.abs(appliedColorAdjustment)})
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-start gap-3">
              {colorOptions.map((colorOpt, idx) => {
                const isSelected = selectedColor === colorOpt.name;
                const explicitThumb = colorOpt.imageUrl || resolveColorShowcaseImage(product, colorOpt.name);
                const fallbackThumb = explicitThumb || activeImages[0];
                const adj = Number(colorOpt.priceAdjustment) || 0;

                return (
                  <div key={`${colorOpt.id}-${idx}`} className="flex flex-col items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleSelectColor(colorOpt)}
                      aria-pressed={isSelected}
                      aria-label={colorOpt.name}
                      title={
                        adj !== 0
                          ? `${colorOpt.name} (${adj > 0 ? '+' : '-'}$${Math.abs(adj)})`
                          : colorOpt.name
                      }
                      data-testid={
                        mode === 'modal'
                          ? `quickview-color-btn-${colorOpt.name}`
                          : `pdp-color-swatch-${colorOpt.name}`
                      }
                      className={`relative w-[68px] h-[68px] sm:w-[74px] sm:h-[74px] rounded-xl bg-white p-1.5 flex items-center justify-center transition-all duration-150 cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070F3] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0A0F1D] ${
                        isSelected
                          ? 'border-2 border-[#0070F3] shadow-[0_4px_14px_rgba(0,112,243,0.18)]'
                          : 'border border-[#E2E8F0] dark:border-slate-700 hover:border-[#0A0F2C] dark:hover:border-slate-400'
                      }`}
                    >
                      {explicitThumb ? (
                        <LazyImage
                          src={explicitThumb}
                          fallbackCandidates={buildProductImageCandidates(
                            product,
                            explicitThumb,
                            product.category
                          )}
                          alt={`${rawTitle} - ${colorOpt.name}`}
                          width={74}
                          height={74}
                          responsiveSizes="74px"
                          priority={true}
                          loading="eager"
                          wrapperClassName="w-full h-full flex items-center justify-center rounded-lg overflow-hidden"
                          className="w-full h-full object-contain rounded-lg"
                        />
                      ) : colorOpt.hex ? (
                        <svg
                          viewBox="0 0 48 48"
                          className="w-full h-full rounded-lg border border-slate-200/80"
                          aria-hidden="true"
                        >
                          <rect width="48" height="48" rx="8" fill={colorOpt.hex} />
                        </svg>
                      ) : (
                        <LazyImage
                          src={fallbackThumb}
                          fallbackCandidates={buildProductImageCandidates(
                            product,
                            fallbackThumb,
                            product.category
                          )}
                          alt={`${rawTitle} - ${colorOpt.name}`}
                          width={74}
                          height={74}
                          responsiveSizes="74px"
                          priority={true}
                          loading="eager"
                          wrapperClassName="w-full h-full flex items-center justify-center rounded-lg overflow-hidden"
                          className="w-full h-full object-contain rounded-lg"
                        />
                      )}
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          data-testid={`pdp-color-check-${colorOpt.name}`}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#0070F3] text-white flex items-center justify-center shadow-xs"
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                    </button>
                    {adj !== 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#0A0F2C]/90 text-white text-[10px] font-bold leading-none whitespace-nowrap tabular-nums">
                        {adj > 0 ? '+' : '-'}${Math.abs(adj)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Small Gray Reference Disclaimer */}
        <p
          className="text-[11px] leading-relaxed text-[#64748B] dark:text-slate-400 m-0"
          data-testid="pdp-reference-disclaimer"
        >
          {lang === 'ar'
            ? 'صور المنتج مرجعية فقط. قد يختلف المنتج الفعلي في المظهر أو اللون. يرجى الرجوع إلى رمز المنتج (SKU) والوصف والمواصفات الرسمية لضمان الدقة.'
            : 'Product images are for reference only. The actual item may differ in appearance & colour. Please refer to the product code, SKU, and description from manufacturer website for accurate specifications.'}
        </p>
      </div>

      {/* RIGHT COLUMN: Title -> ON ALAA STORE Assistant -> CAPACITY -> Price/Qty/Subtotal -> Authenticity -> ADD TO CART + Circular Actions */}
      <div
        className="lg:col-span-6 space-y-5 bg-white dark:bg-[#0B1120]"
        data-testid="pdp-purchase-module"
      >
        {/* 1. Clean Dark Navy Title */}
        <h1
          className="text-[22px] sm:text-[26px] font-semibold text-[#0A0F2C] dark:text-[#F8FAFC] leading-[1.3] tracking-tight m-0"
          data-testid="pdp-product-title"
        >
          {rawTitle}
        </h1>

        {/* 2. ON ALAA STORE Assistant Banner Card */}
        <div
          className="rounded-xl border border-[#E2E8F0] dark:border-slate-700 overflow-hidden bg-white dark:bg-[#111A2E]"
          data-testid="pdp-assistant-card"
        >
          <div className="bg-[#0A0F2C] text-white px-4 py-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold tracking-wide">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span className="truncate">
                {lang === 'ar' ? 'مساعد ON ALAA STORE' : 'ON ALAA STORE Assistant'}
              </span>
            </span>
            {isAssistantOpen && (
              <button
                type="button"
                onClick={() => setIsAssistantOpen(false)}
                aria-label={
                  lang === 'ar' ? 'إغلاق مساعد ON ALAA STORE' : 'Close ON ALAA STORE Assistant'
                }
                className="text-white/80 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 bg-white dark:bg-[#111A2E]">
            <p className="text-xs sm:text-[13px] font-medium text-[#0A0F2C] dark:text-slate-200 leading-snug m-0">
              {lang === 'ar'
                ? 'احصل على التفاصيل التي تهمك: المواصفات، التوافق، التوصيل، والكفالة بدون عناء البحث.'
                : 'Get the detail that matters. Specifications, fit, delivery, and warranty—without the hunt.'}
            </p>
            <button
              type="button"
              onClick={() => setIsAssistantOpen((prev) => !prev)}
              data-testid="pdp-ask-assistant-btn"
              className="px-3.5 py-2 rounded-lg bg-[#0A0F2C] hover:bg-[#16204A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer transition-colors"
            >
              <span>{lang === 'ar' ? 'اسأل ON ALAA STORE' : 'Ask ON ALAA STORE'}</span>
              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180 shrink-0" />
            </button>
          </div>

          {isAssistantOpen && (
            <div
              className="border-t border-[#E2E8F0] dark:border-slate-700 p-4 space-y-3 bg-[#F8FAFC] dark:bg-[#0B1120]"
              data-testid="pdp-assistant-panel"
            >
              <div className="flex flex-wrap gap-1.5">
                {quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleAskAssistant(prompt)}
                    disabled={assistantLoading}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#111A2E] hover:border-[#0A0F2C] text-[11px] font-medium text-[#0A0F2C] dark:text-slate-200 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAskAssistant(assistantInput);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={assistantInput}
                  onChange={(e) => setAssistantInput(e.target.value)}
                  placeholder={
                    lang === 'ar'
                      ? 'اسأل عن المواصفات أو البطارية أو الكفالة...'
                      : 'Ask about specs, camera, warranty, or compatibility...'
                  }
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#111A2E] text-xs text-[#0A0F2C] dark:text-white focus:outline-none focus:border-[#0A0F2C]"
                />
                <button
                  type="submit"
                  disabled={assistantLoading || !assistantInput.trim()}
                  aria-label={lang === 'ar' ? 'إرسال السؤال' : 'Send question'}
                  className="px-3 py-2 rounded-lg bg-[#0A0F2C] hover:bg-[#16204A] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>

              {assistantLoading && (
                <p className="text-xs text-[#475569] dark:text-slate-400">
                  {lang === 'ar' ? 'جاري تحليل مواصفات المنتج...' : 'Checking product specifications...'}
                </p>
              )}

              {assistantError && (
                <div
                  className="p-2.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2"
                  data-testid="pdp-assistant-error"
                >
                  <span>{assistantError}</span>
                  {assistantLastQuestion && (
                    <button
                      type="button"
                      onClick={() => handleAskAssistant(assistantLastQuestion)}
                      className="px-2.5 py-1 rounded-md bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                    >
                      {lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
                    </button>
                  )}
                </div>
              )}

              {assistantAnswer && (
                <div
                  className="p-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#111A2E] space-y-1 text-xs text-[#0A0F2C] dark:text-slate-200 leading-relaxed"
                  data-testid="pdp-assistant-answer"
                >
                  {assistantLastQuestion && (
                    <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                      {assistantLastQuestion}
                    </p>
                  )}
                  <p className="whitespace-pre-line">{assistantAnswer}</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3. CAPACITY Selector */}
        {capacityOptions.length > 0 && (
          <div className="space-y-2.5 pt-0.5" data-testid="pdp-capacity-selector">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.08em] text-[#0A0F2C] dark:text-slate-200">
              <span>{lang === 'ar' ? 'السعة (CAPACITY)' : 'CAPACITY'}</span>
              <span className="text-[11px] font-medium normal-case tracking-normal text-[#64748B] dark:text-slate-400 tabular-nums">
                SKU: {activeSku}
              </span>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {capacityOptions.map((option) => {
                const isActiveCap = activeCapacityOption?.id === option.id;
                const isAvailableForColor = isCapacityAvailableForColor(
                  option.id,
                  activeColorOption
                );
                const tierPrice = calculateVariantUnitPrice(
                  option.price,
                  isColorOnlyVariantSelected ? undefined : activeColorOption
                );

                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={!isAvailableForColor}
                    aria-disabled={!isAvailableForColor}
                    aria-pressed={isActiveCap}
                    title={
                      !isAvailableForColor
                        ? lang === 'ar'
                          ? 'غير متوفر بهذا اللون'
                          : `Not available in ${selectedColor || 'this color'}`
                        : option.label
                    }
                    data-testid={`pdp-capacity-btn-${option.label}`}
                    onClick={() => handleSelectCapacity(option.id)}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold border transition-all duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070F3] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0A0F1D] ${
                      !isAvailableForColor
                        ? 'border-[#E2E8F0] dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-400 dark:text-slate-600 line-through opacity-55 cursor-not-allowed'
                        : isActiveCap
                        ? 'border-[#0A0F2C] bg-[#0A0F2C] text-white dark:border-white dark:bg-white dark:text-[#0A0F2C] shadow-xs cursor-pointer active:scale-[0.97]'
                        : 'border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#111A2E] text-[#0A0F2C] dark:text-slate-200 hover:border-[#0A0F2C] dark:hover:border-slate-400 cursor-pointer active:scale-[0.97]'
                    }`}
                  >
                    <span>{option.label}</span>
                    {priceHasVariations && (
                      <span className="ml-1.5 rtl:ml-0 rtl:mr-1.5 opacity-85 tabular-nums">
                        {formatLuxuryUsdPrice(tierPrice)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 4. Bold Price + Quantity Counter (- 1 +) + Live Subtotal */}
        <div className="space-y-3 pt-1">
          <div>
            <span
              className="text-[28px] sm:text-[32px] font-bold text-[#0A0F2C] dark:text-white tracking-tight tabular-nums leading-none"
              data-testid="pdp-luxury-price"
            >
              {formatLuxuryUsdPrice(activePrice)}
            </span>
          </div>

          <div
            className="inline-flex items-center gap-4 px-4 py-1.5 rounded-full border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#111A2E]"
            data-testid="pdp-qty-stepper"
          >
            <span className="text-xs font-semibold text-[#0A0F2C] dark:text-slate-200">
              {lang === 'ar' ? 'الكمية' : 'Quantity'}
            </span>
            <div className="inline-flex items-center gap-2.5">
              <button
                type="button"
                aria-label={lang === 'ar' ? 'إنقاص الكمية' : 'Decrease quantity'}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="w-7 h-7 rounded-full border border-[#E2E8F0] dark:border-slate-700 hover:border-[#0A0F2C] dark:hover:border-white text-[#0A0F2C] dark:text-white text-sm font-semibold flex items-center justify-center transition-colors cursor-pointer"
              >
                -
              </button>
              <span
                className="min-w-[1.25rem] text-center text-sm font-semibold text-[#0A0F2C] dark:text-white tabular-nums"
                data-testid="pdp-quantity-value"
              >
                {quantity}
              </span>
              <button
                type="button"
                aria-label={lang === 'ar' ? 'زيادة الكمية' : 'Increase quantity'}
                onClick={() =>
                  setQuantity((q) =>
                    activeStock > 0 ? Math.min(activeStock, q + 1) : q + 1
                  )
                }
                className="w-7 h-7 rounded-full border border-[#E2E8F0] dark:border-slate-700 hover:border-[#0A0F2C] dark:hover:border-white text-[#0A0F2C] dark:text-white text-sm font-semibold flex items-center justify-center transition-colors cursor-pointer"
              >
                +
              </button>
            </div>
          </div>

          <div
            className="text-xs sm:text-[13px] font-medium text-[#475569] dark:text-slate-400 tabular-nums"
            data-testid="pdp-subtotal-display"
          >
            {lang === 'ar' ? 'المجموع الفرعي:' : 'Subtotal:'}{' '}
            <span className="font-bold text-[#0A0F2C] dark:text-white">
              {formatLuxuryUsdPrice(subtotalAmount)}
            </span>
          </div>
        </div>

        {/* 5. Product Authenticity Badge (Green Checkmark Card) */}
        <div
          className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 flex items-start gap-3"
          data-testid="pdp-authenticity-badge"
        >
          <CheckCircle2 className="w-5 h-5 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-[#0A0F2C] dark:text-emerald-200">
              {lang === 'ar' ? 'أصالة المنتج مضمونة' : 'Product Authenticity'}
            </div>
            <p className="text-[11px] text-[#475569] dark:text-emerald-300/80 leading-snug m-0">
              {lang === 'ar'
                ? 'جهاز أصلي 100% مختوم من الوكيل المعتمد مع كفالة رسمية في لبنان.'
                : '100% Genuine & Factory Sealed — Backed by verified official warranty across Lebanon.'}
            </p>
          </div>
        </div>

        {/* Out of stock alert + Notify Me if 0 stock */}
        {isOutOfStock && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{lang === 'ar' ? 'نفذت الكمية مؤقتاً' : 'Temporarily Out of Stock'}</span>
            </div>
            <NotifyMeControl product={product} lang={lang} variant="panel" />
          </div>
        )}

        {/* 6. Large Solid Deep Navy ADD TO CART Button + Quick Order via WhatsApp + Secondary Utility Row */}
        <div className="space-y-3 pt-1">
          <button
            type="button"
            onClick={handleAddClick}
            disabled={isOutOfStock}
            data-testid="pdp-add-to-cart-btn"
            className={`w-full h-12 px-6 rounded-xl text-xs sm:text-sm font-bold uppercase tracking-[0.06em] flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              isOutOfStock
                ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                : justAdded
                ? 'bg-[#16A34A] text-white'
                : 'bg-[#0A0F2C] hover:bg-[#16204A] text-white dark:bg-white dark:text-[#0A0F2C] dark:hover:bg-slate-100'
            }`}
          >
            {justAdded ? (
              <>
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>{lang === 'ar' ? 'تمت الإضافة إلى السلة' : 'ADDED TO CART'}</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-4 h-4" />
                <span>{lang === 'ar' ? 'أضف إلى السلة' : 'ADD TO CART'}</span>
              </>
            )}
          </button>

          <a
            href={quickOrderWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid={
              mode === 'modal'
                ? 'quickview-quick-order-whatsapp-btn'
                : 'pdp-quick-order-whatsapp-btn'
            }
            aria-label={
              lang === 'ar'
                ? `طلب سريع عبر واتساب: ${rawTitle} بسعر ${formatLuxuryUsdPrice(activePrice)}`
                : `Quick Order via WhatsApp: ${rawTitle} for ${formatLuxuryUsdPrice(activePrice)}`
            }
            className="w-full h-12 px-6 rounded-xl border border-[#16A34A]/35 bg-[#ECFDF5] hover:bg-[#DCFCE7] text-[#14532D] dark:border-emerald-500/40 dark:bg-emerald-950/35 dark:hover:bg-emerald-950/60 dark:text-emerald-200 text-xs sm:text-sm font-bold tracking-[0.02em] flex items-center justify-center gap-2.5 transition-colors cursor-pointer group"
          >
            <WhatsApp3DIcon size={20} />
            <span>{lang === 'ar' ? 'طلب سريع عبر واتساب' : 'Quick Order via WhatsApp'}</span>
          </a>

          {/* Secondary Utility Row: Wishlist, Compare, Share */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onToggleWishlist}
                data-testid="pdp-wishlist-btn"
                aria-pressed={isFavorited}
                aria-label={
                  isFavorited
                    ? lang === 'ar'
                      ? 'إزالة من المفضلة'
                      : 'Remove from Wishlist'
                    : lang === 'ar'
                    ? 'إضافة للمفضلة'
                    : 'Add to Wishlist'
                }
                title={
                  isFavorited
                    ? lang === 'ar'
                      ? 'محفوظ في المفضلة'
                      : 'Saved to Wishlist'
                    : lang === 'ar'
                    ? 'أضف إلى المفضلة'
                    : 'Save to Wishlist'
                }
                className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                  isFavorited
                    ? 'border-rose-300 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 text-rose-500'
                    : 'border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#111A2E] hover:border-[#0A0F2C] text-[#0A0F2C] dark:text-slate-200'
                }`}
              >
                <Heart className={`w-4 h-4 ${isFavorited ? 'fill-current text-rose-500' : ''}`} />
              </button>

              <button
                type="button"
                onClick={onToggleCompare}
                aria-pressed={isCompared}
                aria-label={lang === 'ar' ? 'مقارنة المنتج' : 'Compare product'}
                title={lang === 'ar' ? 'مقارنة' : 'Compare'}
                className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                  isCompared
                    ? 'border-[#0070F3] bg-[#EAF3FF] dark:bg-blue-950/40 text-[#0070F3]'
                    : 'border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#111A2E] hover:border-[#0A0F2C] text-[#64748B] hover:text-[#0A0F2C] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Scale className="w-4 h-4" />
              </button>

              {onShare && (
                <button
                  type="button"
                  onClick={() =>
                    onShare({
                      activeHeroImageUrl,
                      selectedColor,
                      selectedVariant,
                      activePrice,
                      activeCapacityLabel: activeCapacityOption?.label,
                      preloadedImageFile: preparedShareFileRef.current,
                    })
                  }
                  disabled={shareStatus === 'sharing'}
                  data-testid={mode === 'modal' ? 'quickview-share-btn' : 'pdp-share-btn'}
                  aria-label={
                    shareStatus === 'shared'
                      ? lang === 'ar'
                        ? 'تمت مشاركة المنتج'
                        : 'Product shared'
                      : shareCopied || shareStatus === 'copied'
                      ? lang === 'ar'
                        ? 'تم نسخ رابط المنتج'
                        : 'Product link copied'
                      : lang === 'ar'
                      ? 'مشاركة المنتج'
                      : 'Share product'
                  }
                  title={
                    shareStatus === 'shared'
                      ? lang === 'ar'
                        ? 'تمت المشاركة'
                        : 'Shared'
                      : shareCopied || shareStatus === 'copied'
                      ? lang === 'ar'
                        ? 'تم النسخ'
                        : 'Link Copied'
                      : lang === 'ar'
                      ? 'مشاركة عبر التطبيقات'
                      : 'Share via social apps'
                  }
                  className={`h-11 px-4 rounded-full border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
                    shareStatus === 'shared' || shareCopied || shareStatus === 'copied'
                      ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-800 text-[#16A34A] dark:text-emerald-300'
                      : 'border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#111A2E] hover:border-[#0A0F2C] text-[#0A0F2C] dark:text-slate-200'
                  }`}
                >
                  {shareStatus === 'shared' || shareCopied || shareStatus === 'copied' ? (
                    <Check className="w-4 h-4 text-[#16A34A] dark:text-emerald-300 shrink-0" />
                  ) : (
                    <Share2 className="w-4 h-4 shrink-0" />
                  )}
                  <span className="whitespace-nowrap">
                    {shareStatus === 'shared'
                      ? lang === 'ar'
                        ? 'تمت المشاركة'
                        : 'Shared'
                      : shareCopied || shareStatus === 'copied'
                      ? lang === 'ar'
                        ? 'تم النسخ'
                        : 'Link Copied'
                      : lang === 'ar'
                      ? 'مشاركة'
                      : 'Share'}
                  </span>
                </button>
              )}
            </div>

            {onOpenFullPage && (
              <button
                type="button"
                onClick={onOpenFullPage}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A0F2C] dark:text-slate-200 hover:underline cursor-pointer"
              >
                <span>{lang === 'ar' ? 'عرض التفاصيل الكاملة' : 'Full Product Details'}</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="pt-1">
            <PriceDropAlertControl
              product={product}
              activePrice={activePrice}
              selectedVariantId={selectedVariant?.id}
              selectedColor={selectedColor}
              selectedCapacityLabel={activeCapacityOption?.label}
              variantName={selectedVariant?.name}
              activeSku={activeSku}
              activeImageUrl={activeHeroImageUrl}
              lang={lang}
              source={mode === 'modal' ? 'quick_view' : 'product_page'}
              variant={mode === 'modal' ? 'compact' : 'card'}
              storeWhatsapp={whatsappNumber}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
