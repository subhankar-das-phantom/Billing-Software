import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  RotateCcw,
  Plus,
  Calendar,
  IndianRupee,
  XCircle,
  CheckCircle,
  Eye,
  Search,
  Filter,
  Download,
  Clock,
  Loader2,
  X,
  ArrowLeft,
  ShoppingBag,
  FileText
} from 'lucide-react';
import debitNoteService from '../../services/debitNoteService';
import purchaseService from '../../services/purchaseService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import ExportModal from '../../components/Common/Modals/ExportModal';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import {
  useDebounce,
  useMediaQuery,
  useSWR,
  useQueryAccumulatedList,
  useListFilterParams
} from '../../hooks';
import RefreshIndicator from '../../components/Common/Feedback/RefreshIndicator';
import { VirtualizedList } from '../../components/Common/VirtualizedList';
import DebitNotesPageSkeleton from './DebitNotesPageSkeleton';
import { useInfiniteScrollSentinel } from '../../utils/scrollUtils';

const REASON_LABELS = {
  DAMAGED: 'Damaged',
  EXPIRED: 'Expired',
  WRONG_ITEM: 'Wrong Item',
  EXCESS_STOCK: 'Excess Stock',
  QUALITY_ISSUE: 'Quality Issue',
  SHORT_SUPPLY: 'Short Supply',
  OTHER: 'Other'
};

