import React, { Component, ErrorInfo, ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { isChunkLoadError, reloadOnceForNewBuild } from '@/lib/lazyWithRetry';

interface Props {
  children: ReactNode;
  /** When this value changes the boundary clears its error (pass the current pathname). */
  resetKey?: string;
  /** Full-screen variant for the root of the app. */
  fullScreen?: boolean;
}

interface State {
  error: Error | null;
}

/**
 * Catches render errors so one broken screen never takes down the whole app.
 *  - A stale JS chunk after a deploy / dev-server restart reloads the page once automatically.
 *  - Navigating to another page clears the error (the old boundary stayed stuck on every URL).
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (isChunkLoadError(error) && reloadOnceForNewBuild()) return;
    console.error('Error caught by ErrorBoundary:', error, errorInfo.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className={`flex flex-col items-center justify-center px-6 text-center ${this.props.fullScreen ? 'min-h-screen' : 'min-h-[60vh] py-16'}`}>
        <img src="/logo/logo.png" alt="" className="h-14 w-14" />
        <h1 className="mt-5 text-xl font-extrabold text-ink-900">Something went wrong</h1>
        <p className="mt-1 max-w-sm text-sm text-ink-500">This page couldn’t be shown. Please try again — your cart and login are safe.</p>
        <div className="mt-6 flex gap-3">
          <button onClick={() => window.location.reload()} className="btn btn-md btn-primary">Reload page</button>
          <a href="/" className="btn btn-md btn-secondary">Go to home</a>
        </div>
        {import.meta.env.DEV && (
          <pre className="mt-8 max-w-2xl overflow-auto whitespace-pre-wrap rounded-lg bg-ink-50 p-4 text-left text-xs text-red-700">{error.message}</pre>
        )}
      </div>
    );
  }
}

/** Boundary for page content: resets automatically on every route change. */
export const RouteErrorBoundary: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;
};

export default ErrorBoundary;
