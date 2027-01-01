import { useState, useMemo, useEffect, memo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  LogOut,
  X,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Lock,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useSubscription } from '../../contexts/SubscriptionContext';
import { useNavigationPending } from '../../contexts/NavigationPendingContext';
import { preloadRoute } from '../../routes/routeLoaders';
import UpgradeBadge from '../Subscription/UpgradeBadge';
import { invoiceService } from '../../services/invoices/invoiceService';
import { useSWR } from '../../hooks';
import {
  getFilteredNavigation,
  isRouteActive,
} from './navigationConfig';
import ThemeToggle from '../Common/Buttons/ThemeToggle';

/**
 * Collapsed Tooltip Component
 * Displays label, section category, and badge details on hover
 */
const NavItemTooltip = memo(({ label, sectionTitle, badge, isLocked }) => (
  <div className="fixed left-[72px] z-50 pointer-events-none px-3 py-2 bg-slate-900 dark:bg-slate-950 border border-slate-700/80 rounded-xl shadow-xl shadow-black/50 whitespace-nowrap animate-in fade-in zoom-in-95 duration-150">
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold text-slate-100">{label}</span>
      {isLocked ? (
        <span className="text-[10px] px-1.5 py-0.5 rounded-full font-medium bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
          <Lock size={10} /> Upgrade
        </span>
      ) : badge ? (
        <span
          className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
            badge.color || 'bg-blue-500/20 text-blue-300'
          }`}
        >
          {badge.text}
        </span>
      ) : null}
    </div>
    <div className="text-[10px] text-slate-400 font-medium tracking-wide uppercase mt-0.5">
      {sectionTitle}
    </div>
  </div>
));
NavItemTooltip.displayName = 'NavItemTooltip';

/**
 * Individual Navigation Item
 */
const SidebarNavItem = memo(
  ({
    item,
    sectionTitle,
    isCollapsed,
    isMobile,
    currentPath,
    pendingPath,
    showPendingSpinner,
    onBeginNavigation,
    onClose,
    hoveredItem,
    setHoveredItem,
    canAccessRoute,
  }) => {
    const isLocked = canAccessRoute && !canAccessRoute(item.path);
    const destinationPath = isLocked ? '/subscription' : item.path;
    const isPendingTarget = Boolean(!isLocked && pendingPath && isRouteActive(destinationPath, pendingPath));
    // Optimistically highlight destination at t=0ms while cold chunk streams over cellular
    const isActive = !isLocked && (
      pendingPath
        ? isPendingTarget
        : isRouteActive(item.path, currentPath)
    );
    const Icon = item.icon;
    const isHovered = hoveredItem === item.path;

    const handlePrefetch = () => {
      preloadRoute(destinationPath);
    };

    const handleClick = () => {
      onBeginNavigation?.(destinationPath, { immediateSkeleton: isMobile });
      onClose?.();
    };

    return (
      <li className="relative">
        <Link
          to={destinationPath}
          onClick={handleClick}
          onFocus={handlePrefetch}
          onPointerDown={handlePrefetch}
          onTouchStart={handlePrefetch}
          aria-label={item.label}
          aria-current={isActive ? 'page' : undefined}
          onMouseEnter={() => {
            setHoveredItem(item.path);
            handlePrefetch();
          }}
          onMouseLeave={() => setHoveredItem(null)}
          className={`group relative flex items-center gap-3 rounded-xl transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
            isCollapsed && !isMobile
              ? 'justify-center p-3 my-1'
              : 'px-3.5 py-2.5 my-0.5'
          } ${
            isActive
              ? 'bg-blue-500/15 border border-blue-500/25 text-blue-400 font-semibold'
              : isLocked
              ? 'text-slate-400/90 hover:text-slate-200 hover:bg-slate-800/40 border border-transparent'
              : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
          }`}
        >
          {/* Active Accent Bar on Left */}
          {isActive && (
            <motion.div
              layoutId={isMobile ? undefined : 'sidebarActiveIndicator'}
              className="absolute left-0 w-1 h-5 bg-blue-500 rounded-r-full"
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            />
          )}

          {/* Icon with potential notification/badge dot in collapsed mode */}
          <div className="relative flex items-center justify-center shrink-0">
            {isPendingTarget && showPendingSpinner && isCollapsed && !isMobile ? (
              <Loader2 size={20} className="text-blue-400 animate-spin" />
            ) : (
              <Icon
                size={isCollapsed && !isMobile ? 22 : 19}
                strokeWidth={isActive ? 2.5 : 2}
                className={`transition-colors duration-150 ${
                  isActive
                    ? 'text-blue-400'
                    : isLocked
                    ? 'text-slate-400 group-hover:text-slate-300'
                    : 'text-slate-400 group-hover:text-slate-200'
                }`}
              />
            )}
            {/* Lock indicator in collapsed mode */}
            {isCollapsed && !isMobile && isLocked && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-slate-900 dark:ring-slate-950 flex items-center justify-center" />
            )}
            {/* Indicator dot when collapsed and item has a badge */}
            {isCollapsed && !isMobile && !isLocked && item.badge && (
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-blue-500 ring-2 ring-slate-900 dark:ring-slate-950" />
            )}
          </div>

          {/* Label and Badge (Expanded or Mobile mode) */}
          {(!isCollapsed || isMobile) && (
            <div className="flex items-center justify-between flex-1 min-w-0">
              <span className="truncate text-sm font-medium">{item.label}</span>
              {isPendingTarget && showPendingSpinner ? (
                <Loader2 size={14} className="text-blue-400 animate-spin shrink-0 ml-2" />
              ) : isLocked ? (
                <UpgradeBadge variant="lock" />
              ) : item.badge ? (
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0 ml-2 ${
                    item.badge.color ||
                    'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                  }`}
                >
                  {item.badge.text}
                </span>
              ) : null}
            </div>
          )}
        </Link>

        {/* Rich Floating Tooltip in Collapsed Rail Mode */}
        {isCollapsed && !isMobile && isHovered && (
          <NavItemTooltip
            label={item.label}
            sectionTitle={sectionTitle}
            badge={item.badge}
            isLocked={isLocked}
          />
        )}
      </li>
    );
  }
);
SidebarNavItem.displayName = 'SidebarNavItem';

