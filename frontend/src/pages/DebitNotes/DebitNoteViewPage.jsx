import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useParams, Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Printer,
  RotateCcw,
  FileText,
  Truck,
  Receipt,
  XCircle,
  CheckCircle,
  ShieldCheck,
  History,
  AlertTriangle,
  Loader2,
  X,
  Info,
  Layers,
  Clock
} from 'lucide-react';
import debitNoteService from '../../services/debitNoteService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { toISTDateYMD } from '../../utils/paiseMath';
import DebitNoteViewPageSkeleton from './DebitNoteViewPageSkeleton';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { useSWR } from '../../hooks';
import RefreshIndicator from '../../components/Common/Feedback/RefreshIndicator';
import PrintDialog from '../../features/documentPrinting/components/PrintDialog';
import DebitNoteDocument from '../../features/documentPrinting/renderers/DebitNoteDocument';
import {
  resolveDocumentPrintFormat,
  DOCUMENT_TYPES
} from '../../features/documentPrinting/formats/documentPrintFormats';

const REASON_LABELS = {
  DAMAGED: 'Damaged Goods',
  EXPIRED: 'Expired / Near Expiry',
  WRONG_ITEM: 'Wrong Item Delivered',
  EXCESS_STOCK: 'Excess Stock Returned',
  QUALITY_ISSUE: 'Quality Issue',
  SHORT_SUPPLY: 'Short Supply',
  OTHER: 'Other'
};

const ACCEPTANCE_BADGES = {
  PENDING: {
    label: 'Pending Acknowledgement',
    cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    icon: Clock
  },
  ACCEPTED: {
    label: 'Accepted by Supplier',
    cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    icon: CheckCircle
  },
  DISPUTED: {
    label: 'Disputed by Supplier',
    cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    icon: AlertTriangle
  }
};

const GST_RECON_BADGES = {
  PENDING_SUPPLIER_CN: {
    label: 'Pending Supplier CN',
    cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    icon: Clock
  },
  MATCHED: {
    label: 'Supplier CN Matched',
    cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    icon: CheckCircle
  },
  NOT_APPLICABLE: {
    label: 'Not Applicable (No GST)',
    cls: 'bg-slate-800 text-slate-300 border-slate-700',
    icon: Info
  }
};

function formatReconStatusLabel(field, status) {
  if (!status) return '-';
  if (field === 'supplierAcceptanceStatus') {
    return ACCEPTANCE_BADGES[status]?.label || status.replace(/_/g, ' ');
  }
  return GST_RECON_BADGES[status]?.label || status.replace(/_/g, ' ');
}

function isAdminCorrectionTransition(field, currentStatus, nextStatus) {
  if (!field || !currentStatus || !nextStatus) return false;
  if (field === 'supplierAcceptanceStatus') {
    if (currentStatus === 'ACCEPTED' && nextStatus !== 'ACCEPTED') return true;
    if (currentStatus === 'DISPUTED' && nextStatus === 'PENDING') return true;
    return false;
  }
  if (field === 'gstReconciliationStatus') {
    if (currentStatus === 'MATCHED') return true; // Reopening or amending matched CN
    if (currentStatus === 'NOT_APPLICABLE' && nextStatus !== 'NOT_APPLICABLE') return true;
    return false;
  }
  return false;
}

