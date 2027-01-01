import { Fragment, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import stockMovementService from '../../services/stockMovementService';
import { productService } from '../../services/products/productService';
import { formatCurrency, formatDate, formatTime } from '../../utils/formatters';
import { useToast } from '../../contexts/ToastContext';
import { useDebounce, useFirstVisit, useSWR, useListFilterParams } from '../../hooks';
import RefreshIndicator from '../../components/Common/Feedback/RefreshIndicator';
import ExportModal from '../../components/Common/Modals/ExportModal';
import {
  History,
  Package,
  Search,
  Loader2,
  X,
  ArrowDownRight,
  ArrowUpRight,
  RotateCcw,
  PlusCircle,
  MinusCircle,
  Calendar,
  RefreshCw,
  Download,
  FileText,
  Layers,
  List,
  ChevronLeft,
  ChevronRight,
  Filter,
  TrendingUp,
  TrendingDown,
  Clock,
  UserCheck,
  Receipt,
  ShoppingBag,
  ExternalLink
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const INITIAL_CHILD_VISIBLE = 15;
const CHILD_CHUNK_STEP = 25;

const pageVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.2, ease: 'easeOut' }
  }
};

const MOVEMENT_TYPE_OPTIONS = [
  { value: '', label: 'All Movement Types' },
  { value: 'PURCHASE', label: 'Purchase (Stock In)' },
  { value: 'SALE', label: 'Sale (Stock Out)' },
  { value: 'SALE_RETURN', label: 'Sale Return (In)' },
  { value: 'SALE_RETURN_REVERSAL', label: 'Sale Return Reversal (Out)' },
  { value: 'SALE_REVERSAL', label: 'Sale Reversal (In)' },
  { value: 'PURCHASE_RETURN', label: 'Purchase Return (Out)' },
  { value: 'PURCHASE_RETURN_REVERSAL', label: 'Purchase Return Reversal (In)' },
  { value: 'PURCHASE_CANCELLATION', label: 'Purchase Cancellation (Out)' },
  { value: 'PURCHASE_EDIT_REVERSAL', label: 'Purchase Edit Reversal (Out)' },
  { value: 'MANUAL_ADJUSTMENT_IN', label: 'Adjustment In' },
  { value: 'MANUAL_ADJUSTMENT_OUT', label: 'Adjustment Out' },
  { value: 'OPENING_STOCK', label: 'Opening Stock' }
];

const VOUCHER_STYLES = {
  credit_note: {
    label: 'Credit Note',
    icon: Receipt,
    cls: 'text-amber-300 bg-amber-500/10 border-amber-500/25 hover:bg-amber-500/20 hover:text-amber-200'
  },
  debit_note: {
    label: 'Debit Note',
    icon: FileText,
    cls: 'text-amber-300 bg-amber-500/10 border-amber-500/25 hover:bg-amber-500/20 hover:text-amber-200'
  },
  invoice: {
    label: 'Invoice',
    icon: FileText,
    cls: 'text-sky-300 bg-sky-500/10 border-sky-500/25 hover:bg-sky-500/20 hover:text-sky-200'
  },
  purchase: {
    label: 'Purchase',
    icon: ShoppingBag,
    cls: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25 hover:bg-emerald-500/20 hover:text-emerald-200'
  }
};

function resolveRowVoucher(row) {
  if (row?.voucher?.url) return row.voucher;
  if (row?.creditNoteId) {
    const id = typeof row.creditNoteId === 'object' ? row.creditNoteId?._id : row.creditNoteId;
    if (id) {
      return {
        kind: 'credit_note',
        id,
        number: row.referenceId || 'View Credit Note',
        partyName: '',
        url: `/credit-notes/${id}`
      };
    }
  }
  if (row?.debitNoteId) {
    const id = typeof row.debitNoteId === 'object' ? row.debitNoteId?._id : row.debitNoteId;
    if (id) {
      return {
        kind: 'debit_note',
        id,
        number: row.referenceId || 'View Debit Note',
        partyName: '',
        url: `/debit-notes/${id}`
      };
    }
  }
  if (row?.invoiceId) {
    const id = typeof row.invoiceId === 'object' ? row.invoiceId?._id : row.invoiceId;
    if (id) {
      return {
        kind: 'invoice',
        id,
        number: row.referenceId || 'View Invoice',
        partyName: '',
        url: `/invoices/${id}`
      };
    }
  }
  if (row?.purchaseId) {
    const id = typeof row.purchaseId === 'object' ? row.purchaseId?._id : row.purchaseId;
    if (id) {
      return {
        kind: 'purchase',
        id,
        number: row.referenceId || 'View Purchase',
        partyName: '',
        url: `/purchases/${id}`
      };
    }
  }
  return null;
}