export default function Sidebar({
  isCollapsed = false,
  onToggleCollapse,
  isMobile = false,
  onClose,
}) {
  const location = useLocation();
  const { admin, user, isAdmin, hasPermission, logout } = useAuth();
  const { canAccessRoute } = useSubscription();
  const { pendingPath, showPendingSpinner, beginNavigation } = useNavigationPending();
  const [hoveredItem, setHoveredItem] = useState(null);
  const [badgeReady, setBadgeReady] = useState(false);

  // Defer sidebar badge count slightly so initial cellular bandwidth serves active route first
  useEffect(() => {
    const timer = setTimeout(() => setBadgeReady(true), 1200);
    return () => clearTimeout(timer);
  }, []);

  // Cached Invoice count query for dynamic badge
  const { data: invoiceCount = 0 } = useSWR(
    badgeReady ? 'invoices-count-sidebar' : null,
    async () => {
      try {
        const data = await invoiceService.getInvoices({ limit: 1 });
        return data.total || 0;
      } catch {
        return 0;
      }
    },
    { ttl: 60 * 1000 }
  );

  // Filter accessible navigation categories & items
  const filteredNavigation = useMemo(() => {
    return getFilteredNavigation({
      isAdmin,
      hasPermission,
      canAccessRoute,
      dynamicData: { invoiceCount },
    });
  }, [isAdmin, hasPermission, canAccessRoute, invoiceCount]);

  // User identity details
  const displayName = isAdmin
    ? admin?.firmName || 'Bharat Enterprise'
    : user?.name || 'Employee';
  const displayEmail = isAdmin
    ? admin?.email || 'admin@bharat.com'
    : user?.email || 'employee';
  const userInitial = displayName.charAt(0).toUpperCase() || 'B';

  return (
    <aside
      className={`h-full bg-slate-900 dark:bg-slate-950 border-r border-slate-800/80 flex flex-col transition-all duration-300 select-none no-print ${
        isMobile ? 'w-full' : isCollapsed ? 'w-[68px]' : 'w-64'
      }`}
    >
      {/* ─── Header: Brand & Collapse Toggle ────────────────────────────── */}
      <div
        className={`shrink-0 flex items-center border-b border-slate-800/80 h-16 ${
          isCollapsed && !isMobile
            ? 'justify-center px-2'
            : 'justify-between px-4'
        }`}
      >
        <Link
          to="/dashboard"
          onMouseEnter={() => preloadRoute('/dashboard')}
          onPointerDown={() => preloadRoute('/dashboard')}
          onClick={() => {
            beginNavigation('/dashboard', { immediateSkeleton: isMobile });
            onClose?.();
          }}
          className="flex items-center gap-3 group focus-visible:outline-none"
          title="Bharat Enterprise"
        >
          {/* Logo Badge */}
          <div className="w-9 h-9 rounded-xl bg-blue-600 dark:bg-blue-500/15 dark:border dark:border-blue-500/30 text-white dark:text-blue-400 flex items-center justify-center font-bold text-base shadow-xs shrink-0">
            B
          </div>

          {/* Brand Name (Expanded/Mobile) */}
          {(!isCollapsed || isMobile) && (
            <div className="min-w-0">
              <h1 className="font-bold text-base text-slate-100 tracking-tight leading-none truncate">
                Bharat
              </h1>
              <p className="text-[11px] text-slate-400 font-medium tracking-wide uppercase mt-0.5">
                Enterprise
              </p>
            </div>
          )}
        </Link>

        {/* Mobile Close Button (44x44px touch target) */}
        {isMobile && (
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 active:bg-slate-800/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        )}

        {/* Desktop / Tablet Collapse Toggle Button */}
        {!isMobile && onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className={`p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 active:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              isCollapsed ? 'hidden' : 'block'
            }`}
            title={isCollapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        )}
      </div>

      {/* ─── Expand button for Collapsed Rail Header ─────────────────── */}
      {!isMobile && isCollapsed && onToggleCollapse && (
        <div className="px-2 pt-2 flex justify-center">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="w-full py-1.5 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            title="Expand sidebar (Ctrl+B)"
            aria-label="Expand sidebar"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}

      {/* ─── Navigation Scroll Area ───────────────────────────────────── */}
      <nav data-scroll-container className="flex-1 p-2.5 overflow-y-auto custom-scrollbar space-y-4">
        {filteredNavigation.map((section, sectionIdx) => (
          <div key={section.id} className="space-y-1">
            {/* Section Header */}
            {(!isCollapsed || isMobile) ? (
              <div className="text-[11px] font-semibold text-slate-400/90 tracking-wider uppercase px-3 py-1 mt-1">
                {section.title}
              </div>
            ) : (
              sectionIdx > 0 && <div className="border-t border-slate-800/70 my-2 mx-2" />
            )}

            {/* Section Items */}
            <ul className="space-y-0.5">
              {section.items.map((item) => (
                <SidebarNavItem
                  key={item.id}
                  item={item}
                  sectionTitle={section.title}
                  isCollapsed={isCollapsed}
                  isMobile={isMobile}
                  currentPath={location.pathname}
                  pendingPath={pendingPath}
                  showPendingSpinner={showPendingSpinner}
                  onBeginNavigation={beginNavigation}
                  onClose={isMobile ? onClose : undefined}
                  hoveredItem={hoveredItem}
                  setHoveredItem={setHoveredItem}
                  canAccessRoute={canAccessRoute}
                />
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {/* ─── Fixed Sticky Footer: User & Logout ───────────────────────── */}
      <div className="shrink-0 p-3 border-t border-slate-800/80 bg-slate-950/40">
        {(!isCollapsed || isMobile) ? (
          <div className="space-y-2.5">
            {/* User Profile Card */}
            <div className="flex items-center gap-3 p-2 rounded-xl bg-slate-800/40 border border-slate-700/40">
              <div className="w-9 h-9 rounded-full flex items-center justify-center bg-slate-800 border border-slate-700/60 shrink-0 text-slate-200 font-semibold text-sm shadow-xs">
                {userInitial}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="text-xs font-semibold text-slate-100 truncate">
                    {displayName}
                  </p>
                  {isAdmin && (
                    <span className="text-[9px] px-1.5 py-0.2 bg-teal-500/20 text-teal-300 border border-teal-500/30 rounded font-medium shrink-0">
                      Admin
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 truncate">
                  {displayEmail}
                </p>
              </div>
            </div>

            {/* Appearance Theme Row */}
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-800/30 border border-slate-700/30">
              <span className="text-[11px] font-medium text-slate-400">Theme</span>
              <ThemeToggle />
            </div>

            {/* Logout Button */}
            <button
              type="button"
              onClick={logout}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-red-500/10 text-red-400 hover:bg-red-500/20 hover:text-red-300 border border-red-500/20 hover:border-red-500/30 transition-all text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
            >
              <LogOut size={15} />
              <span>Logout</span>
            </button>
          </div>
        ) : (
          /* Collapsed Rail Footer Mode */
          <div className="flex flex-col items-center gap-2">
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center bg-slate-800 border border-slate-700/60 text-slate-200 font-semibold text-sm cursor-default shadow-xs"
              title={`${displayName} (${displayEmail})`}
            >
              {userInitial}
            </div>

            {/* Theme Toggle in collapsed mode */}
            <ThemeToggle />

            <button
              type="button"
              onClick={logout}
              className="p-2 rounded-xl text-red-400 hover:bg-red-500/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
              title="Logout"
              aria-label="Logout"
            >
              <LogOut size={18} />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
