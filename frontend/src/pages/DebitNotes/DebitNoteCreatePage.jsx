import { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate, Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  RotateCcw,
  Package,
  Loader2,
  AlertTriangle,
  CheckCircle,
  Calculator,
  Layers,
  ShieldAlert,
  Calendar,
  Info,
  X,
  Sparkles
} from 'lucide-react';
import purchaseService from '../../services/purchaseService';
import debitNoteService from '../../services/debitNoteService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  allocateLineReturnPreview,
  fromAggregatePaiseBigInt,
  getISTTodayYMD,
  toISTDateYMD
} from '../../utils/paiseMath';
import DebitNoteCreatePageSkeleton from './DebitNoteCreatePageSkeleton';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { useSWR } from '../../hooks';
import RefreshIndicator from '../../components/Common/Feedback/RefreshIndicator';

const REASON_OPTIONS = [
  { value: 'DAMAGED', label: 'Damaged Goods' },
  { value: 'EXPIRED', label: 'Expired / Near Expiry' },
  { value: 'WRONG_ITEM', label: 'Wrong Item Delivered' },
  { value: 'EXCESS_STOCK', label: 'Excess Stock Returned' },
  { value: 'QUALITY_ISSUE', label: 'Quality Issue' },
  { value: 'SHORT_SUPPLY', label: 'Short Supply' },
  { value: 'OTHER', label: 'Other' }
];

const REASON_LABEL_MAP = Object.fromEntries(REASON_OPTIONS.map((o) => [o.value, o.label]));

const generateRequestId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dnreq_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
};

const EMPTY_PREV = {
  returnedPaid: 0,
  returnedFree: 0,
  totalReturned: 0,
  returnedSubtotalPaise: '0',
  returnedDiscountPaise: '0',
  returnedTaxablePaise: '0',
  returnedGstPaise: '0',
  returnedCgstPaise: '0',
  returnedSgstPaise: '0',
  returnedIgstPaise: '0',
  returnedTotalPaise: '0'
};

