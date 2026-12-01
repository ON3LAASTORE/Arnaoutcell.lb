import React, { useEffect, useRef, useState } from 'react';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  formatFileSize,
  PRODUCT_UPLOAD_MAX_IMAGE_SIZE,
  validateImageFile,
} from '../../utils/imageUploadHelpers';
import { optimizeUploadedImage } from '../../utils/imageCompression';
import { uploadProductImageFile } from '../../services/storageService';

export interface ProductImageUploaderProps {
  onImageConverted?: (imageUrlOrData: string, fileName?: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
  maxSizeBytes?: number;
  uploadMode?: 'server' | 'base64';
  title?: string;
  className?: string;
  resetAfterUpload?: boolean;
}

export default function ProductImageUploader({
  onImageConverted,
  onUploadingChange,
  maxSizeBytes = PRODUCT_UPLOAD_MAX_IMAGE_SIZE,
  uploadMode = 'server',
  title = 'Upload Product Image (JPG, PNG, WebP)',
  className = '',
  resetAfterUpload = false,
}: ProductImageUploaderProps) {
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [fileSizeLabel, setFileSizeLabel] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [uploadSuccess, setUploadSuccess] = useState<string>('');
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const objectPreviewRef = useRef<string | null>(null);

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
      revokeActiveObjectUrl();
    };
  }, []);

  const maxSizeMbLabel = Math.max(1, Math.round(maxSizeBytes / (1024 * 1024)));

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadSuccess('');

    // Validate size and MIME/extension before touching state/upload
    const validation = validateImageFile(file, maxSizeBytes);
    if (!validation.valid) {
      setError(validation.error || 'Invalid file format or size.');
      return;
    }

    setError('');
    setFileName(file.name);
    setFileSizeLabel(formatFileSize(file.size));

    // Provide an instant live local preview immediately upon selection
    revokeActiveObjectUrl();
    let instantPreview = '';
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      instantPreview = URL.createObjectURL(file);
      objectPreviewRef.current = instantPreview;
      setImagePreviewUrl(instantPreview);
    }

    setIsUploading(true);
    onUploadingChange?.(true);

    try {
      let persistedUrl = '';
      if (uploadMode === 'server') {
        const uploaded = await uploadProductImageFile(file);
        persistedUrl = uploaded.url;
      } else {
        persistedUrl = await optimizeUploadedImage(file, {
          maxDimension: 1400,
          maxDataUrlLength: 180_000,
          initialQuality: 0.85,
          preserveOriginal: false,
        });
      }

      revokeActiveObjectUrl();
      if (!resetAfterUpload) {
        setImagePreviewUrl(persistedUrl);
      } else {
        setImagePreviewUrl('');
        setFileName('');
        setFileSizeLabel('');
        setUploadSuccess(`Uploaded "${file.name}" and added to product gallery.`);
      }

      if (onImageConverted) {
        onImageConverted(persistedUrl, file.name);
      }
    } catch (err) {
      console.warn('Product image upload warning:', err);
      revokeActiveObjectUrl();
      setImagePreviewUrl('');
      setFileName('');
      setFileSizeLabel('');
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to upload product image. Please try another JPG, PNG, or WebP file.'
      );
    } finally {
      setIsUploading(false);
      onUploadingChange?.(false);
    }
  };

  const handleRemove = () => {
    revokeActiveObjectUrl();
    setImagePreviewUrl('');
    setFileName('');
    setFileSizeLabel('');
    setError('');
    setUploadSuccess('');
  };

  return (
    <div
      className={`p-4 bg-white dark:bg-[#111A2E] rounded-2xl shadow-xs border border-[#DCE5F0] dark:border-[#1E293B] space-y-3 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">{title}</h3>
        <span className="text-[10px] text-[#64748B] dark:text-slate-400 font-medium">
          Max {maxSizeMbLabel}MB (PNG, JPG, WebP)
        </span>
      </div>

      <label className="block">
        <span className="sr-only">Choose product image</span>
        <input
          type="file"
          data-testid="product-image-file-input"
          accept="image/png, image/jpeg, image/jpg, image/webp,.png,.jpg,.jpeg,.webp"
          disabled={isUploading}
          onChange={handleImageChange}
          className="block w-full text-xs text-gray-500 dark:text-slate-400 disabled:opacity-60
            file:mr-3 file:py-2 file:px-3.5
            file:rounded-xl file:border-0
            file:text-xs file:font-bold
            file:bg-neutral-900 dark:file:bg-neutral-800 file:text-white
            hover:file:bg-neutral-800 dark:hover:file:bg-neutral-700 cursor-pointer transition-colors"
        />
      </label>

      {isUploading && (
        <div
          role="status"
          data-testid="product-image-upload-status"
          className="flex items-center gap-2 text-xs font-semibold text-[#007AFF] bg-[#EAF3FF] border border-[#BAE6FD] rounded-xl px-3 py-2"
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
          <span>Uploading product photo{fileName ? ` (${fileName})` : ''}...</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          data-testid="product-image-upload-error"
          className="flex items-start gap-2 text-xs text-[#DC2626] font-semibold bg-red-50 border border-red-200 rounded-xl px-3 py-2"
        >
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {!isUploading && !error && uploadSuccess && (
        <div
          role="status"
          data-testid="product-image-upload-success"
          className="flex items-center gap-2 text-xs text-[#16A34A] font-semibold bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2"
        >
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span className="truncate">{uploadSuccess}</span>
        </div>
      )}

      {imagePreviewUrl && (
        <div className="space-y-2 pt-1 border-t border-[#DCE5F0] dark:border-[#1E293B]">
          <div className="flex items-center justify-between text-xs text-gray-500 dark:text-slate-400">
            <span className="truncate max-w-[220px] font-mono text-[11px]">
              {fileName} {fileSizeLabel ? `(${fileSizeLabel})` : ''}
            </span>
            {!isUploading && (
              <button
                type="button"
                onClick={handleRemove}
                className="text-red-600 hover:text-red-700 hover:underline font-bold text-xs cursor-pointer"
              >
                Remove
              </button>
            )}
          </div>
          <div className="relative w-full h-40 rounded-xl overflow-hidden border border-[#DCE5F0] dark:border-[#1E293B] bg-gray-50 dark:bg-black/20">
            <img
              src={imagePreviewUrl}
              alt="Product Preview"
              data-testid="product-image-live-preview"
              className="w-full h-full object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
