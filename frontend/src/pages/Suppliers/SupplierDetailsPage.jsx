import { useMemo, useState } from 'react';
import { useParams, useNavigate, Link, useLocation, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Phone,
  FileText,
  Plus,
  TrendingUp,
  Calendar,
  Package,
  IndianRupee,
  CheckCircle,
  Printer,
  XCircle,
  Wallet,
  CreditCard,
  Clock,
  BookOpen,
  Edit3,
  Truck,
  Eye,
  ArrowUpRight,
  ArrowDownLeft,
  RefreshCw,
  ShoppingBag,
  Filter,
  RotateCcw
} from 'lucide-react';
import { supplierService } from '../../services/suppliers/supplierService';
import purchaseService from '../../services/purchaseService';
import debitNoteService from '../../services/debitNoteService';
import { formatCurrency, formatDate, formatPhone } from '../../utils/formatters';
import { getISTTodayYMD } from '../../utils/paiseMath';
import SupplierFormModal from '../../components/Suppliers/SupplierFormModal';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { invalidateCachePattern, useMotionConfig, useFirstVisit, useMediaQuery, useSWR } from '../../hooks';
import { VirtualizedList } from '../../components/Common/VirtualizedList';
import ScrollAffordanceContainer from '../../components/Common/ScrollAffordanceContainer';
import SupplierDetailsPageSkeleton from './SupplierDetailsPageSkeleton';
import PrintDialog from '../../features/documentPrinting/components/PrintDialog';
import LedgerDocument from '../../features/documentPrinting/renderers/LedgerDocument';
import { resolveDocumentPrintFormat, DOCUMENT_TYPES } from '../../features/documentPrinting/formats/documentPrintFormats';

const getISTInitialFY = () => {
  const todayYMD = getISTTodayYMD();
  const [y, m] = todayYMD.split('-').map(Number);
  const fyStartYear = m >= 4 ? y : y - 1;
  return {
    startDate: `${fyStartYear}-04-01`,
    endDate: `${fyStartYear + 1}-03-31`,
    sortOrder: 'asc'
  };
};

/* ─────────────────────────────────────────────────────────────
   Mobile-only collapsible wrapper using unified LedgerDocument renderer
───────────────────────────────────────────────────────────── */
function MobilePrintPreview({ admin, supplier, ledgerData, filters, format }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lg:hidden no-print mt-4 px-1">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 min-h-[44px] rounded-xl bg-slate-800/80 border border-slate-700/50 text-slate-200 text-sm font-medium active:scale-95 transition-transform no-print"
      >
        <span className="flex items-center gap-2">
          <Printer className="w-4 h-4 text-blue-400" />
          Print Preview
        </span>
        <span className="text-xs text-slate-400">{open ? '▲ Hide' : '▼ Show'}</span>
      </button>

      {open && (
        <div className="mt-3 rounded-xl border border-slate-700/50 overflow-x-auto bg-white shadow-lg" style={{ WebkitOverflowScrolling: 'touch' }}>
          <div style={{ width: '210mm', fontSize: '11px', color: '#000', padding: '2mm' }}>
            <LedgerDocument
              party={supplier}
              partyType="supplier"
              ledgerEntries={ledgerData.ledger || []}
              summary={ledgerData.summary || {}}
              dateRange={filters}
              format={format}
              admin={admin}
            />
          </div>
        </div>
      )}
    </div>
  );
}

const VALID_TABS = new Set(['purchases', 'debit-notes', 'ledger', 'profile']);

