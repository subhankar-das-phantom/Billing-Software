import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { clearCache as clearApiCache } from '../services/api';

/**
 * Stale-While-Revalidate (SWR) Hook
 * 
 * Shows cached data instantly, then fetches fresh data in the background.
 * When the key changes, stale data is preserved until fresh data arrives
 * (prevents UI flickering and PageLoader hijacking inputs).
 */

const CACHE_PREFIX = 'swr_cache_';
const BROADCAST_CHANNEL = 'swr_sync';
const DEFAULT_TTL = 5 * 60 * 1000; // 5 minutes

const memoryCache = new Map();
const inFlightRequests = new Map();
const recentFetchTimestamps = new Map();
const invalidationSubscribers = new Map(); // Map<key, Set<callback>>
const MAX_RECENT_FETCH_KEYS = 200;

// Pattern-based subscribers for non-useSWR consumers (e.g. InvoiceCreatePage local state)
const patternSubscribers = new Map(); // Map<pattern, Set<callback>>
const seenInvalidationIds = new Set();
const MAX_SEEN_IDS = 100;

const addInvalidationSubscriber = (key, cb) => {
  if (!invalidationSubscribers.has(key)) {
    invalidationSubscribers.set(key, new Set());
  }
  invalidationSubscribers.get(key).add(cb);
};

const removeInvalidationSubscriber = (key, cb) => {
  const subs = invalidationSubscribers.get(key);
  if (!subs) return;
  subs.delete(cb);
  if (subs.size === 0) invalidationSubscribers.delete(key);
};

const notifyInvalidationKey = (key) => {
  const subs = invalidationSubscribers.get(key);
  if (!subs) return;
  for (const cb of subs) cb();
};

const notifyInvalidationPattern = (pattern) => {
  for (const [subKey, subs] of invalidationSubscribers.entries()) {
    if (isPatternMatch(subKey, pattern)) {
      for (const cb of subs) cb();
    }
  }
};


let broadcastChannel = null;
try {
  if (typeof BroadcastChannel !== 'undefined') {
    broadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL);
    broadcastChannel.onmessage = (event) => {
      const { type, pattern, patterns, key, invalidationId } = event.data;
      if (type === 'invalidate') {
        if (Array.isArray(patterns) && patterns.length > 0) {
          for (const cacheKey of memoryCache.keys()) {
            if (patterns.some((p) => isPatternMatch(cacheKey, p))) {
              memoryCache.delete(cacheKey);
            }
          }
          const notified = new Set();
          for (const [cacheKey, subs] of invalidationSubscribers.entries()) {
            if (patterns.some((p) => isPatternMatch(cacheKey, p))) {
              for (const cb of subs) {
                if (!notified.has(cb)) {
                  notified.add(cb);
                  cb();
                }
              }
            }
          }
          for (const p of patterns) {
            notifyPatternSubscribers(p, invalidationId ? `${invalidationId}:${p}` : undefined);
          }
        } else if (pattern) {
          for (const cacheKey of memoryCache.keys()) {
            if (isPatternMatch(cacheKey, pattern)) {
              memoryCache.delete(cacheKey);
            }
          }
          notifyInvalidationPattern(pattern);
          notifyPatternSubscribers(pattern, invalidationId);
        } else if (key) {
          memoryCache.delete(key);
          notifyInvalidationKey(key);
          notifyPatternSubscribers(key, invalidationId);
        }
      }
    };
  }
} catch (e) {
  console.log('SWR: BroadcastChannel not available, using storage events');
}

const safeJSONParse = (str) => {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
};

const isPatternMatch = (cacheKey, pattern) =>
  typeof cacheKey === 'string'
  && typeof pattern === 'string'
  && cacheKey.includes(pattern);

// Single dispatch function with ID-based dedup.
// Both BroadcastChannel and storage handlers call this instead of
// notifying subscribers directly, preventing double notifications.
const notifyPatternSubscribers = (matchValue, invalidationId) => {
  if (invalidationId) {
    if (seenInvalidationIds.has(invalidationId)) return;
    seenInvalidationIds.add(invalidationId);
    if (seenInvalidationIds.size > MAX_SEEN_IDS) {
      seenInvalidationIds.delete(seenInvalidationIds.values().next().value);
    }
  }

  for (const [pattern, callbacks] of patternSubscribers) {
    if (!isPatternMatch(matchValue, pattern)) continue;
    for (const cb of callbacks) cb();
  }
};

// HMR-safe global storage listener for pattern subscribers.
// The per-hook storage listener (inside useSWR) handles invalidationSubscribers;
// this global one handles only patternSubscribers — no overlap.
let storageListenerInitialized = false;

