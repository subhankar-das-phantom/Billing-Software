import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Menu,
  Search,
  Settings,
  LogOut,
  ChevronDown,
  ChevronRight,
  User,
  CreditCard,
  Gift,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigationPending } from '../../contexts/NavigationPendingContext';
import { preloadRoute } from '../../routes/routeLoaders';
import { resolveBreadcrumbs } from './navigationConfig';
import ThemeToggle from '../Common/Buttons/ThemeToggle';
import { isDemoModeActive, exitDemoMode } from '../../demo/demoState';

export default function Header({
  onToggleSidebar,
  onOpenCommandPalette,
  isSidebarCollapsed = false,
  isDesktop = false,
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { admin, user, isAdmin, logout } = useAuth();
  const { pendingPath, isNavigating, beginNavigation } = useNavigationPending();
  const [profileOpen, setProfileOpen] = useState(false);
  const profileDropdownRef = useRef(null);
  const isDemo = isDemoModeActive();

  // Derive dynamic breadcrumbs and title optimistically so Header updates at t=0ms on cellular
  const { title, crumbs } = resolveBreadcrumbs(pendingPath || location.pathname);

  // Close profile dropdown on outside click or ESC
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        profileDropdownRef.current &&
        !profileDropdownRef.current.contains(e.target)
      ) {
        setProfileOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setProfileOpen(false);
      }
    };

    if (profileOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
        document.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [profileOpen]);

  // User identity strings
  const displayName = isAdmin
    ? admin?.firmName || 'Admin'
    : user?.name || 'Employee';
  const displayEmail = isAdmin
    ? admin?.email || 'admin@bharat.com'
    : user?.email || 'employee';
  const userInitial = displayName.charAt(0).toUpperCase() || 'U';

  const formattedDate = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

  return (
    <header className="relative w-full shrink-0 bg-slate-900/95 dark:bg-slate-950/95 border-b border-slate-800/80 transition-colors no-print">
      {/* Subtle 2px GPU-composited top navigation progress bar (visible during cold cellular chunk fetch) */}
      {isNavigating && (
        <div
          className="absolute bottom-0 left-0 right-0 h-[2px] overflow-hidden bg-blue-500/15 pointer-events-none z-40"
          role="progressbar"
          aria-label="Loading page"
        >
          <div className="h-full w-1/3 bg-gradient-to-r from-transparent via-blue-400 to-blue-500 nav-progress-bar will-change-transform" />
        </div>
      )}
      <div className="flex items-center justify-between px-4 sm:px-6 h-16 gap-3">
        {/* ─── Left: Navigation Toggle & Breadcrumbs ───────────────────── */}
        <div className="flex items-center gap-3 min-w-0">
          {/* Sidebar Toggle Button (44x44px touch target) */}
          <button
            type="button"
            onClick={onToggleSidebar}
            className="p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 active:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 shrink-0"
            aria-label={
              isDesktop
                ? isSidebarCollapsed
                  ? 'Expand sidebar (Ctrl+B)'
                  : 'Collapse sidebar (Ctrl+B)'
                : 'Open navigation menu'
            }
            title={
              isDesktop
                ? isSidebarCollapsed
                  ? 'Expand sidebar (Ctrl+B)'
                  : 'Collapse sidebar (Ctrl+B)'
                : 'Menu'
            }
          >
            {isDesktop ? (
              isSidebarCollapsed ? (
                <PanelLeftOpen size={20} />
              ) : (
                <PanelLeftClose size={20} />
              )
            ) : (
              <Menu size={22} />
            )}
          </button>

          {/* Breadcrumbs & Page Title */}
          <div className="flex flex-col min-w-0">
            {/* Breadcrumb Hierarchy (Hidden on small mobile screens) */}
            <nav
              aria-label="Breadcrumbs"
              className="hidden sm:flex items-center gap-1.5 text-xs text-slate-400 font-medium overflow-hidden whitespace-nowrap"
            >
              <Link
                to="/dashboard"
                onMouseEnter={() => preloadRoute('/dashboard')}
                onPointerDown={() => preloadRoute('/dashboard')}
                onClick={() => beginNavigation('/dashboard', { immediateSkeleton: !isDesktop })}
                className="hover:text-blue-400 transition-colors shrink-0"
              >
                Home
              </Link>
              {crumbs?.map((crumb, idx) => (
                <span key={idx} className="flex items-center gap-1.5 shrink-0">
                  <ChevronRight size={12} className="text-slate-400 shrink-0" />
                  {crumb.path && idx < crumbs.length - 1 ? (
                    <Link
                      to={crumb.path}
                      onMouseEnter={() => preloadRoute(crumb.path)}
                      onPointerDown={() => preloadRoute(crumb.path)}
                      onClick={() => beginNavigation(crumb.path, { immediateSkeleton: !isDesktop })}
                      className="hover:text-blue-400 transition-colors"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="text-slate-300 font-medium">
                      {crumb.label}
                    </span>
                  )}
                </span>
              ))}
            </nav>

            {/* Current Page Title */}
            <h1 className="text-sm sm:text-base font-semibold text-slate-100 tracking-tight truncate leading-tight">
              {title}
            </h1>
          </div>
        </div>

        {/* ─── Center/Right: Command Palette, Date, User Profile ───────── */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Command Palette Trigger Bar */}
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="flex items-center gap-2.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 hover:border-slate-600 text-slate-400 hover:text-slate-200 transition-all text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 group"
            title="Search navigation and actions (Ctrl+K)"
            aria-label="Search navigation and actions"
          >
            <Search size={15} className="text-blue-400 group-hover:scale-110 transition-transform" />
            <span className="hidden md:inline font-medium">Search navigation...</span>
            <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono font-medium text-slate-400 bg-slate-900 border border-slate-700 rounded shadow-xs">
              <span className="text-[11px]">⌘</span>K
            </kbd>
          </button>

          {/* Current Date Badge */}
          <div className="hidden lg:flex items-center px-3 py-1.5 rounded-xl bg-slate-800/40 border border-slate-800 text-xs font-medium text-slate-400">
            {formattedDate}
          </div>

          {/* Demo Mode Indicator Pill */}
          {isDemo && (
            <div className="flex items-center gap-2 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-medium shadow-xs shrink-0">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
              <span className="hidden md:inline font-semibold">Demo Mode</span>
              <span className="hidden xl:inline text-amber-300/80 text-[11px]">• Offline Preview</span>
              <button
                type="button"
                onClick={() => exitDemoMode(navigate)}
                className="ml-1 text-[11px] font-semibold text-amber-400 hover:text-white underline transition-colors cursor-pointer shrink-0"
                title="Exit Demo Mode and return to sign in"
              >
                Exit
              </button>
            </div>
          )}

          {/* Theme Toggle Button */}
          <ThemeToggle />

          {/* User Profile Dropdown */}
          <div className="relative" ref={profileDropdownRef}>
            <button
              type="button"
              onClick={() => setProfileOpen((prev) => !prev)}
              className={`flex items-center gap-2 p-1 sm:px-2.5 sm:py-1.5 rounded-xl border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer ${
                profileOpen
                  ? 'bg-slate-800 border-slate-600 text-slate-100 shadow-xs'
                  : 'bg-slate-800/40 hover:bg-slate-800/80 border-slate-700/40 hover:border-slate-600 text-slate-300 hover:text-slate-100'
              }`}
              aria-expanded={profileOpen}
              aria-label="User menu"
            >
              <div className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-800 border border-slate-700/60 text-slate-200 font-semibold text-xs shrink-0 shadow-xs pointer-events-none">
                {userInitial}
              </div>

              <div className="hidden xl:block text-left min-w-0 max-w-[130px] pointer-events-none">
                <p className="text-xs font-medium text-slate-100 truncate leading-tight">
                  {displayName}
                </p>
                <p className="text-[10px] text-slate-400 truncate">
                  {isAdmin ? 'Administrator' : 'Employee'}
                </p>
              </div>

              <ChevronDown
                size={14}
                className={`text-slate-400 transition-transform duration-150 hidden sm:block pointer-events-none ${
                  profileOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {/* Dropdown Card */}
            <AnimatePresence>
              {profileOpen && (
                <motion.div
                  key="header-user-menu"
                  className="absolute right-0 mt-2 w-60 bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl shadow-black/60 overflow-hidden z-50 p-1.5 will-change-[transform,opacity]"
                  style={{ transformOrigin: 'top right' }}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                >
                  {/* Profile Header */}
                  <div className="p-3 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-semibold text-slate-100 truncate">
                        {displayName}
                      </p>
                      {isAdmin && (
                        <span className="text-[9px] px-1.5 py-0.5 bg-teal-500/20 text-teal-300 border border-teal-500/30 rounded font-medium">
                          Admin
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {displayEmail}
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="p-1 space-y-0.5">
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onMouseEnter={() => preloadRoute('/subscription')}
                          onClick={() => {
                            setProfileOpen(false);
                            beginNavigation('/subscription', { immediateSkeleton: !isDesktop });
                            navigate('/subscription');
                          }}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                            location.pathname === '/subscription'
                              ? 'bg-blue-500/20 text-blue-400'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-slate-100'
                          }`}
                        >
                          <CreditCard size={15} />
                          <span>Subscription</span>
                        </button>

                        <button
                          type="button"
                          onMouseEnter={() => preloadRoute('/referral')}
                          onClick={() => {
                            setProfileOpen(false);
                            beginNavigation('/referral', { immediateSkeleton: !isDesktop });
                            navigate('/referral');
                          }}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                            location.pathname === '/referral'
                              ? 'bg-blue-500/20 text-blue-400'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-slate-100'
                          }`}
                        >
                          <Gift size={15} />
                          <span>Refer & Earn</span>
                        </button>

                        <button
                          type="button"
                          onMouseEnter={() => preloadRoute('/settings')}
                          onClick={() => {
                            setProfileOpen(false);
                            beginNavigation('/settings', { immediateSkeleton: !isDesktop });
                            navigate('/settings');
                          }}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                            location.pathname === '/settings'
                              ? 'bg-blue-500/20 text-blue-400'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-slate-100'
                          }`}
                        >
                          <Settings size={15} />
                          <span>Settings</span>
                        </button>
                      </>
                    )}

                    <div className="flex items-center justify-between px-3 py-1.5 border-t border-slate-800/80 my-1 text-xs text-slate-300">
                      <span className="font-medium">Theme</span>
                      <ThemeToggle />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        if (isDemo) {
                          exitDemoMode(navigate);
                        } else {
                          logout();
                        }
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors cursor-pointer"
                    >
                      <LogOut size={15} />
                      <span>{isDemo ? 'Exit Demo Mode' : 'Logout'}</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </header>
  );
}