export default function SupplierDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const backPath = location.state?.from || '/suppliers';
  const { user, isAdmin, admin, hasPermission } = useAuth();
  const { showToast } = useToast();
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const motionConfig = useMotionConfig();
  const isFirstVisit = useFirstVisit('supplier-details');

  const urlTab = searchParams.get('tab');
  const activeTab = VALID_TABS.has(urlTab) ? urlTab : 'purchases';
  const setActiveTab = (tabId) => {
    const next = new URLSearchParams(searchParams);
    if (tabId === 'purchases') next.delete('tab');
    else next.set('tab', tabId);
    setSearchParams(next, { replace: true });
  };

  const [purchaseStatusFilter, setPurchaseStatusFilter] = useState('all');
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [reactivating, setReactivating] = useState(false);

  const [ledgerFilters, setLedgerFilters] = useState(getISTInitialFY);

  // SWR: Supplier Details & Summary
  const { data: supplierData, isLoading: supplierLoading, mutate: mutateSupplier } = useSWR(
    `supplier-${id}`,
    () => supplierService.getSupplier(id),
    { ttl: 5 * 60 * 1000 }
  );

  // SWR: Supplier Purchases List
  const { data: purchasesData } = useSWR(
    `supplier-purchases-${id}`,
    () => purchaseService.getPurchases({ supplierId: id, limit: 100 }),
    { ttl: 5 * 60 * 1000 }
  );

  // SWR: Supplier Debit Notes List
  const { data: debitNotesData } = useSWR(
    `supplier-debit-notes-${id}`,
    () => debitNoteService.getDebitNotesBySupplier(id, { limit: 100 }),
    { ttl: 5 * 60 * 1000 }
  );

  // SWR: Supplier Ledger (race-safe & auto-invalidates on purchase / debit-note mutations)
  const {
    data: ledgerRes,
    isLoading: ledgerInitialLoading,
    isValidating: ledgerValidating,
    mutate: mutateLedger
  } = useSWR(
    activeTab === 'ledger' && id
      ? `supplier-ledger-${id}-${ledgerFilters.startDate}-${ledgerFilters.endDate}-${ledgerFilters.sortOrder}`
      : null,
    () => supplierService.getSupplierLedger(id, ledgerFilters),
    { ttl: 30 * 1000 }
  );

  const ledgerData = useMemo(
    () => ({
      ledger: ledgerRes?.ledger || [],
      summary: ledgerRes?.summary || null
    }),
    [ledgerRes]
  );
  const ledgerLoading = ledgerInitialLoading && ledgerData.ledger.length === 0;
  const ledgerRefreshing = ledgerValidating;
  const loadLedger = () => mutateLedger();

  const supplier = supplierData?.supplier || null;
  const summary = supplierData?.summary || {
    purchaseCount: 0,
    totalPurchases: 0,
    debitNoteCount: 0,
    totalDebitNotes: 0,
    netPurchases: 0,
    openingBalance: 0,
    balance: 0,
    balanceBasis: 'COMMERCIAL_ADJUSTED'
  };

  const allPurchases = purchasesData?.purchases || [];
  const supplierDebitNotes = debitNotesData?.debitNotes || [];

  const filteredPurchases = useMemo(() => {
    if (purchaseStatusFilter === 'all') return allPurchases;
    return allPurchases.filter(p => p.status === purchaseStatusFilter);
  }, [allPurchases, purchaseStatusFilter]);

  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const configuredFormat = resolveDocumentPrintFormat(
    user?.preferences || admin?.preferences,
    DOCUMENT_TYPES.SUPPLIER_LEDGER
  );

  const handlePrintLedger = () => {
    setShowPrintDialog(true);
  };

  const handleReactivate = async () => {
    if (!supplier || reactivating) return;
    setReactivating(true);
    try {
      await supplierService.updateSupplier(supplier._id, {
        ...supplier,
        isActive: true
      });
      mutateSupplier();
      invalidateCachePattern('suppliers');
      showToast('Supplier reactivated successfully', 'success');
    } catch (err) {
      showToast('Failed to reactivate supplier', 'error');
    } finally {
      setReactivating(false);
    }
  };

  // Quick Preset Handlers (IST anchored)
  const handleSetCurrentFY = () => {
    setLedgerFilters(getISTInitialFY());
  };

  const handleSetThisMonth = () => {
    const todayYMD = getISTTodayYMD();
    const [year, monthNum] = todayYMD.split('-').map(Number);
    const month = String(monthNum).padStart(2, '0');
    const lastDay = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
    setLedgerFilters(prev => ({
      ...prev,
      startDate: `${year}-${month}-01`,
      endDate: `${year}-${month}-${String(lastDay).padStart(2, '0')}`
    }));
  };

  const handleSetLast30Days = () => {
    const todayYMD = getISTTodayYMD();
    const [y, m, d] = todayYMD.split('-').map(Number);
    const prior = new Date(Date.UTC(y, m - 1, d - 30));
    const priorYMD = `${prior.getUTCFullYear()}-${String(prior.getUTCMonth() + 1).padStart(2, '0')}-${String(prior.getUTCDate()).padStart(2, '0')}`;
    setLedgerFilters(prev => ({
      ...prev,
      startDate: priorYMD,
      endDate: todayYMD
    }));
  };

  const handleSetAllTime = () => {
    const todayYMD = getISTTodayYMD();
    setLedgerFilters(prev => ({
      ...prev,
      startDate: '2020-01-01',
      endDate: todayYMD
    }));
  };

  const shouldAnimate = motionConfig.shouldAnimate;

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: shouldAnimate ? 0.08 : 0,
        delayChildren: shouldAnimate ? 0.1 : 0
      }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 15 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.25 }
    }
  };

  const statusConfig = {
    COMPLETED: { icon: CheckCircle, class: 'badge-success', color: 'text-emerald-400' },
    CANCELLED: { icon: XCircle, class: 'badge-danger', color: 'text-rose-400' },
    DRAFT: { icon: Clock, class: 'badge-warning', color: 'text-amber-400' }
  };

  const paymentConfig = {
    Cash: { class: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30', icon: Wallet },
    Credit: { class: 'bg-amber-500/20 text-amber-400 border-amber-500/30', icon: CreditCard },
    UPI: { class: 'bg-blue-500/20 text-blue-400 border-blue-500/30', icon: IndianRupee },
    Bank: { class: 'bg-purple-500/20 text-purple-400 border-purple-500/30', icon: IndianRupee }
  };

  const tabs = [
    { id: 'purchases', label: 'Purchases', icon: FileText, count: allPurchases.length },
    { id: 'debit-notes', label: 'Debit Notes', icon: RotateCcw, count: supplierDebitNotes.length },
    { id: 'ledger', label: 'Ledger', icon: BookOpen, count: null },
    { id: 'profile', label: 'Profile & Info', icon: Truck, count: null }
  ];

  if (supplierLoading) {
    return <SupplierDetailsPageSkeleton />;
  }

  if (!supplier) {
    return (
      <div className="glass-card p-12 text-center text-slate-400 max-w-lg mx-auto mt-12">
        <XCircle className="w-16 h-16 text-rose-500 mx-auto mb-4" />
        <h2 className="text-xl font-bold text-slate-100 mb-2">Supplier Not Found</h2>
        <p className="text-sm text-slate-400 mb-6">The requested supplier does not exist or has been removed.</p>
        <Link to={backPath} className="btn btn-primary inline-flex items-center gap-2">
          <ArrowLeft className="w-4 h-4" />
          Back to Suppliers
        </Link>
      </div>
    );
  }

  const [istY, istM] = getISTTodayYMD().split('-').map(Number);
  const currentYear = istM >= 4 ? istY : istY - 1;

  return (
    <>
      <motion.div
        variants={containerVariants}
        initial={isFirstVisit ? 'hidden' : false}
        animate="visible"
        className="space-y-6 no-print"
      >
        {/* Top Header Card */}
        <motion.div variants={itemVariants} className="glass-card p-6 relative overflow-hidden">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => navigate(backPath)}
                className="p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition-colors"
                title="Back to Suppliers"
                aria-label="Back to Suppliers"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl sm:text-3xl font-bold text-slate-100 tracking-tight">{supplier.name}</h1>
                  {supplier.isActive === false ? (
                    <span className="badge badge-danger text-xs">Inactive</span>
                  ) : (
                    <span className="badge badge-success text-xs">Active</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-slate-400">
                  {supplier.contactPerson && (
                    <span className="flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5 text-blue-400" />
                      {supplier.contactPerson}
                    </span>
                  )}
                  {supplier.phone && (
                    <span className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-emerald-400" />
                      {formatPhone(supplier.phone)}
                    </span>
                  )}
                  {supplier.gstin && (
                    <span className="flex items-center gap-1.5 font-mono">
                      <FileText className="w-3.5 h-3.5 text-purple-400" />
                      {supplier.gstin}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 w-full md:w-auto justify-end flex-wrap">
              {supplier.isActive === false ? (
                (isAdmin || hasPermission('suppliers', 'edit')) && (
                  <button
                    onClick={handleReactivate}
                    disabled={reactivating}
                    className="btn btn-secondary text-sm flex items-center gap-2"
                  >
                    <RefreshCw className={`w-4 h-4 ${reactivating ? 'animate-spin' : ''}`} />
                    Reactivate Supplier
                  </button>
                )
              ) : (
                <>
                  {(isAdmin || hasPermission('purchases', 'create')) && (
                    <Link
                      to={`/purchases/new?supplierId=${supplier._id}`}
                      className="btn btn-primary text-sm flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" />
                      New Purchase
                    </Link>
                  )}
                  {(isAdmin || hasPermission('suppliers', 'edit')) && (
                    <button
                      onClick={() => setIsEditModalOpen(true)}
                      className="btn btn-secondary text-sm flex items-center gap-2"
                    >
                      <Edit3 className="w-4 h-4" />
                      Edit Supplier
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </motion.div>

        {/* 4 Summary Stats Cards */}
        <motion.div variants={itemVariants} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="glass-card p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400 uppercase tracking-wider mb-1 font-semibold">Completed Purchases</p>
                <p className="text-2xl font-bold font-mono text-slate-100">{summary.purchaseCount}</p>
                {(summary.debitNoteCount || 0) > 0 && (
                  <p className="text-xs text-amber-400 font-medium mt-1">
                    {summary.debitNoteCount} Issued Debit Note{summary.debitNoteCount === 1 ? '' : 's'}
                  </p>
                )}
              </div>
              <div className="p-3 bg-blue-500/20 text-blue-400 rounded-xl shrink-0">
                <Package className="w-6 h-6" />
              </div>
            </div>
          </div>

          <div className="glass-card p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400 uppercase tracking-wider mb-1 font-semibold">Total Purchased (₹)</p>
                <p className="text-2xl font-bold font-mono text-emerald-400">{formatCurrency(summary.totalPurchases)}</p>
                {(summary.totalDebitNotes || 0) > 0 && (
                  <p className="text-xs font-mono text-amber-400 mt-1">
                    Returns: -{formatCurrency(summary.totalDebitNotes)}
                  </p>
                )}
              </div>
              <div className="p-3 bg-emerald-500/20 text-emerald-400 rounded-xl shrink-0">
                <IndianRupee className="w-6 h-6" />
              </div>
            </div>
          </div>

          <div className="glass-card p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400 uppercase tracking-wider mb-1 font-semibold">Opening Balance</p>
                <p className="text-2xl font-bold font-mono text-amber-400">{formatCurrency(summary.openingBalance)}</p>
              </div>
              <div className="p-3 bg-amber-500/20 text-amber-400 rounded-xl shrink-0">
                <CreditCard className="w-6 h-6" />
              </div>
            </div>
          </div>

          <div
            className="glass-card p-5"
            title="Commercial adjusted payable (Opening Balance + Completed Purchases - Issued Debit Notes). Statutory GST ITC depends on Supplier Credit Note."
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-slate-400 uppercase tracking-wider mb-1 font-semibold">Net Payable (Commercial)</p>
                <p className={`text-2xl font-bold font-mono ${summary.balance > 0 ? 'text-teal-400' : 'text-slate-200'}`}>
                  {formatCurrency(Math.abs(summary.balance || 0))}
                  <span className="text-xs font-sans font-semibold ml-1.5 text-slate-400">
                    {(summary.balance || 0) >= 0 ? '(Cr — Payable)' : '(Dr — Advance)'}
                  </span>
                </p>
                <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                  Commercial adjusted · GST ITC per supplier Credit Note
                </p>
              </div>
              <div className="p-3 bg-teal-500/20 text-teal-400 rounded-xl shrink-0">
                <TrendingUp className="w-6 h-6" />
              </div>
            </div>
          </div>
        </motion.div>

        {/* Tab Navigation with Scroll Affordance */}
        <motion.div variants={itemVariants}>
          <ScrollAffordanceContainer innerClassName="flex border-b border-slate-700/50 gap-2 pb-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-5 py-3 min-h-[44px] text-sm font-semibold rounded-t-xl transition-all border-b-2 whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'border-blue-500 text-blue-400 bg-blue-500/10'
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                }`}
              >
                <tab.icon className="w-4 h-4" />
                {tab.label}
                {tab.count !== null && (
                  <span className={`text-xs px-2 py-0.5 rounded-full ${
                    activeTab === tab.id ? 'bg-blue-500/20 text-blue-300' : 'bg-slate-800 text-slate-400'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </ScrollAffordanceContainer>
        </motion.div>

        {/* Tab Content */}
        <AnimatePresence mode="wait">
          {/* TAB 1: PURCHASES */}
          {activeTab === 'purchases' && (
            <motion.div
              key="purchases-tab"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              {/* Status Filter Bar */}
              <div className="flex items-center justify-between gap-4 flex-wrap bg-slate-900/50 p-3 rounded-xl border border-slate-800">
                <div className="flex items-center gap-2">
                  {['all', 'COMPLETED', 'CANCELLED'].map((st) => (
                    <button
                      key={st}
                      onClick={() => setPurchaseStatusFilter(st)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all ${
                        purchaseStatusFilter === st
                          ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                          : 'bg-slate-800 text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-slate-400">
                  Showing {filteredPurchases.length} of {allPurchases.length} purchases
                </p>
              </div>

              {filteredPurchases.length === 0 ? (
                <div className="glass-card p-12 text-center text-slate-400">
                  <Package className="w-12 h-12 text-slate-600 mx-auto mb-3" />
                  <p className="text-lg">No purchases recorded for this supplier</p>
                  {(isAdmin || hasPermission('purchases', 'create')) && (
                    <Link
                      to={`/purchases/new?supplierId=${supplier._id}`}
                      className="btn btn-primary inline-flex items-center gap-2 mt-4"
                    >
                      <Plus className="w-4 h-4" />
                      Create First Purchase
                    </Link>
                  )}
                </div>
              ) : isDesktop ? (
                /* Desktop Table */
                <div className="glass-card w-full overflow-x-auto overflow-y-hidden" data-horizontal-table-scroll="true">
                  <div className="min-w-[750px]">
                    <div className="grid grid-cols-[130px_110px_130px_90px_130px_120px_110px_100px] items-center px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-700/50 bg-slate-800/50">
                      <div>Purchase #</div>
                      <div>Date</div>
                      <div>Bill / Ref #</div>
                      <div>Items</div>
                      <div>Amount</div>
                      <div>Payment</div>
                      <div>Status</div>
                      <div className="text-right">Action</div>
                    </div>
                    <div>
                      <VirtualizedList
                        items={filteredPurchases}
                        estimateSize={() => 64}
                        getKey={(p) => p._id}
                        itemClassName="border-b border-slate-700/50 hover:bg-slate-800/40"
                        renderItem={(p) => {
                          const isCancelled = p.status === 'CANCELLED';
                          const StatusIcon = statusConfig[p.status]?.icon || ShoppingBag;
                          const PaymentIcon = paymentConfig[p.paymentType]?.icon || CreditCard;

                          return (
                            <div className={`grid grid-cols-[130px_110px_130px_90px_130px_120px_110px_100px] items-center px-4 py-3 text-sm transition-colors ${
                              isCancelled ? 'bg-rose-500/10 text-rose-400' : ''
                            }`}>
                              <Link
                                to={`/purchases/${p._id}`}
                                state={{ from: `${location.pathname}${location.search}` }}
                                className="font-mono font-medium text-blue-400 hover:text-blue-300 hover:underline flex items-center gap-1.5"
                              >
                                <ShoppingBag className="w-4 h-4 text-slate-400 shrink-0" />
                                {p.purchaseNumber}
                              </Link>
                              <div className="text-slate-400 font-mono text-xs">
                                {formatDate(p.purchaseDate)}
                              </div>
                              <div className="text-slate-300 font-mono text-xs">
                                {p.supplierInvoiceNumber || '-'}
                              </div>
                              <div className="text-slate-400 font-mono text-xs">
                                {p.items?.length || 0} items
                              </div>
                              <div className="font-mono font-bold text-emerald-400">
                                {formatCurrency(p.totals?.grandTotal)}
                              </div>
                              <div>
                                <span className={`badge ${paymentConfig[p.paymentType]?.class || 'badge-info'} text-[11px]`}>
                                  <PaymentIcon className="w-3 h-3 mr-1" />
                                  {p.paymentType || 'Credit'}
                                </span>
                              </div>
                              <div>
                                <span className={`badge ${statusConfig[p.status]?.class || 'badge-info'} text-[11px]`}>
                                  <StatusIcon className="w-3 h-3 mr-1" />
                                  {p.status}
                                </span>
                              </div>
                              <div className="text-right">
                                <button
                                  type="button"
                                  onClick={() => navigate(`/purchases/${p._id}`, { state: { from: `${location.pathname}${location.search}` } })}
                                  className="btn btn-secondary py-1 px-2.5 text-xs inline-flex items-center gap-1 group"
                                  title="View purchase details"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  View
                                </button>
                              </div>
                            </div>
                          );
                        }}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                /* Mobile Cards */
                <div className="space-y-3">
                  {filteredPurchases.map((p) => {
                    const isCancelled = p.status === 'CANCELLED';
                    const StatusIcon = statusConfig[p.status]?.icon || ShoppingBag;

                    return (
                      <Link
                        key={p._id}
                        to={`/purchases/${p._id}`}
                        state={{ from: `${location.pathname}${location.search}` }}
                        className={`block glass-card p-4 space-y-3 hover:border-slate-600 transition-colors ${
                          isCancelled ? 'bg-rose-500/10 border-rose-500/20' : ''
                        }`}
                      >
                        <div className="flex justify-between items-start">
                          <div>
                            <p className="font-mono font-bold text-slate-100 text-base">{p.purchaseNumber}</p>
                            <p className="text-xs font-mono text-slate-400">{formatDate(p.purchaseDate)}</p>
                          </div>
                          <span className={`badge ${statusConfig[p.status]?.class || 'badge-info'} text-xs`}>
                            <StatusIcon className="w-3 h-3 mr-1" />
                            {p.status}
                          </span>
                        </div>

                        <div className="flex justify-between items-center py-2 border-y border-slate-700/50 text-sm">
                          <span className="text-slate-400">Ref: <span className="font-mono">{p.supplierInvoiceNumber || '-'}</span></span>
                          <span className="font-mono font-bold text-emerald-400 text-base">{formatCurrency(p.totals?.grandTotal)}</span>
                        </div>

                        <div className="flex justify-between items-center text-xs text-slate-400">
                          <span>{p.items?.length || 0} items</span>
                          <span>Mode: {p.paymentType || 'Credit'}</span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}

          {/* TAB 1B: DEBIT NOTES */}
          {activeTab === 'debit-notes' && (
            <motion.div
              key="debit-notes-tab"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              {supplierDebitNotes.length === 0 ? (
                <div className="glass-card p-12 text-center text-slate-400">
                  <RotateCcw className="w-12 h-12 text-slate-600 mx-auto mb-3" />
                  <p className="text-lg text-slate-200">No purchase return debit notes issued for this supplier</p>
                  <p className="text-xs text-slate-400 mt-1">Open any completed purchase to issue a purchase return debit note.</p>
                </div>
              ) : isDesktop ? (
                <div className="glass-card w-full overflow-x-auto overflow-y-hidden" data-horizontal-table-scroll="true">
                  <div className="min-w-[820px]">
                    <div className="grid grid-cols-[150px_105px_130px_100px_minmax(180px,1.2fr)_120px_85px] items-center px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-700/50 bg-slate-800/50">
                      <div>Debit Note #</div>
                      <div>Date</div>
                      <div>Orig Purchase</div>
                      <div>Status</div>
                      <div>Supplier / GST Recon</div>
                      <div className="text-right">Net Debit</div>
                      <div className="text-right">Action</div>
                    </div>
                    <VirtualizedList
                      items={supplierDebitNotes}
                      estimateSize={() => 58}
                      getKey={(dn) => dn._id}
                      itemClassName="border-b border-slate-800/80"
                      renderItem={(dn) => {
                        const isCancelled = dn.status === 'CANCELLED';
                        return (
                          <div className={`grid grid-cols-[150px_105px_130px_100px_minmax(180px,1.2fr)_120px_85px] items-center px-4 py-3 text-sm hover:bg-slate-800/40 transition-colors ${isCancelled ? 'bg-rose-500/5' : ''}`}>
                            <div className="font-mono font-semibold truncate pr-2">
                              <Link
                                to={`/debit-notes/${dn._id}`}
                                state={{ from: `${location.pathname}${location.search}` }}
                                className={isCancelled ? 'text-rose-400 line-through hover:underline' : 'text-amber-400 hover:text-amber-300 hover:underline'}
                              >
                                {dn.debitNoteNumber}
                              </Link>
                            </div>
                            <div className="text-slate-400 text-xs font-mono">
                              {formatDate(dn.debitNoteDate)}
                            </div>
                            <div className="font-mono text-xs text-blue-400 truncate pr-2">
                              {dn.purchaseNumber || dn.purchaseId?.purchaseNumber || '-'}
                            </div>
                            <div>
                              <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                isCancelled
                                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/25'
                                  : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                              }`}>
                                {dn.status}
                              </span>
                            </div>
                            <div className="text-xs text-slate-400 truncate pr-2">
                              <span>{(dn.supplierAcceptanceStatus || 'PENDING').replace(/_/g, ' ')}</span>
                              <span className="mx-1.5 text-slate-600">•</span>
                              <span>{(dn.gstReconciliationStatus || 'PENDING_SUPPLIER_CN').replace(/_/g, ' ')}</span>
                            </div>
                            <div className={`text-right font-mono font-bold ${isCancelled ? 'text-slate-500 line-through' : 'text-amber-400'}`}>
                              {formatCurrency(dn.totals?.netTotal || 0)}
                            </div>
                            <div className="text-right">
                              <Link
                                to={`/debit-notes/${dn._id}`}
                                state={{ from: `${location.pathname}${location.search}` }}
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
                <VirtualizedList
                  items={supplierDebitNotes}
                  estimateSize={() => 126}
                  getKey={(dn) => dn._id}
                  itemClassName="pb-3"
                  renderItem={(dn) => {
                    const isCancelled = dn.status === 'CANCELLED';
                    return (
                      <Link
                        to={`/debit-notes/${dn._id}`}
                        state={{ from: `${location.pathname}${location.search}` }}
                        className={`block glass-card p-3.5 space-y-2.5 ${isCancelled ? 'bg-rose-500/10 border-rose-500/20' : ''}`}
                      >
                        <div className="flex justify-between items-start gap-2">
                          <div>
                            <p className={`font-mono font-bold text-sm ${isCancelled ? 'text-rose-400 line-through' : 'text-amber-300'}`}>
                              {dn.debitNoteNumber}
                            </p>
                            <p className="text-xs text-slate-400 font-mono">{formatDate(dn.debitNoteDate)}</p>
                          </div>
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isCancelled
                              ? 'bg-rose-500/15 text-rose-400 border-rose-500/25'
                              : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                          }`}>
                            {dn.status}
                          </span>
                        </div>
                        <div className="flex justify-between items-center py-2 border-y border-slate-700/50 text-xs">
                          <span className="text-slate-400">PO: <span className="font-mono text-slate-200">{dn.purchaseNumber || '-'}</span></span>
                          <span className={`font-mono font-bold text-sm ${isCancelled ? 'text-slate-500 line-through' : 'text-amber-400'}`}>
                            {formatCurrency(dn.totals?.netTotal || 0)}
                          </span>
                        </div>
                      </Link>
                    );
                  }}
                />
              )}
            </motion.div>
          )}

          {/* TAB 2: STATEMENT / LEDGER */}
          {activeTab === 'ledger' && (
            <motion.div
              key="ledger-tab"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              {/* Filter and Control Bar */}
              <div className="glass-card p-5 space-y-4">
                <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                  <div>
                    <h3 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-blue-400" />
                      Supplier Ledger Statement
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">Complete financial audit trail of purchase bills and balance history</p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <motion.button
                      onClick={handlePrintLedger}
                      className="btn btn-secondary flex items-center gap-2 text-sm active:scale-95 transition-transform"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <Printer className="w-4 h-4 text-blue-400" />
                      <span>Print Ledger</span>
                    </motion.button>
                    <button
                      onClick={loadLedger}
                      disabled={ledgerRefreshing}
                      className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
                      title="Refresh Ledger"
                    >
                      <RefreshCw className={`w-4 h-4 ${ledgerRefreshing ? 'animate-spin text-blue-400' : ''}`} />
                    </button>
                  </div>
                </div>

                {/* Preset Buttons & Date Filters */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-700/50">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-slate-400 mr-1 flex items-center gap-1">
                      <Filter className="w-3.5 h-3.5 text-blue-400" /> Presets:
                    </span>
                    <button
                      onClick={handleSetCurrentFY}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-slate-100 transition-colors border border-slate-700/60"
                    >
                      FY {currentYear}-{String(currentYear + 1).slice(2)}
                    </button>
                    <button
                      onClick={handleSetThisMonth}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-slate-100 transition-colors border border-slate-700/60"
                    >
                      This Month
                    </button>
                    <button
                      onClick={handleSetLast30Days}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-slate-100 transition-colors border border-slate-700/60"
                    >
                      Last 30 Days
                    </button>
                    <button
                      onClick={handleSetAllTime}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-slate-100 transition-colors border border-slate-700/60"
                    >
                      All Time
                    </button>
                  </div>

                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">From:</span>
                      <input
                        type="date"
                        value={ledgerFilters.startDate}
                        onChange={(e) => setLedgerFilters(f => ({ ...f, startDate: e.target.value }))}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-100"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">To:</span>
                      <input
                        type="date"
                        value={ledgerFilters.endDate}
                        onChange={(e) => setLedgerFilters(f => ({ ...f, endDate: e.target.value }))}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-100"
                      />
                    </div>
                    <button
                      onClick={() => setLedgerFilters(f => ({ ...f, sortOrder: f.sortOrder === 'asc' ? 'desc' : 'asc' }))}
                      className="px-3 py-1 rounded-lg text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 transition-colors flex items-center gap-1.5"
                    >
                      <span>Sort:</span>
                      <span className="text-blue-400 font-semibold">{ledgerFilters.sortOrder === 'asc' ? 'Oldest First' : 'Newest First'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Ledger Summary Cards */}
              {ledgerData.summary && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="glass-card p-4 border border-amber-500/20 bg-amber-500/5">
                    <p className="text-xs text-slate-400 uppercase tracking-wider mb-1 font-semibold">Opening Balance</p>
                    <p className="text-xl font-bold font-mono text-amber-400">
                      {formatCurrency(Math.abs(ledgerData.summary.openingBalance || 0))}
                      <span className="text-xs ml-1 font-sans font-normal opacity-80">
                        {(ledgerData.summary.openingBalance || 0) >= 0 ? '(Cr)' : '(Dr)'}
                      </span>
                    </p>
                  </div>

                  <div className="glass-card p-4 border border-emerald-500/20 bg-emerald-500/5">
                    <p className="text-xs text-slate-400 uppercase tracking-wider mb-1 font-semibold">Total Purchases (Credit)</p>
                    <p className="text-xl font-bold font-mono text-emerald-400">{formatCurrency(ledgerData.summary.totalCredit || 0)}</p>
                  </div>

                  <div className="glass-card p-4 border border-blue-500/20 bg-blue-500/5">
                    <p className="text-xs text-slate-400 uppercase tracking-wider mb-1 font-semibold">Debit Notes / Debit</p>
                    <p className="text-xl font-bold font-mono text-amber-400">{formatCurrency(ledgerData.summary.totalDebit || 0)}</p>
                  </div>

                  <div className="glass-card p-4 border border-teal-500/20 bg-teal-500/5">
                    <p className="text-xs text-slate-400 uppercase tracking-wider mb-1 font-semibold">Closing Balance (Commercial)</p>
                    <p className={`text-xl font-bold font-mono ${(ledgerData.summary.closingBalance || 0) > 0 ? 'text-teal-400' : 'text-slate-200'}`}>
                      {formatCurrency(Math.abs(ledgerData.summary.closingBalance || 0))}
                      <span className="text-xs ml-1 font-sans font-normal opacity-80">
                        {(ledgerData.summary.closingBalance || 0) >= 0 ? '(Cr)' : '(Dr)'}
                      </span>
                    </p>
                  </div>
                </div>
              )}

              {/* Ledger Table (Desktop) & Cards (Mobile) */}
              {ledgerLoading ? (
                <div className="glass-card p-12 text-center">
                  <div className="w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                  <p className="text-sm text-slate-400">Loading supplier ledger...</p>
                </div>
              ) : ledgerData.ledger.length === 0 ? (
                <div className="glass-card p-12 text-center text-slate-400">
                  <BookOpen className="w-12 h-12 text-slate-600 mx-auto mb-3" />
                  <p className="text-lg text-slate-100">No transactions found</p>
                  <p className="text-sm mt-1">No purchase records or adjustments match the selected date range.</p>
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden lg:block glass-card overflow-x-auto">
                    <table className="w-full text-left text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-slate-700 bg-slate-800/50 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                          <th className="p-3.5">Date</th>
                          <th className="p-3.5">Type</th>
                          <th className="p-3.5">Voucher / PO #</th>
                          <th className="p-3.5">Bill / Ref #</th>
                          <th className="p-3.5">Particulars / Details</th>
                          <th className="p-3.5 text-right">Debit (Returns)</th>
                          <th className="p-3.5 text-right">Credit (Purchased)</th>
                          <th className="p-3.5 text-right">Balance (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-700/40">
                        <tr className="bg-slate-800/30">
                          <td className="p-3.5 text-slate-400">-</td>
                          <td className="p-3.5 font-semibold text-amber-400">Opening Balance</td>
                          <td className="p-3.5 text-slate-500">-</td>
                          <td className="p-3.5 text-slate-500">-</td>
                          <td className="p-3.5 text-slate-400 italic">Balance brought forward</td>
                          <td className="p-3.5 text-right text-slate-500">—</td>
                          <td className="p-3.5 text-right text-slate-500">—</td>
                          <td className="p-3.5 text-right font-bold font-mono text-slate-100">
                            {formatCurrency(Math.abs(ledgerData.summary?.openingBalance || 0))}
                            <span className="text-xs ml-1 text-slate-400">
                              {(ledgerData.summary?.openingBalance || 0) >= 0 ? '(Cr)' : '(Dr)'}
                            </span>
                          </td>
                        </tr>
                        {ledgerData.ledger.map((entry, idx) => {
                          const isDebitNote = entry.linkType === 'debitNote' || entry.type === 'Debit Note';
                          const targetRoute = entry.linkId
                            ? (isDebitNote ? `/debit-notes/${entry.linkId}` : `/purchases/${entry.linkId}`)
                            : null;
                          return (
                            <tr key={idx} className="hover:bg-slate-800/40 transition-colors">
                              <td className="p-3.5 text-slate-300 whitespace-nowrap font-mono text-xs">
                                <div className="flex items-center gap-1.5">
                                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                                  {formatDate(entry.date)}
                                </div>
                              </td>
                              <td className="p-3.5">
                                <span className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border ${
                                  isDebitNote
                                    ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                                    : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                }`}>
                                  {isDebitNote ? <ArrowDownLeft className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                                  {entry.type}
                                </span>
                              </td>
                              <td className="p-3.5 font-medium font-mono">
                                {targetRoute ? (
                                  <Link
                                    to={targetRoute}
                                    state={{ from: `${location.pathname}${location.search}` }}
                                    className={isDebitNote ? 'text-amber-400 hover:text-amber-300 hover:underline' : 'text-blue-400 hover:text-blue-300 hover:underline'}
                                  >
                                    {entry.ref}
                                  </Link>
                                ) : (
                                  <span className="text-slate-100">{entry.ref}</span>
                                )}
                              </td>
                              <td className="p-3.5 text-slate-300 font-mono text-xs">
                                {entry.supplierInvoiceNumber || '-'}
                              </td>
                              <td className="p-3.5 text-slate-400 text-xs max-w-[260px] truncate" title={entry.description}>
                                {entry.description || '-'}
                              </td>
                              <td className="p-3.5 text-right font-medium font-mono">
                                {entry.debit > 0 ? (
                                  <span className="text-amber-400 font-semibold">{formatCurrency(entry.debit)}</span>
                                ) : (
                                  <span className="text-slate-600">—</span>
                                )}
                              </td>
                              <td className="p-3.5 text-right font-medium font-mono">
                                {entry.credit > 0 ? (
                                  <span className="text-emerald-400 font-semibold">{formatCurrency(entry.credit)}</span>
                                ) : (
                                  <span className="text-slate-600">—</span>
                                )}
                              </td>
                              <td className="p-3.5 text-right font-bold font-mono text-slate-100">
                                {formatCurrency(Math.abs(entry.balance || 0))}
                                <span className="text-xs ml-1 text-slate-400">
                                  {(entry.balance || 0) >= 0 ? '(Cr)' : '(Dr)'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-slate-600 bg-slate-800/90 font-bold text-sm">
                          <td colSpan="5" className="p-4 text-right text-slate-300 uppercase">Closing Balance (Commercial Adjusted):</td>
                          <td className="p-4 text-right font-mono text-amber-400 opacity-85">{formatCurrency(ledgerData.summary?.totalDebit || 0)}</td>
                          <td className="p-4 text-right font-mono text-emerald-400 opacity-85">{formatCurrency(ledgerData.summary?.totalCredit || 0)}</td>
                          <td className="p-4 text-right font-mono text-teal-300 text-base">
                            {formatCurrency(Math.abs(ledgerData.summary?.closingBalance || 0))}
                            <span className="text-xs ml-1 font-normal">
                              {(ledgerData.summary?.closingBalance || 0) >= 0 ? '(Cr)' : '(Dr)'}
                            </span>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {/* Mobile Cards */}
                  <div className="lg:hidden space-y-3">
                    <div className="glass-card p-4 bg-slate-800/30 border border-amber-500/20">
                      <div className="flex justify-between items-center text-xs text-slate-400 mb-1">
                        <span>Opening Balance</span>
                        <span className="text-amber-400 font-semibold">Brought Forward</span>
                      </div>
                      <div className="flex justify-between items-center text-sm font-bold text-slate-100">
                        <span>Starting Balance:</span>
                        <span className="font-mono">{formatCurrency(Math.abs(ledgerData.summary?.openingBalance || 0))} {(ledgerData.summary?.openingBalance || 0) >= 0 ? '(Cr)' : '(Dr)'}</span>
                      </div>
                    </div>

                    {ledgerData.ledger.map((entry, idx) => {
                      const isDebitNote = entry.linkType === 'debitNote' || entry.type === 'Debit Note';
                      const targetRoute = entry.linkId
                        ? (isDebitNote ? `/debit-notes/${entry.linkId}` : `/purchases/${entry.linkId}`)
                        : null;
                      return (
                        <div key={idx} className="glass-card p-4 space-y-3">
                          <div className="flex justify-between items-start">
                            <div>
                              {targetRoute ? (
                                <Link
                                  to={targetRoute}
                                  state={{ from: `${location.pathname}${location.search}` }}
                                  className={`font-bold font-mono text-base hover:underline ${isDebitNote ? 'text-amber-400' : 'text-blue-400'}`}
                                >
                                  {entry.ref}
                                </Link>
                              ) : (
                                <p className="font-bold font-mono text-slate-100 text-base">{entry.ref}</p>
                              )}
                              <p className="text-xs text-slate-400 mt-0.5 font-mono">{formatDate(entry.date)}</p>
                            </div>
                            <span className={`text-xs inline-flex items-center gap-1 px-2.5 py-1 rounded-full border font-semibold ${
                              isDebitNote
                                ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                                : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                            }`}>
                              {isDebitNote ? <ArrowDownLeft className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                              {entry.type}
                            </span>
                          </div>

                          <div className="text-xs text-slate-400 flex justify-between items-center py-2 border-y border-slate-700/50">
                            <span>Bill: <span className="font-mono text-slate-300">{entry.supplierInvoiceNumber || '-'}</span></span>
                            <span className="max-w-[180px] truncate text-right">{entry.description || '-'}</span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-center pt-1 text-xs">
                            <div>
                              <span className="text-slate-500 block">Debit</span>
                              <span className="font-mono font-semibold text-amber-400">{entry.debit > 0 ? formatCurrency(entry.debit) : '—'}</span>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Credit</span>
                              <span className="font-mono font-bold text-emerald-400">{entry.credit > 0 ? formatCurrency(entry.credit) : '—'}</span>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Balance</span>
                              <span className="font-mono font-bold text-slate-100">{formatCurrency(Math.abs(entry.balance || 0))} {(entry.balance || 0) >= 0 ? '(Cr)' : '(Dr)'}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    <div className="glass-card p-4 bg-slate-800/90 border border-slate-600">
                      <div className="flex justify-between items-center text-sm font-bold">
                        <span className="text-slate-300">Closing Balance (Commercial):</span>
                        <span className="text-teal-300 font-mono text-base">{formatCurrency(Math.abs(ledgerData.summary?.closingBalance || 0))} {(ledgerData.summary?.closingBalance || 0) >= 0 ? '(Cr)' : '(Dr)'}</span>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </motion.div>
          )}

          {/* TAB 3: PROFILE & ACCOUNT DETAILS */}
          {activeTab === 'profile' && (
            <motion.div
              key="profile-tab"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="grid grid-cols-1 md:grid-cols-2 gap-6"
            >
              <div className="glass-card p-6 space-y-4">
                <h3 className="text-base font-bold text-slate-100 border-b border-slate-700/50 pb-3 flex items-center gap-2">
                  <Truck className="w-5 h-5 text-blue-400" />
                  Supplier Overview
                </h3>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <span className="text-slate-400">Supplier Name</span>
                    <span className="text-slate-100 font-medium">{supplier.name}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <span className="text-slate-400">Contact Person</span>
                    <span className="text-slate-100 font-medium">{supplier.contactPerson || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <span className="text-slate-400">GSTIN</span>
                    <span className="text-slate-100 font-mono uppercase">{supplier.gstin || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <span className="text-slate-400">Phone</span>
                    <span className="text-slate-100">{formatPhone(supplier.phone) || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <span className="text-slate-400">Email</span>
                    <span className="text-slate-100">{supplier.email || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span className="text-slate-400">Address</span>
                    <span className="text-slate-100 text-right max-w-[60%]">{supplier.address || 'N/A'}{supplier.state ? `, ${supplier.state}` : ''}</span>
                  </div>
                </div>
              </div>

              <div className="glass-card p-6 space-y-4">
                <h3 className="text-base font-bold text-slate-100 border-b border-slate-700/50 pb-3 flex items-center gap-2">
                  <Wallet className="w-5 h-5 text-emerald-400" />
                  Terms & Financials
                </h3>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <span className="text-slate-400">Payment Terms</span>
                    <span className="text-slate-100 font-medium">{supplier.paymentTerms || 'Standard Terms'}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <span className="text-slate-400">Opening Balance</span>
                    <span className="text-amber-400 font-mono font-bold">{formatCurrency(supplier.openingBalance)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <span className="text-slate-400">Account Created</span>
                    <span className="text-slate-300">{formatDate(supplier.createdAt)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <span className="text-slate-400">Status</span>
                    <span className={supplier.isActive !== false ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                      {supplier.isActive !== false ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  {supplier.notes && (
                    <div className="pt-2">
                      <span className="text-slate-400 block mb-1">Notes:</span>
                      <p className="text-slate-300 bg-slate-800/60 p-3 rounded-lg border border-slate-700/50 text-xs">
                        {supplier.notes}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <SupplierFormModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          supplier={supplier}
          onSuccess={() => {
            mutateSupplier();
            invalidateCachePattern('suppliers');
          }}
        />
      </motion.div>

      {/* Printable Ledger Preview (unified LedgerDocument renderer — zero print/screen drift) */}
      {supplier && activeTab === 'ledger' && (
        <div className="print-preview-container">
          {/* Desktop: full A4 preview — hidden below lg */}
          <div className="hidden lg:flex justify-center no-print-hide mt-8">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.15 }}
              className="bg-white border-2 border-slate-300 shadow-lg"
              style={{ width: '210mm', maxWidth: '100%', fontSize: '11px', color: '#000000', margin: '0 auto', padding: '2mm' }}
            >
              <LedgerDocument
                party={supplier}
                partyType="supplier"
                ledgerEntries={ledgerData.ledger || []}
                summary={ledgerData.summary || {}}
                dateRange={ledgerFilters}
                format={configuredFormat}
                admin={admin}
              />
            </motion.div>
          </div>

          {/* Mobile: collapsible print preview */}
          <div className="no-print">
            <MobilePrintPreview
              admin={admin}
              supplier={supplier}
              ledgerData={ledgerData}
              filters={ledgerFilters}
              format={configuredFormat}
            />
          </div>
        </div>
      )}

      <PrintDialog
        isOpen={showPrintDialog}
        onClose={() => setShowPrintDialog(false)}
        documentType={DOCUMENT_TYPES.SUPPLIER_LEDGER}
        title={`Print Supplier Ledger: ${supplier?.name || ''}`}
        initialFormat={configuredFormat}
        renderDocument={(activeFormat) => (
          <LedgerDocument
            party={supplier}
            partyType="supplier"
            ledgerEntries={ledgerData.ledger || []}
            summary={ledgerData.summary || {}}
            dateRange={ledgerFilters}
            format={activeFormat}
            admin={admin}
          />
        )}
      />
    </>
  );
}
