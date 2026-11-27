/**
 * Google Sign-In web client id. Must be the SAME id as the backend's GOOGLE_CLIENT_ID.
 * Set VITE_GOOGLE_CLIENT_ID in frontend/.env.local (dev) and in the Vercel frontend project (prod).
 * When it's missing, the "Continue with Google" button is simply hidden.
 */
export const GOOGLE_CLIENT_ID = ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '').trim();
