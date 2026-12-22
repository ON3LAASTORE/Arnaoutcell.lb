import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Edit2,
  Eye,
  EyeOff,
  Loader2,
  Package,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import { useAdmin } from '../../context/AdminContext';
import {
  BundleDefinition,
  BundleHeroImageKey,
  CURATED_BUNDLES,
  calculateBundlePricing,
  formatUsdPrice,
  generateBundleId,
  isSafeBundleImageUrl,
  resolveBundlesFromCatalog,
} from '../../utils/bundleHelpers';
import {
  getInitialBundleDefinitions,
  loadCatalogBundles,
  saveCatalogBundles,
} from '../../services/bundleConfigService';
import { ConfirmDialog } from '../ConfirmDialog';
import { DEFAULT_FULL_RES_FALLBACK_IMAGE } from '../../utils/imageResolutionHelpers';
import bundleIphonePackImg from '../../assets/images/bundle_iphone_pack_1797884018580.jpg';
import bundleMacbookPackImg from '../../assets/images/bundle_macbook_pack_1797884018071.jpg';

const HERO_PRESETS: ReadonlyArray<{
  key: BundleHeroImageKey;
  labelEn: string;
  labelAr: string;
  image: string;
}> = [
  {
    key: 'iphone_pack',
    labelEn: 'iPhone Pack',
    labelAr: 'باقة آيفون',
    image: bundleIphonePackImg,
  },
  {
    key: 'macbook_pack',
    labelEn: 'MacBook Pro Pack',
    labelAr: 'باقة ماك بوك برو',
    image: bundleMacbookPackImg,
  },
  {
    key: 'galaxy_pack',
    labelEn: 'Flagship Phone',
    labelAr: 'هاتف رائد',
    image: '/images/flagship_phone_studio_1796822590299.jpg',
  },
  {
    key: 'macbook_air_pack',
    labelEn: 'MacBook Air',
    labelAr: 'ماك بوك إير',
    image: '/images/cat_banner_laptops_1794926015514.jpg',
  },
];

const HERO_IMAGE_MAP: Record<BundleHeroImageKey, string> = {
  iphone_pack: bundleIphonePackImg,
  macbook_pack: bundleMacbookPackImg,
  galaxy_pack: '/images/flagship_phone_studio_1796822590299.jpg',
  macbook_air_pack: '/images/cat_banner_laptops_1794926015514.jpg',
};

interface BundleDraft {
  id: string;
  isNew: boolean;
  category: 'phones' | 'macbooks';
  titleEn: string;
  titleAr: string;
  subtitleEn: string;
  subtitleAr: string;
  baseProductId: string;
  accessoryProductIds: string[];
  maxAccessoryDiscountPct: number;
  heroImageKey: BundleHeroImageKey;
  customHeroImageUrl: string;
  enabled: boolean;
}

function createEmptyDraft(defaultBaseProductId = ''): BundleDraft {
  return {
    id: '',
    isNew: true,
    category: 'phones',
    titleEn: '',
    titleAr: '',
    subtitleEn: '',
    subtitleAr: '',
    baseProductId: defaultBaseProductId,
    accessoryProductIds: [],
    maxAccessoryDiscountPct: 20,
    heroImageKey: 'iphone_pack',
    customHeroImageUrl: '',
    enabled: true,
  };
}

function draftFromDefinition(def: BundleDefinition): BundleDraft {
  return {
    id: def.id,
    isNew: false,
    category: def.category,
    titleEn: def.titleEn,
    titleAr: def.titleAr,
    subtitleEn: def.subtitleEn,
    subtitleAr: def.subtitleAr,
    baseProductId: def.baseProductId,
    accessoryProductIds: [...def.accessoryProductIds],
    maxAccessoryDiscountPct: def.maxAccessoryDiscountPct,
    heroImageKey: def.heroImageKey,
    customHeroImageUrl: def.customHeroImageUrl || '',
    enabled: def.enabled !== false,
  };
}

