import { useState, useMemo, useRef } from 'react';
import { useParams, useNavigate, Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  ArrowLeft, 
  CheckCircle, 
  Package, 
  XCircle, 
  Edit3, 
  Trash2, 
  RotateCcw,
  AlertTriangle,
  ArrowRight,
  Receipt
} from 'lucide-react';
import purchaseService from '../../services/purchaseService';
import debitNoteService from '../../services/debitNoteService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { toPaiseBigInt, fromAggregatePaiseBigInt } from '../../utils/paiseMath';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { useMotionConfig, useFirstVisit, useSWR, invalidateCachePatterns } from '../../hooks';
import RefreshIndicator from '../../components/Common/Feedback/RefreshIndicator';
import ConfirmActionModal from '../../components/Common/Modals/ConfirmActionModal';
import PurchaseDetailsPageSkeleton from './PurchaseDetailsPageSkeleton';

const createPageVariants = (isMobile, shouldStagger) => ({
  hidden: { opacity: 0 },
  visible: { 
    opacity: 1, 
    transition: { 
      staggerChildren: shouldStagger ? 0.08 : 0, 
      delayChildren: isMobile ? 0 : 0.1 
    } 
  }
});

const createCardVariants = (isMobile) => ({
  hidden: { opacity: 0, y: isMobile ? 12 : 20 },
  visible: { 
    opacity: 1, 
    y: 0, 
    transition: isMobile 
      ? { type: "tween", duration: 0.2, ease: "easeOut" }
      : { type: "spring", stiffness: 300, damping: 24 } 
  }
});

