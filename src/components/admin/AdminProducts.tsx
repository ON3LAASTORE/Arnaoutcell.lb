import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useShop } from '../../context/ShopContext';
import { useAdmin } from '../../context/AdminContext';
import { Product, ProductAttachment, ProductMediaFile, ProductSpec } from '../../types';
import {
  saveProductAsync,
  deleteProductAsync,
  uploadProductAttachmentFile,
  uploadProductImageFile,
} from '../../services/storageService';
import {
  getAdminApiHeaders,
  getAdminApiToken,
  restoreAdminApiSession,
} from '../../services/authService';
import { getApiFetchCredentials, resolveApiUrl } from '../../utils/apiUrlHelpers';
import { maybeTriggerRestockNotifications } from '../../services/stockNotificationService';
import { buildAdminProductRecord, sanitizeProductId } from '../../utils/adminProductFormHelpers';
import {
  mapUploadedImageUrlToProductImages,
  shouldFallbackToStoreServerUpload,
} from '../../utils/firebaseStorageUploadHelpers';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  X,
  Share2,
  RotateCcw,
  Palette,
  ImagePlus,
  Images,
  HardDrive,
  AlertCircle,
  Loader2,
  ImageOff,
  Star,
  ChevronLeft,
  ChevronRight,
  Check,
  FileText,
  Upload,
  ArrowUp,
  ArrowDown,
  ExternalLink,
  RefreshCw,
  Server,
  Link2,
} from 'lucide-react';
import { LazyImage } from '../LazyImage';
import ProductImageUploader from './ProductImageUploader';
import RecentFirebaseGallery from './RecentFirebaseGallery';
import { DEFAULT_FULL_RES_FALLBACK_IMAGE, resolveFullResolutionImageUrl } from '../../utils/imageResolutionHelpers';
import {
  collectRemovedMediaTargets,
  extractAllProductMediaTargets,
  extractStoragePathFromFirebaseUrl,
  isFirebaseStorageUrl,
  MediaCleanupTarget,
  moveGalleryImage,
  removeGalleryImageAt,
  setPrimaryGalleryImage,
  syncMediaFilesWithGalleryAndColors,
} from '../../utils/productMediaHelpers';
import {
  cleanupProductMediaTargets,
  rollbackUploadedMediaOnWriteFailure,
} from '../../services/productMediaService';
import {
  createUploadCancellationRegistry,
  resolveSafeWebStorage,
  stagePendingStorageUploads,
} from '../../utils/storageCleanupHelpers';
import {
  collectRecentFirebaseImages,
  persistRecentFirebaseImages,
  readRecentFirebaseImages,
  RecentFirebaseImageItem,
  recordRecentFirebaseImage,
  removeRecentFirebaseImage,
} from '../../utils/recentFirebaseImagesHelpers';
import {
  isFirebaseStorageBucketAvailable,
  listProductFirebaseImages,
  PRODUCT_ATTACHMENT_MAX_SIZE,
  uploadProductAttachmentToFirebaseStorage,
  uploadProductImageToFirebaseStorage,
  validateAttachmentFile,
} from '../../services/firebaseStorageService';
import {
  buildCapacityVariantConfigs,
  buildColorVariantConfigs,
  CapacityVariantConfig,
  ColorVariantConfig,
  extractStructuredProductVariantsAndColors,
} from '../../utils/colorVariantHelpers';
import {
  formatFileSize,
  PRODUCT_UPLOAD_MAX_IMAGE_SIZE,
  validateImageFile,
} from '../../utils/imageUploadHelpers';
import { compressAndResizeProductImage } from '../../utils/imageCompression';
import {
  GALLERY_IMAGE_MAX_DIMENSION,
  GALLERY_IMAGE_TARGET_MAX_BYTES,
  formatCompressionSummary,
} from '../../utils/imageCompressionHelpers';
import {
  extractMediaDisplayName,
  isMediaLibraryImageItem,
  mergeMediaLibraryItems,
  UploadedMediaLibraryItem,
  upsertMediaLibraryItem,
} from '../../utils/catalogMediaLibraryHelpers';
import { ConfirmDialog } from '../ConfirmDialog';
import { BulkAttachMediaModal } from './BulkAttachMediaModal';

interface AdminProductsProps {
  onShareProduct?: (productId: string) => void;
}

