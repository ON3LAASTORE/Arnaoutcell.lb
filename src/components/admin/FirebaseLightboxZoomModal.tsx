import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  ImageOff,
  Plus,
  RotateCcw,
  Star,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatFileSize } from '../../utils/imageUploadHelpers';
import {
  clampPan,
  formatZoomPercent,
  getNextLightboxIndex,
  LIGHTBOX_MAX_ZOOM,
  LIGHTBOX_MIN_ZOOM,
  LightboxPanOffset,
  stepZoom,
  toggleZoom,
  wheelZoom,
} from '../../utils/lightboxZoomHelpers';
import {
  formatRelativeUploadTime,
  RecentFirebaseImageItem,
} from '../../utils/recentFirebaseImagesHelpers';

export interface FirebaseLightboxZoomModalProps {
  items: readonly RecentFirebaseImageItem[];
  activeItem: RecentFirebaseImageItem;
  lang: 'en' | 'ar';
  isAttached: boolean;
  isPrimary: boolean;
  isBroken: boolean;
  isCopied: boolean;
  onMarkBroken: (url: string) => void;
  onSelectItem: (item: RecentFirebaseImageItem) => void;
  onClose: () => void;
  onCopyUrl: (url: string) => void;
  onAttachImage?: (item: RecentFirebaseImageItem, options?: { setAsPrimary?: boolean }) => void;
}

