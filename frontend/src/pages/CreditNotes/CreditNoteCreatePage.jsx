import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  RotateCcw,
  Package,
  Loader2,
  AlertTriangle,
  CheckCircle,
  Calculator,
  Calendar,
  RefreshCw,
  X
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { invoiceService } from '../../services/invoices/invoiceService';
import { creditNoteService } from '../../services/credits/creditNoteService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { CreditNoteCreatePageSkeleton } from './CreditNoteCreatePageSkeleton';
import { useToast } from '../../contexts/ToastContext';
import { useSWR, useMediaQuery } from '../../hooks';
import RefreshIndicator from '../../components/Common/Feedback/RefreshIndicator';
import {
  fromAggregatePaiseBigInt,
  fromPaiseBigInt,
  getISTTodayYMD,
  proratePaiseBigInt,
  toISTDateYMD,
  toPaiseBigInt
} from '../../utils/paiseMath';

const REASON_CATEGORIES = [
  { value: 'DAMAGED', label: 'Damaged Goods' },
  { value: 'EXPIRED', label: 'Expired / Near Expiry' },
  { value: 'WRONG_ITEM', label: 'Wrong Item Supplied' },
  { value: 'EXCESS_STOCK', label: 'Excess Quantity Returned' },
  { value: 'QUALITY_ISSUE', label: 'Quality Defect' },
  { value: 'SHORT_SUPPLY', label: 'Short Supply / Leakage' },
  { value: 'RATE_DISPUTE', label: 'Rate / Scheme Adjustment' },
  { value: 'OTHER', label: 'Other' }
];

const generateRequestId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cn-${crypto.randomUUID()}`;
  }
  return `cn-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

function roundPaiseToRupeesBigInt(paise) {
  if (paise >= 0n) return (paise + 50n) / 100n;
  return -((-paise + 50n) / 100n);
}

/**
 * Exact BigInt paise line preview matching backend `allocateInvoiceLineReturnPaise` bit-for-bit.
 */
function computeLineReturnPaise(invoiceItem, prevSummary, returnPaidQty, isIGST) {
  const paidQty = Math.max(0, Math.floor(Number(returnPaidQty) || 0));
  if (paidQty === 0) {
    return {
      subtotalPaise: 0n,
      discountPaise: 0n,
      taxablePaise: 0n,
      gstPaise: 0n,
      cgstPaise: 0n,
      sgstPaise: 0n,
      igstPaise: 0n,
      totalPaise: 0n
    };
  }

  const origPaidQty = Math.max(1, Math.floor(Number(invoiceItem.quantitySold) || 1));
  const ratePaise = toPaiseBigInt(Number(invoiceItem.ratePerUnit) || 0);
  const origBase = invoiceItem.baseAmount != null ? toPaiseBigInt(invoiceItem.baseAmount) : ratePaise * BigInt(origPaidQty);
  const origStoredDisc = invoiceItem.discountAmount != null ? toPaiseBigInt(invoiceItem.discountAmount) : 0n;
  const origTaxable = invoiceItem.taxableAmount != null
    ? toPaiseBigInt(invoiceItem.taxableAmount)
    : (origBase > origStoredDisc ? origBase - origStoredDisc : 0n);
  const origGst = toPaiseBigInt(invoiceItem.gstAmount ?? 0);
  const origCgst = isIGST ? 0n : toPaiseBigInt(invoiceItem.cgstAmount ?? 0);
  const origIgst = isIGST ? toPaiseBigInt(invoiceItem.igstAmount ?? invoiceItem.gstAmount ?? 0) : 0n;

  const prevPaid = Math.max(0, Number(prevSummary?.totalReturned) || 0);
  const prevP = prevSummary?.returnedPaise || {};
  const prevBase = toPaiseBigInt(prevP.subtotal ?? 0);
  const prevTaxable = toPaiseBigInt(prevP.taxable ?? 0);
  const prevGst = toPaiseBigInt(prevP.gst ?? 0);
  const prevCgst = toPaiseBigInt(prevP.cgst ?? 0);

  const totalQty = BigInt(origPaidQty);
  const cumQty = BigInt(Math.min(origPaidQty, prevPaid + paidQty));

  const targetBase = proratePaiseBigInt(origBase, cumQty, totalQty);
  const targetTaxable = proratePaiseBigInt(origTaxable, cumQty, totalQty);
  const targetGst = proratePaiseBigInt(origGst, cumQty, totalQty);

  const subtotalPaise = targetBase > prevBase ? targetBase - prevBase : 0n;
  const taxablePaise = targetTaxable > prevTaxable ? targetTaxable - prevTaxable : 0n;
  const discountPaise = subtotalPaise > taxablePaise ? subtotalPaise - taxablePaise : 0n;
  const gstPaise = targetGst > prevGst ? targetGst - prevGst : 0n;

  let cgstPaise = 0n;
  let sgstPaise = 0n;
  let igstPaise = 0n;
  if (isIGST || origIgst > 0n) {
    igstPaise = gstPaise;
  } else {
    const targetCgst = proratePaiseBigInt(origCgst, cumQty, totalQty);
    cgstPaise = targetCgst > prevCgst ? targetCgst - prevCgst : 0n;
    sgstPaise = gstPaise > cgstPaise ? gstPaise - cgstPaise : 0n;
  }

  return {
    subtotalPaise,
    discountPaise,
    taxablePaise,
    gstPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalPaise: taxablePaise + gstPaise
  };
}

