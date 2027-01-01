import axios from 'axios';
import { isDemoModeActive } from '../demo/demoState';
import { demoMockAdapter } from '../demo/demoAdapter';

const API_URL = import.meta.env.VITE_API_URL || '/api';
const isDevelopment = import.meta.env.DEV;

const api = axios.create({
  baseURL: API_URL,
  withCredentials: true, // Enable sending cookies
  timeout: 20000 // 20 seconds timeout (prevents 2+ min mobile hang)
});

// Track pending requests for cancellation
const pendingRequests = new Map();

// Request ID generator
let requestId = 0;
const generateRequestId = () => `req_${++requestId}_${Date.now()}`;

// Create cancel token
const getCancelToken = (config) => {
  const source = axios.CancelToken.source();
  const key = `${config.method}_${config.url}`;
  
  // Cancel previous pending request with same key
  if (pendingRequests.has(key)) {
    pendingRequests.get(key).cancel('Request cancelled due to new request');
  }
  
  pendingRequests.set(key, source);
  return source.token;
};

// Remove completed request from pending
const removePendingRequest = (config) => {
  const key = `${config.method}_${config.url}`;
  pendingRequests.delete(key);
};

// Retry configuration
const IDEMPOTENT_METHODS = new Set(['get', 'head', 'options']);

const retryConfig = {
  retries: 2,
  retryDelay: 800,
  retryCondition: (error) => {
    const method = error?.config?.method?.toLowerCase();
    if (!IDEMPOTENT_METHODS.has(method)) {
      return false;
    }
    // Never retry explicit timeouts or aborted requests (multiplies mobile buffering hang)
    if (error?.code === 'ECONNABORTED' || axios.isCancel(error)) {
      return false;
    }
    // Retry on transient network errors or 5xx server errors
    return (
      !error.response ||
      (error.response.status >= 500 && error.response.status < 600)
    );
  }
};

// Request interceptor
api.interceptors.request.use(
  (config) => {
    // Client-side Demo Mode interception (100% offline, zero server calls)
    const isLogin = config.url?.includes('/auth/login');
    let isDemoCreds = false;
    if (isLogin && config.data) {
      try {
        const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
        if (body?.email?.toLowerCase() === 'admin@bharat.com') {
          isDemoCreds = true;
        }
      } catch {}
    }

    if (isDemoModeActive() || isDemoCreds) {
      config.adapter = demoMockAdapter;
    }

    // Keep GET/HEAD requests CORS-simple (zero OPTIONS preflight RTTs on cellular);
    // attach JSON + CSRF headers only on state-changing requests.
    const reqMethod = (config.method || 'get').toLowerCase();
    if (!IDEMPOTENT_METHODS.has(reqMethod)) {
      config.headers = config.headers || {};
      if (!(config.data instanceof FormData) && !config.headers['Content-Type']) {
        config.headers['Content-Type'] = 'application/json';
      }
      if (!config.headers['X-Requested-With']) {
        config.headers['X-Requested-With'] = 'XMLHttpRequest';
      }
    }

    // Add request ID for tracking
    config.metadata = { 
      requestId: generateRequestId(),
      startTime: Date.now() 
    };

    // JWT is delivered exclusively via HTTP-only cookie (withCredentials: true).
    // No Authorization header needed — cookie is sent automatically by the browser.

    // Add cancel token (optional - uncomment if needed)
    // config.cancelToken = getCancelToken(config);

    // Initialize retry count
    config.retryCount = config.retryCount || 0;

    // Development logging
    if (isDevelopment) {
      console.log(
        `%c→ ${config.method.toUpperCase()} ${config.url}`,
        'color: #3b82f6; font-weight: bold',
        {
          id: config.metadata.requestId,
          data: config.data,
          params: config.params
        }
      );
    }

    return config;
  },
  (error) => {
    if (isDevelopment) {
      console.error('%c✖ Request Error', 'color: #ef4444; font-weight: bold', error);
    }
    return Promise.reject(error);
  }
);