export default function DebitNoteCreatePage() {
  const { id: purchaseId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const backPath = location.state?.from || `/purchases/${purchaseId}`;
  const { showToast } = useToast();
  const { isAdmin, hasPermission } = useAuth();
  const isAdminUser = typeof isAdmin === 'function' ? isAdmin() : Boolean(isAdmin);
  const canSubstituteBatches = isAdminUser || hasPermission('batches', 'edit');

  const submitLockRef = useRef(false);
  const lastSubmittedFingerprintRef = useRef(null);
  const [createRequestId, setCreateRequestId] = useState(() => generateRequestId());

  // User draft inputs keyed by purchaseItemId — decoupled from live SWR eligibility so refreshes never clobber edits or freeze stale caps
  const [draftByRowId, setDraftByRowId] = useState({});
  const [debitNoteDate, setDebitNoteDate] = useState(() => getISTTodayYMD());
  const [reasonCategory, setReasonCategory] = useState('DAMAGED');
  const [reason, setReason] = useState('');
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Reset form & idempotency key when navigating between different purchase IDs
  useEffect(() => {
    setDraftByRowId({});
    setDebitNoteDate(getISTTodayYMD());
    setReasonCategory('DAMAGED');
    setReason('');
    setShowConfirmModal(false);
    setCreateRequestId(generateRequestId());
    lastSubmittedFingerprintRef.current = null;
  }, [purchaseId]);

  const {
    data: purchaseRes,
    isLoading: purLoading,
    isValidating: purValidating,
    error: purError
  } = useSWR(
    purchaseId ? `purchase-${purchaseId}` : null,
    () => purchaseService.getPurchase(purchaseId),
    { ttl: 30 * 1000 }
  );

  const {
    data: eligibilityRes,
    isLoading: eligLoading,
    isValidating: eligValidating,
    error: eligError,
    mutate: retryEligibility
  } = useSWR(
    purchaseId ? `debit-notes-purchase-${purchaseId}` : null,
    () => debitNoteService.getDebitNotesByPurchase(purchaseId),
    { ttl: 15 * 1000 }
  );

  const purchase = purchaseRes?.purchase || null;
  const enableBatchTracking = eligibilityRes?.enableBatchTracking === true;
  const isIGST = Boolean((Number(purchase?.totals?.totalIGST) || 0) > 0);
  const minDateYMD = purchase?.purchaseDate ? toISTDateYMD(purchase.purchaseDate) : '';
  const maxDateYMD = getISTTodayYMD();

  useEffect(() => {
    if (purError) {
      showToast('Failed to load purchase details', 'error');
      navigate('/purchases');
    }
  }, [purError, navigate, showToast]);

  useEffect(() => {
    if (!showConfirmModal) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) setShowConfirmModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showConfirmModal, submitting]);

  // Live merged rows combining fresh server eligibility + user draft inputs (FE-C2)
  const returnItems = useMemo(() => {
    if (!purchase || !eligibilityRes) return [];
    const returnSummary = eligibilityRes.returnSummary || {};
    const availMap = eligibilityRes.availableStockByItem || {};

    return (purchase.items || []).map((item) => {
      const rowKey = String(item._id);
      const prodId = item.productId?._id || item.productId;
      const productName = item.productId?.productName || item.productName || 'Unknown Product';
      const prev = returnSummary[rowKey] || EMPTY_PREV;
      const stockInfo = availMap[rowKey] || {
        representation: 'FREE',
        totalAvailableStock: 0,
        originBatchId: item.batchId ? String(item.batchId) : null,
        originBatchAvailable: null,
        originBatchActive: false,
        activeBatches: []
      };

      const purchasedPaid = Number(item.quantity) || 0;
      const purchasedFree = Number(item.freeQuantity) || 0;
      const maxReturnablePaid = Math.max(0, purchasedPaid - (Number(prev.returnedPaid) || 0));
      const maxReturnableFree = Math.max(0, purchasedFree - (Number(prev.returnedFree) || 0));

      const draft = draftByRowId[rowKey] || {};
      const outOfStock = (Number(stockInfo.totalAvailableStock) || 0) === 0;
      const quantityReturned = outOfStock
        ? 0
        : Math.min(Math.max(0, Number(draft.quantityReturned) || 0), maxReturnablePaid);
      const freeQuantityReturned = outOfStock
        ? 0
        : Math.min(Math.max(0, Number(draft.freeQuantityReturned) || 0), maxReturnableFree);

      // Prune & clamp manual batch allocations against live active batches
      const activeBatchMap = new Map(
        (stockInfo.activeBatches || []).map((b) => [String(b._id), Number(b.remainingQty) || 0])
      );
      const rawManualMap = draft.manualBatchQtyMap || {};
      const manualBatchQtyMap = {};
      if (quantityReturned + freeQuantityReturned > 0) {
        for (const [bid, q] of Object.entries(rawManualMap)) {
          const maxB = activeBatchMap.get(bid);
          const cleanQ = Math.min(maxB ?? 0, Math.max(0, Number(q) || 0));
          if (cleanQ > 0) manualBatchQtyMap[bid] = cleanQ;
        }
      }

      return {
        purchaseItemId: rowKey,
        productId: String(prodId),
        productName,
        hsnCode: item.productId?.hsnCode || item.hsnCode || '',
        expiryDate: item.expiryDate || null,
        originalLine: item,
        prevReturned: prev,
        stockInfo,
        purchasedPaid,
        purchasedFree,
        alreadyReturnedPaid: Number(prev.returnedPaid) || 0,
        alreadyReturnedFree: Number(prev.returnedFree) || 0,
        maxReturnablePaid,
        maxReturnableFree,
        quantityReturned,
        freeQuantityReturned,
        purchaseRate: Number(item.purchaseRate ?? item.rate ?? 0),
        discount: Number(item.discount) || 0,
        gstPercent: Number(item.gstPercent) || 0,
        batchNumber: item.batchNumber || '',
        useManualBatches: Boolean(draft.useManualBatches) && quantityReturned + freeQuantityReturned > 0,
        manualBatchQtyMap,
        substitutionReason: draft.substitutionReason || ''
      };
    });
  }, [purchase, eligibilityRes, draftByRowId]);

  const patchDraftRow = (rowKey, patchOrUpdater) => {
    setDraftByRowId((prev) => {
      const current = prev[rowKey] || {};
      const nextRow =
        typeof patchOrUpdater === 'function' ? patchOrUpdater(current) : { ...current, ...patchOrUpdater };
      return { ...prev, [rowKey]: nextRow };
    });
  };

  const updatePaidQty = (row, rawVal) => {
    const parsed = Math.max(0, parseInt(rawVal, 10) || 0);
    const capped = Math.min(parsed, row.maxReturnablePaid);
    patchDraftRow(row.purchaseItemId, (cur) => {
      const nextFree = Number(cur.freeQuantityReturned) || 0;
      const zeroTotal = capped + nextFree === 0;
      return {
        ...cur,
        quantityReturned: capped,
        ...(zeroTotal ? { useManualBatches: false, manualBatchQtyMap: {}, substitutionReason: '' } : {})
      };
    });
  };

  const updateFreeQty = (row, rawVal) => {
    const parsed = Math.max(0, parseInt(rawVal, 10) || 0);
    const capped = Math.min(parsed, row.maxReturnableFree);
    patchDraftRow(row.purchaseItemId, (cur) => {
      const nextPaid = Number(cur.quantityReturned) || 0;
      const zeroTotal = nextPaid + capped === 0;
      return {
        ...cur,
        freeQuantityReturned: capped,
        ...(zeroTotal ? { useManualBatches: false, manualBatchQtyMap: {}, substitutionReason: '' } : {})
      };
    });
  };

  const fillMaxRow = (row) => {
    const stockCap = Number(row.stockInfo.totalAvailableStock) || 0;
    if (stockCap === 0) return;
    const paidCap = Math.min(row.maxReturnablePaid, stockCap);
    const remainingCap = Math.max(0, stockCap - paidCap);
    const freeCap = Math.min(row.maxReturnableFree, remainingCap);
    patchDraftRow(row.purchaseItemId, {
      quantityReturned: paidCap,
      freeQuantityReturned: freeCap
    });
  };

  const toggleManualBatches = (row, enable, prefillOrigin = false) => {
    if (!enable) {
      patchDraftRow(row.purchaseItemId, {
        useManualBatches: false,
        manualBatchQtyMap: {},
        substitutionReason: ''
      });
      return;
    }

    const physicalQty = row.quantityReturned + row.freeQuantityReturned;
    const nextMap = {};
    if (prefillOrigin && row.stockInfo.originBatchId && (row.stockInfo.originBatchAvailable || 0) > 0) {
      nextMap[row.stockInfo.originBatchId] = Math.min(
        physicalQty,
        Number(row.stockInfo.originBatchAvailable) || 0
      );
    }
    patchDraftRow(row.purchaseItemId, {
      useManualBatches: true,
      manualBatchQtyMap: nextMap
    });
  };

  const autoFillFefoBatches = (row) => {
    const physicalQty = row.quantityReturned + row.freeQuantityReturned;
    let remaining = physicalQty;
    const nextMap = {};
    const batches = row.stockInfo.activeBatches || [];

    // Prioritize origin batch first, then FEFO order already returned by backend
    const ordered = [
      ...batches.filter((b) => b.isOriginBatch),
      ...batches.filter((b) => !b.isOriginBatch)
    ];

    for (const b of ordered) {
      if (remaining <= 0) break;
      const avail = Number(b.remainingQty) || 0;
      if (avail <= 0) continue;
      const take = Math.min(remaining, avail);
      nextMap[String(b._id)] = take;
      remaining -= take;
    }

    patchDraftRow(row.purchaseItemId, {
      useManualBatches: true,
      manualBatchQtyMap: nextMap
    });
  };

  const updateManualBatchQty = (row, batchId, rawVal, maxBatchQty) => {
    const parsed = Math.min(maxBatchQty, Math.max(0, parseInt(rawVal, 10) || 0));
    patchDraftRow(row.purchaseItemId, (cur) => {
      const nextMap = { ...(cur.manualBatchQtyMap || {}) };
      if (parsed > 0) {
        nextMap[batchId] = parsed;
      } else {
        delete nextMap[batchId];
      }
      return { ...cur, manualBatchQtyMap: nextMap };
    });
  };

  // Live exact BigInt cumulative residual preview matching backend bit-for-bit
  const preview = useMemo(() => {
    try {
      let subtotalPaise = 0n;
      let discountPaise = 0n;
      let taxablePaise = 0n;
      let gstPaise = 0n;
      let cgstPaise = 0n;
      let sgstPaise = 0n;
      let igstPaise = 0n;
      let netTotalPaise = 0n;
      let totalPhysicalUnits = 0;
      let totalPaidUnits = 0;
      let totalFreeUnits = 0;
      let hasFreeGstReview = false;

      const linePreviews = returnItems.map((row) => {
        const paid = Number(row.quantityReturned) || 0;
        const free = Number(row.freeQuantityReturned) || 0;
        totalPaidUnits += paid;
        totalFreeUnits += free;
        totalPhysicalUnits += paid + free;
        if (free > 0 && (Number(row.gstPercent) || 0) > 0) {
          hasFreeGstReview = true;
        }

        const alloc = allocateLineReturnPreview({
          originalLine: row.originalLine,
          prevReturned: row.prevReturned,
          returnPaidQty: paid,
          isIGST
        });

        subtotalPaise += alloc.paise.subtotalPaise;
        discountPaise += alloc.paise.discountPaise;
        taxablePaise += alloc.paise.taxablePaise;
        gstPaise += alloc.paise.gstPaise;
        cgstPaise += alloc.paise.cgstPaise;
        sgstPaise += alloc.paise.sgstPaise;
        igstPaise += alloc.paise.igstPaise;
        netTotalPaise += alloc.paise.totalPaise;

        return alloc.rupees;
      });

      return {
        overflowError: null,
        linePreviews,
        totalPhysicalUnits,
        totalPaidUnits,
        totalFreeUnits,
        hasFreeGstReview,
        totals: {
          subtotal: fromAggregatePaiseBigInt(subtotalPaise),
          totalDiscount: fromAggregatePaiseBigInt(discountPaise),
          totalTaxable: fromAggregatePaiseBigInt(taxablePaise),
          totalGST: fromAggregatePaiseBigInt(gstPaise),
          totalCGST: fromAggregatePaiseBigInt(cgstPaise),
          totalSGST: fromAggregatePaiseBigInt(sgstPaise),
          totalIGST: fromAggregatePaiseBigInt(igstPaise),
          netTotal: fromAggregatePaiseBigInt(netTotalPaise)
        }
      };
    } catch (err) {
      return {
        overflowError: err?.message || 'Return total exceeds supported numeric boundary',
        linePreviews: returnItems.map(() => ({ totalAmount: 0 })),
        totalPhysicalUnits: 0,
        totalPaidUnits: 0,
        totalFreeUnits: 0,
        hasFreeGstReview: false,
        totals: {
          subtotal: 0,
          totalDiscount: 0,
          totalTaxable: 0,
          totalGST: 0,
          totalCGST: 0,
          totalSGST: 0,
          totalIGST: 0,
          netTotal: 0
        }
      };
    }
  }, [returnItems, isIGST]);

  const showIGST = isIGST || preview.totals.totalIGST > 0;

  // Per-row & form-level validation (including debitNoteDate IST bounds)
  const { validationErrors, rowErrorsById, dateError } = useMemo(() => {
    const errors = [];
    const byRow = {};
    let dErr = null;

    if (!debitNoteDate) {
      dErr = 'Debit Note Date is required.';
      errors.push(dErr);
    } else if (minDateYMD && debitNoteDate < minDateYMD) {
      dErr = `Debit Note Date cannot precede purchase date (${formatDate(purchase?.purchaseDate)}).`;
      errors.push(dErr);
    } else if (debitNoteDate > maxDateYMD) {
      dErr = 'Debit Note Date cannot be in the future.';
      errors.push(dErr);
    }

    if (preview.overflowError) {
      errors.push(preview.overflowError);
    }

    for (const row of returnItems) {
      const physicalQty = row.quantityReturned + row.freeQuantityReturned;
      if (physicalQty === 0) continue;

      const rowErrs = [];
      let originShortageOnly = false;
      const stock = row.stockInfo;
      if (physicalQty > stock.totalAvailableStock) {
        rowErrs.push(
          `Requested ${physicalQty} unit(s), but only ${stock.totalAvailableStock} unit(s) remain in live stock.`
        );
      } else if (stock.representation === 'BATCH') {
        if (row.useManualBatches) {
          const entries = Object.entries(row.manualBatchQtyMap).filter(([, q]) => Number(q) > 0);
          const sum = entries.reduce((acc, [, q]) => acc + Number(q), 0);
          if (sum !== physicalQty) {
            rowErrs.push(
              `Manual batch allocation total (${sum}) must equal ${physicalQty} returned unit(s).`
            );
          }
          const isSubstituted = Boolean(
            stock.originBatchId && entries.some(([bid]) => bid !== stock.originBatchId)
          );
          if (isSubstituted) {
            if (!canSubstituteBatches) {
              rowErrs.push('Substituting alternate batch(es) requires Admin or batches.edit permission.');
            } else if ((row.substitutionReason || '').trim().length < 3) {
              rowErrs.push('Enter a batch substitution reason (minimum 3 characters).');
            }
          }
        } else if (stock.originBatchId) {
          if (!stock.originBatchActive || (stock.originBatchAvailable || 0) < physicalQty) {
            originShortageOnly = true;
            errors.push(
              `${row.productName}: Original batch has only ${stock.originBatchAvailable || 0} unit(s) (need ${physicalQty}). Allocate alternate batch(es)${
                canSubstituteBatches ? ' with a reason' : ' (requires Admin / batches.edit)'
              }.`
            );
          }
        }
      }

      if (rowErrs.length > 0 && !originShortageOnly) {
        byRow[row.purchaseItemId] = rowErrs;
        for (const msg of rowErrs) {
          errors.push(`${row.productName}: ${msg}`);
        }
      }
    }

    return { validationErrors: errors, rowErrorsById: byRow, dateError: dErr };
  }, [
    returnItems,
    canSubstituteBatches,
    debitNoteDate,
    minDateYMD,
    maxDateYMD,
    purchase?.purchaseDate,
    preview.overflowError
  ]);

  // Build deterministic payload + fingerprint in O(N) for FE-C1 idempotency safety & confirmation summary
  const { payloadItems, confirmRows, payloadFingerprint } = useMemo(() => {
    const items = [];
    const summaries = [];

    returnItems.forEach((row, lineIdx) => {
      const physicalQty = row.quantityReturned + row.freeQuantityReturned;
      if (physicalQty <= 0) return;

      const itemPayload = {
        purchaseItemId: row.purchaseItemId,
        productId: row.productId,
        quantityReturned: row.quantityReturned,
        freeQuantityReturned: row.freeQuantityReturned
      };

      let deductionLabels = [];
      let isSubstituted = false;

      if (row.stockInfo.representation === 'BATCH') {
        if (row.useManualBatches) {
          const allocs = Object.entries(row.manualBatchQtyMap)
            .filter(([, qty]) => Number(qty) > 0)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([batchId, qty]) => ({ batchId, quantity: Number(qty) }));
          itemPayload.allocationMode = 'MANUAL';
          itemPayload.batchAllocations = allocs;
          isSubstituted = Boolean(
            row.stockInfo.originBatchId && allocs.some((a) => a.batchId !== row.stockInfo.originBatchId)
          );
          if (isSubstituted) {
            itemPayload.substitutionReason = row.substitutionReason.trim();
          }
          const batchById = new Map((row.stockInfo.activeBatches || []).map((b) => [String(b._id), b]));
          deductionLabels = allocs.map((a) => {
            const b = batchById.get(a.batchId);
            return `${b?.batchNo || 'Batch'} (-${a.quantity})`;
          });
        } else if (row.stockInfo.originBatchId) {
          itemPayload.allocationMode = 'ORIGINAL_BATCH';
          deductionLabels = [`${row.batchNumber || 'Origin Batch'} (-${physicalQty})`];
        } else {
          itemPayload.allocationMode = 'FEFO_UNBATCHED_ORIGIN';
          deductionLabels = [`FEFO Auto (-${physicalQty})`];
        }
      } else {
        deductionLabels = [`Free Stock (-${physicalQty})`];
      }

      items.push(itemPayload);
      summaries.push({
        purchaseItemId: row.purchaseItemId,
        productName: row.productName,
        paidQty: row.quantityReturned,
        freeQty: row.freeQuantityReturned,
        deductionLabels,
        isSubstituted,
        substitutionReason: isSubstituted ? row.substitutionReason.trim() : '',
        lineTotal: preview.linePreviews[lineIdx]?.totalAmount || 0
      });
    });

    const fp = JSON.stringify({
      purchaseId,
      debitNoteDate,
      reasonCategory,
      reason: reason.trim(),
      items
    });

    return { payloadItems: items, confirmRows: summaries, payloadFingerprint: fp };
  }, [returnItems, purchaseId, debitNoteDate, reasonCategory, reason, preview.linePreviews]);

  // Rotate createRequestId whenever user edits business fields after a prior attempt (FE-C1)
  useEffect(() => {
    if (lastSubmittedFingerprintRef.current && lastSubmittedFingerprintRef.current !== payloadFingerprint) {
      setCreateRequestId(generateRequestId());
      lastSubmittedFingerprintRef.current = null;
    }
  }, [payloadFingerprint]);

  const hasReturns = preview.totalPhysicalUnits > 0;
  const hasAnyFreePurchased = returnItems.some((r) => r.purchasedFree > 0);

  const handleOpenConfirm = () => {
    if (!hasReturns) {
      showToast('Enter at least 1 paid or free unit to return', 'error');
      return;
    }
    if (validationErrors.length > 0) {
      showToast(validationErrors[0], 'error');
      return;
    }
    setShowConfirmModal(true);
  };

  const handleConfirmedSubmit = async () => {
    if (submitLockRef.current || submitting) return;
    if (!hasReturns || validationErrors.length > 0) return;

    submitLockRef.current = true;
    setSubmitting(true);

    // Ensure fresh key if fingerprint changed since last attempt, else preserve UUID for safe network/5xx replay
    let activeRequestId = createRequestId;
    if (lastSubmittedFingerprintRef.current && lastSubmittedFingerprintRef.current !== payloadFingerprint) {
      activeRequestId = generateRequestId();
      setCreateRequestId(activeRequestId);
    }
    lastSubmittedFingerprintRef.current = payloadFingerprint;

    try {
      const res = await debitNoteService.createDebitNote({
        purchaseId,
        debitType: 'PURCHASE_RETURN',
        debitNoteDate,
        reasonCategory,
        reason: reason.trim(),
        createRequestId: activeRequestId,
        items: payloadItems
      });

      setShowConfirmModal(false);
      showToast('Purchase Return Debit Note created successfully!', 'success');
      const createdId = res?.debitNote?._id;
      if (createdId) {
        navigate(`/debit-notes/${createdId}`, { replace: true });
      } else {
        navigate(`/purchases/${purchaseId}`, { replace: true });
      }
    } catch (err) {
      const status = err?.response?.status;
      // Rotate requestId on deterministic 4xx rejections so user fixes never collide with a rejected attempt
      if (status && status >= 400 && status < 500) {
        setCreateRequestId(generateRequestId());
        lastSubmittedFingerprintRef.current = null;
      }
      setShowConfirmModal(false);
      showToast(err?.response?.data?.message || err?.message || 'Failed to create debit note', 'error');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const loading = (purLoading || eligLoading) && (!purchase || !eligibilityRes);
  if (loading) return <DebitNoteCreatePageSkeleton />;

  if (!purchase) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="glass-card p-10 text-center space-y-4">
          <p className="text-slate-300">Purchase not found</p>
          <Link to="/purchases" className="btn btn-primary inline-flex items-center gap-2 min-h-[44px]">
            <ArrowLeft className="w-4 h-4" />
            Back to Purchases
          </Link>
        </div>
      </div>
    );
  }

  if (purchase.status !== 'COMPLETED') {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="glass-card p-10 text-center space-y-4 border border-amber-500/30">
          <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
          <h2 className="text-lg font-bold text-slate-100">Purchase Must Be Completed</h2>
          <p className="text-sm text-slate-400">
            Purchase <span className="font-mono">{purchase.purchaseNumber}</span> is currently{' '}
            <strong>{purchase.status}</strong>. Debit notes can only be issued against COMPLETED purchases.
          </p>
          <Link to={backPath} className="btn btn-primary inline-flex items-center gap-2 min-h-[44px]">
            <ArrowLeft className="w-4 h-4" />
            Back to Purchase
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Link
            to={backPath}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-slate-400 hover:text-slate-100 transition-colors mb-2 min-h-[36px]"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Purchase
          </Link>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500/15 border border-amber-500/25 rounded-xl text-amber-400 shrink-0">
              <RotateCcw className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold text-slate-100">
                  Create Purchase Return Debit Note
                </h1>
                <RefreshIndicator isRefreshing={purValidating || eligValidating} size="sm" />
              </div>
              <p className="text-xs sm:text-sm text-slate-400">
                Against <span className="font-mono text-blue-400">{purchase.purchaseNumber}</span> ·{' '}
                {purchase.supplierId?.name || 'Supplier'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Purchase Summary Banner */}
      <div className="glass-card p-4 border border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs sm:text-sm">
        <div>
          <p className="text-slate-400 text-[11px]">Purchase Date</p>
          <p className="font-mono font-semibold text-slate-200 mt-0.5">{formatDate(purchase.purchaseDate)}</p>
        </div>
        <div>
          <p className="text-slate-400 text-[11px]">Original Bill Total</p>
          <p className="font-mono font-semibold text-emerald-400 mt-0.5">
            {formatCurrency(purchase.totals?.grandTotal || 0)}
          </p>
        </div>
        <div>
          <p className="text-slate-400 text-[11px]">Supplier Bill Ref #</p>
          <p className="font-mono font-semibold text-slate-200 mt-0.5">
            {purchase.supplierInvoiceNumber || 'N/A'}
          </p>
        </div>
        <div>
          <p className="text-slate-400 text-[11px]">Inventory Mode</p>
          <p className="font-semibold text-slate-200 mt-0.5 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-sky-400" />
            {enableBatchTracking ? 'Batch-Tracked (Strict Lot)' : 'Free Stock'}
          </p>
        </div>
      </div>

      {/* Return Line Items */}
      <div className="glass-card p-4 sm:p-6 border border-slate-800/80 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-semibold text-slate-100 flex items-center gap-2">
            <Package className="w-5 h-5 text-blue-400" />
            Select Items to Return to Supplier
          </h2>
          <span className="text-xs text-slate-400">
            Exact paise cumulative residual allocation · Commercial voucher
          </span>
        </div>

        <div className="space-y-3">
          {eligError && !eligibilityRes && (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-rose-200">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>
                  Failed to load return eligibility and live batch stock for this purchase. Please retry before issuing a debit note.
                </span>
              </div>
              <button
                type="button"
                onClick={() => retryEligibility()}
                className="btn btn-secondary text-xs min-h-[44px] sm:min-h-[36px] px-4 shrink-0"
              >
                Retry
              </button>
            </div>
          )}
          {returnItems.map((row, idx) => {
            const lineTotal = preview.linePreviews[idx]?.totalAmount || 0;
            const physicalQty = row.quantityReturned + row.freeQuantityReturned;
            const stock = row.stockInfo;
            const isBatchMode = stock.representation === 'BATCH';
            const outOfStock = (Number(stock.totalAvailableStock) || 0) === 0;
            const originInsufficient =
              isBatchMode &&
              stock.originBatchId &&
              physicalQty > 0 &&
              (!stock.originBatchActive || (stock.originBatchAvailable || 0) < physicalQty);
            const manualEntries = Object.entries(row.manualBatchQtyMap).filter(([, q]) => Number(q) > 0);
            const manualSum = manualEntries.reduce((acc, [, q]) => acc + Number(q), 0);
            const manualRemaining = physicalQty - manualSum;
            const isManualSubstituted = Boolean(
              row.useManualBatches &&
                stock.originBatchId &&
                manualEntries.some(([bid]) => bid !== stock.originBatchId)
            );
            const fullyReturned = row.maxReturnablePaid === 0 && row.maxReturnableFree === 0;
            const rowErrors = rowErrorsById[row.purchaseItemId] || [];

            return (
              <div
                key={row.purchaseItemId}
                className={`p-3.5 sm:p-4 rounded-xl border transition-colors ${
                  rowErrors.length > 0
                    ? 'bg-rose-500/5 border-rose-500/40'
                    : fullyReturned
                    ? 'bg-slate-900/40 border-slate-800/70'
                    : physicalQty > 0
                    ? 'bg-slate-800/60 border-amber-500/40'
                    : 'bg-slate-900/50 border-slate-800'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left: Product & Eligibility Metadata */}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className={`font-semibold text-sm sm:text-base ${fullyReturned ? 'text-slate-400' : 'text-slate-100'}`}>
                        {row.productName}
                      </p>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">
                        Rate: {formatCurrency(row.purchaseRate)} · GST {row.gstPercent}%
                        {row.discount > 0 ? ` · Disc ${row.discount}%` : ''}
                      </span>
                      {fullyReturned && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                          Fully Returned
                        </span>
                      )}
                      {!fullyReturned && outOfStock && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30">
                          Out of Stock
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 font-mono">
                      <span>
                        Purchased: <strong className="text-slate-200">{row.purchasedPaid}</strong>
                        {row.purchasedFree > 0 && (
                          <span className="text-emerald-400"> +{row.purchasedFree}F</span>
                        )}
                      </span>
                      <span>
                        Returned:{' '}
                        <strong
                          className={
                            row.alreadyReturnedPaid + row.alreadyReturnedFree > 0
                              ? 'text-amber-400'
                              : 'text-slate-500'
                          }
                        >
                          {row.alreadyReturnedPaid}
                          {row.alreadyReturnedFree > 0 ? ` +${row.alreadyReturnedFree}F` : ''}
                        </strong>
                      </span>
                      <span>
                        Live Stock:{' '}
                        <strong className={outOfStock ? 'text-rose-400' : 'text-emerald-400'}>
                          {stock.totalAvailableStock}
                        </strong>
                      </span>
                      {isBatchMode && stock.originBatchId && (
                        <span>
                          Origin Batch ({row.batchNumber || 'UNNAMED'}
                          {row.expiryDate ? ` · Exp: ${formatDate(row.expiryDate)}` : ''}):{' '}
                          <strong
                            className={(stock.originBatchAvailable || 0) === 0 ? 'text-amber-400' : 'text-sky-400'}
                          >
                            {stock.originBatchAvailable ?? 0}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right: Inputs + Max Quick-Fill + Computed Line Debit */}
                  <div className="flex flex-wrap items-end gap-2.5 sm:gap-3 shrink-0">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Paid Return (max {row.maxReturnablePaid})
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={row.maxReturnablePaid}
                        disabled={row.maxReturnablePaid === 0 || outOfStock}
                        value={row.quantityReturned || ''}
                        onChange={(e) => updatePaidQty(row, e.target.value)}
                        aria-label={`Paid return quantity for ${row.productName}`}
                        placeholder="0"
                        className="input w-24 text-center font-mono py-1.5 text-sm min-h-[44px] sm:min-h-[38px]"
                      />
                    </div>

                    {hasAnyFreePurchased && (
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Free Return (max {row.maxReturnableFree})
                        </label>
                        <input
                          type="number"
                          min="0"
                          max={row.maxReturnableFree}
                          disabled={row.maxReturnableFree === 0 || outOfStock}
                          value={row.freeQuantityReturned || ''}
                          onChange={(e) => updateFreeQty(row, e.target.value)}
                          aria-label={`Free return quantity for ${row.productName}`}
                          placeholder="0"
                          className="input w-24 text-center font-mono py-1.5 text-sm min-h-[44px] sm:min-h-[38px]"
                        />
                      </div>
                    )}

                    {!fullyReturned && !outOfStock && (
                      <button
                        type="button"
                        onClick={() => fillMaxRow(row)}
                        className="px-3 min-h-[44px] sm:min-h-[38px] rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-amber-300 border border-slate-700 transition-colors"
                        title="Fill maximum returnable quantity within live stock"
                      >
                        Max
                      </button>
                    )}

                    <div className="min-w-[110px] text-right">
                      <p className="text-[11px] text-slate-400 mb-1">Line Debit</p>
                      <p className="font-mono font-bold text-sm sm:text-base text-amber-400">
                        {lineTotal > 0
                          ? formatCurrency(lineTotal)
                          : physicalQty > 0
                          ? '₹0.00 (Free)'
                          : '—'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Inline Per-Row Validation Errors */}
                {rowErrors.length > 0 && (
                  <div className="mt-2.5 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 space-y-1">
                    {rowErrors.map((errMsg, ei) => (
                      <p key={ei} className="flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
                        <span>{errMsg}</span>
                      </p>
                    ))}
                  </div>
                )}

                {/* Free-unit GST factual notice */}
                {row.freeQuantityReturned > 0 && row.gstPercent > 0 && (
                  <div className="mt-3 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300 flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                    <span>
                      Returning {row.freeQuantityReturned} free/scheme unit(s) on a {row.gstPercent}% GST line
                      reduces inventory at ₹0.00 commercial debit and flags{' '}
                      <strong>Proportional GST ITC Review Required</strong> for accounting verification.
                    </span>
                  </div>
                )}

                {/* Batch-Mode Controls & Transparent Pre-Submit Batch Breakdown */}
                {isBatchMode && physicalQty > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-700/60 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs text-slate-300 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-sky-400" />
                        {!row.useManualBatches && stock.originBatchId ? (
                          <span>
                            Deduction source: <strong>Original Batch ({row.batchNumber || 'UNNAMED'})</strong> —{' '}
                            {physicalQty} unit(s)
                          </span>
                        ) : !row.useManualBatches ? (
                          <span>
                            Deduction source: <strong>FEFO (Migrated Unbatched Origin)</strong> —{' '}
                            {physicalQty} unit(s)
                          </span>
                        ) : (
                          <span>
                            Manual Batch Allocation:{' '}
                            <strong
                              className={manualSum === physicalQty ? 'text-emerald-400' : 'text-amber-400'}
                            >
                              {manualSum} / {physicalQty} allocated
                            </strong>
                            {manualRemaining > 0 && (
                              <span className="ml-2 text-amber-300 font-mono">
                                (Remaining: {manualRemaining})
                              </span>
                            )}
                            {manualRemaining < 0 && (
                              <span className="ml-2 text-rose-400 font-mono">
                                (Over by {Math.abs(manualRemaining)})
                              </span>
                            )}
                          </span>
                        )}
                      </div>

                      {stock.activeBatches.length > 0 && (canSubstituteBatches || !stock.originBatchId) && (
                        <button
                          type="button"
                          onClick={() => toggleManualBatches(row, !row.useManualBatches, true)}
                          className="text-xs font-medium px-3 py-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 transition-colors"
                        >
                          {row.useManualBatches
                            ? stock.originBatchId
                              ? 'Use Default Origin Batch'
                              : 'Use Default FEFO'
                            : 'Manual Batch Allocation'}
                        </button>
                      )}
                    </div>

                    {originInsufficient && !row.useManualBatches && (
                      <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-start gap-2">
                          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                          <span>
                            Original batch has only <strong>{stock.originBatchAvailable ?? 0}</strong> unit(s). Strict
                            lot traceability blocks automatic deduction from unrelated batches.{' '}
                            {!canSubstituteBatches &&
                              'Ask an Admin or user with batches.edit permission to authorize batch substitution.'}
                          </span>
                        </div>
                        {canSubstituteBatches && stock.activeBatches.length > 0 && (
                          <button
                            type="button"
                            onClick={() => toggleManualBatches(row, true, true)}
                            className="btn bg-amber-600 hover:bg-amber-500 text-white border-0 text-xs py-1.5 px-3 min-h-[44px] sm:min-h-[36px] shrink-0"
                          >
                            Allocate Alternate Batches
                          </button>
                        )}
                      </div>
                    )}

                    {row.useManualBatches && (
                      <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Active Batches (FEFO Order)
                          </span>
                          <button
                            type="button"
                            onClick={() => autoFillFefoBatches(row)}
                            className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 min-h-[44px] sm:min-h-[32px] rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 transition-colors"
                          >
                            <Sparkles className="w-3 h-3" />
                            Auto-Fill FEFO
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {stock.activeBatches.map((b) => (
                            <div
                              key={b._id}
                              className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono text-xs font-semibold text-slate-200 truncate">
                                    {b.batchNo}
                                  </span>
                                  {b.isOriginBatch && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                                      Origin
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-400 font-mono">
                                  Avail: {b.remainingQty}
                                  {b.expiryDate ? ` · Exp: ${formatDate(b.expiryDate)}` : ''}
                                </p>
                              </div>
                              <input
                                type="number"
                                min="0"
                                max={b.remainingQty}
                                value={row.manualBatchQtyMap[b._id] || ''}
                                onChange={(e) =>
                                  updateManualBatchQty(row, String(b._id), e.target.value, b.remainingQty)
                                }
                                aria-label={`Quantity from batch ${b.batchNo} for ${row.productName}`}
                                placeholder="0"
                                className="input w-20 text-center font-mono text-xs py-1 min-h-[36px]"
                              />
                            </div>
                          ))}
                        </div>

                        {isManualSubstituted && (
                          <div>
                            <label className="block text-xs font-medium text-amber-300 mb-1">
                              Batch Substitution Reason * (Audit Logged — min 3 chars)
                            </label>
                            <input
                              type="text"
                              value={row.substitutionReason}
                              onChange={(e) =>
                                patchDraftRow(row.purchaseItemId, { substitutionReason: e.target.value })
                              }
                              maxLength={300}
                              placeholder="e.g., Original batch sold out; supplier authorized return from equivalent lot"
                              className="input w-full text-xs"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Return Metadata & Exact BigInt Summary */}
      <div className="glass-card p-4 sm:p-6 border border-slate-800/80 space-y-5">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-amber-500/15 border border-amber-500/25 rounded-xl text-amber-400">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-slate-100">
              Commercial Return Debit Note Summary
            </h2>
            <p className="text-xs text-slate-400">
              Server-authoritative exact integer-paise calculation
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="label flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              Debit Note Date (IST) *
            </label>
            <input
              type="date"
              value={debitNoteDate}
              min={minDateYMD}
              max={maxDateYMD}
              onChange={(e) => setDebitNoteDate(e.target.value)}
              className={`input w-full font-mono ${dateError ? 'border-rose-500/60' : ''}`}
            />
            {dateError && <p className="text-[11px] text-rose-400 mt-1">{dateError}</p>}
          </div>

          <div>
            <label className="label">Return Reason Category</label>
            <select
              value={reasonCategory}
              onChange={(e) => setReasonCategory(e.target.value)}
              className="select w-full"
            >
              {REASON_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Remarks / Details</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              className="input w-full"
              placeholder="e.g., Damaged cartons returned via transport LR #442"
            />
          </div>
        </div>

        {/* Exact Totals Box */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-2 text-sm">
          {preview.totals.totalDiscount > 0 && (
            <>
              <div className="flex justify-between">
                <span className="text-slate-400">Gross Subtotal:</span>
                <span className="font-mono text-slate-200">{formatCurrency(preview.totals.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Discount:</span>
                <span className="font-mono text-rose-400">-{formatCurrency(preview.totals.totalDiscount)}</span>
              </div>
            </>
          )}
          <div className="flex justify-between">
            <span className="text-slate-400">Taxable Amount:</span>
            <span className="font-mono text-slate-200">{formatCurrency(preview.totals.totalTaxable)}</span>
          </div>
          {showIGST ? (
            <div className="flex justify-between">
              <span className="text-slate-400">IGST:</span>
              <span className="font-mono text-indigo-300">{formatCurrency(preview.totals.totalIGST)}</span>
            </div>
          ) : (
            <>
              <div className="flex justify-between">
                <span className="text-slate-400">CGST:</span>
                <span className="font-mono text-slate-200">{formatCurrency(preview.totals.totalCGST)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">SGST:</span>
                <span className="font-mono text-slate-200">{formatCurrency(preview.totals.totalSGST)}</span>
              </div>
            </>
          )}
          <div className="border-t border-slate-700 pt-2.5 mt-2 flex justify-between items-baseline gap-3">
            <div>
              <span className="text-slate-100 font-semibold">Net Commercial Debit (Exact Paise):</span>
              <p className="text-[11px] text-slate-400">
                Total physical units leaving stock:{' '}
                <strong className="font-mono text-slate-200">{preview.totalPhysicalUnits}</strong>
                {preview.totalFreeUnits > 0 && (
                  <span className="text-slate-400">
                    {' '}
                    ({preview.totalPaidUnits} paid + {preview.totalFreeUnits} free)
                  </span>
                )}
              </p>
            </div>
            <span className="text-xl font-bold font-mono text-amber-400 shrink-0">
              {formatCurrency(preview.totals.netTotal)}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 pt-1.5 border-t border-slate-800/80 flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-400" />
            <span>
              Commercial supplier adjustment voucher. Statutory GST Input Tax Credit (ITC) reversal follows
              receipt of the supplier&apos;s GST Credit Note (GSTR-2B).
            </span>
          </p>
        </div>

        {validationErrors.length > 0 && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 space-y-1">
            {validationErrors.map((msg, i) => (
              <p key={i} className="flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
                <span>{msg}</span>
              </p>
            ))}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-2">
          <Link to={backPath} className="btn btn-secondary min-h-[44px] flex items-center justify-center">
            Cancel
          </Link>
          <button
            type="button"
            onClick={handleOpenConfirm}
            disabled={!hasReturns || validationErrors.length > 0 || submitting}
            className="btn btn-primary min-h-[44px] flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <CheckCircle className="w-4 h-4" />
            Review &amp; Issue Debit Note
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
              aria-label="Confirm Purchase Return Debit Note"
            >
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-xl bg-slate-900 border border-slate-700/80 rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[88vh] flex flex-col overflow-hidden"
            >
              <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-4 py-3.5 bg-slate-950/90 border-b border-slate-800">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => !submitting && setShowConfirmModal(false)}
                    className="p-2 -ml-1 rounded-lg bg-slate-800 text-slate-300 min-h-[44px] min-w-[44px] flex items-center justify-center sm:hidden"
                    aria-label="Close"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-slate-100 truncate">
                      Confirm Purchase Return Debit Note
                    </h3>
                    <p className="text-xs text-slate-400 truncate">
                      Inventory stock will be deducted immediately upon issuance
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => !submitting && setShowConfirmModal(false)}
                  className="hidden sm:flex p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                  aria-label="Close dialog"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs sm:text-sm">
                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div>
                    <p className="text-[11px] text-slate-400">Supplier</p>
                    <p className="font-semibold text-slate-100 truncate">
                      {purchase.supplierId?.name || 'Supplier'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Against Purchase / Date</p>
                    <p className="font-mono text-slate-200">
                      {purchase.purchaseNumber} · {formatDate(debitNoteDate)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Reason</p>
                    <p className="text-slate-200">{REASON_LABEL_MAP[reasonCategory] || reasonCategory}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Total Stock Deducted</p>
                    <p className="font-mono font-bold text-rose-400">
                      -{preview.totalPhysicalUnits} unit(s)
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Exact Batch / Stock Deductions ({confirmRows.length} item{confirmRows.length === 1 ? '' : 's'})
                  </p>
                  {confirmRows.map((c) => (
                    <div
                      key={c.purchaseItemId}
                      className="p-3 rounded-xl bg-slate-800/50 border border-slate-800 space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-slate-100">{c.productName}</p>
                        <p className="font-mono font-bold text-amber-400 shrink-0">
                          {c.lineTotal > 0 ? formatCurrency(c.lineTotal) : '₹0.00 (Free)'}
                        </p>
                      </div>
                      <p className="text-xs font-mono text-slate-400">
                        Paid: {c.paidQty}
                        {c.freeQty > 0 ? ` · Free: ${c.freeQty}` : ''} · Deductions:{' '}
                        <span className="text-sky-300">{c.deductionLabels.join(', ')}</span>
                      </p>
                      {c.isSubstituted && (
                        <p className="text-[11px] text-amber-300">
                          Batch substitution logged: {c.substitutionReason}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {preview.hasFreeGstReview && (
                  <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300 flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                    <span>
                      Free/scheme units on GST-taxed lines will be flagged for proportional GST ITC review.
                    </span>
                  </div>
                )}

                <div className="p-3 rounded-xl bg-slate-950/70 border border-amber-500/30 flex items-center justify-between">
                  <span className="font-semibold text-slate-200">Net Commercial Debit</span>
                  <span className="text-lg font-bold font-mono text-amber-400">
                    {formatCurrency(preview.totals.netTotal)}
                  </span>
                </div>
              </div>

              <div className="sticky bottom-0 p-3.5 bg-slate-950/90 border-t border-slate-800 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowConfirmModal(false)}
                  className="btn btn-secondary min-h-[44px] text-xs sm:text-sm"
                >
                  Edit Return
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmedSubmit}
                  className="btn btn-primary min-h-[44px] text-xs sm:text-sm flex items-center justify-center gap-1.5"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle className="w-4 h-4" />
                  )}
                  Confirm &amp; Issue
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
