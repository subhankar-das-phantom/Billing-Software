import {
  GST_RATES,
  removeGST,
  calculateItemAmounts,
  calculateInvoiceTotals,
  round,
  amountToWords,
} from '../../../utils/calculations';
import {
  A5_ROW_CAPACITY_THRESHOLD,
  isA5DoubleCopyWorkflowActive,
  calculateRenderedItemRowCount,
} from '../../../utils/invoiceRowCapacity';
import {
  PRINT_FORMATS,
  INVOICE_COPY_MODES,
  FORMAT_METADATA,
} from '../../../features/documentPrinting/formats/documentPrintFormats';

export {
  GST_RATES,
  removeGST,
  calculateItemAmounts,
  calculateInvoiceTotals,
  round,
  amountToWords,
  A5_ROW_CAPACITY_THRESHOLD,
  isA5DoubleCopyWorkflowActive,
  calculateRenderedItemRowCount,
  PRINT_FORMATS,
  INVOICE_COPY_MODES,
  FORMAT_METADATA,
};

export const formatINR = (val) => {
  const num = Number(val) || 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

export const round2 = (num) => Math.round(((Number(num) || 0) + Number.EPSILON) * 100) / 100;

/**
 * Mirrors backend publicInvoiceSerializer.ts whole-rupee settlement & round-off parity.
 */
export function computeCanonicalPublicSummary(rawNetTotalInput, paidAmount = 0, isCancelled = false) {
  const rawNetTotal = round2(rawNetTotalInput);
  const finalTotal = Math.round(rawNetTotal);
  const roundOff = round2(finalTotal - rawNetTotal);
  const normalizedPaid = round2(paidAmount);
  const dueAmount = isCancelled ? 0 : Math.max(0, round2(finalTotal - normalizedPaid));
  return {
    rawNetTotal,
    finalTotal,
    roundOff,
    paidAmount: normalizedPaid,
    dueAmount,
    amountInWords: amountToWords(finalTotal),
  };
}

/**
 * Evaluates a billing specimen item starting from its catalog GST-inclusive selling price,
 * strictly matching InvoiceCreatePage.jsx + calculations.js + publicInvoiceSerializer.ts.
 */
export function buildSpecimenInvoiceLine({
  name,
  hsnCode,
  batchNo,
  expiry,
  mrp,
  inclusiveRate,
  quantity,
  gstPercentage,
  schemeDiscount = 0,
  isIGST = false,
}) {
  const exTaxRate = removeGST(inclusiveRate, gstPercentage);
  const amounts = calculateItemAmounts(quantity, exTaxRate, gstPercentage, schemeDiscount, isIGST);
  return {
    name,
    hsnCode,
    batchNo,
    expiry,
    mrp,
    inclusiveRate,
    exTaxRate,
    schemeDiscount,
    isIGST,
    ...amounts,
  };
}

/**
 * Mirrors invoiceController.js inline `splitInvoiceItemByBatchAllocations` grouping key:
 * `[effectiveRate, allocation.mrp, allocation.gstPercent, item.schemeDiscount || 0].join('|')`
 */
export function groupBatchAllocationsIntoRows(allocations = [], schemeDiscount = 0) {
  const groups = new Map();
  for (const alloc of allocations) {
    if (!alloc || alloc.take <= 0) continue;
    const key = [alloc.rate, alloc.mrp, alloc.gstPercent, schemeDiscount || 0].join('|');
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        batchNos: [alloc.batchNo],
        expiries: [alloc.expiry],
        mrp: alloc.mrp,
        rate: alloc.rate,
        gstPercent: alloc.gstPercent,
        schemeDiscount: schemeDiscount || 0,
        quantity: alloc.take,
      });
    } else {
      const existing = groups.get(key);
      existing.batchNos.push(alloc.batchNo);
      existing.expiries.push(alloc.expiry);
      existing.quantity += alloc.take;
    }
  }
  return Array.from(groups.values());
}

/**
 * Mirrors backend inventoryService.ts Auto FIFO (`expiryDate: 1, createdAt: 1`)
 * and strict manual batch allocation validation.
 */
