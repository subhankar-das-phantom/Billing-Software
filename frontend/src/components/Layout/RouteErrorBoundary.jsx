import React from 'react';
import { WifiOff, AlertTriangle, RefreshCw } from 'lucide-react';
import { resetLazyRoute } from '../../routes/routeLoaders';

function isNetworkOrChunkError(error) {
  const msg = String(error?.message || error || '');
  return (
    error?.name === 'ChunkLoadError' ||
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('Unable to preload CSS')
  );
}

/**
 * RouteErrorBoundary
 * Scoped inside DashboardLayout <main> so transient cellular chunk errors or
 * route crashes never tear down the persistent Sidebar / Header shell.
 */
export default class RouteErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  componentDidCatch(error, errorInfo) {
    console.error('[RouteErrorBoundary] Route load/render error:', error, errorInfo);
    if (typeof this.props.onError === 'function') {
      this.props.onError(error);
    }
  }

  handleRetry = () => {
    const target = this.props.targetPath || (typeof window !== 'undefined' ? window.location.pathname : '');
    if (target) {
      resetLazyRoute(target);
    }
    this.setState({ hasError: false, error: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const isChunkError = isNetworkOrChunkError(this.state.error);
      return (
        <div className="glass-card p-6 sm:p-10 max-w-lg mx-auto my-8 text-center border border-slate-800/80">
          <div className={`w-12 h-12 rounded-xl mx-auto mb-4 flex items-center justify-center border ${
            isChunkError
              ? 'bg-amber-500/10 border-amber-500/25 text-amber-400'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-400'
          }`}>
            {isChunkError ? <WifiOff className="w-6 h-6" /> : <AlertTriangle className="w-6 h-6" />}
          </div>
          <h2 className="text-lg font-bold text-slate-100 mb-2">
            {isChunkError ? 'Connection Interrupted While Loading Page' : 'Could Not Display This Page'}
          </h2>
          <p className="text-sm text-slate-400 mb-6">
            {isChunkError
              ? 'Your network dropped while fetching this section, or a newer app update was just deployed. Tap Retry or Reload to continue.'
              : 'An unexpected error occurred in this view. Your saved data is safe.'}
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
            <button
              type="button"
              onClick={this.handleRetry}
              className="btn btn-primary min-h-[44px] inline-flex items-center justify-center gap-2 px-4"
            >
              <RefreshCw className="w-4 h-4" />
              Try Again
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="btn btn-secondary min-h-[44px] inline-flex items-center justify-center gap-2 px-4"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
