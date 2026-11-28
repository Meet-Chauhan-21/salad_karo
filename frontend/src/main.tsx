import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { GoogleOAuthProvider } from '@react-oauth/google';
import App from '@/app/App';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { reloadOnceForNewBuild } from '@/lib/lazyWithRetry';
import '@/styles/index.css';
import '@/styles/animations.css';
import { GOOGLE_CLIENT_ID } from '@/lib/google';


// Vite fires this when a preloaded chunk is missing (new deploy / dev server restarted).
window.addEventListener('vite:preloadError', (event) => {
  if (reloadOnceForNewBuild()) event.preventDefault();
});

const app = (
  <BrowserRouter>
    <App />
  </BrowserRouter>
);

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fullScreen>
    {GOOGLE_CLIENT_ID ? <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>{app}</GoogleOAuthProvider> : app}
  </ErrorBoundary>
);