// Response interceptor
api.interceptors.response.use(
  (response) => {
    const { config } = response;
    
    // Remove from pending requests
    removePendingRequest(config);

    // Calculate request duration
    const duration = Date.now() - config.metadata.startTime;

    // Development logging
    if (isDevelopment) {
      console.log(
        `%c← ${config.method.toUpperCase()} ${config.url} (${duration}ms)`,
        'color: #10b981; font-weight: bold',
        {
          id: config.metadata.requestId,
          status: response.status,
          data: response.data
        }
      );
    }

    return response;
  },
  async (error) => {
    const { config } = error;

    // Remove from pending requests
    if (config) {
      removePendingRequest(config);
    }

    // Handle request cancellation
    if (axios.isCancel(error)) {
      if (isDevelopment) {
        console.log(
          `%c⊘ Request Cancelled: ${config?.method?.toUpperCase()} ${config?.url}`,
          'color: #f59e0b; font-weight: bold'
        );
      }
      return Promise.reject(error);
    }

    // Calculate request duration if available
    const duration = config?.metadata?.startTime 
      ? Date.now() - config.metadata.startTime 
      : 0;

    // Development error logging
    if (isDevelopment && config) {
      const errorDetails = {
        id: config.metadata?.requestId,
        url: config.url,
        method: config.method,
        status: error.response?.status,
        statusText: error.response?.statusText,
        duration: `${duration}ms`,
        message: error.message,
        data: error.response?.data
      };

      console.error(
        `%c✖ ${config.method.toUpperCase()} ${config.url} (${duration}ms)`,
        'color: #ef4444; font-weight: bold',
        errorDetails
      );
    }

    // Handle 401 Unauthorized
    if (error.response?.status === 401) {
      if (isDemoModeActive()) {
        return Promise.reject(error);
      }

      const path = window.location.pathname || '/';
      const isAuthCheck = config?.url?.includes('/auth/me');
      const isLoginRequest = config?.url?.includes('/auth/login');
      const isPublicPage =
        path === '/' ||
        path === '/landing' ||
        path === '/privacy-policy' ||
        path === '/terms' ||
        path.startsWith('/login') ||
        path.startsWith('/register') ||
        path.startsWith('/share');
      
      if (!isAuthCheck && !isPublicPage && !isLoginRequest) {
        // Clear all auth & tenant cache data
        clearCache();
        try {
          const keysToRemove = [];
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k?.startsWith('swr_cache_')) keysToRemove.push(k);
          }
          keysToRemove.forEach((k) => localStorage.removeItem(k));
        } catch {}
        localStorage.removeItem('token');
        localStorage.removeItem('admin');
        localStorage.removeItem('user');
        localStorage.removeItem('userRole');
        localStorage.removeItem('lastLoginTime');
        localStorage.removeItem('isDemoMode');
        localStorage.removeItem('cached_subscription');
        
        // Store intended destination for redirect after login
        if (path !== '/' && !path.startsWith('/login')) {
          sessionStorage.setItem('redirectAfterLogin', path);
        }
        
        window.location.href = '/login';
      }
    }

    // Retry logic
    if (config && retryConfig.retryCondition(error) && config.retryCount < retryConfig.retries) {
      config.retryCount += 1;
      
      const delay = retryConfig.retryDelay * Math.pow(2, config.retryCount - 1); // Exponential backoff
      
      if (isDevelopment) {
        console.log(
          `%c⟳ Retrying ${config.method.toUpperCase()} ${config.url} (Attempt ${config.retryCount}/${retryConfig.retries})`,
          'color: #f59e0b; font-weight: bold'
        );
      }

      await new Promise(resolve => setTimeout(resolve, delay));
      
      return api(config);
    }

    // Enhanced error object (mutate in-place to preserve Error prototype & AxiosError guards)
    const enhancedError = Object.assign(error, {
      isNetworkError: !error.response,
      isServerError: error.response?.status >= 500,
      isClientError: error.response?.status >= 400 && error.response?.status < 500,
      message: error.response?.data?.errors?.length > 0 
        ? error.response.data.errors[0].message 
        : (error.response?.data?.message || error.message || 'An error occurred'),
      statusCode: error.response?.status,
      requestId: config?.metadata?.requestId
    });

    return Promise.reject(enhancedError);
  }
);

// Utility functions

/**
 * Cancel all pending requests
 */
