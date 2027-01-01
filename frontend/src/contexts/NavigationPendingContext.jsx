/**
 * NavigationPendingContext
 *
 * React Router v7 <BrowserRouter> wraps link navigations in React.startTransition(),
 * which suppresses already-revealed <Suspense> fallbacks while a cold lazy JS chunk
 * downloads over cellular networks. Without out-of-band pending state, users see
 * zero visual feedback for ~2 seconds on first click.
 *
 * This context provides t=0ms synchronous feedback (top progress bar, optimistic
 * sidebar highlight + spinner, and content-area skeleton on slow loads) while
 * keeping Wi-Fi / cached navigations 100% flicker-free.
 */

import { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { isRouteLoaded, normalizeRoutePath, preloadRoute } from '../routes/routeLoaders';

const NavigationPendingContext = createContext({
  pendingPath: null,
  isNavigating: false,
  showPendingSkeleton: false,
  showPendingSpinner: false,
  beginNavigation: () => {},
  clearPending: () => {},
});

const DESKTOP_SKELETON_DELAY_MS = 110;
const SPINNER_DELAY_MS = 140;
const SAFETY_CLEAR_MS = 12000;

export function NavigationPendingProvider({ children }) {
  const location = useLocation();
  const [pendingPath, setPendingPath] = useState(null);
  const [showPendingSkeleton, setShowPendingSkeleton] = useState(false);
  const [showPendingSpinner, setShowPendingSpinner] = useState(false);

  const skeletonTimerRef = useRef(null);
  const spinnerTimerRef = useRef(null);
  const safetyTimerRef = useRef(null);
  const currentPathRef = useRef(normalizeRoutePath(location.pathname));
  currentPathRef.current = normalizeRoutePath(location.pathname);

  const clearTimers = useCallback(() => {
    if (skeletonTimerRef.current) {
      clearTimeout(skeletonTimerRef.current);
      skeletonTimerRef.current = null;
    }
    if (spinnerTimerRef.current) {
      clearTimeout(spinnerTimerRef.current);
      spinnerTimerRef.current = null;
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  const clearPending = useCallback(() => {
    clearTimers();
    setPendingPath(null);
    setShowPendingSkeleton(false);
    setShowPendingSpinner(false);
  }, [clearTimers]);

  // Automatically clear pending feedback the instant React commits the target route
  useEffect(() => {
    clearPending();
  }, [location.pathname, location.search, location.key, clearPending]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const beginNavigation = useCallback(
    (to, { immediateSkeleton = false } = {}) => {
      const target = normalizeRoutePath(to);
      if (!target || target === currentPathRef.current) {
        return;
      }

      // Kick off (or join in-flight) chunk load immediately
      preloadRoute(target);

      // If the chunk is already in memory, navigation commits in <16ms — zero indicator needed
      if (isRouteLoaded(target)) {
        clearPending();
        return;
      }

      clearTimers();
      setPendingPath(target);

      if (immediateSkeleton) {
        // Mobile drawer closes synchronously; reveal content skeleton immediately so the
        // user never stares at a frozen previous screen while the chunk downloads.
        setShowPendingSkeleton(true);
        setShowPendingSpinner(true);
      } else {
        setShowPendingSkeleton(false);
        setShowPendingSpinner(false);
        skeletonTimerRef.current = setTimeout(() => {
          setShowPendingSkeleton(true);
        }, DESKTOP_SKELETON_DELAY_MS);
        spinnerTimerRef.current = setTimeout(() => {
          setShowPendingSpinner(true);
        }, SPINNER_DELAY_MS);
      }

      // Safety clear in case navigation is blocked/redirected back to same route
      safetyTimerRef.current = setTimeout(() => {
        clearPending();
      }, SAFETY_CLEAR_MS);
    },
    [clearPending, clearTimers]
  );

  const value = useMemo(
    () => ({
      pendingPath,
      isNavigating: Boolean(pendingPath),
      showPendingSkeleton,
      showPendingSpinner,
      beginNavigation,
      clearPending,
    }),
    [pendingPath, showPendingSkeleton, showPendingSpinner, beginNavigation, clearPending]
  );

  return (
    <NavigationPendingContext.Provider value={value}>
      {children}
    </NavigationPendingContext.Provider>
  );
}

export function useNavigationPending() {
  return useContext(NavigationPendingContext);
}