export default function CreditNoteCreatePage() {
  const { id: invoiceId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { success, error } = useToast();
  const isDesktop = useMediaQuery('(min-width: 900px)');

  const backPath = location.state?.from || (invoiceId ? `/invoices/${invoiceId}` : '/credit-notes');

  const [draftByRowKey, setDraftByRowKey] = useState({});
  const [creditNoteDate, setCreditNoteDate] = useState(() => getISTTodayYMD());
  const [reasonCategory, setReasonCategory] = useState('DAMAGED');
  const [reason, setReason] = useState('');
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const submitLockRef = useRef(false);
  const createRequestIdRef = useRef(generateRequestId());

  // Reset draft & idempotency key cleanly on invoiceId change
  useEffect(() => {
    setDraftByRowKey({});
    setCreditNoteDate(getISTTodayYMD());
    setReasonCategory('DAMAGED');
    setReason('');
    setShowConfirmModal(false);
    createRequestIdRef.current = generateRequestId();
  }, [invoiceId]);

  // Regenerate idempotency key when business inputs change (so genuine edits get a fresh key)
  const regenerateRequestId = () => {
    createRequestIdRef.current = generateRequestId();
  };

  // 1. Fetch Invoice
  const {
    data: invoiceData,
    isLoading: invLoading,
    isValidating: isInvValidating,
    error: invError,
    mutate: mutateInvoice
  } = useSWR(
    invoiceId ? `invoice-${invoiceId}` : null,
    () => invoiceService.getInvoice(invoiceId, false)
  );

  // 2. Fetch Existing Credit Notes (never swallow errors — block over-returns if summary fails!)
  const {
    data: creditNotesData,
    isLoading: cnLoading,
    isValidating: isCnValidating,
    error: cnError,
    mutate: mutateCN
  } = useSWR(
    invoiceId ? `credit-notes-invoice-${invoiceId}` : null,
    () => creditNoteService.getCreditNotesByInvoice(invoiceId)
  );

  const invoice = invoiceData?.invoice || null;
  const returnSummary = creditNotesData?.returnSummary || {};
  const invoiceReturnTotals = creditNotesData?.invoiceReturnTotals || { activeRawNetTotal: 0, activeNetTotal: 0 };
  const isIGST = Boolean(invoice?.isIGST || (Number(invoice?.totals?.totalIGST) || 0) > 0);
  const invoiceDateYMD = toISTDateYMD(invoice?.invoiceDate);

  // Derive live rows directly from SWR invoice + returnSummary merged with user draft (never freezes stale cache!)
  const rows = useMemo(() => {
    if (!invoice || !Array.isArray(invoice.items)) return [];
    return invoice.items.map((item, idx) => {
      const rowKey = String(item._id || `${item.product?._id}_${idx}`);
      const prodKey = String(item.product?._id || '');
      const prevSummary = returnSummary[rowKey] || returnSummary[prodKey] || null;
      const alreadyReturnedPaid = Number(prevSummary?.totalReturned) || 0;
      const alreadyReturnedFree = Number(prevSummary?.freeReturned) || 0;
      const quantitySold = Number(item.quantitySold) || 0;
      const freeQuantity = Number(item.freeQuantity) || 0;
      const maxPaid = Math.max(0, quantitySold - alreadyReturnedPaid);
      const maxFree = Math.max(0, freeQuantity - alreadyReturnedFree);

      const draft = draftByRowKey[rowKey] || {};
      const paidQty = Math.min(Math.max(0, Math.floor(Number(draft.paidQty) || 0)), maxPaid);
      const freeQty = Math.min(Math.max(0, Math.floor(Number(draft.freeQty) || 0)), maxFree);

      const paise = computeLineReturnPaise(item, prevSummary, paidQty, isIGST);
      const batchLabels = Array.isArray(item.batchAllocations) && item.batchAllocations.length > 0
        ? item.batchAllocations.map((a) => `${a.batchNo && a.batchNo !== 'UNNAMED' ? a.batchNo : 'No Batch #'} (${a.quantity})`).join(', ')
        : (item.product?.batchNo && item.product.batchNo !== 'UNNAMED' ? item.product.batchNo : '');

      return {
        rowKey,
        invoiceItemId: item._id,
        productId: item.product?._id,
        productName: item.product?.productName || 'Product',
        hsnCode: item.product?.hsnCode || '',
        batchLabels,
        rate: Number(item.ratePerUnit) || 0,
        schemeDiscount: Number(item.schemeDiscount) || 0,
        gstPercent: Number(item.product?.gstPercentage) || 0,
        quantitySold,
        freeQuantity,
        alreadyReturnedPaid,
        alreadyReturnedFree,
        maxPaid,
        maxFree,
        paidQty,
        freeQty,
        physicalQty: paidQty + freeQty,
        paise,
        lineTotalRupees: fromPaiseBigInt(paise.totalPaise)
      };
    });
  }, [invoice, returnSummary, draftByRowKey, isIGST]);

  // Exact BigInt paise preview totals matching backend cumulative integer round-off cap
  const preview = useMemo(() => {
    let subtotalPaise = 0n;
    let discountPaise = 0n;
    let taxablePaise = 0n;
    let gstPaise = 0n;
    let cgstPaise = 0n;
    let sgstPaise = 0n;
    let igstPaise = 0n;
    let rawNetPaise = 0n;
    let totalPaidUnits = 0;
    let totalFreeUnits = 0;
    let hasFreeUnitGstReview = false;

    for (const r of rows) {
      if (r.physicalQty <= 0) continue;
      totalPaidUnits += r.paidQty;
      totalFreeUnits += r.freeQty;
      if (r.freeQty > 0 && r.gstPercent > 0) hasFreeUnitGstReview = true;

      subtotalPaise += r.paise.subtotalPaise;
      discountPaise += r.paise.discountPaise;
      taxablePaise += r.paise.taxablePaise;
      gstPaise += r.paise.gstPaise;
      cgstPaise += r.paise.cgstPaise;
      sgstPaise += r.paise.sgstPaise;
      igstPaise += r.paise.igstPaise;
      rawNetPaise += r.paise.totalPaise;
    }

    const prevRawPaise = toPaiseBigInt(invoiceReturnTotals.activeRawNetTotal || 0);
    const prevRoundedPaise = toPaiseBigInt(invoiceReturnTotals.activeNetTotal || 0);
    const invoiceNetPaise = toPaiseBigInt(invoice?.totals?.netTotal || 0);
    const allPaidReturned = rows.length > 0 && rows.every((r) => (r.alreadyReturnedPaid + r.paidQty) >= r.quantitySold);

    let netTotalPaise = 0n;
    if (rawNetPaise === 0n) {
      netTotalPaise = 0n;
    } else if (allPaidReturned) {
      netTotalPaise = invoiceNetPaise > prevRoundedPaise ? invoiceNetPaise - prevRoundedPaise : 0n;
    } else {
      const cumRoundedPaise = roundPaiseToRupeesBigInt(prevRawPaise + rawNetPaise) * 100n;
      const capped = cumRoundedPaise > invoiceNetPaise ? invoiceNetPaise : cumRoundedPaise;
      netTotalPaise = capped > prevRoundedPaise ? capped - prevRoundedPaise : 0n;
    }
    const roundOffPaise = netTotalPaise - rawNetPaise;

    return {
      totalPaidUnits,
      totalFreeUnits,
      totalPhysicalUnits: totalPaidUnits + totalFreeUnits,
      hasFreeUnitGstReview,
      subtotal: fromAggregatePaiseBigInt(subtotalPaise),
      totalDiscount: fromAggregatePaiseBigInt(discountPaise),
      totalTaxable: fromAggregatePaiseBigInt(taxablePaise),
      totalGST: fromAggregatePaiseBigInt(gstPaise),
      totalCGST: fromAggregatePaiseBigInt(cgstPaise),
      totalSGST: fromAggregatePaiseBigInt(sgstPaise),
      totalIGST: fromAggregatePaiseBigInt(igstPaise),
      roundOff: fromPaiseBigInt(roundOffPaise),
      netTotal: fromAggregatePaiseBigInt(netTotalPaise)
    };
  }, [rows, invoice?.totals?.netTotal, invoiceReturnTotals]);

  const updateRowDraft = (rowKey, field, rawVal, maxVal) => {
    const parsed = Math.min(Math.max(0, parseInt(rawVal, 10) || 0), maxVal);
    regenerateRequestId();
    setDraftByRowKey((prev) => ({
      ...prev,
      [rowKey]: {
        ...(prev[rowKey] || {}),
        [field]: parsed
      }
    }));
  };

  const handleReturnAllRemaining = () => {
    regenerateRequestId();
    const next = {};
    for (const r of rows) {
      if (r.maxPaid > 0 || r.maxFree > 0) {
        next[r.rowKey] = { paidQty: r.maxPaid, freeQty: r.maxFree };
      }
    }
    setDraftByRowKey(next);
  };

  const handleClearSelection = () => {
    regenerateRequestId();
    setDraftByRowKey({});
  };

  const dateValidationError = invoiceDateYMD && creditNoteDate && creditNoteDate < invoiceDateYMD
    ? `Voucher date (${creditNoteDate}) cannot be earlier than invoice date (${invoiceDateYMD}).`
    : null;

  const canSubmit = Boolean(
    invoice &&
    invoice.status !== 'Cancelled' &&
    !cnError &&
    !dateValidationError &&
    preview.totalPhysicalUnits > 0 &&
    !submitting
  );

  const handleConfirmSubmit = async () => {
    if (!canSubmit || submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);

    try {
      const items = rows
        .filter((r) => r.physicalQty > 0)
        .map((r) => ({
          invoiceItemId: r.invoiceItemId,
          productId: r.productId,
          quantityReturned: r.paidQty,
          freeQuantityReturned: r.freeQty
        }));

      const result = await creditNoteService.createCreditNote({
        invoiceId,
        creditNoteDate,
        reasonCategory,
        reason: reason.trim(),
        createRequestId: createRequestIdRef.current,
        items
      });

      queryClient.invalidateQueries({ queryKey: ['customer-summary'] });
      queryClient.invalidateQueries({ queryKey: ['customer-invoices'] });
      queryClient.invalidateQueries({ queryKey: ['customer-unpaid'] });
      queryClient.invalidateQueries({ queryKey: ['customer-payments'] });
      queryClient.invalidateQueries({ queryKey: ['customer-credit-notes'] });
      queryClient.invalidateQueries({ queryKey: ['sales-analytics'] });
      queryClient.invalidateQueries({ queryKey: ['gst-report'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-analytics'] });

      setShowConfirmModal(false);
      success(result?.replayed ? 'Credit note retrieved (idempotent replay)' : 'Credit note created successfully!');
      const cnId = result?.creditNote?._id;
      navigate(cnId ? `/credit-notes/${cnId}` : `/invoices/${invoiceId}`, {
        state: { from: backPath }
      });
    } catch (err) {
      error(err?.response?.data?.message || err?.message || 'Failed to create credit note');
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  // Modal body scroll lock & Escape dismissal
  useEffect(() => {
    if (!showConfirmModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e) => {
      if (e.key === 'Escape' && !submitting) {
        setShowConfirmModal(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [showConfirmModal, submitting]);

  if ((invLoading || cnLoading) && !invoice) {
    return <CreditNoteCreatePageSkeleton />;
  }

  if (invError || !invoice) {
    return (
      <div className="glass-card p-10 text-center max-w-lg mx-auto my-8 space-y-4">
        <AlertTriangle className="w-10 h-10 text-rose-400 mx-auto" />
        <p className="text-slate-200 font-semibold">Failed to load invoice for credit note</p>
        <p className="text-xs text-slate-400">
          {invError?.response?.data?.message || invError?.message || 'Invoice not found or inaccessible.'}
        </p>
        <div className="flex justify-center gap-2.5">
          <button type="button" onClick={() => mutateInvoice()} className="btn btn-secondary text-xs">
            Retry
          </button>
          <Link to="/credit-notes" className="btn btn-primary text-xs">
            Back to Credit Notes
          </Link>
        </div>
      </div>
    );
  }

  const isInvoiceCancelled = invoice.status === 'Cancelled';
  const hasAnyReturnable = rows.some((r) => r.maxPaid > 0 || r.maxFree > 0);
  const hasAnyFreeOnInvoice = rows.some((r) => r.freeQuantity > 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            to={backPath}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-100 transition-colors mb-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </Link>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/25 text-amber-400">
              <RotateCcw className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold text-slate-100 tracking-tight">
                  Issue Credit Note
                </h1>
                <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  GST Sec. 34(1)
                </span>
                <RefreshIndicator isRefreshing={isInvValidating || isCnValidating} size="sm" showText />
              </div>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                Against Invoice <span className="font-mono text-blue-400">{invoice.invoiceNumber}</span> · {invoice.customer?.customerName}
              </p>
            </div>
          </div>
        </div>

        {!isInvoiceCancelled && hasAnyReturnable && (
          <div className="grid grid-cols-2 sm:flex gap-2">
            <button
              type="button"
              onClick={handleReturnAllRemaining}
              className="btn btn-secondary min-h-[44px] sm:min-h-0 text-xs"
            >
              Return All Remaining
            </button>
            {preview.totalPhysicalUnits > 0 && (
              <button
                type="button"
                onClick={handleClearSelection}
                className="btn btn-secondary min-h-[44px] sm:min-h-0 text-xs text-slate-400"
              >
                Reset Qty
              </button>
            )}
          </div>
        )}
      </div>

      {/* Cancelled Invoice Block Banner */}
      {isInvoiceCancelled && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-rose-400" />
          <div className="text-sm">
            <p className="font-semibold">Cancelled Invoice — Returns Disabled</p>
            <p className="text-xs text-rose-300/80 mt-0.5">
              A Credit Note cannot be issued against a cancelled invoice.
            </p>
          </div>
        </div>
      )}

      {/* Prior Returns Fetch Error Banner (fail-closed — never silently allow over-returns!) */}
      {cnError && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0 text-rose-400 mt-0.5" />
            <div>
              <p className="font-semibold">Could not verify prior returns for this invoice</p>
              <p className="text-xs text-rose-300/80 mt-0.5">
                Submission is locked until previously returned quantities are verified to prevent duplicate credits.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => mutateCN()}
            className="btn btn-secondary text-xs shrink-0 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Invoice Snapshot Strip */}
      <div className="glass-card p-4 border border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div>
          <span className="text-slate-400 block">Invoice Date</span>
          <span className="font-mono text-slate-100 font-semibold">{formatDate(invoice.invoiceDate)}</span>
        </div>
        <div>
          <span className="text-slate-400 block">Invoice Net Total</span>
          <span className="font-mono text-emerald-400 font-semibold">{formatCurrency(invoice.totals?.netTotal || 0)}</span>
        </div>
        <div>
          <span className="text-slate-400 block">Already Credited</span>
          <span className="font-mono text-amber-400 font-semibold">{formatCurrency(invoiceReturnTotals.activeNetTotal || 0)}</span>
        </div>
        <div>
          <span className="text-slate-400 block">Tax Regime</span>
          <span className="font-semibold text-slate-100">
            {isIGST ? 'IGST (Inter-State)' : 'CGST + SGST (Intra-State)'}
          </span>
        </div>
      </div>

      {/* Line Items Selection */}
      <div className="glass-card p-4 sm:p-6 border border-slate-800/80 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-semibold text-slate-100 flex items-center gap-2">
            <Package className="w-5 h-5 text-blue-400" />
            Select Line Items to Return
          </h2>
          <span className="text-xs font-mono text-slate-400">
            {preview.totalPhysicalUnits} unit(s) selected
          </span>
        </div>

        {isDesktop ? (
          <div className="overflow-x-auto">
            <table className="table w-full text-sm">
              <thead>
                <tr>
                  <th className="text-left">Product / Batch</th>
                  <th className="text-right">Rate</th>
                  <th className="text-center">Disc%</th>
                  <th className="text-center">GST%</th>
                  <th className="text-center">Sold (Rem)</th>
                  <th className="text-center w-28">Return Paid</th>
                  {hasAnyFreeOnInvoice && <th className="text-center w-28">Return Free</th>}
                  <th className="text-right">Line Credit</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const exhausted = row.maxPaid === 0 && row.maxFree === 0;
                  return (
                    <tr key={row.rowKey} className={exhausted ? 'opacity-50' : 'hover:bg-slate-800/40'}>
                      <td className="text-left">
                        <p className="font-medium text-slate-100">{row.productName}</p>
                        <p className="text-[11px] font-mono text-slate-400">
                          {row.hsnCode ? `HSN: ${row.hsnCode}` : ''}
                          {row.hsnCode && row.batchLabels ? ' · ' : ''}
                          {row.batchLabels ? `Batch: ${row.batchLabels}` : ''}
                        </p>
                      </td>
                      <td className="text-right font-mono text-slate-300">{formatCurrency(row.rate)}</td>
                      <td className="text-center font-mono text-slate-300">{row.schemeDiscount}%</td>
                      <td className="text-center font-mono text-slate-300">{row.gstPercent}%</td>
                      <td className="text-center font-mono text-xs">
                        <span className="text-slate-200">{row.quantitySold}</span>
                        <span className="text-slate-400"> ({row.maxPaid} left)</span>
                        {row.freeQuantity > 0 && (
                          <span className="block text-[11px] text-amber-400">
                            +{row.freeQuantity}F ({row.maxFree} left)
                          </span>
                        )}
                      </td>
                      <td className="text-center">
                        <div className="flex items-center justify-center gap-1">
                          <input
                            type="number"
                            aria-label={`Return paid quantity for ${row.productName}`}
                            value={row.paidQty || ''}
                            onChange={(e) => updateRowDraft(row.rowKey, 'paidQty', e.target.value, row.maxPaid)}
                            placeholder="0"
                            min="0"
                            max={row.maxPaid}
                            disabled={isInvoiceCancelled || row.maxPaid === 0}
                            className="input py-1.5 w-20 text-center font-mono"
                          />
                          {row.maxPaid > 0 && !isInvoiceCancelled && (
                            <button
                              type="button"
                              onClick={() => updateRowDraft(row.rowKey, 'paidQty', row.maxPaid, row.maxPaid)}
                              className="px-1.5 py-1 text-[10px] font-semibold rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                              title="Fill max returnable paid quantity"
                            >
                              Max
                            </button>
                          )}
                        </div>
                      </td>
                      {hasAnyFreeOnInvoice && (
                        <td className="text-center">
                          <input
                            type="number"
                            aria-label={`Return free quantity for ${row.productName}`}
                            value={row.freeQty || ''}
                            onChange={(e) => updateRowDraft(row.rowKey, 'freeQty', e.target.value, row.maxFree)}
                            placeholder="0"
                            min="0"
                            max={row.maxFree}
                            disabled={isInvoiceCancelled || row.maxFree === 0}
                            className="input py-1.5 w-20 text-center font-mono"
                          />
                        </td>
                      )}
                      <td className="text-right font-mono font-semibold text-emerald-400">
                        {row.lineTotalRupees > 0 ? formatCurrency(row.lineTotalRupees) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-3">
            {rows.map((row) => {
              const exhausted = row.maxPaid === 0 && row.maxFree === 0;
              return (
                <div
                  key={row.rowKey}
                  className={`p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3 ${
                    exhausted ? 'opacity-50' : ''
                  }`}
                >
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-slate-100 leading-tight">{row.productName}</p>
                      <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                        Sold: {row.quantitySold}
                        {row.freeQuantity > 0 ? ` (+${row.freeQuantity}F)` : ''}
                        {row.alreadyReturnedPaid > 0 || row.alreadyReturnedFree > 0
                          ? ` · Returned: ${row.alreadyReturnedPaid}${row.alreadyReturnedFree > 0 ? `+${row.alreadyReturnedFree}F` : ''}`
                          : ''}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                        Rate: {formatCurrency(row.rate)} · Disc: {row.schemeDiscount}% · GST: {row.gstPercent}%
                      </p>
                      {row.batchLabels && (
                        <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                          Batch: {row.batchLabels}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[11px] text-slate-400">Credit</p>
                      <p className="font-mono font-bold text-sm text-emerald-400">
                        {row.lineTotalRupees > 0 ? formatCurrency(row.lineTotalRupees) : '—'}
                      </p>
                    </div>
                  </div>

                  <div className={`grid ${row.freeQuantity > 0 ? 'grid-cols-2' : 'grid-cols-1'} gap-2.5`}>
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="text-[11px] text-slate-400">
                          Paid (Max {row.maxPaid})
                        </label>
                        {row.maxPaid > 0 && !isInvoiceCancelled && (
                          <button
                            type="button"
                            onClick={() => updateRowDraft(row.rowKey, 'paidQty', row.maxPaid, row.maxPaid)}
                            className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold text-amber-300 bg-amber-500/10 border border-amber-500/30 active:scale-95"
                          >
                            Max ({row.maxPaid})
                          </button>
                        )}
                      </div>
                      <input
                        type="number"
                        aria-label={`Return paid quantity for ${row.productName}`}
                        value={row.paidQty || ''}
                        onChange={(e) => updateRowDraft(row.rowKey, 'paidQty', e.target.value, row.maxPaid)}
                        placeholder="0"
                        min="0"
                        max={row.maxPaid}
                        disabled={isInvoiceCancelled || row.maxPaid === 0}
                        className="input w-full min-h-[44px] text-center font-mono"
                      />
                    </div>
                    {row.freeQuantity > 0 && (
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <label className="text-[11px] text-slate-400">
                            Free (Max {row.maxFree})
                          </label>
                          {row.maxFree > 0 && !isInvoiceCancelled && (
                            <button
                              type="button"
                              onClick={() => updateRowDraft(row.rowKey, 'freeQty', row.maxFree, row.maxFree)}
                              className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold text-sky-300 bg-sky-500/10 border border-sky-500/30 active:scale-95"
                            >
                              Max ({row.maxFree})
                            </button>
                          )}
                        </div>
                        <input
                          type="number"
                          aria-label={`Return free quantity for ${row.productName}`}
                          value={row.freeQty || ''}
                          onChange={(e) => updateRowDraft(row.rowKey, 'freeQty', e.target.value, row.maxFree)}
                          placeholder="0"
                          min="0"
                          max={row.maxFree}
                          disabled={isInvoiceCancelled || row.maxFree === 0}
                          className="input w-full min-h-[44px] text-center font-mono"
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Voucher Details & Exact BigInt Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="glass-card p-5 lg:col-span-2 border border-slate-800/80 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">Credit Note Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                Voucher Date (IST)
              </label>
              <input
                type="date"
                value={creditNoteDate}
                min={invoiceDateYMD || undefined}
                onChange={(e) => {
                  regenerateRequestId();
                  setCreditNoteDate(e.target.value);
                }}
                className="input font-mono w-full"
              />
              {dateValidationError && (
                <p className="text-xs text-rose-400 mt-1">{dateValidationError}</p>
              )}
            </div>

            <div>
              <label className="label">Reason Category</label>
              <select
                value={reasonCategory}
                onChange={(e) => {
                  regenerateRequestId();
                  setReasonCategory(e.target.value);
                }}
                className="select w-full"
              >
                {REASON_CATEGORIES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="label mb-0">Remarks / Return Reason</label>
              <span className="text-[11px] font-mono text-slate-500">{reason.length}/500</span>
            </div>
            <textarea
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => {
                regenerateRequestId();
                setReason(e.target.value);
              }}
              className="input w-full resize-y"
              placeholder="e.g., Damaged transit cartons, near-expiry stock returned by pharmacy..."
            />
          </div>

          {preview.hasFreeUnitGstReview && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Free scheme units are being restored to inventory with ₹0.00 commercial credit. Verify GST treatment with your tax advisor if scheme GST was billed separately.
              </span>
            </div>
          )}
        </div>

        {/* Summary Card */}
        <div className="glass-card p-5 border border-slate-800/80 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/25 text-amber-400">
                <Calculator className="w-4 h-4" />
              </div>
              <h2 className="text-base font-semibold text-slate-100">Credit Summary</h2>
            </div>

            <div className="space-y-2 text-sm">
              {preview.totalDiscount > 0 && (
                <>
                  <div className="flex justify-between text-slate-400">
                    <span>Subtotal</span>
                    <span className="font-mono text-slate-200">{formatCurrency(preview.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-rose-400">
                    <span>Discount</span>
                    <span className="font-mono">-{formatCurrency(preview.totalDiscount)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-slate-400">
                <span>Taxable Amount</span>
                <span className="font-mono text-slate-100">{formatCurrency(preview.totalTaxable)}</span>
              </div>
              {isIGST ? (
                <div className="flex justify-between text-slate-400">
                  <span>IGST</span>
                  <span className="font-mono text-indigo-300">{formatCurrency(preview.totalIGST)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between text-slate-400">
                    <span>CGST</span>
                    <span className="font-mono text-slate-200">{formatCurrency(preview.totalCGST)}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>SGST</span>
                    <span className="font-mono text-slate-200">{formatCurrency(preview.totalSGST)}</span>
                  </div>
                </>
              )}
              {preview.roundOff !== 0 && (
                <div className="flex justify-between text-slate-400">
                  <span>Round Off</span>
                  <span className="font-mono text-slate-300">
                    {preview.roundOff >= 0 ? `+₹${preview.roundOff.toFixed(2)}` : `-₹${Math.abs(preview.roundOff).toFixed(2)}`}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-3 border-t border-slate-700/80">
                <span className="font-semibold text-slate-100">Net Credit Amount</span>
                <span className="text-xl font-bold font-mono text-emerald-400">
                  {formatCurrency(preview.netTotal)}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-mono">
                Restoring {preview.totalPaidUnits} paid{preview.totalFreeUnits > 0 ? ` + ${preview.totalFreeUnits} free` : ''} unit(s) to inventory
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => setShowConfirmModal(true)}
            className="btn btn-primary w-full min-h-[44px] flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <CheckCircle className="w-4 h-4" />
            <span>Review &amp; Issue Credit Note</span>
          </button>
        </div>
      </div>

      {/* Pre-Submit Confirmation Modal */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showConfirmModal && (
            <div
              className="fixed inset-0 z-[100] bg-slate-950/75 flex items-end sm:items-center justify-center sm:p-4 no-print"
              onClick={() => !submitting && setShowConfirmModal(false)}
              role="dialog"
              aria-modal="true"
              aria-label="Confirm Credit Note Issuance"
            >
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md bg-slate-900 border border-slate-700/80 rounded-t-2xl sm:rounded-2xl shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400">
                    <RotateCcw className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-100">Confirm Credit Note</h3>
                    <p className="text-xs text-slate-400">GST Section 34(1) Sales Return Voucher</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowConfirmModal(false)}
                  aria-label="Close confirmation modal"
                  className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Invoice</span>
                  <span className="font-mono font-semibold text-blue-400">{invoice.invoiceNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Customer</span>
                  <span className="font-medium text-slate-100">{invoice.customer?.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Units Restored</span>
                  <span className="font-mono text-slate-200">
                    {preview.totalPhysicalUnits} ({preview.totalPaidUnits} paid{preview.totalFreeUnits > 0 ? ` + ${preview.totalFreeUnits} free` : ''})
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-800">
                  <span className="font-semibold text-slate-200">Net Credit Amount</span>
                  <span className="font-mono font-bold text-sm text-emerald-400">
                    {formatCurrency(preview.netTotal)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowConfirmModal(false)}
                  className="btn btn-secondary min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmSubmit}
                  className="btn btn-primary min-h-[44px] flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Issuing...
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      Confirm &amp; Issue
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>,
        document.body
      )}
    </div>
  );
}