export default function InventoryLedgerPage() {
  const location = useLocation();
  const currentPath = `${location.pathname}${location.search}`;
  const [showExportModal, setShowExportModal] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const limit = 20;

  // URL-synced filters so clicking any voucher link and hitting Back preserves ledger state
  const { params: filterParams, setParam, setParams } = useListFilterParams({
    view: 'voucher',
    type: '',
    batchId: '',
    datePreset: 'all',
    dateFrom: '',
    dateTo: '',
    page: '1'
  });

  const viewMode = filterParams.view === 'none' ? 'none' : 'voucher';
  const movementType = filterParams.type;
  const urlBatchId = filterParams.batchId;
  const datePreset = filterParams.datePreset || 'all';
  const dateFrom = filterParams.dateFrom;
  const dateTo = filterParams.dateTo;
  const page = Math.max(1, parseInt(filterParams.page, 10) || 1);

  const setPage = useCallback(
    (nextPageOrFn) => {
      const resolved = typeof nextPageOrFn === 'function' ? nextPageOrFn(page) : nextPageOrFn;
      setParam('page', String(Math.max(1, resolved)));
    },
    [page, setParam]
  );

  // Local debounced batch search synced with URL
  const [searchBatchId, setSearchBatchId] = useState(urlBatchId);
  const [debouncedBatchId] = useDebounce(searchBatchId, 300);
  const lastSyncedBatchRef = useRef(urlBatchId);

  useEffect(() => {
    if (debouncedBatchId === urlBatchId) return;
    lastSyncedBatchRef.current = debouncedBatchId;
    setParams({ batchId: debouncedBatchId, page: '1' });
  }, [debouncedBatchId, urlBatchId, setParams]);

  useEffect(() => {
    if (urlBatchId !== lastSyncedBatchRef.current) {
      lastSyncedBatchRef.current = urlBatchId;
      setSearchBatchId(urlBatchId);
    }
  }, [urlBatchId]);

  // Product combobox state
  const [searchProductId, setSearchProductId] = useState('');
  const [productSearchText, setProductSearchText] = useState('');
  const [productResults, setProductResults] = useState([]);
  const [isProductSearchLoading, setIsProductSearchLoading] = useState(false);
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const [debouncedProductSearchText] = useDebounce(productSearchText, 300);
  const latestProductSearchRequest = useRef(0);

  const [mobileFiltersExpanded, setMobileFiltersExpanded] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState(() => new Set());
  const [visibleChildCountByGroup, setVisibleChildCountByGroup] = useState(() => ({}));
  const [loadedExtraChildrenByGroup, setLoadedExtraChildrenByGroup] = useState(() => ({}));
  const [loadingChildrenGroupId, setLoadingChildrenGroupId] = useState(null);

  const { showToast } = useToast();
  const isFirstVisit = useFirstVisit('inventory-ledger');

  // Auto-flat when drilling into a specific product or batch so line details are never hidden
  const hasGranularFilter = Boolean(searchProductId || urlBatchId.trim());
  const effectiveGroupBy = hasGranularFilter ? 'none' : viewMode;

  // Reset expanded accordions when page or filters change
  useEffect(() => {
    setExpandedGroups(new Set());
    setVisibleChildCountByGroup({});
    setLoadedExtraChildrenByGroup({});
  }, [page, effectiveGroupBy, searchProductId, urlBatchId, movementType, dateFrom, dateTo]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('.product-search-container')) {
        setShowProductDropdown(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  // Fetch products for search dropdown
  useEffect(() => {
    const query = debouncedProductSearchText.trim();
    const abortController = new AbortController();

    if (!showProductDropdown) return;

    if (query.length < 1) {
      setProductResults([]);
      setIsProductSearchLoading(false);
      return;
    }

    const requestId = latestProductSearchRequest.current + 1;
    latestProductSearchRequest.current = requestId;
    setIsProductSearchLoading(true);

    (async () => {
      try {
        const data = await productService.getProducts(
          { search: query, limit: 8, page: 1 },
          { signal: abortController.signal }
        );

        if (latestProductSearchRequest.current !== requestId) return;
        setProductResults(data.products || []);
      } catch (err) {
        if (
          err?.name === 'CanceledError' ||
          err?.name === 'AbortError' ||
          err?.code === 'ERR_CANCELED' ||
          err?.message === 'canceled'
        ) {
          return;
        }
        if (latestProductSearchRequest.current !== requestId) return;
        setProductResults([]);
      } finally {
        if (latestProductSearchRequest.current === requestId) {
          setIsProductSearchLoading(false);
        }
      }
    })();

    return () => {
      abortController.abort();
    };
  }, [debouncedProductSearchText, showProductDropdown]);

  // Helper: Format date in Indian Standard Time (YYYY-MM-DD)
  const toIST_YMD = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);

  // Date Presets Handler
  const handleDatePreset = (preset) => {
    const now = new Date();
    const todayStr = toIST_YMD(now);
    const [currY, currM, currD] = todayStr.split('-').map(Number);

    let nextFrom = '';
    let nextTo = '';
    switch (preset) {
      case 'today':
        nextFrom = todayStr;
        nextTo = todayStr;
        break;
      case 'thisWeek': {
        const dayOfWeek = new Date(Date.UTC(currY, currM - 1, currD)).getUTCDay();
        const startDayUtc = new Date(Date.UTC(currY, currM - 1, currD - dayOfWeek));
        nextFrom = `${startDayUtc.getUTCFullYear()}-${String(startDayUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(startDayUtc.getUTCDate()).padStart(2, '0')}`;
        nextTo = todayStr;
        break;
      }
      case 'thisMonth':
        nextFrom = `${currY}-${String(currM).padStart(2, '0')}-01`;
        nextTo = todayStr;
        break;
      case 'all':
      default:
        nextFrom = '';
        nextTo = '';
        break;
    }

    setParams({
      datePreset: preset,
      dateFrom: nextFrom,
      dateTo: nextTo,
      page: '1'
    });
  };

  const queryKey = `inventory-ledger-${effectiveGroupBy}-${searchProductId}-${urlBatchId}-${movementType}-${dateFrom}-${dateTo}-${page}-${limit}`;
  const { data: movementData, isLoading: loading, isValidating, mutate } = useSWR(
    queryKey,
    () =>
      stockMovementService.getStockMovements({
        productId: searchProductId,
        batchId: urlBatchId,
        type: movementType,
        dateFrom,
        dateTo,
        groupBy: effectiveGroupBy,
        page,
        limit
      }),
    { ttl: 30 * 1000 }
  );

  const movements = useMemo(() => movementData?.data || [], [movementData]);
  const total = movementData?.pagination?.total || 0;
  const totalMovementsCount = movementData?.pagination?.totalMovements ?? total;

  // Movement Type Config with Badges, Colors & Icons
  const movementConfig = useMemo(
    () => ({
      PURCHASE: {
        label: 'Purchase In',
        color: 'text-emerald-400',
        bg: 'bg-emerald-500/10 border-emerald-500/30',
        icon: ArrowDownRight,
        direction: 'in'
      },
      PURCHASE_RETURN: {
        label: 'Purchase Return',
        color: 'text-rose-400',
        bg: 'bg-rose-500/10 border-rose-500/30',
        icon: RotateCcw,
        direction: 'out'
      },
      PURCHASE_RETURN_REVERSAL: {
        label: 'Purchase Return Reversal',
        color: 'text-teal-400',
        bg: 'bg-teal-500/10 border-teal-500/30',
        icon: RotateCcw,
        direction: 'in'
      },
      PURCHASE_CANCELLATION: {
        label: 'Purchase Cancellation',
        color: 'text-rose-400',
        bg: 'bg-rose-500/10 border-rose-500/30',
        icon: MinusCircle,
        direction: 'out'
      },
      PURCHASE_EDIT_REVERSAL: {
        label: 'Purchase Edit Reversal',
        color: 'text-amber-400',
        bg: 'bg-amber-500/10 border-amber-500/30',
        icon: RotateCcw,
        direction: 'out'
      },
      SALE: {
        label: 'Sale Out',
        color: 'text-blue-400',
        bg: 'bg-blue-500/10 border-blue-500/30',
        icon: ArrowUpRight,
        direction: 'out'
      },
      SALE_RETURN: {
        label: 'Sale Return',
        color: 'text-purple-400',
        bg: 'bg-purple-500/10 border-purple-500/30',
        icon: RotateCcw,
        direction: 'in'
      },
      SALE_RETURN_REVERSAL: {
        label: 'Sale Return Reversal',
        color: 'text-rose-400',
        bg: 'bg-rose-500/10 border-rose-500/30',
        icon: RotateCcw,
        direction: 'out'
      },
      SALE_REVERSAL: {
        label: 'Sale Reversal',
        color: 'text-amber-400',
        bg: 'bg-amber-500/10 border-amber-500/30',
        icon: RotateCcw,
        direction: 'in'
      },
      OPENING_STOCK: {
        label: 'Opening Stock',
        color: 'text-cyan-400',
        bg: 'bg-cyan-500/10 border-cyan-500/30',
        icon: Package,
        direction: 'in'
      },
      MANUAL_ADJUSTMENT_IN: {
        label: 'Adjustment In',
        color: 'text-teal-400',
        bg: 'bg-teal-500/10 border-teal-500/30',
        icon: PlusCircle,
        direction: 'in'
      },
      MANUAL_ADJUSTMENT_OUT: {
        label: 'Adjustment Out',
        color: 'text-orange-400',
        bg: 'bg-orange-500/10 border-orange-500/30',
        icon: MinusCircle,
        direction: 'out'
      }
    }),
    []
  );

  // Compute Active Filters Count
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (searchProductId || productSearchText) count++;
    if (searchBatchId) count++;
    if (movementType) count++;
    if (dateFrom || dateTo) count++;
    return count;
  }, [searchProductId, productSearchText, searchBatchId, movementType, dateFrom, dateTo]);

  const handleResetFilters = () => {
    setSearchProductId('');
    setProductSearchText('');
    setSearchBatchId('');
    lastSyncedBatchRef.current = '';
    setMobileFiltersExpanded(false);
    setParams({
      type: '',
      batchId: '',
      datePreset: 'all',
      dateFrom: '',
      dateTo: '',
      page: '1'
    });
  };

  const INFLOW_TYPES = useMemo(
    () =>
      new Set([
        'PURCHASE',
        'PURCHASE_RETURN_REVERSAL',
        'OPENING_STOCK',
        'MANUAL_ADJUSTMENT_IN',
        'SALE_RETURN',
        'SALE_REVERSAL'
      ]),
    []
  );

  // Summary Metrics from Current Page / Movements
  const metrics = useMemo(() => {
    let inflowUnits = 0;
    let outflowUnits = 0;
    let totalVal = 0;

    movements.forEach((mov) => {
      const qty = Math.abs(mov.quantity || 0);
      const isInflow = mov.direction === 'IN' || (mov.direction ? false : INFLOW_TYPES.has(mov.type));

      if (isInflow) {
        inflowUnits += qty;
      } else {
        outflowUnits += qty;
      }

      totalVal += mov.totalValue ?? Math.abs(qty * (mov.rate || 0));
    });

    return {
      inflowUnits,
      outflowUnits,
      totalVal,
      count: total
    };
  }, [movements, total, INFLOW_TYPES]);

  const groupIdsOnPage = useMemo(
    () => movements.filter((m) => m.isGroup && Array.isArray(m.items) && m.items.length > 1).map((m) => m._id),
    [movements]
  );
  const allGroupsExpanded =
    groupIdsOnPage.length > 0 && groupIdsOnPage.every((gid) => expandedGroups.has(gid));

  const toggleGroup = (groupId) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const handleToggleAllGroups = () => {
    if (allGroupsExpanded) {
      setExpandedGroups(new Set());
    } else {
      // Every expanded group starts capped at INITIAL_CHILD_VISIBLE (15), preventing DOM blowups
      setExpandedGroups(new Set(groupIdsOnPage));
    }
  };

  const handleShowMoreChildren = async (mov) => {
    const groupId = mov._id;
    const currentChildren = loadedExtraChildrenByGroup[groupId] || mov.items || [];
    const currentVisible = visibleChildCountByGroup[groupId] || INITIAL_CHILD_VISIBLE;
    const nextVisible = currentVisible + CHILD_CHUNK_STEP;

    // If backend truncated inline children (hasMoreItems) and user expands past inline cap, lazy-fetch up to 100 lines
    if (
      mov.hasMoreItems &&
      !loadedExtraChildrenByGroup[groupId] &&
      nextVisible > currentChildren.length &&
      mov.referenceType &&
      mov.referenceId
    ) {
      setLoadingChildrenGroupId(groupId);
      try {
        const res = await stockMovementService.getStockMovements({
          groupBy: 'none',
          type: mov.type,
          referenceType: mov.referenceType,
          referenceId: mov.referenceId,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          page: 1,
          limit: 100
        });
        const fetched = res?.data || [];
        if (fetched.length > 0) {
          setLoadedExtraChildrenByGroup((prev) => ({ ...prev, [groupId]: fetched }));
        }
      } catch {
        showToast('Could not load additional lines — open the voucher directly for the full breakdown.', 'error');
      } finally {
        setLoadingChildrenGroupId(null);
      }
    }

    setVisibleChildCountByGroup((prev) => ({
      ...prev,
      [groupId]: nextVisible
    }));
  };

  // Handle Export via Unified Export Engine (Excel, PDF, CSV)
  const handleExport = async ({ format, dateRange }) => {
    if (isExporting) return;
    setIsExporting(true);

    try {
      const params = { format };
      if (searchProductId) params.productId = searchProductId;
      if (urlBatchId) params.batchId = urlBatchId;
      if (movementType) params.type = movementType;

      if (dateRange?.startDate) params.dateFrom = dateRange.startDate;
      else if (dateFrom) params.dateFrom = dateFrom;

      if (dateRange?.endDate) params.dateTo = dateRange.endDate;
      else if (dateTo) params.dateTo = dateTo;

      const blob = await stockMovementService.exportStockMovements(params);

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;

      const extensionMap = { excel: 'xlsx', pdf: 'pdf', csv: 'csv' };
      const extension = extensionMap[format] || 'xlsx';

      const todayStr = toIST_YMD(new Date());
      link.download = `inventory_ledger_export_${todayStr}.${extension}`;

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => window.URL.revokeObjectURL(url), 1500);

      setShowExportModal(false);
      showToast(`Successfully exported inventory ledger as ${format.toUpperCase()}`, 'success');
    } catch (err) {
      showToast(err.response?.data?.message || err.message || 'Failed to export inventory ledger', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const renderVoucherPill = (row) => {
    const voucher = resolveRowVoucher(row);
    if (!voucher) return null;
    const style = VOUCHER_STYLES[voucher.kind] || VOUCHER_STYLES.invoice;
    const VIcon = style.icon;
    return (
      <div className="flex flex-col items-start gap-0.5">
        <Link
          to={voucher.url}
          state={{ from: currentPath }}
          onClick={(e) => e.stopPropagation()}
          className={`inline-flex items-center gap-1 px-2 py-1 sm:py-0.5 rounded-md text-[11px] sm:text-[10px] font-mono font-semibold border transition-colors ${style.cls}`}
          title={`View ${style.label} ${voucher.number}`}
        >
          <VIcon className="w-3 h-3 sm:w-2.5 sm:h-2.5 shrink-0" />
          <span>{voucher.number}</span>
        </Link>
        {voucher.partyName && (
          <span className="text-[10px] text-slate-400 truncate max-w-[165px]" title={voucher.partyName}>
            {voucher.partyName}
          </span>
        )}
      </div>
    );
  };

  const exportDefaultPreset =
    datePreset === 'today' || datePreset === 'thisMonth' || datePreset === 'all'
      ? datePreset
      : dateFrom || dateTo
      ? 'custom'
      : 'all';

  const totalPages = Math.ceil(total / limit) || 1;

  return (
    <motion.div
      variants={pageVariants}
      initial={isFirstVisit ? 'hidden' : false}
      animate="visible"
      className="space-y-6 max-w-7xl mx-auto"
    >
      {/* ─── Header & Actions ─────────────────────────────────── */}
      <div className="flex flex-row justify-between items-center gap-2">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 pr-1">
          <div className="p-2 sm:p-2.5 rounded-xl bg-blue-500/10 dark:bg-blue-500/15 border border-blue-500/20 dark:border-blue-500/30 text-blue-600 dark:text-blue-400 shrink-0">
            <History className="w-4 h-4 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-2xl lg:text-3xl font-bold text-slate-100 tracking-tight truncate">
              Inventory Ledger
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5 truncate hidden sm:block">
              Comprehensive audit trail of stock inward, outward, returns &amp; adjustments
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <RefreshIndicator isRefreshing={isValidating} size="sm" showText={false} />
          <button
            type="button"
            onClick={() => mutate()}
            disabled={isValidating}
            className="btn btn-secondary min-h-[44px] sm:min-h-0 flex items-center gap-1.5 py-2 px-3 sm:py-2 sm:px-3.5 text-xs font-medium"
            title="Refresh Ledger"
            aria-label="Refresh ledger"
          >
            <RefreshCw className={`w-4 h-4 ${isValidating ? 'animate-spin text-blue-400' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            disabled={loading || total === 0}
            className="btn bg-emerald-600 hover:bg-emerald-500 text-white min-h-[44px] sm:min-h-0 flex items-center gap-1.5 py-2 px-3 sm:py-2 sm:px-3.5 text-xs font-medium border-0 active:scale-95 transition-all shadow-xs"
          >
            <Download className="w-4 h-4 text-white" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* ─── KPI Metrics Cards ────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="glass-card p-3 sm:p-5 relative overflow-hidden group">
          <div className="flex items-center justify-between mb-1 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider truncate">
              {effectiveGroupBy === 'voucher' ? 'Voucher Events' : 'Total Records'}
            </span>
            <div className="p-1.5 sm:p-2 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20 shrink-0">
              <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-2xl font-bold font-mono text-slate-100 tracking-tight truncate">
            {Number(total || 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-400 mt-0.5 sm:mt-1 truncate flex items-center gap-1">
            {effectiveGroupBy === 'voucher' ? (
              <>
                <span className="text-blue-400 font-mono font-medium">
                  {Number(totalMovementsCount || 0).toLocaleString('en-IN')}
                </span>{' '}
                stock lines total
              </>
            ) : (
              <>
                <span className="text-blue-400 font-mono font-medium">{movements.length}</span> on this page
              </>
            )}
          </div>
        </div>

        <div className="glass-card p-3 sm:p-5 relative overflow-hidden group">
          <div className="flex items-center justify-between mb-1 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider truncate">
              Inflow (Page)
            </span>
            <div className="p-1.5 sm:p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
              <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-2xl font-bold font-mono text-emerald-400 tracking-tight truncate">
            +{Number(metrics.inflowUnits || 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-400 mt-0.5 sm:mt-1 truncate">
            Inward units on this page
          </div>
        </div>

        <div className="glass-card p-3 sm:p-5 relative overflow-hidden group">
          <div className="flex items-center justify-between mb-1 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider truncate">
              Outflow (Page)
            </span>
            <div className="p-1.5 sm:p-2 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20 shrink-0">
              <TrendingDown className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-2xl font-bold font-mono text-rose-400 tracking-tight truncate">
            -{Number(metrics.outflowUnits || 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-400 mt-0.5 sm:mt-1 truncate">
            Outward units on this page
          </div>
        </div>

        <div className="glass-card p-3 sm:p-5 relative overflow-hidden group">
          <div className="flex items-center justify-between mb-1 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider truncate">
              Value (Page)
            </span>
            <div className="p-1.5 sm:p-2 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 shrink-0">
              <History className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-2xl font-bold font-mono text-slate-100 tracking-tight truncate">
            {formatCurrency(metrics.totalVal)}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-400 mt-0.5 sm:mt-1 truncate">
            Gross page valuation
          </div>
        </div>
      </div>

      {/* ─── Filter & View Mode Bar ───────────────────────────── */}
      <div className="glass-card p-3.5 sm:p-5 space-y-3 sm:space-y-4">
        {/* Desktop Header with View Mode Segmented Switch */}
        <div className="hidden sm:flex sm:items-center justify-between gap-3 border-b border-slate-700/50 pb-3.5 flex-wrap">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-accent-400" />
            <span className="text-sm font-semibold text-slate-100">Filter Stock Audit Log</span>
            {activeFiltersCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-accent-500/20 text-accent-300 border border-accent-500/30">
                {activeFiltersCount} active
              </span>
            )}
            {hasGranularFilter && viewMode === 'voucher' && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-500/15 text-blue-300 border border-blue-500/30">
                Auto-flat while product/batch filter is active
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Dual View Toggle */}
            <div
              className="inline-flex items-center p-0.5 rounded-xl bg-slate-900 border border-slate-700/70"
              role="group"
              aria-label="Ledger view mode"
            >
              <button
                type="button"
                onClick={() => setParams({ view: 'voucher', page: '1' })}
                disabled={hasGranularFilter}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  effectiveGroupBy === 'voucher'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                } disabled:opacity-45 disabled:cursor-not-allowed`}
                title="Group multi-item invoices, purchases, credit notes & debit notes into expandable rows"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Grouped by Voucher</span>
              </button>
              <button
                type="button"
                onClick={() => setParams({ view: 'none', page: '1' })}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  effectiveGroupBy === 'none'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Show every individual product/batch stock movement row"
              >
                <List className="w-3.5 h-3.5" />
                <span>All Movements</span>
              </button>
            </div>

            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs text-rose-400 hover:text-rose-300 font-medium flex items-center gap-1 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Mobile Header Row */}
        <div className="flex sm:hidden items-center justify-between gap-2 pb-2.5 border-b border-slate-700/50">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-accent-400" />
            <span className="text-xs font-semibold text-slate-100">Stock Filters</span>
            {activeFiltersCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-accent-500/20 text-accent-300 border border-accent-500/30">
                {activeFiltersCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-[11px] text-rose-400 hover:text-rose-300 font-medium flex items-center gap-0.5 px-2 py-1"
              >
                <X className="w-3 h-3" />
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileFiltersExpanded((prev) => !prev)}
              aria-expanded={mobileFiltersExpanded}
              aria-label="Toggle stock filters"
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium border flex items-center gap-1 transition-colors ${
                mobileFiltersExpanded
                  ? 'bg-blue-600 text-white border-blue-500'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              <Filter className="w-3 h-3 pointer-events-none" />
              <span className="pointer-events-none">{mobileFiltersExpanded ? 'Less' : 'More'}</span>
            </button>
          </div>
        </div>

        {/* Mobile View Mode Toggle + Auto-Flat Explanation */}
        <div className="sm:hidden space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-800">
            <button
              type="button"
              onClick={() => setParams({ view: 'voucher', page: '1' })}
              disabled={hasGranularFilter}
              className={`min-h-[44px] rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                effectiveGroupBy === 'voucher' ? 'bg-blue-600 text-white' : 'text-slate-400'
              } disabled:opacity-45`}
            >
              <Layers className="w-3.5 h-3.5" />
              Grouped
            </button>
            <button
              type="button"
              onClick={() => setParams({ view: 'none', page: '1' })}
              className={`min-h-[44px] rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                effectiveGroupBy === 'none' ? 'bg-blue-600 text-white' : 'text-slate-400'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              All Lines
            </button>
          </div>
          {hasGranularFilter && viewMode === 'voucher' && (
            <p className="text-[11px] text-blue-300 bg-blue-500/10 border border-blue-500/25 rounded-lg px-2.5 py-1.5">
              Showing flat movement lines while a Product or Batch filter is active.
            </p>
          )}
        </div>

        {/* Desktop Multi-column Layout (>= sm) */}
        <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
          {/* Product Search Combobox (4 cols) */}
          <div className="lg:col-span-4 relative product-search-container">
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">Product</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
              <input
                type="text"
                className="input pl-9 pr-8 w-full text-sm"
                placeholder="Search by product name..."
                value={productSearchText}
                onChange={(e) => {
                  setProductSearchText(e.target.value);
                  setSearchProductId('');
                  setShowProductDropdown(true);
                  setPage(1);
                }}
                onFocus={() => setShowProductDropdown(true)}
              />
              {productSearchText && (
                <button
                  type="button"
                  aria-label="Clear product search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-100 rounded"
                  onClick={() => {
                    setProductSearchText('');
                    setSearchProductId('');
                    setShowProductDropdown(false);
                    setPage(1);
                  }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              <AnimatePresence>
                {showProductDropdown && productSearchText && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                    style={{ transformOrigin: 'top left' }}
                    className="absolute left-0 right-0 z-50 mt-1.5 bg-slate-900 border border-slate-700/80 rounded-xl shadow-2xl max-h-56 overflow-y-auto divide-y divide-slate-800 will-change-[transform,opacity]"
                  >
                    {isProductSearchLoading && (
                      <div className="px-4 py-3 text-xs text-slate-400 flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                        Searching catalogue...
                      </div>
                    )}

                    {!isProductSearchLoading &&
                      productSearchText.trim().length >= 1 &&
                      productResults.length === 0 && (
                        <div className="px-4 py-3 text-xs text-slate-500 text-center">
                          No products found matching &ldquo;{productSearchText}&rdquo;
                        </div>
                      )}

                    {!isProductSearchLoading &&
                      productResults.map((product) => (
                        <button
                          key={product._id}
                          type="button"
                          onClick={() => {
                            setSearchProductId(product._id);
                            setProductSearchText(product.productName);
                            setShowProductDropdown(false);
                            setPage(1);
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-slate-800/80 transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-400 shrink-0">
                              <Package className="w-3.5 h-3.5" />
                            </div>
                            <div className="truncate">
                              <p className="text-xs font-semibold text-slate-100 truncate">
                                {product.productName}
                              </p>
                              <p className="text-[10px] text-slate-400 truncate">
                                {product.manufacturer || 'General'}
                              </p>
                            </div>
                          </div>
                          <span className="text-[10px] font-medium text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20 shrink-0">
                            {product.effectiveStockQty ?? product.currentStockQty ?? 0}{' '}
                            {product.unit || 'Units'}
                          </span>
                        </button>
                      ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Batch ID Input (3 cols) */}
          <div className="lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">Batch Number</label>
            <div className="relative">
              <input
                type="text"
                className="input w-full text-sm pr-8"
                placeholder="Filter by Batch #..."
                value={searchBatchId}
                onChange={(e) => setSearchBatchId(e.target.value)}
              />
              {searchBatchId && (
                <button
                  type="button"
                  aria-label="Clear batch filter"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-100"
                  onClick={() => {
                    setSearchBatchId('');
                    lastSyncedBatchRef.current = '';
                    setParams({ batchId: '', page: '1' });
                  }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Movement Type Selector (3 cols) */}
          <div className="lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">Transaction Type</label>
            <select
              className="input w-full text-sm bg-slate-900/90"
              value={movementType}
              onChange={(e) => setParams({ type: e.target.value, page: '1' })}
            >
              {MOVEMENT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Date Range Presets / Buttons (2 cols) */}
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">Date Period</label>
            <select
              className="input w-full text-sm bg-slate-900/90"
              value={datePreset}
              onChange={(e) => handleDatePreset(e.target.value)}
            >
              <option value="all">All Time</option>
              <option value="today">Today</option>
              <option value="thisWeek">This Week</option>
              <option value="thisMonth">This Month</option>
            </select>
          </div>
        </div>

        {/* Desktop Custom Date Pickers */}
        <div className="hidden sm:grid sm:grid-cols-2 gap-3 pt-2 border-t border-slate-700/30">
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1 flex items-center gap-1.5">
              <Calendar className="w-3 h-3 text-slate-500" />
              From Date
            </label>
            <input
              type="date"
              className="input w-full text-xs"
              value={dateFrom}
              onChange={(e) => setParams({ dateFrom: e.target.value, datePreset: 'custom', page: '1' })}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1 flex items-center gap-1.5">
              <Calendar className="w-3 h-3 text-slate-500" />
              To Date
            </label>
            <input
              type="date"
              className="input w-full text-xs"
              value={dateTo}
              onChange={(e) => setParams({ dateTo: e.target.value, datePreset: 'custom', page: '1' })}
            />
          </div>
        </div>

        {/* Mobile Layout (< sm) */}
        <div className="sm:hidden space-y-2.5">
          {/* Always Visible Product Combobox on Mobile */}
          <div className="relative product-search-container">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
              <input
                type="text"
                className="input pl-9 pr-9 w-full text-xs min-h-[44px]"
                placeholder="Search by product name..."
                value={productSearchText}
                onChange={(e) => {
                  setProductSearchText(e.target.value);
                  setSearchProductId('');
                  setShowProductDropdown(true);
                  setPage(1);
                }}
                onFocus={() => setShowProductDropdown(true)}
              />
              {productSearchText && (
                <button
                  type="button"
                  aria-label="Clear product search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-100 rounded"
                  onClick={() => {
                    setProductSearchText('');
                    setSearchProductId('');
                    setShowProductDropdown(false);
                    setPage(1);
                  }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              <AnimatePresence>
                {showProductDropdown && productSearchText && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                    style={{ transformOrigin: 'top left' }}
                    className="absolute left-0 right-0 z-50 mt-1.5 bg-slate-900 border border-slate-700/80 rounded-xl shadow-2xl max-h-56 overflow-y-auto divide-y divide-slate-800 will-change-[transform,opacity]"
                  >
                    {isProductSearchLoading && (
                      <div className="px-4 py-3 text-xs text-slate-400 flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                        Searching catalogue...
                      </div>
                    )}

                    {!isProductSearchLoading &&
                      productSearchText.trim().length >= 1 &&
                      productResults.length === 0 && (
                        <div className="px-4 py-3 text-xs text-slate-500 text-center">
                          No products found matching &ldquo;{productSearchText}&rdquo;
                        </div>
                      )}

                    {!isProductSearchLoading &&
                      productResults.map((product) => (
                        <button
                          key={product._id}
                          type="button"
                          onClick={() => {
                            setSearchProductId(product._id);
                            setProductSearchText(product.productName);
                            setShowProductDropdown(false);
                            setPage(1);
                          }}
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-left hover:bg-slate-800/80 transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-400 shrink-0">
                              <Package className="w-3.5 h-3.5" />
                            </div>
                            <div className="truncate">
                              <p className="text-xs font-semibold text-slate-100 truncate">
                                {product.productName}
                              </p>
                              <p className="text-[10px] text-slate-400 truncate">
                                {product.manufacturer || 'General'}
                              </p>
                            </div>
                          </div>
                          <span className="text-[10px] font-medium text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20 shrink-0">
                            {product.effectiveStockQty ?? product.currentStockQty ?? 0}{' '}
                            {product.unit || 'Units'}
                          </span>
                        </button>
                      ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Collapsible Mobile Drawer */}
          <div className={`collapsible-drawer ${mobileFiltersExpanded ? 'expanded' : ''}`}>
            <div className="collapsible-drawer-inner">
              <div className="pt-2 space-y-2.5 border-t border-slate-800">
                <div className="relative">
                  <input
                    type="text"
                    className="input w-full text-xs min-h-[44px] pr-9"
                    placeholder="Filter by Batch #..."
                    value={searchBatchId}
                    onChange={(e) => setSearchBatchId(e.target.value)}
                  />
                  {searchBatchId && (
                    <button
                      type="button"
                      aria-label="Clear batch filter"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-100"
                      onClick={() => {
                        setSearchBatchId('');
                        lastSyncedBatchRef.current = '';
                        setParams({ batchId: '', page: '1' });
                      }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  className="input w-full text-xs min-h-[44px] bg-slate-900/90"
                  value={movementType}
                  onChange={(e) => setParams({ type: e.target.value, page: '1' })}
                >
                  {MOVEMENT_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <select
                  className="input w-full text-xs min-h-[44px] bg-slate-900/90"
                  value={datePreset}
                  onChange={(e) => handleDatePreset(e.target.value)}
                >
                  <option value="all">All Time</option>
                  <option value="today">Today</option>
                  <option value="thisWeek">This Week</option>
                  <option value="thisMonth">This Month</option>
                </select>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    aria-label="From date"
                    className="input w-full text-xs min-h-[44px]"
                    value={dateFrom}
                    onChange={(e) => setParams({ dateFrom: e.target.value, datePreset: 'custom', page: '1' })}
                  />
                  <input
                    type="date"
                    aria-label="To date"
                    className="input w-full text-xs min-h-[44px]"
                    value={dateTo}
                    onChange={(e) => setParams({ dateTo: e.target.value, datePreset: 'custom', page: '1' })}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ─── Ledger Data Table (Desktop) & Cards (Mobile) ─────── */}
      <div className="glass-card overflow-hidden">
        {/* Sub-toolbar when grouped vouchers exist */}
        {!loading && groupIdsOnPage.length > 0 && (
          <div className="px-4 py-2.5 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-400">
              Expand any multi-item voucher to inspect its product &amp; batch breakdown.
            </span>
            <button
              type="button"
              onClick={handleToggleAllGroups}
              className="text-blue-400 hover:text-blue-300 font-medium shrink-0 py-1 px-2"
            >
              {allGroupsExpanded ? 'Collapse all' : `Expand all (${groupIdsOnPage.length})`}
            </button>
          </div>
        )}

        {loading && movements.length === 0 ? (
          <div className="p-12 text-center space-y-4">
            <Loader2 className="w-8 h-8 animate-spin text-blue-400 mx-auto" />
            <p className="text-sm text-slate-400">Loading inventory movements...</p>
          </div>
        ) : movements.length === 0 ? (
          <div className="p-12 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center mx-auto text-slate-500">
              <History className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-100">No Inventory Movements Found</h3>
              <p className="text-sm text-slate-400 max-w-md mx-auto mt-1">
                No stock transactions match your active filters. Try adjusting your search query, type, or date range.
              </p>
            </div>
            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="btn btn-secondary text-xs px-4 py-2 min-h-[44px] sm:min-h-0"
              >
                Clear All Filters
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-800/70 border-b border-slate-700 text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  <tr>
                    <th className="py-3.5 px-4">Date &amp; Time</th>
                    <th className="py-3.5 px-4">Movement &amp; Voucher</th>
                    <th className="py-3.5 px-4">Product / Items</th>
                    <th className="py-3.5 px-4">Batch / Expiry</th>
                    <th className="py-3.5 px-4 text-right">Qty Change</th>
                    <th className="py-3.5 px-4 text-right">Valuation</th>
                    <th className="py-3.5 px-4 text-center">Operator</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-sm">
                  {movements.map((mov) => {
                    const isInflow =
                      mov.direction === 'IN' || (mov.direction ? false : INFLOW_TYPES.has(mov.type));
                    const displayQty = Math.abs(mov.quantity || 0);
                    const config = movementConfig[mov.type] || {
                      label: mov.type?.replace(/_/g, ' ') || 'Movement',
                      color: 'text-slate-300',
                      bg: 'bg-slate-800 border-slate-700',
                      icon: History
                    };
                    const Icon = config.icon;
                    const isMultiGroup = Boolean(mov.isGroup && Array.isArray(mov.items) && mov.items.length > 1);
                    const isExpanded = isMultiGroup && expandedGroups.has(mov._id);

                    const allGroupChildren = isMultiGroup
                      ? loadedExtraChildrenByGroup[mov._id] || mov.items || []
                      : [];
                    const totalGroupCount = mov.totalItemCount ?? mov.lineCount ?? allGroupChildren.length;
                    const visibleLimit = visibleChildCountByGroup[mov._id] || INITIAL_CHILD_VISIBLE;
                    const visibleChildren = allGroupChildren.slice(0, visibleLimit);
                    const remainingHidden = Math.max(0, totalGroupCount - visibleChildren.length);
                    const voucher = resolveRowVoucher(mov);

                    const batchNo = mov.batch?.batchNo || mov.batch?.batchNumber || mov.batchNumber;
                    const hasBatch = batchNo && batchNo !== 'UNNAMED';
                    const expiryDate = mov.batch?.expiryDate || mov.expiryDate;
                    const freeLineCount = Math.max(0, (mov.lineCount || 0) - (mov.batchedCount || 0));

                    return (
                      <Fragment key={mov._id}>
                        <tr
                          onClick={isMultiGroup ? () => toggleGroup(mov._id) : undefined}
                          className={`transition-colors group ${
                            isMultiGroup
                              ? isExpanded
                                ? 'bg-slate-800/60 cursor-pointer'
                                : 'hover:bg-slate-800/45 cursor-pointer'
                              : 'hover:bg-slate-800/40'
                          }`}
                        >
                          {/* Date & Time */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex flex-col">
                              <span className="font-medium text-slate-100 text-xs">
                                {formatDate(mov.createdAt)}
                              </span>
                              <span className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                                <Clock className="w-3 h-3 text-slate-500" />
                                {formatTime(mov.createdAt)}
                              </span>
                            </div>
                          </td>

                          {/* Movement Type Pill & Linked Source Voucher */}
                          <td className="py-3 px-4">
                            <div className="flex flex-col items-start gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${config.bg} ${config.color}`}
                              >
                                <Icon className="w-3.5 h-3.5 shrink-0" />
                                {config.label}
                              </span>
                              {renderVoucherPill(mov)}
                            </div>
                          </td>

                          {/* Product OR Multi-Item Voucher Summary (keyboard-accessible button) */}
                          <td className="py-3 px-4">
                            {isMultiGroup ? (
                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleGroup(mov._id);
                                }}
                                className="flex items-start gap-2 max-w-xs text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg p-1 -m-1"
                              >
                                <span
                                  className={`mt-0.5 p-1 rounded-md bg-slate-800 border border-slate-700 text-slate-300 transition-transform duration-150 shrink-0 ${
                                    isExpanded ? 'rotate-90 text-blue-400 border-blue-500/40' : ''
                                  }`}
                                >
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </span>
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-slate-100 flex items-center gap-1.5 flex-wrap">
                                    <span>{totalGroupCount} stock lines</span>
                                    {mov.uniqueProductCount > 0 && mov.uniqueProductCount !== totalGroupCount && (
                                      <span className="text-[10px] font-normal text-slate-400">
                                        ({mov.uniqueProductCount} products)
                                      </span>
                                    )}
                                  </p>
                                  {Array.isArray(mov.productPreview) && mov.productPreview.length > 0 && (
                                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                                      {mov.productPreview.join(', ')}
                                      {mov.uniqueProductCount > mov.productPreview.length
                                        ? ` +${mov.uniqueProductCount - mov.productPreview.length} more`
                                        : ''}
                                    </p>
                                  )}
                                </div>
                              </button>
                            ) : mov.product?._id ? (
                              <Link
                                to={`/products/${mov.product._id}`}
                                state={{ from: currentPath }}
                                className="group-hover:text-blue-400 text-slate-200 font-medium text-xs flex items-center gap-2 transition-colors max-w-xs truncate"
                              >
                                <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="truncate">{mov.product.productName || 'Unnamed Product'}</span>
                              </Link>
                            ) : (
                              <span className="text-slate-400 text-xs flex items-center gap-2">
                                <Package className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                <span>{mov.productName || '-'}</span>
                              </span>
                            )}
                          </td>

                          {/* Batch & Expiry */}
                          <td className="py-3 px-4">
                            {isMultiGroup ? (
                              mov.batchedCount > 0 ? (
                                <span className="text-[11px] font-mono text-slate-300 bg-slate-800/70 px-2 py-0.5 rounded border border-slate-700/60">
                                  {mov.batchedCount} batched
                                  {freeLineCount > 0 ? ` · ${freeLineCount} free` : ''}
                                </span>
                              ) : (
                                <span className="text-xs text-slate-500 italic">No Batch</span>
                              )
                            ) : hasBatch ? (
                              <div className="flex flex-col">
                                <span className="text-xs font-mono font-medium text-slate-300">{batchNo}</span>
                                {expiryDate && (
                                  <span className="text-[10px] text-slate-400">
                                    Exp: {formatDate(expiryDate)}
                                  </span>
                                )}
                                {mov.substitutionReason && (
                                  <span
                                    className="text-[10px] text-amber-400 truncate max-w-[160px]"
                                    title={`Batch substitution reason: ${mov.substitutionReason}`}
                                  >
                                    Substituted: {mov.substitutionReason}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-500 italic">No Batch</span>
                            )}
                          </td>

                          {/* Quantity Change */}
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <span
                              className={`inline-flex items-center font-bold px-2.5 py-1 rounded-lg text-xs font-mono ${
                                isInflow
                                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                  : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                              }`}
                            >
                              {isInflow ? `+${displayQty}` : `-${displayQty}`}
                            </span>
                          </td>

                          {/* Valuation */}
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex flex-col items-end">
                              <span className="font-mono font-semibold text-xs text-slate-200">
                                {formatCurrency(mov.totalValue ?? Math.abs((mov.quantity || 0) * (mov.rate || 0)))}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400">
                                {isMultiGroup
                                  ? `${totalGroupCount} lines`
                                  : `@${formatCurrency(mov.rate ?? mov.unitValue ?? 0)}/unit`}
                              </span>
                            </div>
                          </td>

                          {/* Operator / CreatedBy */}
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 bg-slate-800/60 px-2 py-0.5 rounded border border-slate-700/50">
                              <UserCheck className="w-3 h-3 text-slate-500" />
                              {mov.createdBy?.name || 'System'}
                            </span>
                          </td>
                        </tr>

                        {/* Progressively Capped Child Lines for Multi-Item Voucher */}
                        {isExpanded &&
                          visibleChildren.map((child, idx) => {
                            const cInflow =
                              child.direction === 'IN' ||
                              (child.direction ? false : INFLOW_TYPES.has(child.type));
                            const cQty = Math.abs(child.quantity || 0);
                            const cBatchNo = child.batch?.batchNo || child.batch?.batchNumber || child.batchNumber;
                            const cHasBatch = cBatchNo && cBatchNo !== 'UNNAMED';
                            const cExpiry = child.batch?.expiryDate || child.expiryDate;

                            return (
                              <tr
                                key={child._id || `${mov._id}-c-${idx}`}
                                className="bg-slate-950/70 hover:bg-slate-900/70 text-xs"
                              >
                                <td className="py-2 px-4 pl-8 text-slate-500 font-mono text-[11px] border-l-2 border-l-blue-500/50">
                                  #{idx + 1}
                                </td>
                                <td className="py-2 px-4 text-[11px] text-slate-500">Line item</td>
                                <td className="py-2 px-4">
                                  {child.product?._id ? (
                                    <Link
                                      to={`/products/${child.product._id}`}
                                      state={{ from: currentPath }}
                                      className="text-slate-200 hover:text-blue-400 font-medium inline-flex items-center gap-1.5 max-w-xs truncate"
                                    >
                                      <Package className="w-3 h-3 text-slate-500 shrink-0" />
                                      <span className="truncate">
                                        {child.product.productName || 'Unnamed Product'}
                                      </span>
                                    </Link>
                                  ) : (
                                    <span className="text-slate-400">{child.productName || '-'}</span>
                                  )}
                                </td>
                                <td className="py-2 px-4">
                                  {cHasBatch ? (
                                    <div className="flex flex-col">
                                      <span className="font-mono text-slate-300">{cBatchNo}</span>
                                      {cExpiry && (
                                        <span className="text-[10px] text-slate-400">
                                          Exp: {formatDate(cExpiry)}
                                        </span>
                                      )}
                                      {child.substitutionReason && (
                                        <span className="text-[10px] text-amber-400 truncate max-w-[160px]">
                                          Sub: {child.substitutionReason}
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-slate-500 italic">No Batch</span>
                                  )}
                                </td>
                                <td className="py-2 px-4 text-right font-mono font-semibold">
                                  <span className={cInflow ? 'text-emerald-400' : 'text-rose-400'}>
                                    {cInflow ? `+${cQty}` : `-${cQty}`}
                                  </span>
                                </td>
                                <td className="py-2 px-4 text-right font-mono">
                                  <div className="flex flex-col items-end">
                                    <span className="text-slate-200">
                                      {formatCurrency(
                                        child.totalValue ?? Math.abs((child.quantity || 0) * (child.rate || 0))
                                      )}
                                    </span>
                                    <span className="text-[10px] text-slate-500">
                                      @{formatCurrency(child.rate ?? 0)}/unit
                                    </span>
                                  </div>
                                </td>
                                <td className="py-2 px-4 text-center text-[10px] text-slate-500">—</td>
                              </tr>
                            );
                          })}

                        {/* Progressive Load More / Open Voucher Footer for Large Groups */}
                        {isExpanded && remainingHidden > 0 && (
                          <tr className="bg-slate-950/90 text-xs">
                            <td
                              colSpan={7}
                              className="py-2.5 px-4 pl-8 border-l-2 border-l-blue-500/50"
                            >
                              <div className="flex items-center justify-between gap-3 flex-wrap">
                                <span className="text-slate-400">
                                  Showing {visibleChildren.length} of {totalGroupCount} stock lines
                                </span>
                                <div className="flex items-center gap-3">
                                  {visibleChildren.length < 100 && (
                                    <button
                                      type="button"
                                      disabled={loadingChildrenGroupId === mov._id}
                                      onClick={() => handleShowMoreChildren(mov)}
                                      className="text-blue-400 hover:text-blue-300 font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                                    >
                                      {loadingChildrenGroupId === mov._id && (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      )}
                                      Show next {Math.min(CHILD_CHUNK_STEP, remainingHidden)} ({remainingHidden} remaining)
                                    </button>
                                  )}
                                  {voucher?.url && (
                                    <Link
                                      to={voucher.url}
                                      state={{ from: currentPath }}
                                      className="text-amber-400 hover:text-amber-300 font-medium inline-flex items-center gap-1"
                                    >
                                      Open full voucher
                                      <ExternalLink className="w-3 h-3" />
                                    </Link>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Compact Cards (< md) */}
            <div className="md:hidden divide-y divide-slate-800/80">
              {movements.map((mov) => {
                const isInflow =
                  mov.direction === 'IN' || (mov.direction ? false : INFLOW_TYPES.has(mov.type));
                const displayQty = Math.abs(mov.quantity || 0);
                const config = movementConfig[mov.type] || {
                  label: mov.type?.replace(/_/g, ' ') || 'Movement',
                  color: 'text-slate-300',
                  bg: 'bg-slate-800 border-slate-700',
                  icon: History
                };
                const Icon = config.icon;
                const isMultiGroup = Boolean(mov.isGroup && Array.isArray(mov.items) && mov.items.length > 1);
                const isExpanded = isMultiGroup && expandedGroups.has(mov._id);
                const allGroupChildren = isMultiGroup
                  ? loadedExtraChildrenByGroup[mov._id] || mov.items || []
                  : [];
                const totalGroupCount = mov.totalItemCount ?? mov.lineCount ?? allGroupChildren.length;
                const visibleLimit = visibleChildCountByGroup[mov._id] || INITIAL_CHILD_VISIBLE;
                const visibleChildren = allGroupChildren.slice(0, visibleLimit);
                const remainingHidden = Math.max(0, totalGroupCount - visibleChildren.length);
                const voucher = resolveRowVoucher(mov);

                const batchNo = mov.batch?.batchNo || mov.batch?.batchNumber || mov.batchNumber;
                const hasBatch = batchNo && batchNo !== 'UNNAMED';

                return (
                  <div key={mov._id} className="p-3.5 space-y-2.5">
                    {/* Top Row: Type + Qty */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1.5 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${config.bg} ${config.color}`}
                        >
                          <Icon className="w-3 h-3 shrink-0" />
                          {config.label}
                        </span>
                        {renderVoucherPill(mov)}
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`inline-flex items-center font-bold px-2 py-0.5 rounded-lg text-xs font-mono ${
                            isInflow
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                          }`}
                        >
                          {isInflow ? `+${displayQty}` : `-${displayQty}`}
                        </span>
                        <p className="font-mono font-semibold text-xs text-slate-200 mt-1">
                          {formatCurrency(mov.totalValue ?? Math.abs((mov.quantity || 0) * (mov.rate || 0)))}
                        </p>
                      </div>
                    </div>

                    {/* Product / Group Accordion Trigger */}
                    {isMultiGroup ? (
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => toggleGroup(mov._id)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-800/60 border border-slate-700/60 flex items-center justify-between gap-2 text-left"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-100">
                            {totalGroupCount} stock lines
                            {mov.uniqueProductCount ? ` · ${mov.uniqueProductCount} products` : ''}
                          </p>
                          {Array.isArray(mov.productPreview) && mov.productPreview.length > 0 && (
                            <p className="text-[11px] text-slate-400 truncate mt-0.5">
                              {mov.productPreview.join(', ')}
                            </p>
                          )}
                        </div>
                        <ChevronRight
                          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
                            isExpanded ? 'rotate-90 text-blue-400' : ''
                          }`}
                        />
                      </button>
                    ) : (
                      <div className="flex items-center justify-between gap-2 text-xs">
                        {mov.product?._id ? (
                          <Link
                            to={`/products/${mov.product._id}`}
                            state={{ from: currentPath }}
                            className="text-slate-100 font-medium truncate hover:text-blue-400"
                          >
                            {mov.product.productName || 'Unnamed Product'}
                          </Link>
                        ) : (
                          <span className="text-slate-300 truncate">{mov.productName || '-'}</span>
                        )}
                        <span className="font-mono text-[11px] text-slate-400 shrink-0">
                          {hasBatch ? batchNo : 'No Batch'}
                        </span>
                      </div>
                    )}

                    {/* Expanded Child Breakdown on Mobile (Progressively Capped) */}
                    {isExpanded && (
                      <div className="rounded-xl bg-slate-950/70 border border-slate-800 divide-y divide-slate-800/80">
                        {visibleChildren.map((child, idx) => {
                          const cInflow =
                            child.direction === 'IN' || (child.direction ? false : INFLOW_TYPES.has(child.type));
                          const cQty = Math.abs(child.quantity || 0);
                          const cBatchNo = child.batch?.batchNo || child.batch?.batchNumber;
                          const cHasBatch = cBatchNo && cBatchNo !== 'UNNAMED';
                          return (
                            <div
                              key={child._id || `${mov._id}-mc-${idx}`}
                              className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                {child.product?._id ? (
                                  <Link
                                    to={`/products/${child.product._id}`}
                                    state={{ from: currentPath }}
                                    className="text-slate-200 font-medium truncate block hover:text-blue-400"
                                  >
                                    {child.product.productName || 'Unnamed Product'}
                                  </Link>
                                ) : (
                                  <span className="text-slate-300 truncate block">{child.productName || '-'}</span>
                                )}
                                <span className="text-[10px] font-mono text-slate-400">
                                  {cHasBatch ? cBatchNo : 'No Batch'} · @{formatCurrency(child.rate ?? 0)}/unit
                                </span>
                              </div>
                              <div className="text-right font-mono shrink-0">
                                <span className={`font-semibold ${cInflow ? 'text-emerald-400' : 'text-rose-400'}`}>
                                  {cInflow ? `+${cQty}` : `-${cQty}`}
                                </span>
                                <p className="text-[11px] text-slate-300">
                                  {formatCurrency(
                                    child.totalValue ?? Math.abs((child.quantity || 0) * (child.rate || 0))
                                  )}
                                </p>
                              </div>
                            </div>
                          );
                        })}

                        {remainingHidden > 0 && (
                          <div className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                            {visibleChildren.length < 100 ? (
                              <button
                                type="button"
                                disabled={loadingChildrenGroupId === mov._id}
                                onClick={() => handleShowMoreChildren(mov)}
                                className="min-h-[36px] text-blue-400 font-medium inline-flex items-center gap-1.5"
                              >
                                {loadingChildrenGroupId === mov._id && (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                )}
                                Show +{Math.min(CHILD_CHUNK_STEP, remainingHidden)} ({remainingHidden} left)
                              </button>
                            ) : (
                              <span className="text-slate-400">{remainingHidden} more lines</span>
                            )}
                            {voucher?.url && (
                              <Link
                                to={voucher.url}
                                state={{ from: currentPath }}
                                className="min-h-[36px] inline-flex items-center gap-1 text-amber-400 font-medium"
                              >
                                Open voucher
                                <ExternalLink className="w-3 h-3" />
                              </Link>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Meta Footer */}
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="font-mono">
                        {formatDate(mov.createdAt)} · {formatTime(mov.createdAt)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <UserCheck className="w-3 h-3 text-slate-500" />
                        {mov.createdBy?.name || 'System'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* ─── Pagination Footer ────────────────────────────── */}
        {!loading && total > 0 && (
          <div className="p-4 border-t border-slate-800/80 bg-slate-900/30 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-slate-400">
              Showing <span className="font-semibold text-slate-300">{(page - 1) * limit + 1}</span> to{' '}
              <span className="font-semibold text-slate-300">{Math.min(page * limit, total)}</span> of{' '}
              <span className="font-semibold text-slate-300">{total}</span>{' '}
              {effectiveGroupBy === 'voucher' ? 'voucher events' : 'movements'}
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn btn-secondary py-2 px-3.5 min-h-[44px] sm:min-h-0 sm:py-1.5 sm:px-3 text-xs flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>

              <span className="px-3 py-1.5 text-xs font-semibold text-slate-300 bg-slate-800 rounded-lg border border-slate-700">
                Page {page} of {totalPages}
              </span>

              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="btn btn-secondary py-2 px-3.5 min-h-[44px] sm:min-h-0 sm:py-1.5 sm:px-3 text-xs flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ─── Unified Export Modal (Inherits Active Period Scope) ─── */}
      <ExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        onExport={handleExport}
        entityType="inventory-movements"
        isExporting={isExporting}
        showDateRange={true}
        defaultPreset={exportDefaultPreset}
        initialDateRange={
          dateFrom || dateTo
            ? { startDate: dateFrom, endDate: dateTo, preset: exportDefaultPreset }
            : undefined
        }
      />
    </motion.div>
  );
}
