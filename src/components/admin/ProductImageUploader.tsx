import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  ExternalLink,
  ImagePlus,
  Loader2,
  RefreshCw,
  Server,
  X,
} from 'lucide-react';
import {
  formatFileSize,
  PRODUCT_UPLOAD_MAX_IMAGE_SIZE,
  validateImageFile,
} from '../../utils/imageUploadHelpers';
import { optimizeUploadedImage } from '../../utils/imageCompression';
import { uploadProductImageFile } from '../../services/storageService';
import {
  DirectFirebaseUploadResult,
  FirebaseStorageUploadError,
  isFirebaseStorageBucketAvailable,
  uploadProductImageToFirebaseStorage,
} from '../../services/firebaseStorageService';
import {
  computeUploadProgress,
  FirebaseImageUploadStage,
  shouldFallbackToStoreServerUpload,
} from '../../utils/firebaseStorageUploadHelpers';
import { getFirebaseStorageBucket } from '../../firebase';

export interface ProductImageUploadMeta {
  setAsPrimary?: boolean;
  storagePath?: string;
  source: 'firebase' | 'server' | 'base64';
  bucket?: string;
}

export interface ProductImageUploaderProps {
  onImageConverted?: (
    imageUrlOrData: string,
    fileName?: string,
    meta?: ProductImageUploadMeta
  ) => void | Promise<void>;
  onFirebaseUploadComplete?: (
    result: DirectFirebaseUploadResult,
    meta: { setAsPrimary: boolean }
  ) => void | Promise<void>;
  onUploadingChange?: (uploading: boolean) => void;
  productId?: string | null;
  maxSizeBytes?: number;
  uploadMode?: 'firebase' | 'server' | 'base64';
  title?: string;
  className?: string;
  resetAfterUpload?: boolean;
  lang?: 'en' | 'ar';
  showPrimaryToggle?: boolean;
}

