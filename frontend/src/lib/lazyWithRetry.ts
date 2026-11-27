import { lazy, ComponentType } from 'react';

const RELOAD_KEY = 'skfb_chunk_reload_at';

/** Errors thrown when a code-split chunk no longer exists (new deploy, or the dev server re-bundled). */
export const isChunkLoadError = (err: unknown) => {
  const msg = String((err as Error)?.message || err || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Outdated Optimize Dep|ChunkLoadError|Loading chunk \d+ failed/i.test(msg);
};

/**
 * Reloads the page to pick up the new build — at most once per 30 seconds so a genuinely
 * broken chunk can't cause a reload loop. Returns true if a reload was started.
 */
export const reloadOnceForNewBuild = () => {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch { /* storage blocked — still try once */ }
  window.location.reload();
  return true;
};

/**
 * React.lazy with recovery: after a new deploy the old JS chunk names no longer exist,
 * so a tab that was open before the deploy fails to load the next page. In that case we
 * reload once to pick up the new build instead of showing an error screen.
 */
export const lazyWithRetry = <T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) =>
  lazy(async () => {
    try {
      return await factory();
    } catch (err) {
      if (isChunkLoadError(err) && reloadOnceForNewBuild()) {
        return new Promise<{ default: T }>(() => { /* wait for the reload */ });
      }
      throw err;
    }
  });
