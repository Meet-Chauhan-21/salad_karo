/**
 * Image helpers.
 *
 * Every food photo, banner and GIF lives on Cloudinary (uploaded from the admin panel) — the
 * frontend bundle ships no salad photos. When an image is missing or fails to load we show a
 * neutral placeholder instead.
 */

const PLACEHOLDER_SVG =
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'>` +
  `<rect width='120' height='120' fill='#F0F0F5'/>` +
  `<g fill='none' stroke='#C2C3CB' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'>` +
  `<path d='M28 62h64a32 32 0 0 1-64 0z'/>` +
  `<path d='M60 54c0-12 8-20 20-22-1 12-8 20-20 22z'/>` +
  `<path d='M60 54c-2-9-8-15-17-16 1 9 7 15 17 16z'/>` +
  `</g></svg>`;

/** Neutral bowl illustration used when a photo is missing. */
export const IMAGE_PLACEHOLDER = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(PLACEHOLDER_SVG)}`;

const isRemote = (u: string) => /^https?:\/\//i.test(u) || u.startsWith('data:') || u.startsWith('blob:');

/** Returns a usable image URL, or the placeholder for empty / legacy local paths. */
export const getImageUrl = (imagePath?: string | null): string =>
  imagePath && isRemote(imagePath) ? imagePath : IMAGE_PLACEHOLDER;

export const isGif = (url?: string) => !!url && /\.gif(\?|$)/i.test(url);

/**
 * Smaller, modern-format Cloudinary URL for display (`f_auto,q_auto` + max width).
 * Other URLs are returned unchanged. GIFs are only resized so they keep animating.
 */
export const imgUrl = (url?: string | null, width = 800): string => {
  const src = getImageUrl(url);
  const marker = '/image/upload/';
  const at = src.indexOf(marker);
  if (!src.includes('res.cloudinary.com') || at === -1) return src;
  const rest = src.slice(at + marker.length);
  if (/^[a-z]{1,4}_[^/]*\//.test(rest)) return src; // already has a transformation
  const t = isGif(src) ? `c_limit,w_${width}` : `f_auto,q_auto,c_limit,w_${width}`;
  return `${src.slice(0, at + marker.length)}${t}/${rest}`;
};

/** `onError` handler: swap a broken image for the placeholder (once). */
export const onImgError = (e: React.SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  if (img.dataset.fallback) return;
  img.dataset.fallback = '1';
  img.src = IMAGE_PLACEHOLDER;
};
