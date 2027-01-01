import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShoppingBag,
  Plus,
  Calendar,
  Truck,
  Building2,
  Package,
  IndianRupee,
  CreditCard,
  XCircle,
  CheckCircle,
  Trash2,
  Eye,
  Search,
  Filter,
  Download,
  TrendingUp,
  Clock,
  Loader2
} from 'lucide-react';
import purchaseService from '../../services/purchaseService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import ExportModal from '../../components/Common/Modals/ExportModal';
import ConfirmActionModal from '../../components/Common/Modals/ConfirmActionModal';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { 
  invalidateCachePatterns, 
  useDebounce, 
  useFirstVisit, 
  useMediaQuery, 
  useMotionConfig, 
  useSWR,
  useQueryAccumulatedList,
  useListFilterParams
} from '../../hooks';
import RefreshIndicator from '../../components/Common/Feedback/RefreshIndicator';
import { VirtualizedList } from '../../components/Common/VirtualizedList';
import PurchasesPageSkeleton from './PurchasesPageSkeleton';
import { useInfiniteScrollSentinel } from '../../utils/scrollUtils';

// Factory functions for adaptive motion variants
const createPageVariants = (isMobile, shouldStagger) => ({
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: shouldStagger ? 0.1 : 0,
      delayChildren: isMobile ? 0 : 0.1
    }
  }
});

const createCardVariants = (isMobile) => ({
  hidden: { opacity: 0, y: isMobile ? 15 : 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: isMobile
      ? { type: 'tween', duration: 0.25, ease: 'easeOut' }
      : { type: 'spring', stiffness: 300, damping: 24 }
  }
});

const createTableRowVariants = (isMobile, shouldStagger) => ({
  hidden: { opacity: 0, x: -20 },
  visible: (i) => ({
    opacity: 1,
    x: 0,
    transition: {
      delay: shouldStagger ? i * 0.03 : 0,
      type: isMobile ? 'tween' : 'spring',
      duration: isMobile ? 0.2 : undefined,
      stiffness: isMobile ? undefined : 300,
      damping: isMobile ? undefined : 24
    }
  })
});

