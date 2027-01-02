import React, { useEffect, useState } from 'react';
import { useShop } from '../context/ShopContext';
import { MarketingVideo } from '../types';
import { Play, Video, ShoppingCart, X, Eye, AlertTriangle, RefreshCw } from 'lucide-react';
import { LazyImage } from './LazyImage';
import { DEFAULT_FULL_RES_FALLBACK_IMAGE } from '../utils/imageResolutionHelpers';
import {
  buildProductImageCandidates,
  getBundledCategoryFallbackImage,
  LOCAL_SAFE_FALLBACK_ASSET,
} from '../utils/localAssetRecovery';
import { resolveLinkedProductForVideo } from '../utils/marketingVideoHelpers';
import { ScrollReveal } from './animations/ScrollReveal';
import { SpatialTiltCard } from './animations/SpatialTiltCard';

export const VideoShowcase: React.FC = () => {
  const { lang, marketingVideos, products, viewProductDetail } = useShop();
  const [activeVideo, setActiveVideo] = useState<MarketingVideo | null>(null);
  const [videoError, setVideoError] = useState(false);

  const openVideoModal = (video: MarketingVideo) => {
    setVideoError(false);
    setActiveVideo(video);
  };

  useEffect(() => {
    if (!activeVideo) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setVideoError(false);
        setActiveVideo(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeVideo]);

  const publishedVideos = marketingVideos.filter((v) => v.isPublished);

  if (publishedVideos.length === 0) return null;

  return (
    <section className="py-16 md:py-24 bg-white border-b border-[#DCE5F0] relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <ScrollReveal>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EAF3FF] border border-[#BAE6FD] text-[#007AFF] text-xs font-bold tracking-wider mb-2">
                <Video className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'معاينات مرئية حية' : 'PRODUCT VIDEO REVIEWS'}</span>
              </div>
              <h2 className="text-2xl sm:text-4xl font-black text-[#172033] tracking-tight">
                {lang === 'ar' ? 'فيديوهات وتجارب المنتجات' : 'Watch & Shop Video Demos'}
              </h2>
              <p className="text-[#64748B] text-sm sm:text-base mt-1">
                {lang === 'ar'
                  ? 'شاهد اختبارات الأداء المباشرة والمواصفات الواقعية للأجهزة المتوفرة لدينا في ON ALAA STORE.'
                  : 'Experience hands-on demos, real testing, and live unboxings from ON ALAA STORE.'}
              </p>
            </div>
          </div>
        </ScrollReveal>

        {/* Video Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {publishedVideos.map((video, vidIdx) => {
            const linkedProduct = resolveLinkedProductForVideo(video, products);

            return (
              <ScrollReveal key={video.id} index={vidIdx % 6} className="h-full">
                <SpatialTiltCard maxTilt={4} scaleOnHover={1.014} glowColor="rgba(0, 122, 255, 0.16)" className="rounded-2xl h-full">
                  <div
                    className="h-full group rounded-2xl bg-white border border-[#DCE5F0] hover:border-[#007AFF] overflow-hidden shadow-xs hover:shadow-[0_12px_28px_-6px_rgba(0,122,255,0.16)] transition-all flex flex-col justify-between"
                  >
                {/* Thumbnail with Play Trigger */}
                <button
                  type="button"
                  onClick={() => openVideoModal(video)}
                  aria-label={`Play video: ${video.title}`}
                  className="relative h-56 w-full text-left bg-slate-900 cursor-pointer overflow-hidden group"
                >
                  <LazyImage
                    src={video.thumbnail || (linkedProduct?.images?.[0] ?? getBundledCategoryFallbackImage(linkedProduct?.category))}
                    fallbackCandidates={buildProductImageCandidates(
                      linkedProduct,
                      video.thumbnail,
                      linkedProduct?.category || 'phones'
                    )}
                    alt={video.title}
                    width={640}
                    height={360}
                    responsiveSizes="(max-width: 768px) 100vw, 33vw"
                    priority={false}
                    wrapperClassName="w-full h-full"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-90 group-hover:opacity-100"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex items-center justify-center">
                    <div className="w-14 h-14 rounded-full bg-[#007AFF] group-hover:bg-[#0066D6] text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-all">
                      <Play className="w-6 h-6 fill-current ml-0.5" />
                    </div>
                  </div>

                  {/* Views count */}
                  {video.views && (
                    <div className="absolute bottom-3 left-3 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-md text-[11px] font-semibold text-white flex items-center gap-1 border border-white/10">
                      <Eye className="w-3.5 h-3.5 text-blue-300" />
                      <span>{video.views.toLocaleString()} {lang === 'ar' ? 'مشاهدة' : 'views'}</span>
                    </div>
                  )}
                </button>

                {/* Content */}
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-bold text-[#172033] text-base group-hover:text-[#007AFF] transition-colors line-clamp-2">
                      {lang === 'ar' ? video.titleAr || video.title : video.title}
                    </h3>
                    <p className="text-xs text-[#64748B] line-clamp-2 mt-1.5 leading-relaxed">
                      {video.description}
                    </p>
                  </div>

                  {/* Tagged Product Box */}
                  <div className="mt-4 pt-3 border-t border-[#DCE5F0]">
                    {linkedProduct ? (
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <LazyImage
                            src={linkedProduct.images?.[0] || DEFAULT_FULL_RES_FALLBACK_IMAGE}
                            fallbackCandidates={[
                              ...buildProductImageCandidates(
                                linkedProduct,
                                linkedProduct.images?.[0],
                                linkedProduct.category
                              ),
                              LOCAL_SAFE_FALLBACK_ASSET,
                            ]}
                            alt={linkedProduct.name}
                            width={40}
                            height={40}
                            priority={false}
                            wrapperClassName="w-10 h-10 rounded-lg overflow-hidden flex-shrink-0 bg-[#F5F8FC] border border-[#DCE5F0]"
                            className="w-full h-full object-cover"
                          />
                          <div className="truncate">
                            <span className="text-[10px] text-[#64748B] block font-semibold">{linkedProduct.brand}</span>
                            <span className="text-xs font-bold text-[#172033] truncate block">
                              ${linkedProduct.price}
                            </span>
                          </div>
                        </div>

                        <button
                          onClick={() => viewProductDetail(linkedProduct.id)}
                          className="px-3 py-1.5 rounded-lg bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold text-xs flex items-center gap-1.5 flex-shrink-0 cursor-pointer shadow-xs"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'شراء المنتج' : 'Shop Product'}</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openVideoModal(video)}
                        className="w-full py-2 rounded-lg bg-[#F5F8FC] hover:bg-[#EAF3FF] text-[#172033] text-xs font-semibold flex items-center justify-center gap-2 border border-[#DCE5F0] cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 text-[#007AFF]" />
                        <span>{lang === 'ar' ? 'تشغيل الفيديو' : 'Watch Video'}</span>
                      </button>
                    )}
                  </div>
                </div>
                  </div>
                </SpatialTiltCard>
              </ScrollReveal>
            );
          })}
        </div>
      </div>

      {/* Video Playback Modal */}
      {activeVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="showcase-video-modal-title"
          onClick={() => {
            setVideoError(false);
            setActiveVideo(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-4xl bg-white border border-[#DCE5F0] rounded-3xl overflow-hidden shadow-2xl"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between p-4 border-b border-[#DCE5F0] bg-[#F5F8FC]">
              <div className="flex items-center gap-2 text-sm font-bold text-[#172033]">
                <Video className="w-4 h-4 text-[#007AFF]" />
                <span id="showcase-video-modal-title" className="line-clamp-1">{activeVideo.title}</span>
              </div>
              <button
                type="button"
                aria-label={lang === 'ar' ? 'إغلاق مشغل الفيديو' : 'Close video player'}
                onClick={() => {
                  setVideoError(false);
                  setActiveVideo(null);
                }}
                className="p-1.5 rounded-xl hover:bg-slate-200 text-[#64748B] hover:text-[#172033] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Video Player */}
            <div className="relative aspect-video bg-black flex items-center justify-center">
              {videoError ? (
                <div className="flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
                  <AlertTriangle className="w-8 h-8 text-amber-400" />
                  <p className="text-sm font-bold">
                    {lang === 'ar'
                      ? 'تعذر تحميل ملف الفيديو حالياً.'
                      : 'Unable to load this video clip right now.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setVideoError(false)}
                    className="px-4 py-2 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'إعادة المحاولة' : 'Retry Video'}</span>
                  </button>
                </div>
              ) : (
                <video
                  key={activeVideo.id}
                  src={activeVideo.videoUrl}
                  poster={activeVideo.thumbnail}
                  width={1280}
                  height={720}
                  preload="metadata"
                  controls
                  autoPlay
                  onError={() => setVideoError(true)}
                  className="w-full h-full object-contain"
                >
                  Your browser does not support the video tag.
                </video>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-[#F5F8FC] flex flex-col sm:flex-row items-center justify-between gap-4">
              <p className="text-xs text-[#64748B] line-clamp-2 max-w-xl">
                {activeVideo.description}
              </p>
              {(() => {
                const modalProduct = resolveLinkedProductForVideo(activeVideo, products);
                if (!modalProduct) return null;
                return (
                  <button
                    onClick={() => {
                      setActiveVideo(null);
                      viewProductDetail(modalProduct.id);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold text-xs flex items-center gap-2 cursor-pointer shadow-sm"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    <span>{lang === 'ar' ? 'عرض تفاصيل وشراء المنتج' : 'View & Buy Product'}</span>
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
