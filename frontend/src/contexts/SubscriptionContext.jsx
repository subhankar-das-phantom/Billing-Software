import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { subscriptionService } from '../services/saas/subscriptionService';
import { ROUTE_FEATURE_MAP, SubscriptionStatus, getFeatureForRoute } from '../saas/features';
import { isDemoModeActive } from '../demo/demoState';
import { DEMO_SUBSCRIPTION } from '../demo/demoData';

const SubscriptionContext = createContext(null);
const SUBSCRIPTION_CACHE_KEY = 'cached_subscription';
const DEMO_OWNER_KEY = 'demo:admin';

const getSubscriptionOwnerKey = (userObj, role) => {
  if (isDemoModeActive()) return DEMO_OWNER_KEY;
  if (!userObj) return null;
  const id = userObj._id || userObj.id;
  if (!id) return null;
  return `${role || 'user'}:${String(id)}`;
};

const readOwnerKeyFromStorage = () => {
  try {
    if (isDemoModeActive()) return DEMO_OWNER_KEY;
    const role = localStorage.getItem('userRole') || 'user';
    const raw = localStorage.getItem('admin') || localStorage.getItem('user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const id = parsed?._id || parsed?.id;
    return id ? `${role}:${String(id)}` : null;
  } catch {
    return null;
  }
};

const readScopedCachedSubscription = (expectedOwnerKey) => {
  if (!expectedOwnerKey) return null;
  if (isDemoModeActive()) return DEMO_SUBSCRIPTION;
  try {
    const saved = localStorage.getItem(SUBSCRIPTION_CACHE_KEY);
    if (!saved || !saved.trim()) return null;
    const parsed = JSON.parse(saved);
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.ownerKey === expectedOwnerKey &&
      parsed.info &&
      typeof parsed.info === 'object'
    ) {
      return parsed.info;
    }
    return null;
  } catch {
    return null;
  }
};

const writeScopedCachedSubscription = (ownerKey, info) => {
  if (!ownerKey || !info || typeof info !== 'object') return;
  try {
    localStorage.setItem(SUBSCRIPTION_CACHE_KEY, JSON.stringify({ ownerKey, info }));
  } catch (err) {
    console.warn('Failed to cache subscription state:', err);
  }
};

const clearCachedSubscription = () => {
  try {
    localStorage.removeItem(SUBSCRIPTION_CACHE_KEY);
  } catch (err) {
    console.warn('Failed to clear cached subscription:', err);
  }
};

const getDemoActiveDbSub = () => ({
  ...DEMO_SUBSCRIPTION,
  planId: DEMO_SUBSCRIPTION.plan?._id || 'plan_professional_003',
});