export const FirebaseLightboxZoomModal: React.FC<FirebaseLightboxZoomModalProps> = ({
  items,
  activeItem,
  lang,
  isAttached,
  isPrimary,
  isBroken,
  isCopied,
  onMarkBroken,
  onSelectItem,
  onClose,
  onCopyUrl,
  onAttachImage,
}) => {
  const isAr = lang === 'ar';
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
    startedOnImage: boolean;
  } | null>(null);

  const [zoom, setZoom] = useState<number>(LIGHTBOX_MIN_ZOOM);
  const [pan, setPan] = useState<LightboxPanOffset>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const currentIndex = items.findIndex(
    (entry) =>
      entry.url === activeItem.url &&
      (entry.storagePath || '') === (activeItem.storagePath || '')
  );
  const canNavigate = items.length > 1 && currentIndex >= 0;

  const getStageSize = useCallback(() => {
    const el = stageRef.current;
    if (!el) return { width: 800, height: 600 };
    const rect = el.getBoundingClientRect();
    return { width: rect.width || 800, height: rect.height || 600 };
  }, []);

  const applyZoom = useCallback(
    (nextZoom: number) => {
      setZoom(nextZoom);
      setPan((prevPan) => clampPan(prevPan, nextZoom, getStageSize()));
    },
    [getStageSize]
  );

  const resetView = useCallback(() => {
    setZoom(LIGHTBOX_MIN_ZOOM);
    setPan({ x: 0, y: 0 });
    setIsDragging(false);
    dragStateRef.current = null;
  }, []);

  const navigate = useCallback(
    (direction: 'prev' | 'next') => {
      if (!canNavigate) return;
      const nextIdx = getNextLightboxIndex(currentIndex, items.length, direction);
      if (nextIdx >= 0 && items[nextIdx]) {
        onSelectItem(items[nextIdx]);
      }
    },
    [canNavigate, currentIndex, items, onSelectItem]
  );

  // Reset zoom & pan whenever active image changes
  useEffect(() => {
    resetView();
  }, [activeItem.url, activeItem.storagePath, resetView]);

  // Lock body scrolling while lightbox is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Non-passive wheel listener for smooth zoom without page scrolling
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const handleWheel = (event: WheelEvent) => {
      if (isBroken) return;
      event.preventDefault();
      setZoom((prevZoom) => {
        const nextZoom = wheelZoom(prevZoom, event.deltaY);
        setPan((prevPan) => clampPan(prevPan, nextZoom, getStageSize()));
        return nextZoom;
      });
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [getStageSize, isBroken]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setZoom((prev) => {
          const next = stepZoom(prev, 'in');
          setPan((p) => clampPan(p, next, getStageSize()));
          return next;
        });
        return;
      }
      if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        setZoom((prev) => {
          const next = stepZoom(prev, 'out');
          setPan((p) => clampPan(p, next, getStageSize()));
          return next;
        });
        return;
      }
      if (event.key === '0') {
        event.preventDefault();
        resetView();
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        navigate(isAr ? 'next' : 'prev');
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        navigate(isAr ? 'prev' : 'next');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [getStageSize, isAr, navigate, onClose, resetView]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isBroken || event.button !== 0) return;
    const imgEl = event.currentTarget.querySelector('img');
    const startedOnImage = Boolean(imgEl && event.target === imgEl);
    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: pan.x,
      originY: pan.y,
      moved: false,
      startedOnImage,
    };
    if (zoom > LIGHTBOX_MIN_ZOOM) {
      event.currentTarget.setPointerCapture(event.pointerId);
      setIsDragging(true);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 4) {
      drag.moved = true;
    }
    if (zoom <= LIGHTBOX_MIN_ZOOM) return;
    setPan(
      clampPan(
        { x: drag.originX + dx, y: drag.originY + dy },
        zoom,
        getStageSize()
      )
    );
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (zoom > LIGHTBOX_MIN_ZOOM && event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragStateRef.current = null;
    setIsDragging(false);

    // Treat a clean click (no drag) on the image as toggle zoom in/out
    if (!drag.moved && drag.startedOnImage) {
      applyZoom(toggleZoom(zoom));
    }
  };

  const isZoomed = zoom > LIGHTBOX_MIN_ZOOM + 0.01;
  const canZoomIn = zoom < LIGHTBOX_MAX_ZOOM - 0.01;
  const canZoomOut = zoom > LIGHTBOX_MIN_ZOOM + 0.01;

  const modalContent = (
    <div
      data-testid="recent-firebase-preview-modal"
      role="dialog"
      aria-modal="true"
      aria-label={activeItem.fileName}
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[200] bg-[#0B1120]/90 backdrop-blur-md flex flex-col"
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#0F172A]/85 border-b border-white/10 text-white shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <p className="text-sm font-bold truncate">{activeItem.fileName}</p>
            {canNavigate && (
              <span className="px-1.5 py-0.5 rounded-md bg-white/10 text-[10px] font-semibold text-white/80 tabular-nums shrink-0">
                {currentIndex + 1} / {items.length}
              </span>
            )}
          </div>
          {activeItem.productName && (
            <p className="text-[11px] text-white/60 truncate">{activeItem.productName}</p>
          )}
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center rounded-xl bg-white/10 border border-white/15 p-0.5">
            <button
              type="button"
              data-testid="lightbox-zoom-out-btn"
              onClick={() => applyZoom(stepZoom(zoom, 'out'))}
              disabled={!canZoomOut || isBroken}
              aria-label={isAr ? 'تصغير' : 'Zoom out'}
              title={isAr ? 'تصغير (-)' : 'Zoom out (-)'}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-white hover:bg-white/15 disabled:opacity-35 disabled:hover:bg-transparent cursor-pointer transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="lightbox-zoom-level"
              onClick={resetView}
              disabled={isBroken}
              title={isAr ? 'إعادة تعيين التكبير (0)' : 'Reset zoom (0)'}
              className="min-w-[46px] h-7 px-1.5 rounded-lg text-[11px] font-bold tabular-nums text-white hover:bg-white/15 cursor-pointer transition-colors"
            >
              {formatZoomPercent(zoom)}
            </button>
            <button
              type="button"
              data-testid="lightbox-zoom-in-btn"
              onClick={() => applyZoom(stepZoom(zoom, 'in'))}
              disabled={!canZoomIn || isBroken}
              aria-label={isAr ? 'تكبير' : 'Zoom in'}
              title={isAr ? 'تكبير (+)' : 'Zoom in (+)'}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-white hover:bg-white/15 disabled:opacity-35 disabled:hover:bg-transparent cursor-pointer transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {isZoomed && (
            <button
              type="button"
              data-testid="lightbox-zoom-reset-btn"
              onClick={resetView}
              aria-label={isAr ? 'إعادة ضبط العرض' : 'Reset view'}
              title={isAr ? 'إعادة ضبط العرض (0)' : 'Reset view (0)'}
              className="h-8 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isAr ? 'إعادة' : 'Reset'}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="lightbox-close-btn"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق المعاينة' : 'Close lightbox'}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Zoomable Stage */}
      <div
        ref={stageRef}
        data-testid="lightbox-zoom-stage"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragStateRef.current = null;
          setIsDragging(false);
        }}
        className={`relative flex-1 min-h-[240px] flex items-center justify-center overflow-hidden select-none p-4 sm:p-6 ${
          isZoomed
            ? isDragging
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : ''
        }`}
        style={{ touchAction: isZoomed ? 'none' : 'auto' }}
      >
        {/* Previous / Next Navigation Buttons */}
        {canNavigate && (
          <>
            <button
              type="button"
              data-testid="lightbox-prev-btn"
              onClick={(e) => {
                e.stopPropagation();
                navigate('prev');
              }}
              aria-label={isAr ? 'الصورة السابقة' : 'Previous image'}
              className={`absolute top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#0F172A]/75 hover:bg-[#0F172A] border border-white/20 text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors ${
                isAr ? 'right-3 sm:right-5' : 'left-3 sm:left-5'
              }`}
            >
              {isAr ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
            </button>
            <button
              type="button"
              data-testid="lightbox-next-btn"
              onClick={(e) => {
                e.stopPropagation();
                navigate('next');
              }}
              aria-label={isAr ? 'الصورة التالية' : 'Next image'}
              className={`absolute top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#0F172A]/75 hover:bg-[#0F172A] border border-white/20 text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors ${
                isAr ? 'left-3 sm:left-5' : 'right-3 sm:right-5'
              }`}
            >
              {isAr ? <ChevronLeft className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
            </button>
          </>
        )}

        {isBroken ? (
          <div
            className="flex flex-col items-center gap-2 text-white/70 bg-white/5 border border-white/10 rounded-2xl px-8 py-6"
            onClick={(e) => e.stopPropagation()}
          >
            <ImageOff className="w-9 h-9 text-white/40" />
            <span className="text-xs font-medium">
              {isAr
                ? 'تعذر تحميل معاينة هذه الصورة.'
                : 'Unable to load preview for this image.'}
            </span>
          </div>
        ) : (
          <img
            data-testid="lightbox-zoom-image"
            src={activeItem.url}
            alt={activeItem.fileName}
            draggable={false}
            onError={() => onMarkBroken(activeItem.url)}
            onClick={(e) => e.stopPropagation()}
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className={`max-h-[calc(100vh-220px)] max-w-full object-contain rounded-lg shadow-2xl will-change-transform ${
              isDragging ? 'transition-none' : 'transition-transform duration-150 ease-out'
            } ${isZoomed ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'}`}
          />
        )}

        {!isBroken && !isZoomed && (
          <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/50 text-[10.5px] font-medium text-white/75 whitespace-nowrap">
            {isAr
              ? 'انقر أو استخدم عجلة الماوس للتكبير · Esc للإغلاق'
              : 'Click image or scroll to zoom · Esc to close'}
          </p>
        )}
      </div>

      {/* Bottom Metadata & Action Bar */}
      <div
        className="px-4 py-3 bg-[#0F172A]/90 border-t border-white/10 text-white shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-white/70 min-w-0">
            <span
              className="font-mono text-[10.5px] text-white/85 truncate max-w-[260px] sm:max-w-[340px]"
              title={activeItem.storagePath || activeItem.url}
            >
              {activeItem.storagePath || '—'}
            </span>
            <span className="shrink-0">{formatRelativeUploadTime(activeItem.uploadedAt, lang)}</span>
            {typeof activeItem.sizeBytes === 'number' && activeItem.sizeBytes > 0 && (
              <span className="tabular-nums shrink-0">{formatFileSize(activeItem.sizeBytes)}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onAttachImage && (
              <button
                type="button"
                data-testid="recent-firebase-attach-btn"
                onClick={() => {
                  onAttachImage(activeItem);
                  onClose();
                }}
                className="px-3 py-1.5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {isAttached ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>
                  {isAttached
                    ? isAr
                      ? 'مرفقة بالمنتج'
                      : 'Already Attached'
                    : isAr
                    ? 'إرفاق بالمنتج'
                    : 'Attach to Product'}
                </span>
              </button>
            )}

            {onAttachImage && !isPrimary && (
              <button
                type="button"
                data-testid="recent-firebase-set-primary-btn"
                onClick={() => {
                  onAttachImage(activeItem, { setAsPrimary: true });
                  onClose();
                }}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Star className="w-3.5 h-3.5" />
                <span>{isAr ? 'تعيين كرئيسية' : 'Set as Primary'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onCopyUrl(activeItem.url)}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              {isCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">{isAr ? 'تم النسخ' : 'Copied'}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>{isAr ? 'نسخ الرابط' : 'Copy URL'}</span>
                </>
              )}
            </button>

            <a
              href={activeItem.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isAr ? 'فتح' : 'Open'}</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};

export default FirebaseLightboxZoomModal;