if (!storageListenerInitialized) {
  storageListenerInitialized = true;
  try {
    window.addEventListener('storage', (event) => {
      if (!event.key?.startsWith('swr_cache__invalidate_')) return;
      try {
        const signal = safeJSONParse(event.newValue);
        if (!signal) return;
        const matchValue = signal.value;
        if (signal.type === 'patterns' && Array.isArray(matchValue)) {
          for (const p of matchValue) {
            notifyPatternSubscribers(p, signal.invalidationId ? `${signal.invalidationId}:${p}` : undefined);
          }
        } else if (matchValue && (signal.type === 'pattern' || signal.type === 'key')) {
          notifyPatternSubscribers(matchValue, signal.invalidationId);
        }
      } catch {}
    });
  } catch {}
}

const hasOwn = (obj, key) =>
  obj != null && Object.prototype.hasOwnProperty.call(obj, key);

const getCachedData = (key) => {
  if (memoryCache.has(key)) {
    const { data, timestamp, ttl } = memoryCache.get(key);
    if (Date.now() - timestamp < ttl) {
      return { data, isExpired: false, hasData: true };
    }
    return { data, isExpired: true, hasData: true };
  }
  try {
    const cached = localStorage.getItem(CACHE_PREFIX + key);
    if (!cached) return { data: null, isExpired: true, hasData: false };
    const parsed = safeJSONParse(cached);
    if (!hasOwn(parsed, 'data')) return { data: null, isExpired: true, hasData: false };
    const { data, timestamp, ttl } = parsed;
    const isExpired = Date.now() - timestamp > ttl;
    memoryCache.set(key, { data, timestamp, ttl });
    return { data, isExpired, hasData: true };
  } catch {
    return { data: null, isExpired: true, hasData: false };
  }
};

const setCachedData = (key, data, ttl = DEFAULT_TTL) => {
  const cacheEntry = { data, timestamp: Date.now(), ttl };
  memoryCache.set(key, cacheEntry);
  const serialized = JSON.stringify(cacheEntry);
  try {
    localStorage.setItem(CACHE_PREFIX + key, serialized);
  } catch {
    clearOldCache();
    try {
      localStorage.setItem(CACHE_PREFIX + key, serialized);
    } catch {
      // LRU eviction: drop oldest swr_cache_* entries and retry once
      const swrEntries = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k?.startsWith(CACHE_PREFIX) && !k.includes('_invalidate_')) {
          const parsed = safeJSONParse(localStorage.getItem(k));
          swrEntries.push({ k, ts: parsed?.timestamp || 0 });
        }
      }
      swrEntries.sort((a, b) => a.ts - b.ts);
      const dropCount = Math.max(1, Math.ceil(swrEntries.length / 3));
      for (let i = 0; i < Math.min(dropCount, swrEntries.length); i++) {
        try { localStorage.removeItem(swrEntries[i].k); } catch {}
      }
      try { localStorage.setItem(CACHE_PREFIX + key, serialized); } catch {}
    }
  }
};

export const clearAllSWRCache = () => {
  memoryCache.clear();
  inFlightRequests.clear();
  recentFetchTimestamps.clear();
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(CACHE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key));
  } catch {}
};

const clearOldCache = () => {
  const now = Date.now();
  const keysToRemove = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(CACHE_PREFIX)) {
      try {
        const cached = safeJSONParse(localStorage.getItem(key));
        if (cached && now - cached.timestamp > cached.ttl) {
          keysToRemove.push(key);
        }
      } catch {
        keysToRemove.push(key);
      }
    }
  }
  keysToRemove.forEach(key => localStorage.removeItem(key));
};

let signalSequence = 0;

const broadcastInvalidation = (type, keyOrPattern) => {
  signalSequence = (signalSequence + 1) % 1_000_000;
  const invalidationId = `${Date.now()}_${signalSequence}_${Math.random().toString(36).slice(2, 6)}`;
  if (broadcastChannel) {
    const payload = { type: 'invalidate', invalidationId };
    if (type === 'patterns') payload.patterns = keyOrPattern;
    else if (type === 'pattern') payload.pattern = keyOrPattern;
    else payload.key = keyOrPattern;
    broadcastChannel.postMessage(payload);
  }
  try {
    const signalKey = `${CACHE_PREFIX}_invalidate_${Date.now()}_${signalSequence}`;
    localStorage.setItem(signalKey, JSON.stringify({ type, value: keyOrPattern, invalidationId }));
    setTimeout(() => localStorage.removeItem(signalKey), 150);
  } catch {}
};