export default function ProductImageUploader({
  onImageConverted,
  onFirebaseUploadComplete,
  onUploadingChange,
  productId,
  maxSizeBytes = PRODUCT_UPLOAD_MAX_IMAGE_SIZE,
  uploadMode = 'firebase',
  title,
  className = '',
  resetAfterUpload = false,
  lang = 'en',
  showPrimaryToggle = true,
}: ProductImageUploaderProps) {
  const isAr = lang === 'ar';
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [fileSizeLabel, setFileSizeLabel] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [errorCode, setErrorCode] = useState<string>('');
  const [uploadSuccess, setUploadSuccess] = useState<string>('');
  const [mappedUrl, setMappedUrl] = useState<string>('');
  const [mappedStoragePath, setMappedStoragePath] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [setAsPrimary, setSetAsPrimary] = useState<boolean>(false);

  const [stage, setStage] = useState<FirebaseImageUploadStage>('idle');
  const [activeTransferTarget, setActiveTransferTarget] = useState<'firebase' | 'server' | 'base64'>(
    uploadMode
  );
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [bytesTransferred, setBytesTransferred] = useState<number>(0);
  const [totalBytes, setTotalBytes] = useState<number>(0);

  const objectPreviewRef = useRef<string | null>(null);
  const cancelTaskRef = useRef<(() => void) | null>(null);
  const lastSelectedFileRef = useRef<File | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isUploading =
    stage === 'preparing' || stage === 'uploading' || stage === 'mapping';

  const resolvedTitle =
    title ||
    (uploadMode === 'firebase'
      ? isAr
        ? 'رفع صورة المنتج إلى Firebase Storage (JPG, PNG, WebP)'
        : 'Upload Product Image to Firebase Storage (JPG, PNG, WebP)'
      : isAr
      ? 'رفع صورة المنتج (JPG, PNG, WebP)'
      : 'Upload Product Image (JPG, PNG, WebP)');

  const bucketName = getFirebaseStorageBucket();
  const maxSizeMbLabel = Math.max(1, Math.round(maxSizeBytes / (1024 * 1024)));

  const revokeActiveObjectUrl = () => {
    if (objectPreviewRef.current) {
      try {
        URL.revokeObjectURL(objectPreviewRef.current);
      } catch {
        // Ignore cleanup errors
      }
      objectPreviewRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cancelTaskRef.current?.();
      revokeActiveObjectUrl();
      if (copiedTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    };
  }, []);

  const resetProgressIndicators = () => {
    setProgressPercent(0);
    setBytesTransferred(0);
    setTotalBytes(0);
    cancelTaskRef.current = null;
  };

  const executeUpload = async (
    file: File,
    overrideMode?: 'firebase' | 'server' | 'base64'
  ) => {
    const mode = overrideMode ?? uploadMode;
    lastSelectedFileRef.current = file;

    const validation = validateImageFile(file, maxSizeBytes);
    if (!validation.valid) {
      setError(validation.error || 'Invalid file format or size.');
      setErrorCode('storage/invalid-file');
      setStage('error');
      return;
    }

    setError('');
    setErrorCode('');
    setUploadSuccess('');
    setMappedUrl('');
    setMappedStoragePath('');
    setCopiedUrl(false);
    setFileName(file.name);
    setFileSizeLabel(formatFileSize(file.size));
    setTotalBytes(file.size);
    setBytesTransferred(0);
    setProgressPercent(0);
    setActiveTransferTarget(mode);
    setStage('preparing');

    revokeActiveObjectUrl();
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const instantPreview = URL.createObjectURL(file);
      objectPreviewRef.current = instantPreview;
      setImagePreviewUrl(instantPreview);
    }

    onUploadingChange?.(true);

    try {
      let persistedUrl = '';
      let uploadedPath = '';
      let uploadedBucket = bucketName;
      let resolvedSource: 'firebase' | 'server' | 'base64' = mode;

      const runServerFallbackUpload = async () => {
        resolvedSource = 'server';
        setActiveTransferTarget('server');
        setStage('uploading');
        const initialProgress = computeUploadProgress(Math.round(file.size * 0.05), file.size);
        setProgressPercent(Math.max(5, initialProgress.percent));
        setBytesTransferred(initialProgress.bytesTransferred);
        setTotalBytes(initialProgress.totalBytes);

        const uploaded = await uploadProductImageFile(file, {
          onProgress: (ev) => {
            setProgressPercent(ev.percent);
            setBytesTransferred(ev.loaded);
            setTotalBytes(ev.total);
          },
          onAbortReady: (abortFn) => {
            cancelTaskRef.current = abortFn;
          },
        });
        persistedUrl = uploaded.url;
        uploadedPath = '';
        uploadedBucket = '';
        setStage('mapping');
        setProgressPercent(100);
        setBytesTransferred(file.size);
      };

      if (mode === 'firebase') {
        const firebaseBucketReady = await isFirebaseStorageBucketAvailable();
        if (!firebaseBucketReady) {
          await runServerFallbackUpload();
        } else {
          try {
            setActiveTransferTarget('firebase');
            const firebaseResult = await uploadProductImageToFirebaseStorage({
              file,
              productId,
              maxSizeBytes,
              onProgress: (ev) => {
                setStage(ev.stage);
                setProgressPercent(ev.percent);
                setBytesTransferred(ev.bytesTransferred);
                setTotalBytes(ev.totalBytes);
                setMappedStoragePath(ev.storagePath);
              },
              onTaskCreated: (cancelFn) => {
                cancelTaskRef.current = cancelFn;
              },
            });

            persistedUrl = firebaseResult.downloadUrl;
            uploadedPath = firebaseResult.storagePath;
            uploadedBucket = firebaseResult.bucket;
            setStage('mapping');
            setProgressPercent(100);

            if (onFirebaseUploadComplete) {
              await onFirebaseUploadComplete(firebaseResult, { setAsPrimary });
            }
          } catch (firebaseErr) {
            if (shouldFallbackToStoreServerUpload(firebaseErr)) {
              await runServerFallbackUpload();
            } else {
              throw firebaseErr;
            }
          }
        }
      } else if (mode === 'server') {
        await runServerFallbackUpload();
      } else {
        setActiveTransferTarget('base64');
        setStage('uploading');
        setProgressPercent(50);
        persistedUrl = await optimizeUploadedImage(file, {
          maxDimension: 1400,
          maxDataUrlLength: 180_000,
          initialQuality: 0.85,
          preserveOriginal: false,
        });
        setStage('mapping');
        setProgressPercent(100);
        setBytesTransferred(file.size);
      }

      if (onImageConverted) {
        await onImageConverted(persistedUrl, file.name, {
          setAsPrimary,
          storagePath: uploadedPath || undefined,
          source: resolvedSource,
          bucket: uploadedBucket || undefined,
        });
      }

      revokeActiveObjectUrl();
      setStage('success');
      setMappedUrl(persistedUrl);
      setMappedStoragePath(uploadedPath);
      setUploadSuccess(
        resolvedSource === 'firebase'
          ? isAr
            ? `تم رفع "${file.name}" إلى Firebase Storage وربط الرابط ببيانات المنتج.`
            : `Uploaded "${file.name}" to Firebase Storage and mapped public URL to product.`
          : isAr
          ? `تم رفع "${file.name}" وإضافته إلى معرض المنتج.`
          : `Uploaded "${file.name}" and attached to product gallery.`
      );

      if (resetAfterUpload) {
        setImagePreviewUrl('');
        setFileName('');
        setFileSizeLabel('');
      } else {
        setImagePreviewUrl(persistedUrl);
      }
    } catch (err) {
      revokeActiveObjectUrl();
      const code =
        err instanceof FirebaseStorageUploadError
          ? err.code || ''
          : err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to upload product image. Please try another JPG, PNG, or WebP file.';

      if (code === 'storage/canceled') {
        setStage('canceled');
        setError(isAr ? 'تم إلغاء رفع الصورة قبل اكتماله.' : 'Image upload was canceled.');
      } else {
        console.warn('Product image upload warning:', err);
        setStage('error');
        setError(message);
      }
      setErrorCode(code);
      setImagePreviewUrl('');
      resetProgressIndicators();
    } finally {
      cancelTaskRef.current = null;
      onUploadingChange?.(false);
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await executeUpload(file);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isUploading) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await executeUpload(file);
  };

  const handleCancelUpload = () => {
    cancelTaskRef.current?.();
  };

  const handleCopyMappedUrl = async () => {
    if (!mappedUrl || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(mappedUrl);
      setCopiedUrl(true);
      if (copiedTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setCopiedUrl(false);
        copiedTimerRef.current = null;
      }, 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleRemovePreview = () => {
    revokeActiveObjectUrl();
    setImagePreviewUrl('');
    setFileName('');
    setFileSizeLabel('');
    setError('');
    setErrorCode('');
    setUploadSuccess('');
    setMappedUrl('');
    setMappedStoragePath('');
    setStage('idle');
    resetProgressIndicators();
  };

  const stageLabel = (() => {
    switch (stage) {
      case 'preparing':
        return isAr ? 'جارٍ تحضير الصورة للرفع...' : 'Preparing image for upload...';
      case 'uploading':
        return activeTransferTarget === 'firebase'
          ? isAr
            ? 'جارٍ الرفع إلى Firebase Storage...'
            : 'Transferring to Firebase Storage...'
          : activeTransferTarget === 'server'
          ? isAr
            ? 'جارٍ رفع الصورة إلى خادم المتجر...'
            : 'Uploading image to Store Server...'
          : isAr
          ? 'جارٍ ضغط وتجهيز الصورة...'
          : 'Optimizing product photo...';
      case 'mapping':
        return isAr
          ? 'جارٍ ربط الرابط العام بمستند المنتج...'
          : 'Mapping public URL to product gallery...';
      default:
        return '';
    }
  })();

  return (
    <div
      data-testid="product-image-uploader"
      onDragOver={(e) => {
        e.preventDefault();
        if (!isUploading) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setIsDragging(false);
      }}
      onDrop={handleDrop}
      className={`p-4 bg-white dark:bg-[#111A2E] rounded-2xl border transition-colors space-y-3 ${
        isDragging
          ? 'border-[#007AFF] bg-[#EAF3FF]/40 dark:bg-[#007AFF]/10'
          : 'border-[#DCE5F0] dark:border-[#1E293B]'
      } ${className}`}
    >
      {/* Header Row: Title + Unboxed Metadata */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC] truncate">
            {resolvedTitle}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
            <span>{uploadMode === 'firebase' ? 'Firebase Storage' : 'Catalog Storage'}</span>
            {bucketName && uploadMode === 'firebase' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[10px] truncate max-w-[220px]">{bucketName}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Max {maxSizeMbLabel} MB</span>
          </div>
        </div>

        {showPrimaryToggle && (
          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#475569] dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="uploader-set-primary-checkbox"
              checked={setAsPrimary}
              disabled={isUploading}
              onChange={(e) => setSetAsPrimary(e.target.checked)}
              className="w-3.5 h-3.5 rounded accent-[#007AFF] cursor-pointer"
            />
            <span>{isAr ? 'تعيين كصورة رئيسية' : 'Set as primary (#1)'}</span>
          </label>
        )}
      </div>

      {/* Dropzone & File Picker */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl border border-dashed border-[#CBD5E1] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-900/50">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#EAF3FF] dark:bg-blue-950/60 text-[#007AFF] flex items-center justify-center shrink-0">
            <CloudUpload className="w-4 h-4" />
          </div>
          <div className="min-w-0 text-xs">
            <p className="font-semibold text-[#172033] dark:text-slate-100 truncate">
              {isAr
                ? 'اسحب صورة المنتج هنا أو اختر ملفاً'
                : 'Drag and drop a product photo, or browse from device'}
            </p>
            <p className="text-[11px] text-[#64748B] dark:text-slate-400">
              {isAr ? 'يدعم JPG, PNG, WebP' : 'Supports PNG, JPG, and WebP'}
            </p>
          </div>
        </div>

        <div className="shrink-0">
          <input
            ref={fileInputRef}
            id={`product-uploader-input-${productId || 'draft'}`}
            type="file"
            data-testid="product-image-file-input"
            accept="image/png, image/jpeg, image/jpg, image/webp,.png,.jpg,.jpeg,.webp"
            disabled={isUploading}
            onChange={handleFileInputChange}
            className="sr-only"
          />
          <button
            type="button"
            disabled={isUploading}
            data-testid="product-image-browse-btn"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] focus-visible:ring-offset-2"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>{isAr ? 'اختر صورة' : 'Choose Image'}</span>
          </button>
        </div>
      </div>

      {/* Live Upload Progress Bar & Spinner */}
      {isUploading && (
        <div
          role="status"
          aria-live="polite"
          data-testid="product-image-upload-progress-panel"
          className="p-3.5 rounded-xl bg-[#EAF3FF] dark:bg-blue-950/30 border border-[#BAE6FD] dark:border-blue-800/60 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-[#0369A1] dark:text-sky-300 font-semibold">
              <Loader2
                data-testid="product-image-upload-spinner"
                className="w-4 h-4 animate-spin text-[#007AFF] shrink-0"
              />
              <span className="truncate">{stageLabel}</span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span
                data-testid="product-image-upload-percent"
                className="font-mono tabular-nums text-xs font-bold text-[#007AFF] dark:text-sky-300"
              >
                {progressPercent}%
              </span>
              {stage === 'uploading' && cancelTaskRef.current && (
                <button
                  type="button"
                  data-testid="product-image-upload-cancel-btn"
                  onClick={handleCancelUpload}
                  aria-label={isAr ? 'إلغاء الرفع' : 'Cancel upload'}
                  className="px-2 py-0.5 rounded-lg bg-white/80 hover:bg-white border border-[#BAE6FD] text-[11px] font-bold text-[#DC2626] inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <X className="w-3 h-3" />
                  <span>{isAr ? 'إلغاء' : 'Cancel'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Progress Bar Track */}
          <div
            role="progressbar"
            aria-label={
              isAr
                ? 'نسبة التقدم في رفع الصورة'
                : activeTransferTarget === 'firebase'
                ? 'Firebase Storage upload progress'
                : 'Product image upload progress'
            }
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
            data-testid="product-image-upload-progressbar"
            className="w-full h-2.5 rounded-full bg-white/90 dark:bg-slate-800 overflow-hidden border border-[#BAE6FD]/80 dark:border-slate-700"
          >
            <div
              data-testid="product-image-upload-progressbar-fill"
              className="h-full bg-[#007AFF] rounded-full transition-[width] duration-150 ease-out"
              style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] dark:text-slate-300">
            <span className="truncate font-mono max-w-[240px]">{fileName}</span>
            <span className="font-mono tabular-nums">
              {totalBytes > 0
                ? `${formatFileSize(bytesTransferred)} / ${formatFileSize(totalBytes)}`
                : fileSizeLabel}
            </span>
          </div>
        </div>
      )}

      {/* Error & Actionable Recovery */}
      {!isUploading && error && (
        <div
          role="alert"
          data-testid="product-image-upload-error"
          className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 space-y-2"
        >
          <div className="flex items-start gap-2 text-xs text-[#DC2626] dark:text-red-400 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p>{error}</p>
              {errorCode && (
                <p className="text-[11px] font-mono text-[#991B1B] dark:text-red-300/80">
                  Code: {errorCode}
                </p>
              )}
            </div>
          </div>

          {lastSelectedFileRef.current && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                data-testid="retry-firebase-upload-btn"
                onClick={() =>
                  lastSelectedFileRef.current && void executeUpload(lastSelectedFileRef.current, uploadMode)
                }
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-red-100/60 border border-red-200 text-xs font-bold text-[#DC2626] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isAr ? 'إعادة المحاولة' : 'Retry Upload'}</span>
              </button>

              {uploadMode === 'firebase' && (
                <button
                  type="button"
                  data-testid="fallback-server-upload-btn"
                  onClick={() =>
                    lastSelectedFileRef.current && void executeUpload(lastSelectedFileRef.current, 'server')
                  }
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#EAF3FF] border border-[#DCE5F0] text-xs font-bold text-[#007AFF] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Server className="w-3.5 h-3.5" />
                  <span>{isAr ? 'الرفع عبر خادم المتجر' : 'Upload via Store Server'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Upload Success & Public URL Mapping Summary */}
      {!isUploading && !error && uploadSuccess && (
        <div
          role="status"
          data-testid="product-image-upload-success"
          className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-2"
        >
          <div className="flex items-center gap-2 text-xs text-[#16A34A] dark:text-emerald-400 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="truncate">{uploadSuccess}</span>
          </div>

          {mappedUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-emerald-200/70 dark:border-emerald-800/40 text-[11px]">
              <div className="min-w-0 flex-1">
                <span className="text-[#475569] dark:text-slate-300 font-medium block truncate font-mono">
                  {mappedUrl}
                </span>
                {mappedStoragePath && (
                  <span className="text-[10px] text-[#64748B] dark:text-slate-400 font-mono block truncate">
                    gs://{bucketName}/{mappedStoragePath}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyMappedUrl}
                  data-testid="copy-mapped-url-btn"
                  className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-[#15803D] dark:text-emerald-300 hover:bg-emerald-100/60 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedUrl ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ الرابط' : 'Copy URL'}</span>
                </button>
                {mappedUrl.startsWith('http') && (
                  <a
                    href={mappedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-[#15803D] dark:text-emerald-300 hover:bg-emerald-100/60"
                    title={isAr ? 'فتح الرابط العام' : 'Open public image URL'}
                    aria-label="Open public image URL"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Instant Live Preview */}
      {imagePreviewUrl && (
        <div className="space-y-2 pt-1 border-t border-[#DCE5F0] dark:border-[#1E293B]">
          <div className="flex items-center justify-between text-xs text-gray-500 dark:text-slate-400">
            <span className="truncate max-w-[240px] font-mono text-[11px] tabular-nums">
              {fileName} {fileSizeLabel ? `· ${fileSizeLabel}` : ''}
            </span>
            {!isUploading && (
              <button
                type="button"
                onClick={handleRemovePreview}
                className="text-red-600 hover:text-red-700 hover:underline font-bold text-xs cursor-pointer"
              >
                {isAr ? 'إزالة المعاينة' : 'Clear Preview'}
              </button>
            )}
          </div>
          <div className="relative w-full h-40 rounded-xl overflow-hidden border border-[#DCE5F0] dark:border-[#1E293B] bg-gray-50 dark:bg-black/20">
            <img
              src={imagePreviewUrl}
              alt={fileName || 'Product Preview'}
              referrerPolicy="no-referrer"
              data-testid="product-image-live-preview"
              className="w-full h-full object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
