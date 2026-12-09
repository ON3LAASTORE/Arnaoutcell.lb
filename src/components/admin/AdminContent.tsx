import React, { useState } from 'react';
import { useShop } from '../../context/ShopContext';
import { useAdmin } from '../../context/AdminContext';
import { saveAnnouncementBar, saveMarketingVideos, readFileAsDataUrl } from '../../services/storageService';
import { MarketingVideo } from '../../types';
import { Bell, Plus, Trash2, Upload } from 'lucide-react';
import { LazyImage } from '../LazyImage';
import { ConfirmDialog } from '../ConfirmDialog';
import {
  DEFAULT_FULL_RES_FALLBACK_IMAGE,
  resolveFullResolutionImageUrl,
} from '../../utils/imageResolutionHelpers';
import { isAllowedLocalOrUploadedMediaUrl } from '../../utils/localAssetRecovery';

export const AdminContent: React.FC = () => {
  const { lang, storeSettings, marketingVideos, products, refreshData } = useShop();
  const { requirePermission } = useAdmin();

  const [activeSection, setActiveSection] = useState<'announcement' | 'videos'>('announcement');
  const [feedback, setFeedback] = useState('');
  const [pendingDeleteVideoId, setPendingDeleteVideoId] = useState<string | null>(null);

  const currentBar = storeSettings?.announcementBar || {
    enabled: true,
    textEn: '✨ ON ALAA STORE — Online Store in Chouf • Delivery Available to All Lebanon',
    textAr: '✨ متجر ON ALAA STORE الإلكتروني بالشوف — توصيل متاح لجميع مناطق لبنان',
    bgColor: '#007AFF',
    textColor: '#FFFFFF',
  };

  // Announcement Bar state
  const [barEnabled, setBarEnabled] = useState(currentBar.enabled);
  const [barTextEn, setBarTextEn] = useState(currentBar.textEn);
  const [barTextAr, setBarTextAr] = useState(currentBar.textAr);
  const [barBgColor, setBarBgColor] = useState(currentBar.bgColor || '#007AFF');
  const [barTextColor, setBarTextColor] = useState(currentBar.textColor || '#FFFFFF');

  // Video state
  const [videoTitle, setVideoTitle] = useState('');
  const [videoTitleAr, setVideoTitleAr] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoThumbnail, setVideoThumbnail] = useState('');
  const [videoDesc, setVideoDesc] = useState('');
  const [videoLinkedProductId, setVideoLinkedProductId] = useState('');

  const handleSaveAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !requirePermission('manage_content', {
        actionEn: 'Update storefront announcement bar',
        actionAr: 'تحديث شريط الإعلانات العلوي',
        requiredRoles: ['super_admin', 'product_manager'],
      })
    ) {
      return;
    }
    const updated = {
      ...currentBar,
      enabled: barEnabled,
      textEn: barTextEn,
      textAr: barTextAr,
      bgColor: barBgColor,
      textColor: barTextColor,
    };
    saveAnnouncementBar(updated);
    refreshData();
    setFeedback('Announcement Bar settings saved successfully.');
    setTimeout(() => setFeedback(''), 3000);
  };

  const handleVideoThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setVideoThumbnail(dataUrl);
    } catch {
      setFeedback(
        lang === 'ar'
          ? 'تعذر قراءة الصورة. يرجى اختيار ملف صورة صالح أقل من 10 ميجابايت.'
          : 'Unable to read thumbnail image. Please choose a valid image under 10MB.'
      );
    }
  };

  const handleAddVideo = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !requirePermission('manage_content', {
        actionEn: 'Publish marketing video',
        actionAr: 'نشر فيديو تسويقي جديد',
        requiredRoles: ['super_admin', 'product_manager'],
      })
    ) {
      return;
    }
    if (!videoTitle.trim() || !videoUrl.trim()) return;

    const trimmedVideo = videoUrl.trim();
    if (!isAllowedLocalOrUploadedMediaUrl(trimmedVideo)) {
      setFeedback(
        lang === 'ar'
          ? 'يُرجى استخدام مسار فيديو محلي (مثل /videos/...) أو ملف مرفوع.'
          : 'External video URLs are disabled. Please enter a local /videos/... or uploaded media path.'
      );
      return;
    }

    const safeThumb = videoThumbnail.trim()
      ? resolveFullResolutionImageUrl(videoThumbnail.trim())
      : DEFAULT_FULL_RES_FALLBACK_IMAGE;

    if (videoThumbnail.trim() && !safeThumb) {
      setFeedback(
        lang === 'ar'
          ? 'روابط الصور الخارجية غير مسموحة. ارفع صورة محلية أو استخدم مسار /images/...'
          : 'External image URLs are disabled. Upload a local image or enter a /images/... path.'
      );
      return;
    }

    const newVideo: MarketingVideo = {
      id: `vid-${Date.now()}`,
      title: videoTitle.trim(),
      titleAr: videoTitleAr.trim() || videoTitle.trim(),
      videoUrl: trimmedVideo,
      thumbnail: safeThumb || DEFAULT_FULL_RES_FALLBACK_IMAGE,
      description: videoDesc.trim(),
      linkedProductIds: videoLinkedProductId ? [videoLinkedProductId] : [],
      isFeatured: true,
      isPublished: true,
      views: 120,
    };

    const updated = [newVideo, ...(marketingVideos || [])];
    saveMarketingVideos(updated);
    refreshData();
    setVideoTitle('');
    setVideoTitleAr('');
    setVideoUrl('');
    setVideoThumbnail('');
    setVideoDesc('');
    setVideoLinkedProductId('');
    setFeedback('Marketing video published successfully.');
    setTimeout(() => setFeedback(''), 3000);
  };

  const handleDeleteVideo = (id: string) => {
    if (
      !requirePermission('manage_content', {
        actionEn: 'Delete marketing video',
        actionAr: 'حذف فيديو تسويقي',
        requiredRoles: ['super_admin', 'product_manager'],
      })
    ) {
      return;
    }
    setPendingDeleteVideoId(id);
  };

  const confirmDeleteVideo = () => {
    if (!pendingDeleteVideoId) return;
    if (
      !requirePermission('manage_content', {
        actionEn: 'Delete marketing video',
        actionAr: 'حذف فيديو تسويقي',
        requiredRoles: ['super_admin', 'product_manager'],
      })
    ) {
      setPendingDeleteVideoId(null);
      return;
    }
    const updated = (marketingVideos || []).filter((v) => v.id !== pendingDeleteVideoId);
    saveMarketingVideos(updated);
    refreshData();
    setPendingDeleteVideoId(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#DCE5F0]">
        <div>
          <h1 className="text-2xl font-black text-[#172033]">
            {lang === 'ar' ? 'إدارة محتوى المتجر والإعلانات' : 'Storefront Content & Media'}
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            {lang === 'ar'
              ? 'تعديل شريط الإعلانات العلوي، بانرات الواجهة، وفيديوهات معاينات المنتجات.'
              : 'Customize top announcement bar, homepage sliders, and playable video reviews.'}
          </p>
        </div>

        {/* Section Tabs */}
        <div className="flex items-center gap-1 p-1 bg-[#F5F8FC] border border-[#DCE5F0] rounded-xl">
          <button
            onClick={() => setActiveSection('announcement')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeSection === 'announcement' ? 'bg-[#007AFF] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172033]'
            }`}
          >
            Announcement Bar
          </button>
          <button
            onClick={() => setActiveSection('videos')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeSection === 'videos' ? 'bg-[#007AFF] text-white shadow-xs' : 'text-[#64748B] hover:text-[#172033]'
            }`}
          >
            Product Videos
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[#16A34A] text-xs font-semibold">
          {feedback}
        </div>
      )}

      {activeSection === 'announcement' ? (
        <div className="p-6 rounded-3xl bg-white border border-[#DCE5F0] max-w-2xl space-y-5 shadow-xs">
          <h3 className="font-bold text-[#172033] text-base flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#007AFF]" />
            <span>Top Announcement Bar Settings</span>
          </h3>

          <form onSubmit={handleSaveAnnouncement} className="space-y-4">
            <label className="flex items-center gap-2.5 text-xs text-[#172033] cursor-pointer">
              <input
                type="checkbox"
                checked={barEnabled}
                onChange={(e) => setBarEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#007AFF] rounded"
              />
              <span className="font-semibold">Display Announcement Bar at top of website</span>
            </label>

            <div>
              <label className="text-xs text-[#172033] font-semibold block mb-1">
                Announcement Message (English)
              </label>
              <textarea
                rows={2}
                value={barTextEn}
                onChange={(e) => setBarTextEn(e.target.value)}
                className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
              />
            </div>

            <div>
              <label className="text-xs text-[#172033] font-semibold block mb-1">
                نص الإعلان العلوي (بالعربية)
              </label>
              <textarea
                rows={2}
                value={barTextAr}
                onChange={(e) => setBarTextAr(e.target.value)}
                className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">
                  Background Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={barBgColor}
                    onChange={(e) => setBarBgColor(e.target.value)}
                    className="w-10 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                  />
                  <span className="text-xs font-mono text-[#64748B]">{barBgColor}</span>
                </div>
              </div>

              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">Text Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={barTextColor}
                    onChange={(e) => setBarTextColor(e.target.value)}
                    className="w-10 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                  />
                  <span className="text-xs font-mono text-[#64748B]">{barTextColor}</span>
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold text-xs shadow-xs cursor-pointer"
            >
              Save Announcement
            </button>
          </form>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Add Video Form */}
          <div className="lg:col-span-5 p-6 rounded-3xl bg-white border border-[#DCE5F0] shadow-xs space-y-4">
            <h3 className="font-bold text-[#172033] text-sm flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#007AFF]" />
              <span>Add Marketing Video</span>
            </h3>

            <form onSubmit={handleAddVideo} className="space-y-3">
              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">Video Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. S25 Ultra Camera Zoom Test"
                  value={videoTitle}
                  onChange={(e) => setVideoTitle(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                />
              </div>

              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">العنوان بالعربية</label>
                <input
                  type="text"
                  placeholder="مثال: تجربة كاميرا وميزات سامسونج"
                  value={videoTitleAr}
                  onChange={(e) => setVideoTitleAr(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                />
              </div>

              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">
                  Local Video MP4 Path *
                </label>
                <input
                  type="text"
                  required
                  placeholder="/videos/oppo-reno16-series-5g.mp4"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                />
              </div>

              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">
                  Thumbnail Image (Local Path or Upload)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="/images/flagship_phone_studio_1796822590299.jpg"
                    value={videoThumbnail}
                    onChange={(e) => setVideoThumbnail(e.target.value)}
                    className="flex-1 bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                  <label className="p-2 rounded-xl bg-[#F5F8FC] border border-[#DCE5F0] text-[#007AFF] hover:bg-[#EAF3FF] cursor-pointer" title="Upload local image">
                    <Upload className="w-4 h-4" />
                    <input type="file" accept="image/*" onChange={handleVideoThumbnailUpload} className="hidden" />
                  </label>
                </div>
              </div>

              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">
                  Link to Store Product (for Shop Button)
                </label>
                <select
                  value={videoLinkedProductId}
                  onChange={(e) => setVideoLinkedProductId(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                >
                  <option value="">No product link</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (${p.price})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs text-[#172033] font-semibold block mb-1">Description</label>
                <textarea
                  rows={2}
                  placeholder="Short review overview..."
                  value={videoDesc}
                  onChange={(e) => setVideoDesc(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#007AFF]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold text-xs shadow-xs"
              >
                Publish Video
              </button>
            </form>
          </div>

          {/* Existing Videos List */}
          <div className="lg:col-span-7 space-y-3">
            <h3 className="font-bold text-[#172033] text-sm">
              Published Product Marketing Videos ({marketingVideos.length})
            </h3>
            <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
              {marketingVideos.map((v) => (
                <div
                  key={v.id}
                  className="p-3.5 rounded-2xl bg-white border border-[#DCE5F0] flex items-center justify-between gap-4 text-xs shadow-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <LazyImage
                      src={v.thumbnail}
                      alt={v.title}
                      width={64}
                      height={48}
                      priority={false}
                      wrapperClassName="w-16 h-12 rounded-xl overflow-hidden bg-[#F5F8FC] border border-[#DCE5F0] flex-shrink-0"
                      className="w-full h-full object-cover"
                    />
                    <div className="min-w-0">
                      <h4 className="font-bold text-[#172033] truncate">{v.title}</h4>
                      <p className="text-[10px] text-[#64748B] truncate">{v.description}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={lang === 'ar' ? `حذف فيديو ${v.title}` : `Delete video ${v.title}`}
                    onClick={() => handleDeleteVideo(v.id)}
                    className="p-1.5 text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingDeleteVideoId)}
        lang={lang}
        title={lang === 'ar' ? 'حذف الفيديو' : 'Delete Marketing Video'}
        message={
          lang === 'ar'
            ? 'هل أنت متأكد من حذف هذا الفيديو التسويقي؟'
            : 'Are you sure you want to delete this marketing video?'
        }
        confirmLabel={lang === 'ar' ? 'حذف الفيديو' : 'Delete Video'}
        onConfirm={confirmDeleteVideo}
        onCancel={() => setPendingDeleteVideoId(null)}
      />
    </div>
  );
};