const fetchWithDedupe = (key, fetcher) => {
  if (!key || typeof fetcher !== 'function') {
    return Promise.resolve(null);
  }

  const recentFetchAt = recentFetchTimestamps.get(key);
  if (recentFetchAt && Date.now() - recentFetchAt < 1000) {
    const cached = getCachedData(key);
    if (cached?.hasData) {
      return Promise.resolve(cached.data);
    }
  }

  if (inFlightRequests.has(key)) {
    return inFlightRequests.get(key);
  }

  const requestPromise = (async () => {
    try {
      const data = await fetcher();
      recentFetchTimestamps.set(key, Date.now());
      if (recentFetchTimestamps.size > MAX_RECENT_FETCH_KEYS) {
        const oldestKey = recentFetchTimestamps.keys().next().value;
        if (oldestKey !== undefined) recentFetchTimestamps.delete(oldestKey);
      }
      return data;
    } finally {
      inFlightRequests.delete(key);
    }
  })();

  inFlightRequests.set(key, requestPromise);
  return requestPromise;
};

export const invalidateCache = (key) => {
  memoryCache.delete(key);
  try { localStorage.removeItem(CACHE_PREFIX + key); } catch {}
  broadcastInvalidation('key', key);
};

export const invalidateCachePattern = (pattern) => {
  invalidateCachePatterns([pattern]);
};

/**
 * Batched multi-pattern cache invalidation:
 * - Single linear scan of memoryCache & localStorage
 * - Clears Axios api.js cache SYNCHRONOUSLY before notifying in-tab SWR subscribers
 * - Single BroadcastChannel & unique-key storage signal (no same-ms overwrites)
 * - Supports optional { revalidateInTab, excludeKeys } to prevent doomed/redundant fetches
 */
export const invalidateCachePatterns = (patterns, options = {}) => {
  const uniquePatterns = [...new Set((Array.isArray(patterns) ? patterns : [patterns]).filter(Boolean))];
  if (uniquePatterns.length === 0) return;

  const { revalidateInTab = true, excludeKeys = [] } = options || {};
  const excludedPatterns = Array.isArray(excludeKeys) ? excludeKeys.filter(Boolean) : [];

  for (const key of memoryCache.keys()) {
    if (uniquePatterns.some((p) => isPatternMatch(key, p))) {
      memoryCache.delete(key);
    }
  }

  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(CACHE_PREFIX) && uniquePatterns.some((p) => isPatternMatch(key, p))) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key));
  } catch {}

  // Clear Axios request cache synchronously BEFORE notifying in-tab subscribers so revalidations never read stale cache
  try {
    clearApiCache();
  } catch (e) {
    console.error('Failed to clear api.js cache:', e);
  }

  if (revalidateInTab) {
    const notified = new Set();
    for (const [cacheKey, subs] of invalidationSubscribers.entries()) {
      if (
        uniquePatterns.some((p) => isPatternMatch(cacheKey, p)) &&
        !excludedPatterns.some((ex) => isPatternMatch(cacheKey, ex))
      ) {
        for (const cb of subs) {
          if (!notified.has(cb)) {
            notified.add(cb);
            cb();
          }
        }
      }
    }
  }

  broadcastInvalidation(
    uniquePatterns.length === 1 ? 'pattern' : 'patterns',
    uniquePatterns.length === 1 ? uniquePatterns[0] : uniquePatterns
  );
};

/**
 * Subscribe to cache invalidation events matching a pattern.
 * Works across tabs via BroadcastChannel + storage fallback.
 * Returns an unsubscribe function.
 *
 * @example
 *   const unsub = subscribeToInvalidation('products', () => refreshStock());
 *   return unsub; // in useEffect cleanup
 */
export const subscribeToInvalidation = (pattern, callback) => {
  if (!patternSubscribers.has(pattern)) {
    patternSubscribers.set(pattern, new Set());
  }
  patternSubscribers.get(pattern).add(callback);

  return () => {
    const callbacks = patternSubscribers.get(pattern);
    if (callbacks) {
      callbacks.delete(callback);
      if (callbacks.size === 0) patternSubscribers.delete(pattern);
    }
  };
};

/**
 * Main SWR Hook
 */