export const AdminBundlesSection: React.FC = () => {
  const { lang, products } = useShop();
  const { requirePermission } = useAdmin();

  const [bundles, setBundles] = useState<BundleDefinition[]>(() =>
    getInitialBundleDefinitions()
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [draft, setDraft] = useState<BundleDraft | null>(null);
  const [baseSearch, setBaseSearch] = useState('');
  const [accSearch, setAccSearch] = useState('');
  const [draftError, setDraftError] = useState('');

  const [pendingDelete, setPendingDelete] = useState<BundleDefinition | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const safeProducts = useMemo(() => products || [], [products]);
  const productById = useMemo(() => {
    const map = new Map(safeProducts.map((p) => [p.id, p]));
    return map;
  }, [safeProducts]);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    loadCatalogBundles()
      .then((loaded) => {
        if (active) setBundles(loaded);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!draft) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        setDraft(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [draft, isSaving]);

  const showTempFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3500);
  };

  const ensureEditPermission = (actionEn: string, actionAr: string): boolean => {
    return requirePermission(['full_stock', 'manage_products'], {
      actionEn,
      actionAr,
    });
  };

  const persistBundles = async (nextBundles: BundleDefinition[], successMessage: string) => {
    setErrorMsg('');
    setIsSaving(true);
    const result = await saveCatalogBundles(nextBundles);
    setIsSaving(false);
    if (!result.ok) {
      setErrorMsg(result.error);
      return false;
    }
    setBundles(result.bundles);
    showTempFeedback(successMessage);
    return true;
  };

  const openCreateModal = () => {
    if (
      !ensureEditPermission('Create a new Bundle & Save pack', 'إنشاء باقة توفير جديدة')
    ) {
      return;
    }
    setBaseSearch('');
    setAccSearch('');
    setDraftError('');
    setDraft(createEmptyDraft(safeProducts[0]?.id || ''));
  };

  const openEditModal = (def: BundleDefinition) => {
    if (
      !ensureEditPermission(
        `Edit Bundle & Save pack "${def.titleEn}"`,
        `تعديل باقة التوفير "${def.titleAr || def.titleEn}"`
      )
    ) {
      return;
    }
    setBaseSearch('');
    setAccSearch('');
    setDraftError('');
    setDraft(draftFromDefinition(def));
  };

  const handleToggleEnabled = async (def: BundleDefinition) => {
    if (
      !ensureEditPermission(
        `Toggle Bundle & Save pack "${def.titleEn}"`,
        `تغيير حالة باقة التوفير "${def.titleAr || def.titleEn}"`
      )
    ) {
      return;
    }
    const nextEnabled = def.enabled === false;
    const next = bundles.map((b) =>
      b.id === def.id ? { ...b, enabled: nextEnabled } : b
    );
    await persistBundles(
      next,
      nextEnabled
        ? lang === 'ar'
          ? `تم تفعيل باقة "${def.titleAr || def.titleEn}".`
          : `Enabled "${def.titleEn}".`
        : lang === 'ar'
        ? `تم إخفاء باقة "${def.titleAr || def.titleEn}" مؤقتاً.`
        : `Hidden "${def.titleEn}" from storefront.`
    );
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= bundles.length) return;
    if (
      !ensureEditPermission('Reorder Bundle & Save packs', 'إعادة ترتيب باقات التوفير')
    ) {
      return;
    }
    const next = [...bundles];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    await persistBundles(
      next,
      lang === 'ar' ? 'تم تحديث ترتيب الباقات.' : 'Bundle order updated.'
    );
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    const next = bundles.filter((b) => b.id !== target.id);
    await persistBundles(
      next,
      lang === 'ar'
        ? `تم حذف باقة "${target.titleAr || target.titleEn}".`
        : `Deleted "${target.titleEn}".`
    );
  };

  const handleConfirmReset = async () => {
    setConfirmReset(false);
    await persistBundles(
      [...CURATED_BUNDLES],
      lang === 'ar'
        ? 'تمت استعادة الباقات الافتراضية.'
        : 'Restored default curated Bundle & Save packs.'
    );
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setDraftError('');

    const titleEn = draft.titleEn.trim();
    if (!titleEn) {
      setDraftError(lang === 'ar' ? 'عنوان الباقة بالإنجليزية مطلوب.' : 'English title is required.');
      return;
    }
    if (!draft.baseProductId) {
      setDraftError(lang === 'ar' ? 'يرجى اختيار الجهاز الرئيسي.' : 'Please select a base product.');
      return;
    }
    const cleanAccessories = Array.from(
      new Set(draft.accessoryProductIds.filter((id) => id && id !== draft.baseProductId))
    ).slice(0, 8);
    if (cleanAccessories.length === 0) {
      setDraftError(
        lang === 'ar'
          ? 'يرجى اختيار إكسسوار واحد على الأقل.'
          : 'Select at least one accessory product.'
      );
      return;
    }
    const customUrl = draft.customHeroImageUrl.trim();
    if (customUrl && !isSafeBundleImageUrl(customUrl)) {
      setDraftError(
        lang === 'ar'
          ? 'رابط الصورة غير صالح. استخدم مساراً محلياً (/images/...) أو رابط HTTPS.'
          : 'Invalid custom image URL. Use a local path (/...) or HTTPS URL.'
      );
      return;
    }

    const definition: BundleDefinition = {
      id: draft.isNew ? generateBundleId(titleEn) : draft.id,
      category: draft.category,
      titleEn,
      titleAr: draft.titleAr.trim() || titleEn,
      subtitleEn: draft.subtitleEn.trim(),
      subtitleAr: draft.subtitleAr.trim() || draft.subtitleEn.trim(),
      baseProductId: draft.baseProductId,
      accessoryProductIds: cleanAccessories,
      maxAccessoryDiscountPct: Math.max(0, Math.min(50, Math.round(draft.maxAccessoryDiscountPct))),
      heroImageKey: draft.heroImageKey,
      ...(customUrl ? { customHeroImageUrl: customUrl } : {}),
      enabled: draft.enabled,
    };

    const next = draft.isNew
      ? [...bundles, definition]
      : bundles.map((b) => (b.id === draft.id ? definition : b));

    const ok = await persistBundles(
      next,
      draft.isNew
        ? lang === 'ar'
          ? `تم إنشاء باقة "${definition.titleAr}".`
          : `Created bundle "${definition.titleEn}".`
        : lang === 'ar'
        ? `تم حفظ تعديلات "${definition.titleAr}".`
        : `Updated bundle "${definition.titleEn}".`
    );
    if (ok) {
      setDraft(null);
    }
  };

  const filteredBaseProducts = useMemo(() => {
    const q = baseSearch.trim().toLowerCase();
    return safeProducts.filter((p) => {
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
      );
    });
  }, [safeProducts, baseSearch]);

  const filteredAccessoryProducts = useMemo(() => {
    const q = accSearch.trim().toLowerCase();
    return safeProducts.filter((p) => {
      if (draft && p.id === draft.baseProductId) return false;
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
      );
    });
  }, [safeProducts, accSearch, draft]);

  const activeCount = bundles.filter((b) => b.enabled !== false).length;

  return (
    <div className="space-y-5" data-testid="admin-bundles-section">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-[#172033] flex items-center gap-2">
            <Package className="w-5 h-5 text-[#007AFF]" />
            <span>{lang === 'ar' ? 'باقات التوفير (Bundle & Save)' : 'Bundle & Save Packs'}</span>
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            {lang === 'ar'
              ? 'أنشئ وعدّل باقات الأجهزة مع الإكسسوارات المخفضة المعروضة على الصفحة الرئيسية.'
              : 'Create, reorder, and tune discounted accessory packs shown live on the homepage.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-[#007AFF] bg-[#EAF3FF] px-3 py-1.5 rounded-xl border border-[#BAE6FD]">
            {activeCount} / {bundles.length} {lang === 'ar' ? 'مفعّلة' : 'Active'}
          </span>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => {
              if (
                ensureEditPermission(
                  'Reset Bundle & Save packs to defaults',
                  'إعادة ضبط باقات التوفير للوضع الافتراضي'
                )
              ) {
                setConfirmReset(true);
              }
            }}
            className="px-3 py-2 rounded-xl bg-white border border-[#DCE5F0] hover:bg-[#F5F8FC] text-[#475569] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'استعادة الافتراضي' : 'Reset Defaults'}</span>
          </button>
          <button
            type="button"
            disabled={isSaving || bundles.length >= 24}
            onClick={openCreateModal}
            data-testid="admin-create-bundle-btn"
            className="px-3.5 py-2 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'ar' ? 'باقة جديدة' : 'New Pack'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[#16A34A] text-xs font-semibold">
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-red-50 border border-red-200 text-[#DC2626] text-xs font-semibold"
        >
          {errorMsg}
        </div>
      )}

      {/* List */}
      {isLoading ? (
        <div className="rounded-2xl border border-[#DCE5F0] bg-white py-12 flex items-center justify-center gap-2 text-xs text-[#64748B]">
          <Loader2 className="w-4 h-4 animate-spin text-[#007AFF]" />
          <span>{lang === 'ar' ? 'جارٍ تحميل الباقات...' : 'Loading Bundle & Save packs...'}</span>
        </div>
      ) : bundles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DCE5F0] bg-white py-12 text-center space-y-3">
          <Package className="w-8 h-8 text-[#94A3B8] mx-auto" />
          <p className="text-xs text-[#64748B]">
            {lang === 'ar'
              ? 'لا توجد باقات توفير بعد. أضف باقتك الأولى لتظهر في الصفحة الرئيسية.'
              : 'No Bundle & Save packs configured yet. Create your first pack to display it on the homepage.'}
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-[#007AFF] text-white text-xs font-bold cursor-pointer"
          >
            {lang === 'ar' ? 'إنشاء باقة' : 'Create Pack'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {bundles.map((def, idx) => {
            const baseProduct = productById.get(def.baseProductId);
            const [resolved] = resolveBundlesFromCatalog(safeProducts, 'all', [
              { ...def, enabled: true },
            ]);
            const pricing = resolved
              ? calculateBundlePricing(
                  resolved,
                  resolved.accessories.map((a) => a.id)
                )
              : null;
            const heroUrl = def.customHeroImageUrl || HERO_IMAGE_MAP[def.heroImageKey];
            const isEnabled = def.enabled !== false;

            return (
              <div
                key={def.id}
                data-testid={`admin-bundle-card-${def.id}`}
                className={`rounded-2xl border bg-white p-4 shadow-xs transition-all flex flex-col gap-3 ${
                  isEnabled ? 'border-[#DCE5F0]' : 'border-dashed border-slate-300 opacity-75'
                }`}
              >
                <div className="flex gap-3">
                  <div className="w-24 h-20 rounded-xl overflow-hidden bg-[#F5F8FC] border border-[#DCE5F0] shrink-0">
                    <img
                      src={heroUrl || DEFAULT_FULL_RES_FALLBACK_IMAGE}
                      alt={def.titleEn}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-black text-[#172033] leading-snug line-clamp-1">
                        {lang === 'ar' && def.titleAr ? def.titleAr : def.titleEn}
                      </h3>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          isEnabled
                            ? 'bg-emerald-50 text-[#16A34A] border border-emerald-200'
                            : 'bg-slate-100 text-[#64748B] border border-slate-200'
                        }`}
                      >
                        {isEnabled
                          ? lang === 'ar'
                            ? 'مفعّلة'
                            : 'Live'
                          : lang === 'ar'
                          ? 'مخفية'
                          : 'Hidden'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#64748B] line-clamp-1">
                      {lang === 'ar' && def.subtitleAr ? def.subtitleAr : def.subtitleEn}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold">
                      <span className="px-2 py-0.5 rounded-md bg-[#F5F8FC] border border-[#DCE5F0] text-[#334155]">
                        {def.category === 'macbooks' ? 'MacBook' : 'Smartphone'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-[#DC2626]">
                        {lang === 'ar'
                          ? `خصم حتى ${def.maxAccessoryDiscountPct}%`
                          : `Up to ${def.maxAccessoryDiscountPct}% off accessories`}
                      </span>
                      <span className="text-[#64748B]">
                        {def.accessoryProductIds.length}{' '}
                        {lang === 'ar' ? 'إكسسوارات' : 'accessories'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Product & Live Pricing Summary */}
                <div className="rounded-xl bg-[#F8FAFC] border border-[#DCE5F0] px-3 py-2 text-[11px] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#64748B] truncate">
                      {lang === 'ar' ? 'الجهاز:' : 'Base:'}{' '}
                      <strong className="text-[#172033]">
                        {baseProduct ? baseProduct.name : def.baseProductId}
                      </strong>
                    </span>
                    {pricing ? (
                      <span className="font-mono font-black text-[#007AFF] shrink-0">
                        {formatUsdPrice(pricing.bundleTotal)}{' '}
                        <span className="text-[10px] text-[#16A34A] font-bold">
                          (Save {formatUsdPrice(pricing.savings)})
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-700 font-semibold shrink-0">
                        <AlertTriangle className="w-3 h-3" />
                        {lang === 'ar' ? 'غير متوفر حالياً' : 'Hidden (stock/item missing)'}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-[#64748B] truncate">
                    {lang === 'ar' ? 'الإكسسوارات:' : 'Accessories:'}{' '}
                    {def.accessoryProductIds
                      .map((id) => productById.get(id)?.name || id)
                      .join(' · ')}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0 || isSaving}
                      onClick={() => handleMove(idx, -1)}
                      aria-label={`Move ${def.titleEn} up`}
                      className="p-1.5 rounded-lg border border-[#DCE5F0] bg-white hover:bg-[#F5F8FC] text-[#475569] cursor-pointer disabled:opacity-40"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === bundles.length - 1 || isSaving}
                      onClick={() => handleMove(idx, 1)}
                      aria-label={`Move ${def.titleEn} down`}
                      className="p-1.5 rounded-lg border border-[#DCE5F0] bg-white hover:bg-[#F5F8FC] text-[#475569] cursor-pointer disabled:opacity-40"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleToggleEnabled(def)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#DCE5F0] bg-white hover:bg-[#F5F8FC] text-[#334155] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                    >
                      {isEnabled ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'إخفاء' : 'Hide'}</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'إظهار' : 'Show'}</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => openEditModal(def)}
                      data-testid={`admin-edit-bundle-${def.id}`}
                      className="px-3 py-1.5 rounded-lg bg-[#EAF3FF] hover:bg-[#007AFF] hover:text-white border border-[#BAE6FD] text-[#007AFF] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'تعديل' : 'Edit'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => {
                        if (
                          ensureEditPermission(
                            `Delete Bundle & Save pack "${def.titleEn}"`,
                            `حذف باقة التوفير "${def.titleAr || def.titleEn}"`
                          )
                        ) {
                          setPendingDelete(def);
                        }
                      }}
                      aria-label={`Delete ${def.titleEn}`}
                      className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {draft && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-3 sm:p-4"
          onClick={() => {
            if (!isSaving) setDraft(null);
          }}
        >
          <form
            onSubmit={handleSaveDraft}
            role="dialog"
            aria-modal="true"
            aria-labelledby="bundle-editor-title"
            data-testid="admin-bundle-editor-modal"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl bg-white border border-[#DCE5F0] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#DCE5F0] bg-[#F8FAFC]">
              <h3 id="bundle-editor-title" className="text-base font-black text-[#172033]">
                {draft.isNew
                  ? lang === 'ar'
                    ? 'إنشاء باقة توفير جديدة'
                    : 'Create Bundle & Save Pack'
                  : lang === 'ar'
                  ? 'تعديل باقة التوفير'
                  : 'Edit Bundle & Save Pack'}
              </h3>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setDraft(null)}
                aria-label="Close"
                className="p-1.5 rounded-lg text-[#64748B] hover:text-[#172033] hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {draftError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-[#DC2626]"
                >
                  {draftError}
                </div>
              )}

              {/* Titles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] mb-1">
                    Title (English) *
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.titleEn}
                    onChange={(e) => setDraft({ ...draft, titleEn: e.target.value })}
                    placeholder="e.g. iPhone 16 Pro Power Pack"
                    className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] mb-1">
                    Title (Arabic)
                  </label>
                  <input
                    type="text"
                    dir="rtl"
                    value={draft.titleAr}
                    onChange={(e) => setDraft({ ...draft, titleAr: e.target.value })}
                    placeholder="باقة آيفون 16 برو للطاقة"
                    className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] mb-1">
                    Subtitle (English)
                  </label>
                  <input
                    type="text"
                    value={draft.subtitleEn}
                    onChange={(e) => setDraft({ ...draft, subtitleEn: e.target.value })}
                    placeholder="Fast charger, power bank, and curved glass"
                    className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] mb-1">
                    Subtitle (Arabic)
                  </label>
                  <input
                    type="text"
                    dir="rtl"
                    value={draft.subtitleAr}
                    onChange={(e) => setDraft({ ...draft, subtitleAr: e.target.value })}
                    placeholder="شاحن سريع وباور بانك وحماية شاشة"
                    className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                </div>
              </div>

              {/* Category, Discount & Enabled */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] mb-1">
                    Category Tab
                  </label>
                  <select
                    value={draft.category}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        category: e.target.value === 'macbooks' ? 'macbooks' : 'phones',
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] bg-white text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  >
                    <option value="phones">Flagship Smartphones</option>
                    <option value="macbooks">MacBooks</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] mb-1">
                    Max Accessory Discount % (0–50)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={draft.maxAccessoryDiscountPct}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        maxAccessoryDiscountPct: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] text-xs font-mono font-bold text-[#DC2626] focus:outline-none focus:border-[#007AFF]"
                  />
                </div>
                <div className="flex items-end pb-1.5">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#172033] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.enabled}
                      onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                      className="rounded border-slate-300 text-[#007AFF] focus:ring-[#007AFF]"
                    />
                    <span>{lang === 'ar' ? 'إظهار على الصفحة الرئيسية' : 'Visible on homepage'}</span>
                  </label>
                </div>
              </div>

              {/* Base Device Picker */}
              <div className="space-y-2 p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE5F0]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-[11px] font-black text-[#172033]">
                    Base Device Product *
                  </label>
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={baseSearch}
                      onChange={(e) => setBaseSearch(e.target.value)}
                      placeholder="Filter devices..."
                      className="w-full pl-8 pr-2.5 py-1 rounded-lg bg-white border border-[#DCE5F0] text-[11px] focus:outline-none focus:border-[#007AFF]"
                    />
                  </div>
                </div>
                <select
                  value={draft.baseProductId}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      baseProductId: e.target.value,
                      accessoryProductIds: draft.accessoryProductIds.filter(
                        (id) => id !== e.target.value
                      ),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] bg-white text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                >
                  <option value="">Select a base device...</option>
                  {filteredBaseProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — ${p.price} (Stock: {p.stock})
                    </option>
                  ))}
                </select>
              </div>

              {/* Accessories Multi-select */}
              <div className="space-y-2 p-3 rounded-xl bg-[#F8FAFC] border border-[#DCE5F0]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-[11px] font-black text-[#172033]">
                    Bundled Accessories * ({draft.accessoryProductIds.length} / 8)
                  </label>
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={accSearch}
                      onChange={(e) => setAccSearch(e.target.value)}
                      placeholder="Search accessories..."
                      className="w-full pl-8 pr-2.5 py-1 rounded-lg bg-white border border-[#DCE5F0] text-[11px] focus:outline-none focus:border-[#007AFF]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                  {filteredAccessoryProducts.map((p) => {
                    const checked = draft.accessoryProductIds.includes(p.id);
                    const disabledAdd = !checked && draft.accessoryProductIds.length >= 8;
                    return (
                      <label
                        key={p.id}
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#EAF3FF] border-[#007AFF] text-[#172033] font-semibold'
                            : disabledAdd
                            ? 'bg-slate-50 border-[#DCE5F0] text-[#94A3B8] cursor-not-allowed'
                            : 'bg-white border-[#DCE5F0] text-[#334155] hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabledAdd}
                            onChange={() => {
                              setDraft({
                                ...draft,
                                accessoryProductIds: checked
                                  ? draft.accessoryProductIds.filter((id) => id !== p.id)
                                  : [...draft.accessoryProductIds, p.id],
                              });
                            }}
                            className="rounded border-slate-300 text-[#007AFF] focus:ring-[#007AFF]"
                          />
                          <span className="truncate">{p.name}</span>
                        </span>
                        <span className="font-mono text-[10px] shrink-0">${p.price}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Hero Image Picker */}
              <div className="space-y-2">
                <label className="block text-[11px] font-black text-[#172033]">
                  Pack Banner Image
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {HERO_PRESETS.map((preset) => {
                    const active = draft.heroImageKey === preset.key && !draft.customHeroImageUrl.trim();
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            heroImageKey: preset.key,
                            customHeroImageUrl: '',
                          })
                        }
                        className={`relative rounded-xl overflow-hidden border text-left cursor-pointer transition-all ${
                          active
                            ? 'border-[#007AFF] ring-2 ring-[#007AFF]/25'
                            : 'border-[#DCE5F0] hover:border-[#007AFF]/60'
                        }`}
                      >
                        <div className="h-14 w-full bg-[#F5F8FC] overflow-hidden">
                          <img
                            src={preset.image}
                            alt={preset.labelEn}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="px-2 py-1 text-[10px] font-bold text-[#172033] flex items-center justify-between">
                          <span className="truncate">
                            {lang === 'ar' ? preset.labelAr : preset.labelEn}
                          </span>
                          {active && <Check className="w-3 h-3 text-[#007AFF] shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={draft.customHeroImageUrl}
                  onChange={(e) => setDraft({ ...draft, customHeroImageUrl: e.target.value })}
                  placeholder="Optional custom image URL (/images/... or https://...)"
                  className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[#DCE5F0] bg-[#F8FAFC]">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setDraft(null)}
                className="px-4 py-2 rounded-xl bg-white border border-[#DCE5F0] text-xs font-semibold text-[#172033] hover:bg-slate-100 cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={isSaving}
                data-testid="admin-save-bundle-btn"
                className="px-5 py-2 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{lang === 'ar' ? 'حفظ الباقة' : 'Save Pack'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingDelete)}
        lang={lang}
        title={lang === 'ar' ? 'حذف الباقة' : 'Delete Bundle Pack'}
        message={
          pendingDelete
            ? lang === 'ar'
              ? `هل أنت متأكد من حذف باقة "${pendingDelete.titleAr || pendingDelete.titleEn}"؟`
              : `Are you sure you want to delete "${pendingDelete.titleEn}"?`
            : ''
        }
        confirmLabel={lang === 'ar' ? 'حذف الباقة' : 'Delete Pack'}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmDialog
        isOpen={confirmReset}
        lang={lang}
        title={lang === 'ar' ? 'استعادة الباقات الافتراضية' : 'Reset Bundle Packs'}
        message={
          lang === 'ar'
            ? 'سيتم استبدال القائمة الحالية بالباقات الأربع الافتراضية. هل تريد المتابعة؟'
            : 'This will replace your current Bundle & Save packs with the 4 curated default packs. Continue?'
        }
        confirmLabel={lang === 'ar' ? 'استعادة الافتراضي' : 'Reset to Defaults'}
        onConfirm={handleConfirmReset}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
};
