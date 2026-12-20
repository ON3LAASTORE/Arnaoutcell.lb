import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import jsQR from 'jsqr';
import {
  QrCode,
  X,
  SwitchCamera,
  Zap,
  Upload,
  RefreshCw,
  AlertTriangle,
  Loader2,
  CheckCircle2,
  ScanLine,
  Tag,
  TicketPercent,
} from 'lucide-react';
import { Language } from '../types';
import { CameraErrorFeedback } from '../utils/qrPayloadParser';
import { PromoValidationResult } from '../utils/checkoutHelpers';
import {
  formatCouponSavingsSummary,
  isValidCouponQrImageFile,
  mapCouponCameraErrorToMessage,
  parseScannedCouponCode,
} from '../utils/couponQrHelpers';

interface NativeBarcodeResult {
  rawValue?: string;
}

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<NativeBarcodeResult[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
}

export interface CouponQrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  /**
   * Validates and applies a promo code directly against the active cart/checkout state.
   * Must return the resulting PromoValidationResult so the modal can reflect exact savings or errors.
   */
  onApplyCoupon: (code: string) => PromoValidationResult;
}

interface ScanOutcome {
  rawCode: string;
  normalizedCode: string;
  validation: PromoValidationResult;
}

export const CouponQrScannerModal: React.FC<CouponQrScannerModalProps> = ({
  isOpen,
  onClose,
  lang,
  onApplyCoupon,
}) => {
  const isAr = lang === 'ar';

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasDecodedRef = useRef(false);
  const lastDecodeAtRef = useRef(0);
  const nativeDetectorRef = useRef<NativeBarcodeDetector | null>(null);
  const isNativeDetectingRef = useRef(false);
  const onApplyCouponRef = useRef(onApplyCoupon);
  const onCloseRef = useRef(onClose);
  onApplyCouponRef.current = onApplyCoupon;
  onCloseRef.current = onClose;

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [retryTick, setRetryTick] = useState(0);
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<CameraErrorFeedback | null>(null);
  const [supportsTorch, setSupportsTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [imageNotice, setImageNotice] = useState<string | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setSupportsTorch(false);
    setTorchOn(false);
  }, []);

  const handleClose = useCallback(() => {
    stopCamera();
    setOutcome(null);
    setImageNotice(null);
    setManualInput('');
    onCloseRef.current();
  }, [stopCamera]);

  const handleDecodedPayload = useCallback(
    (rawPayload: string) => {
      const trimmed = rawPayload.trim();
      if (!trimmed) return;
      const parsed = parseScannedCouponCode(trimmed);
      if (!parsed) {
        setImageNotice(
          isAr
            ? 'تعذر استخراج كود خصم صالح من هذا الرمز. يرجى المحاولة برمز أو صورة أخرى.'
            : 'Could not extract a promo code from that scan. Please try another QR code or image.'
        );
        return;
      }

      hasDecodedRef.current = true;
      stopCamera();
      setImageNotice(null);
      const validation = onApplyCouponRef.current(parsed.couponCode);
      setOutcome({
        rawCode: trimmed,
        normalizedCode: parsed.couponCode,
        validation,
      });
    },
    [isAr, stopCamera]
  );

  const handleScanAgain = useCallback(() => {
    hasDecodedRef.current = false;
    setOutcome(null);
    setImageNotice(null);
    setManualInput('');
    setRetryTick((t) => t + 1);
  }, []);

  // Reset modal state on open
  useEffect(() => {
    if (!isOpen) return;
    setOutcome(null);
    setImageNotice(null);
    setManualInput('');
    hasDecodedRef.current = false;
  }, [isOpen]);

  // Body scroll lock & Escape close handler
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, handleClose]);

  // Camera stream & continuous frame scanner
  useEffect(() => {
    if (!isOpen || outcome !== null) {
      stopCamera();
      return;
    }

    let cancelled = false;
    hasDecodedRef.current = false;
    setCameraStatus('starting');
    setCameraError(null);

    if (!nativeDetectorRef.current && typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        const DetectorCtor = (
          window as unknown as { BarcodeDetector: NativeBarcodeDetectorConstructor }
        ).BarcodeDetector;
        nativeDetectorRef.current = new DetectorCtor({
          formats: ['qr_code', 'code_128', 'code_39', 'ean_13'],
        });
      } catch {
        nativeDetectorRef.current = null;
      }
    }

    const startStream = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraStatus('error');
          setCameraError(
            mapCouponCameraErrorToMessage(new Error('mediadevices unsupported'), lang)
          );
        }
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch (primaryErr) {
        const errName = primaryErr instanceof Error ? primaryErr.name : '';
        if (errName === 'OverconstrainedError') {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          } catch (fallbackErr) {
            if (!cancelled) {
              setCameraStatus('error');
              setCameraError(mapCouponCameraErrorToMessage(fallbackErr, lang));
            }
            return;
          }
        } else {
          if (!cancelled) {
            setCameraStatus('error');
            setCameraError(mapCouponCameraErrorToMessage(primaryErr, lang));
          }
          return;
        }
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;

      const videoEl = videoRef.current;
      if (!videoEl) return;
      videoEl.muted = true;
      videoEl.setAttribute('playsinline', 'true');
      videoEl.srcObject = stream;
      void videoEl.play().catch(() => {
        // Play resolves once the browser receives video frames
      });

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
        try {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
          };
          setSupportsTorch(Boolean(caps.torch));
        } catch {
          setSupportsTorch(false);
        }
      }

      setCameraStatus('active');

      const scanFrame = (now: number) => {
        if (cancelled || hasDecodedRef.current) return;

        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (
          video &&
          canvas &&
          video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
          video.videoWidth > 0 &&
          video.videoHeight > 0 &&
          now - lastDecodeAtRef.current >= 120
        ) {
          lastDecodeAtRef.current = now;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            const maxDim = 960;
            const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
            const targetW = Math.max(1, Math.round(video.videoWidth * scale));
            const targetH = Math.max(1, Math.round(video.videoHeight * scale));

            if (canvas.width !== targetW || canvas.height !== targetH) {
              canvas.width = targetW;
              canvas.height = targetH;
            }

            ctx.drawImage(video, 0, 0, targetW, targetH);
            const imageData = ctx.getImageData(0, 0, targetW, targetH);
            const qrResult = jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: 'attemptBoth',
            });

            if (qrResult?.data?.trim()) {
              handleDecodedPayload(qrResult.data);
              return;
            }

            if (nativeDetectorRef.current && !isNativeDetectingRef.current) {
              isNativeDetectingRef.current = true;
              nativeDetectorRef.current
                .detect(canvas)
                .then((codes) => {
                  const match = codes.find(
                    (c) => typeof c.rawValue === 'string' && c.rawValue.trim()
                  );
                  if (!cancelled && !hasDecodedRef.current && match?.rawValue) {
                    handleDecodedPayload(match.rawValue);
                  }
                })
                .catch(() => {
                  // Ignore frame detector miss
                })
                .finally(() => {
                  isNativeDetectingRef.current = false;
                });
            }
          }
        }

        rafRef.current = requestAnimationFrame(scanFrame);
      };

      rafRef.current = requestAnimationFrame(scanFrame);
    };

    startStream();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen, outcome, facingMode, retryTick, lang, stopCamera, handleDecodedPayload]);

  const handleToggleTorch = async () => {
    const stream = streamRef.current;
    if (!stream) return;
    const [track] = stream.getVideoTracks();
    if (!track) return;
    const nextTorch = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextTorch } as MediaTrackConstraintSet],
      });
      setTorchOn(nextTorch);
    } catch {
      setSupportsTorch(false);
    }
  };

  const handleSwitchCamera = () => {
    stopCamera();
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!isValidCouponQrImageFile(file)) {
      setImageNotice(
        isAr
          ? 'يرجى اختيار ملف صورة صالح (PNG أو JPG أو WebP) بحجم أقل من 10MB.'
          : 'Please select a valid image file (PNG, JPG, or WebP) under 10MB.'
      );
      return;
    }

    setIsProcessingImage(true);
    setImageNotice(null);

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to load image'));
        el.src = objectUrl;
      });

      const canvas = document.createElement('canvas');
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'attemptBoth',
      });

      if (decoded?.data?.trim()) {
        handleDecodedPayload(decoded.data);
        return;
      }

      if (nativeDetectorRef.current) {
        const codes = await nativeDetectorRef.current.detect(canvas);
        const match = codes.find((c) => typeof c.rawValue === 'string' && c.rawValue.trim());
        if (match?.rawValue) {
          handleDecodedPayload(match.rawValue);
          return;
        }
      }

      setImageNotice(
        isAr
          ? 'لم يتم العثور على رمز QR واضح في هذه الصورة. يرجى التأكد من وضوح الكود والمحاولة مجدداً.'
          : 'No clear QR code was detected in that image. Try a sharper screenshot or closer photo.'
      );
    } catch {
      setImageNotice(
        isAr
          ? 'تعذر قراءة الصورة المختارة. يرجى رفع صورة PNG أو JPG صالحة.'
          : 'Unable to read that image file. Please choose a valid PNG or JPG photo.'
      );
    } finally {
      URL.revokeObjectURL(objectUrl);
      setIsProcessingImage(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    handleDecodedPayload(manualInput.trim());
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="presentation"
      data-testid="coupon-qr-scanner-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="coupon-qr-scanner-title"
        data-testid="coupon-qr-scanner-modal"
        dir={isAr ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#F5F8FC] dark:bg-[#111A2E] border-b border-[#DCE5F0] dark:border-[#1E293B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EAF3FF] dark:bg-[#172540] border border-[#BAE6FD] dark:border-[#1E3A5F] text-[#007AFF] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="coupon-qr-scanner-title"
                className="text-sm sm:text-base font-black text-[#172033] dark:text-[#F8FAFC]"
              >
                {isAr ? 'مسح كوبون الخصم' : 'Scan Coupon QR'}
              </h2>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                {isAr
                  ? 'وجّه الكاميرا نحو رمز كوبون الخصم لتطبيقه فوراً.'
                  : 'Scan a promo QR code to apply your discount instantly.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            data-testid="coupon-qr-scanner-close"
            aria-label={isAr ? 'إغلاق ماسح الكوبون' : 'Close coupon QR scanner'}
            className="w-9 h-9 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] hover:bg-slate-200/60 dark:hover:bg-slate-800 text-[#475569] dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {outcome === null ? (
            <>
              {/* Live Camera Viewfinder */}
              <div className="relative w-full aspect-[4/3] max-h-[290px] rounded-2xl bg-slate-950 border border-[#DCE5F0]/40 dark:border-[#1E293B] overflow-hidden flex items-center justify-center">
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className={`w-full h-full object-cover ${
                    cameraStatus === 'active' ? 'opacity-100' : 'opacity-0'
                  }`}
                />
                <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

                {cameraStatus === 'active' && (
                  <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-5">
                    <div className="w-44 h-44 sm:w-48 sm:h-48 relative">
                      <span className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-[#00BAF2] rounded-tl-xl" />
                      <span className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-[#00BAF2] rounded-tr-xl" />
                      <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-[#00BAF2] rounded-bl-xl" />
                      <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-[#00BAF2] rounded-br-xl" />
                      <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-[2px] bg-[#00BAF2]/90 shadow-[0_0_10px_#00BAF2]" />
                    </div>
                    <span className="mt-3.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/80 text-white text-[11px] font-semibold">
                      <ScanLine className="w-3.5 h-3.5 text-[#00BAF2]" />
                      <span>
                        {isAr ? 'ضع رمز الكوبون داخل الإطار' : 'Align coupon QR inside frame'}
                      </span>
                    </span>
                  </div>
                )}

                {cameraStatus === 'starting' && (
                  <div
                    data-testid="coupon-qr-camera-starting"
                    className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-6 text-center text-white"
                  >
                    <Loader2 className="w-7 h-7 animate-spin text-[#00BAF2]" />
                    <p className="text-xs sm:text-sm font-semibold">
                      {isAr ? 'جاري تشغيل الكاميرا...' : 'Requesting camera permission...'}
                    </p>
                    <p className="text-[11px] text-slate-300 max-w-xs leading-relaxed">
                      {isAr
                        ? 'اسمح بالوصول للكاميرا لمسح كوبون الخصم فوراً.'
                        : 'Allow camera access in your browser prompt to scan your promo coupon.'}
                    </p>
                  </div>
                )}

                {cameraStatus === 'error' && cameraError && (
                  <div
                    data-testid="coupon-qr-camera-error"
                    className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 text-center bg-slate-900 text-white"
                  >
                    <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center">
                      <AlertTriangle className="w-5 h-5" />
                    </div>
                    <div className="space-y-1 max-w-sm">
                      <h3 className="text-sm font-bold text-white">{cameraError.title}</h3>
                      <p className="text-xs text-slate-300 leading-relaxed">{cameraError.detail}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRetryTick((t) => t + 1)}
                      className="h-9 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{isAr ? 'إعادة المحاولة' : 'Retry Camera'}</span>
                    </button>
                  </div>
                )}
              </div>

              {imageNotice && (
                <div
                  role="status"
                  data-testid="coupon-qr-image-notice"
                  className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>{imageNotice}</span>
                </div>
              )}

              {/* Camera Controls + Upload Fallback */}
              <div className="flex flex-wrap items-center gap-2">
                {cameraStatus === 'active' && (
                  <button
                    type="button"
                    onClick={handleSwitchCamera}
                    className="h-10 px-3 rounded-xl bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] text-[#172033] dark:text-[#F8FAFC] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <SwitchCamera className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8]" />
                    <span>
                      {facingMode === 'environment'
                        ? isAr
                          ? 'الأمامية'
                          : 'Front Cam'
                        : isAr
                        ? 'الخلفية'
                        : 'Rear Cam'}
                    </span>
                  </button>
                )}

                {supportsTorch && cameraStatus === 'active' && (
                  <button
                    type="button"
                    onClick={handleToggleTorch}
                    aria-pressed={torchOn}
                    className={`h-10 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      torchOn
                        ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                        : 'bg-[#F5F8FC] dark:bg-[#111A2E] border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-[#F8FAFC] hover:border-[#007AFF]'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{isAr ? 'الفلاش' : 'Flash'}</span>
                  </button>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                  data-testid="coupon-qr-file-input"
                  aria-label={isAr ? 'رفع صورة كوبون QR' : 'Upload coupon QR image'}
                />
                <button
                  type="button"
                  disabled={isProcessingImage}
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="coupon-qr-upload-btn"
                  className="h-10 px-3.5 rounded-xl bg-[#EAF3FF] dark:bg-[#172540] border border-[#BAE6FD] dark:border-[#1E3A5F] hover:border-[#007AFF] text-[#007AFF] dark:text-[#38BDF8] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  {isProcessingImage ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{isAr ? 'رفع صورة QR' : 'Upload QR Image'}</span>
                </button>
              </div>

              {/* Manual Promo Code Fallback */}
              <form
                onSubmit={handleManualSubmit}
                className="pt-3 border-t border-[#DCE5F0] dark:border-[#1E293B] space-y-2"
              >
                <label
                  htmlFor="coupon-qr-manual-input"
                  className="block text-[11px] font-semibold text-[#64748B] dark:text-slate-400"
                >
                  {isAr
                    ? 'أو أدخل/الصق كود الخصم أو رابط الكوبون يدوياً:'
                    : 'Or paste a coupon code or promo link directly:'}
                </label>
                <div className="flex items-stretch gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Tag className="w-3.5 h-3.5 text-[#64748B] absolute left-3 rtl:left-auto rtl:right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="coupon-qr-manual-input"
                      data-testid="coupon-qr-manual-input"
                      type="text"
                      value={manualInput}
                      onChange={(e) => setManualInput(e.target.value)}
                      dir="ltr"
                      placeholder="ONALAA10 / FREESHIP"
                      className="w-full h-10 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] pl-8 pr-3 rtl:pl-3 rtl:pr-8 text-xs font-mono uppercase tracking-wider text-[#172033] dark:text-[#F8FAFC] placeholder-slate-400 focus:outline-none focus:border-[#007AFF]"
                    />
                  </div>
                  <button
                    type="submit"
                    data-testid="coupon-qr-manual-submit"
                    className="h-10 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <TicketPercent className="w-3.5 h-3.5" />
                    <span>{isAr ? 'تطبيق' : 'Apply'}</span>
                  </button>
                </div>
              </form>
            </>
          ) : outcome.validation.isValid ? (
            /* Valid Coupon Applied State */
            <div data-testid="coupon-qr-success" className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 space-y-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-black text-emerald-900 dark:text-emerald-200">
                      {isAr ? 'تم تطبيق كوبون الخصم بنجاح' : 'Coupon Applied Successfully'}
                    </p>
                    <p className="text-xs text-emerald-800 dark:text-emerald-300">
                      {isAr ? outcome.validation.messageAr : outcome.validation.messageEn}
                    </p>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-emerald-200/80 dark:border-emerald-800/50 flex flex-wrap items-start justify-between gap-3 text-xs">
                  <div>
                    <span className="block text-[10px] font-semibold text-emerald-700/80 dark:text-emerald-400/80">
                      {isAr ? 'كود الخصم' : 'Promo Code'}
                    </span>
                    <span
                      dir="ltr"
                      data-testid="coupon-qr-applied-code"
                      className="font-mono font-black text-[#172033] dark:text-[#F8FAFC] tracking-wider"
                    >
                      {outcome.validation.normalizedCode}
                    </span>
                  </div>
                  <div className="text-right rtl:text-left">
                    <span className="block text-[10px] font-semibold text-emerald-700/80 dark:text-emerald-400/80">
                      {isAr ? 'قيمة التوفير' : 'Discount'}
                    </span>
                    <span className="font-bold text-[#16A34A] dark:text-emerald-400 tabular-nums whitespace-nowrap">
                      {formatCouponSavingsSummary(
                        outcome.validation.normalizedCode,
                        outcome.validation.discount,
                        lang
                      )}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={handleClose}
                  data-testid="coupon-qr-done-btn"
                  className="w-full sm:w-auto sm:flex-1 h-11 shrink-0 px-5 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isAr ? 'تم والمتابعة' : 'Done & Continue'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleScanAgain}
                  data-testid="coupon-qr-scan-another-btn"
                  className="w-full sm:w-auto h-11 shrink-0 px-4 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#111A2E] hover:border-[#007AFF] text-[#172033] dark:text-[#F8FAFC] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{isAr ? 'مسح آخر' : 'Scan Another'}</span>
                </button>
              </div>
            </div>
          ) : (
            /* Invalid / Expired Coupon Feedback */
            <div data-testid="coupon-qr-invalid" className="space-y-4">
              <div className="p-4 rounded-2xl bg-rose-50/90 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/70 space-y-2">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-[#DC2626] dark:text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-black text-rose-900 dark:text-rose-200">
                      {isAr ? outcome.validation.messageAr : outcome.validation.messageEn}
                    </p>
                    <p className="text-xs text-rose-800/90 dark:text-rose-300/90 break-all">
                      {isAr ? 'الرمز الممسوح: ' : 'Scanned code: '}
                      <span dir="ltr" className="font-mono font-bold">
                        {outcome.normalizedCode}
                      </span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={handleScanAgain}
                  data-testid="coupon-qr-retry-btn"
                  className="w-full sm:w-auto sm:flex-1 h-11 shrink-0 px-5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{isAr ? 'إعادة المسح' : 'Scan Again'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full sm:w-auto h-11 shrink-0 px-4 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-transparent hover:border-[#007AFF] text-[#475569] dark:text-slate-300 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isAr ? 'إغلاق' : 'Close'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CouponQrScannerModal;
