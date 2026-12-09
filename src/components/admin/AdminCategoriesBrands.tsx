import React, { useState } from 'react';
import { useShop } from '../../context/ShopContext';
import { useAdmin } from '../../context/AdminContext';
import { upsertCategory, deleteCategory, saveBrands, readFileAsDataUrl } from '../../services/storageService';
import { Category, Brand } from '../../types';
import { Plus, Trash2, Upload } from 'lucide-react';
import { LazyImage } from '../LazyImage';
import { ConfirmDialog } from '../ConfirmDialog';
import { resolveFullResolutionImageUrl } from '../../utils/imageResolutionHelpers';
import { DEFAULT_STORE_PROFILE_PICTURE } from '../../utils/storeSettingsHelpers';

export const AdminCategoriesBrands: React.FC = () => {
  const { lang, categories, brands, refreshData } = useShop();
  const { requirePermission } = useAdmin();

  const [activeTab, setActiveTab] = useState<'categories' | 'brands'>('categories');
  const [feedback, setFeedback] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'category' | 'brand';
    id: string;
    name: string;
  } | null>(null);

  // Category Form
  const [newCatName, setNewCatName] = useState('');
  const [newCatNameAr, setNewCatNameAr] = useState('');
  const [newCatSub, setNewCatSub] = useState('');

  // Brand Form
  const [newBrandName, setNewBrandName] = useState('');
  const [newBrandLogo, setNewBrandLogo] = useState('');
  const [newBrandDesc, setNewBrandDesc] = useState('');

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !requirePermission(['full_stock', 'manage_categories'], {
        actionEn: 'Create new category',
        actionAr: 'إنشاء قسم جديد',
      })
    ) {
      return;
    }
    if (!newCatName.trim()) return;

    const rawSlug = newCatName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const slug = rawSlug || `cat-${Date.now()}`;
    const subcats = newCatSub
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const newCat: Category = {
      id: `cat-${Date.now()}`,
      name: newCatName.trim(),
      nameAr: newCatNameAr.trim() || newCatName.trim(),
      slug,
      iconName: 'Box',
      displayOrder: (categories || []).length + 1,
      subcategories: subcats,
    };

    upsertCategory(newCat);
    refreshData();
    setNewCatName('');
    setNewCatNameAr('');
    setNewCatSub('');
    setFeedback(`Category "${newCat.name}" added successfully.`);
    setTimeout(() => setFeedback(''), 3000);
  };

  const handleDeleteCategory = (catId: string, name: string) => {
    if (
      !requirePermission('full_stock', {
        actionEn: `Delete category "${name}"`,
        actionAr: `حذف القسم "${name}"`,
        requiredRoles: ['super_admin'],
      })
    ) {
      return;
    }
    setPendingDelete({ kind: 'category', id: catId, name });
  };

  const handleAddBrand = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !requirePermission(['full_stock', 'manage_categories'], {
        actionEn: 'Add new brand',
        actionAr: 'إضافة ماركة جديدة',
      })
    ) {
      return;
    }
    if (!newBrandName.trim()) return;

    const trimmedLogo = newBrandLogo.trim();
    const resolvedLogo = trimmedLogo ? resolveFullResolutionImageUrl(trimmedLogo) : DEFAULT_STORE_PROFILE_PICTURE;
    if (trimmedLogo && !resolvedLogo) {
      setUploadError(
        lang === 'ar'
          ? 'روابط الشعارات الخارجية غير مسموحة. يرجى رفع صورة من جهازك أو استخدام مسار محلي.'
          : 'External logo URLs are disabled. Upload an image file or enter a local /images/... path.'
      );
      return;
    }

    const newBrand: Brand = {
      id: `b-${Date.now()}`,
      name: newBrandName.trim(),
      logo: resolvedLogo || DEFAULT_STORE_PROFILE_PICTURE,
      description: newBrandDesc.trim(),
      featured: true,
      productCount: 0,
    };

    const updated = [...(brands || []), newBrand];
    saveBrands(updated, true);
    refreshData();
    setNewBrandName('');
    setNewBrandLogo('');
    setNewBrandDesc('');
    setUploadError('');
    setFeedback(`Brand "${newBrand.name}" added successfully.`);
    setTimeout(() => setFeedback(''), 3000);
  };

  const handleBrandLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError('');
    try {
      const url = await readFileAsDataUrl(file);
      setNewBrandLogo(url);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Unable to read logo image. Please choose a valid image under 10MB.'
      );
    }
  };

  const handleDeleteBrand = (brandId: string, name: string) => {
    if (
      !requirePermission('full_stock', {
        actionEn: `Delete brand "${name}"`,
        actionAr: `حذف الماركة "${name}"`,
        requiredRoles: ['super_admin'],
      })
    ) {
      return;
    }
    setPendingDelete({ kind: 'brand', id: brandId, name });
  };

  const confirmPendingDelete = () => {
    if (!pendingDelete) return;
    if (
      !requirePermission('full_stock', {
        actionEn: `Delete ${pendingDelete.kind} "${pendingDelete.name}"`,
        actionAr: `حذف "${pendingDelete.name}"`,
        requiredRoles: ['super_admin'],
      })
    ) {
      setPendingDelete(null);
      return;
    }
    if (pendingDelete.kind === 'category') {
      deleteCategory(pendingDelete.id);
    } else {
      const updated = (brands || []).filter((b) => b.id !== pendingDelete.id);
      saveBrands(updated, true);
    }
    refreshData();
    setPendingDelete(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#DCE5F0]">
        <div>
          <h1 className="text-2xl font-black text-[#172033]">
            {lang === 'ar' ? 'إدارة الأقسام والماركات العالمية' : 'Categories & Brands Administration'}
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            {lang === 'ar'
              ? 'التحكم بكافة الأقسام الـ 35، إضافة تصنيفات فرعية، وتحديث شعارات الماركات.'
              : 'Manage specialized catalog departments, subcategories, and manufacturer logos.'}
          </p>
        </div>

        {/* Tab switcher */}
        <div className="flex items-center gap-1 p-1 bg-[#F5F8FC] border border-[#DCE5F0] rounded-xl">
          <button
            onClick={() => setActiveTab('categories')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'categories' ? 'bg-[#007AFF] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172033]'
            }`}
          >
            {lang === 'ar' ? 'الأقسام (35)' : 'Categories'}
          </button>
          <button
            onClick={() => setActiveTab('brands')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'brands' ? 'bg-[#007AFF] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172033]'
            }`}
          >
            {lang === 'ar' ? 'الماركات' : 'Brands'}
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[#16A34A] text-xs font-semibold">
          {feedback}
        </div>
      )}

      {uploadError && (
        <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-[#DC2626] text-xs font-semibold">
          {uploadError}
        </div>
      )}

      {activeTab === 'categories' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Add Category Form */}
          <div className="lg:col-span-5 p-6 rounded-3xl bg-white border border-[#DCE5F0] shadow-xs space-y-4">
            <h3 className="font-bold text-[#172033] text-sm pb-2 border-b border-[#DCE5F0] flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#007AFF]" />
              <span>{lang === 'ar' ? 'إضافة قسم جديد' : 'Create New Category'}</span>
            </h3>

            <form onSubmit={handleAddCategory} className="space-y-3">
              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">
                  Category Name (English) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Smart Projectors"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                />
              </div>

              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">
                  اسم القسم (بالعربية) *
                </label>
                <input
                  type="text"
                  placeholder="مثال: أجهزة العرض الذكية"
                  value={newCatNameAr}
                  onChange={(e) => setNewCatNameAr(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                />
              </div>

              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">
                  Subcategories (Comma separated)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 4K, Mini Portable, Laser"
                  value={newCatSub}
                  onChange={(e) => setNewCatSub(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold text-xs shadow-xs cursor-pointer"
              >
                Add Category
              </button>
            </form>
          </div>

          {/* Existing Categories List */}
          <div className="lg:col-span-7 space-y-2">
            <h3 className="font-bold text-[#172033] text-sm mb-3">
              {lang === 'ar' ? 'الأقسام المسجلة في المتجر' : 'Active Catalog Categories'} ({categories.length})
            </h3>
            <div className="max-h-[500px] overflow-y-auto space-y-2 pr-1">
              {categories.map((c) => (
                <div
                  key={c.id}
                  className="p-3.5 rounded-xl bg-white border border-[#DCE5F0] flex items-center justify-between text-xs hover:border-[#007AFF] shadow-xs transition-colors"
                >
                  <div>
                    <h4 className="font-bold text-[#172033]">{c.name}</h4>
                    <span className="text-[10px] text-[#007AFF] font-medium block">{c.nameAr}</span>
                    {c.subcategories && c.subcategories.length > 0 && (
                      <span className="text-[10px] text-[#64748B] block mt-0.5">
                        {c.subcategories.join(', ')}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(c.id, c.name)}
                    aria-label={`Delete category ${c.name}`}
                    className="p-1.5 text-[#64748B] hover:text-[#DC2626] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Add Brand Form */}
          <div className="lg:col-span-5 p-6 rounded-3xl bg-white border border-[#DCE5F0] shadow-xs space-y-4">
            <h3 className="font-bold text-[#172033] text-sm pb-2 border-b border-[#DCE5F0] flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#007AFF]" />
              <span>{lang === 'ar' ? 'إضافة ماركة جديدة' : 'Add New Brand'}</span>
            </h3>

            <form onSubmit={handleAddBrand} className="space-y-3">
              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">
                  Brand Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Nothing Phone"
                  value={newBrandName}
                  onChange={(e) => setNewBrandName(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                />
              </div>

              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">
                  Brand Logo (Local Path or Upload)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="/images/... or upload logo"
                    value={newBrandLogo}
                    onChange={(e) => setNewBrandLogo(e.target.value)}
                    className="flex-1 bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                  <label className="p-2 rounded-xl bg-[#F5F8FC] border border-[#DCE5F0] text-[#007AFF] hover:bg-[#EAF3FF] cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <input type="file" accept="image/*" onChange={handleBrandLogoUpload} className="hidden" />
                  </label>
                </div>
              </div>

              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">
                  Short Description
                </label>
                <input
                  type="text"
                  placeholder="e.g. Glyph interface smartphones & transparent audio"
                  value={newBrandDesc}
                  onChange={(e) => setNewBrandDesc(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold text-xs shadow-xs cursor-pointer"
              >
                Add Brand
              </button>
            </form>
          </div>

          {/* Existing Brands Grid */}
          <div className="lg:col-span-7">
            <h3 className="font-bold text-[#172033] text-sm mb-3">
              {lang === 'ar' ? 'الماركات العالمية المعتمدة' : 'Official Brands Directory'} ({brands.length})
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[500px] overflow-y-auto pr-1">
              {brands.map((b) => (
                <div
                  key={b.id}
                  className="p-3.5 rounded-xl bg-white border border-[#DCE5F0] flex items-center justify-between text-xs hover:border-[#007AFF] shadow-xs transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <LazyImage
                      src={b.logo}
                      alt={b.name}
                      width={32}
                      height={32}
                      responsiveSizes="32px"
                      priority={false}
                      loading="lazy"
                      wrapperClassName="w-8 h-8 rounded-full overflow-hidden bg-[#F5F8FC] border border-[#DCE5F0] flex-shrink-0"
                      className="w-full h-full object-cover"
                    />
                    <span className="font-bold text-[#172033] truncate">{b.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteBrand(b.id, b.name)}
                    aria-label={`Delete brand ${b.name}`}
                    className="p-1 text-[#64748B] hover:text-[#DC2626] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingDelete)}
        lang={lang}
        title={
          pendingDelete?.kind === 'category'
            ? lang === 'ar'
              ? 'حذف القسم'
              : 'Delete Category'
            : lang === 'ar'
            ? 'حذف العلامة التجارية'
            : 'Delete Brand'
        }
        message={
          pendingDelete
            ? pendingDelete.kind === 'category'
              ? `Delete category "${pendingDelete.name}"?`
              : `Delete brand "${pendingDelete.name}"?`
            : ''
        }
        confirmLabel={lang === 'ar' ? 'حذف' : 'Delete'}
        onConfirm={confirmPendingDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
};