export const AdminProducts: React.FC<AdminProductsProps> = ({ onShareProduct }) => {
  const { lang, products, categories, brands, refreshData } = useShop();
  const { selectableBrands, requirePermission } = useAdmin();

  // Unified list of selectable brand names guaranteeing all required brands are present
  const allSelectableBrandNames = Array.from(
    new Set([
      ...selectableBrands,
      ...(brands || []).map((b) => b?.name).filter((n): n is string => Boolean(n)),
    ])
  );

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedBrand, setSelectedBrand] = useState('all');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const editingProductRef = useRef<Product | null>(null);
  editingProductRef.current = editingProduct;
  const [draftProductId, setDraftProductId] = useState<string>(() =>
    sanitizeProductId(`prod-${Date.now()}`)
  );
  const draftProductIdRef = useRef<string>(draftProductId);
  draftProductIdRef.current = draftProductId;
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const modalErrorRef = useRef<HTMLDivElement>(null);
  const modalScrollRef = useRef<HTMLDivElement>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const uploadRegistryRef = useRef(createUploadCancellationRegistry());
  const galleryCancelUnregisterRef = useRef<(() => void) | null>(null);
  const saveAbortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);
  const isModalOpenRef = useRef(isModalOpen);
  isModalOpenRef.current = isModalOpen;
  const [modalCancelTrigger, setModalCancelTrigger] = useState(0);

  useEffect(() => {
    isMountedRef.current = true;
    const handlePageHide = () => {
      const staged = sessionUploadedTargetsRef.current;
      if (staged.length > 0) {
        stagePendingStorageUploads(staged, {
          productId: editingProductRef.current?.id || draftProductIdRef.current,
          reason: 'canceled',
          lastError: 'Browser tab closed or navigated away before product save completed.',
        });
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', handlePageHide);
    }

    return () => {
      isMountedRef.current = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handlePageHide);
      }
      uploadRegistryRef.current.cancelAllActiveUploads();
      saveAbortControllerRef.current?.abort();
      saveAbortControllerRef.current = null;
      const orphaned = sessionUploadedTargetsRef.current;
      sessionUploadedTargetsRef.current = [];
      if (orphaned.length > 0) {
        void rollbackUploadedMediaOnWriteFailure({
          targets: orphaned,
          productId: editingProductRef.current?.id || draftProductIdRef.current,
          reason: 'canceled',
        });
      }
      if (feedbackTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (modalError) {
      if (modalScrollRef.current) {
        modalScrollRef.current.scrollTop = 0;
      }
      if (modalErrorRef.current) {
        modalErrorRef.current.scrollIntoView({ behavior: 'auto', block: 'nearest' });
      }
    }
  }, [modalError]);

  // Form State
  const [formName, setFormName] = useState('');
  const [formNameAr, setFormNameAr] = useState('');
  const [formBrand, setFormBrand] = useState('Apple');
  const [formCategory, setFormCategory] = useState('Phones');
  const [formSubcategory, setFormSubcategory] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formBarcode, setFormBarcode] = useState('');
  const [formOriginalPrice, setFormOriginalPrice] = useState(0);
  const [formPrice, setFormPrice] = useState(0);
  const [formStock, setFormStock] = useState(10);
  const [formLowStockThreshold, setFormLowStockThreshold] = useState(3);
  const [formImages, setFormImages] = useState<string[]>([]);
  const formImagesRef = useRef<string[]>([]);
  formImagesRef.current = formImages;
  const [formMediaFiles, setFormMediaFiles] = useState<ProductMediaFile[]>([]);
  const formMediaFilesRef = useRef<ProductMediaFile[]>([]);
  formMediaFilesRef.current = formMediaFiles;
  const [formAttachments, setFormAttachments] = useState<ProductAttachment[]>([]);
  const formAttachmentsRef = useRef<ProductAttachment[]>([]);
  formAttachmentsRef.current = formAttachments;
  const sessionUploadedTargetsRef = useRef<MediaCleanupTarget[]>([]);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [attachmentUploadProgress, setAttachmentUploadProgress] = useState<{
    fileName: string;
    percent: number;
    currentIndex: number;
    totalFiles: number;
  } | null>(null);
  const [attachmentUploadError, setAttachmentUploadError] = useState<string | null>(null);
  const [attachmentUploadFailures, setAttachmentUploadFailures] = useState<
    Array<{ file: File; fileName: string; message: string }>
  >([]);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const [photoActionNotice, setPhotoActionNotice] = useState<string | null>(null);
  const [formVideoUrl, setFormVideoUrl] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formDescAr, setFormDescAr] = useState('');
  const [formWarrantyMonths, setFormWarrantyMonths] = useState(12);
  const [formColorVariants, setFormColorVariants] = useState<ColorVariantConfig[]>([]);
  const [formCapacityVariants, setFormCapacityVariants] = useState<CapacityVariantConfig[]>([]);
  const [newColorInput, setNewColorInput] = useState('');
  const [newCapacityInput, setNewCapacityInput] = useState('');
  const [colorUploadError, setColorUploadError] = useState<string | null>(null);
  const [colorUploadProgress, setColorUploadProgress] = useState<{
    index: number;
    percent: number;
  } | null>(null);
  const [formSpecs, setFormSpecs] = useState<ProductSpec[]>([]);
  const [specLabel, setSpecLabel] = useState('');
  const [specValue, setSpecValue] = useState('');
  const [formIsOffer, setFormIsOffer] = useState(false);
  const [formIsFeatured, setFormIsFeatured] = useState(false);
  const [formIsNewArrival, setFormIsNewArrival] = useState(true);
  const [formIsBestSeller, setFormIsBestSeller] = useState(false);
  const [formIsPublished, setFormIsPublished] = useState(true);
  const [serverMediaFiles, setServerMediaFiles] = useState<UploadedMediaLibraryItem[]>([]);
  const [bulkAttachMediaItem, setBulkAttachMediaItem] = useState<UploadedMediaLibraryItem | null>(
    null
  );
  const [isLoadingServerMedia, setIsLoadingServerMedia] = useState(false);
  const [serverMediaError, setServerMediaError] = useState<string | null>(null);
  const [isMediaLibraryOpen, setIsMediaLibraryOpen] = useState(false);
  const [activeColorMediaPickerIdx, setActiveColorMediaPickerIdx] = useState<number | null>(null);
  const sessionUploadedMediaRef = useRef<UploadedMediaLibraryItem[]>([]);
  const [recentFirebaseUploads, setRecentFirebaseUploads] = useState<RecentFirebaseImageItem[]>(() =>
    readRecentFirebaseImages(resolveSafeWebStorage())
  );
  const [isSyncingRecentFirebase, setIsSyncingRecentFirebase] = useState(false);
  const [recentFirebaseSyncError, setRecentFirebaseSyncError] = useState<string | null>(null);
  const [recentFirebaseSyncErrorDetails, setRecentFirebaseSyncErrorDetails] = useState<
    string | null
  >(null);

  const recentFirebaseGalleryItems = useMemo(
    () => collectRecentFirebaseImages(products || [], recentFirebaseUploads),
    [products, recentFirebaseUploads]
  );

  const colorSelectableMediaFiles = serverMediaFiles.filter(isMediaLibraryImageItem);

  const registerUploadedMediaInLibrary = (item: UploadedMediaLibraryItem) => {
    const cleanUrl = (item.url || '').trim();
    if (!cleanUrl || cleanUrl.toLowerCase().startsWith('data:')) return;
    const normalized: UploadedMediaLibraryItem = {
      ...item,
      url: cleanUrl,
      uploadedAtMs:
        Number.isFinite(item.uploadedAtMs) && item.uploadedAtMs > 0
          ? item.uploadedAtMs
          : Date.now(),
      kind: item.kind ?? (isMediaLibraryImageItem(item) ? 'image' : 'file'),
    };
    sessionUploadedMediaRef.current = upsertMediaLibraryItem(
      sessionUploadedMediaRef.current,
      normalized
    );
    setServerMediaFiles((prev) => upsertMediaLibraryItem(prev, normalized));

    if (
      normalized.kind === 'image' &&
      (normalized.source === 'firebase' || isFirebaseStorageUrl(cleanUrl))
    ) {
      const targetProduct = editingProductRef.current;
      const productId = targetProduct?.id || draftProductIdRef.current;
      setRecentFirebaseUploads((prev) => {
        const next = recordRecentFirebaseImage(prev, {
          url: cleanUrl,
          storagePath: normalized.storagePath || extractStoragePathFromFirebaseUrl(cleanUrl),
          fileName: normalized.displayName || normalized.fileName,
          productId,
          productName: targetProduct?.name || undefined,
          sizeBytes: normalized.sizeBytes > 0 ? normalized.sizeBytes : undefined,
          contentType: normalized.mimeType,
          uploadedAt: new Date(normalized.uploadedAtMs).toISOString(),
        });
        persistRecentFirebaseImages(resolveSafeWebStorage(), next);
        return next;
      });
    }
  };

  const activeProductId = editingProduct?.id || draftProductId;
  const isUploadingAny = isUploadingImage || isUploadingAttachment;

  const handleAttachRecentFirebaseImage = (
    item: RecentFirebaseImageItem,
    options?: { setAsPrimary?: boolean }
  ) => {
    const currentEditing = editingProductRef.current;
    const nextDraftImages = mapUploadedImageUrlToProductImages(formImagesRef.current, item.url, {
      setAsPrimary: options?.setAsPrimary,
      isNewDraft: !currentEditing,
    });
    formImagesRef.current = nextDraftImages;
    setFormImages(nextDraftImages);

    const mediaEntry: ProductMediaFile = {
      id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      url: item.url,
      storagePath: item.storagePath || extractStoragePathFromFirebaseUrl(item.url),
      fileName: item.fileName || 'firebase-image.jpg',
      ...(item.contentType ? { contentType: item.contentType } : {}),
      ...(typeof item.sizeBytes === 'number' ? { sizeBytes: item.sizeBytes } : {}),
      role: options?.setAsPrimary || nextDraftImages[0] === item.url ? 'main' : 'gallery',
      order: Math.max(0, nextDraftImages.indexOf(item.url)),
      uploadedAt: item.uploadedAt || new Date().toISOString(),
      source: 'firebase',
    };
    syncGalleryMediaState(nextDraftImages, undefined, mediaEntry);
    setPhotoActionNotice(
      options?.setAsPrimary
        ? lang === 'ar'
          ? `تم تعيين "${item.fileName}" كصورة رئيسية للمنتج. اضغط حفظ المنتج لتثبيت التغيير.`
          : `Set "${item.fileName}" as primary photo. Click Save Product to persist.`
        : lang === 'ar'
        ? `تم إرفاق "${item.fileName}" بمعرض المنتج. اضغط حفظ المنتج لتثبيت التغيير.`
        : `Attached "${item.fileName}" to product gallery. Click Save Product to persist.`
    );
  };

  const handleSyncProductFirebaseFolder = async () => {
    if (!activeProductId || isSyncingRecentFirebase) return;
    setIsSyncingRecentFirebase(true);
    setRecentFirebaseSyncError(null);
    setRecentFirebaseSyncErrorDetails(null);
    try {
      const result = await listProductFirebaseImages(activeProductId);
      if (result.error) {
        setRecentFirebaseSyncError(result.error);
        setRecentFirebaseSyncErrorDetails(result.errorDetails || null);
        // Preserve all existing thumbnails in state and localStorage on sync error
        return;
      }
      if (result.items.length > 0) {
        const productName = editingProductRef.current?.name || undefined;
        setRecentFirebaseUploads((prev) => {
          let next = prev;
          for (let i = result.items.length - 1; i >= 0; i -= 1) {
            const entry = result.items[i];
            next = recordRecentFirebaseImage(next, {
              ...entry,
              productName,
            });
          }
          persistRecentFirebaseImages(resolveSafeWebStorage(), next);
          return next;
        });
      }
    } finally {
      setIsSyncingRecentFirebase(false);
    }
  };

  const recordSessionUploadedTarget = (target: MediaCleanupTarget) => {
    const cleanPath = typeof target.storagePath === 'string' ? target.storagePath.trim() : '';
    const cleanUrl = typeof target.url === 'string' ? target.url.trim() : '';
    if (!cleanPath && !(cleanUrl && isFirebaseStorageUrl(cleanUrl))) return;
    const entryTarget: MediaCleanupTarget = {
      url: cleanUrl || undefined,
      storagePath: cleanPath || undefined,
    };
    const exists = sessionUploadedTargetsRef.current.some(
      (entry) =>
        (cleanPath && entry.storagePath === cleanPath) || (cleanUrl && entry.url === cleanUrl)
    );
    if (!exists) {
      sessionUploadedTargetsRef.current = [...sessionUploadedTargetsRef.current, entryTarget];
    }
    stagePendingStorageUploads([entryTarget], {
      productId: editingProductRef.current?.id || draftProductIdRef.current,
      reason: 'staged',
    });
  };

  const syncGalleryMediaState = (
    nextImages: string[],
    nextColorVariants?: ColorVariantConfig[],
    additionalMedia?: ProductMediaFile
  ) => {
    const colorMap: Record<string, string> = {};
    for (const row of nextColorVariants ?? formColorVariants) {
      if (row.color.trim() && row.image?.trim()) {
        colorMap[row.color.trim()] = row.image.trim();
      }
    }
    const candidateMedia = [
      ...formMediaFilesRef.current,
      ...(additionalMedia ? [additionalMedia] : []),
    ];
    const synced = syncMediaFilesWithGalleryAndColors({
      existingMediaFiles: candidateMedia,
      images: nextImages,
      colorImages: colorMap,
    });
    formMediaFilesRef.current = synced;
    setFormMediaFiles(synced);
  };

  const loadServerMediaLibrary = async (options?: { isRetry?: boolean }) => {
    setIsLoadingServerMedia(true);
    setServerMediaError(null);
    try {
      if (!getAdminApiToken()) {
        await restoreAdminApiSession();
      }
      const mediaUrl = resolveApiUrl('/api/catalog/media');
      const res = await fetch(mediaUrl, {
        method: 'GET',
        headers: getAdminApiHeaders(),
        credentials: getApiFetchCredentials(mediaUrl),
        cache: 'no-store',
      });
      if (res.status === 401 && !options?.isRetry) {
        const refreshed = await restoreAdminApiSession();
        if (refreshed.authenticated) {
          await loadServerMediaLibrary({ isRetry: true });
          return;
        }
      }
      if (!res.ok) {
        let errorText =
          lang === 'ar'
            ? 'تعذر تحميل مكتبة الصور والملفات المرفوعة.'
            : 'Failed to load uploaded media library.';
        try {
          const errBody = (await res.json()) as { error?: string };
          if (typeof errBody?.error === 'string' && errBody.error.trim()) {
            errorText = errBody.error.trim();
          }
        } catch {
          // Use fallback message
        }
        if (isMountedRef.current) {
          setServerMediaError(errorText);
        }
        return;
      }
      const data = (await res.json()) as {
        success?: boolean;
        files?: UploadedMediaLibraryItem[];
      };
      if (data?.success && Array.isArray(data.files) && isMountedRef.current) {
        setServerMediaError(null);
        setServerMediaFiles(mergeMediaLibraryItems(data.files, sessionUploadedMediaRef.current));
      }
    } catch {
      if (isMountedRef.current) {
        setServerMediaError(
          lang === 'ar'
            ? 'تعذر الاتصال بالخادم لتحميل مكتبة الملفات المرفوعة.'
            : 'Could not reach the server to load uploaded media.'
        );
      }
    } finally {
      if (isMountedRef.current) {
        setIsLoadingServerMedia(false);
      }
    }
  };

  useEffect(() => {
    if (!isModalOpen) {
      setIsMediaLibraryOpen(false);
      setActiveColorMediaPickerIdx(null);
      setServerMediaError(null);
      return;
    }
    void loadServerMediaLibrary();
  }, [isModalOpen]);

  const handleCloseModal = () => {
    if (isSavingRef.current || isSaving) return;
    uploadRegistryRef.current.cancelAllActiveUploads();
    setModalCancelTrigger((prev) => prev + 1);
    const orphanedTargets = sessionUploadedTargetsRef.current;
    sessionUploadedTargetsRef.current = [];
    if (orphanedTargets.length > 0) {
      void rollbackUploadedMediaOnWriteFailure({
        targets: orphanedTargets,
        productId: activeProductId,
        reason: 'canceled',
      }).then((cleanupRes) => {
        if (cleanupRes.failedPaths.length > 0) {
          console.warn('Cancel modal Storage cleanup warnings:', cleanupRes.failedPaths);
        }
      });
    }
    setIsModalOpen(false);
    setModalError(null);
    setAttachmentUploadError(null);
    setAttachmentUploadFailures([]);
    setAttachmentUploadProgress(null);
  };

  useEffect(() => {
    if (!isModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        handleCloseModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen, isSaving]);

  const openAddModal = () => {
    if (
      !requirePermission(['full_stock', 'manage_products'], {
        actionEn: 'Add new catalog product',
        actionAr: 'إضافة منتج جديد للكتالوج',
      })
    ) {
      return;
    }
    const nextDraftId = sanitizeProductId(
      `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    );
    setDraftProductId(nextDraftId);
    uploadRegistryRef.current.cancelAllActiveUploads();
    sessionUploadedTargetsRef.current = [];
    setEditingProduct(null);
    setFormName('');
    setFormNameAr('');
    setFormBrand(brands[0]?.name || 'Apple');
    setFormCategory(categories[0]?.name || 'Phones');
    setFormSubcategory('');
    setFormSku(`OAA-${Math.floor(1000 + Math.random() * 9000)}`);
    setFormBarcode('');
    setFormOriginalPrice(100);
    setFormPrice(89);
    setFormStock(15);
    setFormLowStockThreshold(3);
    setFormImages([DEFAULT_FULL_RES_FALLBACK_IMAGE]);
    formImagesRef.current = [DEFAULT_FULL_RES_FALLBACK_IMAGE];
    const initialDraftMedia = syncMediaFilesWithGalleryAndColors({
      images: [DEFAULT_FULL_RES_FALLBACK_IMAGE],
    });
    setFormMediaFiles(initialDraftMedia);
    formMediaFilesRef.current = initialDraftMedia;
    setFormAttachments([]);
    formAttachmentsRef.current = [];
    setAttachmentUploadError(null);
    setAttachmentUploadFailures([]);
    setAttachmentUploadProgress(null);
    setNewImageUrl('');
    setPhotoActionNotice(null);
    setFormVideoUrl('');
    setFormDesc('');
    setFormDescAr('');
    setFormWarrantyMonths(12);
    setFormColorVariants([
      { id: 'color-black', color: 'Black', hex: '#111827', priceAdjustment: 0 },
      { id: 'color-silver', color: 'Silver', hex: '#CBD5E1', priceAdjustment: 0 },
    ]);
    setFormCapacityVariants([]);
    setNewColorInput('');
    setNewCapacityInput('');
    setColorUploadError(null);
    setFormSpecs([
      { label: 'Storage', value: '128GB' },
      { label: 'RAM', value: '8GB' },
      { label: 'Warranty', value: '12 Months Store Warranty' },
    ]);
    setFormIsOffer(false);
    setFormIsFeatured(true);
    setFormIsNewArrival(true);
    setFormIsBestSeller(false);
    setFormIsPublished(true);
    setModalError(null);
    setIsSaving(false);
    isSavingRef.current = false;
    setIsModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    if (
      !requirePermission(['full_stock', 'manage_products'], {
        actionEn: `Edit product "${p.name}"`,
        actionAr: `تعديل المنتج "${p.nameAr || p.name}"`,
      })
    ) {
      return;
    }
    uploadRegistryRef.current.cancelAllActiveUploads();
    sessionUploadedTargetsRef.current = [];
    setEditingProduct(p);
    setFormName(p.name || '');
    setFormNameAr(p.nameAr || '');
    setFormBrand(p.brand || 'Apple');
    setFormCategory(p.category || 'Phones');
    setFormSubcategory(p.subcategory || '');
    setFormSku(p.sku || p.id);
    setFormBarcode(p.barcode || '');
    const safePrice = Number.isFinite(Number(p.price)) ? Number(p.price) : 0;
    const safeOrig = Number.isFinite(Number(p.originalPrice)) ? Number(p.originalPrice) : safePrice;
    const safeStock = Number.isFinite(Number(p.stock)) ? Number(p.stock) : 0;
    const safeWarranty = Number.isFinite(Number(p.warrantyMonths)) ? Number(p.warrantyMonths) : 12;
    setFormOriginalPrice(safeOrig);
    setFormPrice(safePrice);
    setFormStock(safeStock);
    setFormLowStockThreshold(Number.isFinite(Number(p.lowStockThreshold)) ? Number(p.lowStockThreshold) : 3);
    const initialImages = Array.isArray(p.images) ? p.images : [];
    setFormImages(initialImages);
    formImagesRef.current = initialImages;
    const syncedInitialMedia = syncMediaFilesWithGalleryAndColors({
      existingMediaFiles: p.mediaFiles,
      images: initialImages,
      colorImages: p.colorImages || {},
    });
    setFormMediaFiles(syncedInitialMedia);
    formMediaFilesRef.current = syncedInitialMedia;
    const sortedAttachments = Array.isArray(p.attachments)
      ? [...p.attachments].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      : [];
    setFormAttachments(sortedAttachments);
    formAttachmentsRef.current = sortedAttachments;
    setAttachmentUploadError(null);
    setAttachmentUploadFailures([]);
    setAttachmentUploadProgress(null);
    setNewImageUrl('');
    setPhotoActionNotice(null);
    setFormVideoUrl(p.videoUrl || '');
    setFormDesc(p.description || '');
    setFormDescAr(p.descriptionAr || '');
    setFormWarrantyMonths(safeWarranty);
    setFormColorVariants(buildColorVariantConfigs(p));
    setFormCapacityVariants(buildCapacityVariantConfigs(p));
    setNewColorInput('');
    setNewCapacityInput('');
    setColorUploadError(null);
    setFormSpecs(Array.isArray(p.specifications) ? p.specifications : []);
    setFormIsOffer(Boolean(p.isSpecialOffer));
    setFormIsFeatured(Boolean(p.isFeatured));
    setFormIsNewArrival(Boolean(p.isNewArrival));
    setFormIsBestSeller(Boolean(p.isBestSeller));
    setFormIsPublished(p.isPublished !== false);
    setModalError(null);
    setIsSaving(false);
    isSavingRef.current = false;
    setIsModalOpen(true);
  };

  const appendOrReplacePlaceholderImage = (prev: string[], url: string): string[] => {
    const withoutUntouchedFallback =
      !editingProduct && prev.length === 1 && prev[0] === DEFAULT_FULL_RES_FALLBACK_IMAGE
        ? []
        : prev;
    return withoutUntouchedFallback.includes(url)
      ? withoutUntouchedFallback
      : [...withoutUntouchedFallback, url];
  };

  const handleAddImageUrl = () => {
    const trimmed = newImageUrl.trim();
    if (!trimmed) return;
    const resolved = resolveFullResolutionImageUrl(trimmed);
    if (!resolved) {
      setPhotoActionNotice(
        lang === 'ar'
          ? 'روابط الصور الخارجية غير مسموحة. ارفع صورة من جهازك أو استخدم مسار /images/... أو /api/catalog/media/...'
          : 'External image URLs are disabled. Upload a file or enter a local /images/... path.'
      );
      return;
    }
    const next = appendOrReplacePlaceholderImage(formImagesRef.current, resolved);
    formImagesRef.current = next;
    setFormImages(next);
    syncGalleryMediaState(next);
    setNewImageUrl('');
    setPhotoActionNotice(null);
  };

  const handleRemoveImage = (index: number) => {
    const next = removeGalleryImageAt(formImagesRef.current, index);
    formImagesRef.current = next;
    setFormImages(next);
    syncGalleryMediaState(next);
    if (index === 0 && next.length > 0) {
      setPhotoActionNotice(
        lang === 'ar'
          ? 'تمت إزالة الصورة الرئيسية وترقية الصورة التالية تلقائياً. اضغط حفظ لتثبيت التغيير.'
          : 'Primary photo removed — next photo promoted automatically. Click Save to persist.'
      );
    } else if (next.length === 0) {
      setPhotoActionNotice(
        lang === 'ar'
          ? 'تمت إزالة كافة الصور. اضغط حفظ لتخزين المنتج بدون صور.'
          : 'All photos removed. Click Save to store product with no photos.'
      );
    } else {
      setPhotoActionNotice(
        lang === 'ar'
          ? 'تمت إزالة الصورة من المعرض. اضغط حفظ لتأكيد التغييرات.'
          : 'Photo removed from gallery. Click Save to persist changes.'
      );
    }
  };

  const handleSetPrimaryImage = (index: number) => {
    const next = setPrimaryGalleryImage(formImagesRef.current, index);
    formImagesRef.current = next;
    setFormImages(next);
    syncGalleryMediaState(next);
    setPhotoActionNotice(
      lang === 'ar'
        ? 'تم تعيين الصورة كصورة رئيسية للمنتج. اضغط حفظ لتثبيت الترتيب.'
        : 'Updated primary storefront photo. Click Save to persist.'
    );
  };

  const handleMoveImage = (fromIndex: number, toIndex: number) => {
    const next = moveGalleryImage(formImagesRef.current, fromIndex, toIndex);
    formImagesRef.current = next;
    setFormImages(next);
    syncGalleryMediaState(next);
    setPhotoActionNotice(null);
  };

  const handleClearAllImages = () => {
    formImagesRef.current = [];
    setFormImages([]);
    syncGalleryMediaState([]);
    setPhotoActionNotice(
      lang === 'ar'
        ? 'تمت إزالة جميع صور المعرض. اضغط حفظ لتخزين المنتج بدون صور.'
        : 'All gallery photos cleared. Click Save to persist empty gallery.'
    );
  };

  const handleAddColor = (presetColor?: string) => {
    const candidate = (presetColor ?? newColorInput).trim();
    if (!candidate) {
      // Allow creating a blank editable color row when clicking "+ Add Color" with empty input
      if (!presetColor) {
        setFormColorVariants((prev) => [
          ...prev,
          {
            id: `color-${Date.now()}-${prev.length + 1}`,
            color: '',
            priceAdjustment: 0,
          },
        ]);
      }
      return;
    }
    const exists = formColorVariants.some(
      (row) => row.color.trim().toLowerCase() === candidate.toLowerCase()
    );
    if (!exists) {
      const slug = candidate.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `${Date.now()}`;
      setFormColorVariants((prev) => {
        const usedIds = new Set(prev.map((row) => row.id).filter(Boolean));
        let nextId = `color-${slug}`;
        let suffix = 2;
        while (usedIds.has(nextId)) {
          nextId = `color-${slug}-${suffix}`;
          suffix += 1;
        }
        return [
          ...prev,
          { id: nextId, color: candidate, priceAdjustment: 0 },
        ];
      });
    }
    if (!presetColor) {
      setNewColorInput('');
    }
    setColorUploadError(null);
  };

  const handleUpdateColorVariant = (index: number, patch: Partial<ColorVariantConfig>) => {
    setFormColorVariants((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  };

  const handleToggleColorCapacity = (colorIdx: number, capId: string) => {
    setFormColorVariants((prev) =>
      prev.map((row, idx) => {
        if (idx !== colorIdx) return row;
        const allCapIds = formCapacityVariants.map((c) => c.id);
        const currentSelected =
          row.availableCapacities && row.availableCapacities.length > 0
            ? row.availableCapacities
            : allCapIds;
        const exists = currentSelected.includes(capId);
        const nextSelected = exists
          ? currentSelected.filter((id) => id !== capId)
          : [...currentSelected, capId];
        // If empty or all caps selected, omit restriction (defaults to all)
        return {
          ...row,
          availableCapacities:
            nextSelected.length === 0 || nextSelected.length >= allCapIds.length
              ? undefined
              : nextSelected,
        };
      })
    );
  };

  const handleAddCapacity = (presetCap?: string) => {
    const candidate = (presetCap ?? newCapacityInput).trim();
    const label = candidate || `Option ${formCapacityVariants.length + 1}`;
    const exists = formCapacityVariants.some(
      (c) => c.name.trim().toLowerCase() === label.toLowerCase()
    );
    if (exists && presetCap) return;
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `${Date.now()}`;
    setFormCapacityVariants((prev) => [
      ...prev,
      {
        id: `var-cap-${slug}-${prev.length + 1}`,
        name: label,
        price: Number(formPrice) || 0,
        stock: Number(formStock) || 0,
        sku: formSku.trim() ? `${formSku.trim()}-${slug.toUpperCase()}` : '',
      },
    ]);
    if (!presetCap) setNewCapacityInput('');
  };

  const handleUpdateCapacity = (index: number, patch: Partial<CapacityVariantConfig>) => {
    setFormCapacityVariants((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  };

  const handleRemoveCapacity = (index: number) => {
    const removed = formCapacityVariants[index];
    setFormCapacityVariants((prev) => prev.filter((_, idx) => idx !== index));
    if (removed) {
      setFormColorVariants((prev) =>
        prev.map((cRow) => ({
          ...cRow,
          availableCapacities: cRow.availableCapacities?.filter((id) => id !== removed.id),
        }))
      );
    }
  };

  const handleColorFileUpload = async (
    index: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateImageFile(file, PRODUCT_UPLOAD_MAX_IMAGE_SIZE);
    if (!validation.valid) {
      setColorUploadError(validation.error || 'Invalid image file.');
      return;
    }

    const sessionToken = uploadRegistryRef.current.getGeneration();
    const cancelHolder: { fn: (() => void) | null } = { fn: null };
    setColorUploadError(null);
    setColorUploadProgress({ index, percent: 0 });
    setIsUploadingImage(true);
    try {
      const targetColor = formColorVariants[index]?.color?.trim() || `Color ${index + 1}`;
      const prepared = await compressAndResizeProductImage(file, {
        maxDimension: GALLERY_IMAGE_MAX_DIMENSION,
        targetMaxBytes: GALLERY_IMAGE_TARGET_MAX_BYTES,
      });
      const uploadFile = prepared.file;
      const compressionNote = formatCompressionSummary(prepared, lang === 'ar' ? 'ar' : 'en');
      let uploadedUrl = '';
      let uploadedPath = '';
      let uploadedBucket = '';
      let uploadedSource: 'firebase' | 'server' | 'base64' = 'firebase';

      const uploadColorToServer = async () => {
        setColorUploadProgress({ index, percent: 25 });
        const serverUploaded = await uploadProductImageFile(uploadFile, {
          skipCompression: true,
          onProgress: (ev) => {
            if (!uploadRegistryRef.current.isStale(sessionToken) && isMountedRef.current) {
              setColorUploadProgress({ index, percent: ev.percent });
            }
          },
          onAbortReady: (abortFn) => {
            cancelHolder.fn?.();
            cancelHolder.fn = uploadRegistryRef.current.registerCancelTask(abortFn);
          },
        });
        uploadedUrl = serverUploaded.url;
        uploadedPath = serverUploaded.path || serverUploaded.storagePath || '';
        uploadedBucket = '';
        uploadedSource = serverUploaded.storageMode === 'inline_fallback' ? 'base64' : 'server';
        if (!uploadRegistryRef.current.isStale(sessionToken) && isMountedRef.current) {
          void loadServerMediaLibrary();
        }
      };

      const bucketReady = await isFirebaseStorageBucketAvailable();
      if (!bucketReady) {
        await uploadColorToServer();
      } else {
        try {
          const fbRes = await uploadProductImageToFirebaseStorage({
            file: uploadFile,
            productId: activeProductId,
            skipCompression: true,
            onProgress: (ev) => {
              if (!uploadRegistryRef.current.isStale(sessionToken) && isMountedRef.current) {
                setColorUploadProgress({ index, percent: ev.percent });
              }
            },
            onTaskCreated: (cancelFn) => {
              cancelHolder.fn?.();
              cancelHolder.fn = uploadRegistryRef.current.registerCancelTask(cancelFn);
            },
          });
          uploadedUrl = fbRes.downloadUrl;
          uploadedPath = fbRes.storagePath;
          uploadedBucket = fbRes.bucket;

          if (uploadRegistryRef.current.isStale(sessionToken) || !isMountedRef.current) {
            void rollbackUploadedMediaOnWriteFailure({
              targets: [{ url: uploadedUrl, storagePath: uploadedPath }],
              productId: activeProductId,
              reason: 'canceled',
            });
            return;
          }
          recordSessionUploadedTarget({ url: uploadedUrl, storagePath: uploadedPath });
        } catch (fbErr) {
          const fbCode =
            fbErr && typeof fbErr === 'object' && 'code' in fbErr
              ? String((fbErr as { code?: unknown }).code || '')
              : '';
          if (fbCode === 'storage/canceled' || uploadRegistryRef.current.isStale(sessionToken)) {
            return;
          }
          if (shouldFallbackToStoreServerUpload(fbErr)) {
            await uploadColorToServer();
          } else {
            throw fbErr;
          }
        }
      }

      if (uploadRegistryRef.current.isStale(sessionToken) || !isMountedRef.current) {
        if (uploadedPath || isFirebaseStorageUrl(uploadedUrl)) {
          void rollbackUploadedMediaOnWriteFailure({
            targets: [{ url: uploadedUrl, storagePath: uploadedPath }],
            productId: activeProductId,
            reason: 'canceled',
          });
        }
        return;
      }

      setColorUploadProgress({ index, percent: 100 });

      const updatedColors = formColorVariants.map((row, idx) =>
        idx === index ? { ...row, image: uploadedUrl } : row
      );
      setFormColorVariants(updatedColors);

      const latestEditing = editingProductRef.current;
      const nextGallery = mapUploadedImageUrlToProductImages(formImagesRef.current, uploadedUrl, {
        isNewDraft: !latestEditing,
      });
      formImagesRef.current = nextGallery;
      setFormImages(nextGallery);

      const colorMediaEntry: ProductMediaFile = {
        id: `media-color-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        url: uploadedUrl,
        storagePath: uploadedPath || extractStoragePathFromFirebaseUrl(uploadedUrl),
        fileName: uploadFile.name,
        contentType: uploadFile.type || prepared.contentType || 'image/jpeg',
        sizeBytes: uploadFile.size,
        ...(uploadedBucket ? { bucket: uploadedBucket } : {}),
        role: 'color',
        colorName: targetColor,
        order: nextGallery.length,
        uploadedAt: new Date().toISOString(),
        source: uploadedSource,
      };
      syncGalleryMediaState(nextGallery, updatedColors, colorMediaEntry);
      if (uploadedUrl && !uploadedUrl.trim().toLowerCase().startsWith('data:')) {
        const derivedFileName =
          uploadedUrl.split('/').pop()?.split('?')[0] || uploadFile.name || 'color-image.jpg';
        registerUploadedMediaInLibrary({
          fileName: derivedFileName,
          displayName: uploadFile.name,
          url: uploadedUrl,
          sizeBytes: uploadFile.size,
          uploadedAtMs: Date.now(),
          mimeType: uploadFile.type || prepared.contentType || 'image/jpeg',
          source: isFirebaseStorageUrl(uploadedUrl)
            ? 'firebase'
            : uploadedUrl.includes('/api/catalog/attachments/')
            ? 'attachment'
            : 'media',
          kind: 'image',
          ...(uploadedPath ? { storagePath: uploadedPath } : {}),
        });
      }

      setPhotoActionNotice(
        (lang === 'ar'
          ? 'تم رفع صورة اللون وإرفاقها ببيانات المنتج. اضغط حفظ المنتج لتأكيد الحفظ في Firestore.'
          : 'Color photo uploaded and staged on product. Click Save Product to persist to Firestore.') +
          (compressionNote ? ` (${compressionNote})` : '')
      );
    } catch (err) {
      if (!uploadRegistryRef.current.isStale(sessionToken) && isMountedRef.current) {
        setColorUploadError(
          err instanceof Error
            ? err.message
            : 'Could not upload color image file. Please try another JPG, PNG, or WebP.'
        );
      }
    } finally {
      cancelHolder.fn?.();
      if (isMountedRef.current) {
        setColorUploadProgress(null);
        setIsUploadingImage(false);
      }
    }
  };

  const handleCancelActiveAttachmentBatch = () => {
    uploadRegistryRef.current.cancelAllActiveUploads();
    setAttachmentUploadProgress(null);
    setAttachmentUploadError(
      lang === 'ar'
        ? 'تم إلغاء رفع المرفقات وحذف أي ملف غير مكتمل.'
        : 'Attachment upload canceled before saving.'
    );
  };

  const executeAttachmentUploadBatch = async (
    files: File[],
    options?: { mode?: 'auto' | 'server' }
  ) => {
    const candidates = files.filter(Boolean);
    if (candidates.length === 0) return;

    const uploadMode = options?.mode ?? 'auto';
    const sessionToken = uploadRegistryRef.current.getGeneration();
    setAttachmentUploadError(null);
    setAttachmentUploadFailures([]);
    setIsUploadingAttachment(true);

    const successes: ProductAttachment[] = [];
    const failures: Array<{ file: File; fileName: string; message: string }> = [];

    try {
      const firebaseBucketReady =
        uploadMode === 'server' ? false : await isFirebaseStorageBucketAvailable();

      for (let i = 0; i < candidates.length; i += 1) {
        if (uploadRegistryRef.current.isStale(sessionToken) || !isMountedRef.current) {
          break;
        }
        const file = candidates[i];
        const validation = validateAttachmentFile(file, PRODUCT_ATTACHMENT_MAX_SIZE);
        if (!validation.valid) {
          failures.push({
            file,
            fileName: file.name,
            message: validation.error || 'Invalid attachment file.',
          });
          continue;
        }

        setAttachmentUploadProgress({
          fileName: file.name,
          percent: 0,
          currentIndex: i + 1,
          totalFiles: candidates.length,
        });

        const cancelHolder: { fn: (() => void) | null } = { fn: null };
        const uploadAttachmentViaStoreServer = async () => {
          const srv = await uploadProductAttachmentFile(file, {
            onProgress: (ev) => {
              if (!uploadRegistryRef.current.isStale(sessionToken) && isMountedRef.current) {
                setAttachmentUploadProgress({
                  fileName: file.name,
                  percent: ev.percent,
                  currentIndex: i + 1,
                  totalFiles: candidates.length,
                });
              }
            },
            onAbortReady: (abortFn) => {
              cancelHolder.fn?.();
              cancelHolder.fn = uploadRegistryRef.current.registerCancelTask(abortFn);
            },
          });
          return {
            downloadUrl: srv.url,
            storagePath: srv.path || srv.storagePath || '',
            contentType: srv.mimeType || file.type || 'application/octet-stream',
            sizeBytes: srv.sizeBytes || file.size,
            bucket: undefined as string | undefined,
            source: (srv.storageMode === 'inline_fallback' ? 'local' : 'server') as ProductAttachment['source'],
          };
        };

        try {
          let resolvedUpload: {
            downloadUrl: string;
            storagePath: string;
            contentType: string;
            sizeBytes: number;
            bucket?: string;
            source: ProductAttachment['source'];
          };

          if (uploadMode === 'server' || !firebaseBucketReady) {
            resolvedUpload = await uploadAttachmentViaStoreServer();
          } else {
            try {
              const fb = await uploadProductAttachmentToFirebaseStorage({
                file,
                productId: activeProductId,
                onProgress: (ev) => {
                  if (!uploadRegistryRef.current.isStale(sessionToken) && isMountedRef.current) {
                    setAttachmentUploadProgress({
                      fileName: file.name,
                      percent: ev.percent,
                      currentIndex: i + 1,
                      totalFiles: candidates.length,
                    });
                  }
                },
                onTaskCreated: (cancelFn) => {
                  cancelHolder.fn?.();
                  cancelHolder.fn = uploadRegistryRef.current.registerCancelTask(cancelFn);
                },
              });
              resolvedUpload = {
                downloadUrl: fb.downloadUrl,
                storagePath: fb.storagePath,
                contentType: fb.contentType,
                sizeBytes: fb.sizeBytes,
                bucket: fb.bucket,
                source: 'firebase',
              };
            } catch (fbErr) {
              const fbCode =
                fbErr && typeof fbErr === 'object' && 'code' in fbErr
                  ? String((fbErr as { code?: unknown }).code || '')
                  : '';
              if (fbCode === 'storage/canceled' || uploadRegistryRef.current.isStale(sessionToken)) {
                throw fbErr;
              }
              if (shouldFallbackToStoreServerUpload(fbErr)) {
                resolvedUpload = await uploadAttachmentViaStoreServer();
              } else {
                throw fbErr;
              }
            }
          }

          if (uploadRegistryRef.current.isStale(sessionToken) || !isMountedRef.current) {
            if (resolvedUpload.storagePath || isFirebaseStorageUrl(resolvedUpload.downloadUrl)) {
              void rollbackUploadedMediaOnWriteFailure({
                targets: [
                  {
                    url: resolvedUpload.downloadUrl,
                    storagePath: resolvedUpload.storagePath,
                  },
                ],
                productId: activeProductId,
                reason: 'canceled',
              });
            }
            break;
          }

          recordSessionUploadedTarget({
            url: resolvedUpload.downloadUrl,
            storagePath: resolvedUpload.storagePath,
          });

          const entry: ProductAttachment = {
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            url: resolvedUpload.downloadUrl,
            storagePath: resolvedUpload.storagePath,
            contentType: resolvedUpload.contentType,
            sizeBytes: resolvedUpload.sizeBytes,
            ...(resolvedUpload.bucket ? { bucket: resolvedUpload.bucket } : {}),
            source: resolvedUpload.source,
            order: formAttachmentsRef.current.length + successes.length,
            uploadedAt: new Date().toISOString(),
          };
          successes.push(entry);
        } catch (err) {
          const code =
            err && typeof err === 'object' && 'code' in err
              ? String((err as { code?: unknown }).code || '')
              : '';
          if (code === 'storage/canceled' || uploadRegistryRef.current.isStale(sessionToken)) {
            break;
          }
          const msg = err instanceof Error ? err.message : 'Failed to upload attachment.';
          console.warn(`Product attachment upload error (${file.name}):`, err);
          failures.push({ file, fileName: file.name, message: msg });
        } finally {
          cancelHolder.fn?.();
        }
      }

      if (uploadRegistryRef.current.isStale(sessionToken) || !isMountedRef.current) {
        if (successes.length > 0) {
          void rollbackUploadedMediaOnWriteFailure({
            targets: successes.map((att) => ({ url: att.url, storagePath: att.storagePath })),
            productId: activeProductId,
            reason: 'canceled',
          });
        }
        return;
      }

      if (successes.length > 0) {
        const nextAttachments = [...formAttachmentsRef.current, ...successes].map((att, idx) => ({
          ...att,
          order: idx,
        }));
        formAttachmentsRef.current = nextAttachments;
        setFormAttachments(nextAttachments);

        let uploadedAnyToServer = false;
        for (const att of successes) {
          if (att.source === 'server') {
            uploadedAnyToServer = true;
          }
          if (att.url && !att.url.toLowerCase().startsWith('data:')) {
            const derivedFileName =
              att.url.split('/').pop()?.split('?')[0] || att.name || 'uploaded-file';
            const mimeType = att.contentType || 'application/octet-stream';
            registerUploadedMediaInLibrary({
              fileName: derivedFileName,
              displayName: att.name,
              url: att.url,
              sizeBytes: att.sizeBytes || 0,
              uploadedAtMs: Date.parse(att.uploadedAt || '') || Date.now(),
              mimeType,
              source: att.source === 'firebase' ? 'firebase' : 'attachment',
              kind: isMediaLibraryImageItem({ mimeType, fileName: att.name, url: att.url })
                ? 'image'
                : 'file',
              ...(att.storagePath ? { storagePath: att.storagePath } : {}),
            });
          }
        }
        if (uploadedAnyToServer) {
          void loadServerMediaLibrary();
        }
      }

      if (failures.length > 0) {
        setAttachmentUploadFailures(failures);
        setAttachmentUploadError(
          successes.length > 0
            ? lang === 'ar'
              ? `تم رفع ${successes.length} ملف، وفشل رفع ${failures.length} ملف:`
              : `Partial upload: ${successes.length} of ${candidates.length} attachment(s) uploaded, ${failures.length} failed:`
            : failures[0].message
        );
      }
    } finally {
      if (isMountedRef.current) {
        setAttachmentUploadProgress(null);
        setIsUploadingAttachment(false);
      }
    }
  };

  const handleAttachmentFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (selected.length === 0) return;
    await executeAttachmentUploadBatch(selected);
  };

  const handleMoveAttachment = (fromIdx: number, toIdx: number) => {
    const list = [...formAttachmentsRef.current];
    if (fromIdx < 0 || fromIdx >= list.length || toIdx < 0 || toIdx >= list.length) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    const reindexed = list.map((item, idx) => ({ ...item, order: idx }));
    formAttachmentsRef.current = reindexed;
    setFormAttachments(reindexed);
  };

  const handleRemoveAttachment = (index: number) => {
    const next = formAttachmentsRef.current
      .filter((_, idx) => idx !== index)
      .map((item, idx) => ({ ...item, order: idx }));
    formAttachmentsRef.current = next;
    setFormAttachments(next);
  };

  const handleRemoveColor = (index: number) => {
    setFormColorVariants((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleAddSpec = () => {
    if (specLabel.trim() && specValue.trim()) {
      setFormSpecs((prev) => [...prev, { label: specLabel.trim(), value: specValue.trim() }]);
      setSpecLabel('');
      setSpecValue('');
    }
  };

  const handleRemoveSpec = (index: number) => {
    setFormSpecs((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingRef.current || isSaving) {
      return;
    }

    if (
      !requirePermission(['full_stock', 'manage_products'], {
        actionEn: editingProduct
          ? `Save changes to "${editingProduct.name}"`
          : 'Create new product',
        actionAr: editingProduct
          ? `حفظ تعديلات "${editingProduct.nameAr || editingProduct.name}"`
          : 'إنشاء منتج جديد',
      })
    ) {
      return;
    }

    if (isUploadingAny) {
      setModalError(
        lang === 'ar'
          ? 'يرجى الانتظار حتى يكتمل رفع جميع الملفات قبل حفظ المنتج.'
          : 'Please wait for all image and attachment uploads to finish before saving.'
      );
      return;
    }

    setModalError(null);

    const extractedStructuredData = extractStructuredProductVariantsAndColors(
      formColorVariants,
      formCapacityVariants,
      {
        price: formPrice,
        sku: formSku.trim(),
        stock: formStock,
      }
    );

    const orderedAttachments = formAttachmentsRef.current.map((att, idx) => ({
      ...att,
      order: idx,
    }));

    const syncedMedia = syncMediaFilesWithGalleryAndColors({
      existingMediaFiles: formMediaFilesRef.current,
      images: formImagesRef.current,
      colorImages: extractedStructuredData.colorImages,
    });

    const built = buildAdminProductRecord(
      {
        name: formName,
        nameAr: formNameAr,
        brand: formBrand,
        category: formCategory,
        subcategory: formSubcategory,
        sku: formSku,
        barcode: formBarcode,
        originalPrice: formOriginalPrice,
        price: formPrice,
        stock: formStock,
        lowStockThreshold: formLowStockThreshold,
        warrantyMonths: formWarrantyMonths,
        images: formImagesRef.current,
        mediaFiles: syncedMedia,
        attachments: orderedAttachments,
        videoUrl: formVideoUrl,
        description: formDesc,
        descriptionAr: formDescAr,
        specifications: formSpecs,
        colors: extractedStructuredData.colors,
        colorImages: extractedStructuredData.colorImages,
        variants: extractedStructuredData.variants,
        isSpecialOffer: formIsOffer,
        isFeatured: formIsFeatured,
        isNewArrival: formIsNewArrival,
        isBestSeller: formIsBestSeller,
        isPublished: formIsPublished,
      },
      { existingProduct: editingProduct, draftId: draftProductId }
    );

    if (!built.ok) {
      const errorMsg = built.errors.join(' ');
      setModalError(errorMsg);
      setFeedback({ type: 'error', msg: errorMsg });
      return;
    }

    const savedProduct = built.product;
    const previousStock = editingProduct ? editingProduct.stock : savedProduct.stock;
    const uploadedThisSession = [...sessionUploadedTargetsRef.current];

    const stripRolledBackTargetsFromFormState = (targetsToStrip: readonly MediaCleanupTarget[]) => {
      if (targetsToStrip.length === 0) return;
      const rolledBackUrls = new Set(
        targetsToStrip.map((t) => t.url).filter((u): u is string => Boolean(u))
      );
      const rolledBackPaths = new Set(
        targetsToStrip.map((t) => t.storagePath).filter((p): p is string => Boolean(p))
      );

      const isRolledBack = (url?: string, storagePath?: string) =>
        Boolean(
          (url && rolledBackUrls.has(url)) || (storagePath && rolledBackPaths.has(storagePath))
        );

      const remainingImages = formImagesRef.current.filter((img) => !isRolledBack(img));
      formImagesRef.current = remainingImages;
      setFormImages(remainingImages);

      const remainingMedia = formMediaFilesRef.current.filter(
        (m) => !isRolledBack(m.url, m.storagePath)
      );
      formMediaFilesRef.current = remainingMedia;
      setFormMediaFiles(remainingMedia);

      const remainingAttachments = formAttachmentsRef.current
        .filter((a) => !isRolledBack(a.url, a.storagePath))
        .map((a, idx) => ({ ...a, order: idx }));
      formAttachmentsRef.current = remainingAttachments;
      setFormAttachments(remainingAttachments);

      setFormColorVariants((prev) =>
        prev.map((row) =>
          row.image && isRolledBack(row.image) ? { ...row, image: '' } : row
        )
      );
    };

    const saveAbortController = new AbortController();
    saveAbortControllerRef.current = saveAbortController;
    isSavingRef.current = true;
    setIsSaving(true);
    try {
      const result = await saveProductAsync(savedProduct, {
        cleanupTargetsOnFailure: uploadedThisSession,
        signal: saveAbortController.signal,
      });
      if (!isMountedRef.current) return;
      refreshData();

      if (!result.ok) {
        sessionUploadedTargetsRef.current = [];
        stripRolledBackTargetsFromFormState(uploadedThisSession);
        const failedRollbackPaths = result.cleanupFailedPaths ?? [];
        const baseErrMsg =
          result.errorMessage ||
          'Unable to persist product to database. Please check permissions and retry.';
        const errMsg =
          failedRollbackPaths.length > 0
            ? `${baseErrMsg} (Some newly uploaded Storage files could not be deleted automatically and were queued for retry: ${failedRollbackPaths.join(', ')})`
            : baseErrMsg;
        console.error('Admin product save failed:', errMsg);
        setModalError(errMsg);
        setFeedback({ type: 'error', msg: errMsg });
        return;
      }

      // Compute remaining Storage cleanup targets after successful Firestore save:
      // 1. Existing product files removed during edit
      // 2. Any newly uploaded files in this session that were subsequently removed before clicking Save
      const savedTargetKeys = new Set(
        extractAllProductMediaTargets(savedProduct)
          .map((t) => t.storagePath || t.url)
          .filter(Boolean)
      );
      const removedFromExisting = editingProduct
        ? collectRemovedMediaTargets(editingProduct, savedProduct)
        : [];
      const unusedSessionUploads = uploadedThisSession.filter((t) => {
        const key = t.storagePath || t.url;
        return Boolean(key && !savedTargetKeys.has(key));
      });
      sessionUploadedTargetsRef.current = [];

      const cleanupTargets = [...removedFromExisting, ...unusedSessionUploads];
      let cleanupWarning = '';
      if (cleanupTargets.length > 0) {
        const cleanupRes = await cleanupProductMediaTargets(cleanupTargets, {
          productId: savedProduct.id,
          queueFailuresForRetry: true,
        });
        if (cleanupRes.failedPaths.length > 0) {
          cleanupWarning = ` (Storage cleanup incomplete for: ${cleanupRes.failedPaths.join(', ')})`;
          console.warn('Removed media cleanup warnings:', cleanupRes.failedPaths);
        }
      }

      setIsModalOpen(false);
      setModalError(null);
      setPhotoActionNotice(null);
      setFeedback({
        type: 'success',
        msg:
          (lang === 'ar'
            ? `تم حفظ المنتج "${savedProduct.name}" وتحديث المتجر بنجاح.`
            : `Product "${savedProduct.name}" saved and live in catalog.`) + cleanupWarning,
      });

      if (editingProduct) {
        maybeTriggerRestockNotifications(previousStock, savedProduct)
          .then((dispatchResult) => {
            if (dispatchResult && dispatchResult.dispatchedCount > 0) {
              setFeedback({
                type: 'success',
                msg: `Product "${savedProduct.name}" restocked — Automated alert sent to ${dispatchResult.dispatchedCount} waiting subscriber(s)!`,
              });
            }
          })
          .catch(() => {
            // Non-critical
          });
      }

      if (feedbackTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(feedbackTimerRef.current);
      }
      feedbackTimerRef.current = window.setTimeout(() => {
        setFeedback(null);
        feedbackTimerRef.current = null;
      }, 5000);
    } catch (err) {
      sessionUploadedTargetsRef.current = [];
      let failedRollbackPaths: string[] = [];
      if (uploadedThisSession.length > 0) {
        const rollbackOutcome = await rollbackUploadedMediaOnWriteFailure({
          targets: uploadedThisSession,
          productId: savedProduct.id,
          reason: 'save_failed',
        });
        failedRollbackPaths = rollbackOutcome.failedPaths;
      }
      if (!isMountedRef.current) return;
      stripRolledBackTargetsFromFormState(uploadedThisSession);
      const baseErrMsg = err instanceof Error ? err.message : 'Unexpected error saving product.';
      const errMsg =
        failedRollbackPaths.length > 0
          ? `${baseErrMsg} (Some newly uploaded Storage files could not be deleted automatically and were queued for retry: ${failedRollbackPaths.join(', ')})`
          : baseErrMsg;
      console.error('Admin product save exception:', err);
      setModalError(errMsg);
      setFeedback({ type: 'error', msg: errMsg });
    } finally {
      saveAbortControllerRef.current = null;
      isSavingRef.current = false;
      if (isMountedRef.current) {
        setIsSaving(false);
      }
    }
  };

  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);

  const handleDelete = (id: string, name: string) => {
    if (
      !requirePermission('full_stock', {
        actionEn: `Delete product "${name}" from catalog & inventory`,
        actionAr: `حذف المنتج "${name}" من الكتالوج والمخزون`,
        requiredRoles: ['super_admin'],
      })
    ) {
      return;
    }
    setPendingDelete({ id, name });
  };

  const confirmDeleteProduct = async () => {
    if (!pendingDelete) return;
    if (
      !requirePermission('full_stock', {
        actionEn: `Delete product "${pendingDelete.name}" from catalog & inventory`,
        actionAr: `حذف المنتج "${pendingDelete.name}" من الكتالوج والمخزون`,
        requiredRoles: ['super_admin'],
      })
    ) {
      setPendingDelete(null);
      return;
    }
    const target = pendingDelete;
    setPendingDelete(null);
    const result = await deleteProductAsync(target.id);
    refreshData();
    if (!result.ok) {
      setFeedback({
        type: 'error',
        msg: result.errorMessage || `Failed to delete "${target.name}".`,
      });
    } else {
      setFeedback({
        type: 'success',
        msg: `Product "${target.name}" deleted and removed from live database.`,
      });
    }
    if (feedbackTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
      feedbackTimerRef.current = null;
    }, 4000);
  };

  const categoryFilterOptions = useMemo(() => {
    const unique = new Map<string, string>();
    (categories || []).forEach((c) => {
      const name = (c?.name || '').trim();
      if (name && !unique.has(name.toLowerCase())) {
        unique.set(name.toLowerCase(), name);
      }
    });
    (products || []).forEach((p) => {
      const name = (p?.category || '').trim();
      if (name && !unique.has(name.toLowerCase())) {
        unique.set(name.toLowerCase(), name);
      }
    });
    return Array.from(unique.values()).sort((a, b) => a.localeCompare(b));
  }, [categories, products]);

  const q = search.trim().toLowerCase();
  const filteredProducts = useMemo(() => {
    return (products || []).filter((p) => {
      const pCategory = (p.category || '').trim().toLowerCase();
      const matchCategory =
        selectedCategory === 'all' || pCategory === selectedCategory.trim().toLowerCase();
      const pBrand = (p.brand || '').trim().toLowerCase();
      const matchBrand =
        selectedBrand === 'all' || pBrand === selectedBrand.trim().toLowerCase();
      const matchSearch =
        !q ||
        (p.name || '').toLowerCase().includes(q) ||
        (p.nameAr || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        pBrand.includes(q) ||
        pCategory.includes(q);
      return matchCategory && matchBrand && matchSearch;
    });
  }, [products, q, selectedCategory, selectedBrand]);

  const hasActiveFilters =
    q !== '' || selectedCategory !== 'all' || selectedBrand !== 'all';

  const handleClearFilters = () => {
    setSearch('');
    setSelectedCategory('all');
    setSelectedBrand('all');
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#DCE5F0]">
        <div>
          <h1 className="text-2xl font-black text-[#172033]">
            {lang === 'ar' ? 'إدارة المنتجات والأجهزة' : 'Products & Catalog Management'}
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            {lang === 'ar'
              ? 'إضافة أجهزة جديدة، رفع الصور والفيديوهات، تعديل الأسعار، ومواصفات الكفالة.'
              : 'Add new items, upload persistent media, configure discounts and technical specifications.'}
          </p>
        </div>

        <button
          onClick={openAddModal}
          data-testid="admin-add-product-btn"
          className="px-4 py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold text-xs flex items-center gap-2 cursor-pointer shadow-xs self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>{lang === 'ar' ? 'إضافة منتج جديد' : 'Add New Product'}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border border-emerald-200 text-[#16A34A]'
              : 'bg-red-50 border border-red-200 text-[#DC2626]'
          }`}
        >
          <span>{feedback.msg}</span>
          <button onClick={() => setFeedback(null)} className="text-[#64748B] hover:text-[#172033]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 rtl:left-auto rtl:right-3.5" />
          <input
            type="search"
            data-testid="admin-products-search-input"
            placeholder={
              lang === 'ar'
                ? 'بحث بالاسم أو التصنيف أو SKU أو الماركة...'
                : 'Search by name, category, SKU, or brand...'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl pl-10 pr-3 rtl:pl-3 rtl:pr-10 py-2.5 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF] shadow-xs"
          />
        </div>

        <select
          data-testid="admin-products-category-filter"
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="bg-white border border-[#DCE5F0] text-[#172033] text-xs rounded-xl px-3 py-2.5 focus:outline-none focus:border-[#007AFF] cursor-pointer shadow-xs font-medium"
        >
          <option value="all">{lang === 'ar' ? 'كافة الأقسام' : 'All Categories'}</option>
          {categoryFilterOptions.map((catName) => (
            <option key={catName} value={catName}>
              {catName}
            </option>
          ))}
        </select>

        <select
          data-testid="admin-products-brand-filter"
          value={selectedBrand}
          onChange={(e) => setSelectedBrand(e.target.value)}
          className="bg-white border border-[#DCE5F0] text-[#172033] text-xs rounded-xl px-3 py-2.5 focus:outline-none focus:border-[#007AFF] cursor-pointer shadow-xs font-medium"
        >
          <option value="all">{lang === 'ar' ? 'كافة الماركات' : 'All Brands'}</option>
          {allSelectableBrandNames.map((brandName) => (
            <option key={brandName} value={brandName}>
              {brandName}
            </option>
          ))}
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            data-testid="admin-products-clear-filters-btn"
            onClick={handleClearFilters}
            className="px-3.5 py-2.5 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] border border-[#CBD5E1] text-xs font-bold text-[#475569] transition-colors cursor-pointer whitespace-nowrap"
          >
            {lang === 'ar' ? 'مسح' : 'Clear'}
          </button>
        )}
      </div>

      {/* Filtered Count */}
      <div className="flex items-center justify-between text-xs text-[#64748B]">
        <span data-testid="admin-products-count" className="font-semibold tabular-nums">
          {lang === 'ar'
            ? `المنتجات: ${filteredProducts.length}${hasActiveFilters ? ` من ${products.length}` : ''}`
            : `Products: ${filteredProducts.length}${hasActiveFilters ? ` of ${products.length}` : ''}`}
        </span>
      </div>

      {/* Recent Firebase Storage Images Quick-Preview Strip */}
      <RecentFirebaseGallery
        items={recentFirebaseGalleryItems}
        lang={lang === 'ar' ? 'ar' : 'en'}
        defaultOpen={false}
        onCopyUrl={() =>
          setFeedback({
            type: 'success',
            msg:
              lang === 'ar'
                ? 'تم نسخ رابط صورة Firebase Storage.'
                : 'Firebase Storage image URL copied.',
          })
        }
      />

      {/* Products Table */}
      <div className="rounded-2xl border border-[#DCE5F0] bg-white overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left rtl:text-right text-xs">
            <thead className="bg-[#F5F8FC] text-[#64748B] uppercase tracking-wider text-[10px] border-b border-[#DCE5F0]">
              <tr>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Brand / Category</th>
                <th className="py-3 px-4">Price (USD)</th>
                <th className="py-3 px-4">Stock</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right rtl:text-left">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5F0] text-[#172033]">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-xs text-[#64748B]">
                    {lang === 'ar'
                      ? 'لا توجد منتجات مطابقة للبحث أو التصنيف المحدد.'
                      : 'No products match the current search or category filter.'}
                  </td>
                </tr>
              ) : filteredProducts.map((p) => (
                <tr key={p.id} className="hover:bg-[#F5F8FC] transition-colors">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      {p.images?.[0] ? (
                        <LazyImage
                          src={p.images[0]}
                          alt={p.name || 'Product'}
                          width={40}
                          height={40}
                          responsiveSizes="40px"
                          priority={false}
                          loading="lazy"
                          wrapperClassName="w-10 h-10 rounded-lg overflow-hidden bg-[#F5F8FC] border border-[#DCE5F0] flex-shrink-0"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div
                          data-testid={`admin-product-no-photo-${p.id}`}
                          className="w-10 h-10 rounded-lg bg-[#F5F8FC] border border-dashed border-[#CBD5E1] text-[#94A3B8] flex items-center justify-center flex-shrink-0"
                          title={lang === 'ar' ? 'بدون صورة' : 'No photos attached'}
                        >
                          <ImageOff className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-[#172033] line-clamp-1">{p.name}</div>
                        <div className="text-[10px] text-[#64748B] font-mono flex items-center gap-2">
                          <span>SKU: {p.sku}</span>
                          {(!p.images || p.images.length === 0) && (
                            <span className="text-amber-600 font-sans font-semibold">
                              • {lang === 'ar' ? 'بدون صور' : 'No photos'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#007AFF]">{p.brand}</div>
                    <div className="text-[10px] text-[#64748B]">{p.category}</div>
                  </td>
                  <td className="py-3 px-4 font-mono">
                    <span className="font-black text-[#172033]">${p.price}</span>
                    {p.originalPrice > p.price && (
                      <span className="text-[10px] text-[#DC2626] block">
                        -{p.discountPercentage}% OFF
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono">
                    {p.stock <= 0 ? (
                      <span className="text-[#DC2626] font-bold">Out of Stock (0)</span>
                    ) : p.stock <= (p.lowStockThreshold || 3) ? (
                      <span className="text-amber-600 font-bold">Low ({p.stock})</span>
                    ) : (
                      <span className="text-[#16A34A] font-bold">{p.stock}</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        p.isPublished
                          ? 'bg-emerald-50 text-[#16A34A] border border-emerald-200'
                          : 'bg-[#F5F8FC] text-[#64748B] border border-[#DCE5F0]'
                      }`}
                    >
                      {p.isPublished ? 'Live' : 'Hidden'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right rtl:text-left">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => onShareProduct && onShareProduct(p.id)}
                        className="p-1.5 rounded-lg bg-[#EAF3FF] hover:bg-[#007AFF] hover:text-white border border-[#BAE6FD] text-[#007AFF] transition-colors cursor-pointer"
                        title={lang === 'ar' ? 'تسويق ونشر عبر السوشال ميديا' : 'Share & Market on Social Media'}
                        aria-label={`Share ${p.name} on social media`}
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="p-1.5 rounded-lg bg-[#F5F8FC] hover:bg-[#EAF3FF] border border-[#DCE5F0] text-[#007AFF] transition-colors cursor-pointer"
                        title="Edit"
                        aria-label={`Edit ${p.name}`}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(p.id, p.name)}
                        className="p-1.5 rounded-lg bg-[#F5F8FC] hover:bg-red-50 border border-[#DCE5F0] text-[#DC2626] transition-colors cursor-pointer"
                        title="Delete"
                        aria-label={`Delete ${p.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal for Add / Edit Product */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-product-modal-title"
          onClick={handleCloseModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto animate-in fade-in duration-200"
        >
          <div
            ref={modalScrollRef}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-3xl bg-white border border-[#DCE5F0] rounded-3xl p-6 sm:p-8 space-y-6 my-8 max-h-[90vh] overflow-y-auto shadow-2xl"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-[#DCE5F0]">
              <h2 id="admin-product-modal-title" className="text-lg font-black text-[#172033]">
                {editingProduct
                  ? lang === 'ar'
                    ? 'تعديل بيانات المنتج'
                    : 'Edit Product Details'
                  : lang === 'ar'
                  ? 'إضافة منتج جديد للمتجر'
                  : 'Add New Product'}
              </h2>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleCloseModal}
                aria-label={lang === 'ar' ? 'إغلاق النافذة' : 'Close product modal'}
                className="p-1.5 rounded-lg text-[#64748B] hover:text-[#172033] hover:bg-[#F5F8FC] cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} noValidate className="space-y-5">
              {modalError && (
                <div
                  ref={modalErrorRef}
                  role="alert"
                  data-testid="admin-product-modal-error"
                  className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-[#DC2626] text-xs font-semibold flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span className="flex-1">{modalError}</span>
                </div>
              )}

              {/* Names */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">
                    Product Name (English) *
                  </label>
                  <input
                    type="text"
                    data-testid="admin-product-name-input"
                    value={formName}
                    onChange={(e) => {
                      setFormName(e.target.value);
                      if (modalError) setModalError(null);
                    }}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">
                    اسم المنتج (بالعربية)
                  </label>
                  <input
                    type="text"
                    value={formNameAr}
                    onChange={(e) => setFormNameAr(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </div>
              </div>

              {/* Brand & Category */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">Brand *</label>
                  <select
                    value={formBrand}
                    onChange={(e) => setFormBrand(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF] cursor-pointer"
                  >
                    {allSelectableBrandNames.map((brandName) => (
                      <option key={brandName} value={brandName}>
                        {brandName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">Category *</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF] cursor-pointer"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">Subcategory</label>
                  <input
                    type="text"
                    placeholder="e.g. Flagship Phones"
                    value={formSubcategory}
                    onChange={(e) => setFormSubcategory(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </div>
              </div>

              {/* Pricing & Stock */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">Original Price ($)</label>
                  <input
                    type="number"
                    min="0"
                    value={formOriginalPrice}
                    onChange={(e) => {
                      const n = e.target.value === '' ? 0 : Number(e.target.value);
                      setFormOriginalPrice(Number.isFinite(n) ? n : 0);
                    }}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF] font-mono"
                  />
                </div>

                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">Selling Price ($) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={formPrice}
                    onChange={(e) => {
                      const n = e.target.value === '' ? 0 : Number(e.target.value);
                      setFormPrice(Number.isFinite(n) ? n : 0);
                    }}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#007AFF] font-bold focus:outline-none focus:border-[#007AFF] font-mono"
                  />
                </div>

                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">Stock Quantity *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={formStock}
                    onChange={(e) => {
                      const n = e.target.value === '' ? 0 : Number(e.target.value);
                      setFormStock(Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0);
                    }}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF] font-mono"
                  />
                </div>

                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">Low Stock Alert</label>
                  <input
                    type="number"
                    min="1"
                    value={formLowStockThreshold}
                    onChange={(e) => {
                      const n = e.target.value === '' ? 1 : Number(e.target.value);
                      setFormLowStockThreshold(Number.isFinite(n) ? Math.max(1, Math.round(n)) : 1);
                    }}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF] font-mono"
                  />
                </div>
              </div>

              {/* SKU, Barcode & Warranty */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">
                    SKU *
                  </label>
                  <input
                    type="text"
                    data-testid="admin-product-sku-input"
                    placeholder="e.g. OAA-IP17P"
                    value={formSku}
                    onChange={(e) => {
                      setFormSku(e.target.value);
                      if (modalError) setModalError(null);
                    }}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF] font-mono"
                  />
                </div>

                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">
                    Barcode (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Auto-filled from SKU"
                    value={formBarcode}
                    onChange={(e) => setFormBarcode(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF] font-mono"
                  />
                </div>

                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">
                    Warranty (Months)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="120"
                    value={formWarrantyMonths}
                    onChange={(e) => {
                      const n = e.target.value === '' ? 0 : Number(e.target.value);
                      setFormWarrantyMonths(Number.isFinite(n) ? Math.max(0, Math.min(120, Math.round(n))) : 12);
                    }}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF] font-mono"
                  />
                </div>
              </div>

              {/* Descriptions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">
                    Product Description (English)
                  </label>
                  <textarea
                    rows={2}
                    data-testid="admin-product-desc-input"
                    placeholder="Key highlights, warranty, and box contents..."
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#172033] font-semibold block mb-1">
                    وصف المنتج (بالعربية)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="أبرز المواصفات والكفالة..."
                    value={formDescAr}
                    onChange={(e) => setFormDescAr(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </div>
              </div>

              {/* Multi-Image Manager */}
              <div
                data-testid="admin-product-images-section"
                className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#DCE5F0] space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span
                      data-testid="admin-product-images-count"
                      className="text-xs font-bold text-[#172033] block"
                    >
                      {lang === 'ar'
                        ? `صور المنتج (${formImages.length} مرفقة)`
                        : `Product Images (${formImages.length} attached)`}
                    </span>
                    <span className="text-[10px] text-[#64748B] font-medium">
                      {lang === 'ar'
                        ? 'احذف أو أعد ترتيب الصور — الصورة الأولى هي الصورة الرئيسية في المتجر'
                        : 'Delete, promote, or reorder photos — Photo #1 is the primary storefront thumbnail'}
                    </span>
                  </div>
                  {formImages.length > 0 && (
                    <button
                      type="button"
                      data-testid="admin-clear-all-images"
                      onClick={handleClearAllImages}
                      className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-[#DC2626] text-[#DC2626] hover:text-white border border-red-200 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{lang === 'ar' ? 'حذف الكل' : 'Remove All'}</span>
                    </button>
                  )}
                </div>

                {photoActionNotice && (
                  <div
                    role="status"
                    data-testid="admin-photo-action-notice"
                    className="px-3 py-2 rounded-xl bg-[#EAF3FF] border border-[#BAE6FD] text-[#0369A1] text-[11px] font-semibold"
                  >
                    {photoActionNotice}
                  </div>
                )}

                {formImages.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-white border border-[#DCE5F0]">
                    {formImages.map((img, idx) => (
                      <div
                        key={`${idx}-${img.slice(0, 48)}`}
                        data-testid={`admin-image-card-${idx}`}
                        className={`relative rounded-xl overflow-hidden border bg-[#F8FAFC] flex flex-col ${
                          idx === 0 ? 'border-[#007AFF] ring-1 ring-[#007AFF]/20' : 'border-[#DCE5F0]'
                        }`}
                      >
                        <div className="relative aspect-square w-full bg-white overflow-hidden">
                          <LazyImage
                            src={img}
                            alt={`Product photo ${idx + 1}`}
                            width={140}
                            height={140}
                            responsiveSizes="140px"
                            priority={true}
                            loading="lazy"
                            wrapperClassName="w-full h-full flex items-center justify-center"
                            className="w-full h-full object-contain p-1"
                          />

                          {/* Primary / Index Badge */}
                          <span
                            data-testid={idx === 0 ? 'admin-primary-image-badge' : `admin-image-index-badge-${idx}`}
                            className={`absolute top-1.5 left-1.5 z-20 px-1.5 py-0.5 rounded-md text-[10px] font-bold shadow-2xs ${
                              idx === 0
                                ? 'bg-[#007AFF] text-white'
                                : 'bg-[#0F172A]/75 text-white'
                            }`}
                          >
                            {idx === 0 ? (lang === 'ar' ? 'رئيسية' : 'Primary') : `#${idx + 1}`}
                          </span>

                          {/* Always-Visible Delete Button */}
                          <button
                            type="button"
                            data-testid={`admin-remove-image-${idx}`}
                            onClick={() => handleRemoveImage(idx)}
                            aria-label={`Remove photo ${idx + 1}${idx === 0 ? ' (Primary)' : ''}`}
                            title={lang === 'ar' ? 'حذف هذه الصورة' : 'Remove this photo'}
                            className="absolute top-1.5 right-1.5 z-20 w-7 h-7 rounded-lg bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-sm cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Reorder / Promote Toolbar */}
                        {formImages.length > 1 && (
                          <div className="flex items-center justify-between gap-1 px-1.5 py-1 border-t border-[#E2E8F0] bg-[#F8FAFC]">
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={idx === 0}
                                data-testid={`admin-move-image-left-${idx}`}
                                onClick={() => handleMoveImage(idx, idx - 1)}
                                aria-label={`Move photo ${idx + 1} earlier`}
                                title="Move left"
                                className="p-1 rounded bg-white border border-[#DCE5F0] text-[#475569] hover:text-[#007AFF] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <ChevronLeft className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === formImages.length - 1}
                                data-testid={`admin-move-image-right-${idx}`}
                                onClick={() => handleMoveImage(idx, idx + 1)}
                                aria-label={`Move photo ${idx + 1} later`}
                                title="Move right"
                                className="p-1 rounded bg-white border border-[#DCE5F0] text-[#475569] hover:text-[#007AFF] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <ChevronRight className="w-3 h-3" />
                              </button>
                            </div>

                            {idx > 0 ? (
                              <button
                                type="button"
                                data-testid={`admin-set-primary-image-${idx}`}
                                onClick={() => handleSetPrimaryImage(idx)}
                                aria-label={`Make photo ${idx + 1} primary`}
                                title="Make Primary"
                                className="px-1.5 py-0.5 rounded bg-white hover:bg-[#EAF3FF] border border-[#DCE5F0] hover:border-[#007AFF] text-[10px] font-bold text-[#007AFF] inline-flex items-center gap-0.5 cursor-pointer"
                              >
                                <Star className="w-2.5 h-2.5" />
                                <span>{lang === 'ar' ? 'رئيسية' : 'Primary'}</span>
                              </button>
                            ) : (
                              <span className="text-[10px] font-bold text-[#16A34A] px-1">
                                {lang === 'ar' ? 'الأساسية' : 'Main'}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    data-testid="admin-empty-images-state"
                    className="p-4 rounded-xl bg-white border border-dashed border-[#CBD5E1] text-center space-y-1"
                  >
                    <ImageOff className="w-6 h-6 text-[#94A3B8] mx-auto" />
                    <p className="text-xs font-semibold text-[#475569]">
                      {lang === 'ar'
                        ? 'لا توجد صور مرفقة حالياً بهذا المنتج.'
                        : 'No photos attached to this product.'}
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      {lang === 'ar'
                        ? 'يمكنك حفظ المنتج بدون صور أو رفع صورة / إضافة رابط أدناه.'
                        : 'Save now to store without photos, or upload / add a photo URL below.'}
                    </p>
                  </div>
                )}

                {/* Product Image Uploader Component (Firebase Storage Primary + Server Fallback) */}
                <ProductImageUploader
                  title={
                    lang === 'ar'
                      ? 'رفع صور المنتج إلى Firebase Storage (JPG, PNG, WebP)'
                      : 'Upload Product Photos to Firebase Storage (JPG, PNG, WebP)'
                  }
                  lang={lang === 'ar' ? 'ar' : 'en'}
                  uploadMode="firebase"
                  multiple={true}
                  productId={activeProductId}
                  cancelTrigger={modalCancelTrigger}
                  onCancelHandleChange={(cancelFn) => {
                    galleryCancelUnregisterRef.current?.();
                    galleryCancelUnregisterRef.current = cancelFn
                      ? uploadRegistryRef.current.registerCancelTask(cancelFn)
                      : null;
                  }}
                  onCleanupCanceledUpload={(target) => {
                    sessionUploadedTargetsRef.current = sessionUploadedTargetsRef.current.filter(
                      (entry) =>
                        !(target.storagePath && entry.storagePath === target.storagePath) &&
                        !(target.url && entry.url === target.url)
                    );
                    setRecentFirebaseUploads((prev) => {
                      const next = removeRecentFirebaseImage(prev, target);
                      persistRecentFirebaseImages(resolveSafeWebStorage(), next);
                      return next;
                    });
                  }}
                  resetAfterUpload={true}
                  onUploadingChange={setIsUploadingImage}
                  onImageConverted={async (uploadedUrl, uploadedFileName, meta) => {
                    if (!isMountedRef.current || !isModalOpenRef.current) {
                      if (meta?.source === 'firebase' || meta?.storagePath) {
                        void rollbackUploadedMediaOnWriteFailure({
                          targets: [{ url: uploadedUrl, storagePath: meta?.storagePath }],
                          productId: activeProductId,
                          reason: 'canceled',
                        });
                      }
                      return;
                    }

                    const currentEditing = editingProductRef.current;
                    const nextDraftImages = mapUploadedImageUrlToProductImages(
                      formImagesRef.current,
                      uploadedUrl,
                      {
                        setAsPrimary: meta?.setAsPrimary,
                        isNewDraft: !currentEditing,
                      }
                    );
                    formImagesRef.current = nextDraftImages;
                    setFormImages(nextDraftImages);

                    if (meta?.source === 'firebase' || meta?.storagePath) {
                      recordSessionUploadedTarget({
                        url: uploadedUrl,
                        storagePath: meta?.storagePath,
                      });
                    }

                    const newMediaEntry: ProductMediaFile = {
                      id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      url: uploadedUrl,
                      storagePath:
                        meta?.storagePath || extractStoragePathFromFirebaseUrl(uploadedUrl),
                      fileName: uploadedFileName || 'product-image.jpg',
                      ...(meta?.contentType ? { contentType: meta.contentType } : {}),
                      ...(typeof meta?.sizeBytes === 'number'
                        ? { sizeBytes: meta.sizeBytes }
                        : {}),
                      ...(meta?.bucket ? { bucket: meta.bucket } : {}),
                      role: meta?.setAsPrimary || nextDraftImages[0] === uploadedUrl ? 'main' : 'gallery',
                      order: Math.max(0, nextDraftImages.indexOf(uploadedUrl)),
                      uploadedAt: meta?.uploadedAt || new Date().toISOString(),
                      source: meta?.source || 'firebase',
                    };
                    syncGalleryMediaState(nextDraftImages, undefined, newMediaEntry);

                    setPhotoActionNotice(
                      meta?.source === 'firebase'
                        ? lang === 'ar'
                          ? 'تم رفع الصورة إلى Firebase Storage وربط المسار. اضغط حفظ المنتج لتثبيت البيانات في Firestore.'
                          : 'Photo uploaded to Firebase Storage with storagePath. Click Save Product to persist to Firestore.'
                        : lang === 'ar'
                        ? 'تم رفع الصورة إلى المعرض. اضغط حفظ المنتج لتأكيد الحفظ.'
                        : 'Photo uploaded and staged in product gallery. Click Save Product to persist.'
                    );

                    if (meta?.source !== 'base64') {
                      const derivedFileName =
                        uploadedUrl.split('/').pop()?.split('?')[0] ||
                        uploadedFileName ||
                        'product-image.jpg';
                      registerUploadedMediaInLibrary({
                        fileName: derivedFileName,
                        displayName: uploadedFileName || derivedFileName,
                        url: uploadedUrl,
                        sizeBytes: typeof meta?.sizeBytes === 'number' ? meta.sizeBytes : 0,
                        uploadedAtMs: Date.parse(meta?.uploadedAt || '') || Date.now(),
                        mimeType: meta?.contentType || 'image/jpeg',
                        source: meta?.source === 'firebase' ? 'firebase' : 'media',
                        kind: 'image',
                        ...(meta?.storagePath ? { storagePath: meta.storagePath } : {}),
                      });
                    }

                    if (meta?.source === 'server') {
                      void loadServerMediaLibrary();
                    }
                  }}
                />

                {/* Quick-Preview Gallery of Recently Uploaded Firebase Storage Images */}
                <RecentFirebaseGallery
                  items={recentFirebaseGalleryItems}
                  selectedImages={formImages}
                  lang={lang === 'ar' ? 'ar' : 'en'}
                  activeProductId={activeProductId}
                  defaultOpen={true}
                  isSyncing={isSyncingRecentFirebase}
                  syncError={recentFirebaseSyncError}
                  syncErrorDetails={recentFirebaseSyncErrorDetails}
                  onSyncProductFolder={() => void handleSyncProductFirebaseFolder()}
                  onAttachImage={handleAttachRecentFirebaseImage}
                  onCopyUrl={() =>
                    setPhotoActionNotice(
                      lang === 'ar'
                        ? 'تم نسخ رابط صورة Firebase Storage.'
                        : 'Firebase Storage image URL copied.'
                    )
                  }
                />

                {/* Uploaded Server Media Library Browser */}
                <div className="pt-1 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      data-testid="admin-toggle-media-library-btn"
                      onClick={() => {
                        const nextOpen = !isMediaLibraryOpen;
                        setIsMediaLibraryOpen(nextOpen);
                        if (nextOpen) {
                          void loadServerMediaLibrary();
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#EAF3FF] border border-[#DCE5F0] hover:border-[#007AFF] text-xs font-bold text-[#172033] hover:text-[#007AFF] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Images className="w-3.5 h-3.5 text-[#007AFF]" />
                      <span>
                        {lang === 'ar'
                          ? `مكتبة الصور والملفات المرفوعة (${serverMediaFiles.length})`
                          : `Uploaded Media Library (${serverMediaFiles.length})`}
                      </span>
                    </button>
                    {isMediaLibraryOpen && (
                      <button
                        type="button"
                        onClick={() => void loadServerMediaLibrary()}
                        disabled={isLoadingServerMedia}
                        className="text-[11px] font-semibold text-[#007AFF] hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {isLoadingServerMedia
                          ? lang === 'ar'
                            ? 'جارٍ التحديث...'
                            : 'Refreshing...'
                          : lang === 'ar'
                          ? 'تحديث القائمة'
                          : 'Refresh List'}
                      </button>
                    )}
                  </div>

                  {isMediaLibraryOpen && (
                    <div
                      data-testid="admin-server-media-library"
                      className="p-3 rounded-xl bg-white border border-[#DCE5F0] space-y-2.5"
                    >
                      <p className="text-[11px] text-[#64748B]">
                        {lang === 'ar'
                          ? 'اضغط على أي صورة أو ملف مرفوع أدناه لإرفاقه فوراً بالمنتج أو إزالته.'
                          : 'Click any uploaded image or file below to attach or detach it cleanly.'}
                      </p>

                      {serverMediaError && (
                        <div
                          role="alert"
                          data-testid="admin-media-library-error"
                          className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-[#DC2626]"
                        >
                          <span className="inline-flex items-center gap-1.5 font-medium min-w-0">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{serverMediaError}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => void loadServerMediaLibrary()}
                            className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-[11px] font-bold text-[#DC2626] hover:bg-red-100/60 cursor-pointer shrink-0"
                          >
                            {lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
                          </button>
                        </div>
                      )}

                      {isLoadingServerMedia && serverMediaFiles.length === 0 ? (
                        <div className="flex items-center justify-center py-6 text-xs text-[#64748B] gap-2">
                          <Loader2 className="w-4 h-4 animate-spin text-[#007AFF]" />
                          <span>{lang === 'ar' ? 'جارٍ تحميل الملفات...' : 'Loading uploaded media...'}</span>
                        </div>
                      ) : serverMediaFiles.length === 0 ? (
                        <p className="text-xs text-[#64748B] text-center py-4">
                          {lang === 'ar'
                            ? 'لا توجد صور أو ملفات مرفوعة على الخادم بعد.'
                            : 'No uploaded product images or files found yet.'}
                        </p>
                      ) : (
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-h-60 overflow-y-auto pr-1">
                          {serverMediaFiles.map((file) => {
                            const isImage = isMediaLibraryImageItem(file);
                            const label = extractMediaDisplayName(file);
                            const isAttached = isImage
                              ? formImages.includes(file.url)
                              : formAttachments.some((att) => att.url === file.url);
                            return (
                              <div key={file.url} className="relative group">
                                <button
                                  type="button"
                                  data-testid={`admin-media-library-item-${file.fileName}`}
                                  onClick={() => {
                                    if (isImage) {
                                      const nextImgs = isAttached
                                        ? formImagesRef.current.filter((img) => img !== file.url)
                                        : appendOrReplacePlaceholderImage(formImagesRef.current, file.url);
                                      formImagesRef.current = nextImgs;
                                      setFormImages(nextImgs);
                                      syncGalleryMediaState(nextImgs);
                                      setPhotoActionNotice(
                                        isAttached
                                          ? lang === 'ar'
                                            ? 'تمت إزالة الصورة من المعرض.'
                                            : 'Removed photo from gallery. Click Save Product to persist.'
                                          : lang === 'ar'
                                          ? 'تم إرفاق الصورة من المكتبة. اضغط حفظ المنتج لتثبيتها.'
                                          : 'Attached photo from media library. Click Save Product to persist.'
                                      );
                                    } else {
                                      const nextAttachments = isAttached
                                        ? formAttachmentsRef.current
                                            .filter((att) => att.url !== file.url)
                                            .map((att, idx) => ({ ...att, order: idx }))
                                        : [
                                            ...formAttachmentsRef.current,
                                            {
                                              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                              name: label,
                                              url: file.url,
                                              storagePath:
                                                file.storagePath || `attachments/${file.fileName}`,
                                              contentType: file.mimeType || 'application/octet-stream',
                                              sizeBytes: file.sizeBytes || 0,
                                              source:
                                                file.source === 'firebase'
                                                  ? ('firebase' as const)
                                                  : ('server' as const),
                                              order: formAttachmentsRef.current.length,
                                              uploadedAt: new Date(
                                                file.uploadedAtMs || Date.now()
                                              ).toISOString(),
                                            },
                                          ];
                                      formAttachmentsRef.current = nextAttachments;
                                      setFormAttachments(nextAttachments);
                                      setPhotoActionNotice(
                                        isAttached
                                          ? lang === 'ar'
                                            ? 'تمت إزالة الملف من المرفقات.'
                                            : 'Removed file from attachments. Click Save Product to persist.'
                                          : lang === 'ar'
                                          ? 'تم إرفاق الملف من المكتبة. اضغط حفظ المنتج لتثبيته.'
                                          : 'Attached file from media library. Click Save Product to persist.'
                                      );
                                    }
                                  }}
                                  title={label}
                                  className={`w-full relative rounded-xl overflow-hidden border p-1 bg-[#F8FAFC] cursor-pointer transition-all text-left ${
                                    isAttached
                                      ? 'border-[#007AFF] ring-2 ring-[#007AFF]/25 bg-[#EAF3FF]'
                                      : 'border-[#DCE5F0] hover:border-[#007AFF]'
                                  }`}
                                >
                                  <div className="aspect-square w-full bg-white rounded-lg overflow-hidden flex items-center justify-center">
                                    {isImage ? (
                                      <LazyImage
                                        src={file.url}
                                        alt={label}
                                        width={96}
                                        height={96}
                                        responsiveSizes="96px"
                                        priority={true}
                                        loading="lazy"
                                        wrapperClassName="w-full h-full flex items-center justify-center"
                                        className="w-full h-full object-contain p-1"
                                      />
                                    ) : (
                                      <div className="flex flex-col items-center justify-center gap-1 p-1.5 text-center w-full">
                                        <FileText className="w-6 h-6 text-[#007AFF]" />
                                        <span className="text-[9px] font-semibold text-[#334155] line-clamp-2 break-all leading-tight">
                                          {label}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                  <div className="mt-1 flex items-center justify-between gap-1 px-0.5">
                                    <span className="text-[9px] font-mono text-[#64748B] truncate">
                                      {file.sizeBytes > 0
                                        ? `${Math.max(1, Math.round(file.sizeBytes / 1024))}KB`
                                        : file.source === 'firebase'
                                        ? 'CLOUD'
                                        : 'FILE'}
                                    </span>
                                    {isAttached ? (
                                      <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#007AFF] text-white flex-shrink-0">
                                        <Check className="w-2.5 h-2.5" />
                                      </span>
                                    ) : (
                                      file.source === 'attachment' && (
                                        <span className="text-[8px] font-bold uppercase tracking-wide text-[#0369A1] shrink-0">
                                          FILE
                                        </span>
                                      )
                                    )}
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  data-testid={`admin-media-library-attach-multi-${file.fileName}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setBulkAttachMediaItem(file);
                                  }}
                                  title={
                                    lang === 'ar'
                                      ? `إرفاق "${label}" بعدة منتجات`
                                      : `Attach "${label}" to multiple products`
                                  }
                                  aria-label={
                                    lang === 'ar'
                                      ? `إرفاق ${label} بعدة منتجات`
                                      : `Attach ${label} to multiple products`
                                  }
                                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-lg bg-white/95 hover:bg-[#007AFF] text-[#007AFF] hover:text-white border border-[#DCE5F0] shadow-xs flex items-center justify-center cursor-pointer transition-colors opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                                >
                                  <Link2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Add by Local Path input */}
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    data-testid="admin-add-image-url-input"
                    placeholder={
                      lang === 'ar'
                        ? 'أو أدخل مسار صورة محلي (/images/... أو /api/catalog/media/...)'
                        : 'Or enter local image path (/images/... or /api/catalog/media/...)'
                    }
                    value={newImageUrl}
                    onChange={(e) => setNewImageUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddImageUrl();
                      }
                    }}
                    className="flex-1 bg-white border border-[#DCE5F0] rounded-xl px-3 py-1.5 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                  <button
                    type="button"
                    data-testid="admin-add-image-url-btn"
                    onClick={handleAddImageUrl}
                    className="px-3 py-1.5 bg-white border border-[#DCE5F0] hover:bg-[#EAF3FF] text-[#172033] hover:text-[#007AFF] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                  >
                    {lang === 'ar' ? 'إضافة المسار' : 'Add Path'}
                  </button>
                </div>
              </div>

              {/* Product Attachments (Manuals, Spec Sheets & Documents) */}
              <div
                data-testid="admin-product-attachments-section"
                className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#DCE5F0] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-[#172033] block">
                      {lang === 'ar'
                        ? `الملفات والمستندات المرفقة (${formAttachments.length})`
                        : `Product Attachments & Manuals (${formAttachments.length})`}
                    </span>
                    <span className="text-[10px] text-[#64748B] font-medium">
                      {lang === 'ar'
                        ? `تُرفع إلى products/${activeProductId}/attachments/ وتُحفظ مع المنتج`
                        : `Stored in Firebase Storage (products/${activeProductId}/attachments/) & linked in Firestore`}
                    </span>
                  </div>

                  <div className="shrink-0">
                    <input
                      ref={attachmentInputRef}
                      type="file"
                      multiple
                      disabled={isUploadingAttachment}
                      data-testid="admin-attachment-file-input"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.zip,.json,.jpg,.jpeg,.png,.webp"
                      onChange={handleAttachmentFileInputChange}
                      className="sr-only"
                    />
                    <button
                      type="button"
                      disabled={isUploadingAttachment}
                      data-testid="admin-attachment-browse-btn"
                      onClick={() => attachmentInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'رفع مرفقات' : 'Upload Files'}</span>
                    </button>
                  </div>
                </div>

                {attachmentUploadProgress && (
                  <div
                    role="status"
                    data-testid="admin-attachment-progress"
                    className="p-3 rounded-xl bg-[#EAF3FF] border border-[#BAE6FD] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-[#0369A1] font-semibold">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#007AFF] shrink-0" />
                        <span className="truncate">
                          {attachmentUploadProgress.totalFiles > 1
                            ? `[${attachmentUploadProgress.currentIndex}/${attachmentUploadProgress.totalFiles}] `
                            : ''}
                          {attachmentUploadProgress.fileName}
                        </span>
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono tabular-nums font-bold text-[#007AFF]">
                          {attachmentUploadProgress.percent}%
                        </span>
                        <button
                          type="button"
                          data-testid="admin-attachment-cancel-btn"
                          onClick={handleCancelActiveAttachmentBatch}
                          aria-label={lang === 'ar' ? 'إلغاء رفع المرفقات' : 'Cancel attachment upload'}
                          className="px-2 py-0.5 rounded-lg bg-white hover:bg-red-50 border border-[#BAE6FD] text-[11px] font-bold text-[#DC2626] inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <X className="w-3 h-3" />
                          <span>{lang === 'ar' ? 'إلغاء' : 'Cancel'}</span>
                        </button>
                      </div>
                    </div>
                    <div className="w-full h-2 rounded-full bg-white overflow-hidden">
                      <div
                        className="h-full bg-[#007AFF] rounded-full transition-[width] duration-150"
                        style={{ width: `${attachmentUploadProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}

                {attachmentUploadError && (
                  <div
                    role="alert"
                    data-testid="admin-attachment-error"
                    className="p-3 rounded-xl bg-red-50 border border-red-200 text-[#DC2626] text-xs space-y-2"
                  >
                    <div className="flex items-start gap-2 font-semibold">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="space-y-1 flex-1 min-w-0">
                        <p>{attachmentUploadError}</p>
                        {attachmentUploadFailures.length > 0 && (
                          <ul className="space-y-0.5 text-[11px] font-normal text-[#991B1B]">
                            {attachmentUploadFailures.map((fail, idx) => (
                              <li key={`${fail.fileName}-${idx}`} className="truncate">
                                <span className="font-mono font-bold">{fail.fileName}</span>: {fail.message}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                    {attachmentUploadFailures.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          data-testid="admin-attachment-retry-btn"
                          onClick={() =>
                            void executeAttachmentUploadBatch(
                              attachmentUploadFailures.map((f) => f.file)
                            )
                          }
                          className="px-3 py-1 rounded-lg bg-white hover:bg-red-100/60 border border-red-200 text-xs font-bold text-[#DC2626] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>
                            {attachmentUploadFailures.length > 1
                              ? lang === 'ar'
                                ? `إعادة رفع (${attachmentUploadFailures.length})`
                                : `Retry Failed (${attachmentUploadFailures.length})`
                              : lang === 'ar'
                              ? 'إعادة المحاولة'
                              : 'Retry Upload'}
                          </span>
                        </button>
                        <button
                          type="button"
                          data-testid="admin-attachment-server-fallback-btn"
                          onClick={() =>
                            void executeAttachmentUploadBatch(
                              attachmentUploadFailures.map((f) => f.file),
                              { mode: 'server' }
                            )
                          }
                          className="px-3 py-1 rounded-lg bg-white hover:bg-[#EAF3FF] border border-[#DCE5F0] text-xs font-bold text-[#007AFF] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Server className="w-3 h-3" />
                          <span>
                            {lang === 'ar' ? 'الرفع عبر خادم المتجر' : 'Upload via Store Server'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {formAttachments.length > 0 ? (
                  <div className="space-y-2" data-testid="admin-attachments-list">
                    {formAttachments.map((att, idx) => (
                      <div
                        key={att.id || `${att.url}-${idx}`}
                        data-testid={`admin-attachment-row-${idx}`}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-[#DCE5F0]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="w-8 h-8 rounded-lg bg-[#EAF3FF] text-[#007AFF] flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-[#172033] truncate">
                              {att.name}
                            </div>
                            <div className="text-[10px] text-[#64748B] font-mono truncate">
                              {att.sizeBytes ? `${formatFileSize(att.sizeBytes)} · ` : ''}
                              {att.storagePath || att.url}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <a
                            href={att.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${att.name}`}
                            className="p-1.5 rounded-lg bg-[#F8FAFC] hover:bg-[#EAF3FF] border border-[#DCE5F0] text-[#007AFF]"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveAttachment(idx, idx - 1)}
                            aria-label={`Move ${att.name} up`}
                            className="p-1.5 rounded-lg bg-[#F8FAFC] border border-[#DCE5F0] text-[#475569] hover:text-[#007AFF] disabled:opacity-35 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === formAttachments.length - 1}
                            onClick={() => handleMoveAttachment(idx, idx + 1)}
                            aria-label={`Move ${att.name} down`}
                            className="p-1.5 rounded-lg bg-[#F8FAFC] border border-[#DCE5F0] text-[#475569] hover:text-[#007AFF] disabled:opacity-35 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(idx)}
                            data-testid={`admin-remove-attachment-${idx}`}
                            aria-label={`Remove ${att.name}`}
                            className="p-1.5 rounded-lg bg-[#F8FAFC] hover:bg-red-50 border border-[#DCE5F0] text-[#DC2626] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#64748B] text-center py-1">
                    {lang === 'ar'
                      ? 'لا توجد ملفات أو أدلة PDF مرفقة بهذا المنتج بعد.'
                      : 'No PDF manuals, spec sheets, or attachments uploaded yet.'}
                  </p>
                )}
              </div>

              {/* Capacity & Pricing (RAM / ROM) */}
              <div
                className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#DCE5F0] space-y-3.5"
                data-testid="admin-capacity-pricing-section"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-[#007AFF]" />
                    <span className="text-xs font-bold text-[#172033]">
                      {lang === 'ar'
                        ? `السعة والأسعار (RAM / ROM) (${formCapacityVariants.length})`
                        : `Capacity & Pricing (RAM / ROM) (${formCapacityVariants.length})`}
                    </span>
                  </div>
                  <span className="text-[10px] text-[#64748B] font-medium">
                    {lang === 'ar'
                      ? 'خيارات التخزين والذاكرة مع السعر والمخزون لكل فئة'
                      : 'Configure storage/RAM tiers with tier-specific pricing & SKU'}
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {['128GB', '256GB', '512GB', '1TB', '8GB / 256GB'].map((capPreset) => {
                      const alreadyAdded = formCapacityVariants.some(
                        (c) => c.name.trim().toLowerCase() === capPreset.toLowerCase()
                      );
                      return (
                        <button
                          key={capPreset}
                          type="button"
                          onClick={() => handleAddCapacity(capPreset)}
                          disabled={alreadyAdded}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                            alreadyAdded
                              ? 'bg-[#EAF3FF] border-[#007AFF]/40 text-[#007AFF] opacity-60 cursor-default'
                              : 'bg-white border-[#DCE5F0] text-[#475569] hover:border-[#007AFF] hover:text-[#007AFF]'
                          }`}
                        >
                          + {capPreset}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      data-testid="admin-new-capacity-input"
                      placeholder={
                        lang === 'ar'
                          ? 'مثال: 128GB أو 8GB / 256GB'
                          : 'Add capacity tier (e.g. 128GB, 256GB, 12GB / 512GB)'
                      }
                      value={newCapacityInput}
                      onChange={(e) => setNewCapacityInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCapacity();
                        }
                      }}
                      className="flex-1 bg-white border border-[#DCE5F0] rounded-xl px-3 py-1.5 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                    />
                    <button
                      type="button"
                      data-testid="admin-add-capacity-btn"
                      onClick={() => handleAddCapacity()}
                      className="px-3.5 py-1.5 bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-bold rounded-xl cursor-pointer transition-colors flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'إضافة سعة' : '+ Add Capacity'}</span>
                    </button>
                  </div>
                </div>

                {formCapacityVariants.length > 0 ? (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                    {formCapacityVariants.map((cap, idx) => (
                      <div
                        key={cap.id}
                        data-testid={`admin-capacity-row-${idx}`}
                        className="p-2.5 rounded-xl bg-white border border-[#DCE5F0] grid grid-cols-12 gap-2 items-center"
                      >
                        <div className="col-span-12 sm:col-span-4">
                          <label className="text-[10px] text-[#64748B] font-semibold block mb-0.5">
                            {lang === 'ar' ? 'السعة (RAM / ROM)' : 'Capacity Label'}
                          </label>
                          <input
                            type="text"
                            data-testid={`admin-capacity-name-${idx}`}
                            value={cap.name}
                            onChange={(e) => handleUpdateCapacity(idx, { name: e.target.value })}
                            placeholder="e.g. 256GB"
                            className="w-full bg-[#F8FAFC] border border-[#DCE5F0] rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#172033] focus:outline-none focus:border-[#007AFF]"
                          />
                        </div>

                        <div className="col-span-4 sm:col-span-3">
                          <label className="text-[10px] text-[#64748B] font-semibold block mb-0.5">
                            {lang === 'ar' ? 'السعر ($)' : 'Price ($)'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            data-testid={`admin-capacity-price-${idx}`}
                            value={cap.price}
                            onChange={(e) => {
                              const n = e.target.value === '' ? 0 : Number(e.target.value);
                              handleUpdateCapacity(idx, {
                                price: Number.isFinite(n) ? Math.max(0, n) : 0,
                              });
                            }}
                            className="w-full bg-[#F8FAFC] border border-[#DCE5F0] rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-[#007AFF] focus:outline-none focus:border-[#007AFF]"
                          />
                        </div>

                        <div className="col-span-4 sm:col-span-2">
                          <label className="text-[10px] text-[#64748B] font-semibold block mb-0.5">
                            {lang === 'ar' ? 'المخزون' : 'Stock'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            data-testid={`admin-capacity-stock-${idx}`}
                            value={cap.stock}
                            onChange={(e) => {
                              const n = e.target.value === '' ? 0 : Number(e.target.value);
                              handleUpdateCapacity(idx, {
                                stock: Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0,
                              });
                            }}
                            className="w-full bg-[#F8FAFC] border border-[#DCE5F0] rounded-lg px-2 py-1.5 text-xs font-mono text-[#172033] focus:outline-none focus:border-[#007AFF]"
                          />
                        </div>

                        <div className="col-span-3 sm:col-span-2">
                          <label className="text-[10px] text-[#64748B] font-semibold block mb-0.5">
                            SKU
                          </label>
                          <input
                            type="text"
                            data-testid={`admin-capacity-sku-${idx}`}
                            value={cap.sku}
                            onChange={(e) => handleUpdateCapacity(idx, { sku: e.target.value })}
                            placeholder={formSku || 'SKU'}
                            className="w-full bg-[#F8FAFC] border border-[#DCE5F0] rounded-lg px-2 py-1.5 text-[11px] font-mono text-[#172033] focus:outline-none focus:border-[#007AFF]"
                          />
                        </div>

                        <div className="col-span-1 flex justify-end pt-3.5">
                          <button
                            type="button"
                            onClick={() => handleRemoveCapacity(idx)}
                            data-testid={`admin-remove-capacity-${idx}`}
                            className="p-1.5 rounded-lg bg-[#F5F8FC] hover:bg-red-50 border border-[#DCE5F0] text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                            title="Remove capacity tier"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#64748B] text-center py-1.5">
                    {lang === 'ar'
                      ? 'لا توجد فئات سعة مضافة (يستخدم السعر الأساسي للمنتج).'
                      : 'No separate RAM/ROM tiers configured yet (product uses its base price).'}
                  </p>
                )}
              </div>

              {/* Color Variants & Dedicated Per-Color Images */}
              <div
                className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#DCE5F0] space-y-3.5"
                data-testid="admin-color-variants-section"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Palette className="w-4 h-4 text-[#007AFF]" />
                    <span className="text-xs font-bold text-[#172033]">
                      {lang === 'ar'
                        ? `متغيرات الألوان وصور كل لون (${formColorVariants.length})`
                        : `Color Variants (${formColorVariants.length})`}
                    </span>
                  </div>
                  <span className="text-[10px] text-[#64748B] font-medium">
                    {lang === 'ar'
                      ? 'أضف اسم اللون وصورته المخصصة وتعديل السعر الاختياري'
                      : 'Assign color name, swatch color, dedicated image & optional price adjustment'}
                  </span>
                </div>

                {/* Quick Presets + Custom Color Input + "+ Add Color" Button */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {['Desert Titanium', 'Natural Titanium', 'White Titanium', 'Black Titanium'].map(
                      (preset) => {
                        const alreadyAdded = formColorVariants.some(
                          (row) => row.color.trim().toLowerCase() === preset.toLowerCase()
                        );
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => handleAddColor(preset)}
                            disabled={alreadyAdded}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                              alreadyAdded
                                ? 'bg-[#EAF3FF] border-[#007AFF]/40 text-[#007AFF] opacity-60 cursor-default'
                                : 'bg-white border-[#DCE5F0] text-[#475569] hover:border-[#007AFF] hover:text-[#007AFF]'
                            }`}
                          >
                            + {preset}
                          </button>
                        );
                      }
                    )}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      data-testid="admin-new-color-input"
                      placeholder={
                        lang === 'ar'
                          ? 'اسم اللون (مثال: White Titanium, Black, Midnight)'
                          : 'Color name (e.g. Desert Titanium, Burgundy, Black)'
                      }
                      value={newColorInput}
                      onChange={(e) => setNewColorInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddColor();
                        }
                      }}
                      className="flex-1 bg-white border border-[#DCE5F0] rounded-xl px-3 py-1.5 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                    />
                    <button
                      type="button"
                      data-testid="admin-add-color-btn"
                      onClick={() => handleAddColor()}
                      className="px-3.5 py-1.5 bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-bold rounded-xl cursor-pointer transition-colors flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? '+ إضافة لون' : '+ Add Color'}</span>
                    </button>
                  </div>
                </div>

                {colorUploadError && (
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-[#DC2626] text-[11px] font-semibold">
                    {colorUploadError}
                  </div>
                )}

                {formColorVariants.length > 0 ? (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto pr-0.5">
                    {formColorVariants.map((row, idx) => {
                      const previewSrc =
                        row.image || formImages[0] || DEFAULT_FULL_RES_FALLBACK_IMAGE;
                      const hasCustomImg = Boolean(row.image && row.image.trim());
                      const priceAdjValue =
                        typeof row.priceAdjustment === 'number' && Number.isFinite(row.priceAdjustment)
                          ? row.priceAdjustment
                          : 0;

                      return (
                        <div
                          key={`${row.id || 'color'}-${idx}`}
                          data-testid={`admin-color-row-${idx}`}
                          className="p-3 rounded-xl bg-white border border-[#DCE5F0] space-y-2.5 shadow-2xs"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                            {/* Square Thumbnail Preview */}
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <div className="w-12 h-12 rounded-xl border border-[#DCE5F0] bg-[#F8FAFC] overflow-hidden flex items-center justify-center p-1">
                                <LazyImage
                                  src={previewSrc}
                                  alt={row.color || `Color ${idx + 1}`}
                                  width={48}
                                  height={48}
                                  responsiveSizes="48px"
                                  priority={true}
                                  loading="lazy"
                                  wrapperClassName="w-full h-full flex items-center justify-center"
                                  className="w-full h-full object-contain"
                                />
                              </div>

                              {/* Optional Fallback Hex Swatch Picker */}
                              <div className="flex flex-col items-center gap-0.5">
                                <input
                                  type="color"
                                  aria-label={`Hex swatch for ${row.color || `color ${idx + 1}`}`}
                                  data-testid={`admin-color-hex-${idx}`}
                                  value={/^#[0-9a-fA-F]{6}$/.test(row.hex || '') ? row.hex : '#0A0F2C'}
                                  onChange={(e) =>
                                    handleUpdateColorVariant(idx, { hex: e.target.value })
                                  }
                                  className="w-7 h-7 rounded-lg border border-[#DCE5F0] cursor-pointer p-0.5 bg-white"
                                />
                                <span className="text-[9px] text-[#64748B] font-mono">HEX</span>
                              </div>
                            </div>

                            {/* Color Name & Per-Color Image URL + Upload + Delete */}
                            <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                              <div className="sm:col-span-4">
                                <label className="text-[10px] text-[#64748B] font-semibold block mb-0.5">
                                  {lang === 'ar' ? 'اسم اللون *' : 'Color Name *'}
                                </label>
                                <input
                                  type="text"
                                  data-testid={`admin-color-label-${idx}`}
                                  value={row.color}
                                  onChange={(e) =>
                                    handleUpdateColorVariant(idx, { color: e.target.value })
                                  }
                                  placeholder="e.g. Black, Desert Titanium"
                                  className="w-full bg-[#F8FAFC] border border-[#DCE5F0] rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#172033] focus:outline-none focus:border-[#007AFF]"
                                />
                              </div>

                              <div className="sm:col-span-8">
                                <label className="text-[10px] text-[#64748B] font-semibold block mb-0.5">
                                  {lang === 'ar' ? 'صورة اللون (رابط أو رفع)' : 'Color Image (URL or Upload)'}
                                </label>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    data-testid={`admin-color-image-url-${idx}`}
                                    value={row.image || ''}
                                    onChange={(e) =>
                                      handleUpdateColorVariant(idx, {
                                        image: e.target.value,
                                      })
                                    }
                                    placeholder={
                                      lang === 'ar'
                                        ? 'مسار صورة محلية لهذا اللون (/images/...)'
                                        : '/images/... local image path for this color'
                                    }
                                    className="flex-1 bg-[#FFFFFF] border border-[#DCE5F0] rounded-lg px-2.5 py-1.5 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                                  />

                                  <label
                                    className="px-2.5 py-1.5 rounded-lg bg-[#EAF3FF] hover:bg-[#007AFF] text-[#007AFF] hover:text-white border border-[#BAE6FD] text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors flex-shrink-0"
                                    title={lang === 'ar' ? 'رفع صورة لهذا اللون' : 'Upload image for this color'}
                                  >
                                    {colorUploadProgress?.index === idx ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <ImagePlus className="w-3.5 h-3.5" />
                                    )}
                                    <span className="hidden md:inline font-mono tabular-nums">
                                      {colorUploadProgress?.index === idx
                                        ? `${colorUploadProgress.percent}%`
                                        : lang === 'ar'
                                        ? 'رفع'
                                        : 'Upload'}
                                    </span>
                                    <input
                                      type="file"
                                      accept="image/png, image/jpeg, image/webp"
                                      className="hidden"
                                      onChange={(e) => handleColorFileUpload(idx, e)}
                                    />
                                  </label>

                                  {colorSelectableMediaFiles.length > 0 && (
                                    <button
                                      type="button"
                                      data-testid={`admin-color-pick-library-${idx}`}
                                      onClick={() =>
                                        setActiveColorMediaPickerIdx((prev) => (prev === idx ? null : idx))
                                      }
                                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors flex-shrink-0 ${
                                        activeColorMediaPickerIdx === idx
                                          ? 'bg-[#007AFF] text-white border-[#007AFF]'
                                          : 'bg-[#F8FAFC] hover:bg-[#EAF3FF] text-[#475569] hover:text-[#007AFF] border-[#DCE5F0]'
                                      }`}
                                      title={lang === 'ar' ? 'اختر من المكتبة' : 'Choose from uploaded media'}
                                    >
                                      <Images className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  {hasCustomImg && (
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateColorVariant(idx, { image: '' })}
                                      className="p-1.5 rounded-lg bg-[#F5F8FC] hover:bg-slate-200 border border-[#DCE5F0] text-[#64748B] cursor-pointer"
                                      title="Clear dedicated image (revert to main image)"
                                      aria-label={`Clear dedicated image for color ${row.color || idx + 1}`}
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => handleRemoveColor(idx)}
                                    data-testid={`admin-remove-color-${idx}`}
                                    className="p-1.5 rounded-lg bg-[#F5F8FC] hover:bg-red-50 border border-[#DCE5F0] text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                                    title="Remove color variant"
                                    aria-label={`Remove color ${row.color || idx + 1}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>

                          {activeColorMediaPickerIdx === idx && colorSelectableMediaFiles.length > 0 && (
                            <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#DCE5F0] space-y-2">
                              <div className="flex items-center justify-between text-[11px] font-semibold text-[#475569]">
                                <span>
                                  {lang === 'ar'
                                    ? `اختر صورة للون ${row.color || idx + 1}`
                                    : `Select uploaded photo for ${row.color || `Color ${idx + 1}`}`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setActiveColorMediaPickerIdx(null)}
                                  className="text-[#64748B] hover:text-[#172033] cursor-pointer"
                                  aria-label="Close color media picker"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 max-h-36 overflow-y-auto">
                                {colorSelectableMediaFiles.map((file) => (
                                  <button
                                    key={file.url}
                                    type="button"
                                    onClick={() => {
                                      handleUpdateColorVariant(idx, { image: file.url });
                                      setActiveColorMediaPickerIdx(null);
                                    }}
                                    className={`aspect-square rounded-lg border p-1 bg-white overflow-hidden cursor-pointer ${
                                      row.image === file.url
                                        ? 'border-[#007AFF] ring-2 ring-[#007AFF]/25'
                                        : 'border-[#DCE5F0] hover:border-[#007AFF]'
                                    }`}
                                  >
                                    <LazyImage
                                      src={file.url}
                                      alt={file.fileName}
                                      width={56}
                                      height={56}
                                      responsiveSizes="56px"
                                      priority={true}
                                      loading="lazy"
                                      wrapperClassName="w-full h-full flex items-center justify-center"
                                      className="w-full h-full object-contain"
                                    />
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Optional Price Adjustment + Available Capacities + Legacy Per-Color Stock/SKU */}
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-[#F1F5F9] items-center">
                            <div className="sm:col-span-4 flex items-center gap-2">
                              <label
                                htmlFor={`color-price-adj-${idx}`}
                                className="text-[11px] font-semibold text-[#475569] whitespace-nowrap"
                              >
                                {lang === 'ar' ? 'تعديل السعر ($):' : 'Price Adj ($):'}
                              </label>
                              <input
                                id={`color-price-adj-${idx}`}
                                type="number"
                                step="any"
                                data-testid={`admin-color-price-adj-${idx}`}
                                value={priceAdjValue}
                                onChange={(e) => {
                                  const n = e.target.value === '' ? 0 : Number(e.target.value);
                                  handleUpdateColorVariant(idx, {
                                    priceAdjustment: Number.isFinite(n) ? n : 0,
                                  });
                                }}
                                placeholder="0"
                                className="w-24 bg-[#F8FAFC] border border-[#DCE5F0] rounded-lg px-2 py-1 text-xs font-mono font-bold text-[#172033] focus:outline-none focus:border-[#007AFF]"
                              />
                            </div>

                            {formCapacityVariants.length > 0 ? (
                              <div className="sm:col-span-8 flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-semibold text-[#64748B] mr-1">
                                  {lang === 'ar' ? 'السعات المتوفرة:' : 'Available Capacities:'}
                                </span>
                                {formCapacityVariants.map((cap) => {
                                  const isChecked =
                                    !row.availableCapacities ||
                                    row.availableCapacities.length === 0 ||
                                    row.availableCapacities.includes(cap.id);
                                  return (
                                    <label
                                      key={cap.id}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors ${
                                        isChecked
                                          ? 'bg-[#EAF3FF] border-[#007AFF]/40 text-[#007AFF]'
                                          : 'bg-white border-[#DCE5F0] text-[#64748B]'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => handleToggleColorCapacity(idx, cap.id)}
                                        className="accent-[#007AFF] w-3 h-3"
                                      />
                                      <span>{cap.name || 'Tier'}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="sm:col-span-8 flex items-center justify-end">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                                    hasCustomImg
                                      ? 'bg-emerald-50 text-[#16A34A] border border-emerald-200'
                                      : 'bg-slate-100 text-[#64748B]'
                                  }`}
                                >
                                  {hasCustomImg ? 'Dedicated Image' : 'Uses Main Image Fallback'}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#64748B] text-center py-2">
                    {lang === 'ar'
                      ? 'لا توجد ألوان مضافة. أضف لوناً لربطه بصورة مخصصة.'
                      : 'No color variants configured yet. Click "+ Add Color" above to assign color options and images.'}
                  </p>
                )}
              </div>

              {/* Technical Specifications Custom Builder */}
              <div className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#DCE5F0] space-y-3">
                <span className="text-xs font-bold text-[#172033] block">
                  Technical Specifications (Custom Key-Value)
                </span>

                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {formSpecs.map((sp, i) => (
                    <div key={i} className="flex items-center justify-between text-xs p-2 bg-white border border-[#DCE5F0] rounded-lg">
                      <span>
                        <strong className="text-[#007AFF]">{sp.label}:</strong> {sp.value}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveSpec(i)}
                        aria-label={`Remove specification ${sp.label}`}
                        className="text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Spec (e.g. Battery, RAM, Screen)"
                    value={specLabel}
                    onChange={(e) => setSpecLabel(e.target.value)}
                    className="flex-1 bg-white border border-[#DCE5F0] rounded-xl px-3 py-1.5 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                  <input
                    type="text"
                    placeholder="Value (e.g. 5000 mAh, 16GB)"
                    value={specValue}
                    onChange={(e) => setSpecValue(e.target.value)}
                    className="flex-1 bg-white border border-[#DCE5F0] rounded-xl px-3 py-1.5 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                  <button
                    type="button"
                    onClick={handleAddSpec}
                    className="px-3 py-1.5 bg-[#007AFF] text-white font-bold text-xs rounded-xl hover:bg-[#0066D6]"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Toggles */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs pt-2">
                <label className="flex items-center gap-2 cursor-pointer text-[#172033]">
                  <input
                    type="checkbox"
                    checked={formIsOffer}
                    onChange={(e) => setFormIsOffer(e.target.checked)}
                    className="rounded accent-[#007AFF] w-4 h-4"
                  />
                  <span>Special Offer 🔥</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-[#172033]">
                  <input
                    type="checkbox"
                    checked={formIsFeatured}
                    onChange={(e) => setFormIsFeatured(e.target.checked)}
                    className="rounded accent-[#007AFF] w-4 h-4"
                  />
                  <span>Featured ⭐</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-[#172033]">
                  <input
                    type="checkbox"
                    checked={formIsNewArrival}
                    onChange={(e) => setFormIsNewArrival(e.target.checked)}
                    className="rounded accent-[#007AFF] w-4 h-4"
                  />
                  <span>New Arrival 🚀</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-[#172033]">
                  <input
                    type="checkbox"
                    checked={formIsBestSeller}
                    onChange={(e) => setFormIsBestSeller(e.target.checked)}
                    className="rounded accent-[#007AFF] w-4 h-4"
                  />
                  <span>Bestseller 👑</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-[#172033]">
                  <input
                    type="checkbox"
                    checked={formIsPublished}
                    onChange={(e) => setFormIsPublished(e.target.checked)}
                    className="rounded accent-[#007AFF] w-4 h-4"
                  />
                  <span>Published (Live)</span>
                </label>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#DCE5F0]">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleCloseModal}
                  className="px-5 py-2.5 rounded-xl bg-[#F5F8FC] border border-[#DCE5F0] text-[#172033] text-xs font-semibold hover:bg-slate-200 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || isUploadingAny}
                  data-testid="admin-save-product-btn"
                  className="px-6 py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-black shadow-xs cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center gap-2"
                >
                  {(isSaving || isUploadingAny) && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {isUploadingAny
                      ? lang === 'ar'
                        ? 'جارٍ رفع الملفات...'
                        : 'Uploading Files...'
                      : isSaving
                      ? lang === 'ar'
                        ? 'جارٍ الحفظ...'
                        : 'Saving...'
                      : 'Save Product'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingDelete)}
        lang={lang}
        title={lang === 'ar' ? 'حذف المنتج' : 'Delete Product'}
        message={
          pendingDelete
            ? lang === 'ar'
              ? `هل أنت متأكد من حذف المنتج "${pendingDelete.name}" من قاعدة البيانات؟`
              : `Are you sure you want to delete "${pendingDelete.name}" from the live catalog?`
            : ''
        }
        confirmLabel={lang === 'ar' ? 'حذف المنتج' : 'Delete Product'}
        onConfirm={confirmDeleteProduct}
        onCancel={() => setPendingDelete(null)}
      />

      <BulkAttachMediaModal
        isOpen={Boolean(bulkAttachMediaItem)}
        lang={lang}
        mediaItem={bulkAttachMediaItem}
        products={products || []}
        onClose={() => setBulkAttachMediaItem(null)}
        onCompleted={(summary) => {
          refreshData();
          if (summary.attachedCount > 0 && summary.failedNames.length === 0) {
            setPhotoActionNotice(
              lang === 'ar'
                ? `تم إرفاق الملف بـ ${summary.attachedCount} منتج بنجاح.`
                : `Attached media item to ${summary.attachedCount} product${
                    summary.attachedCount === 1 ? '' : 's'
                  }.`
            );
          }
        }}
      />
    </div>
  );
};
