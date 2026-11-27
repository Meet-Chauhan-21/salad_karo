import React, { useRef, useState } from 'react';
import { ImagePlus, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { uploadImage, type UploadKind } from '@/lib/upload';
import { imgUrl, isGif, onImgError } from '@/lib/image';

/**
 * Admin image / GIF picker. Files go straight to Cloudinary (see lib/upload.ts) and the
 * resulting https URL is passed to `onChange`.
 */
const ImageUpload: React.FC<{
  value: string;
  onChange: (url: string) => void;
  kind: UploadKind;
  /** Used for the Cloudinary folder of salad photos */
  name?: string;
  /** Tailwind aspect class for the preview box */
  aspect?: string;
  hint?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}> = ({ value, onChange, kind, name, aspect = 'aspect-[16/9]', hint, disabled, className = '' }) => {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProgress(0);
    try {
      const url = await uploadImage(file, kind, { name, onProgress: setProgress });
      onChange(url);
      toast.success(isGif(url) ? 'GIF uploaded' : 'Image uploaded');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;

  return (
    <div className={className}>
      <div className={`relative overflow-hidden rounded-xl border border-ink-200 bg-ink-50 ${aspect}`}>
        {value ? (
          <img src={imgUrl(value, 900)} alt="" onError={onImgError} className="h-full w-full object-cover" />
        ) : (
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => input.current?.click()}
            className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-ink-500 hover:bg-ink-100 hover:text-ink-800 disabled:cursor-not-allowed"
          >
            <ImagePlus className="h-6 w-6" />
            <span className="text-[13px] font-bold">Upload image or GIF</span>
            <span className="text-[11px]">JPG, PNG, WEBP or GIF</span>
          </button>
        )}
        {value && isGif(value) && <span className="absolute left-2 top-2 rounded bg-ink-900/80 px-1.5 py-0.5 text-[10px] font-bold text-white">GIF</span>}
        {busy && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/85">
            <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
            <div className="h-1.5 w-40 overflow-hidden rounded-full bg-ink-200"><div className="h-full bg-brand-600 transition-all" style={{ width: `${progress}%` }} /></div>
            <span className="text-xs font-semibold text-ink-600">Uploading… {progress}%</span>
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {value && (
          <>
            <button type="button" disabled={disabled || busy} onClick={() => input.current?.click()} className="btn btn-xs btn-secondary"><RefreshCw className="h-3.5 w-3.5" /> Replace</button>
            <button type="button" disabled={disabled || busy} onClick={() => onChange('')} className="btn btn-xs btn-ghost text-red-600 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" /> Remove</button>
          </>
        )}
        {hint && <span className="text-xs text-ink-500">{hint}</span>}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" className="sr-only" onChange={pick} disabled={disabled || busy} />
    </div>
  );
};

export default ImageUpload;
