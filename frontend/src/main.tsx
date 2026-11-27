import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { GoogleOAuthProvider } from '@react-oauth/google';
import App from '@/app/App';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { reloadOnceForNewBuild } from '@/lib/lazyWithRetry';
import '@/styles/index.css';

const GOOGLE_CLIENT_ID =
  (import.meta.env.VITE_GOOGLE_CLIENT_ID as string) ||
  '318933593038-1tshushq39nspa53jarvs68hmf6a6pm5.apps.googleusercontent.com';

// Vite fires this when a preloaded chunk is missing (new deploy / dev server restarted).
window.addEventListener('vite:preloadError', (event) => {
  if (reloadOnceForNewBuild()) event.preventDefault();
});

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fullScreen>
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </GoogleOAuthProvider>
  </ErrorBoundary>
);
