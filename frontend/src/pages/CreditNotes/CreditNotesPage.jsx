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
  Download,
  Loader2,
  X,
  ArrowLeft,
  FileText,
  Receipt
} from 'lucide-react';
import creditNoteService from '../../services/credits/creditNoteService';
import { invoiceService } from '../../services/invoices/invoiceService';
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
import CreditNotesPageSkeleton from './CreditNotesPageSkeleton';
import { useInfiniteScrollSentinel } from '../../utils/scrollUtils';

const REASON_LABELS = {
  DAMAGED: 'Damaged',
  EXPIRED: 'Expired',
  WRONG_ITEM: 'Wrong Item',
  EXCESS_STOCK: 'Excess Stock',
  QUALITY_ISSUE: 'Quality Issue',
  SHORT_SUPPLY: 'Short Supply',
  RATE_DISPUTE: 'Rate Dispute',
  OTHER: 'Other'
};

function InvoicePickerModal({ isOpen, onClose, onSelectInvoice }) {
  const [query, setQuery] = useState('');
  const [debouncedQuery] = useDebounce(query, 300);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const reqIdRef = useRef(0);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    const reqId = ++reqIdRef.current;
    setLoading(true);

    (async () => {
      try {
        const res = await invoiceService.getInvoices(
          { search: debouncedQuery || undefined, page: 1, limit: 25 },
          { signal: controller.signal }
        );
        if (reqIdRef.current !== reqId) return;
        const activeOnly = (res.invoices || []).filter((inv) => inv.status !== 'Cancelled');
        setResults(activeOnly);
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

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/75 flex items-end sm:items-center justify-center sm:p-4 no-print"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Select Active Invoice for Credit Note"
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
                  className="sm:hidden min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                  aria-label="Back"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/25 text-amber-400 shrink-0">
                  <Receipt className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-slate-100 truncate">
                    Select Invoice to Return Against
                  </h2>
                  <p className="text-[11px] text-slate-400 truncate">
                    Only active (non-cancelled) sales invoices are eligible for Credit Notes
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="hidden sm:flex p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search Input */}
            <div className="p-3.5 border-b border-slate-800/80 bg-slate-900">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by invoice # or customer name..."
                  className="input pl-9 pr-9 w-full text-sm"
                  autoFocus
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

            {/* Results */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70 min-h-[240px]">
              {loading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400 text-sm">
                  <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
                  <span>Loading eligible invoices...</span>
                </div>
              ) : results.length === 0 ? (
                <div className="py-12 px-4 text-center text-slate-400 text-sm">
                  <FileText className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                  <p>No active invoices found{query ? ` matching "${query}"` : ''}.</p>
                </div>
              ) : (
                results.map((inv) => (
                  <button
                    key={inv._id}
                    type="button"
                    onClick={() => onSelectInvoice(inv._id)}
                    className="w-full text-left px-4 py-3 hover:bg-slate-800/60 transition-colors flex items-center justify-between gap-3 min-h-[56px]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-semibold text-sm text-blue-400">
                          {inv.invoiceNumber}
                        </span>
                        <span className="text-xs font-mono text-slate-400">
                          {formatDate(inv.invoiceDate)}
                        </span>
                        {inv.isIGST && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                            IGST
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-300 truncate mt-0.5">
                        {inv.customer?.customerName || 'Walk-in Customer'}
                        {inv.items?.length ? ` · ${inv.items.length} item(s)` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono font-bold text-sm text-emerald-400">
                        {formatCurrency(inv.totals?.netTotal || 0)}
                      </p>
                      <p className="text-[11px] text-amber-400 font-medium">Select →</p>
                    </div>
                  </button>
                ))
              )}
            </div>

            {/* Mobile Sticky Dismiss Footer */}
            <div className="sm:hidden sticky bottom-0 p-3 bg-slate-950 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="btn btn-secondary w-full min-h-[44px]"
              >
                Close
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export default function CreditNotesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { success, error } = useToast();
  const { isAdmin, hasPermission } = useAuth();
  const isDesktop = useMediaQuery('(min-width: 1024px)');

  const canCreate = isAdmin || hasPermission('creditNotes', 'create');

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

  const [searchInput, setSearchInput] = useState(() => searchParams.get('search') || '');
  const [debouncedSearch] = useDebounce(searchInput, 300);
  const lastSyncedSearchRef = useRef(urlSearch);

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

  const [showPicker, setShowPicker] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Deep-link Quick Action support: /credit-notes?create=1 opens InvoicePickerModal
  useEffect(() => {
    if (searchParams.get('create') === '1' && canCreate) {
      setShowPicker(true);
      const next = new URLSearchParams(searchParams);
      next.delete('create');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, canCreate]);

  const [page, setPage] = useState(1);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const isFetchingRef = useRef(false);
  const hasMoreRef = useRef(false);
  const isValidatingRef = useRef(false);
  const pendingPageRef = useRef(null);

  const filterKey = `${urlSearch}|${statusFilter}|${startDate}|${endDate}`;
  const prevFilterKeyRef = useRef(filterKey);
  if (prevFilterKeyRef.current !== filterKey) {
    prevFilterKeyRef.current = filterKey;
    if (page !== 1) setPage(1);
  }

  // Unlock infinite-scroll state cleanly whenever filters change mid-pagination
  useEffect(() => {
    isFetchingRef.current = false;
    pendingPageRef.current = null;
    setIsFetchingMore(false);
  }, [filterKey]);

  // 1. Register KPI stats (SWR with 30s TTL)
  const { data: statsData, isValidating: statsValidating } = useSWR(
    'credit-notes-stats',
    () => creditNoteService.getCreditNoteStats(),
    { ttl: 30 * 1000 }
  );

  // 2. Filtered Credit Notes page (SWR with 30s TTL)
  const listKey = `credit-notes-list|${filterKey}|p=${page}`;
  const {
    data: rawPageData,
    isLoading,
    isValidating: listValidating,
    error: swrError
  } = useSWR(
    listKey,
    async () => {
      const res = await creditNoteService.getCreditNotes({
        page,
        limit: 25,
        search: urlSearch || undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined
      });
      return { ...res, _queryKey: filterKey, _page: page };
    },
    { ttl: 30 * 1000 }
  );

  const { items: creditNotes, hasCurrentPageData } = useQueryAccumulatedList({
    queryKey: filterKey,
    page,
    data: rawPageData,
    itemsKey: 'creditNotes'
  });

  const currentPageData = hasCurrentPageData ? rawPageData : null;
  const hasMore = Boolean(
    currentPageData?.hasMore ||
    (currentPageData?.pages && page < currentPageData.pages)
  );

  hasMoreRef.current = hasMore;
  isValidatingRef.current = listValidating;

  useEffect(() => {
    const resolvedPage = currentPageData?._page ?? currentPageData?.page;
    if (currentPageData && pendingPageRef.current !== null && resolvedPage === pendingPageRef.current) {
      isFetchingRef.current = false;
      setIsFetchingMore(false);
      pendingPageRef.current = null;
    }
  }, [currentPageData]);

  useEffect(() => {
    if (swrError && pendingPageRef.current !== null) {
      isFetchingRef.current = false;
      setIsFetchingMore(false);
      pendingPageRef.current = null;
    }
  }, [swrError]);

  const loadNextPage = useCallback(() => {
    if (isFetchingRef.current || isValidatingRef.current || !hasMoreRef.current) return;
    isFetchingRef.current = true;
    setIsFetchingMore(true);
    pendingPageRef.current = page + 1;
    setPage((p) => p + 1);
  }, [page]);

  const { sentinelRef } = useInfiniteScrollSentinel({
    hasMore,
    isFetching: isFetchingMore,
    isValidating: listValidating,
    onLoadMore: loadNextPage,
    resetKey: filterKey
  });

  const stats = statsData?.stats || {
    issuedCount: 0,
    cancelledCount: 0,
    totalCount: 0,
    todayCount: 0,
    thisMonthCount: 0,
    totalCreditedValue: 0,
    totalTaxableCredited: 0,
    totalGstCredited: 0
  };

  const handleClearSearch = () => {
    setSearchInput('');
    lastSyncedSearchRef.current = '';
    setParam('search', '');
  };

  const handleSearchAllDates = () => {
    setParams({ startDate: '', endDate: '', status: 'all' });
  };

  const handleExport = async ({ format, dateRange }) => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const params = {
        format,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        search: urlSearch || undefined,
        startDate: dateRange?.startDate || undefined,
        endDate: dateRange?.endDate || undefined
      };
      const blob = await creditNoteService.exportCreditNotes(params);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      const extMap = { excel: 'xlsx', pdf: 'pdf', csv: 'csv' };
      const ext = extMap[format] || 'xlsx';
      const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
      link.href = url;
      link.download = `credit_notes_register_${todayStr}.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 1500);
      setShowExportModal(false);
      success(`Exported Credit Notes register as ${format.toUpperCase()}`);
    } catch (err) {
      error(err?.response?.data?.message || err?.message || 'Failed to export credit notes');
    } finally {
      setIsExporting(false);
    }
  };

  const currentPath = `${location.pathname}${location.search}`;
  const isValidating = statsValidating || listValidating;
  const showInitialSkeleton = (isLoading || (listValidating && !hasCurrentPageData)) && creditNotes.length === 0 && page === 1;

  if (showInitialSkeleton && !statsData) {
    return <CreditNotesPageSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/25 text-amber-400 shrink-0">
            <RotateCcw className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-100 tracking-tight">
                Credit Notes
              </h1>
              <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                GST Sec. 34(1)
              </span>
              <RefreshIndicator isRefreshing={isValidating} size="sm" showText />
            </div>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Sales return register, output GST adjustments &amp; customer credit vouchers
            </p>
          </div>
        </div>

        <div className={`${canCreate ? 'grid grid-cols-2' : 'flex'} sm:flex items-center gap-2.5`}>
          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="btn btn-secondary min-h-[44px] sm:min-h-0 flex items-center justify-center gap-2 text-xs sm:text-sm"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            <span>Export</span>
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={() => setShowPicker(true)}
              className="btn btn-primary min-h-[44px] sm:min-h-0 flex items-center justify-center gap-2 text-xs sm:text-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Issue Credit Note</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Cards (Exact 2-Decimal Indian Format) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="glass-card p-3.5 sm:p-5 border border-slate-800/80">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">Issued Credit Notes</span>
            <div className="p-2 rounded-lg bg-emerald-500/15 text-emerald-400">
              <CheckCircle className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono text-slate-100">
            {(Number(stats.issuedCount) || 0).toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 font-mono">
            {stats.thisMonthCount || 0} this month · {stats.todayCount || 0} today
          </p>
        </div>

        <div className="glass-card p-3.5 sm:p-5 border border-slate-800/80">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">Active Credited Value</span>
            <div className="p-2 rounded-lg bg-amber-500/15 text-amber-400">
              <IndianRupee className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-2xl font-bold font-mono text-amber-400 truncate">
            {formatCurrency(stats.totalCreditedValue || 0)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 font-mono truncate">
            Taxable: {formatCurrency(stats.totalTaxableCredited || 0)}
          </p>
        </div>

        <div className="glass-card p-3.5 sm:p-5 border border-slate-800/80">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">Output GST Adjusted</span>
            <div className="p-2 rounded-lg bg-blue-500/15 text-blue-400">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-2xl font-bold font-mono text-blue-400 truncate">
            {formatCurrency(stats.totalGstCredited || 0)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Deducted in GST Sales Report
          </p>
        </div>

        <div className="glass-card p-3.5 sm:p-5 border border-slate-800/80">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">Cancelled (Audit)</span>
            <div className="p-2 rounded-lg bg-rose-500/15 text-rose-400">
              <XCircle className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono text-rose-400">
            {(Number(stats.cancelledCount) || 0).toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Excluded from balances &amp; GST
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="glass-card p-4 border border-slate-800/80 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          {/* Debounced Search with instant Clear X */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search CN #, Invoice #, customer, phone, reason, or amount..."
              className="input pl-10 pr-9 w-full text-sm"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-100"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Status Segmented Filter */}
          <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 shrink-0">
            {[
              { id: 'all', label: 'All' },
              { id: 'ISSUED', label: 'Issued' },
              { id: 'CANCELLED', label: 'Cancelled' }
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setParam('status', s.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  statusFilter === s.id
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* Date Range */}
          <div className="grid grid-cols-2 gap-2 shrink-0">
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={startDate}
                onChange={(e) => setParam('startDate', e.target.value)}
                className="input pl-8 py-2 text-xs font-mono w-full"
                aria-label="Start date"
              />
            </div>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setParam('endDate', e.target.value)}
                className="input pl-8 py-2 text-xs font-mono w-full"
                aria-label="End date"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Register List / Table */}
      {showInitialSkeleton ? (
        <div className="glass-card p-6 text-center text-slate-400 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-amber-400 mx-auto mb-2" />
          Loading credit notes...
        </div>
      ) : creditNotes.length === 0 ? (
        <div className="glass-card p-10 text-center border border-slate-800/80 space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-center mx-auto">
            <RotateCcw className="w-7 h-7 text-slate-400" />
          </div>
          <div>
            <p className="text-slate-200 font-semibold">
              {urlSearch || startDate || endDate || statusFilter !== 'all'
                ? 'No credit notes match your current filters'
                : 'No credit notes issued yet'}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {urlSearch || startDate || endDate
                ? 'Try widening your date filter or clearing the search term.'
                : 'Issue a Credit Note against any active sales invoice to record a return.'}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2.5">
            {(startDate || endDate || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={handleSearchAllDates}
                className="btn btn-secondary text-xs min-h-[44px] sm:min-h-0"
              >
                Search All Dates &amp; Statuses
              </button>
            )}
            {urlSearch && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="btn btn-secondary text-xs min-h-[44px] sm:min-h-0"
              >
                Clear Search
              </button>
            )}
            {canCreate && !urlSearch && !startDate && !endDate && (
              <button
                type="button"
                onClick={() => setShowPicker(true)}
                className="btn btn-primary text-xs min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Issue First Credit Note
              </button>
            )}
          </div>
        </div>
      ) : isDesktop ? (
        <div className="glass-card border border-slate-800/80 overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[920px]">
              <div className="grid grid-cols-[155px_105px_135px_minmax(180px,1.4fr)_110px_135px_100px_90px] items-center px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 bg-slate-950/60 border-b border-slate-800">
                <div>Credit Note #</div>
                <div>Date</div>
                <div>Invoice #</div>
                <div>Customer</div>
                <div>Reason</div>
                <div className="text-right">Net Credit</div>
                <div className="text-center">Status</div>
                <div className="text-right">Action</div>
              </div>
              <VirtualizedList
                items={creditNotes}
                estimateSize={() => 60}
                getKey={(cn) => cn._id}
                className="min-h-[60px]"
                itemClassName="border-b border-slate-800/70"
                renderItem={(cn) => {
                  const isCancelled = cn.status === 'CANCELLED';
                  return (
                    <div
                      className={`grid grid-cols-[155px_105px_135px_minmax(180px,1.4fr)_110px_135px_100px_90px] items-center px-4 py-3 text-sm transition-colors ${
                        isCancelled ? 'bg-rose-500/5 hover:bg-rose-500/10' : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <Link
                        to={`/credit-notes/${cn._id}`}
                        state={{ from: currentPath }}
                        className={`font-mono font-semibold truncate hover:underline ${
                          isCancelled ? 'text-rose-400 line-through' : 'text-amber-400 hover:text-amber-300'
                        }`}
                      >
                        {cn.creditNoteNumber}
                      </Link>
                      <div className="font-mono text-xs text-slate-300">
                        {formatDate(cn.creditNoteDate || cn.createdAt)}
                      </div>
                      {(() => {
                        const invId =
                          (typeof cn.invoiceId === 'object' ? cn.invoiceId?._id : cn.invoiceId) ||
                          (typeof cn.invoice === 'object' ? cn.invoice?._id : cn.invoice);
                        return invId ? (
                          <Link
                            to={`/invoices/${invId}`}
                            state={{ from: currentPath }}
                            className="font-mono text-xs text-blue-400 hover:underline truncate"
                          >
                            {cn.invoiceNumber || '-'}
                          </Link>
                        ) : (
                          <span className="font-mono text-xs text-slate-400 truncate">
                            {cn.invoiceNumber || '-'}
                          </span>
                        );
                      })()}
                      <div className="min-w-0 pr-2">
                        <p className="text-slate-100 font-medium truncate">
                          {cn.customer?.customerName || 'Customer'}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {cn.itemCount ?? cn.items?.length ?? 0} line(s)
                          {cn.isIGST ? ' · IGST' : ''}
                        </p>
                      </div>
                      <div>
                        <span className="text-xs text-slate-300">
                          {REASON_LABELS[cn.reasonCategory] || 'Other'}
                        </span>
                      </div>
                      <div
                        className={`text-right font-mono font-bold ${
                          isCancelled ? 'text-slate-500 line-through' : 'text-emerald-400'
                        }`}
                      >
                        {formatCurrency(cn.totals?.netTotal || 0)}
                      </div>
                      <div className="text-center">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isCancelled
                              ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                              : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                          }`}
                        >
                          {isCancelled ? 'CANCELLED' : 'ISSUED'}
                        </span>
                      </div>
                      <div className="text-right">
                        <Link
                          to={`/credit-notes/${cn._id}`}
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
        </div>
      ) : (
        <div className="space-y-3">
          {creditNotes.map((cn) => {
            const isCancelled = cn.status === 'CANCELLED';
            return (
              <Link
                key={cn._id}
                to={`/credit-notes/${cn._id}`}
                state={{ from: currentPath }}
                className={`block glass-card p-3.5 border transition-colors ${
                  isCancelled
                    ? 'border-rose-500/30 bg-rose-500/5'
                    : 'border-slate-800/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`font-mono font-bold text-sm ${
                          isCancelled ? 'text-rose-400 line-through' : 'text-amber-400'
                        }`}
                      >
                        {cn.creditNoteNumber}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          isCancelled
                            ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                            : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        }`}
                      >
                        {isCancelled ? 'CANCELLED' : 'ISSUED'}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-100 truncate mt-1">
                      {cn.customer?.customerName || 'Customer'}
                    </p>
                    <p className="text-xs text-slate-400 font-mono mt-0.5">
                      Inv: {cn.invoiceNumber} · {formatDate(cn.creditNoteDate || cn.createdAt)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`font-mono font-bold text-sm ${
                        isCancelled ? 'text-slate-500 line-through' : 'text-emerald-400'
                      }`}
                    >
                      {formatCurrency(cn.totals?.netTotal || 0)}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {REASON_LABELS[cn.reasonCategory] || 'Other'}
                    </p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Infinite Scroll Sentinel */}
      {hasMore && (
        <div ref={sentinelRef} className="py-4 flex items-center justify-center text-xs text-slate-400 gap-2">
          {isFetchingMore && <Loader2 className="w-4 h-4 animate-spin text-amber-400" />}
          <span>{isFetchingMore ? 'Loading more credit notes...' : 'Scroll for more'}</span>
        </div>
      )}

      {/* Invoice Picker Modal */}
      <InvoicePickerModal
        isOpen={showPicker}
        onClose={() => setShowPicker(false)}
        onSelectInvoice={(invId) => {
          setShowPicker(false);
          navigate(`/invoices/${invId}/return`, { state: { from: currentPath } });
        }}
      />

      {/* Export Modal */}
      <ExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        onExport={handleExport}
        entityType="credit-notes"
        isExporting={isExporting}
        defaultPreset={startDate || endDate ? 'custom' : 'all'}
        initialDateRange={startDate || endDate ? { startDate, endDate, preset: 'custom' } : undefined}
      />
    </div>
  );
}
