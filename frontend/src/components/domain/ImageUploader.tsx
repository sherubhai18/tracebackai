import { useState, type ChangeEvent, type DragEvent } from 'react';
import { CheckCircle2, ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { uploadImageSecurely } from '../../lib/apiClient';
import { Button } from '../ui/Primitives';

const MAX_RAW_BYTES = 20 * 1024 * 1024; // Accept raw camera photos up to 20 MB before client optimization
const TARGET_MAX_BYTES = 4.5 * 1024 * 1024; // Keep under 5 MB bucket limit
const MAX_DIMENSION = 1600;

const BLOCKED_MIMES = new Set(['image/svg+xml']);
const DIRECT_SAFE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jpe: 'image/jpeg',
  jfif: 'image/jpeg',
  pjpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  bmp: 'image/bmp',
  heic: 'image/heic',
  heif: 'image/heif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  ico: 'image/x-icon'
};

function resolveImageMime(file: File): string | null {
  const mime = (file.type || '').toLowerCase().trim();
  if (BLOCKED_MIMES.has(mime)) return null;

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'svg' || ext === 'svgz') return null;

  if (mime === 'image/jpg' || mime === 'image/pjpeg') return 'image/jpeg';
  if (mime.startsWith('image/')) return mime;

  // Fallback when OS/browser omits MIME type on .jpeg / .jfif / .heic files
  if (!mime && ext && EXT_TO_MIME[ext]) {
    return EXT_TO_MIME[ext];
  }
  return null;
}

async function normalizeImageForUpload(file: File, resolvedMime: string): Promise<File> {
  // If already a standard web/Gemini raster format under size threshold, upload directly
  if (DIRECT_SAFE_MIMES.has(resolvedMime) && file.size <= TARGET_MAX_BYTES) {
    if (file.type === resolvedMime) return file;
    return new File([file], file.name, { type: resolvedMime });
  }

  // Convert other raster formats (GIF, BMP, AVIF, TIFF, oversized JPEG/PNG) to clean JPEG via Canvas
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decoding failed in browser.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    // Fill white background for transparent PNG/GIF/WebP when encoding as JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88)
    );
    if (!blob) throw new Error('Image re-encoding failed.');

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'item-photo';
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
  } catch {
    // If browser cannot decode (e.g., raw HEIC on Windows), fall back to original file if within 5 MB
    if (file.size <= 5 * 1024 * 1024 && (resolvedMime === 'image/heic' || resolvedMime === 'image/heif')) {
      return new File([file], file.name, { type: resolvedMime });
    }
    throw new Error(
      'This image format or size could not be processed. Please try a JPEG, PNG, WebP, GIF, AVIF, or BMP image.'
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ImageUploader({
  reportType,
  value,
  onUploaded,
  onError
}: {
  reportType: 'lost' | 'found';
  value: { objectPath: string; previewUrl: string | null } | null;
  onUploaded: (result: { objectPath: string; previewUrl: string | null } | null) => void;
  onError: (msg: string) => void;
}) {
  const [stage, setStage] = useState<'idle' | 'optimizing' | 'authorizing' | 'uploading' | 'confirming'>('idle');
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  async function processFile(file: File | undefined) {
    if (!file) return;

    const resolvedMime = resolveImageMime(file);
    if (!resolvedMime) {
      onError(
        'Unsupported file type. Please select an image file (JPEG, JPG, PNG, WebP, GIF, AVIF, BMP, or HEIC).'
      );
      return;
    }
    if (file.size > MAX_RAW_BYTES) {
      onError('Photograph exceeds the 20 MB raw input limit.');
      return;
    }

    onError('');
    setStage('optimizing');

    try {
      const preparedFile = await normalizeImageForUpload(file, resolvedMime);
      if (preparedFile.size > 5 * 1024 * 1024) {
        throw new Error('Optimized photograph still exceeds 5 MB. Please choose a smaller image.');
      }

      const preview = URL.createObjectURL(preparedFile);
      setLocalPreview(preview);
      setFileName(`${preparedFile.name} (${(preparedFile.size / (1024 * 1024)).toFixed(2)} MB)`);

      const result = await uploadImageSecurely(preparedFile, reportType, (s) => setStage(s));
      onUploaded(result);
    } catch (err) {
      onUploaded(null);
      setLocalPreview(null);
      onError(
        err instanceof Error ? err.message : 'Unable to upload photograph to private storage.'
      );
    } finally {
      setStage('idle');
    }
  }

  function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    void processFile(file);
    e.target.value = '';
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragging(false);
    if (isBusy) return;
    const file = e.dataTransfer.files?.[0];
    void processFile(file);
  }

  const displaySrc = value?.previewUrl ?? localPreview;
  const isBusy = stage !== 'idle';
  const acceptAttr =
    'image/*,.jpg,.jpeg,.jfif,.pjpeg,.png,.webp,.gif,.avif,.bmp,.heic,.heif,.tif,.tiff';

  return (
    <div className="rounded-2xl border border-[#EAE4FA] bg-white p-5">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-[#241A3A]">
            Item Photograph <span className="text-red-500">*</span>
          </p>
          <p className="text-xs text-[#64748B]">
            Supports JPEG, JPG, PNG, WebP, GIF, AVIF, BMP &amp; HEIC · stored in a private bucket
          </p>
        </div>
        {value && !isBusy && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Uploaded
          </span>
        )}
      </div>

      {displaySrc ? (
        <div className="mt-4">
          <div className="relative overflow-hidden rounded-xl border border-[#EAE4FA] bg-[#F7F5FF]">
            <img
              src={displaySrc}
              alt="Uploaded item preview"
              className="h-56 w-full bg-slate-50 object-contain"
            />
            {isBusy && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#241A3A]/55 text-white">
                <Loader2 className="h-7 w-7 animate-spin" />
                <span className="mt-2 text-xs font-medium capitalize">{stage}...</span>
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="truncate text-xs text-[#64748B]">{fileName ?? 'Uploaded image'}</span>
            <div className="flex items-center gap-2">
              <label className="cursor-pointer">
                <span className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#EAE4FA] bg-white px-3 text-xs font-medium text-[#6D3BE8] hover:bg-[#F7F5FF]">
                  Change Photo
                </span>
                <input
                  type="file"
                  accept={acceptAttr}
                  className="sr-only"
                  disabled={isBusy}
                  onChange={handleFileSelect}
                />
              </label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={isBusy}
                onClick={() => {
                  onUploaded(null);
                  setLocalPreview(null);
                  setFileName(null);
                }}
              >
                <Trash2 className="h-3.5 w-3.5 text-red-600" />
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            if (!isBusy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
            dragging
              ? 'border-[#6D3BE8] bg-[#F7F5FF]'
              : 'border-[#EAE4FA] bg-[#F7F5FF]/50 hover:border-[#6D3BE8]/50 hover:bg-[#F7F5FF]'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white text-[#6D3BE8] shadow-xs">
            {isBusy ? <Loader2 className="h-6 w-6 animate-spin" /> : <ImagePlus className="h-6 w-6" />}
          </div>
          <p className="mt-3 text-sm font-semibold text-[#241A3A]">
            {isBusy ? `Preparing & uploading (${stage})...` : 'Click or drag & drop an item photo'}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            Clear lighting helps Gemini extract accurate brand, colour, and visible traits
          </p>
          <input
            type="file"
            accept={acceptAttr}
            className="sr-only"
            disabled={isBusy}
            onChange={handleFileSelect}
          />
        </label>
      )}
    </div>
  );
}
