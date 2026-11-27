const cloudinary = require('cloudinary').v2;

/**
 * Cloudinary = the single place where every image lives (salad photos, home page banners / GIFs,
 * category photos). The frontend ships no food photos of its own.
 *
 * Folder layout:
 *   saladkaro/salads/<salad_name>/…   salad photos
 *   saladkaro/banners/…               home page banners & GIFs
 *   saladkaro/categories/…            "What's on your mind?" category photos
 *   saladkaro/brand/…                 hero image and other brand artwork
 */
const isCloudinaryConfigured = () => {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    return Boolean(
        cloudName &&
        apiKey &&
        apiSecret &&
        !cloudName.includes('your_') &&
        !apiKey.includes('your_') &&
        !apiSecret.includes('your_')
    );
};

if (isCloudinaryConfigured()) {
    cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
        secure: true
    });
}

const ROOT = 'saladkaro';
const ALLOWED_FORMATS = 'jpg,jpeg,png,webp,avif,gif';

const slugify = (s) => String(s || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);

/**
 * Get Cloudinary folder path for a specific salad
 * Structure: saladkaro/salads/<salad_name_slug>
 */
const getSaladCloudinaryFolder = (saladName) => {
    const folderSlug = slugify(saladName);
    return folderSlug ? `${ROOT}/salads/${folderSlug}` : `${ROOT}/salads`;
};

/** Maps an upload "kind" from the admin panel to its Cloudinary folder. */
const folderFor = (kind, name) => {
    if (kind === 'salads') return getSaladCloudinaryFolder(name);
    if (['banners', 'categories', 'brand'].includes(kind)) return `${ROOT}/${kind}`;
    return null;
};

/**
 * Upload a file/buffer to Cloudinary
 * @param {Buffer|string} fileSource - File path, base64 data URI, or buffer
 * @param {Object} options - Cloudinary upload options
 */
const uploadToCloudinary = async (fileSource, options = {}) => {
    if (!isCloudinaryConfigured()) {
        return {
            isConfigured: false,
            message: "Cloudinary credentials not configured yet in .env"
        };
    }

    try {
        const targetFolder = options.folder || (options.saladName ? getSaladCloudinaryFolder(options.saladName) : `${ROOT}/salads`);
        const { saladName, ...rest } = options; // eslint-disable-line no-unused-vars
        const uploadOptions = {
            resource_type: 'image',
            allowed_formats: ALLOWED_FORMATS.split(','),
            ...rest,
            folder: targetFolder
        };

        const result = await cloudinary.uploader.upload(fileSource, uploadOptions);
        return {
            isConfigured: true,
            success: true,
            url: result.secure_url,
            public_id: result.public_id,
            result
        };
    } catch (error) {
        console.error("Cloudinary upload error:", error);
        throw error;
    }
};

/**
 * Signature for a direct browser → Cloudinary upload. Large photos and GIFs go straight to
 * Cloudinary instead of through the API (Vercel functions only accept ~4.5 MB request bodies).
 */
const signUpload = (folder) => {
    const timestamp = Math.round(Date.now() / 1000);
    const params = { folder, timestamp, allowed_formats: ALLOWED_FORMATS };
    const signature = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET);
    return {
        cloudName: process.env.CLOUDINARY_CLOUD_NAME,
        apiKey: process.env.CLOUDINARY_API_KEY,
        uploadUrl: `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload`,
        ...params,
        signature
    };
};

/** public_id of one of OUR images (inside saladkaro/), or null for anything else. */
const publicIdFromUrl = (url) => {
    if (typeof url !== 'string' || !isCloudinaryConfigured()) return null;
    const prefix = `res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/`;
    const at = url.indexOf(prefix);
    if (at === -1) return null;
    const parts = url.slice(at + prefix.length).split('?')[0].split('/');
    // drop transformation segments and the version (v123…)
    while (parts.length && (/^v\d+$/.test(parts[0]) || parts[0].includes(','))) parts.shift();
    const path = parts.join('/').replace(/\.[a-z0-9]+$/i, '');
    return path.startsWith(`${ROOT}/`) ? decodeURIComponent(path) : null;
};

/** Best-effort delete (never throws) — used when a banner or photo is replaced / removed. */
const deleteCloudinaryAsset = (url) => {
    const publicId = publicIdFromUrl(url);
    if (!publicId) return;
    cloudinary.uploader.destroy(publicId, { invalidate: true }).catch((err) => {
        console.warn("Cloudinary delete failed:", publicId, err?.message);
    });
};

module.exports = {
    cloudinary,
    isCloudinaryConfigured,
    uploadToCloudinary,
    getSaladCloudinaryFolder,
    folderFor,
    signUpload,
    deleteCloudinaryAsset,
    ALLOWED_FORMATS
};