export const SubscriptionProvider = ({ children }) => {
  const { user, userRole } = useAuth();
  const location = useLocation();

  const isPublicMarketingRoute =
    location.pathname === '/landing' ||
    location.pathname === '/privacy-policy' ||
    location.pathname === '/terms' ||
    location.pathname === '/login' ||
    location.pathname === '/register' ||
    location.pathname.startsWith('/login') ||
    location.pathname.startsWith('/register');

  const ownerKey = getSubscriptionOwnerKey(user, userRole);
  const activeOwnerKeyRef = useRef(ownerKey);
  const requestIdRef = useRef(0);

  const [prevOwnerKey, setPrevOwnerKey] = useState(ownerKey);
  const [subscription, setSubscription] = useState(() => readScopedCachedSubscription(ownerKey));
  const [activeDbSub, setActiveDbSub] = useState(() =>
    isDemoModeActive() ? getDemoActiveDbSub() : null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [refetchTick, setRefetchTick] = useState(0);

  // Synchronously reset state on direct account switch (even if user never passed through null)
  if (prevOwnerKey !== ownerKey) {
    setPrevOwnerKey(ownerKey);
    if (!ownerKey) {
      setSubscription(null);
      setActiveDbSub(null);
      setError(null);
      setLoading(false);
    } else if (isDemoModeActive()) {
      setSubscription(DEMO_SUBSCRIPTION);
      setActiveDbSub(getDemoActiveDbSub());
      setError(null);
      setLoading(false);
    } else {
      setSubscription(readScopedCachedSubscription(ownerKey));
      setActiveDbSub(null);
      setError(null);
      setLoading(!isPublicMarketingRoute);
    }
  }

  // Keep activeOwnerKeyRef aligned with current session and clear cache on logout/mismatch
  useEffect(() => {
    activeOwnerKeyRef.current = ownerKey;

    if (!ownerKey) {
      requestIdRef.current += 1;
      clearCachedSubscription();
      return;
    }

    if (isDemoModeActive()) {
      return;
    }

    // Evict any legacy unscoped or foreign-account cache entry immediately
    if (!readScopedCachedSubscription(ownerKey)) {
      clearCachedSubscription();
    }
  }, [ownerKey]);

  // Cross-tab account switch guard: drop stale subscription if another tab swaps/clears session
  useEffect(() => {
    const handleStorage = (event) => {
      if (
        event.key === null ||
        event.key === 'admin' ||
        event.key === 'user' ||
        event.key === 'userRole' ||
        event.key === 'isDemoMode'
      ) {
        const storedOwner = readOwnerKeyFromStorage();
        if (storedOwner !== activeOwnerKeyRef.current) {
          requestIdRef.current += 1;
          setSubscription(null);
          setActiveDbSub(null);
          setError(null);
          setLoading(false);
        }
        return;
      }

      if (event.key === SUBSCRIPTION_CACHE_KEY) {
        if (event.newValue === null) {
          const storedOwner = readOwnerKeyFromStorage();
          if (storedOwner !== activeOwnerKeyRef.current) {
            requestIdRef.current += 1;
            setSubscription(null);
            setActiveDbSub(null);
            setError(null);
            setLoading(false);
          } else if (activeOwnerKeyRef.current) {
            // Same account still logged in (e.g. sibling tab evicted legacy/corrupt cache) — re-fetch live state
            setRefetchTick((t) => t + 1);
          }
          return;
        }

        try {
          const parsed = JSON.parse(event.newValue);
          if (
            parsed &&
            typeof parsed === 'object' &&
            parsed.ownerKey === activeOwnerKeyRef.current &&
            parsed.info &&
            typeof parsed.info === 'object'
          ) {
            setSubscription(parsed.info);
            setError(null);
          }
        } catch {
          // Ignore malformed cross-tab cache payloads
        }
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Fetch subscription info when user is authenticated and not on public marketing pages
  useEffect(() => {
    if (!ownerKey || isPublicMarketingRoute) {
      return;
    }

    let cancelled = false;
    const reqOwnerKey = ownerKey;
    const reqId = ++requestIdRef.current;

    // Safety fallback: never let a slow/stalled subscription endpoint trap mobile on AppShellSkeleton
    const safetyTimer = setTimeout(() => {
      if (!cancelled && activeOwnerKeyRef.current === reqOwnerKey && requestIdRef.current === reqId) {
        setLoading(false);
      }
    }, 6000);

    const fetchSubscription = async () => {
      try {
        const data = await subscriptionService.getSubscription();
        if (cancelled || activeOwnerKeyRef.current !== reqOwnerKey || requestIdRef.current !== reqId) {
          return;
        }
        if (data?.success && data?.info) {
          setSubscription(data.info);
          setActiveDbSub(data.subscription || null);
          writeScopedCachedSubscription(reqOwnerKey, data.info);
          setError(null);
        } else {
          setSubscription(null);
          setActiveDbSub(null);
          clearCachedSubscription();
          setError(data?.message || 'Unable to verify subscription');
        }
      } catch (err) {
        if (cancelled || activeOwnerKeyRef.current !== reqOwnerKey || requestIdRef.current !== reqId) {
          return;
        }
        console.error('Failed to fetch subscription:', err);
        setError(err.message);
        setSubscription(null);
        setActiveDbSub(null);
        clearCachedSubscription();
      } finally {
        clearTimeout(safetyTimer);
        if (!cancelled && activeOwnerKeyRef.current === reqOwnerKey && requestIdRef.current === reqId) {
          setLoading(false);
        }
      }
    };

    fetchSubscription();

    return () => {
      cancelled = true;
      clearTimeout(safetyTimer);
    };
  }, [ownerKey, isPublicMarketingRoute, refetchTick]);

  /**
   * Check if the current plan includes a specific feature.
   */
  const canAccess = useCallback(
    (feature) => {
      // In Demo Mode, allow all features unconditionally to showcase full enterprise suite
      if (isDemoModeActive()) return true;
      // While loading or no subscription data, allow access (don't block UI)
      if (!subscription || loading) return true;
      // If plan features include the feature, allow
      return subscription.plan?.features?.includes(feature) ?? true;
    },
    [subscription, loading],
  );

  /**
   * Check if a route is accessible based on the current plan.
   */
  const canAccessRoute = useCallback(
    (routePath) => {
      if (isDemoModeActive()) return true;
      const feature = getFeatureForRoute(routePath) || ROUTE_FEATURE_MAP[routePath];
      if (!feature) return true; // Route not mapped = always accessible
      return canAccess(feature);
    },
    [canAccess],
  );

  /**
   * Check if write operations are allowed.
   */
  const canWrite = subscription?.canWrite ?? true;

  /**
   * Is the subscription in grace period?
   */
  const isGrace = subscription?.isGrace ?? false;

  /**
   * Is the subscription expired (beyond grace)?
   */
  const isExpired =
    subscription?.status === SubscriptionStatus.EXPIRED ||
    subscription?.status === SubscriptionStatus.SUSPENDED;

  /**
   * Is the user on a trial?
   */
  const isTrial = subscription?.status === SubscriptionStatus.TRIAL;

  /**
   * Current plan code and name.
   */
  const planCode = subscription?.plan?.code ?? null;
  const planName = subscription?.plan?.name ?? 'No Plan';

  /**
   * Days remaining on subscription.
   */
  const daysRemaining = subscription?.daysRemaining ?? 0;

  /**
   * Force refresh subscription data (guarded against stale cross-account races).
   */
  const refreshSubscription = useCallback(async () => {
    const reqOwnerKey = ownerKey;
    if (!reqOwnerKey) return;
    const reqId = ++requestIdRef.current;

    try {
      const data = await subscriptionService.getSubscription();
      if (activeOwnerKeyRef.current !== reqOwnerKey || requestIdRef.current !== reqId) {
        return;
      }
      if (data?.success && data?.info) {
        setSubscription(data.info);
        setActiveDbSub(data.subscription || null);
        writeScopedCachedSubscription(reqOwnerKey, data.info);
        setError(null);
      } else {
        setSubscription(null);
        setActiveDbSub(null);
        clearCachedSubscription();
        setError(data?.message || 'Unable to verify subscription');
      }
    } catch (err) {
      if (activeOwnerKeyRef.current !== reqOwnerKey || requestIdRef.current !== reqId) {
        return;
      }
      console.error('Failed to refresh subscription:', err);
      setError(err.message);
      setSubscription(null);
      setActiveDbSub(null);
      clearCachedSubscription();
    }
  }, [ownerKey]);

  return (
    <SubscriptionContext.Provider
      value={{
        subscription,
        activeDbSub,
        loading,
        error,

        // Feature gating
        canAccess,
        canAccessRoute,
        canWrite,

        // Status helpers
        isGrace,
        isExpired,
        isTrial,
        planCode,
        planName,
        daysRemaining,

        // Actions
        refreshSubscription,
      }}
    >
      {children}
    </SubscriptionContext.Provider>
  );
};

export const useSubscription = () => {
  const context = useContext(SubscriptionContext);
  if (!context) {
    throw new Error('useSubscription must be used within a SubscriptionProvider');
  }
  return context;
};

export default SubscriptionContext;