export default function PurchasesPage() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { params: filterParams, setParam, setParams } = useListFilterParams({
    search: '',
    status: 'all',
    startDate: '',
    endDate: ''
  });
  const urlSearch = filterParams.search;
  const statusFilter = filterParams.status;
  const startDate = filterParams.startDate;
  const endDate = filterParams.endDate;

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState(() => searchParams.get('search') || '');
  const [search] = useDebounce(searchInput, 300);
  const lastSyncedSearchRef = useRef(urlSearch);

  // Sync debounced search to URL
  useEffect(() => {
    setParam('search', search);
    lastSyncedSearchRef.current = search;
  }, [search, setParam]);

  // Sync external URL changes into search input
  useEffect(() => {
    if (urlSearch !== lastSyncedSearchRef.current) {
      lastSyncedSearchRef.current = urlSearch;
      setSearchInput(urlSearch);
    }
  }, [urlSearch]);

  const [mobileFiltersExpanded, setMobileFiltersExpanded] = useState(false);

  // Active filter count (excluding search)
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (statusFilter !== 'all') count++;
    if (startDate) count++;
    if (endDate) count++;
    return count;
  }, [statusFilter, startDate, endDate]);

  const handleResetFilters = () => {
    setParams({ status: '', startDate: '', endDate: '' });
    setMobileFiltersExpanded(false);
  };
  const observer = useRef(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [actionLoading, setActionLoading] = useState({});
  const [pendingAction, setPendingAction] = useState(null); // { type: 'complete'|'cancel'|'delete', purchase }
  const { showToast } = useToast();
  const { hasPermission, isAdmin } = useAuth();
  const navigate = useNavigate();
  const isDesktop = useMediaQuery('(min-width: 768px)');

  // Adaptive motion configuration
  const motionConfig = useMotionConfig();
  const isFirstVisit = useFirstVisit('purchases');
  const pageVariants = useMemo(() => createPageVariants(motionConfig.isMobile, motionConfig.shouldStagger), [motionConfig.isMobile, motionConfig.shouldStagger]);
  const cardVariants = useMemo(() => createCardVariants(motionConfig.isMobile), [motionConfig.isMobile]);
  const tableRowVariants = useMemo(() => createTableRowVariants(motionConfig.isMobile, motionConfig.shouldStagger), [motionConfig.isMobile, motionConfig.shouldStagger]);

  const currentQueryKey = `${urlSearch}-${statusFilter}-${startDate}-${endDate}`;
  const [isFetching, setIsFetching] = useState(false);
  const isFetchingRef = useRef(false);
  const pendingPageRef = useRef(null);

  // State synchronization refs
  const hasMoreRef = useRef(false);
  const isValidatingRef = useRef(false);
  const loadNextPageRef = useRef(null);

  // SWR: Purchase list with server-side filtering and infinite scrolling
  const { data, isLoading, isValidating, error: swrError, mutate } = useSWR(
    `purchases-page-${currentQueryKey}-${page}`,
    async () => {
      const params = {
        page,
        limit: 20
      };

      if (urlSearch) params.search = urlSearch;
      if (statusFilter !== 'all') params.status = statusFilter;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const res = await purchaseService.getPurchases(params);
      return { ...res, _queryKey: currentQueryKey, _page: page };
    },
    { ttl: 5 * 60 * 1000 }
  );

  // SWR: Global purchase stats for cards
  const { data: statsData } = useSWR(
    'purchases-stats',
    () => purchaseService.getPurchaseStats(),
    { ttl: 5 * 60 * 1000 }
  );

  const {
    items: purchases,
    hasCurrentPageData,
  } = useQueryAccumulatedList({
    queryKey: currentQueryKey,
    page,
    data,
    itemsKey: 'purchases',
  });
  const currentPageData = hasCurrentPageData ? data : null;
  const totalMatched = currentPageData?.total || 0;
  const hasMore = currentPageData?.pages ? page < currentPageData.pages : false;

  // Keep synchronization refs up-to-date
  hasMoreRef.current = hasMore;
  isValidatingRef.current = isValidating;

  // Reset pagination and advance active query key when filters change
  useEffect(() => {
    setPage(1);
    pendingPageRef.current = null;
    isFetchingRef.current = false;
    setIsFetching(false);
  }, [currentQueryKey]);

  // Release the pagination lock only after the current query's page completes.
  useEffect(() => {
    if (!currentPageData) return;
    if (pendingPageRef.current !== null && currentPageData._page === pendingPageRef.current) {
      isFetchingRef.current = false;
      setIsFetching(false);
      pendingPageRef.current = null;
    }
  }, [currentPageData]);

  // Failure Path: Release lock on request error so infinite scroll is not permanently disabled
  useEffect(() => {
    if (swrError && pendingPageRef.current !== null) {
      isFetchingRef.current = false;
      setIsFetching(false);
      pendingPageRef.current = null;
    }
  }, [swrError]);

  // Dedicated load trigger function controlling pagination and synchronous request lock
  const loadNextPage = useCallback(() => {
    if (isFetchingRef.current || isValidatingRef.current || !hasMoreRef.current) return;
    isFetchingRef.current = true;
    setIsFetching(true);
    pendingPageRef.current = page + 1;
    setPage(p => p + 1);
  }, [page]);
  loadNextPageRef.current = loadNextPage;

  // Level-triggered reactive infinite scroll sentinel
  const { sentinelRef } = useInfiniteScrollSentinel({
    hasMore,
    isFetching,
    isValidating,
    onLoadMore: loadNextPage,
    resetKey: currentQueryKey
  });

  const stats = {
    total: statsData?.stats?.totalPurchases ?? purchases.length,
    today: statsData?.stats?.todayPurchases ?? 0,
    thisMonth: statsData?.stats?.thisMonthPurchases ?? 0,
    totalSpend: statsData?.stats?.totalSpend ?? 0,
    totalDebitNotes: statsData?.stats?.totalDebitNotes ?? 0,
    netSpend: statsData?.stats?.netSpend ?? statsData?.stats?.totalSpend ?? 0
  };

  const statusConfig = {
    COMPLETED: { icon: CheckCircle, class: 'badge-success', color: 'text-emerald-400', bg: 'bg-emerald-500/20' },
    DRAFT: { icon: ShoppingBag, class: 'badge-info', color: 'text-blue-400', bg: 'bg-blue-500/20' },
    CANCELLED: { icon: XCircle, class: 'badge-danger', color: 'text-rose-400', bg: 'bg-rose-500/20' }
  };

  const paymentConfig = {
    Cash: { icon: IndianRupee, class: 'badge-success' },
    Credit: { icon: CreditCard, class: 'badge-info' },
    'Bank Transfer': { icon: CreditCard, class: 'badge-purple' },
    UPI: { icon: CreditCard, class: 'badge-teal' },
    Cheque: { icon: CreditCard, class: 'badge-amber' }
  };

  const executeConfirmedAction = async () => {
    if (!pendingAction?.purchase?._id) return;
    const { type, purchase } = pendingAction;
    const purchaseId = purchase._id;
    setActionLoading(prev => ({ ...prev, [purchaseId]: true }));
    try {
      if (type === 'complete') {
        await purchaseService.completePurchase(purchaseId);
        showToast('Purchase completed successfully. Inventory updated.', 'success');
        invalidateCachePatterns(['purchases', 'products', 'batches', 'suppliers'], {
          excludeKeys: [`purchases-page-${currentQueryKey}-${page}`]
        });
      } else if (type === 'cancel') {
        await purchaseService.cancelPurchase(purchaseId);
        showToast('Purchase cancelled successfully. Inventory reversed.', 'success');
        invalidateCachePatterns(['purchases', 'products', 'batches', 'suppliers'], {
          excludeKeys: [`purchases-page-${currentQueryKey}-${page}`]
        });
      } else if (type === 'delete') {
        await purchaseService.deletePurchase(purchaseId);
        showToast('Purchase deleted successfully', 'success');
        invalidateCachePatterns(['purchases'], {
          excludeKeys: [`purchases-page-${currentQueryKey}-${page}`]
        });
      }
      setPendingAction(null);
      mutate();
    } catch (error) {
      showToast(error.response?.data?.message || `Error performing purchase ${type}`, 'error');
    } finally {
      setActionLoading(prev => ({ ...prev, [purchaseId]: false }));
    }
  };

  const handleExport = async ({ format, dateRange }) => {
    if (isExporting) return;
    setIsExporting(true);

    try {
      const params = { format };
      if (dateRange?.startDate) params.startDate = dateRange.startDate;
      if (dateRange?.endDate) params.endDate = dateRange.endDate;
      if (statusFilter !== 'all') params.status = statusFilter;

      const blob = await purchaseService.exportPurchases(params);
      if (!(blob instanceof Blob)) {
        throw new Error('Invalid export file received');
      }

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;

      const extensionMap = { excel: 'xlsx', pdf: 'pdf', csv: 'csv' };
      const extension = blob.type?.includes('text/csv')
        ? 'csv'
        : blob.type?.includes('application/pdf')
        ? 'pdf'
        : extensionMap[format] || 'xlsx';

      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      link.download = `purchases_export_${y}-${m}-${d}.${extension}`;

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      setShowExportModal(false);
      showToast(`Successfully exported purchases as ${format.toUpperCase()}`, 'success');
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Failed to export purchases', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const showSkeleton = isLoading && purchases.length === 0 && page === 1;

  if (showSkeleton) {
    return <PurchasesPageSkeleton />;
  }

  return (
    <motion.div
      variants={pageVariants}
      initial={isFirstVisit ? "hidden" : false}
      animate="visible"
      className="p-3 sm:p-6 max-w-7xl mx-auto space-y-6 sm:space-y-8"
    >
      {/* Stats Cards - compact 2x2 grid on mobile */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {[
          {
            label: 'Total Purchases',
            value: stats.total,
            icon: ShoppingBag,
            color: 'from-blue-500 to-blue-600',
            iconColor: 'text-blue-400',
            bgColor: 'bg-blue-500/20'
          },
          {
            label: "Today's Purchases",
            value: stats.today,
            icon: Clock,
            color: 'from-emerald-500 to-emerald-600',
            iconColor: 'text-emerald-400',
            bgColor: 'bg-emerald-500/20'
          },
          {
            label: 'This Month',
            value: stats.thisMonth,
            icon: TrendingUp,
            color: 'from-purple-500 to-purple-600',
            iconColor: 'text-purple-400',
            bgColor: 'bg-purple-500/20'
          },
          {
            label: 'Total Spend',
            value: formatCurrency(stats.totalSpend),
            subLabel: stats.totalDebitNotes > 0
              ? `Net: ${formatCurrency(stats.netSpend)} (DN: -${formatCurrency(stats.totalDebitNotes)})`
              : null,
            icon: IndianRupee,
            color: 'from-teal-500 to-teal-600',
            iconColor: 'text-teal-400',
            bgColor: 'bg-teal-500/20'
          }
        ].map((stat) => (
          <div
            key={stat.label}
            className="glass-card p-3 sm:p-5 lg:p-6"
          >
            <div className="flex items-center justify-between">
              <div className="min-w-0 pr-1">
                <p className="text-[11px] sm:text-xs lg:text-sm text-slate-400 mb-0.5 sm:mb-1 truncate">{stat.label}</p>
                <p className="text-base sm:text-2xl font-bold font-mono text-slate-100 truncate">
                  {stat.value}
                </p>
                {stat.subLabel && (
                  <p className="text-[10px] sm:text-xs font-mono text-amber-400 mt-0.5 truncate" title={stat.subLabel}>
                    {stat.subLabel}
                  </p>
                )}
              </div>
              <div className="p-1.5 sm:p-2.5 rounded-lg bg-slate-800 text-slate-400 group-hover:text-slate-200 border border-slate-700/60 transition-colors shrink-0">
                <stat.icon className={`w-4 h-4 sm:w-5 sm:h-5 ${stat.iconColor}`} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Header with Filters */}
      <div className="glass-card p-3.5 sm:p-6 relative z-10">
        <div className="flex flex-row justify-between items-center mb-3 sm:mb-6 gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 pr-1">
            <div className="p-2 sm:p-2.5 bg-slate-800 border border-slate-700/60 rounded-lg text-blue-400 shrink-0">
              <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h2 className="text-base sm:text-xl font-semibold text-slate-100 truncate">All Purchases</h2>
                <RefreshIndicator isRefreshing={isValidating} size="sm" />
              </div>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5 truncate">
                Showing {purchases.length} of {totalMatched || purchases.length}
              </p>
            </div>
          </div>

          <Link 
            to="/purchases/new" 
            className="btn btn-primary !px-2.5 !py-2 sm:!px-4 sm:!py-2.5 text-xs sm:text-sm flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">New Purchase</span>
            <span className="sm:hidden">New</span>
          </Link>
        </div>

        {/* Mobile Single Action Row (< sm) */}
        <div className="flex items-center gap-2 sm:hidden">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search purchases..."
              className="input pl-9 w-full text-xs py-2"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-100"
              >
                <XCircle className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileFiltersExpanded((prev) => !prev)}
            aria-expanded={mobileFiltersExpanded}
            className={`p-2.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors shrink-0 ${
              mobileFiltersExpanded || activeFiltersCount > 0
                ? 'bg-blue-600 text-white border-blue-500 shadow-xs'
                : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300 border-slate-700/80'
            }`}
            title="Filter purchases"
            aria-label="Filter purchases"
          >
            <Filter className="w-4 h-4 pointer-events-none" />
            {activeFiltersCount > 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 pointer-events-none" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="p-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl shadow-xs border-0 active:scale-95 transition-all"
            title="Export Purchases"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>

        {/* Collapsible Mobile Drawer (< sm) */}
        <div className={`sm:hidden collapsible-drawer ${mobileFiltersExpanded ? 'expanded' : ''}`}>
          <div className="collapsible-drawer-inner">
            <div className="pt-3 mt-3 space-y-2.5 border-t border-slate-800">
              <div className="grid grid-cols-1 gap-2">
                <div className="relative">
                  <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  <select
                    value={statusFilter}
                    onChange={(e) => setParam('status', e.target.value === 'all' ? '' : e.target.value)}
                    className="select pl-9 w-full text-xs py-2"
                  >
                    <option value="all">All Status</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="DRAFT">Draft</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="relative">
                    <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setParam('startDate', e.target.value)}
                      className="input pl-8 w-full text-xs py-1.5"
                    />
                  </div>
                  <div className="relative">
                    <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setParam('endDate', e.target.value)}
                      className="input pl-8 w-full text-xs py-1.5"
                    />
                  </div>
                </div>

                {activeFiltersCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="text-xs text-rose-400 hover:text-rose-300 font-medium py-1 text-center"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Desktop Search and Filters (>= sm) */}
        <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4 mt-6">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search purchase #, supplier, bill..."
              className="input pl-10 w-full"
            />
            <AnimatePresence>
              {searchInput && (
                <motion.button
                  initial={{ opacity: 0, scale: 0 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0 }}
                  onClick={() => {
                    setSearchInput('');
                    lastSyncedSearchRef.current = '';
                    setParam('search', '');
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-100"
                  whileHover={{ rotate: 90 }}
                >
                  <XCircle className="w-4 h-4" />
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          {/* Status Filter */}
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
            <select
              value={statusFilter}
              onChange={(e) => setParam('status', e.target.value === 'all' ? '' : e.target.value)}
              className="select pl-10 w-full"
            >
              <option value="all">All Status</option>
              <option value="COMPLETED">Completed</option>
              <option value="DRAFT">Draft</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>

          {/* Date From */}
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setParam('startDate', e.target.value)}
              className="input pl-10 w-full"
            />
          </div>

          {/* Date To */}
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setParam('endDate', e.target.value)}
              className="input pl-10 w-full"
            />
          </div>

          {/* Export Button */}
          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="btn bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center justify-center gap-2 px-6 py-3 shadow-xs border-0 active:scale-[0.98] transition-all"
          >
            <Download className="w-5 h-5" />
            Export
          </button>
        </div>
      </div>

      {/* Purchases Table / Cards */}
      <AnimatePresence mode="wait">
        {showSkeleton ? (
          <div key="skeleton" className="glass-card p-12 text-center text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-500 mb-3" />
            <p>Loading purchases...</p>
          </div>
        ) : purchases.length === 0 ? (
          <div key={`empty-${statusFilter}`} className="glass-card p-12 text-center">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-slate-800 mb-6">
              <ShoppingBag className="w-10 h-10 text-slate-400" />
            </div>
            <p className="text-slate-400 mb-6 text-lg">
              {search || searchInput || startDate || endDate
                ? 'No purchases found matching your search'
                : statusFilter !== 'all'
                  ? `No ${statusFilter} purchases found`
                  : 'No purchases found. Create your first purchase entry!'}
            </p>
            {!search && !searchInput && !startDate && !endDate && (
              <div>
                <Link to="/purchases/new" className="btn btn-primary inline-flex items-center gap-2">
                  <Plus className="w-5 h-5" />
                  New Purchase
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Desktop Table View */}
            {isDesktop ? (
              <div className="glass-card w-full overflow-x-auto overflow-y-hidden" data-horizontal-table-scroll="true">
                <div className="min-w-[800px]">
                  {/* Header Row */}
                  <div className="grid grid-cols-[130px_120px_minmax(200px,1.5fr)_90px_130px_120px_120px_140px] items-center px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-700/50 bg-slate-800/50">
                  <div>Purchase #</div>
                  <div>Date</div>
                  <div>Supplier</div>
                  <div>Items</div>
                  <div>Amount</div>
                  <div>Payment</div>
                  <div>Status</div>
                  <div className="text-right">Actions</div>
                </div>

                {/* Data Rows */}
                <div>
                  <VirtualizedList
                    items={purchases}
                    estimateSize={() => 57}
                    getKey={(purchase) => purchase._id}
                    className="min-h-[57px]"
                    itemClassName="border-b border-slate-700/50"
                    renderItem={(purchase) => {
                      const StatusIcon = statusConfig[purchase.status]?.icon || ShoppingBag;
                      const PaymentIcon = paymentConfig[purchase.paymentType]?.icon || CreditCard;
                      const isCancelled = purchase.status === 'CANCELLED';

                      return (
                        <div 
                          className={`grid grid-cols-[130px_120px_minmax(200px,1.5fr)_90px_130px_120px_120px_140px] items-center px-4 py-3 text-sm transition-colors ${
                            isCancelled ? 'bg-rose-500/10 hover:bg-rose-500/20' : 'hover:bg-slate-700/50'
                          }`}
                        >
                          <Link
                            to={`/purchases/${purchase._id}`}
                            state={{ from: location.pathname + location.search }}
                            className={`font-mono font-medium hover:underline ${isCancelled ? 'text-rose-400' : 'text-blue-400 hover:text-blue-300'}`}
                          >
                            <div className="flex items-center gap-2">
                              <ShoppingBag className={`w-4 h-4 ${isCancelled ? 'text-rose-400' : 'text-blue-400'}`} />
                              {purchase.purchaseNumber}
                            </div>
                          </Link>

                          <div className={isCancelled ? 'text-rose-400' : 'text-slate-300'}>
                            <div className="flex items-center gap-2">
                              <Calendar className={`w-4 h-4 ${isCancelled ? 'text-rose-400' : 'text-slate-500'}`} />
                              {formatDate(purchase.purchaseDate)}
                            </div>
                          </div>

                          <div>
                            <div className="flex items-center gap-2">
                              <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-semibold border ${
                                isCancelled ? 'bg-rose-500/10 text-rose-400 border-rose-500/20' : 'bg-slate-800 text-slate-200 border-slate-700/60 group-hover:text-blue-400 group-hover:border-blue-500/30'
                              } transition-colors shrink-0`}>
                                {purchase.supplierId?.name ? purchase.supplierId.name.charAt(0).toUpperCase() : 'S'}
                              </div>
                              <div className="min-w-0">
                                <p className={`font-medium truncate ${isCancelled ? 'text-rose-400' : 'text-slate-100'}`}>
                                  {purchase.supplierId?.name || 'Unknown Supplier'}
                                </p>
                                <p className={`text-xs flex items-center gap-1 ${isCancelled ? 'text-rose-400 opacity-80' : 'text-slate-400'}`}>
                                  {purchase.supplierId?.gstin || purchase.supplierId?.phone || purchase.supplierInvoiceNumber || ''}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className={isCancelled ? 'text-rose-400' : 'text-slate-300'}>
                            <div className="flex items-center gap-2">
                              <Package className={`w-4 h-4 ${isCancelled ? 'text-rose-400' : 'text-slate-500'}`} />
                              {purchase.items?.length || 0} items
                            </div>
                          </div>

                          <div className={`font-medium font-mono ${isCancelled ? 'text-rose-400 font-bold' : 'text-emerald-400'}`}>
                            <div>{formatCurrency(purchase.totals?.grandTotal || 0)}</div>
                            {(Number(purchase.debitNoteTotal) || 0) > 0 && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/25">
                                DN: -{formatCurrency(purchase.debitNoteTotal)}
                              </span>
                            )}
                          </div>

                          <div>
                            <span className={`badge ${paymentConfig[purchase.paymentType]?.class || 'badge-info'} inline-flex items-center gap-1.5`}>
                              <PaymentIcon className="w-3 h-3" />
                              {purchase.paymentType || 'Credit'}
                            </span>
                          </div>

                          <div>
                            <span className={`badge ${statusConfig[purchase.status]?.class || 'badge-info'} inline-flex items-center gap-1.5`}>
                              <StatusIcon className="w-3 h-3" />
                              {purchase.status}
                            </span>
                          </div>

                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => navigate(`/purchases/${purchase._id}`, { state: { from: location.pathname + location.search } })}
                              className="btn btn-secondary py-1 px-2 text-xs inline-flex items-center gap-1 group"
                              title="View details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              View
                            </button>

                            {purchase.status === 'DRAFT' && (
                              <>
                                {(isAdmin || hasPermission('purchases', 'edit')) && (
                                  <button
                                    type="button"
                                    onClick={() => setPendingAction({ type: 'complete', purchase })}
                                    disabled={actionLoading[purchase._id]}
                                    className="p-1.5 text-emerald-400 hover:bg-emerald-500/10 rounded-lg transition-colors"
                                    title="Complete & receive stock"
                                    aria-label="Complete purchase"
                                  >
                                    <CheckCircle className="w-4 h-4" />
                                  </button>
                                )}
                                {(isAdmin || hasPermission('purchases', 'edit')) && (
                                  <button
                                    type="button"
                                    onClick={() => setPendingAction({ type: 'delete', purchase })}
                                    disabled={actionLoading[purchase._id]}
                                    className="p-1.5 text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                                    title="Delete draft"
                                    aria-label="Delete draft purchase"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </>
                            )}

                            {purchase.status === 'COMPLETED' && (isAdmin || hasPermission('purchases', 'cancel')) && (
                              <button
                                type="button"
                                onClick={() => setPendingAction({ type: 'cancel', purchase })}
                                disabled={actionLoading[purchase._id] || (Number(purchase.activeDebitNoteCount) || 0) > 0}
                                className="p-1.5 text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                title={(Number(purchase.activeDebitNoteCount) || 0) > 0 ? 'Cancel active Debit Notes first' : 'Cancel purchase & reverse stock'}
                                aria-label="Cancel purchase"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    }}
                  />
                </div>
              </div>
            </div>
            ) : (
              /* Mobile Card View */
              <VirtualizedList
                items={purchases}
                estimateSize={() => 220}
                getKey={(purchase) => purchase._id}
                gap={16}
                className="min-h-[220px]"
                renderItem={(purchase) => {
                  const StatusIcon = statusConfig[purchase.status]?.icon || ShoppingBag;
                  const PaymentIcon = paymentConfig[purchase.paymentType]?.icon || CreditCard;
                  const isCancelled = purchase.status === 'CANCELLED';

                  return (
                    <div className={`glass-card p-4 flex flex-col gap-4 relative overflow-hidden transition-colors ${
                      isCancelled ? 'bg-rose-500/10 border-rose-500/20' : ''
                    }`}>
                      {/* Header */}
                      <Link
                        to={`/purchases/${purchase._id}`}
                        state={{ from: location.pathname + location.search }}
                        className="flex justify-between items-start gap-3 rounded-lg -m-1 p-1 hover:bg-slate-700/30 transition-colors"
                      >
                        <div className="flex gap-3 flex-1">
                          <div className={`p-2.5 rounded-xl shrink-0 h-fit ${isCancelled ? 'bg-rose-500/20' : 'bg-blue-500/20'}`}>
                            <ShoppingBag className={`w-5 h-5 ${isCancelled ? 'text-rose-400' : 'text-blue-400'}`} />
                          </div>
                          <div className="min-w-0">
                            <h3 className={`font-mono font-semibold text-base mb-1 ${isCancelled ? 'text-rose-400' : 'text-slate-100'}`}>
                              {purchase.purchaseNumber}
                            </h3>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                              <span className="flex items-center gap-1 font-mono">
                                <Calendar className="w-3.5 h-3.5" />
                                {formatDate(purchase.purchaseDate)}
                              </span>
                              <span>•</span>
                              <span className="flex items-center gap-1">
                                <Package className="w-3.5 h-3.5" />
                                {purchase.items?.length || 0} items
                              </span>
                            </div>
                          </div>
                        </div>
                        <span className={`badge ${statusConfig[purchase.status]?.class || 'badge-info'} shrink-0 text-xs`}>
                          <StatusIcon className="w-3 h-3 mr-1" />
                          {purchase.status}
                        </span>
                      </Link>

                      {/* Supplier & Amount */}
                      <div className="flex justify-between items-center py-2 border-y border-slate-700/50 text-sm">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <Truck className="w-4 h-4 text-slate-400 shrink-0" />
                          <span className="text-slate-200 font-medium truncate">
                            {purchase.supplierId?.name || 'Unknown Supplier'}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-bold font-mono text-emerald-400 text-base">
                            {formatCurrency(purchase.totals?.grandTotal || 0)}
                          </div>
                          {(Number(purchase.debitNoteTotal) || 0) > 0 && (
                            <div className="text-[11px] font-mono font-semibold text-amber-400">
                              DN: -{formatCurrency(purchase.debitNoteTotal)}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className={`badge ${paymentConfig[purchase.paymentType]?.class || 'badge-info'} text-xs`}>
                          <PaymentIcon className="w-3 h-3 mr-1" />
                          {purchase.paymentType || 'Credit'}
                        </span>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => navigate(`/purchases/${purchase._id}`, { state: { from: location.pathname + location.search } })}
                            className="btn btn-secondary py-1.5 px-3 text-xs flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View
                          </button>

                          {purchase.status === 'DRAFT' && (isAdmin || hasPermission('purchases', 'edit')) && (
                            <button
                              type="button"
                              onClick={() => setPendingAction({ type: 'complete', purchase })}
                              disabled={actionLoading[purchase._id]}
                              className="btn btn-primary py-1.5 px-3 text-xs flex items-center gap-1"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                              Complete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
            )}

            {/* Persistent Sentinel Container (stays mounted in DOM; visibility toggles smoothly) */}
            <div
              ref={sentinelRef}
              className={`w-full flex items-center justify-center p-4 min-h-[48px] my-2 transition-all ${
                !hasMore ? 'hidden pointer-events-none' : ''
              }`}
            >
              {isFetching || (isValidating && page > 1) ? (
                <div className="flex items-center gap-2 text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
                  <span className="text-sm font-medium">Loading more purchases...</span>
                </div>
              ) : (
                <div className="h-6 w-full opacity-0 pointer-events-none" aria-hidden="true" />
              )}
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Export Modal (inherits active page date filters) */}
      <ExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        onExport={handleExport}
        entityType="purchases"
        isExporting={isExporting}
        showDateRange={true}
        defaultPreset={startDate || endDate ? undefined : 'all'}
        initialDateRange={
          startDate || endDate ? { startDate, endDate, preset: 'custom' } : undefined
        }
      />

      {/* Confirmation Modal replacing native window.confirm() */}
      <ConfirmActionModal
        isOpen={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        onConfirm={executeConfirmedAction}
        title={
          pendingAction?.type === 'complete'
            ? 'Complete Purchase & Receive Stock'
            : pendingAction?.type === 'cancel'
            ? 'Cancel Completed Purchase'
            : 'Delete Draft Purchase'
        }
        message={
          pendingAction?.type === 'complete'
            ? `Completing ${pendingAction?.purchase?.purchaseNumber || ''} will permanently receive stock into inventory. Continue?`
            : pendingAction?.type === 'cancel'
            ? `Cancelling ${pendingAction?.purchase?.purchaseNumber || ''} will reverse the inventory received from it. Continue?`
            : `Are you sure you want to delete draft ${pendingAction?.purchase?.purchaseNumber || ''}?`
        }
        confirmText={
          pendingAction?.type === 'complete'
            ? 'Complete & Receive'
            : pendingAction?.type === 'cancel'
            ? 'Cancel Purchase'
            : 'Delete Draft'
        }
        variant={pendingAction?.type === 'complete' ? 'primary' : 'danger'}
        isBusy={Boolean(pendingAction?.purchase?._id && actionLoading[pendingAction.purchase._id])}
      />
    </motion.div>
  );
}
