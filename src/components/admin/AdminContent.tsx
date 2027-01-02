import React, { useState } from 'react';
import { useShop } from '../../context/ShopContext';
import { useAdmin } from '../../context/AdminContext';
import { saveAnnouncementBar, saveMarketingVideos, readFileAsDataUrl } from '../../services/storageService';
import { MarketingVideo } from '../../types';
import { Bell, Film, Plus, Trash2, Upload } from 'lucide-react';
import { LazyImage } from '../LazyImage';
import { ConfirmDialog } from '../ConfirmDialog';
import {
  DEFAULT_FULL_RES_FALLBACK_IMAGE,
  resolveFullResolutionImageUrl,
} from '../../utils/imageResolutionHelpers';
import {
  isAllowedLocalOrUploadedMediaUrl,
  normalizeLocalAssetPath,
} from '../../utils/localAssetRecovery';
import {
  findMatchingProductIdForVideoPreset,
  LOCAL_MARKETING_VIDEO_PRESETS,
  LocalMarketingVideoPreset,
  slugifyLocalVideoFilename,
} from '../../utils/marketingVideoHelpers';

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

  const [videoPickerNote, setVideoPickerNote] = useState('');
  const [previewVideoError, setPreviewVideoError] = useState(false);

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

  const applyVideoPreset = (preset: LocalMarketingVideoPreset) => {
    setVideoUrl(preset.videoUrl);
    setVideoThumbnail(preset.thumbnail);
    setVideoTitle(preset.title);
    setVideoTitleAr(preset.titleAr);
    setVideoDesc(preset.description);
    const matchedProductId = findMatchingProductIdForVideoPreset(products, preset.id);
    if (matchedProductId) {
      setVideoLinkedProductId(matchedProductId);
    }
    setPreviewVideoError(false);
    setVideoPickerNote(
      lang === 'ar'
        ? `تم تطبيق الفيديو المحلي: ${preset.videoUrl}`
        : `Loaded local asset: ${preset.videoUrl}`
    );
  };

  const handleLocalVideoFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const mappedPath = slugifyLocalVideoFilename(file.name);
    setVideoUrl(mappedPath);
    setPreviewVideoError(false);
    const presetMatch = LOCAL_MARKETING_VIDEO_PRESETS.find((p) => p.videoUrl === mappedPath);
    if (presetMatch) {
      if (!videoTitle.trim()) setVideoTitle(presetMatch.title);
      if (!videoTitleAr.trim()) setVideoTitleAr(presetMatch.titleAr);
      if (!videoThumbnail.trim()) setVideoThumbnail(presetMatch.thumbnail);
      if (!videoDesc.trim()) setVideoDesc(presetMatch.description);
      if (!videoLinkedProductId) {
        const matchedProductId = findMatchingProductIdForVideoPreset(products, presetMatch.id);
        if (matchedProductId) setVideoLinkedProductId(matchedProductId);
      }
      setVideoPickerNote(
        lang === 'ar'
          ? `تم ربط الملف بالمسار المحلي الموجود: ${mappedPath}`
          : `Matched existing local asset: ${mappedPath}`
      );
    } else {
      setVideoPickerNote(
        lang === 'ar'
          ? `تم إنشاء المسار المحلي. تأكد من وضع الملف داخل public${mappedPath}`
          : `Path set to ${mappedPath}. Place the MP4 file at public${mappedPath} so it serves in dev & production.`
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
    const normalizedVideo = normalizeLocalAssetPath(trimmedVideo);
    if (!isAllowedLocalOrUploadedMediaUrl(trimmedVideo) || !normalizedVideo) {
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
      videoUrl: normalizedVideo,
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
    setVideoPickerNote('');
    setPreviewVideoError(false);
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
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    data-testid="admin-video-url-input"
                    placeholder="/videos/acefast-e71-magnetic-camera-grip.mp4"
                    value={videoUrl}
                    onChange={(e) => {
                      setVideoUrl(e.target.value);
                      setPreviewVideoError(false);
                    }}
                    className="flex-1 min-w-0 bg-[#FFFFFF] border border-[#DCE5F0] rounded-xl px-3 py-2 text-xs font-mono text-[#172033] focus:outline-none focus:border-[#007AFF]"
                  />
                  <label
                    className="p-2 rounded-xl bg-[#F5F8FC] border border-[#DCE5F0] text-[#007AFF] hover:bg-[#EAF3FF] cursor-pointer shrink-0 flex items-center justify-center"
                    title={
                      lang === 'ar'
                        ? 'اختيار ملف MP4 محلي لملء مسار /videos/...'
                        : 'Pick a local MP4 file to populate its /videos/... path'
                    }
                  >
                    <Film className="w-4 h-4" />
                    <input
                      type="file"
                      accept="video/mp4,video/webm,.mp4,.webm"
                      onChange={handleLocalVideoFilePick}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Quick Local Video Presets */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-[#64748B]">
                    {lang === 'ar' ? 'ملفات محلية جاهزة:' : 'Local presets:'}
                  </span>
                  {LOCAL_MARKETING_VIDEO_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`admin-video-preset-${preset.id}`}
                      onClick={() => applyVideoPreset(preset)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors cursor-pointer ${
                        videoUrl.trim() === preset.videoUrl
                          ? 'bg-[#007AFF] text-white border-[#007AFF]'
                          : 'bg-[#F5F8FC] text-[#0066D6] border-[#BAE6FD] hover:bg-[#EAF3FF]'
                      }`}
                    >
                      {lang === 'ar' ? preset.labelAr : preset.label}
                    </button>
                  ))}
                </div>

                {videoPickerNote && (
                  <p className="mt-1.5 text-[10px] text-[#0066D6] font-medium">{videoPickerNote}</p>
                )}

                {videoUrl.trim().startsWith('/videos/') && !previewVideoError && (
                  <div className="mt-2 rounded-xl overflow-hidden border border-[#DCE5F0] bg-black">
                    <video
                      key={videoUrl.trim()}
                      src={videoUrl.trim()}
                      poster={videoThumbnail.trim() || undefined}
                      controls
                      preload="metadata"
                      onError={() => setPreviewVideoError(true)}
                      className="w-full max-h-40 object-contain"
                    />
                  </div>
                )}
                {videoUrl.trim().startsWith('/videos/') && previewVideoError && (
                  <p className="mt-1.5 text-[10px] text-[#DC2626] font-medium">
                    {lang === 'ar'
                      ? 'تعذر معاينة الملف. تأكد من وجوده في مجلد public/videos/'
                      : 'Preview failed — confirm the file exists at public' + videoUrl.trim()}
                  </p>
                )}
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
                      <p className="text-[10px] font-mono text-[#007AFF] truncate mt-0.5">{v.videoUrl}</p>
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