export function simulateBatchAllocation({
  batches = [],
  requestedQty = 0,
  mode = 'fifo',
  manualQuantities = {},
  schemeDiscount = 0,
}) {
  const sortedBatches = [...batches].sort((a, b) => {
    const expDiff = new Date(a.expiryIso).getTime() - new Date(b.expiryIso).getTime();
    if (expDiff !== 0) return expDiff;
    return new Date(a.createdAtIso).getTime() - new Date(b.createdAtIso).getTime();
  });

  const allocations = [];
  const validationErrors = [];

  if (mode === 'fifo') {
    let remaining = Math.max(0, Math.floor(Number(requestedQty) || 0));
    for (const batch of sortedBatches) {
      if (remaining <= 0) break;
      if (!batch.isActive || batch.remainingQty <= 0) continue;
      const take = Math.min(batch.remainingQty, remaining);
      allocations.push({
        batchId: batch.id,
        batchNo: batch.batchNo,
        expiry: batch.expiryLabel,
        rate: batch.rate,
        mrp: batch.mrp,
        gstPercent: batch.gstPercent,
        take,
        movementType: 'SALE',
        totalValue: round2(take * batch.rate),
      });
      remaining -= take;
    }
    if (remaining > 0) {
      validationErrors.push(`Insufficient active batch stock: ${remaining} units short.`);
    }
  } else {
    let sumAllocated = 0;
    for (const batch of sortedBatches) {
      const rawVal = Number(manualQuantities[batch.id] ?? 0);
      if (rawVal < 0 || !Number.isInteger(rawVal)) {
        validationErrors.push(`Batch ${batch.batchNo} requires a positive integer quantity.`);
        continue;
      }
      if (rawVal === 0) continue;
      if (rawVal > batch.remainingQty) {
        validationErrors.push(
          `Batch ${batch.batchNo} only has ${batch.remainingQty} remaining units.`
        );
        continue;
      }
      sumAllocated += rawVal;
      allocations.push({
        batchId: batch.id,
        batchNo: batch.batchNo,
        expiry: batch.expiryLabel,
        rate: batch.rate,
        mrp: batch.mrp,
        gstPercent: batch.gstPercent,
        take: rawVal,
        movementType: 'SALE',
        totalValue: round2(rawVal * batch.rate),
      });
    }
    if (sumAllocated !== requestedQty) {
      validationErrors.push(
        `Manual total (${sumAllocated}) must equal requested invoice qty (${requestedQty}).`
      );
    }
  }

  const printedRows = groupBatchAllocationsIntoRows(allocations, schemeDiscount);

  return {
    sortedBatches,
    allocations,
    printedRows,
    validationErrors,
    isValid: validationErrors.length === 0,
  };
}

/**
 * Mirrors backend customerController.js chronological Khata reconciliation:
 * - Chronological sort (`date: 1`)
 * - Optional filtered page-1 `Opening Balance` row (`hasDateStart && netOpening !== 0 && offset === 0`)
 * - Optional paginated `Brought Forward` row (`offset > 0`)
 * - Per-row step `round2(currentBalance + debit - credit)`
 * - Closing balance `round2(totalDebit - totalCredit)`
 */
export function reconcileKhataStatement({
  entries = [],
  hasDateStart = false,
  openingNetBalance = 0,
  offset = 0,
}) {
  const chronological = [...entries].sort(
    (a, b) => new Date(a.dateIso).getTime() - new Date(b.dateIso).getTime()
  );

  let currentBalance = 0;
  let totalDebit = 0;
  let totalCredit = 0;
  const rows = [];

  if (offset > 0 && openingNetBalance !== 0) {
    const bfDr = openingNetBalance > 0 ? round2(openingNetBalance) : 0;
    const bfCr = openingNetBalance < 0 ? round2(Math.abs(openingNetBalance)) : 0;
    currentBalance = round2(bfDr - bfCr);
    totalDebit = round2(totalDebit + bfDr);
    totalCredit = round2(totalCredit + bfCr);
    rows.push({
      id: 'brought-forward',
      dateLabel: 'Prior Period',
      type: 'Brought Forward',
      reference: 'Carry Over',
      mode: '',
      debit: bfDr,
      credit: bfCr,
      runningBalance: currentBalance,
    });
  } else if (hasDateStart && openingNetBalance !== 0 && offset === 0) {
    const opDr = openingNetBalance > 0 ? round2(openingNetBalance) : 0;
    const opCr = openingNetBalance < 0 ? round2(Math.abs(openingNetBalance)) : 0;
    currentBalance = round2(opDr - opCr);
    totalDebit = round2(totalDebit + opDr);
    totalCredit = round2(totalCredit + opCr);
    rows.push({
      id: 'opening-balance',
      dateLabel: 'Period Start',
      type: 'Opening Balance',
      reference: 'Opening Dr/Cr',
      mode: '',
      debit: opDr,
      credit: opCr,
      runningBalance: currentBalance,
    });
  }

  for (const entry of chronological) {
    const debit = round2(entry.debit || 0);
    const credit = round2(entry.credit || 0);
    totalDebit = round2(totalDebit + debit);
    totalCredit = round2(totalCredit + credit);
    currentBalance = round2(currentBalance + debit - credit);
    rows.push({
      ...entry,
      debit,
      credit,
      runningBalance: currentBalance,
    });
  }

  const closingBalance = round2(totalDebit - totalCredit);
  const absBalance = Math.abs(closingBalance);
  const drCrSuffix = closingBalance >= 0 ? 'Dr' : 'Cr';

  return {
    rows,
    totalDebit,
    totalCredit,
    closingBalance,
    formattedClosing: `${formatINR(absBalance)} (${drCrSuffix})`,
  };
}
