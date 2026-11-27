import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';

/** Where an image belongs on Cloudinary (see backend/src/config/cloudinary.config.js). */
export type UploadKind = 'salads' | 'banners' | 'categories' | 'brand';

const MAX_MB: Record<UploadKind, number> = { salads: 10, banners: 15, categories: 10, brand: 10 };
const TYPES = /^image\/(jpeg|png|webp|avif|gif)$/;

interface Signature {
  uploadUrl: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  allowed_formats: string;
}

/** Upload with progress (fetch has no upload progress). */
const postWithProgress = (url: string, body: FormData, onProgress?: (pct: number) => void) =>
  new Promise<any>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => {
      let data: any = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* ignore */ }
      if (xhr.status >= 200 && xhr.status < 300 && data?.secure_url) resolve(data);
      else reject(new Error(data?.error?.message || 'Upload failed. Please try another image.'));
    };
    xhr.onerror = () => reject(new Error('Network error while uploading. Please try again.'));
    xhr.send(body);
  });

/**
 * Uploads an image or GIF to Cloudinary and returns its https URL.
 * The API only signs the request; the file goes straight from the browser to Cloudinary,
 * so large GIFs aren't limited by the API host's request size.
 */
export const uploadImage = async (
  file: File,
  kind: UploadKind,
  { name, onProgress }: { name?: string; onProgress?: (pct: number) => void } = {},
): Promise<string> => {
  if (!TYPES.test(file.type)) throw new Error('Only JPG, PNG, WEBP, AVIF or GIF images are allowed');
  if (file.size > MAX_MB[kind] * 1024 * 1024) throw new Error(`Image must be smaller than ${MAX_MB[kind]} MB`);

  let sig: Signature;
  try {
    sig = await apiJson<Signature>(API_ENDPOINTS.UPLOAD_SIGN, { method: 'POST', body: { kind, name } });
  } catch (e) {
    throw new Error(e instanceof ApiError ? e.message : 'Could not start the upload');
  }

  const body = new FormData();
  body.append('file', file);
  body.append('api_key', sig.apiKey);
  body.append('timestamp', String(sig.timestamp));
  body.append('signature', sig.signature);
  body.append('folder', sig.folder);
  body.append('allowed_formats', sig.allowed_formats);
  const data = await postWithProgress(sig.uploadUrl, body, onProgress);
  return data.secure_url as string;
};