export const cancelAllRequests = (reason = 'All requests cancelled') => {
  pendingRequests.forEach((source) => {
    source.cancel(reason);
  });
  pendingRequests.clear();
  
  if (isDevelopment) {
    console.log('%c⊘ All pending requests cancelled', 'color: #f59e0b; font-weight: bold');
  }
};

/**
 * Create a request with custom abort controller
 */
export const createAbortableRequest = () => {
  const controller = new AbortController();
  
  return {
    signal: controller.signal,
    cancel: () => controller.abort(),
    request: (config) => api({ ...config, signal: controller.signal })
  };
};

/**
 * Batch multiple requests
 */
export const batchRequests = async (requests, options = {}) => {
  const { 
    concurrent = 5, 
    stopOnError = false,
    onProgress 
  } = options;

  const results = [];
  const errors = [];
  let completed = 0;

  for (let i = 0; i < requests.length; i += concurrent) {
    const batch = requests.slice(i, i + concurrent);
    
    const batchResults = await Promise.allSettled(
      batch.map(request => api(request))
    );

    batchResults.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        results.push(result.value);
      } else {
        errors.push({ index: i + index, error: result.reason });
        if (stopOnError) {
          throw result.reason;
        }
      }
      
      completed++;
      if (onProgress) {
        onProgress(completed, requests.length);
      }
    });
  }

  return { results, errors };
};

/**
 * Create a request with cache
 */
const cache = new Map();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

const getActiveUserScope = () => {
  try {
    const raw = localStorage.getItem('admin') || localStorage.getItem('user');
    if (!raw) return 'anon';
    const parsed = JSON.parse(raw);
    return String(parsed?._id || parsed?.id || 'anon');
  } catch {
    return 'anon';
  }
};

const getRequestCacheKey = (config) =>
  `${getActiveUserScope()}|${config.method}_${config.url}_${JSON.stringify(config.params || {})}`;

export const cachedRequest = async (config, ttl = CACHE_TTL) => {
  const cacheKey = getRequestCacheKey(config);
  const now = Date.now();

  // Check cache
  if (cache.has(cacheKey)) {
    const { data, timestamp } = cache.get(cacheKey);
    if (now - timestamp < ttl) {
      if (isDevelopment) {
        console.log(
          `%c⚡ Cache Hit: ${config.method.toUpperCase()} ${config.url}`,
          'color: #14b8a6; font-weight: bold'
        );
      }
      return { data, fromCache: true };
    }
    cache.delete(cacheKey);
  }

  // Make request
  const response = await api(config);
  cache.set(cacheKey, { data: response.data, timestamp: now });
  
  return { data: response.data, fromCache: false };
};

/**
 * Invalidate one cached request entry by exact request config
 */
export const invalidateCachedRequest = (config) => {
  const cacheKey = getRequestCacheKey(config);
  cache.delete(cacheKey);
};

/**
 * Invalidate cached request entries by URL (and optional method)
 */
export const invalidateCachedRequestsByUrl = (url, method = null) => {
  for (const key of cache.keys()) {
    const pipeIdx = key.indexOf('|');
    const scoped = pipeIdx !== -1 ? key.slice(pipeIdx + 1) : key;
    if (method) {
      if (scoped.startsWith(`${method}_${url}_`)) cache.delete(key);
      continue;
    }

    const firstUnderscore = scoped.indexOf('_');
    if (firstUnderscore === -1) continue;
    const withoutMethod = scoped.slice(firstUnderscore + 1);
    if (withoutMethod.startsWith(`${url}_`)) cache.delete(key);
  }
};

/**
 * Clear request cache
 */
export const clearCache = () => {
  cache.clear();
  if (isDevelopment) {
    console.log('%c🗑️ Cache cleared', 'color: #14b8a6; font-weight: bold');
  }
};

/**
 * Health check
 */
export const healthCheck = async () => {
  try {
    const response = await api.get('/health', { timeout: 5000 });
    return { healthy: true, data: response.data };
  } catch (error) {
    return { healthy: false, error: error.message };
  }
};

/**
 * Get API status
 */
export const getApiStatus = () => ({
  baseURL: API_URL,
  pendingRequests: pendingRequests.size,
  cacheSize: cache.size,
  isDevelopment
});

// Export configured instance
export default api;

// Export axios for direct use if needed
export { axios };