export function useSWR(key, fetcher, options = {}) {
  const auth = useAuth();
  const user = auth?.user;
  const {
    ttl = DEFAULT_TTL,
    revalidateOnFocus = false,
    fallbackData = null,
    keepPreviousData = false
  } = options;

  const userId = user?._id || user?.id;
  const baseKey = key
    ? (typeof key === 'string' ? key : JSON.stringify(key))
    : null;
  const scopedKey = userId && baseKey ? `${baseKey}|${userId}` : (baseKey || null);

  const [data, setData] = useState(() => {
    if (!scopedKey) return fallbackData;
    const cached = getCachedData(scopedKey);
    return cached.hasData ? cached.data : fallbackData;
  });
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(() => (scopedKey ? !getCachedData(scopedKey).hasData : false));
  const [isValidating, setIsValidating] = useState(false);
  const [isStale, setIsStale] = useState(() => (scopedKey ? getCachedData(scopedKey).isExpired : true));

  const mountedRef = useRef(true);
  const fetcherRef = useRef(fetcher);
  const activeKeyRef = useRef(scopedKey);
  const revalidateSeqRef = useRef(0);
  fetcherRef.current = fetcher;
  activeKeyRef.current = scopedKey;

  const revalidate = useCallback(async () => {
    if (!mountedRef.current || !scopedKey) return;
    const reqKey = scopedKey;
    const seq = ++revalidateSeqRef.current;
    setIsValidating(true);
    setError(null);
    try {
      const freshData = await fetchWithDedupe(reqKey, fetcherRef.current);
      if (!mountedRef.current || activeKeyRef.current !== reqKey || revalidateSeqRef.current !== seq) return;
      setCachedData(reqKey, freshData, ttl);
      setData(freshData);
      setIsStale(false);
    } catch (err) {
      if (!mountedRef.current || activeKeyRef.current !== reqKey || revalidateSeqRef.current !== seq) return;
      setError(err);
    } finally {
      if (mountedRef.current && activeKeyRef.current === reqKey && revalidateSeqRef.current === seq) {
        setIsValidating(false);
        setIsLoading(false);
      }
    }
  }, [scopedKey, ttl]);

  const mutate = useCallback((newData, shouldRevalidate = true) => {
    if (!scopedKey) return;
    if (newData !== undefined) {
      // Bump sequence so any earlier in-flight revalidation cannot overwrite this explicit local write
      revalidateSeqRef.current += 1;
      setData(newData);
      setCachedData(scopedKey, newData, ttl);
      setIsStale(false);
    }
    if (shouldRevalidate) {
      revalidate();
    }
  }, [scopedKey, ttl, revalidate]);

  useEffect(() => {
    mountedRef.current = true;
    let aborted = false;

    if (!scopedKey) {
      setData(fallbackData);
      setError(null);
      setIsLoading(false);
      setIsValidating(false);
      setIsStale(true);
      return () => {
        aborted = true;
        mountedRef.current = false;
      };
    }

    const cached = getCachedData(scopedKey);
    if (cached.hasData) {
      setData(cached.data);
      setIsStale(cached.isExpired);
      setIsLoading(false);
    } else {
      setIsLoading(true);
      if (!keepPreviousData) {
        setData(fallbackData);
        setIsStale(true);
      }
    }

    const doFetch = async () => {
      setIsValidating(true);
      setError(null);
      try {
        const freshData = await fetchWithDedupe(scopedKey, fetcherRef.current);
        if (aborted) return;
        setCachedData(scopedKey, freshData, ttl);
        setData(freshData);
        setIsStale(false);
      } catch (err) {
        if (aborted) return;
        setError(err);
      } finally {
        if (!aborted) {
          setIsValidating(false);
          setIsLoading(false);
        }
      }
    };

    doFetch();

    return () => {
      aborted = true;
      mountedRef.current = false;
    };
  }, [scopedKey, ttl, fallbackData, keepPreviousData]);

  useEffect(() => {
    if (!scopedKey) return undefined;
    addInvalidationSubscriber(scopedKey, revalidate);

    const handleStorageChange = (event) => {
      if (event.key?.startsWith(CACHE_PREFIX)) {
        if (event.key === CACHE_PREFIX + scopedKey) {
          if (event.newValue === null) {
            memoryCache.delete(scopedKey);
            setIsStale(true);
            return;
          }
          const parsed = safeJSONParse(event.newValue);
          if (hasOwn(parsed, 'data')) {
            memoryCache.set(scopedKey, parsed);
            setData(parsed.data);
            setIsStale(Date.now() - parsed.timestamp > parsed.ttl);
          }
        }
        if (event.key.includes('_invalidate_')) {
          try {
            const signal = safeJSONParse(event.newValue);
            if (signal) {
              if (
                signal.type === 'patterns' &&
                Array.isArray(signal.value) &&
                signal.value.some((p) => isPatternMatch(scopedKey, p))
              ) {
                memoryCache.delete(scopedKey);
                revalidate();
              } else if (signal.type === 'pattern' && scopedKey.includes(signal.value)) {
                memoryCache.delete(scopedKey);
                revalidate();
              } else if (signal.type === 'key' && signal.value === scopedKey) {
                memoryCache.delete(scopedKey);
                revalidate();
              }
            }
          } catch {}
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => {
      removeInvalidationSubscriber(scopedKey, revalidate);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [scopedKey, revalidate]);

  useEffect(() => {
    if (!revalidateOnFocus) return;
    const handleFocus = () => {
      if (document.visibilityState === 'visible') revalidate();
    };
    document.addEventListener('visibilitychange', handleFocus);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleFocus);
      window.removeEventListener('focus', handleFocus);
    };
  }, [revalidateOnFocus, revalidate]);

  return {
    data,
    error,
    isLoading,
    loading: isLoading,
    isValidating,
    isStale,
    mutate,
    revalidate
  };
}

export default useSWR;

