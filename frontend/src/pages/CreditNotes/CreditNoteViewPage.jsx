import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useParams, Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Printer,
  Download,
  RotateCcw,
  FileText,
  User,
  Receipt,
  XCircle,
  AlertTriangle,
  Loader2,
  X,
  RefreshCw,
  CheckCircle
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { creditNoteService } from '../../services/credits/creditNoteService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { CreditNoteViewPageSkeleton } from './CreditNoteViewPageSkeleton';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { useSWR, useMediaQuery } from '../../hooks';
import RefreshIndicator from '../../components/Common/Feedback/RefreshIndicator';
import PrintDialog from '../../features/documentPrinting/components/PrintDialog';
import CreditNoteDocument from '../../features/documentPrinting/renderers/CreditNoteDocument';
import { resolveDocumentPrintFormat, DOCUMENT_TYPES } from '../../features/documentPrinting/formats/documentPrintFormats';

const STRATEGY_BADGES = {
  ORIGINAL_BATCH: { label: 'Original Batch', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  MATCHING_ACTIVE_BATCH: { label: 'Matching Batch', cls: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
  NEW_RESTORATION_BATCH: { label: 'Restored Batch', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  FREE_STOCK: { label: 'Free Stock', cls: 'bg-slate-700/60 text-slate-300 border-slate-600' }
};

export default function CreditNoteViewPage() {
  const { id } = useParams();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { success, error } = useToast();
  const { user, admin, isAdmin, hasPermission } = useAuth();
  const isDesktop = useMediaQuery('(min-width: 900px)');

  const canCancel = isAdmin || hasPermission('creditNotes', 'cancel');

  const {
    data: creditNoteData,
    isLoading: loading,
    isValidating,
    error: swrError,
    mutate
  } = useSWR(
    id ? `credit-note-${id}` : null,
    () => creditNoteService.getCreditNote(id)
  );

  // Guard against truthy error envelopes ({ success: false, message: '...' })
  const creditNote = creditNoteData?.creditNote || (creditNoteData?._id ? creditNoteData : null);

  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const actionLockRef = useRef(false);

  const configuredFormat = resolveDocumentPrintFormat(
    user?.preferences || admin?.preferences,
    DOCUMENT_TYPES.CREDIT_NOTE
  );
  const [previewFormat, setPreviewFormat] = useState(configuredFormat);

  useEffect(() => {
    setPreviewFormat(configuredFormat);
  }, [configuredFormat]);

  // Reset modal state on route switch
  useEffect(() => {
    setShowCancelModal(false);
    setCancelReason('');
    setShowPrintDialog(false);
  }, [id]);

  // Keyboard shortcuts: Ctrl+P -> PrintDialog, Escape -> close cancel modal
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 'P')) {
        if (showCancelModal || showPrintDialog) return;
        e.preventDefault();
        setShowPrintDialog(true);
      }
      if (e.key === 'Escape' && !cancelling) {
        setShowCancelModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showCancelModal, showPrintDialog, cancelling]);

  useEffect(() => {
    if (!showCancelModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [showCancelModal]);

  useEffect(() => {
    if (creditNote?.creditNoteNumber) {
      document.title = `CreditNote_${creditNote.creditNoteNumber}`;
      return () => {
        document.title = 'Bharat Enterprise - Billing System';
      };
    }
  }, [creditNote?.creditNoteNumber]);

  const handleDownloadPdf = async () => {
    if (!creditNote || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const blob = await creditNoteService.getCreditNotePDFBlob(id);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `CreditNote_${creditNote.creditNoteNumber || id}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 1500);
    } catch (err) {
      error(err?.response?.data?.message || 'Failed to download PDF. You can also save via Print dialog.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (actionLockRef.current || cancelling) return;
    const trimmed = cancelReason.trim();
    if (trimmed.length < 3) {
      error('Please enter a cancellation reason (at least 3 characters).');
      return;
    }

    actionLockRef.current = true;
    setCancelling(true);
    try {
      const res = await creditNoteService.cancelCreditNote(id, trimmed);
      if (res?.creditNote) {
        mutate({ success: true, creditNote: res.creditNote }, false);
      } else {
        await mutate();
      }
      queryClient.invalidateQueries({ queryKey: ['customer-summary'] });
      queryClient.invalidateQueries({ queryKey: ['customer-invoices'] });
      queryClient.invalidateQueries({ queryKey: ['customer-unpaid'] });
      queryClient.invalidateQueries({ queryKey: ['customer-payments'] });
      queryClient.invalidateQueries({ queryKey: ['customer-credit-notes'] });
      queryClient.invalidateQueries({ queryKey: ['sales-analytics'] });
      queryClient.invalidateQueries({ queryKey: ['gst-report'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-analytics'] });

      setShowCancelModal(false);
      setCancelReason('');
      success('Credit note cancelled and inventory/balances reconciled.');
    } catch (err) {
      error(err?.response?.data?.message || err?.message || 'Failed to cancel credit note');
    } finally {
      actionLockRef.current = false;
      setCancelling(false);
    }
  };

  if (loading && !creditNote) {
    return <CreditNoteViewPageSkeleton />;
  }

  if (swrError && !creditNote) {
    return (
      <div className="glass-card p-10 text-center max-w-lg mx-auto my-8 space-y-4">
        <AlertTriangle className="w-10 h-10 text-rose-400 mx-auto" />
        <p className="text-slate-200 font-semibold">Failed to load Credit Note</p>
        <p className="text-xs text-slate-400">
          {swrError?.response?.data?.message || swrError?.message || 'Please check your connection and try again.'}
        </p>
        <div className="flex justify-center gap-2.5">
          <button type="button" onClick={() => mutate()} className="btn btn-secondary text-xs inline-flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
          <Link to="/credit-notes" className="btn btn-primary text-xs">
            Back to Credit Notes
          </Link>
        </div>
      </div>
    );
  }

  if (!creditNote) {
    return (
      <div className="glass-card p-12 text-center max-w-lg mx-auto my-8 space-y-4">
        <p className="text-slate-400 text-base">Credit note not found</p>
        <Link to="/credit-notes" className="btn btn-primary inline-flex items-center gap-2 text-xs">
          <ArrowLeft className="w-4 h-4" />
          Back to Credit Notes
        </Link>
      </div>
    );
  }

  const rawInvoiceId = typeof creditNote.invoiceId === 'object' ? creditNote.invoiceId?._id : creditNote.invoiceId;
  const backPath = location.state?.from || '/credit-notes';
  const isCancelled = creditNote.status === 'CANCELLED';
  const isIGST = Boolean(creditNote.isIGST || (Number(creditNote.totals?.totalIGST) || 0) > 0);
  const items = Array.isArray(creditNote.items) ? creditNote.items : [];
  const totalDiscount = Number(creditNote.totals?.totalDiscount) || 0;
  const totalTaxable = Number(creditNote.totals?.totalTaxable) || 0;
  const baseAmount = Number(creditNote.totals?.baseAmount) > 0
    ? Number(creditNote.totals.baseAmount)
    : Math.round((totalTaxable + totalDiscount) * 100) / 100;

  return (
    <>
      <div className="space-y-6 no-print">
        {/* Enterprise 2-Tier Header Card */}
        <div className="glass-card p-4 sm:p-5 border border-slate-800/80 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Left Identity */}
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to={backPath}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded-xl bg-slate-800/70 hover:bg-slate-700/80 border border-slate-700/60 text-slate-300 hover:text-slate-100 text-xs font-medium transition-colors"
              >
                <ArrowLeft className="w-4 h-4 text-slate-400" />
                <span>Back</span>
              </Link>

              <h1 className={`text-xl sm:text-2xl font-bold font-mono tracking-tight ${isCancelled ? 'text-rose-400 line-through' : 'text-amber-400'}`}>
                {creditNote.creditNoteNumber}
              </h1>

              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  isCancelled
                    ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                    : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                }`}
              >
                {isCancelled ? <XCircle className="w-3.5 h-3.5" /> : <CheckCircle className="w-3.5 h-3.5" />}
                {isCancelled ? 'CANCELLED' : 'ISSUED'}
              </span>

              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                GST Sec. 34(1)
              </span>

              {isIGST && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                  IGST
                </span>
              )}

              <RefreshIndicator isRefreshing={isValidating} size="sm" showText />
            </div>

            {/* Right Action Grid (2x2 on mobile, horizontal flex on sm+) */}
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPrintDialog(true)}
                className="btn btn-primary min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 px-3.5 text-xs font-medium"
              >
                <Printer className="w-4 h-4" />
                <span>Print / Save</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={downloadingPdf}
                className="btn btn-secondary min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 px-3.5 text-xs font-medium"
              >
                {downloadingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4 text-emerald-400" />
                )}
                <span>{downloadingPdf ? 'PDF...' : 'Download PDF'}</span>
              </button>

              {!isCancelled && canCancel && (
                <button
                  type="button"
                  onClick={() => setShowCancelModal(true)}
                  className="btn btn-secondary col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 px-3.5 text-xs font-medium text-rose-400 hover:text-rose-300 border-rose-500/30 hover:bg-rose-500/10"
                >
                  <XCircle className="w-4 h-4" />
                  <span>Cancel Voucher</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Cancelled Audit Banner */}
        {isCancelled && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 flex items-start gap-3">
            <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm space-y-1">
              <p className="font-bold text-rose-300">
                Voucher Cancelled {creditNote.cancelledAt ? `on ${formatDate(creditNote.cancelledAt)}` : ''}
              </p>
              {creditNote.cancelReason && (
                <p className="text-rose-200/90">Reason: {creditNote.cancelReason}</p>
              )}
              <p className="text-[11px] text-rose-300/75">
                Inventory has been re-deducted and customer balance + GST output reports have been reconciled.
              </p>
            </div>
          </div>
        )}

        {/* Free Unit GST Review Notice */}
        {creditNote.hasFreeUnitGstReview && !isCancelled && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-200 flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              This Credit Note includes returned free scheme units restored to stock at ₹0.00 commercial credit. Review GST scheme treatment with your CA if required.
            </span>
          </div>
        )}

        {/* 3-Column Metadata Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="glass-card p-4 border border-slate-800/80 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-amber-500/15 rounded-lg text-amber-400">
                <Receipt className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Voucher Reference</p>
                <p className="text-sm font-bold font-mono text-slate-100">{creditNote.creditNoteNumber}</p>
              </div>
            </div>
            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Against Invoice:</span>
                {rawInvoiceId ? (
                  <Link
                    to={`/invoices/${rawInvoiceId}`}
                    state={{ from: location.pathname }}
                    className="font-mono text-blue-400 hover:underline"
                  >
                    {creditNote.invoiceNumber || 'View Invoice'}
                  </Link>
                ) : (
                  <span className="font-mono text-slate-300">{creditNote.invoiceNumber || '-'}</span>
                )}
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Voucher Date:</span>
                <span className="font-mono text-slate-200">{formatDate(creditNote.creditNoteDate || creditNote.createdAt)}</span>
              </div>
              {creditNote.invoiceDate && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Orig. Inv Date:</span>
                  <span className="font-mono text-slate-300">{formatDate(creditNote.invoiceDate)}</span>
                </div>
              )}
              {creditNote.financialYear && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Financial Year:</span>
                  <span className="font-mono text-slate-300">FY {creditNote.financialYear}</span>
                </div>
              )}
            </div>
          </div>

          <div className="glass-card p-4 border border-slate-800/80 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-blue-500/15 rounded-lg text-blue-400">
                <User className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-400">Customer</p>
                <p className="text-sm font-semibold text-slate-100 truncate">
                  {creditNote.customer?.customerName || 'Customer'}
                </p>
              </div>
            </div>
            <div className="space-y-1 text-xs">
              {creditNote.customer?.phone && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Phone:</span>
                  <span className="font-mono text-slate-200">{creditNote.customer.phone}</span>
                </div>
              )}
              {creditNote.customer?.gstin && (
                <div className="flex justify-between">
                  <span className="text-slate-400">GSTIN:</span>
                  <span className="font-mono text-slate-200">{creditNote.customer.gstin}</span>
                </div>
              )}
              {creditNote.customer?.address && (
                <p className="text-slate-400 line-clamp-2 pt-1">{creditNote.customer.address}</p>
              )}
            </div>
          </div>

          <div className="glass-card p-4 border border-slate-800/80 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-emerald-500/15 rounded-lg text-emerald-400">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Net Credit Amount</p>
                <p className={`text-xl font-bold font-mono ${isCancelled ? 'text-slate-500 line-through' : 'text-emerald-400'}`}>
                  {formatCurrency(creditNote.totals?.netTotal || 0)}
                </p>
              </div>
            </div>
            <div className="space-y-1 text-xs">
              {totalDiscount > 0 && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Subtotal:</span>
                    <span className="font-mono text-slate-300">{formatCurrency(baseAmount)}</span>
                  </div>
                  <div className="flex justify-between text-rose-400">
                    <span>Discount:</span>
                    <span className="font-mono">-{formatCurrency(totalDiscount)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between">
                <span className="text-slate-400">Taxable:</span>
                <span className="font-mono text-slate-200">{formatCurrency(totalTaxable)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">{isIGST ? 'IGST:' : 'GST (CGST+SGST):'}</span>
                <span className="font-mono text-slate-200">{formatCurrency(creditNote.totals?.totalGST || 0)}</span>
              </div>
              {(Number(creditNote.totals?.roundOff) || 0) !== 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Round Off:</span>
                  <span className="font-mono text-slate-300">
                    {Number(creditNote.totals.roundOff) >= 0
                      ? `+₹${Number(creditNote.totals.roundOff).toFixed(2)}`
                      : `-₹${Math.abs(Number(creditNote.totals.roundOff)).toFixed(2)}`}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Returned Items + Stock Restoration Audit Lineage */}
        <div className="glass-card p-4 sm:p-6 border border-slate-800/80 space-y-4">
          <h2 className="text-base sm:text-lg font-semibold text-slate-100 flex items-center gap-2">
            <RotateCcw className="w-5 h-5 text-amber-400" />
            Returned Items ({items.length})
          </h2>

          {isDesktop ? (
            <div className="overflow-x-auto">
              <table className="table w-full text-sm">
                <thead>
                  <tr>
                    <th className="text-left">Product / HSN / Stock Lineage</th>
                    <th className="text-center">Paid Qty</th>
                    <th className="text-center">Free Qty</th>
                    <th className="text-right">Rate</th>
                    <th className="text-center">Disc%</th>
                    <th className="text-center">GST%</th>
                    <th className="text-right">Taxable</th>
                    <th className="text-right">GST</th>
                    <th className="text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => {
                    const itemRate = item.rate ?? item.ratePerUnit ?? 0;
                    const itemGstPct = item.gstPercent ?? item.gstPercentage ?? 0;
                    const itemTotal = item.totalAmount ?? item.total ?? 0;
                    return (
                      <tr key={idx} className="hover:bg-slate-800/40">
                        <td className="text-left">
                          <p className="font-medium text-slate-100">{item.productName}</p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {item.hsnCode && (
                              <span className="text-[10px] font-mono text-slate-400">HSN: {item.hsnCode}</span>
                            )}
                            {Array.isArray(item.stockRestorations) && item.stockRestorations.length > 0 ? (
                              item.stockRestorations.map((sr, sIdx) => {
                                const badge = STRATEGY_BADGES[sr.restorationStrategy] || STRATEGY_BADGES.FREE_STOCK;
                                const bNo = sr.restoredBatchNo || sr.batchNo;
                                return (
                                  <span
                                    key={sIdx}
                                    className={`px-1.5 py-0.5 text-[10px] font-mono rounded border ${badge.cls}`}
                                  >
                                    {badge.label}
                                    {bNo && bNo !== 'UNNAMED' ? `: ${bNo}` : ''}
                                    {` ×${sr.quantity}`}
                                  </span>
                                );
                              })
                            ) : item.batchNo && item.batchNo !== 'UNNAMED' ? (
                              <span className="text-[10px] font-mono text-slate-400">Batch: {item.batchNo}</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="text-center font-mono font-semibold text-slate-100">{item.quantityReturned}</td>
                        <td className="text-center font-mono text-slate-400">{item.freeQuantityReturned || 0}</td>
                        <td className="text-right font-mono text-slate-300">{formatCurrency(itemRate)}</td>
                        <td className="text-center font-mono text-slate-400">{Number(item.schemeDiscount) || 0}%</td>
                        <td className="text-center font-mono text-slate-300">{itemGstPct}%</td>
                        <td className="text-right font-mono text-slate-300">{formatCurrency(item.taxableAmount)}</td>
                        <td className="text-right font-mono text-slate-300">{formatCurrency(item.gstAmount)}</td>
                        <td className="text-right font-mono font-semibold text-emerald-400">{formatCurrency(itemTotal)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item, idx) => {
                const itemRate = item.rate ?? item.ratePerUnit ?? 0;
                const itemGstPct = item.gstPercent ?? item.gstPercentage ?? 0;
                const itemTotal = item.totalAmount ?? item.total ?? 0;
                return (
                  <div key={idx} className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-slate-100">{item.productName}</p>
                        <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                          Qty: {item.quantityReturned}
                          {(item.freeQuantityReturned || 0) > 0 ? ` (+${item.freeQuantityReturned}F)` : ''} · Rate: {formatCurrency(itemRate)}
                          {Number(item.schemeDiscount) > 0 ? ` · Disc ${Number(item.schemeDiscount)}%` : ''} · GST {itemGstPct}%
                        </p>
                      </div>
                      <p className="font-mono font-bold text-sm text-emerald-400 shrink-0">
                        {formatCurrency(itemTotal)}
                      </p>
                    </div>
                    {(item.hsnCode || (Array.isArray(item.stockRestorations) && item.stockRestorations.length > 0) || (item.batchNo && item.batchNo !== 'UNNAMED')) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.hsnCode && (
                          <span className="text-[10px] font-mono text-slate-400">HSN: {item.hsnCode}</span>
                        )}
                        {Array.isArray(item.stockRestorations) && item.stockRestorations.length > 0 ? (
                          item.stockRestorations.map((sr, sIdx) => {
                            const badge = STRATEGY_BADGES[sr.restorationStrategy] || STRATEGY_BADGES.FREE_STOCK;
                            const bNo = sr.restoredBatchNo || sr.batchNo;
                            return (
                              <span
                                key={sIdx}
                                className={`px-1.5 py-0.5 text-[10px] font-mono rounded border ${badge.cls}`}
                              >
                                {badge.label}
                                {bNo && bNo !== 'UNNAMED' ? `: ${bNo}` : ''}
                                {` ×${sr.quantity}`}
                              </span>
                            );
                          })
                        ) : item.batchNo && item.batchNo !== 'UNNAMED' ? (
                          <span className="text-[10px] font-mono text-slate-400">Batch: {item.batchNo}</span>
                        ) : null}
                      </div>
                    )}
                    <div className="flex justify-between text-[11px] font-mono text-slate-400 pt-1.5 border-t border-slate-800/80">
                      <span>Taxable: {formatCurrency(item.taxableAmount)}</span>
                      <span>GST: {formatCurrency(item.gstAmount)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {(creditNote.reason || creditNote.reasonCategory) && (
            <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 text-xs space-y-1">
              <p className="font-bold uppercase tracking-wider text-slate-400">
                Return Reason {creditNote.reasonCategory ? `· ${creditNote.reasonCategory.replace(/_/g, ' ')}` : ''}
              </p>
              <p className="text-slate-200 whitespace-pre-wrap break-words">
                {creditNote.reason || 'No additional remarks'}
              </p>
            </div>
          )}
        </div>

        {/* Document Preview Area */}
        <div className="w-full space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-slate-900/80 border border-slate-800 rounded-2xl">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-amber-500/10 rounded-xl text-amber-400">
                <Printer className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-semibold text-slate-200">
                  Document Preview ({previewFormat === 'THERMAL_80' ? 'Thermal 80mm' : previewFormat === 'THERMAL_58' ? 'Thermal 58mm' : 'A4 / A5 Sheet'})
                </h3>
                <p className="text-[11px] text-slate-400">
                  Statutory GST Section 34(1) printable voucher preview
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: 'A4', label: 'A4 / A5' },
                { id: 'THERMAL_80', label: 'Thermal 80mm' },
                { id: 'THERMAL_58', label: 'Thermal 58mm' }
              ].map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => setPreviewFormat(fmt.id)}
                  className={`text-xs px-2.5 py-1 rounded-lg font-medium transition-colors ${
                    previewFormat === fmt.id
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-800/60 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="w-full overflow-x-auto pb-4 flex justify-start sm:justify-center">
            <div
              className={`bg-white border-2 border-slate-300 shadow-xl shrink-0 my-0 sm:mx-auto ${
                previewFormat === 'THERMAL_80'
                  ? 'max-w-[74mm] sm:max-w-[320px] p-2'
                  : previewFormat === 'THERMAL_58'
                    ? 'max-w-[52mm] sm:max-w-[260px] p-1.5'
                    : 'max-w-[190mm] p-2'
              }`}
              style={{
                width: previewFormat === 'THERMAL_80' ? '74mm' : previewFormat === 'THERMAL_58' ? '52mm' : '190mm',
                color: '#000000',
                margin: '0 auto'
              }}
            >
              <CreditNoteDocument creditNote={creditNote} format={previewFormat} admin={admin} />
            </div>
          </div>
        </div>
      </div>

      {/* Native Browser Print Fallback (File -> Print) */}
      <div className="hidden print:block">
        <CreditNoteDocument creditNote={creditNote} format={previewFormat} admin={admin} />
      </div>

      {/* Print Dialog */}
      <PrintDialog
        isOpen={showPrintDialog}
        onClose={() => setShowPrintDialog(false)}
        documentType={DOCUMENT_TYPES.CREDIT_NOTE}
        title={`Print Credit Note ${creditNote.creditNoteNumber || ''}`}
        initialFormat={previewFormat}
        renderDocument={(activeFormat) => (
          <CreditNoteDocument creditNote={creditNote} format={activeFormat} admin={admin} />
        )}
      />

      {/* Cancel Credit Note Modal */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showCancelModal && (
            <div
              className="fixed inset-0 z-[100] bg-slate-950/75 flex items-end sm:items-center justify-center sm:p-4 no-print"
              onClick={() => !cancelling && setShowCancelModal(false)}
              role="dialog"
              aria-modal="true"
              aria-label="Cancel Credit Note"
            >
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md bg-slate-900 border border-rose-500/30 rounded-t-2xl sm:rounded-2xl shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-rose-500/15 text-rose-400">
                    <XCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-100">Cancel Credit Note</h3>
                    <p className="text-xs font-mono text-rose-300">{creditNote.creditNoteNumber}</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => setShowCancelModal(false)}
                  aria-label="Close cancel dialog"
                  className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                Cancelling this Credit Note will atomically re-deduct the returned units from inventory, reverse the customer credit of{' '}
                <strong className="font-mono text-slate-100">{formatCurrency(creditNote.totals?.netTotal || 0)}</strong>, and exclude it from GST reports. The voucher will be retained as CANCELLED for audit history.
              </p>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="label mb-0">Cancellation Reason *</label>
                  <span className="text-[11px] font-mono text-slate-500">{cancelReason.length}/500</span>
                </div>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="input w-full"
                  placeholder="Enter reason (min 3 characters)..."
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => setShowCancelModal(false)}
                  className="btn btn-secondary min-h-[44px]"
                >
                  Keep Voucher
                </button>
                <button
                  type="button"
                  disabled={cancelling || cancelReason.trim().length < 3}
                  onClick={handleConfirmCancel}
                  className="btn bg-rose-600 hover:bg-rose-500 text-white border-0 min-h-[44px] flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {cancelling ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Cancelling...
                    </>
                  ) : (
                    <span>Confirm Cancel</span>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>,
        document.body
      )}
    </>
  );
}