function PurchasePickerModal({ isOpen, onClose, onSelectPurchase, isDesktop }) {
  const [query, setQuery] = useState('');
  const [debouncedQuery] = useDebounce(query, 300);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const reqIdRef = useRef(0);

  // Reset search state cleanly every time modal opens
  useEffect(() => {
    if (isOpen) {
      setQuery('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    const reqId = ++reqIdRef.current;
    setLoading(true);

    (async () => {
      try {
        const res = await purchaseService.getPurchases(
          { status: 'COMPLETED', search: debouncedQuery || undefined, page: 1, limit: 25 },
          { signal: controller.signal }
        );
        if (reqIdRef.current !== reqId) return;
        setResults(res.purchases || []);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        if (reqIdRef.current !== reqId) return;
        setResults([]);
      } finally {
        if (reqIdRef.current === reqId) setLoading(false);
      }
    })();

    return () => controller.abort();
  }, [isOpen, debouncedQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/75 flex items-end sm:items-center justify-center sm:p-4 no-print"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Select Completed Purchase for Debit Note"
        >
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-2xl bg-slate-900 border border-slate-700/80 rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[88vh] flex flex-col overflow-hidden"
          >
            {/* Sticky Mobile-Safe Header */}
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 py-3.5 bg-slate-950/90 border-b border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 -ml-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 min-h-[44px] min-w-[44px] flex items-center justify-center sm:hidden"
                  aria-label="Close"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-100 truncate">
                    Select Completed Purchase
                  </h3>
                  <p className="text-xs text-slate-400 truncate">
                    Choose the purchase order to create a Purchase Return Debit Note against
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="hidden sm:flex p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
                aria-label="Close dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Debounced Search */}
            <div className="p-3.5 border-b border-slate-800 bg-slate-900/60">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by purchase #, supplier name, GSTIN, or supplier bill #..."
                  className="input pl-9 pr-9 w-full text-sm"
                  autoFocus={isDesktop}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-100"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Purchase Results */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
              {loading ? (
                <div className="py-12 text-center text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin text-amber-400 mx-auto mb-2" />
                  <p className="text-xs">Loading completed purchases...</p>
                </div>
              ) : results.length === 0 ? (
                <div className="py-12 text-center text-slate-400 space-y-2">
                  <ShoppingBag className="w-10 h-10 text-slate-600 mx-auto" />
                  <p className="text-sm font-medium text-slate-300">No completed purchases found</p>
                  <p className="text-xs text-slate-500">
                    Only COMPLETED purchases are eligible for Purchase Return Debit Notes.
                  </p>
                </div>
              ) : (
                <>
                  {results.map((p) => {
                    const grandTotal = Number(p.totals?.grandTotal) || 0;
                    const returnedTotal = Number(p.debitNoteTotal) || 0;
                    const isLikelyFullyReturned = grandTotal > 0 && returnedTotal >= grandTotal - 0.01;
                    return (
                      <button
                        key={p._id}
                        type="button"
                        onClick={() => onSelectPurchase(p._id)}
                        className="w-full text-left p-3.5 rounded-xl bg-slate-800/50 hover:bg-slate-800 border border-slate-700/60 hover:border-amber-500/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-h-[44px]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-sm text-blue-400">
                              {p.purchaseNumber}
                            </span>
                            <span className="text-xs text-slate-500">·</span>
                            <span className="text-xs text-slate-400">{formatDate(p.purchaseDate)}</span>
                            {p.supplierInvoiceNumber && (
                              <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                                Bill: {p.supplierInvoiceNumber}
                              </span>
                            )}
                            {isLikelyFullyReturned && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-700/80 text-slate-300">
                                Fully Returned
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-medium text-slate-100 truncate mt-0.5">
                            {p.supplierId?.name || p.supplierName || 'Unknown Supplier'}
                          </p>
                        </div>
                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <div className="sm:text-right">
                            <p className="font-mono font-bold text-sm text-emerald-400">
                              {formatCurrency(grandTotal)}
                            </p>
                            {returnedTotal > 0 && (
                              <p className="text-[11px] font-mono text-amber-400">
                                Returned: -{formatCurrency(returnedTotal)}
                              </p>
                            )}
                          </div>
                          <span className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            Select
                          </span>
                        </div>
                      </button>
                    );
                  })}
                  {results.length === 25 && (
                    <p className="text-[11px] text-slate-400 text-center pt-2">
                      Showing latest 25 completed purchases — search above to find older orders.
                    </p>
                  )}
                </>
              )}
            </div>

            {/* Sticky Mobile Dismiss Footer */}
            <div className="sticky bottom-0 p-3 bg-slate-950/90 border-t border-slate-800 sm:hidden">
              <button
                type="button"
                onClick={onClose}
                className="btn btn-secondary w-full min-h-[44px] text-sm"
              >
                Cancel
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export default function DebitNotesPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();
  const { hasPermission, isAdmin } = useAuth();
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const isAdminUser = typeof isAdmin === 'function' ? isAdmin() : Boolean(isAdmin);
  const canCreate = isAdminUser || hasPermission('debitNotes', 'create');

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
  const [debouncedSearch] = useDebounce(searchInput, 300);
  const lastSyncedSearchRef = useRef(urlSearch);
  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    if (debouncedSearch === urlSearch) return;
    setParam('search', debouncedSearch);
    lastSyncedSearchRef.current = debouncedSearch;
  }, [debouncedSearch, urlSearch, setParam]);

  useEffect(() => {
    if (urlSearch !== lastSyncedSearchRef.current) {
      lastSyncedSearchRef.current = urlSearch;
      setSearchInput(urlSearch);
    }
  }, [urlSearch]);

  const [mobileFiltersExpanded, setMobileFiltersExpanded] = useState(false);
  const [showPurchasePicker, setShowPurchasePicker] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Support /debit-notes?create=1 deep-link from Quick Actions
  useEffect(() => {
    if (searchParams.get('create') === '1' && canCreate) {
      setShowPurchasePicker(true);
      const next = new URLSearchParams(searchParams);
      next.delete('create');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, canCreate, setSearchParams]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (statusFilter !== 'all') count++;
    if (startDate) count++;
    if (endDate) count++;
    return count;
  }, [statusFilter, startDate, endDate]);

  const handleResetFilters = () => {
    setSearchInput('');
    lastSyncedSearchRef.current = '';
    setParams({ search: '', status: '', startDate: '', endDate: '' });
    setMobileFiltersExpanded(false);
  };

  const handleSearchAllDates = () => {
    setParams({ startDate: '', endDate: '' });
  };

  const currentQueryKey = `${urlSearch}-${statusFilter}-${startDate}-${endDate}`;
  const [isFetching, setIsFetching] = useState(false);
  const isFetchingRef = useRef(false);
  const pendingPageRef = useRef(null);
  const hasMoreRef = useRef(false);
  const isValidatingRef = useRef(false);

  const { data, isLoading, isValidating, error: swrError } = useSWR(
    `debit-notes-page-${currentQueryKey}-${page}`,
    async () => {
      const params = { page, limit: 20 };
      if (urlSearch) params.search = urlSearch;
      if (statusFilter !== 'all') params.status = statusFilter;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      const res = await debitNoteService.getDebitNotes(params);
      return { ...res, _queryKey: currentQueryKey, _page: page };
    },
    { ttl: 30 * 1000 }
  );

  const { data: statsData } = useSWR(
    'debit-notes-stats',
    () => debitNoteService.getDebitNoteStats(),
    { ttl: 60 * 1000 }
  );

  if (data || statsData) {
    hasLoadedOnceRef.current = true;
  }

  const { items: debitNotes, hasCurrentPageData } = useQueryAccumulatedList({
    queryKey: currentQueryKey,
    page,
    data,
    itemsKey: 'debitNotes'
  });

  const currentPageData = hasCurrentPageData ? data : null;
  const totalMatched = currentPageData?.total || 0;
  const hasMore = currentPageData?.pages ? page < currentPageData.pages : false;

  hasMoreRef.current = hasMore;
  isValidatingRef.current = isValidating;

  useEffect(() => {
    setPage(1);
    pendingPageRef.current = null;
    isFetchingRef.current = false;
    setIsFetching(false);
  }, [currentQueryKey]);

  useEffect(() => {
    if (!currentPageData) return;
    if (pendingPageRef.current !== null && currentPageData._page === pendingPageRef.current) {
      isFetchingRef.current = false;
      setIsFetching(false);
      pendingPageRef.current = null;
    }
  }, [currentPageData]);

  useEffect(() => {
    if (swrError && pendingPageRef.current !== null) {
      isFetchingRef.current = false;
      setIsFetching(false);
      pendingPageRef.current = null;
    }
  }, [swrError]);

  const loadNextPage = useCallback(() => {
    if (isFetchingRef.current || isValidatingRef.current || !hasMoreRef.current) return;
    isFetchingRef.current = true;
    setIsFetching(true);
    pendingPageRef.current = page + 1;
    setPage((p) => p + 1);
  }, [page]);

  const { sentinelRef } = useInfiniteScrollSentinel({
    hasMore,
    isFetching,
    isValidating,
    onLoadMore: loadNextPage,
    resetKey: currentQueryKey
  });

  const stats = useMemo(
    () => ({
      issuedCount: statsData?.stats?.issuedCount ?? 0,
      thisMonthCount: statsData?.stats?.thisMonthCount ?? 0,
      totalReturnedValue: statsData?.stats?.totalReturnedValue ?? 0,
      cancelledCount: statsData?.stats?.cancelledCount ?? 0,
      pendingCnCount: statsData?.stats?.pendingCnCount ?? 0,
      disputedCount: statsData?.stats?.disputedCount ?? 0
    }),
    [statsData]
  );

  const handleExport = async ({ format, dateRange }) => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const params = { format };
      if (dateRange?.startDate) params.startDate = dateRange.startDate;
      if (dateRange?.endDate) params.endDate = dateRange.endDate;
      if (statusFilter !== 'all') params.status = statusFilter;
      if (urlSearch) params.search = urlSearch;

      const blob = await debitNoteService.exportDebitNotes(params);
      if (!(blob instanceof Blob)) {
        throw new Error('Invalid export file received');
      }

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const extMap = { excel: 'xlsx', pdf: 'pdf', csv: 'csv' };
      const ext = blob.type?.includes('text/csv')
        ? 'csv'
        : blob.type?.includes('application/pdf')
        ? 'pdf'
        : extMap[format] || 'xlsx';
      const todayYMD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
      link.download = `debit_notes_register_${todayYMD}.${ext}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      setShowExportModal(false);
      showToast(`Exported debit notes register as ${format.toUpperCase()}`, 'success');
    } catch (err) {
      let errMsg = err?.response?.data?.message || err?.message || 'Failed to export debit notes';
      if (err?.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const parsed = JSON.parse(text);
          if (parsed?.message) errMsg = parsed.message;
        } catch {
          // ignore blob parse error
        }
      }
      showToast(errMsg, 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const currentPath = location.pathname + location.search;

  // Never unmount Search/Filter controls once initial mount has loaded (FE-C3)
  const showInitialSkeleton = !hasLoadedOnceRef.current && isLoading && debitNotes.length === 0 && page === 1;
  if (showInitialSkeleton) {
    return <DebitNotesPageSkeleton />;
  }

  return (
    <div className="p-3 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* KPI Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {[
          {
            label: 'Issued Debit Notes',
            value: stats.issuedCount,
            subline:
              stats.issuedCount === 0
                ? 'No active vouchers yet'
                : stats.pendingCnCount > 0
                ? `${stats.pendingCnCount} pending supplier CN`
                : 'All GST CN reconciled',
            icon: RotateCcw,
            iconColor: 'text-amber-400',
            valueColor: 'text-slate-100'
          },
          {
            label: 'This Month',
            value: stats.thisMonthCount,
            subline:
              stats.disputedCount > 0
                ? `${stats.disputedCount} disputed by supplier`
                : 'No open disputes',
            icon: Clock,
            iconColor: 'text-sky-400',
            valueColor: 'text-slate-100'
          },
          {
            label: 'Active Returned Value',
            value: formatCurrency(stats.totalReturnedValue),
            subline: 'Commercial debit total',
            icon: IndianRupee,
            iconColor: 'text-amber-400',
            valueColor: 'text-amber-400'
          },
          {
            label: 'Cancelled Notes',
            value: stats.cancelledCount,
            subline: 'Excluded from payables',
            icon: XCircle,
            iconColor: 'text-rose-400',
            valueColor: 'text-slate-100'
          }
        ].map((stat) => (
          <div
            key={stat.label}
            className="glass-card p-3 sm:p-5 border border-slate-800/80"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs text-slate-400 mb-1 truncate">{stat.label}</p>
                <p className={`text-base sm:text-2xl font-bold font-mono truncate ${stat.valueColor}`}>
                  {stat.value}
                </p>
                <p className="text-[10px] sm:text-[11px] text-slate-500 mt-1 truncate">{stat.subline}</p>
              </div>
              <div className="p-2 rounded-lg bg-slate-800 border border-slate-700/60 shrink-0">
                <stat.icon className={`w-4 h-4 sm:w-5 sm:h-5 ${stat.iconColor}`} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Header & Filter Card */}
      <div className="glass-card p-3.5 sm:p-6 space-y-4 border border-slate-800/80">
        <div className="flex flex-row justify-between items-center gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="p-2 sm:p-2.5 bg-amber-500/15 border border-amber-500/25 rounded-lg text-amber-400 shrink-0">
              <RotateCcw className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-xl font-bold text-slate-100 truncate">
                  Purchase Return Debit Notes
                </h1>
                <RefreshIndicator isRefreshing={isValidating} size="sm" showText />
              </div>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5 truncate">
                Showing {debitNotes.length} of {totalMatched || debitNotes.length} commercial return vouchers
              </p>
            </div>
          </div>

          {canCreate && (
            <button
              type="button"
              onClick={() => setShowPurchasePicker(true)}
              className="btn btn-primary !px-3 !py-2 sm:!px-4 sm:!py-2.5 text-xs sm:text-sm flex items-center gap-1.5 shrink-0 min-h-[44px]"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">New Debit Note</span>
              <span className="sm:hidden">New</span>
            </button>
          )}
        </div>

        {/* Mobile Search & Filter Trigger */}
        <div className="flex items-center gap-2 sm:hidden">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search DN #, purchase #, supplier..."
              className="input pl-9 pr-8 w-full text-xs min-h-[44px]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  lastSyncedSearchRef.current = '';
                  setParam('search', '');
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-100"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileFiltersExpanded((prev) => !prev)}
            aria-expanded={mobileFiltersExpanded}
            aria-label="Toggle filters"
            className={`p-2.5 rounded-lg border text-xs flex items-center justify-center gap-1.5 transition-colors shrink-0 min-h-[44px] min-w-[44px] ${
              mobileFiltersExpanded || activeFiltersCount > 0
                ? 'bg-blue-600 text-white border-blue-500'
                : 'bg-slate-800/80 text-slate-300 border-slate-700/80'
            }`}
          >
            <Filter className="w-4 h-4 pointer-events-none" />
            {activeFiltersCount > 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 pointer-events-none" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            aria-label="Export Debit Notes"
            className="p-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
            title="Export Debit Notes"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>

        {/* Mobile Collapsible Filters */}
        <div className={`sm:hidden collapsible-drawer ${mobileFiltersExpanded ? 'expanded' : ''}`}>
          <div className="collapsible-drawer-inner">
            <div className="pt-3 border-t border-slate-800 space-y-2.5">
              <select
                value={statusFilter}
                onChange={(e) => setParam('status', e.target.value === 'all' ? '' : e.target.value)}
                className="select w-full text-xs min-h-[44px]"
                aria-label="Filter by status"
              >
                <option value="all">All Statuses</option>
                <option value="ISSUED">Issued (Active)</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setParam('startDate', e.target.value)}
                  aria-label="Start date"
                  className="input w-full text-xs min-h-[44px]"
                />
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setParam('endDate', e.target.value)}
                  aria-label="End date"
                  className="input w-full text-xs min-h-[44px]"
                />
              </div>
              {activeFiltersCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-xs text-rose-400 hover:text-rose-300 font-medium py-2 w-full text-center min-h-[40px]"
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Desktop Filters */}
        <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search DN #, purchase #, supplier, amount..."
              className="input pl-9 pr-9 w-full"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  lastSyncedSearchRef.current = '';
                  setParam('search', '');
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-100"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="relative">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <select
              value={statusFilter}
              onChange={(e) => setParam('status', e.target.value === 'all' ? '' : e.target.value)}
              className="select pl-9 w-full"
              aria-label="Filter by status"
            >
              <option value="all">All Statuses</option>
              <option value="ISSUED">Issued (Active)</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>

          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setParam('startDate', e.target.value)}
              aria-label="Start date"
              className="input pl-9 w-full"
            />
          </div>

          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setParam('endDate', e.target.value)}
              aria-label="End date"
              className="input pl-9 w-full"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="btn bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center justify-center gap-2 border-0"
          >
            <Download className="w-4 h-4" />
            Export
          </button>
        </div>
      </div>

      {/* Results List */}
      {(isLoading || (!hasCurrentPageData && !swrError)) && debitNotes.length === 0 ? (
        <div className="glass-card p-12 text-center border border-slate-800/80">
          <Loader2 className="w-7 h-7 animate-spin text-amber-400 mx-auto mb-2" />
          <p className="text-xs text-slate-400">Searching debit notes...</p>
        </div>
      ) : debitNotes.length === 0 ? (
        <div className="glass-card p-10 text-center space-y-4 border border-slate-800/80">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-slate-800 border border-slate-700">
            <RotateCcw className="w-8 h-8 text-slate-400" />
          </div>
          <div>
            <p className="text-base font-semibold text-slate-200">
              {searchInput || activeFiltersCount > 0
                ? 'No debit notes match your active filters'
                : 'No purchase return debit notes recorded yet'}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {searchInput || activeFiltersCount > 0
                ? 'Try clearing your search query or expanding the date range to locate older records.'
                : 'Issue a commercial purchase return debit note from any completed purchase order.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 flex-wrap">
            {searchInput && (startDate || endDate) && (
              <button
                type="button"
                onClick={handleSearchAllDates}
                className="btn btn-primary text-xs min-h-[40px]"
              >
                Search All Dates
              </button>
            )}
            {(searchInput || activeFiltersCount > 0) && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="btn btn-secondary text-xs min-h-[40px]"
              >
                Clear All Filters
              </button>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={() => setShowPurchasePicker(true)}
                className="btn btn-primary text-xs inline-flex items-center gap-1.5 min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                Create Debit Note
              </button>
            )}
          </div>
        </div>
      ) : isDesktop ? (
        <div className="glass-card w-full overflow-x-auto overflow-y-hidden border border-slate-800/80">
          <div className="min-w-[920px]">
            <div className="grid grid-cols-[160px_105px_minmax(180px,1.4fr)_130px_110px_125px_150px_85px] items-center px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-800 bg-slate-950/40">
              <div>Debit Note #</div>
              <div>Date</div>
              <div>Supplier</div>
              <div>Against PO #</div>
              <div>Reason</div>
              <div className="text-right">Debit Total</div>
              <div className="text-center">Status &amp; Recon</div>
              <div className="text-right">Action</div>
            </div>

            <VirtualizedList
              items={debitNotes}
              estimateSize={() => 64}
              getKey={(dn) => dn._id}
              className="min-h-[64px]"
              itemClassName="border-b border-slate-800/80"
              renderItem={(dn) => {
                const isCancelled = dn.status === 'CANCELLED';
                const purchaseLinkId = dn.purchaseId?._id || dn.purchaseId;
                return (
                  <div
                    className={`grid grid-cols-[160px_105px_minmax(180px,1.4fr)_130px_110px_125px_150px_85px] items-center px-4 py-3 text-sm transition-colors ${
                      isCancelled
                        ? 'bg-rose-500/5 hover:bg-rose-500/10'
                        : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <Link
                        to={`/debit-notes/${dn._id}`}
                        state={{ from: currentPath }}
                        className={`font-mono font-semibold hover:underline truncate block ${
                          isCancelled ? 'text-rose-400 line-through' : 'text-amber-400 hover:text-amber-300'
                        }`}
                      >
                        {dn.debitNoteNumber}
                      </Link>
                      <span className="text-[11px] text-slate-500">
                        {dn.items?.length || 0} item(s)
                      </span>
                    </div>

                    <div className="font-mono text-xs text-slate-300">
                      {formatDate(dn.debitNoteDate || dn.createdAt)}
                    </div>

                    <div className="min-w-0 pr-2">
                      <p className="font-medium text-slate-100 truncate">
                        {dn.supplier?.name || 'Unknown Supplier'}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400 truncate">
                        {dn.supplier?.gstin || dn.supplier?.phone || '-'}
                      </p>
                    </div>

                    <div className="min-w-0">
                      {purchaseLinkId ? (
                        <Link
                          to={`/purchases/${purchaseLinkId}`}
                          state={{ from: currentPath }}
                          className="font-mono text-xs text-blue-400 hover:text-blue-300 hover:underline truncate block"
                        >
                          {dn.purchaseNumber || '-'}
                        </Link>
                      ) : (
                        <span className="font-mono text-xs text-slate-400 truncate block">
                          {dn.purchaseNumber || '-'}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-300 truncate">
                      {REASON_LABELS[dn.reasonCategory] || dn.reasonCategory || 'Other'}
                    </div>

                    <div
                      className={`text-right font-mono font-bold ${
                        isCancelled ? 'text-rose-400/70 line-through' : 'text-amber-400'
                      }`}
                    >
                      {formatCurrency(dn.totals?.netTotal || 0)}
                    </div>

                    <div className="flex flex-col items-center gap-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          isCancelled
                            ? 'bg-rose-500/15 text-rose-400 border-rose-500/25'
                            : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                        }`}
                      >
                        {isCancelled ? <XCircle className="w-3 h-3" /> : <CheckCircle className="w-3 h-3" />}
                        {dn.status}
                      </span>
                      {!isCancelled && (
                        <div className="flex flex-wrap justify-center gap-1">
                          {dn.supplierAcceptanceStatus === 'DISPUTED' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/25 font-medium">
                              Disputed
                            </span>
                          )}
                          {dn.gstReconciliationStatus === 'MATCHED' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/25 font-medium">
                              CN Matched
                            </span>
                          )}
                          {dn.gstReconciliationStatus === 'PENDING_SUPPLIER_CN' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/25 font-medium">
                              CN Pending
                            </span>
                          )}
                          {dn.hasFreeUnitGstReview && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-500/25 font-medium">
                              ITC Review
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="text-right">
                      <Link
                        to={`/debit-notes/${dn._id}`}
                        state={{ from: currentPath }}
                        className="btn btn-secondary py-1 px-2.5 text-xs inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </Link>
                    </div>
                  </div>
                );
              }}
            />
          </div>
        </div>
      ) : (
        /* Virtualized High-Density Mobile Cards with 2x2 Action Grid */
        <VirtualizedList
          items={debitNotes}
          estimateSize={() => 210}
          getKey={(dn) => dn._id}
          itemClassName="pb-3"
          renderItem={(dn) => {
            const isCancelled = dn.status === 'CANCELLED';
            const purchaseLinkId = dn.purchaseId?._id || dn.purchaseId;
            return (
              <div
                className={`glass-card p-3.5 space-y-3 border ${
                  isCancelled ? 'border-rose-500/30 bg-rose-500/5' : 'border-slate-800/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className={`font-mono font-bold text-sm truncate ${
                        isCancelled ? 'text-rose-400 line-through' : 'text-amber-400'
                      }`}
                    >
                      {dn.debitNoteNumber}
                    </p>
                    <p className="text-xs font-medium text-slate-100 truncate mt-0.5">
                      {dn.supplier?.name || 'Unknown Supplier'}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                      isCancelled
                        ? 'bg-rose-500/15 text-rose-400 border-rose-500/25'
                        : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                    }`}
                  >
                    {dn.status}
                  </span>
                </div>

                {/* Mobile Reason & Reconciliation Status Strip */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800/90 text-slate-300 border border-slate-700/70">
                    {REASON_LABELS[dn.reasonCategory] || dn.reasonCategory || 'Other'}
                  </span>
                  {!isCancelled && dn.supplierAcceptanceStatus === 'DISPUTED' && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/25">
                      Disputed
                    </span>
                  )}
                  {!isCancelled && dn.gstReconciliationStatus === 'MATCHED' && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/25">
                      CN Matched
                    </span>
                  )}
                  {!isCancelled && dn.gstReconciliationStatus === 'PENDING_SUPPLIER_CN' && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/25">
                      CN Pending
                    </span>
                  )}
                  {!isCancelled && dn.hasFreeUnitGstReview && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-violet-500/15 text-violet-300 border border-violet-500/25">
                      ITC Review
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2 rounded-lg bg-slate-900/60 border border-slate-800">
                    <p className="text-[10px] text-slate-400">Date</p>
                    <p className="text-xs font-mono text-slate-200 mt-0.5">
                      {formatDate(dn.debitNoteDate || dn.createdAt)}
                    </p>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900/60 border border-slate-800">
                    <p className="text-[10px] text-slate-400">Purchase</p>
                    <p className="text-xs font-mono text-blue-400 truncate mt-0.5">
                      {dn.purchaseNumber || '-'}
                    </p>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900/60 border border-slate-800">
                    <p className="text-[10px] text-slate-400">Net Debit</p>
                    <p
                      className={`text-xs font-mono font-bold mt-0.5 ${
                        isCancelled ? 'text-rose-400/70 line-through' : 'text-amber-400'
                      }`}
                    >
                      {formatCurrency(dn.totals?.netTotal || 0)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Link
                    to={`/debit-notes/${dn._id}`}
                    state={{ from: currentPath }}
                    className="btn btn-primary min-h-[44px] text-xs flex items-center justify-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    View Voucher
                  </Link>
                  {purchaseLinkId ? (
                    <Link
                      to={`/purchases/${purchaseLinkId}`}
                      state={{ from: currentPath }}
                      className="btn btn-secondary min-h-[44px] text-xs flex items-center justify-center gap-1.5"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      View Purchase
                    </Link>
                  ) : (
                    <span className="btn btn-secondary min-h-[44px] text-xs flex items-center justify-center gap-1.5 opacity-50">
                      <FileText className="w-3.5 h-3.5" />
                      Purchase N/A
                    </span>
                  )}
                </div>
              </div>
            );
          }}
        />
      )}

      {/* Infinite Scroll Sentinel */}
      <div
        ref={sentinelRef}
        className={`w-full flex items-center justify-center p-3 min-h-[48px] ${
          !hasMore ? 'hidden pointer-events-none' : ''
        }`}
      >
        {isFetching || (isValidating && page > 1) ? (
          <div className="flex items-center gap-2 text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
            <span className="text-xs font-medium">Loading more debit notes...</span>
          </div>
        ) : (
          <div className="h-4 w-full opacity-0 pointer-events-none" aria-hidden="true" />
        )}
      </div>

      <PurchasePickerModal
        isOpen={showPurchasePicker}
        isDesktop={isDesktop}
        onClose={() => setShowPurchasePicker(false)}
        onSelectPurchase={(purchaseId) => {
          setShowPurchasePicker(false);
          navigate(`/purchases/${purchaseId}/debit-note`, {
            state: { from: currentPath }
          });
        }}
      />

      <ExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        onExport={handleExport}
        entityType="debit-notes"
        isExporting={isExporting}
        showDateRange={true}
        defaultPreset={startDate || endDate ? undefined : 'all'}
        initialDateRange={
          startDate || endDate ? { startDate, endDate, preset: 'custom' } : undefined
        }
      />
    </div>
  );
}
