import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Menu,
  X,
  Sun,
  Moon,
  ChevronRight,
  GitMerge,
  Receipt,
  Boxes,
  BookOpen,
  BarChart3,
  CreditCard,
  HelpCircle,
} from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import { useAuth } from '../../../contexts/AuthContext';
import { NAV_LINKS, AUTH_ACTIONS } from '../data/navigation';
import { useTrialDaysQuery } from '../../../features/saas/queries/useSubscriptionPlansQuery';
import BharatBrandMark from './BharatBrandMark';

const NAV_ICONS = {
  workflows: GitMerge,
  billing: Receipt,
  inventory: Boxes,
  ledger: BookOpen,
  analytics: BarChart3,
  pricing: CreditCard,
  faq: HelpCircle,
};

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function LandingNav() {
  const [scrollState, setScrollState] = useState({ scrolled: false, progress: 0 });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { isDark, toggleTheme } = useTheme();
  const { user, admin, isAuthRestored } = useAuth();
  const isAuthenticated = Boolean(user || admin);
  const trialDays = useTrialDaysQuery();

  const menuButtonRef = useRef(null);
  const drawerRef = useRef(null);
  const drawerCloseRef = useRef(null);
  const wasOpenRef = useRef(false);
  const suppressFocusRestoreRef = useRef(false);

  // Passive header morph + thin copper reading progress rail along bottom rule
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const y = window.scrollY || 0;
      const docHeight = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
      setScrollState({
        scrolled: y > 14,
        progress: Math.min(1, Math.max(0, y / docHeight)),
      });
    };

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  // Scroll lock + deterministic initial focus inside mobile drawer + close focus restore
  useEffect(() => {
    if (mobileMenuOpen) {
      wasOpenRef.current = true;
      suppressFocusRestoreRef.current = false;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      const rafId = requestAnimationFrame(() => {
        if (drawerCloseRef.current) {
          drawerCloseRef.current.focus();
          return;
        }
        const firstFocusable = drawerRef.current?.querySelector(FOCUSABLE_SELECTOR);
        if (firstFocusable instanceof HTMLElement) {
          firstFocusable.focus();
        }
      });

      return () => {
        cancelAnimationFrame(rafId);
        document.body.style.overflow = prevOverflow;
      };
    }

    document.body.style.overflow = '';
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      if (
        !suppressFocusRestoreRef.current &&
        menuButtonRef.current &&
        menuButtonRef.current.offsetParent !== null
      ) {
        menuButtonRef.current.focus();
      }
      suppressFocusRestoreRef.current = false;
    }
    return undefined;
  }, [mobileMenuOpen]);

  // Modal focus trap + Escape close + desktop resize dismiss
  useEffect(() => {
    if (!mobileMenuOpen) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        suppressFocusRestoreRef.current = false;
        setMobileMenuOpen(false);
        return;
      }

      if (e.key === 'Tab' && drawerRef.current) {
        const focusables = Array.from(
          drawerRef.current.querySelectorAll(FOCUSABLE_SELECTOR)
        ).filter((el) => el instanceof HTMLElement && el.offsetParent !== null);

        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (e.shiftKey && (active === first || !drawerRef.current.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (active === last || !drawerRef.current.contains(active))) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        suppressFocusRestoreRef.current = true;
        setMobileMenuOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [mobileMenuOpen]);

  const closeDrawerWithoutRestore = useCallback(() => {
    suppressFocusRestoreRef.current = true;
    setMobileMenuOpen(false);
  }, []);

  const handleAnchorOrRouteClick = useCallback(
    (e, link) => {
      if (mobileMenuOpen) {
        closeDrawerWithoutRestore();
      }

      if (link.href.startsWith('#')) {
        e.preventDefault();
        const targetId = link.href.slice(1);
        document.body.style.overflow = '';

        requestAnimationFrame(() => {
          const targetEl = document.getElementById(targetId);
          if (targetEl) {
            const navHeight = window.innerWidth >= 640 ? 64 : 56;
            const targetTop =
              targetEl.getBoundingClientRect().top + window.pageYOffset - navHeight;
            const prefersReduced =
              window.matchMedia &&
              window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            window.scrollTo({
              top: Math.max(0, targetTop),
              behavior: prefersReduced ? 'auto' : 'smooth',
            });
            window.history.pushState(null, '', link.href);
          }
        });
      }
    },
    [mobileMenuOpen, closeDrawerWithoutRestore]
  );

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 border-b border-[var(--be-border)] bg-[var(--be-bg)] transition-[background-color,box-shadow] duration-150 ${
        scrollState.scrolled && !mobileMenuOpen ? 'shadow-[var(--be-shadow-hairline)]' : ''
      }`}
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div
          className={`flex items-center justify-between gap-2 transition-[height] duration-150 ${
            scrollState.scrolled ? 'h-14 sm:h-16' : 'h-16 sm:h-[72px]'
          }`}
        >
          <Link
            to="/"
            onClick={closeDrawerWithoutRestore}
            className="be-focus-ring shrink-0 py-1 rounded-sm"
            aria-label="Bharat Enterprise Home"
          >
            <BharatBrandMark size="sm" />
          </Link>

          <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1" aria-label="Primary Navigation">
            {NAV_LINKS.map((link) => {
              const classes =
                'be-focus-ring whitespace-nowrap shrink-0 px-2.5 xl:px-3 py-2 rounded-sm text-[13px] xl:text-sm font-medium text-[var(--be-text-secondary)] hover:text-[var(--be-text-primary)] hover:bg-[var(--be-surface-muted)] transition-colors duration-150';

              if (link.type === 'route') {
                return (
                  <Link key={link.href} to={link.href} onClick={closeDrawerWithoutRestore} className={classes}>
                    {link.label}
                  </Link>
                );
              }

              return (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => handleAnchorOrRouteClick(e, link)}
                  className={classes}
                >
                  {link.label}
                </a>
              );
            })}
          </nav>

          <div className="hidden lg:flex items-center gap-2 xl:gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="be-focus-ring be-btn-paper inline-flex items-center justify-center w-10 h-10 rounded-sm"
              title={isDark ? 'Switch to Light Paper Mode' : 'Switch to Dark Graphite Mode'}
              aria-label={isDark ? 'Switch to Light Paper Mode' : 'Switch to Dark Graphite Mode'}
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-[var(--be-copper)] pointer-events-none" />
              ) : (
                <Moon className="w-4 h-4 text-[var(--be-text-primary)] pointer-events-none" />
              )}
            </button>

            {isAuthRestored && isAuthenticated ? (
              <Link
                to="/dashboard"
                className="be-focus-ring be-btn-copper inline-flex items-center justify-center px-4 py-2 rounded-sm text-sm font-semibold whitespace-nowrap"
              >
                Open Workspace
              </Link>
            ) : (
              <>
                <Link
                  to={AUTH_ACTIONS.login.href}
                  className="be-focus-ring whitespace-nowrap px-3.5 py-2 rounded-sm text-sm font-medium text-[var(--be-text-primary)] hover:bg-[var(--be-surface-muted)] transition-colors duration-150"
                >
                  {AUTH_ACTIONS.login.label}
                </Link>
                <Link
                  to={AUTH_ACTIONS.register.href}
                  className="be-focus-ring be-btn-copper inline-flex items-center justify-center px-4 py-2 rounded-sm text-sm font-semibold whitespace-nowrap"
                >
                  {AUTH_ACTIONS.register.label}
                </Link>
              </>
            )}
          </div>

          {/* Mobile Controls (strict >= 44px touch targets) */}
          <div className="flex lg:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="be-focus-ring be-btn-paper inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-sm select-none"
              aria-label={isDark ? 'Switch to Light Paper Mode' : 'Switch to Dark Graphite Mode'}
              title={isDark ? 'Switch to Light Paper Mode' : 'Switch to Dark Graphite Mode'}
            >
              {isDark ? (
                <Sun className="w-5 h-5 text-[var(--be-copper)] pointer-events-none" />
              ) : (
                <Moon className="w-5 h-5 text-[var(--be-text-primary)] pointer-events-none" />
              )}
            </button>

            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => {
                suppressFocusRestoreRef.current = false;
                setMobileMenuOpen((open) => !open);
              }}
              className="be-focus-ring be-btn-paper inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-sm select-none"
              aria-expanded={mobileMenuOpen}
              aria-controls="landing-mobile-drawer"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5 text-[var(--be-text-primary)] pointer-events-none" />
              ) : (
                <Menu className="w-5 h-5 text-[var(--be-text-primary)] pointer-events-none" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Subtle copper scroll progress hairline */}
      <div
        className="h-[1.5px] bg-[var(--be-copper)] origin-left transition-transform duration-75"
        style={{ transform: `scaleX(${scrollState.progress})` }}
        aria-hidden="true"
      />

      {/* Accessible Focus-Trapped Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          id="landing-mobile-drawer"
          ref={drawerRef}
          className="lg:hidden fixed inset-x-0 top-16 bottom-0 z-50 flex flex-col border-t border-[var(--be-border)] bg-[var(--be-bg)] overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation"
        >
          <div className="shrink-0 flex items-center justify-between px-4 sm:px-6 py-3 border-b border-[var(--be-border)] bg-[var(--be-surface)]">
            <span className="be-font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--be-text-secondary)]">
              Navigation Index
            </span>
            <button
              ref={drawerCloseRef}
              type="button"
              onClick={() => {
                suppressFocusRestoreRef.current = false;
                setMobileMenuOpen(false);
              }}
              className="be-focus-ring be-btn-paper inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-sm text-xs font-semibold"
              aria-label="Close navigation menu"
            >
              <span>Close</span>
              <X className="w-4 h-4 pointer-events-none" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-3">
            <nav className="divide-y divide-[var(--be-border)] border-y border-[var(--be-border)]" aria-label="Mobile Navigation Links">
              {NAV_LINKS.map((link) => {
                const IconComponent = NAV_ICONS[link.iconKey] || GitMerge;
                return (
                  <a
                    key={link.href}
                    href={link.href}
                    onClick={(e) => handleAnchorOrRouteClick(e, link)}
                    className="be-focus-ring flex items-center justify-between w-full min-h-[44px] py-3 px-2 hover:bg-[var(--be-surface-muted)] text-sm font-medium text-[var(--be-text-primary)] transition-colors duration-150 group"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <IconComponent className="w-4 h-4 text-[var(--be-copper)] shrink-0 pointer-events-none" />
                      <span className="truncate">{link.label}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[var(--be-text-tertiary)] group-hover:text-[var(--be-text-primary)] shrink-0 pointer-events-none" />
                  </a>
                );
              })}
            </nav>
          </div>

          <div className="shrink-0 px-4 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[var(--be-border)] bg-[var(--be-surface)] space-y-2.5">
            {isAuthRestored && isAuthenticated ? (
              <Link
                to="/dashboard"
                onClick={closeDrawerWithoutRestore}
                className="be-focus-ring be-btn-copper w-full min-h-[44px] flex items-center justify-center px-4 py-2.5 rounded-sm text-sm font-semibold"
              >
                Open Workspace
              </Link>
            ) : (
              <>
                <Link
                  to={AUTH_ACTIONS.login.href}
                  onClick={closeDrawerWithoutRestore}
                  className="be-focus-ring be-btn-paper w-full min-h-[44px] flex items-center justify-center px-4 py-2.5 rounded-sm text-sm font-semibold"
                >
                  {AUTH_ACTIONS.login.label}
                </Link>
                <Link
                  to={AUTH_ACTIONS.register.href}
                  onClick={closeDrawerWithoutRestore}
                  className="be-focus-ring be-btn-copper w-full min-h-[44px] flex items-center justify-center px-4 py-2.5 rounded-sm text-sm font-semibold"
                >
                  {AUTH_ACTIONS.register.label}
                </Link>
                <p className="text-center text-xs text-[var(--be-text-secondary)] pt-0.5">
                  {trialDays}-day full access trial, no card required
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