export default function DebitNoteViewPage() {
  const { id } = useParams();
  const location = useLocation();
  const backPath = location.state?.from || '/debit-notes';
  const actionLockRef = useRef(false);

  const { showToast } = useToast();
  const { user, admin, isAdmin, hasPermission } = useAuth();
  const isAdminUser = typeof isAdmin === 'function' ? isAdmin() : Boolean(isAdmin);
  const canCancel = isAdminUser || hasPermission('debitNotes', 'cancel');
  const canReconcile = isAdminUser || hasPermission('debitNotes', 'reconcile');

  const {
    data: debitNoteData,
    isLoading: loading,
    isValidating,
    mutate
  } = useSWR(id ? `debit-note-${id}` : null, () => debitNoteService.getDebitNote(id), {
    ttl: 30 * 1000
  });

  const debitNote = debitNoteData?.debitNote || null;

  const configuredFormat = resolveDocumentPrintFormat(
    user?.preferences || admin?.preferences,
    DOCUMENT_TYPES.DEBIT_NOTE
  );
  const [previewFormat, setPreviewFormat] = useState(configuredFormat);
  const [showPrintDialog, setShowPrintDialog] = useState(false);

  // Cancel modal state
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  // Reconciliation modal state
  const [reconcileModal, setReconcileModal] = useState({ open: false, field: null });
  const [reconNewStatus, setReconNewStatus] = useState('');
  const [reconCnNumber, setReconCnNumber] = useState('');
  const [reconCnDate, setReconCnDate] = useState('');
  const [reconNotes, setReconNotes] = useState('');
  const [reconSubmitting, setReconSubmitting] = useState(false);

  useEffect(() => {
    setPreviewFormat(configuredFormat);
  }, [configuredFormat]);

  // Reset modals on route id switch
  useEffect(() => {
    setShowCancelModal(false);
    setCancelReason('');
    setReconcileModal({ open: false, field: null });
    setShowPrintDialog(false);
  }, [id]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 'P')) {
        if (showCancelModal || reconcileModal.open || showPrintDialog) return;
        e.preventDefault();
        setShowPrintDialog(true);
      }
      if (e.key === 'Escape') {
        if (!cancelling) setShowCancelModal(false);
        if (!reconSubmitting) setReconcileModal({ open: false, field: null });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cancelling, reconSubmitting, showCancelModal, reconcileModal.open, showPrintDialog]);

  useEffect(() => {
    if (debitNote?.debitNoteNumber) {
      document.title = `DebitNote_${debitNote.debitNoteNumber}`;
      return () => {
        document.title = 'Bharat Enterprise - Billing System';
      };
    }
  }, [debitNote?.debitNoteNumber]);

  const handleConfirmCancel = async () => {
    if (actionLockRef.current || cancelling) return;
    actionLockRef.current = true;
    setCancelling(true);
    try {
      const res = await debitNoteService.cancelDebitNote(id, cancelReason.trim());
      if (res?.debitNote) {
        mutate({ success: true, debitNote: res.debitNote }, false);
      } else {
        await mutate();
      }
      setShowCancelModal(false);
      setCancelReason('');
      showToast('Debit note cancelled and inventory restored.', 'success');
    } catch (err) {
      showToast(err?.response?.data?.message || err?.message || 'Failed to cancel debit note', 'error');
    } finally {
      actionLockRef.current = false;
      setCancelling(false);
    }
  };

  const openReconcileModal = (field) => {
    if (!debitNote) return;
    setReconcileModal({ open: true, field });
    setReconNotes('');
    if (field === 'supplierAcceptanceStatus') {
      const cur = debitNote.supplierAcceptanceStatus || 'PENDING';
      setReconNewStatus(cur === 'PENDING' ? 'ACCEPTED' : cur === 'DISPUTED' ? 'ACCEPTED' : 'PENDING');
      setReconCnNumber('');
      setReconCnDate('');
    } else {
      const cur = debitNote.gstReconciliationStatus || 'PENDING_SUPPLIER_CN';
      setReconNewStatus(cur === 'PENDING_SUPPLIER_CN' ? 'MATCHED' : 'PENDING_SUPPLIER_CN');
      setReconCnNumber(debitNote.supplierCreditNoteNumber || '');
      setReconCnDate(toISTDateYMD(debitNote.supplierCreditNoteDate));
    }
  };

  const currentReconStatus =
    reconcileModal.field === 'supplierAcceptanceStatus'
      ? debitNote?.supplierAcceptanceStatus || 'PENDING'
      : debitNote?.gstReconciliationStatus || 'PENDING_SUPPLIER_CN';

  const autoIsCorrection = isAdminCorrectionTransition(
    reconcileModal.field,
    currentReconStatus,
    reconNewStatus
  );

  const reconValidationError = (() => {
    if (!reconcileModal.open || !debitNote) return null;
    const trimmedNotes = reconNotes.trim();

    // Prevent no-op same-status submissions except GST MATCHED -> MATCHED (CN # / date amendment)
    if (
      reconNewStatus === currentReconStatus &&
      !(reconcileModal.field === 'gstReconciliationStatus' && currentReconStatus === 'MATCHED')
    ) {
      return 'Select a different status to record a reconciliation change.';
    }

    if (reconcileModal.field === 'gstReconciliationStatus' && reconNewStatus === 'MATCHED') {
      if (!reconCnNumber.trim()) return 'Supplier GST Credit Note number is required.';
      if (!reconCnDate) return 'Supplier GST Credit Note date is required.';
    }

    if (autoIsCorrection) {
      if (!isAdminUser) return 'Admin authorization is required for correction/reversal transitions.';
      if (trimmedNotes.length < 10) return 'Admin correction reason must be at least 10 characters.';
    } else if (
      reconcileModal.field === 'gstReconciliationStatus' &&
      reconNewStatus === 'NOT_APPLICABLE'
    ) {
      if (trimmedNotes.length < 10) {
        return 'Marking GST reconciliation Not Applicable requires a reason (min 10 characters).';
      }
    } else if (
      reconcileModal.field === 'supplierAcceptanceStatus' &&
      currentReconStatus === 'DISPUTED' &&
      reconNewStatus === 'ACCEPTED'
    ) {
      if (trimmedNotes.length < 3) {
        return 'Resolving a disputed note to Accepted requires brief resolution notes (min 3 chars).';
      }
    }

    return null;
  })();

  const handleSubmitReconciliation = async () => {
    if (actionLockRef.current || reconSubmitting || !debitNote || !reconcileModal.field) return;
    if (reconValidationError) {
      showToast(reconValidationError, 'error');
      return;
    }

    actionLockRef.current = true;
    setReconSubmitting(true);

    try {
      const field = reconcileModal.field;
      const expectedPreviousStatus =
        field === 'supplierAcceptanceStatus'
          ? debitNote.supplierAcceptanceStatus
          : debitNote.gstReconciliationStatus;

      const payload = {
        field,
        expectedPreviousStatus,
        newStatus: reconNewStatus,
        notes: reconNotes.trim(),
        ...(autoIsCorrection ? { isCorrection: true, correctionReason: reconNotes.trim() } : {})
      };

      if (field === 'gstReconciliationStatus' && reconNewStatus === 'MATCHED') {
        payload.supplierCreditNoteNumber = reconCnNumber.trim();
        payload.supplierCreditNoteDate = reconCnDate;
      }

      const res = await debitNoteService.updateReconciliation(id, payload);
      if (res?.debitNote) {
        mutate({ success: true, debitNote: res.debitNote }, false);
      } else {
        await mutate();
      }
      setReconcileModal({ open: false, field: null });
      showToast('Reconciliation status updated and audit logged.', 'success');
    } catch (err) {
      showToast(err?.response?.data?.message || err?.message || 'Failed to update reconciliation', 'error');
    } finally {
      actionLockRef.current = false;
      setReconSubmitting(false);
    }
  };

  if (loading) return <DebitNoteViewPageSkeleton />;
  if (!debitNote) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="glass-card p-10 text-center space-y-4">
          <p className="text-slate-300 text-lg">Debit note not found</p>
          <Link to={backPath} className="btn btn-primary inline-flex items-center gap-2 min-h-[44px]">
            <ArrowLeft className="w-4 h-4" />
            Back to Debit Notes
          </Link>
        </div>
      </div>
    );
  }

  const isCancelled = debitNote.status === 'CANCELLED';
  const isGstMatched = debitNote.gstReconciliationStatus === 'MATCHED';
  const isIGST = Boolean(debitNote.isIGST || (Number(debitNote.totals?.totalIGST) || 0) > 0);
  const hasGst = (Number(debitNote.totals?.totalGST) || 0) > 0;
  const auditLog = Array.isArray(debitNote.reconciliationAuditLog)
    ? [...debitNote.reconciliationAuditLog].reverse()
    : [];

  const purchaseLinkId = debitNote.purchaseId?._id || debitNote.purchaseId;
  const supplierLinkId = debitNote.supplierId?._id || debitNote.supplierId;

  const accStatus = debitNote.supplierAcceptanceStatus || 'PENDING';
  const gstStatus = debitNote.gstReconciliationStatus || 'NOT_APPLICABLE';
  const accBadge = ACCEPTANCE_BADGES[accStatus] || ACCEPTANCE_BADGES.PENDING;
  const gstBadge = GST_RECON_BADGES[gstStatus] || GST_RECON_BADGES.NOT_APPLICABLE;
  const AccIcon = accBadge.icon;
  const GstIcon = gstBadge.icon;

  const isAccTerminalForNonAdmin = accStatus === 'ACCEPTED' && !isAdminUser;
  const isGstTerminalForNonAdmin =
    (gstStatus === 'MATCHED' || gstStatus === 'NOT_APPLICABLE') && !isAdminUser;

  const minNotesLen = autoIsCorrection || reconNewStatus === 'NOT_APPLICABLE'
    ? 10
    : reconcileModal.field === 'supplierAcceptanceStatus' &&
      currentReconStatus === 'DISPUTED' &&
      reconNewStatus === 'ACCEPTED'
    ? 3
    : 0;

  return (
    <>
      <div className="p-3 sm:p-6 max-w-7xl mx-auto space-y-6">
        {/* Actions Bar — Mobile 2x2 Grid / Desktop Flex */}
        <div className="glass-card p-3.5 sm:p-4 border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <Link
              to={backPath}
              className="btn btn-secondary text-xs sm:text-sm min-h-[44px] sm:min-h-0 sm:py-2 px-3 inline-flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </Link>

            <button
              type="button"
              onClick={() => setShowPrintDialog(true)}
              className="btn btn-primary text-xs sm:text-sm min-h-[44px] sm:min-h-0 sm:py-2 px-3.5 inline-flex items-center justify-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              Print / Save PDF
            </button>

            {!isCancelled && canCancel && (
              <button
                type="button"
                disabled={isGstMatched}
                onClick={() => setShowCancelModal(true)}
                title={
                  isGstMatched
                    ? 'Reverse Supplier GST Credit Note match (Admin correction) before cancelling'
                    : 'Cancel this Debit Note and restore inventory'
                }
                className="col-span-2 sm:col-span-1 btn btn-secondary border-rose-500/30 text-rose-400 hover:bg-rose-500/10 text-xs sm:text-sm min-h-[44px] sm:min-h-0 sm:py-2 px-3 inline-flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <XCircle className="w-4 h-4" />
                {isGstMatched ? 'Cancel Locked (CN Matched)' : 'Cancel Debit Note'}
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2.5">
            <RefreshIndicator isRefreshing={isValidating} size="sm" />
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                isCancelled
                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                  : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
              }`}
            >
              {isCancelled ? <XCircle className="w-3.5 h-3.5" /> : <CheckCircle className="w-3.5 h-3.5" />}
              {debitNote.status}
            </span>
          </div>
        </div>

        {/* Cancelled Notice Banner */}
        {isCancelled && (
          <div className="glass-card p-4 border border-rose-500/30 bg-rose-500/10 text-xs sm:text-sm text-rose-200 flex items-start gap-3 no-print">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-rose-300">
                This Debit Note was cancelled on {formatDate(debitNote.cancelledAt)}. Inventory was restored and
                supplier commercial balance was reversed.
              </p>
              {debitNote.cancelReason && (
                <p className="text-rose-200/80 mt-0.5">Cancellation reason: {debitNote.cancelReason}</p>
              )}
            </div>
          </div>
        )}

        {/* 3 Detail Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 no-print">
          <div className="glass-card p-4 border border-slate-800/80 space-y-2.5">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-500/15 border border-amber-500/25 rounded-lg text-amber-400">
                <Receipt className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-400">Purchase Return Debit Note</p>
                <p className="text-base sm:text-lg font-bold font-mono text-amber-400 truncate">
                  {debitNote.debitNoteNumber}
                </p>
              </div>
            </div>
            <div className="space-y-1 text-xs sm:text-sm pt-1 border-t border-slate-800">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Against Purchase:</span>
                {purchaseLinkId ? (
                  <Link
                    to={`/purchases/${purchaseLinkId}`}
                    state={{ from: location.pathname + location.search }}
                    className="font-mono text-blue-400 hover:underline"
                  >
                    {debitNote.purchaseNumber}
                  </Link>
                ) : (
                  <span className="font-mono text-slate-200">{debitNote.purchaseNumber || '-'}</span>
                )}
              </div>
              {debitNote.supplierInvoiceNumber && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Supplier Bill #:</span>
                  <span className="font-mono text-slate-200">{debitNote.supplierInvoiceNumber}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Date / FY:</span>
                <span className="font-mono text-slate-200">
                  {formatDate(debitNote.debitNoteDate || debitNote.createdAt)} · {debitNote.financialYear}
                </span>
              </div>
            </div>
          </div>

          <div className="glass-card p-4 border border-slate-800/80 space-y-2.5">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-500/15 border border-blue-500/25 rounded-lg text-blue-400">
                <Truck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-400">Supplier</p>
                {supplierLinkId ? (
                  <Link
                    to={`/suppliers/${supplierLinkId}`}
                    state={{ from: location.pathname + location.search }}
                    className="text-base font-semibold text-slate-100 hover:text-blue-400 truncate block"
                  >
                    {debitNote.supplier?.name || 'Supplier'}
                  </Link>
                ) : (
                  <p className="text-base font-semibold text-slate-100 truncate">
                    {debitNote.supplier?.name || 'Supplier'}
                  </p>
                )}
              </div>
            </div>
            <div className="space-y-1 text-xs sm:text-sm pt-1 border-t border-slate-800">
              {debitNote.supplier?.gstin && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">GSTIN:</span>
                  <span className="font-mono text-slate-200">{debitNote.supplier.gstin}</span>
                </div>
              )}
              {debitNote.supplier?.phone && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Phone:</span>
                  <span className="font-mono text-slate-200">{debitNote.supplier.phone}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Reason:</span>
                <span className="text-slate-200">
                  {REASON_LABELS[debitNote.reasonCategory] || debitNote.reasonCategory}
                </span>
              </div>
            </div>
          </div>

          <div className="glass-card p-4 border border-slate-800/80 space-y-2.5">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-500/15 border border-amber-500/25 rounded-lg text-amber-400">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Net Commercial Debit</p>
                <p
                  className={`text-xl font-bold font-mono ${
                    isCancelled ? 'text-rose-400 line-through' : 'text-amber-400'
                  }`}
                >
                  {formatCurrency(debitNote.totals?.netTotal || 0)}
                </p>
              </div>
            </div>
            <div className="space-y-1 text-xs sm:text-sm pt-1 border-t border-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-400">Taxable:</span>
                <span className="font-mono text-slate-200">
                  {formatCurrency(debitNote.totals?.totalTaxable || 0)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">{isIGST ? 'GST (IGST):' : 'GST (CGST + SGST):'}</span>
                <span className="font-mono text-slate-200">
                  {formatCurrency(debitNote.totals?.totalGST || 0)}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 pt-1">
                Commercial adjustment · GST ITC subject to supplier Credit Note.
              </p>
            </div>
          </div>
        </div>

        {/* Decoupled Supplier Acceptance & GST Reconciliation Panel */}
        <div className="glass-card p-4 sm:p-5 border border-slate-800/80 space-y-4 no-print">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-sky-400" />
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-100">
                Supplier Acceptance &amp; Statutory GST Reconciliation
              </h2>
              <p className="text-xs text-slate-400">
                Tracked independently from commercial debit note issuance and payment settlement
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Supplier Acceptance
                </p>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${accBadge.cls}`}
                >
                  <AccIcon className="w-3.5 h-3.5" />
                  {accBadge.label}
                </span>
                {debitNote.supplierAcceptedAt && (
                  <p className="text-[11px] text-slate-400 font-mono">
                    Accepted: {formatDate(debitNote.supplierAcceptedAt)}
                  </p>
                )}
                {!isCancelled && canReconcile && isAccTerminalForNonAdmin && (
                  <p className="text-[11px] text-slate-500">Admin correction required to reopen</p>
                )}
              </div>
              {!isCancelled && canReconcile && !isAccTerminalForNonAdmin && (
                <button
                  type="button"
                  onClick={() => openReconcileModal('supplierAcceptanceStatus')}
                  className="btn btn-secondary text-xs min-h-[44px] sm:min-h-[36px] px-3 shrink-0"
                >
                  {accStatus === 'ACCEPTED' ? 'Admin Correct' : 'Update'}
                </button>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Supplier GST Credit Note
                </p>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${gstBadge.cls}`}
                >
                  <GstIcon className="w-3.5 h-3.5" />
                  {gstBadge.label}
                </span>
                {debitNote.supplierCreditNoteNumber && (
                  <p className="text-[11px] text-sky-400 font-mono">
                    CN #: {debitNote.supplierCreditNoteNumber}
                    {debitNote.supplierCreditNoteDate
                      ? ` (${formatDate(debitNote.supplierCreditNoteDate)})`
                      : ''}
                  </p>
                )}
                {!isCancelled && canReconcile && hasGst && isGstTerminalForNonAdmin && (
                  <p className="text-[11px] text-slate-500">Admin correction required to reopen</p>
                )}
              </div>
              {!isCancelled && canReconcile && hasGst && !isGstTerminalForNonAdmin && (
                <button
                  type="button"
                  onClick={() => openReconcileModal('gstReconciliationStatus')}
                  className="btn btn-secondary text-xs min-h-[44px] sm:min-h-[36px] px-3 shrink-0"
                >
                  {gstStatus === 'MATCHED' || gstStatus === 'NOT_APPLICABLE' ? 'Admin Correct' : 'Update'}
                </button>
              )}
            </div>
          </div>

          {auditLog.length > 0 && (
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-slate-400" />
                Append-Only Reconciliation Audit Trail ({auditLog.length})
              </p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {auditLog.map((entry, i) => (
                  <div
                    key={i}
                    className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800/80 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                  >
                    <div>
                      <span className="font-semibold text-slate-200">
                        {entry.field === 'supplierAcceptanceStatus'
                          ? 'Supplier Acceptance'
                          : 'GST Reconciliation'}
                        :
                      </span>{' '}
                      <span className="text-slate-400">
                        {formatReconStatusLabel(entry.field, entry.previousStatus)}
                      </span>
                      {' → '}
                      <span className="text-emerald-400 font-semibold">
                        {formatReconStatusLabel(entry.field, entry.newStatus)}
                      </span>
                      {entry.isCorrection && (
                        <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          Admin Correction
                        </span>
                      )}
                      {entry.referenceNumber && (
                        <span className="ml-2 font-mono text-sky-400">Ref: {entry.referenceNumber}</span>
                      )}
                      {entry.notes && <p className="text-slate-400 mt-0.5">{entry.notes}</p>}
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 shrink-0">
                      {formatDate(entry.changedAt)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Returned Items Table */}
        <div className="glass-card p-4 sm:p-6 border border-slate-800/80 no-print space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-base sm:text-lg font-semibold text-slate-100 flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-amber-400" />
              Returned Items &amp; Stock Lineage
            </h2>
          </div>

          {debitNote.hasFreeUnitGstReview && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300 flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>
                One or more returned items include free/scheme units on a GST-taxed purchase line. Review
                proportional GST Input Tax Credit (ITC) adjustment against the supplier&apos;s GST Credit Note.
              </span>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm whitespace-nowrap">
              <thead className="bg-slate-950/50 text-slate-400 text-[11px] uppercase tracking-wider border-b border-slate-800">
                <tr>
                  <th className="px-3 py-2.5">Product &amp; Batches</th>
                  <th className="px-3 py-2.5 text-center">Paid Qty</th>
                  <th className="px-3 py-2.5 text-center">Free Qty</th>
                  <th className="px-3 py-2.5 text-right">Rate</th>
                  <th className="px-3 py-2.5 text-center">GST%</th>
                  <th className="px-3 py-2.5 text-right">Taxable</th>
                  <th className="px-3 py-2.5 text-right">GST</th>
                  <th className="px-3 py-2.5 text-right">Debit Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {(debitNote.items || []).map((item, idx) => {
                  const deductions = Array.isArray(item.stockDeductions) ? item.stockDeductions : [];
                  return (
                    <tr key={idx} className="hover:bg-slate-800/30">
                      <td className="px-3 py-3 whitespace-normal min-w-[220px]">
                        <p className="font-medium text-slate-100">
                          {item.productName ?? item.product?.productName ?? 'Product'}
                        </p>
                        {deductions.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-1">
                            {deductions.map((s, si) => (
                              <span
                                key={si}
                                className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300"
                              >
                                <Layers className="w-2.5 h-2.5 text-sky-400" />
                                {s.representationAtDeduction === 'BATCH'
                                  ? `${s.batchNo || 'UNNAMED'} (-${s.quantity})`
                                  : `Free Stock (-${s.quantity})`}
                              </span>
                            ))}
                          </div>
                        )}
                        {item.isBatchSubstituted && item.substitutionReason && (
                          <p className="text-[11px] text-amber-300 mt-1">
                            Batch substitution: {item.substitutionReason}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center font-mono font-semibold text-slate-100">
                        {Number(item.quantityReturned) || 0}
                      </td>
                      <td className="px-3 py-3 text-center font-mono text-emerald-400">
                        {(Number(item.freeQuantityReturned) || 0) > 0 ? item.freeQuantityReturned : '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-300">
                        {formatCurrency(item.purchaseRate ?? item.rate ?? 0)}
                      </td>
                      <td className="px-3 py-3 text-center font-mono text-slate-300">
                        {Number(item.gstPercent) || 0}%
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-300">
                        {formatCurrency(item.taxableAmount || 0)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-slate-300">
                        {formatCurrency(item.gstAmount || 0)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-amber-400">
                        {formatCurrency(item.totalAmount || 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {debitNote.reason && (
            <div className="p-3 bg-slate-900/60 rounded-lg border border-slate-800 text-xs">
              <p className="text-slate-400 mb-0.5">Return Remarks</p>
              <p className="text-slate-200">{debitNote.reason}</p>
            </div>
          )}
        </div>

        {/* Format-Aware Print Preview */}
        <div className="w-full space-y-3 no-print">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-slate-900/80 border border-slate-800 rounded-2xl">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-amber-500/10 rounded-xl text-amber-400">
                <Printer className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-semibold text-slate-200">
                  Document Preview (
                  {previewFormat === 'THERMAL_80'
                    ? 'Thermal 80mm Roll'
                    : previewFormat === 'THERMAL_58'
                    ? 'Thermal 58mm Roll'
                    : 'A4 / A5 Sheet'}
                  )
                </h3>
                <p className="text-[11px] text-slate-400">
                  Commercial Purchase Return Debit Note voucher preview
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
                  className={`text-xs px-3 py-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg font-medium transition-colors ${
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
                width:
                  previewFormat === 'THERMAL_80'
                    ? '74mm'
                    : previewFormat === 'THERMAL_58'
                    ? '52mm'
                    : '190mm',
                color: '#000000',
                margin: '0 auto'
              }}
            >
              <DebitNoteDocument debitNote={debitNote} format={previewFormat} admin={admin} />
            </div>
          </div>
        </div>
      </div>

      {/* Native Browser Print Fallback (suppressed while PrintDialog portal is open to avoid double printing) */}
      {!showPrintDialog && (
        <div className="hidden print:block">
          <DebitNoteDocument debitNote={debitNote} format={previewFormat} admin={admin} />
        </div>
      )}

      {/* Cancel Debit Note Modal */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showCancelModal && (
            <div
              className="fixed inset-0 z-[100] bg-slate-950/75 flex items-end sm:items-center justify-center sm:p-4 no-print"
              onClick={() => !cancelling && setShowCancelModal(false)}
              role="dialog"
              aria-modal="true"
              aria-label="Cancel Debit Note"
            >
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md bg-slate-900 border border-slate-700/80 rounded-t-2xl sm:rounded-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3.5 bg-slate-950/90 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => !cancelling && setShowCancelModal(false)}
                    className="p-2 -ml-1 rounded-lg bg-slate-800 text-slate-300 min-h-[44px] min-w-[44px] flex items-center justify-center sm:hidden"
                    aria-label="Close"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <h3 className="text-sm font-bold text-rose-400">Cancel Debit Note</h3>
                </div>
                <button
                  type="button"
                  onClick={() => !cancelling && setShowCancelModal(false)}
                  className="hidden sm:flex p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                  aria-label="Close dialog"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                <p className="text-xs sm:text-sm text-slate-300">
                  Cancelling <strong className="font-mono text-amber-400">{debitNote.debitNoteNumber}</strong> will
                  atomically restore returned stock back into inventory and reverse the supplier commercial debit.
                </p>
                <div>
                  <label className="label">Cancellation Reason (Optional)</label>
                  <textarea
                    rows={3}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    maxLength={500}
                    className="input w-full text-sm"
                    placeholder="e.g., Entered wrong quantity / Supplier rejected return"
                  />
                </div>
              </div>
              <div className="sticky bottom-0 p-3.5 bg-slate-950/90 border-t border-slate-800 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => setShowCancelModal(false)}
                  className="btn btn-secondary min-h-[44px] text-xs sm:text-sm"
                >
                  Keep Active
                </button>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={handleConfirmCancel}
                  className="btn bg-rose-600 hover:bg-rose-500 text-white border-0 min-h-[44px] text-xs sm:text-sm flex items-center justify-center gap-1.5"
                >
                  {cancelling && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirm Cancel
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>,
        document.body
      )}

      {/* Reconciliation Update Modal */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {reconcileModal.open && (
            <div
              className="fixed inset-0 z-[100] bg-slate-950/75 flex items-end sm:items-center justify-center sm:p-4 no-print"
              onClick={() => !reconSubmitting && setReconcileModal({ open: false, field: null })}
              role="dialog"
              aria-modal="true"
              aria-label="Update Reconciliation Status"
            >
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md bg-slate-900 border border-slate-700/80 rounded-t-2xl sm:rounded-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3.5 bg-slate-950/90 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => !reconSubmitting && setReconcileModal({ open: false, field: null })}
                    className="p-2 -ml-1 rounded-lg bg-slate-800 text-slate-300 min-h-[44px] min-w-[44px] flex items-center justify-center sm:hidden"
                    aria-label="Close"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <h3 className="text-sm font-bold text-slate-100">
                    {reconcileModal.field === 'supplierAcceptanceStatus'
                      ? 'Update Supplier Acceptance'
                      : 'Update Supplier GST Credit Note'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => !reconSubmitting && setReconcileModal({ open: false, field: null })}
                  className="hidden sm:flex p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                  aria-label="Close dialog"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                <div>
                  <label className="label">New Status *</label>
                  <select
                    value={reconNewStatus}
                    onChange={(e) => setReconNewStatus(e.target.value)}
                    className="select w-full text-sm"
                  >
                    {reconcileModal.field === 'supplierAcceptanceStatus' ? (
                      <>
                        <option value="ACCEPTED">Accepted by Supplier</option>
                        <option value="DISPUTED">Disputed by Supplier</option>
                        {isAdminUser && <option value="PENDING">Pending Acknowledgement (Admin Reopen)</option>}
                      </>
                    ) : (
                      <>
                        <option value="MATCHED">Supplier CN Matched</option>
                        {isAdminUser && <option value="NOT_APPLICABLE">Not Applicable (Admin Override)</option>}
                        {isAdminUser && (
                          <option value="PENDING_SUPPLIER_CN">Pending Supplier CN (Admin Reopen)</option>
                        )}
                      </>
                    )}
                  </select>
                </div>

                {reconcileModal.field === 'gstReconciliationStatus' && reconNewStatus === 'MATCHED' && (
                  <>
                    <div>
                      <label className="label">Supplier GST Credit Note # *</label>
                      <input
                        type="text"
                        value={reconCnNumber}
                        onChange={(e) => setReconCnNumber(e.target.value)}
                        className="input w-full font-mono text-sm"
                        placeholder="e.g., SUP-CN-2026-019"
                      />
                    </div>
                    <div>
                      <label className="label">Supplier Credit Note Date (IST) *</label>
                      <input
                        type="date"
                        value={reconCnDate}
                        onChange={(e) => setReconCnDate(e.target.value)}
                        className="input w-full font-mono text-sm"
                      />
                    </div>
                  </>
                )}

                {autoIsCorrection && (
                  <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                    <span>
                      <strong>Admin Correction / Reversal:</strong> Reopening or amending a finalized status will be
                      permanently recorded in the append-only audit trail.
                    </span>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="label !mb-0">
                      {autoIsCorrection
                        ? 'Correction Reason * (min 10 chars)'
                        : minNotesLen > 0
                        ? `Audit Reason * (min ${minNotesLen} chars)`
                        : 'Audit Notes (Optional)'}
                    </label>
                    {minNotesLen > 0 && (
                      <span
                        className={`text-[11px] font-mono ${
                          reconNotes.trim().length >= minNotesLen ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {reconNotes.trim().length}/{minNotesLen} min
                      </span>
                    )}
                  </div>
                  <textarea
                    rows={3}
                    value={reconNotes}
                    onChange={(e) => setReconNotes(e.target.value)}
                    className="input w-full text-sm"
                    placeholder="Enter verification details, reference numbers, or reason..."
                  />
                </div>

                {reconValidationError && (
                  <p className="text-xs text-amber-300 flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                    <span>{reconValidationError}</span>
                  </p>
                )}
              </div>

              <div className="sticky bottom-0 p-3.5 bg-slate-950/90 border-t border-slate-800 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={reconSubmitting}
                  onClick={() => setReconcileModal({ open: false, field: null })}
                  className="btn btn-secondary min-h-[44px] text-xs sm:text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={reconSubmitting || Boolean(reconValidationError)}
                  onClick={handleSubmitReconciliation}
                  className="btn btn-primary min-h-[44px] text-xs sm:text-sm flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {reconSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Audit Entry
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>,
        document.body
      )}

      <PrintDialog
        isOpen={showPrintDialog}
        onClose={() => setShowPrintDialog(false)}
        documentType={DOCUMENT_TYPES.DEBIT_NOTE}
        title={`Print Purchase Return Debit Note ${debitNote.debitNoteNumber || ''}`}
        initialFormat={previewFormat}
        renderDocument={(activeFormat) => (
          <DebitNoteDocument debitNote={debitNote} format={activeFormat} admin={admin} />
        )}
      />
    </>
  );
}