export default function PurchaseDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const backPath = location.state?.from || '/purchases';
  const { showToast } = useToast();
  const { hasPermission, isAdmin } = useAuth();
  const motionConfig = useMotionConfig();
  const isFirstVisit = useFirstVisit('purchase-details');

  const pageVariants = useMemo(() => createPageVariants(motionConfig.isMobile, motionConfig.shouldStagger), [motionConfig.isMobile, motionConfig.shouldStagger]);
  const cardVariants = useMemo(() => createCardVariants(motionConfig.isMobile), [motionConfig.isMobile]);
  
  const [completing, setCompleting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null); // 'complete' | 'cancel' | 'delete' | null
  const actionInFlightRef = useRef(false);

  const {
    data: purchaseData,
    isLoading: loading,
    isValidating,
    mutate: mutatePurchase
  } = useSWR(
    id ? `purchase-${id}` : null,
    () => purchaseService.getPurchase(id),
    { ttl: 30 * 1000 }
  );

  const purchase = purchaseData?.purchase || null;

  // Fetch linked Debit Notes in parallel with purchase details (eliminates serial waterfall)
  const {
    data: purchaseDnData,
    isValidating: dnValidating,
    mutate: mutateDebitNotes
  } = useSWR(
    id ? `debit-notes-purchase-${id}` : null,
    () => debitNoteService.getDebitNotesByPurchase(id),
    { ttl: 30 * 1000 }
  );

  const linkedDebitNotes = purchaseDnData?.debitNotes || [];
  const activeDebitNotes = useMemo(
    () => linkedDebitNotes.filter((dn) => dn.status === 'ISSUED'),
    [linkedDebitNotes]
  );

  const dnStatusPending = dnValidating && !purchaseDnData;
  const hasActiveDebitNotes =
    activeDebitNotes.length > 0 || (Number(purchase?.activeDebitNoteCount) || 0) > 0;

  const { activeDebitNoteTotal, netCommercialPayable } = useMemo(() => {
    try {
      let dnTotalPaise = 0n;
      for (const dn of activeDebitNotes) {
        dnTotalPaise += toPaiseBigInt(dn.totals?.netTotal || 0);
      }
      const grandTotalPaise = toPaiseBigInt(purchase?.totals?.grandTotal || 0);
      return {
        activeDebitNoteTotal: fromAggregatePaiseBigInt(dnTotalPaise),
        netCommercialPayable: fromAggregatePaiseBigInt(grandTotalPaise - dnTotalPaise)
      };
    } catch {
      const dnSum = activeDebitNotes.reduce((acc, dn) => acc + (Number(dn.totals?.netTotal) || 0), 0);
      return {
        activeDebitNoteTotal: dnSum,
        netCommercialPayable: (Number(purchase?.totals?.grandTotal) || 0) - dnSum
      };
    }
  }, [activeDebitNotes, purchase?.totals?.grandTotal]);

  const executeComplete = async () => {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setCompleting(true);
    try {
      await purchaseService.completePurchase(id);
      setConfirmAction(null);
      showToast('Purchase completed successfully. Inventory received.', 'success');
      invalidateCachePatterns(['purchases', 'purchase', 'suppliers', 'products', 'batches'], {
        excludeKeys: [`purchase-${id}`, `debit-notes-purchase-${id}`]
      });
      mutatePurchase();
    } catch (error) {
      showToast(error.response?.data?.message || 'Error completing purchase', 'error');
    } finally {
      actionInFlightRef.current = false;
      setCompleting(false);
    }
  };

  const executeCancel = async () => {
    if (actionInFlightRef.current || hasActiveDebitNotes) return;
    actionInFlightRef.current = true;
    setCancelling(true);
    try {
      await purchaseService.cancelPurchase(id);
      setConfirmAction(null);
      showToast('Purchase cancelled successfully. Inventory reversed.', 'success');
      invalidateCachePatterns(['purchases', 'purchase', 'suppliers', 'products', 'batches'], {
        excludeKeys: [`purchase-${id}`, `debit-notes-purchase-${id}`]
      });
      mutatePurchase();
      mutateDebitNotes();
    } catch (error) {
      showToast(error.response?.data?.message || 'Error cancelling purchase', 'error');
    } finally {
      actionInFlightRef.current = false;
      setCancelling(false);
    }
  };

  const executeDelete = async () => {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setDeleting(true);
    try {
      await purchaseService.deletePurchase(id);
      setConfirmAction(null);
      showToast('Purchase draft deleted successfully', 'success');
      invalidateCachePatterns(['purchases', 'purchase'], { revalidateInTab: false });
      navigate('/purchases');
    } catch (error) {
      showToast(error.response?.data?.message || 'Error deleting purchase', 'error');
    } finally {
      actionInFlightRef.current = false;
      setDeleting(false);
    }
  };

  if (loading && !purchase) {
    return <PurchaseDetailsPageSkeleton />;
  }

  if (!purchase) {
    return (
      <div className="p-8 text-center glass-card max-w-lg mx-auto my-12">
        <h2 className="text-xl font-bold text-slate-100 mb-2">Purchase Not Found</h2>
        <p className="text-slate-400 mb-6">The requested purchase record could not be found.</p>
        <Link to={backPath} className="btn btn-primary inline-flex items-center gap-2">
          <ArrowLeft className="w-4 h-4" />
          Back to Purchases
        </Link>
      </div>
    );
  }

  const totals = purchase.totals || {};
  const items = Array.isArray(purchase.items) ? purchase.items : [];
  const { supplierId, status } = purchase;

  return (
    <motion.div 
      variants={pageVariants}
      initial={isFirstVisit ? "hidden" : false}
      animate="visible"
      className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6"
    >
      {/* Back Button & Refresh Indicator */}
      <motion.div variants={cardVariants} className="flex items-center justify-between gap-2">
        <Link
          to={backPath}
          className="inline-flex items-center gap-2 text-slate-400 hover:text-slate-100 transition-colors group"
        >
          <ArrowLeft className="w-5 h-5 group-hover:-translate-x-1 transition-transform" />
          Back to Purchases
        </Link>
        <RefreshIndicator isRefreshing={isValidating || dnValidating} size="sm" showText />
      </motion.div>

      {/* Header Card */}
      <motion.div variants={cardVariants} className="glass-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 transition-all">
        <div className="flex items-start md:items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-500/10 dark:bg-blue-500/15 border border-blue-500/20 dark:border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
            <Package className="w-7 h-7" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-1.5">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-100 tracking-tight">
                {purchase.purchaseNumber}
              </h1>
              <span className={`px-3 py-1 text-xs font-bold rounded-full border flex items-center gap-1.5 shadow-sm ${
                status === 'COMPLETED' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                status === 'DRAFT' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' :
                'bg-rose-500/10 text-rose-400 border-rose-500/20'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${
                  status === 'COMPLETED' ? 'bg-emerald-500' :
                  status === 'DRAFT' ? 'bg-amber-500' :
                  'bg-rose-500'
                }`}></span>
                {status}
              </span>
            </div>
            <p className="text-sm text-slate-400 font-medium flex items-center flex-wrap gap-2">
              <span>Date: <strong className="text-slate-200">{formatDate(purchase.purchaseDate)}</strong></span>
              {purchase.supplierInvoiceNumber && (
                <>
                  <span className="hidden sm:inline text-slate-600">•</span>
                  <span className="bg-slate-800/80 px-2 py-0.5 rounded text-slate-300 border border-slate-700 font-mono text-xs">
                    Ref: {purchase.supplierInvoiceNumber}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-3 w-full md:w-auto">
          {status === 'DRAFT' && (
            <>
              {(isAdmin || hasPermission('purchases', 'edit')) && (
                <>
                  <button
                    type="button"
                    onClick={() => navigate(`/purchases/${id}/edit`)}
                    className="btn btn-secondary flex items-center justify-center gap-2 text-xs sm:text-sm min-h-[44px] sm:min-h-0 sm:py-2 px-3 sm:px-4 active:scale-95 transition-transform"
                  >
                    <Edit3 className="w-4 h-4" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAction('complete')}
                    disabled={completing || deleting}
                    className="btn btn-primary flex items-center justify-center gap-2 text-xs sm:text-sm min-h-[44px] sm:min-h-0 sm:py-2 px-3 sm:px-4 active:scale-95 transition-transform disabled:opacity-50"
                  >
                    <CheckCircle className="w-4 h-4" />
                    {completing ? 'Completing...' : 'Complete & Receive'}
                  </button>
                </>
              )}
              {(isAdmin || hasPermission('purchases', 'edit')) && (
                <button
                  type="button"
                  onClick={() => setConfirmAction('delete')}
                  disabled={deleting || completing}
                  className="col-span-2 sm:col-span-1 btn btn-secondary border-rose-500/30 text-rose-400 hover:bg-rose-500/10 flex items-center justify-center gap-2 text-xs sm:text-sm min-h-[44px] sm:min-h-0 sm:py-2 px-3 sm:px-4 active:scale-95 transition-transform disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  {deleting ? 'Deleting...' : 'Delete Draft'}
                </button>
              )}
            </>
          )}

          {status === 'COMPLETED' && (isAdmin || hasPermission('debitNotes', 'create')) && (
            <Link
              to={`/purchases/${id}/debit-note`}
              state={{ from: location.pathname + location.search }}
              className="col-span-2 sm:col-span-1 btn bg-amber-600 hover:bg-amber-500 text-white border-0 flex items-center justify-center gap-2 text-xs sm:text-sm min-h-[44px] sm:min-h-0 sm:py-2 px-3 sm:px-4 active:scale-95 transition-transform"
            >
              <RotateCcw className="w-4 h-4" />
              Create Debit Note
            </Link>
          )}
          {status === 'COMPLETED' && (isAdmin || hasPermission('purchases', 'edit')) && (
            <button
              type="button"
              onClick={() => navigate(`/purchases/${id}/edit`)}
              disabled={hasActiveDebitNotes || dnStatusPending}
              title={
                dnStatusPending
                  ? 'Checking linked Debit Notes...'
                  : hasActiveDebitNotes
                  ? 'Cancel all active Debit Notes before editing this purchase'
                  : 'Edit purchase'
              }
              className="btn btn-secondary flex items-center justify-center gap-2 text-xs sm:text-sm min-h-[44px] sm:min-h-0 sm:py-2 px-3 sm:px-4 active:scale-95 transition-transform disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Edit3 className="w-4 h-4" />
              Edit
            </button>
          )}
          {status === 'COMPLETED' && (isAdmin || hasPermission('purchases', 'cancel')) && (
            <button
              type="button"
              onClick={() => setConfirmAction('cancel')}
              disabled={cancelling || hasActiveDebitNotes || dnStatusPending}
              title={
                dnStatusPending
                  ? 'Checking linked Debit Notes...'
                  : hasActiveDebitNotes
                  ? 'Cancel all active Debit Notes before cancelling this purchase'
                  : 'Cancel purchase & reverse stock'
              }
              className="btn btn-secondary border-rose-500/30 text-rose-400 hover:bg-rose-500/10 flex items-center justify-center gap-2 text-xs sm:text-sm min-h-[44px] sm:min-h-0 sm:py-2 px-3 sm:px-4 active:scale-95 transition-transform disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <XCircle className="w-4 h-4" />
              {cancelling ? 'Cancelling...' : 'Cancel Purchase'}
            </button>
          )}
        </div>
      </motion.div>

      {/* Active Debit Note Mutation Lock Banner */}
      {status === 'COMPLETED' && hasActiveDebitNotes && (
        <motion.div
          variants={cardVariants}
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-amber-200"
        >
          <div className="flex items-start sm:items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong>{activeDebitNotes.length || purchase.activeDebitNoteCount} active Debit Note{(activeDebitNotes.length || purchase.activeDebitNoteCount) === 1 ? '' : 's'}</strong> linked to this purchase. Editing or cancelling this purchase is locked until active Debit Notes are cancelled.
            </span>
          </div>
          <span className="font-mono font-semibold text-amber-300 shrink-0">
            Returns: -{formatCurrency(activeDebitNoteTotal)}
          </span>
        </motion.div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Supplier Info */}
          <motion.div variants={cardVariants} className="glass-card p-6">
            <div className="flex items-center justify-between mb-4 border-b border-slate-700/50 pb-3">
              <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2.5">
                <Package className="w-5 h-5 text-blue-400" />
                Supplier Details
              </h2>
            </div>
            
            {supplierId ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wider mb-1 font-semibold">Company Name</p>
                  <p className="font-semibold text-slate-100 text-base">{supplierId.name}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wider mb-1 font-semibold">GSTIN</p>
                  <p className="font-semibold text-slate-300 font-mono text-xs bg-slate-800/80 px-2 py-1 rounded border border-slate-700 inline-block uppercase">
                    {supplierId.gstin || 'N/A'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wider mb-1 font-semibold">Phone</p>
                  <p className="font-medium text-slate-200">{supplierId.phone || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wider mb-1 font-semibold">Email</p>
                  <p className="font-medium text-slate-200 truncate">{supplierId.email || 'N/A'}</p>
                </div>
              </div>
            ) : (
              <div className="bg-rose-500/10 text-rose-400 p-4 rounded-xl border border-rose-500/20 text-sm">
                Supplier details unavailable.
              </div>
            )}
          </motion.div>

          {/* Items Table */}
          <motion.div variants={cardVariants} className="glass-card overflow-hidden">
            <div className="p-4 sm:p-6 border-b border-slate-700/50 flex justify-between items-center">
              <h2 className="text-lg font-bold text-slate-100">Line Items ({items?.length || 0})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm whitespace-nowrap">
                <thead className="bg-slate-800/50 text-slate-400 text-xs font-semibold uppercase tracking-wider border-b border-slate-700/50">
                  <tr>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3 text-right">Qty</th>
                    <th className="px-4 py-3 text-right">Free</th>
                    <th className="px-4 py-3">Batch</th>
                    <th className="px-4 py-3">Expiry</th>
                    <th className="px-4 py-3 text-right">Rate</th>
                    <th className="px-4 py-3 text-right">GST %</th>
                    <th className="px-4 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/40">
                  {items.map((item, index) => (
                    <tr key={index} className="hover:bg-slate-800/30 transition-colors">
                      <td className="px-4 py-3">
                        <span className="font-medium text-slate-100">
                          {item.productId?.productName || 'Unknown Product'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-medium text-slate-200">{item.quantity ?? 0}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-400">{(item.freeQuantity || 0) > 0 ? item.freeQuantity : '-'}</td>
                      <td className="px-4 py-3">
                        {item.batchNumber && item.batchNumber !== 'UNNAMED' ? (
                          <span className="text-slate-300 font-mono text-xs bg-slate-800 px-2 py-0.5 rounded border border-slate-700">{item.batchNumber}</span>
                        ) : (
                          <span className="text-slate-500 italic text-xs">No Batch #</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-400 text-xs">{item.expiryDate ? formatDate(item.expiryDate) : '-'}</td>
                      <td className="px-4 py-3 text-right font-mono font-medium text-slate-200">{formatCurrency(item.purchaseRate ?? item.rate ?? 0)}</td>
                      <td className="px-4 py-3 text-right text-slate-400">
                        <span className="inline-flex items-center justify-center px-2 py-0.5 rounded text-xs font-mono font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                          {item.gstPercent ?? 0}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-emerald-400">{formatCurrency(item.total ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {items.length === 0 && (
              <div className="p-8 text-center text-slate-500 italic">No line items found.</div>
            )}
          </motion.div>

          {/* Linked Purchase Return Debit Notes */}
          {status === 'COMPLETED' && (
            <motion.div variants={cardVariants} className="glass-card overflow-hidden">
              <div className="p-4 sm:p-6 border-b border-slate-700/50 flex flex-wrap justify-between items-center gap-2">
                <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-amber-400" />
                  Purchase Return Debit Notes ({linkedDebitNotes.length})
                </h2>
                {(isAdmin || hasPermission('debitNotes', 'create')) && (
                  <Link
                    to={`/purchases/${id}/debit-note`}
                    state={{ from: location.pathname + location.search }}
                    className="text-xs font-semibold text-amber-400 hover:text-amber-300 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Issue Return
                  </Link>
                )}
              </div>

              {linkedDebitNotes.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-400">
                  No debit notes issued against this purchase.
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {linkedDebitNotes.map((dn) => {
                    const isDnCancelled = dn.status === 'CANCELLED';
                    return (
                      <Link
                        key={dn._id}
                        to={`/debit-notes/${dn._id}`}
                        state={{ from: location.pathname + location.search }}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`font-mono font-semibold text-sm ${isDnCancelled ? 'text-rose-400 line-through' : 'text-amber-300'}`}>
                              {dn.debitNoteNumber}
                            </span>
                            <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full border ${
                              isDnCancelled
                                ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                                : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            }`}>
                              {dn.status}
                            </span>
                            <span className="text-xs text-slate-400 font-mono">
                              {formatDate(dn.debitNoteDate)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-1 truncate">
                            {(dn.items || []).length} line{(dn.items || []).length === 1 ? '' : 's'} returned
                            {dn.reason ? ` • ${dn.reason}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <span className={`font-mono font-bold text-sm ${isDnCancelled ? 'text-slate-500 line-through' : 'text-amber-400'}`}>
                            -{formatCurrency(dn.totals?.netTotal || 0)}
                          </span>
                          <ArrowRight className="w-4 h-4 text-slate-500" />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}
        </div>

        {/* Sidebar Summary */}
        <div className="space-y-6">
          <motion.div variants={cardVariants} className="glass-card overflow-hidden sticky top-6">
            <div className="p-4 sm:p-6 border-b border-slate-700/50 bg-slate-800/30">
              <h2 className="text-lg font-bold text-slate-100">Payment Summary</h2>
            </div>
            
            <div className="p-4 sm:p-6 space-y-3 text-sm">
              <div className="flex justify-between items-center text-slate-300">
                <span>Subtotal</span>
                <span className="text-slate-100 font-mono font-medium">{formatCurrency(totals.subtotal ?? 0)}</span>
              </div>
              
              {(totals.totalDiscount || 0) > 0 && (
                <div className="flex justify-between items-center text-rose-400">
                  <span>Total Discount</span>
                  <span className="font-mono">- {formatCurrency(totals.totalDiscount)}</span>
                </div>
              )}
              
              <div className="flex justify-between items-center text-slate-300">
                <span>Taxable Amount</span>
                <span className="text-slate-100 font-mono font-medium">{formatCurrency(totals.totalTaxable ?? 0)}</span>
              </div>
              
              <div className="pt-3 border-t border-slate-700/50 space-y-2">
                <div className="flex justify-between items-center text-slate-400 text-xs">
                  <span>CGST</span>
                  <span className="text-slate-300 font-mono">{formatCurrency(totals.totalCGST ?? 0)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-400 text-xs">
                  <span>SGST</span>
                  <span className="text-slate-300 font-mono">{formatCurrency(totals.totalSGST ?? 0)}</span>
                </div>
                {(totals.totalIGST || 0) > 0 && (
                  <div className="flex justify-between items-center text-slate-400 text-xs">
                    <span>IGST</span>
                    <span className="text-slate-300 font-mono">{formatCurrency(totals.totalIGST)}</span>
                  </div>
                )}
              </div>

              <div className="mt-4 pt-4 border-t border-slate-700/50 space-y-2.5">
                <div className="flex justify-between items-baseline">
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Grand Total</span>
                  <span className="text-2xl font-black font-mono text-emerald-400">
                    {formatCurrency(totals.grandTotal ?? 0)}
                  </span>
                </div>

                {activeDebitNoteTotal > 0 && (
                  <>
                    <div className="flex justify-between items-center text-amber-400 text-xs pt-2 border-t border-slate-700/40">
                      <span>Less: Commercial Debit Notes ({activeDebitNotes.length})</span>
                      <span className="font-mono font-semibold">- {formatCurrency(activeDebitNoteTotal)}</span>
                    </div>
                    <div className="flex justify-between items-baseline pt-1">
                      <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">Net Commercial Payable</span>
                      <span className="text-lg font-extrabold font-mono text-teal-400">
                        {formatCurrency(netCommercialPayable)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      Commercial adjusted balance. Statutory GST ITC adjustment follows supplier Credit Note.
                    </p>
                  </>
                )}
              </div>
            </div>
            
            {purchase.notes && (
              <div className="p-4 bg-amber-500/10 border-t border-amber-500/20 text-xs">
                <p className="font-bold text-amber-400 uppercase tracking-wider mb-1">Notes:</p>
                <p className="text-amber-100/90 leading-relaxed">{purchase.notes}</p>
              </div>
            )}
          </motion.div>
        </div>
      </div>
      <ConfirmActionModal
        isOpen={confirmAction === 'complete'}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeComplete}
        title="Complete Purchase & Receive Stock"
        message={`Completing ${purchase.purchaseNumber} will permanently add ${items.length} line item(s) to inventory and record the supplier commercial payable. Continue?`}
        confirmText="Complete & Receive"
        variant="primary"
        isBusy={completing}
      />

      <ConfirmActionModal
        isOpen={confirmAction === 'cancel'}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeCancel}
        title="Cancel Completed Purchase"
        message={`Cancelling ${purchase.purchaseNumber} will atomically reverse all stock received from this purchase and reverse the supplier ledger credit. Continue?`}
        confirmText="Cancel Purchase"
        variant="danger"
        isBusy={cancelling}
      />

      <ConfirmActionModal
        isOpen={confirmAction === 'delete'}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeDelete}
        title="Delete Draft Purchase"
        message={`Permanently delete draft ${purchase.purchaseNumber}? This action cannot be undone.`}
        confirmText="Delete Draft"
        variant="danger"
        isBusy={deleting}
      />
    </motion.div>
  );
}
