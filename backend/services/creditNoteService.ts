import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  DOCUMENT_SEQUENCE_UNIQUE_INDEX,
  allocateNextDocumentNumber
} from '../models/DocumentSequence';
import {
  CumulativeReturnedPaise,
  FinancialValidationError,
  assertValidQuantity,
  decimal128ToPaiseBigInt,
  fromAggregatePaiseBigInt,
  fromPaiseBigInt,
  getISTBoundaries,
  getISTDateKey,
  parseISTDateBoundary,
  proratePaiseBigInt,
  toPaiseBigInt,
  zeroCumulativeReturnedPaise
} from '../utils/paiseMath';
import {
  SalesReturnBatchSliceInput,
  reDeductSalesReturnOnCancel,
  restoreSalesReturnAllocations
} from './inventoryService';

const CreditNote = require('../models/CreditNote');
const Invoice = require('../models/Invoice');
const Customer = require('../models/Customer');
const Admin = require('../models/Admin');
import StockMovement from '../models/StockMovement';
const { numberToWords } = require('../utils/numberToWords');
const { invalidateGstReportCache } = require('../controllers/gstReportController');
const { escapeRegex } = require('../utils/searchUtils');

const MAX_SEQUENCE_RETRY_ATTEMPTS = 5;

export type CreditNoteReasonCategory =
  | 'DAMAGED'
  | 'EXPIRED'
  | 'WRONG_ITEM'
  | 'EXCESS_STOCK'
  | 'QUALITY_ISSUE'
  | 'SHORT_SUPPLY'
  | 'RATE_DISPUTE'
  | 'OTHER';

const VALID_REASON_CATEGORIES = new Set<CreditNoteReasonCategory>([
  'DAMAGED',
  'EXPIRED',
  'WRONG_ITEM',
  'EXCESS_STOCK',
  'QUALITY_ISSUE',
  'SHORT_SUPPLY',
  'RATE_DISPUTE',
  'OTHER'
]);

export type CreditNoteDuplicateKeyCategory =
  | 'SEQUENCE_UPSERT_COLLISION'
  | 'IDEMPOTENCY_COLLISION'
  | 'CREDIT_NOTE_NUMBER_COLLISION'
  | 'UNKNOWN_DUPLICATE_KEY'
  | null;

const createServiceError = (statusCode: number, message: string) => {
  const err = new Error(message) as Error & { statusCode?: number };
  err.statusCode = statusCode;
  return err;
};

const toObjectId = (id: string | mongoose.Types.ObjectId, label = 'ID'): mongoose.Types.ObjectId => {
  if (id instanceof mongoose.Types.ObjectId) return id;
  if (typeof id === 'string' && mongoose.Types.ObjectId.isValid(id)) {
    return new mongoose.Types.ObjectId(id);
  }
  throw createServiceError(400, `Invalid ${label}`);
};

const round2 = (n: number): number => {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  const r = Math.sign(num) * Math.round((Math.abs(num) + 1e-10) * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
};

/**
 * Exact BigInt half-up rounding from paise to whole rupees (matching Invoice.totals.netTotal).
 */
function roundPaiseToRupeesBigInt(paise: bigint): bigint {
  if (paise >= 0n) {
    return (paise + 50n) / 100n;
  }
  return -((-paise + 50n) / 100n);
}

const derivePaymentStatus = (totalAmount: number, paidAmount: number, creditNoteTotal = 0): 'Unpaid' | 'Partial' | 'Paid' => {
  const totalPaise = toPaiseBigInt(totalAmount || 0);
  const paidPaise = toPaiseBigInt(paidAmount || 0);
  const cnPaise = toPaiseBigInt(creditNoteTotal || 0);
  const remaining = totalPaise - paidPaise - cnPaise;
  if (remaining <= 0n && (paidPaise > 0n || cnPaise > 0n || totalPaise === 0n)) return 'Paid';
  if (paidPaise > 0n || cnPaise > 0n) return 'Partial';
  return 'Unpaid';
};

export function classifyCreditNoteDuplicateKeyError(err: any): CreditNoteDuplicateKeyCategory {
  if (!err || (err.code !== 11000 && err?.errorResponse?.code !== 11000)) {
    return null;
  }
  const keyPattern = err.keyPattern || err?.errorResponse?.keyPattern || {};
  const msg = String(err.message || err?.errorResponse?.errmsg || '');

  if (
    msg.includes(DOCUMENT_SEQUENCE_UNIQUE_INDEX) ||
    (keyPattern.documentType !== undefined && keyPattern.financialYear !== undefined)
  ) {
    return 'SEQUENCE_UPSERT_COLLISION';
  }
  if (
    msg.includes(CreditNote.CREDIT_NOTE_CREATE_REQUEST_UNIQUE_INDEX) ||
    keyPattern.createRequestId !== undefined
  ) {
    return 'IDEMPOTENCY_COLLISION';
  }
  if (
    msg.includes(CreditNote.CREDIT_NOTE_NUMBER_UNIQUE_INDEX) ||
    keyPattern.creditNoteNumber !== undefined
  ) {
    return 'CREDIT_NOTE_NUMBER_COLLISION';
  }
  return 'UNKNOWN_DUPLICATE_KEY';
}

export interface CreateCreditNoteItemInput {
  invoiceItemId?: string;
  productId: string;
  batchId?: string;
  batchNo?: string;
  quantityReturned?: number;
  freeQuantityReturned?: number;
}

export interface CreateCreditNoteInput {
  invoiceId: string;
  creditNoteDate?: string | Date;
  reasonCategory?: CreditNoteReasonCategory;
  reason?: string;
  createRequestId?: string;
  items: CreateCreditNoteItemInput[];
}

export interface CreditNoteActor {
  user: mongoose.Types.ObjectId;
  userModel: 'Admin' | 'Employee';
}

function parseCreditNoteDate(raw?: string | Date): Date {
  const todayISTKey = getISTDateKey(new Date());
  if (!raw) return new Date();
  let parsed: Date;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) throw createServiceError(400, 'Invalid creditNoteDate');
    parsed = raw;
  } else {
    const str = String(raw).trim();
    if (!str) return new Date();
    const ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (ymdMatch) {
      const [, y, m, d] = ymdMatch;
      const year = Number(y);
      const month = Number(m);
      const day = Number(d);
      const probe = new Date(Date.UTC(year, month - 1, day));
      if (
        probe.getUTCFullYear() !== year ||
        probe.getUTCMonth() !== month - 1 ||
        probe.getUTCDate() !== day
      ) {
        throw createServiceError(400, `Invalid calendar date for creditNoteDate: ${str}`);
      }
      parsed = new Date(`${y}-${m}-${d}T12:00:00.000+05:30`);
    } else {
      parsed = new Date(str);
    }
    if (Number.isNaN(parsed.getTime())) throw createServiceError(400, 'Invalid creditNoteDate');
  }
  if (getISTDateKey(parsed) > todayISTKey) {
    throw createServiceError(400, 'creditNoteDate cannot be in the future');
  }
  return parsed;
}

/**
 * Canonical SHA-256 fingerprint over strictly business fields (order-independent on items).
 */
export function computeCreditNoteFingerprint(
  invoiceId: string,
  input: CreateCreditNoteInput,
  resolvedDate: Date
): string {
  const normalizedItems = (input.items || [])
    .map((it) => ({
      invoiceItemId: it.invoiceItemId ? String(it.invoiceItemId).trim() : '',
      productId: String(it.productId || '').trim(),
      batchId: it.batchId ? String(it.batchId).trim() : '',
      quantityReturned: Number(it.quantityReturned) || 0,
      freeQuantityReturned: Number(it.freeQuantityReturned) || 0
    }))
    .filter((it) => it.quantityReturned > 0 || it.freeQuantityReturned > 0)
    .sort((a, b) =>
      `${a.invoiceItemId}|${a.productId}|${a.batchId}`.localeCompare(
        `${b.invoiceItemId}|${b.productId}|${b.batchId}`
      )
    );

  const hasExplicitDate = Boolean(
    input.creditNoteDate &&
      (input.creditNoteDate instanceof Date || String(input.creditNoteDate).trim().length > 0)
  );

  const canonical = {
    invoiceId: String(invoiceId),
    creditNoteDate: hasExplicitDate ? getISTDateKey(resolvedDate) : 'DEFAULT_TODAY',
    reasonCategory: input.reasonCategory || 'OTHER',
    reason: String(input.reason || '').trim(),
    items: normalizedItems
  };

  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

interface LinePaiseSlice {
  subtotalPaise: bigint;
  discountPaise: bigint;
  taxablePaise: bigint;
  gstPaise: bigint;
  cgstPaise: bigint;
  sgstPaise: bigint;
  igstPaise: bigint;
  totalPaise: bigint;
}

function allocateInvoiceLineReturnPaise(params: {
  origPaidQty: number;
  origLine: ReturnType<typeof buildInvoiceLineOriginalPaise>;
  prevReturnedPaidQty: number;
  currentReturnPaidQty: number;
  prevReturned: CumulativeReturnedPaise;
  isIGST: boolean;
}): LinePaiseSlice {
  const { origPaidQty, origLine, prevReturnedPaidQty, currentReturnPaidQty, prevReturned, isIGST } = params;
  if (currentReturnPaidQty <= 0 || origPaidQty <= 0) {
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

  const totalQty = BigInt(origPaidQty);
  const cumQty = BigInt(Math.min(origPaidQty, prevReturnedPaidQty + currentReturnPaidQty));

  const targetSubtotal = proratePaiseBigInt(origLine.basePaise, cumQty, totalQty);
  const targetTaxable = proratePaiseBigInt(origLine.taxablePaise, cumQty, totalQty);
  const targetGst = proratePaiseBigInt(origLine.gstPaise, cumQty, totalQty);

  const subtotalPaise = targetSubtotal > prevReturned.subtotalPaise ? targetSubtotal - prevReturned.subtotalPaise : 0n;
  const taxablePaise = targetTaxable > prevReturned.taxablePaise ? targetTaxable - prevReturned.taxablePaise : 0n;
  const discountPaise = subtotalPaise > taxablePaise ? subtotalPaise - taxablePaise : 0n;
  const gstPaise = targetGst > prevReturned.gstPaise ? targetGst - prevReturned.gstPaise : 0n;

  let cgstPaise = 0n;
  let sgstPaise = 0n;
  let igstPaise = 0n;
  if (isIGST || origLine.igstPaise > 0n) {
    igstPaise = gstPaise;
  } else {
    const targetCgst = proratePaiseBigInt(origLine.cgstPaise, cumQty, totalQty);
    cgstPaise = targetCgst > prevReturned.cgstPaise ? targetCgst - prevReturned.cgstPaise : 0n;
    sgstPaise = gstPaise > cgstPaise ? gstPaise - cgstPaise : 0n;
  }
  const totalPaise = taxablePaise + gstPaise;

  return { subtotalPaise, discountPaise, taxablePaise, gstPaise, cgstPaise, sgstPaise, igstPaise, totalPaise };
}

function buildInvoiceLineOriginalPaise(invoiceItem: any, isIGST: boolean) {
  const qty = Number(invoiceItem.quantitySold) || 0;
  const ratePaise = toPaiseBigInt(invoiceItem.ratePerUnit ?? 0);
  const storedBase = invoiceItem.baseAmount !== undefined && invoiceItem.baseAmount !== null
    ? toPaiseBigInt(invoiceItem.baseAmount)
    : ratePaise * BigInt(qty);
  const storedDiscount = invoiceItem.discountAmount !== undefined && invoiceItem.discountAmount !== null
    ? toPaiseBigInt(invoiceItem.discountAmount)
    : 0n;
  const storedTaxable = invoiceItem.taxableAmount !== undefined && invoiceItem.taxableAmount !== null
    ? toPaiseBigInt(invoiceItem.taxableAmount)
    : storedBase - storedDiscount;
  const storedGst = invoiceItem.gstAmount !== undefined && invoiceItem.gstAmount !== null
    ? toPaiseBigInt(invoiceItem.gstAmount)
    : 0n;
  const storedCgst = isIGST ? 0n : toPaiseBigInt(invoiceItem.cgstAmount ?? 0);
  const storedSgst = isIGST ? 0n : toPaiseBigInt(invoiceItem.sgstAmount ?? 0);
  const storedIgst = isIGST ? toPaiseBigInt(invoiceItem.igstAmount ?? invoiceItem.gstAmount ?? 0) : 0n;
  const storedTotal = invoiceItem.totalAmount !== undefined && invoiceItem.totalAmount !== null
    ? toPaiseBigInt(invoiceItem.totalAmount)
    : storedTaxable + storedGst;

  return {
    basePaise: storedBase,
    discountPaise: storedDiscount,
    taxablePaise: storedTaxable,
    gstPaise: storedGst,
    cgstPaise: storedCgst,
    sgstPaise: storedSgst,
    igstPaise: storedIgst,
    totalPaise: storedTotal
  };
}

export const creditNoteService = {
  /**
   * Build canonical filter query shared 100% identically between Register List & Export Engine.
   */
  buildListFilterMatch(tenantId: mongoose.Types.ObjectId | string, filters: any = {}) {
    const tenantObjectId = toObjectId(tenantId, 'tenantId');
    const match: Record<string, any> = { tenantId: tenantObjectId };

    if (filters.status && filters.status !== 'all') {
      const normalizedStatus = String(filters.status).toUpperCase();
      if (normalizedStatus === 'ISSUED') {
        match.status = { $ne: 'CANCELLED' };
      } else if (normalizedStatus === 'CANCELLED') {
        match.status = 'CANCELLED';
      }
    }

    if (filters.customerId && mongoose.Types.ObjectId.isValid(String(filters.customerId))) {
      match['customer._id'] = new mongoose.Types.ObjectId(String(filters.customerId));
    }

    if (filters.invoiceId && mongoose.Types.ObjectId.isValid(String(filters.invoiceId))) {
      match.invoiceId = new mongoose.Types.ObjectId(String(filters.invoiceId));
    }

    if (filters.reasonCategory && filters.reasonCategory !== 'all') {
      const rc = String(filters.reasonCategory).toUpperCase() as CreditNoteReasonCategory;
      if (VALID_REASON_CATEGORIES.has(rc)) {
        match.reasonCategory = rc;
      }
    }

    const startBound = filters.startDate ? parseISTDateBoundary(filters.startDate, false) : null;
    const endBound = filters.endDate ? parseISTDateBoundary(filters.endDate, true) : null;

    if (startBound || endBound) {
      const dateCond: Record<string, Date> = {};
      if (startBound) dateCond.$gte = startBound;
      if (endBound) dateCond.$lte = endBound;
      // Legacy docs before creditNoteDate existed fall back cleanly to createdAt
      match.$and = [
        ...(match.$and || []),
        {
          $or: [
            { creditNoteDate: dateCond },
            { creditNoteDate: { $exists: false }, createdAt: dateCond },
            { creditNoteDate: null, createdAt: dateCond }
          ]
        }
      ];
    }

    const rawSearch = String(filters.search || '').trim();
    if (rawSearch) {
      const escaped = escapeRegex(rawSearch);
      const orConds: any[] = [
        { creditNoteNumber: { $regex: escaped, $options: 'i' } },
        { invoiceNumber: { $regex: escaped, $options: 'i' } },
        { 'customer.customerName': { $regex: escaped, $options: 'i' } },
        { 'customer.phone': { $regex: escaped, $options: 'i' } },
        { reason: { $regex: escaped, $options: 'i' } }
      ];
      const numericVal = Number(rawSearch);
      if (Number.isFinite(numericVal) && rawSearch.length <= 15 && !Number.isNaN(numericVal)) {
        orConds.push({ 'totals.netTotal': numericVal });
      }
      match.$and = [...(match.$and || []), { $or: orConds }];
    }

    return match;
  },

  /**
   * Create a Sales Return Credit Note inside an auto-retrying ACID transaction.
   * Enforces:
   * - Parent Invoice concurrency serialization (`activeCreditNoteCount` + `concurrencyVersion`)
   * - Fingerprinted idempotency (`createRequestId` + SHA-256)
   * - Exact BigInt paise cumulative residual allocation + cumulative invoice round-off cap
   * - Free-quantity tracking + factual GST review flag
   * - 4-quadrant migration-safe inventory restoration (`restoreSalesReturnAllocations`)
   * - Atomic IST FY `DocumentSequence` allocation at end of txn with fresh-session retry
   */
  async createCreditNote(
    tenantIdInput: mongoose.Types.ObjectId | string,
    input: CreateCreditNoteInput,
    actor: CreditNoteActor
  ) {
    const tenantId = toObjectId(tenantIdInput, 'tenantId');
    const invoiceId = toObjectId(input.invoiceId, 'invoiceId');
    const resolvedDate = parseCreditNoteDate(input.creditNoteDate);

    const reasonCategory: CreditNoteReasonCategory =
      input.reasonCategory && VALID_REASON_CATEGORIES.has(input.reasonCategory)
        ? input.reasonCategory
        : 'OTHER';
    const reason = String(input.reason || '').trim().slice(0, 500);
    const createRequestId =
      typeof input.createRequestId === 'string' && input.createRequestId.trim()
        ? input.createRequestId.trim().slice(0, 120)
        : undefined;

    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw createServiceError(400, 'At least one return item is required');
    }
    if (input.items.length > 250) {
      throw createServiceError(400, 'Maximum 250 line items allowed per credit note');
    }

    const requestFingerprint = createRequestId
      ? computeCreditNoteFingerprint(invoiceId.toString(), input, resolvedDate)
      : undefined;

    // Fast-path idempotency check before opening a session
    if (createRequestId) {
      const existingByReq = await CreditNote.findOne({ tenantId, createRequestId }).lean();
      if (existingByReq) {
        if (
          existingByReq.requestFingerprint &&
          requestFingerprint &&
          existingByReq.requestFingerprint !== requestFingerprint
        ) {
          throw createServiceError(
            409,
            'Idempotency conflict: createRequestId was already used with a different credit note payload.'
          );
        }
        return { creditNote: existingByReq, replayed: true };
      }
    }

    let createdCreditNote: any = null;
    let invoiceDateForCache: Date | null = null;

    for (let attempt = 1; attempt <= MAX_SEQUENCE_RETRY_ATTEMPTS; attempt += 1) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          // Recreate all local accumulators on every withTransaction retry attempt
          createdCreditNote = null;
          invoiceDateForCache = null;

          // 1. Acquire explicit concurrency write lock on parent Invoice FIRST
          // Guarantees WiredTiger serialization against simultaneous CN creates, Invoice edits,
          // Invoice cancellations, and Invoice tax-type switches.
          const invoice = await Invoice.findOneAndUpdate(
            { _id: invoiceId, tenantId, status: { $ne: 'Cancelled' } },
            { $inc: { activeCreditNoteCount: 1, concurrencyVersion: 1 } },
            { new: true, session }
          );

          if (!invoice) {
            const existsAny = await Invoice.findOne({ _id: invoiceId, tenantId })
              .select('status')
              .session(session)
              .lean();
            if (!existsAny) {
              throw createServiceError(404, 'Invoice not found');
            }
            throw createServiceError(400, 'Cannot create credit note for a cancelled invoice');
          }

          invoiceDateForCache = invoice.invoiceDate ? new Date(invoice.invoiceDate) : null;

          // Validate creditNoteDate is not before invoiceDate (IST calendar day comparison)
          if (invoiceDateForCache) {
            const invDayKey = getISTDateKey(invoiceDateForCache);
            const cnDayKey = getISTDateKey(resolvedDate);
            if (cnDayKey < invDayKey) {
              throw createServiceError(
                400,
                `Credit note date (${cnDayKey}) cannot be earlier than original invoice date (${invDayKey}).`
              );
            }
          }

          const tenantAdmin = await Admin.findById(tenantId)
            .select('firmName firmAddress firmPhone phone firmGSTIN firmDL preferences')
            .session(session)
            .lean();
          const enableBatchTracking = tenantAdmin?.preferences?.enableBatchTracking === true;

          // 2. Load ALL existing active (non-cancelled) Credit Notes for this invoice
          const existingCreditNotes = await CreditNote.find({
            invoiceId,
            tenantId,
            status: { $ne: 'CANCELLED' }
          })
            .session(session)
            .lean();

          // Reconcile parent activeCreditNoteCount for legacy invoices created before the counter existed
          const expectedActiveCount = existingCreditNotes.length + 1;
          if (invoice.activeCreditNoteCount !== expectedActiveCount) {
            await Invoice.updateOne(
              { _id: invoice._id, tenantId },
              { $set: { activeCreditNoteCount: expectedActiveCount } },
              { session }
            );
          }

          const prevPaidByRow = new Map<string, number>();
          const prevFreeByRow = new Map<string, number>();
          const prevLegacyPaidByProduct = new Map<string, number>();
          const prevReturnedByBatch = new Map<string, number>();
          const prevPaiseByRow = new Map<string, CumulativeReturnedPaise>();
          let prevActiveRawNetPaise = 0n;
          let prevActiveRoundedNetPaise = 0n;

          for (const cn of existingCreditNotes) {
            const cnNetPaise = toPaiseBigInt(cn.totals?.netTotal ?? 0);
            const cnRawPaise =
              cn.totals?.rawNetTotal !== undefined && cn.totals?.rawNetTotal !== null
                ? toPaiseBigInt(cn.totals.rawNetTotal)
                : cnNetPaise;
            prevActiveRoundedNetPaise += cnNetPaise;
            prevActiveRawNetPaise += cnRawPaise;

            for (const cnItem of cn.items || []) {
              const paidQty = Number(cnItem.quantityReturned) || 0;
              const freeQty = Number(cnItem.freeQuantityReturned) || 0;
              const physQty = Number(cnItem.physicalQuantityReturned) || paidQty + freeQty;
              const rKey = cnItem.invoiceItemId ? String(cnItem.invoiceItemId) : null;
              const pKey = cnItem.productId ? String(cnItem.productId) : null;

              if (rKey) {
                prevPaidByRow.set(rKey, (prevPaidByRow.get(rKey) || 0) + paidQty);
                prevFreeByRow.set(rKey, (prevFreeByRow.get(rKey) || 0) + freeQty);

                const curCum = prevPaiseByRow.get(rKey) || zeroCumulativeReturnedPaise();
                const itemTaxable = toPaiseBigInt(cnItem.taxableAmount ?? 0);
                const itemGst = toPaiseBigInt(cnItem.gstAmount ?? 0);
                const itemCgst = toPaiseBigInt(cnItem.cgstAmount ?? 0);
                const itemSgst = toPaiseBigInt(cnItem.sgstAmount ?? 0);
                const itemIgst = toPaiseBigInt(cnItem.igstAmount ?? 0);
                const itemTotal = toPaiseBigInt(cnItem.totalAmount ?? 0);
                const itemBase =
                  cnItem.baseAmount !== undefined && cnItem.baseAmount !== null && Number(cnItem.baseAmount) > 0
                    ? toPaiseBigInt(cnItem.baseAmount)
                    : itemTaxable + toPaiseBigInt(cnItem.discountAmount ?? 0);
                const itemDiscount = toPaiseBigInt(cnItem.discountAmount ?? 0);

                prevPaiseByRow.set(rKey, {
                  paidQty: curCum.paidQty + BigInt(paidQty),
                  subtotalPaise: curCum.subtotalPaise + itemBase,
                  discountPaise: curCum.discountPaise + itemDiscount,
                  taxablePaise: curCum.taxablePaise + itemTaxable,
                  gstPaise: curCum.gstPaise + itemGst,
                  cgstPaise: curCum.cgstPaise + itemCgst,
                  sgstPaise: curCum.sgstPaise + itemSgst,
                  igstPaise: curCum.igstPaise + itemIgst,
                  totalPaise: curCum.totalPaise + itemTotal
                });
              } else if (pKey) {
                prevLegacyPaidByProduct.set(pKey, (prevLegacyPaidByProduct.get(pKey) || 0) + paidQty);
              }

              // Track per-batch prior returns (both new stockRestorations and legacy single batchId)
              if (Array.isArray(cnItem.stockRestorations) && cnItem.stockRestorations.length > 0) {
                for (const sr of cnItem.stockRestorations) {
                  if (sr.restoredBatchId) {
                    const bKey = `${rKey || pKey}_${String(sr.restoredBatchId)}`;
                    prevReturnedByBatch.set(bKey, (prevReturnedByBatch.get(bKey) || 0) + (Number(sr.quantity) || 0));
                  }
                }
              } else if (cnItem.batchId) {
                const bKey = `${rKey || pKey}_${String(cnItem.batchId)}`;
                prevReturnedByBatch.set(bKey, (prevReturnedByBatch.get(bKey) || 0) + physQty);
              }
            }
          }

          // 3. Validate every requested item and compute exact BigInt paise allocations
          const isIGST = Boolean(invoice.isIGST || (Number(invoice.totals?.totalIGST) || 0) > 0);
          const seenRowBatchKeys = new Set<string>();

          const resolvedPlan: Array<{
            returnItem: CreateCreditNoteItemInput;
            invoiceItem: any;
            rowKey: string;
            paidQty: number;
            freeQty: number;
            physicalQty: number;
            batchSlices: SalesReturnBatchSliceInput[];
            allocatedPaise: LinePaiseSlice;
            freeUnitTaxTreatment: 'NONE' | 'NO_GST_RATE_ON_ORIGINAL_LINE' | 'PROPORTIONAL_GST_REVIEW_REQUIRED';
          }> = [];

          let totalBasePaise = 0n;
          let totalDiscountPaise = 0n;
          let totalTaxablePaise = 0n;
          let totalGstPaise = 0n;
          let totalCgstPaise = 0n;
          let totalSgstPaise = 0n;
          let totalIgstPaise = 0n;
          let rawNetPaise = 0n;
          let hasFreeUnitGstReview = false;

          for (const returnItem of input.items) {
            const paidQty = Number(returnItem.quantityReturned) || 0;
            const freeQty = Number(returnItem.freeQuantityReturned) || 0;
            const physicalQty = paidQty + freeQty;
            if (physicalQty <= 0) continue;

            try {
              assertValidQuantity(paidQty, 'quantityReturned');
              assertValidQuantity(freeQty, 'freeQuantityReturned');
            } catch (e: any) {
              throw createServiceError(400, e.message);
            }

            const invoiceItem = returnItem.invoiceItemId
              ? invoice.items.id(returnItem.invoiceItemId)
              : invoice.items.find(
                  (ii: any) =>
                    String(ii.product._id) === String(returnItem.productId) &&
                    (!returnItem.batchId ||
                      ii.batchAllocations?.some((a: any) => String(a.batchId) === String(returnItem.batchId)))
                );

            if (!invoiceItem) {
              throw createServiceError(400, `Item ${returnItem.productId} was not part of invoice ${invoice.invoiceNumber}`);
            }

            if (String(invoiceItem.product._id) !== String(returnItem.productId)) {
              throw createServiceError(400, 'Product ID does not match the referenced invoice line item');
            }

            const rowKey = String(invoiceItem._id);
            const prodKey = String(invoiceItem.product._id);
            const dedupKey = `${rowKey}|${returnItem.batchId ? String(returnItem.batchId) : ''}`;
            if (seenRowBatchKeys.has(dedupKey)) {
              throw createServiceError(400, `Duplicate return line for ${invoiceItem.product.productName}`);
            }
            seenRowBatchKeys.add(dedupKey);

            const origPaidQty = Number(invoiceItem.quantitySold) || 0;
            const origFreeQty = Number(invoiceItem.freeQuantity) || 0;
            const prevPaid = (prevPaidByRow.get(rowKey) || 0) + (prevLegacyPaidByProduct.get(prodKey) || 0);
            const prevFree = prevFreeByRow.get(rowKey) || 0;

            const maxPaidReturnable = Math.max(0, origPaidQty - prevPaid);
            const maxFreeReturnable = Math.max(0, origFreeQty - prevFree);

            if (paidQty > maxPaidReturnable) {
              throw createServiceError(
                400,
                `Cannot return ${paidQty} paid unit(s) of ${invoiceItem.product.productName}. Maximum returnable: ${maxPaidReturnable} (sold: ${origPaidQty}, already returned: ${prevPaid}).`
              );
            }
            if (freeQty > maxFreeReturnable) {
              throw createServiceError(
                400,
                `Cannot return ${freeQty} free unit(s) of ${invoiceItem.product.productName}. Maximum returnable: ${maxFreeReturnable} (free: ${origFreeQty}, already returned: ${prevFree}).`
              );
            }

            // Prepare deterministic batch restoration slices (capped strictly by original batch allocation!)
            const batchSlices: SalesReturnBatchSliceInput[] = [];
            const hasInvoiceAllocations = Array.isArray(invoiceItem.batchAllocations) && invoiceItem.batchAllocations.length > 0;

            if (hasInvoiceAllocations) {
              if (returnItem.batchId) {
                const matchAlloc = invoiceItem.batchAllocations.find(
                  (a: any) => String(a.batchId) === String(returnItem.batchId)
                );
                if (!matchAlloc) {
                  throw createServiceError(
                    400,
                    `Batch ${returnItem.batchId} was not allocated on invoice line for ${invoiceItem.product.productName}`
                  );
                }
                const allocObj = typeof matchAlloc.toObject === 'function' ? matchAlloc.toObject() : matchAlloc;
                const bKey = `${rowKey}_${String(returnItem.batchId)}`;
                const prevBatchRet = prevReturnedByBatch.get(bKey) || 0;
                const batchRemaining = Math.max(0, (Number(allocObj.quantity) || 0) - prevBatchRet);
                if (physicalQty > batchRemaining) {
                  throw createServiceError(
                    400,
                    `Cannot return ${physicalQty} unit(s) to batch ${allocObj.batchNo || returnItem.batchId}. Remaining allocated: ${batchRemaining}.`
                  );
                }
                prevReturnedByBatch.set(bKey, prevBatchRet + physicalQty);
                batchSlices.push({
                  batchId: allocObj.batchId,
                  batchNo: allocObj.batchNo,
                  expiryDate: allocObj.expiryDate,
                  rate: allocObj.rate ?? invoiceItem.ratePerUnit,
                  mrp: allocObj.mrp ?? invoiceItem.product.newMRP,
                  gstPercent: allocObj.gstPercent ?? invoiceItem.product.gstPercentage,
                  quantity: physicalQty
                });
              } else {
                // Distribute LIFO across remaining allocated batch capacity — never exceed any batch's allocation
                let rem = physicalQty;
                for (let idx = invoiceItem.batchAllocations.length - 1; idx >= 0 && rem > 0; idx -= 1) {
                  const alloc = invoiceItem.batchAllocations[idx];
                  const allocObj = typeof alloc.toObject === 'function' ? alloc.toObject() : alloc;
                  const bid = allocObj.batchId ? String(allocObj.batchId) : '';
                  const bKey = bid ? `${rowKey}_${bid}` : null;
                  const prevBatchRet = bKey ? (prevReturnedByBatch.get(bKey) || 0) : 0;
                  const batchRemaining = Math.max(0, (Number(allocObj.quantity) || 0) - prevBatchRet);
                  if (batchRemaining <= 0) continue;
                  const take = Math.min(rem, batchRemaining);
                  if (bKey) prevReturnedByBatch.set(bKey, prevBatchRet + take);
                  batchSlices.push({
                    batchId: allocObj.batchId,
                    batchNo: allocObj.batchNo,
                    expiryDate: allocObj.expiryDate,
                    rate: allocObj.rate ?? invoiceItem.ratePerUnit,
                    mrp: allocObj.mrp ?? invoiceItem.product.newMRP,
                    gstPercent: allocObj.gstPercent ?? invoiceItem.product.gstPercentage,
                    quantity: take
                  });
                  rem -= take;
                }
                if (rem > 0) {
                  throw createServiceError(
                    400,
                    `Insufficient remaining batch allocation for ${invoiceItem.product.productName} (short by ${rem} unit(s)).`
                  );
                }
              }
            }

            // Compute exact BigInt paise cumulative residual allocation for paid units
            const origLinePaise = buildInvoiceLineOriginalPaise(invoiceItem, isIGST);
            const prevCumPaise = prevPaiseByRow.get(rowKey) || zeroCumulativeReturnedPaise();

            const allocatedPaise = allocateInvoiceLineReturnPaise({
              origPaidQty,
              origLine: origLinePaise,
              prevReturnedPaidQty: prevPaid,
              currentReturnPaidQty: paidQty,
              prevReturned: prevCumPaise,
              isIGST
            });

            // Update in-loop cumulative trackers so multiple lines for same row stay reconciled
            prevPaidByRow.set(rowKey, (prevPaidByRow.get(rowKey) || 0) + paidQty);
            prevFreeByRow.set(rowKey, (prevFreeByRow.get(rowKey) || 0) + freeQty);
            prevPaiseByRow.set(rowKey, {
              paidQty: prevCumPaise.paidQty + BigInt(paidQty),
              subtotalPaise: prevCumPaise.subtotalPaise + allocatedPaise.subtotalPaise,
              discountPaise: prevCumPaise.discountPaise + allocatedPaise.discountPaise,
              taxablePaise: prevCumPaise.taxablePaise + allocatedPaise.taxablePaise,
              gstPaise: prevCumPaise.gstPaise + allocatedPaise.gstPaise,
              cgstPaise: prevCumPaise.cgstPaise + allocatedPaise.cgstPaise,
              sgstPaise: prevCumPaise.sgstPaise + allocatedPaise.sgstPaise,
              igstPaise: prevCumPaise.igstPaise + allocatedPaise.igstPaise,
              totalPaise: prevCumPaise.totalPaise + allocatedPaise.totalPaise
            });

            const gstPct = Number(invoiceItem.product.gstPercentage) || 0;
            let freeUnitTaxTreatment: 'NONE' | 'NO_GST_RATE_ON_ORIGINAL_LINE' | 'PROPORTIONAL_GST_REVIEW_REQUIRED' = 'NONE';
            if (freeQty > 0) {
              if (gstPct > 0) {
                freeUnitTaxTreatment = 'PROPORTIONAL_GST_REVIEW_REQUIRED';
                hasFreeUnitGstReview = true;
              } else {
                freeUnitTaxTreatment = 'NO_GST_RATE_ON_ORIGINAL_LINE';
              }
            }

            totalBasePaise += allocatedPaise.subtotalPaise;
            totalDiscountPaise += allocatedPaise.discountPaise;
            totalTaxablePaise += allocatedPaise.taxablePaise;
            totalGstPaise += allocatedPaise.gstPaise;
            totalCgstPaise += allocatedPaise.cgstPaise;
            totalSgstPaise += allocatedPaise.sgstPaise;
            totalIgstPaise += allocatedPaise.igstPaise;
            rawNetPaise += allocatedPaise.totalPaise;

            resolvedPlan.push({
              returnItem,
              invoiceItem,
              rowKey,
              paidQty,
              freeQty,
              physicalQty,
              batchSlices,
              allocatedPaise,
              freeUnitTaxTreatment
            });
          }

          if (resolvedPlan.length === 0) {
            throw createServiceError(400, 'No items selected to return');
          }

          // 4. Cumulative canonical integer rupee rounding (prevents partial-return round-off over-credit exploit!)
          const invoiceNetTotalPaise = toPaiseBigInt(invoice.totals?.netTotal ?? 0);
          const allPaidUnitsReturned = invoice.items.every((ii: any) => {
            const rk = String(ii._id);
            const pk = String(ii.product._id);
            const returned = (prevPaidByRow.get(rk) || 0) + (prevLegacyPaidByProduct.get(pk) || 0);
            return returned >= (Number(ii.quantitySold) || 0);
          });

          let netTotalPaise: bigint;
          if (rawNetPaise === 0n) {
            // Free-only return generates zero monetary credit
            netTotalPaise = 0n;
          } else if (allPaidUnitsReturned) {
            // Full cumulative return across the invoice reconciles to EXACT original Invoice.totals.netTotal
            netTotalPaise = invoiceNetTotalPaise > prevActiveRoundedNetPaise
              ? invoiceNetTotalPaise - prevActiveRoundedNetPaise
              : 0n;
          } else {
            const cumRawPaise = prevActiveRawNetPaise + rawNetPaise;
            const cumRoundedPaise = roundPaiseToRupeesBigInt(cumRawPaise) * 100n;
            const cappedCumPaise = cumRoundedPaise > invoiceNetTotalPaise ? invoiceNetTotalPaise : cumRoundedPaise;
            netTotalPaise = cappedCumPaise > prevActiveRoundedNetPaise
              ? cappedCumPaise - prevActiveRoundedNetPaise
              : 0n;
          }
          const roundOffPaise = netTotalPaise - rawNetPaise;

          // Pre-allocate CreditNote _id so StockMovement records carry exact ObjectId lineage
          const creditNoteId = new mongoose.Types.ObjectId();
          const pendingRef = `CN-PENDING-${creditNoteId.toString().slice(-6)}`;

          // 5. Execute 4-quadrant migration-safe stock restorations BEFORE acquiring DocumentSequence lock
          const processedItems: any[] = [];
          for (const planItem of resolvedPlan) {
            const { invoiceItem, paidQty, freeQty, physicalQty, batchSlices, allocatedPaise, freeUnitTaxTreatment } = planItem;
            const stockRestorations = await restoreSalesReturnAllocations({
              tenantId,
              productId: invoiceItem.product._id,
              productName: invoiceItem.product.productName,
              physicalQuantity: physicalQty,
              paidQuantity: paidQty,
              unitRate: Number(invoiceItem.ratePerUnit) || 0,
              defaultMrp: Number(invoiceItem.product.newMRP) || 0,
              defaultGstPercent: Number(invoiceItem.product.gstPercentage) || 0,
              defaultBatchNo: invoiceItem.batchAllocations?.[0]?.batchNo || invoiceItem.product.batchNo || null,
              defaultExpiryDate: invoiceItem.batchAllocations?.[0]?.expiryDate || invoiceItem.product.expiryDate || null,
              batchSlices,
              creditNoteId,
              creditNoteNumber: pendingRef,
              enableBatchTracking,
              actionBy: actor,
              session
            });

            const primarySlice = stockRestorations[0];
            processedItems.push({
              invoiceItemId: invoiceItem._id,
              productId: invoiceItem.product._id,
              batchId: primarySlice?.restoredBatchId || planItem.returnItem.batchId || null,
              batchNo:
                primarySlice?.restoredBatchNo ||
                planItem.returnItem.batchNo ||
                invoiceItem.batchAllocations?.[0]?.batchNo ||
                invoiceItem.product.batchNo ||
                '',
              expiryDate: primarySlice?.expiryDate || invoiceItem.batchAllocations?.[0]?.expiryDate || invoiceItem.product.expiryDate || null,
              hsnCode: invoiceItem.product.hsnCode || '',
              pack: invoiceItem.product.pack || '',
              mrp: Number(invoiceItem.product.newMRP) || 0,
              productName: invoiceItem.product.productName,
              quantityReturned: paidQty,
              freeQuantityReturned: freeQty,
              physicalQuantityReturned: physicalQty,
              rate: Number(invoiceItem.ratePerUnit) || 0,
              schemeDiscount: Number(invoiceItem.schemeDiscount) || 0,
              gstPercent: Number(invoiceItem.product.gstPercentage) || 0,
              baseAmount: fromPaiseBigInt(allocatedPaise.subtotalPaise),
              discountAmount: fromPaiseBigInt(allocatedPaise.discountPaise),
              taxableAmount: fromPaiseBigInt(allocatedPaise.taxablePaise),
              gstAmount: fromPaiseBigInt(allocatedPaise.gstPaise),
              cgstAmount: fromPaiseBigInt(allocatedPaise.cgstPaise),
              sgstAmount: fromPaiseBigInt(allocatedPaise.sgstPaise),
              igstAmount: fromPaiseBigInt(allocatedPaise.igstPaise),
              totalAmount: fromPaiseBigInt(allocatedPaise.totalPaise),
              freeUnitTaxTreatment,
              stockRestorations,
              stockReDeductions: []
            });
          }

          // 6. Allocate atomic IST Financial-Year Credit Note number LATE in transaction (minimizes lock hold)
          const { documentNumber: creditNoteNumber, financialYear } = await allocateNextDocumentNumber({
            tenantId,
            documentType: 'CREDIT_NOTE',
            date: resolvedDate,
            prefix: 'CN',
            session
          });

          await StockMovement.updateMany(
            { tenantId, creditNoteId },
            { $set: { referenceId: creditNoteNumber } },
            { session }
          );

          const netTotalNum = fromPaiseBigInt(netTotalPaise);
          const totals = {
            baseAmount: fromPaiseBigInt(totalBasePaise),
            totalDiscount: fromPaiseBigInt(totalDiscountPaise),
            totalTaxable: fromPaiseBigInt(totalTaxablePaise),
            totalGST: fromPaiseBigInt(totalGstPaise),
            totalCGST: fromPaiseBigInt(totalCgstPaise),
            totalSGST: fromPaiseBigInt(totalSgstPaise),
            totalIGST: fromPaiseBigInt(totalIgstPaise),
            rawNetTotal: fromPaiseBigInt(rawNetPaise),
            roundOff: fromPaiseBigInt(roundOffPaise),
            netTotal: netTotalNum,
            amountInWords: numberToWords(netTotalNum)
          };

          const [createdDoc] = await CreditNote.create(
            [{
              _id: creditNoteId,
              tenantId,
              creditNoteNumber,
              financialYear,
              creditNoteDate: resolvedDate,
              invoiceId: invoice._id,
              invoiceNumber: invoice.invoiceNumber,
              invoiceDate: invoice.invoiceDate || null,
              customer: {
                _id: invoice.customer._id,
                customerName: invoice.customer.customerName,
                address: invoice.customer.address || '',
                phone: invoice.customer.phone || '',
                gstin: invoice.customer.gstin || '',
                dlNo: invoice.customer.dlNo || ''
              },
              distributor: tenantAdmin
                ? {
                    firmName: tenantAdmin.firmName || invoice.distributor?.firmName || '',
                    firmAddress: tenantAdmin.firmAddress || invoice.distributor?.firmAddress || '',
                    firmPhone: tenantAdmin.firmPhone || tenantAdmin.phone || invoice.distributor?.firmPhone || '',
                    firmGSTIN: tenantAdmin.firmGSTIN || invoice.distributor?.firmGSTIN || '',
                    firmDL: tenantAdmin.firmDL || invoice.distributor?.firmDL || ''
                  }
                : invoice.distributor,
              items: processedItems,
              isIGST,
              hasFreeUnitGstReview,
              totals,
              reasonCategory,
              reason,
              status: 'ISSUED',
              createRequestId,
              requestFingerprint,
              createdBy: actor
            }],
            { session }
          );

          createdCreditNote = createdDoc;

          // 7. Sync parent Invoice paymentStatus
          const totalCNForInvoiceNum = fromPaiseBigInt(prevActiveRoundedNetPaise + netTotalPaise);
          const newPaymentStatus = derivePaymentStatus(
            Number(invoice.totals?.netTotal) || 0,
            Number(invoice.paidAmount) || 0,
            totalCNForInvoiceNum
          );
          if (invoice.paymentStatus !== newPaymentStatus) {
            await Invoice.updateOne(
              { _id: invoice._id, tenantId },
              { $set: { paymentStatus: newPaymentStatus } },
              { session }
            );
          }

          // 8. Atomic Customer balance update (matching live calculation in customerController.js)
          if (netTotalNum > 0) {
            const invoiceUnpaidBeforeCN = Math.max(
              0,
              round2((Number(invoice.totals?.netTotal) || 0) - (Number(invoice.paidAmount) || 0) - fromPaiseBigInt(prevActiveRoundedNetPaise))
            );
            const outstandingReduction = Math.min(netTotalNum, invoiceUnpaidBeforeCN);
            const customerInc: Record<string, number> = { creditBalance: netTotalNum };
            if (outstandingReduction > 0) {
              customerInc.outstandingBalance = -outstandingReduction;
            }
            await Customer.findOneAndUpdate(
              { _id: invoice.customer._id, tenantId },
              { $inc: customerInc },
              { session }
            );
          }
        });

        // Invalidate GST report cache for BOTH credit note voucher date AND original invoice date
        invalidateGstReportCache(resolvedDate, tenantId);
        if (invoiceDateForCache) {
          invalidateGstReportCache(invoiceDateForCache, tenantId);
        }

        return { creditNote: createdCreditNote, replayed: false };
      } catch (err: any) {
        if (err instanceof FinancialValidationError) {
          throw createServiceError(400, err.message);
        }

        const dupCategory = classifyCreditNoteDuplicateKeyError(err);

        // Fresh-session retry strictly for DocumentSequence first-in-FY upsert collisions
        if (dupCategory === 'SEQUENCE_UPSERT_COLLISION' && attempt < MAX_SEQUENCE_RETRY_ATTEMPTS) {
          const jitterMs = 25 * attempt + Math.floor(Math.random() * 40);
          await new Promise((resolve) => setTimeout(resolve, jitterMs));
          continue;
        }

        // Index-specific idempotency collision replay
        if (dupCategory === 'IDEMPOTENCY_COLLISION' && createRequestId) {
          const existing = await CreditNote.findOne({ tenantId, createRequestId }).lean();
          if (existing) {
            if (
              existing.requestFingerprint &&
              requestFingerprint &&
              existing.requestFingerprint !== requestFingerprint
            ) {
              throw createServiceError(
                409,
                'Idempotency conflict: createRequestId was already used with a different credit note payload.'
              );
            }
            return { creditNote: existing, replayed: true };
          }
        }

        throw err;
      } finally {
        await session.endSession();
      }
    }

    throw createServiceError(503, 'Could not allocate credit note sequence number due to contention. Please retry.');
  },

  /**
   * Atomically cancel an ISSUED Credit Note:
   * - Re-deducts returned inventory (4-quadrant migration-safe; fails 409 if stock was resold)
   * - Marks CreditNote CANCELLED with immutable audit metadata (`cancelledBy`, `cancelledAt`, `cancelReason`)
   * - Decrements parent Invoice `activeCreditNoteCount` + bumps `concurrencyVersion` + recalculates `paymentStatus`
   * - Reverses Customer `creditBalance` & `outstandingBalance`
   * - Invalidates GST report cache
   */
  async cancelCreditNote(
    tenantIdInput: mongoose.Types.ObjectId | string,
    creditNoteIdInput: mongoose.Types.ObjectId | string,
    cancelReasonInput: string,
    actor: CreditNoteActor
  ) {
    const tenantId = toObjectId(tenantIdInput, 'tenantId');
    const creditNoteId = toObjectId(creditNoteIdInput, 'creditNoteId');
    const cancelReason = String(cancelReasonInput || '').trim().slice(0, 500);
    if (cancelReason.length < 3) {
      throw createServiceError(400, 'Cancellation reason must be at least 3 characters.');
    }

    const session = await mongoose.startSession();
    let updatedCreditNote: any = null;
    let voucherDateForCache: Date | null = null;
    let invoiceDateForCache: Date | null = null;

    try {
      await session.withTransaction(async () => {
        updatedCreditNote = null;
        voucherDateForCache = null;
        invoiceDateForCache = null;

        // 1. Atomically claim ISSUED -> CANCELLED (prevents double-cancel race!)
        const now = new Date();
        const claimed = await CreditNote.findOneAndUpdate(
          { _id: creditNoteId, tenantId, status: { $ne: 'CANCELLED' } },
          {
            $set: {
              status: 'CANCELLED',
              cancelledBy: actor,
              cancelledAt: now,
              cancelReason
            }
          },
          { new: true, session }
        );

        if (!claimed) {
          const exists = await CreditNote.findOne({ _id: creditNoteId, tenantId })
            .select('status')
            .session(session)
            .lean();
          if (!exists) throw createServiceError(404, 'Credit note not found');
          throw createServiceError(409, 'Credit note is already cancelled');
        }

        voucherDateForCache = claimed.creditNoteDate || claimed.createdAt;

        // 2. Lock parent Invoice & verify remaining active CN count
        const remainingActiveCNs = await CreditNote.find({
          invoiceId: claimed.invoiceId,
          tenantId,
          status: { $ne: 'CANCELLED' }
        })
          .session(session)
          .lean();

        const invoice = await Invoice.findOneAndUpdate(
          { _id: claimed.invoiceId, tenantId, status: { $ne: 'Cancelled' } },
          {
            $set: { activeCreditNoteCount: remainingActiveCNs.length },
            $inc: { concurrencyVersion: 1 }
          },
          { new: true, session }
        );

        if (!invoice) {
          const checkParent = await Invoice.findOne({ _id: claimed.invoiceId, tenantId })
            .select('status')
            .session(session)
            .lean();
          if (checkParent?.status === 'Cancelled') {
            throw createServiceError(409, 'Cannot cancel Credit Note because its parent invoice is already cancelled.');
          }
          throw createServiceError(409, 'Parent invoice not found — cannot reconcile credit note cancellation.');
        }

        invoiceDateForCache = invoice.invoiceDate ? new Date(invoice.invoiceDate) : null;

        const tenantAdmin = await Admin.findById(tenantId)
          .select('preferences')
          .session(session)
          .lean();
        const enableBatchTracking = tenantAdmin?.preferences?.enableBatchTracking === true;

        // 3. Re-deduct returned physical stock (fails atomically with 409 if stock was resold)
        for (const item of claimed.items || []) {
          const paidQty = Number(item.quantityReturned) || 0;
          const freeQty = Number(item.freeQuantityReturned) || 0;
          const physicalQty = Number(item.physicalQuantityReturned) || paidQty + freeQty;
          if (physicalQty <= 0) continue;

          const reDeductions = await reDeductSalesReturnOnCancel({
            tenantId,
            productId: item.productId,
            productName: item.productName,
            physicalQuantity: physicalQty,
            paidQuantity: paidQty,
            unitRate: Number(item.rate) || 0,
            stockRestorations: Array.isArray(item.stockRestorations) && item.stockRestorations.length > 0
              ? item.stockRestorations
              : [{
                  restoredBatchId: item.batchId || null,
                  restoredBatchNo: item.batchNo || null,
                  expiryDate: item.expiryDate || null,
                  quantity: physicalQty,
                  stockMovementId: null
                }],
            creditNoteId: claimed._id,
            creditNoteNumber: claimed.creditNoteNumber,
            enableBatchTracking,
            actionBy: actor,
            session
          });

          item.stockReDeductions = reDeductions;
        }

        await claimed.save({ session });
        updatedCreditNote = claimed;

        // 4. Reconcile parent Invoice paymentStatus
        let remainingCNPaise = 0n;
        for (const rcn of remainingActiveCNs) {
          remainingCNPaise += toPaiseBigInt(rcn.totals?.netTotal ?? 0);
        }
        const remainingCNNum = fromPaiseBigInt(remainingCNPaise);
        const nextPaymentStatus = derivePaymentStatus(
          Number(invoice.totals?.netTotal) || 0,
          Number(invoice.paidAmount) || 0,
          remainingCNNum
        );
        if (invoice.paymentStatus !== nextPaymentStatus) {
          await Invoice.updateOne(
            { _id: invoice._id, tenantId },
            { $set: { paymentStatus: nextPaymentStatus } },
            { session }
          );
        }

        // 5. Reverse Customer balances
        const cancelledNetNum = Number(claimed.totals?.netTotal) || 0;
        if (cancelledNetNum > 0 && claimed.customer?._id) {
          const invoiceUnpaidWithoutThisCN = Math.max(
            0,
            round2((Number(invoice.totals?.netTotal) || 0) - (Number(invoice.paidAmount) || 0) - remainingCNNum)
          );
          const outstandingRestore = Math.min(cancelledNetNum, invoiceUnpaidWithoutThisCN);
          const customerInc: Record<string, number> = { creditBalance: -cancelledNetNum };
          if (outstandingRestore > 0) {
            customerInc.outstandingBalance = outstandingRestore;
          }
          await Customer.findOneAndUpdate(
            { _id: claimed.customer._id, tenantId },
            { $inc: customerInc },
            { session }
          );
        }
      });

      if (voucherDateForCache) invalidateGstReportCache(voucherDateForCache, tenantId);
      if (invoiceDateForCache) invalidateGstReportCache(invoiceDateForCache, tenantId);

      return updatedCreditNote;
    } finally {
      await session.endSession();
    }
  },

  /**
   * Paginated, filterable Credit Notes Register query (zero N+1, .lean(), parallel count).
   */
  async getCreditNotes(tenantIdInput: mongoose.Types.ObjectId | string, filters: any = {}) {
    const page = Math.max(1, parseInt(String(filters.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(filters.limit || '20'), 10) || 20));
    const skip = (page - 1) * limit;

    const match = this.buildListFilterMatch(tenantIdInput, filters);

    const [creditNotes, total] = await Promise.all([
      CreditNote.aggregate([
        { $match: match },
        { $sort: { creditNoteDate: -1, _id: -1 } },
        { $skip: skip },
        { $limit: limit },
        {
          $project: {
            creditNoteNumber: 1,
            financialYear: 1,
            creditNoteDate: { $ifNull: ['$creditNoteDate', '$createdAt'] },
            invoiceId: 1,
            invoiceNumber: 1,
            invoiceDate: 1,
            customer: 1,
            isIGST: 1,
            hasFreeUnitGstReview: 1,
            totals: 1,
            reasonCategory: { $ifNull: ['$reasonCategory', 'OTHER'] },
            reason: 1,
            status: { $ifNull: ['$status', 'ISSUED'] },
            itemCount: { $size: { $ifNull: ['$items', []] } },
            items: {
              $map: {
                input: { $ifNull: ['$items', []] },
                as: 'it',
                in: {
                  productName: '$$it.productName',
                  quantityReturned: '$$it.quantityReturned',
                  freeQuantityReturned: { $ifNull: ['$$it.freeQuantityReturned', 0] }
                }
              }
            },
            createdAt: 1,
            cancelledAt: 1,
            cancelReason: 1
          }
        }
      ]).allowDiskUse(true),
      CreditNote.countDocuments(match)
    ]);

    const pages = Math.max(1, Math.ceil(total / limit));
    return {
      creditNotes,
      count: creditNotes.length,
      total,
      page,
      pages,
      hasMore: page < pages
    };
  },

  /**
   * Single-pass Decimal128 KPI stats for Credit Notes Register.
   */
  async getCreditNoteStats(tenantIdInput: mongoose.Types.ObjectId | string) {
    const tenantId = toObjectId(tenantIdInput, 'tenantId');
    const { todayStart, tomorrowStart, monthStart, nextMonthStart } = getISTBoundaries();

    const [agg] = await CreditNote.aggregate([
      { $match: { tenantId } },
      {
        $addFields: {
          effectiveDate: { $ifNull: ['$creditNoteDate', '$createdAt'] },
          isCancelled: { $eq: ['$status', 'CANCELLED'] }
        }
      },
      {
        $group: {
          _id: null,
          totalCount: { $sum: 1 },
          issuedCount: { $sum: { $cond: ['$isCancelled', 0, 1] } },
          cancelledCount: { $sum: { $cond: ['$isCancelled', 1, 0] } },
          todayCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$isCancelled', false] },
                    { $gte: ['$effectiveDate', todayStart] },
                    { $lt: ['$effectiveDate', tomorrowStart] }
                  ]
                },
                1,
                0
              ]
            }
          },
          thisMonthCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$isCancelled', false] },
                    { $gte: ['$effectiveDate', monthStart] },
                    { $lt: ['$effectiveDate', nextMonthStart] }
                  ]
                },
                1,
                0
              ]
            }
          },
          totalCreditedDecimal: {
            $sum: {
              $cond: [
                '$isCancelled',
                { $toDecimal: 0 },
                { $toDecimal: { $ifNull: ['$totals.netTotal', 0] } }
              ]
            }
          },
          totalTaxableDecimal: {
            $sum: {
              $cond: [
                '$isCancelled',
                { $toDecimal: 0 },
                { $toDecimal: { $ifNull: ['$totals.totalTaxable', 0] } }
              ]
            }
          },
          totalGstDecimal: {
            $sum: {
              $cond: [
                '$isCancelled',
                { $toDecimal: 0 },
                { $toDecimal: { $ifNull: ['$totals.totalGST', 0] } }
              ]
            }
          }
        }
      }
    ]);

    return {
      totalCount: agg?.totalCount || 0,
      issuedCount: agg?.issuedCount || 0,
      cancelledCount: agg?.cancelledCount || 0,
      todayCount: agg?.todayCount || 0,
      thisMonthCount: agg?.thisMonthCount || 0,
      totalCreditedValue: agg ? fromAggregatePaiseBigInt(decimal128ToPaiseBigInt(agg.totalCreditedDecimal)) : 0,
      totalTaxableCredited: agg ? fromAggregatePaiseBigInt(decimal128ToPaiseBigInt(agg.totalTaxableDecimal)) : 0,
      totalGstCredited: agg ? fromAggregatePaiseBigInt(decimal128ToPaiseBigInt(agg.totalGstDecimal)) : 0
    };
  },

  /**
   * Credit Notes for a specific invoice + exact returnSummary (excluding CANCELLED CNs!).
   */
  async getCreditNotesByInvoice(
    tenantIdInput: mongoose.Types.ObjectId | string,
    invoiceIdInput: mongoose.Types.ObjectId | string
  ) {
    const tenantId = toObjectId(tenantIdInput, 'tenantId');
    const invoiceId = toObjectId(invoiceIdInput, 'invoiceId');

    const creditNotes = await CreditNote.find({ tenantId, invoiceId })
      .sort({ creditNoteDate: -1, createdAt: -1 })
      .lean();

    const returnSummary: Record<
      string,
      {
        productName: string;
        totalReturned: number;
        freeReturned: number;
        returnedByBatch: Record<string, number>;
        returnedPaise: {
          subtotal: number;
          discount: number;
          taxable: number;
          gst: number;
          cgst: number;
          sgst: number;
          igst: number;
          total: number;
        };
      }
    > = {};

    let activeRawNetPaise = 0n;
    let activeRoundedNetPaise = 0n;

    for (const cn of creditNotes) {
      if (cn.status === 'CANCELLED') continue;
      const cnNetPaise = toPaiseBigInt(cn.totals?.netTotal ?? 0);
      const cnRawPaise =
        cn.totals?.rawNetTotal !== undefined && cn.totals?.rawNetTotal !== null
          ? toPaiseBigInt(cn.totals.rawNetTotal)
          : cnNetPaise;
      activeRoundedNetPaise += cnNetPaise;
      activeRawNetPaise += cnRawPaise;

      for (const item of cn.items || []) {
        const key = item.invoiceItemId ? String(item.invoiceItemId) : String(item.productId);
        if (!returnSummary[key]) {
          returnSummary[key] = {
            productName: item.productName,
            totalReturned: 0,
            freeReturned: 0,
            returnedByBatch: {},
            returnedPaise: { subtotal: 0, discount: 0, taxable: 0, gst: 0, cgst: 0, sgst: 0, igst: 0, total: 0 }
          };
        }
        const paidQty = Number(item.quantityReturned) || 0;
        const freeQty = Number(item.freeQuantityReturned) || 0;
        returnSummary[key].totalReturned += paidQty;
        returnSummary[key].freeReturned += freeQty;

        const baseAmt =
          item.baseAmount !== undefined && item.baseAmount !== null && Number(item.baseAmount) > 0
            ? Number(item.baseAmount)
            : (Number(item.taxableAmount) || 0) + (Number(item.discountAmount) || 0);
        returnSummary[key].returnedPaise.subtotal = round2(returnSummary[key].returnedPaise.subtotal + baseAmt);
        returnSummary[key].returnedPaise.discount = round2(returnSummary[key].returnedPaise.discount + (Number(item.discountAmount) || 0));
        returnSummary[key].returnedPaise.taxable = round2(returnSummary[key].returnedPaise.taxable + (Number(item.taxableAmount) || 0));
        returnSummary[key].returnedPaise.gst = round2(returnSummary[key].returnedPaise.gst + (Number(item.gstAmount) || 0));
        returnSummary[key].returnedPaise.cgst = round2(returnSummary[key].returnedPaise.cgst + (Number(item.cgstAmount) || 0));
        returnSummary[key].returnedPaise.sgst = round2(returnSummary[key].returnedPaise.sgst + (Number(item.sgstAmount) || 0));
        returnSummary[key].returnedPaise.igst = round2(returnSummary[key].returnedPaise.igst + (Number(item.igstAmount) || 0));
        returnSummary[key].returnedPaise.total = round2(returnSummary[key].returnedPaise.total + (Number(item.totalAmount) || 0));

        if (Array.isArray(item.stockRestorations) && item.stockRestorations.length > 0) {
          for (const sr of item.stockRestorations) {
            if (sr.restoredBatchId) {
              const bid = String(sr.restoredBatchId);
              returnSummary[key].returnedByBatch[bid] =
                (returnSummary[key].returnedByBatch[bid] || 0) + (Number(sr.quantity) || 0);
            }
          }
        } else if (item.batchId) {
          const bid = String(item.batchId);
          returnSummary[key].returnedByBatch[bid] =
            (returnSummary[key].returnedByBatch[bid] || 0) + paidQty + freeQty;
        }
      }
    }

    return {
      creditNotes: creditNotes.map((cn: any) => ({ ...cn, status: cn.status || 'ISSUED' })),
      count: creditNotes.length,
      returnSummary,
      invoiceReturnTotals: {
        activeRawNetTotal: fromPaiseBigInt(activeRawNetPaise),
        activeNetTotal: fromPaiseBigInt(activeRoundedNetPaise)
      }
    };
  },

  async getCreditNotesByCustomer(
    tenantIdInput: mongoose.Types.ObjectId | string,
    customerIdInput: mongoose.Types.ObjectId | string,
    filters: any = {}
  ) {
    const tenantId = toObjectId(tenantIdInput, 'tenantId');
    const customerId = toObjectId(customerIdInput, 'customerId');
    const page = Math.max(1, parseInt(String(filters.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(filters.limit || '20'), 10) || 20));
    const skip = (page - 1) * limit;

    const query = { tenantId, 'customer._id': customerId };
    const [creditNotes, total] = await Promise.all([
      CreditNote.find(query)
        .sort({ creditNoteDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      CreditNote.countDocuments(query)
    ]);

    const pages = Math.max(1, Math.ceil(total / limit));
    const normalized = creditNotes.map((cn: any) => ({
      ...cn,
      status: cn.status || 'ISSUED',
      creditNoteDate: cn.creditNoteDate || cn.createdAt
    }));

    return {
      items: normalized,
      creditNotes: normalized,
      count: normalized.length,
      total,
      page,
      pages,
      pagination: { page, limit, total, hasMore: page < pages }
    };
  },

  async getCreditNoteById(
    tenantIdInput: mongoose.Types.ObjectId | string,
    idInput: mongoose.Types.ObjectId | string
  ) {
    const tenantId = toObjectId(tenantIdInput, 'tenantId');
    const id = toObjectId(idInput, 'creditNoteId');
    const doc = await CreditNote.findOne({ _id: id, tenantId }).lean();
    if (!doc) {
      throw createServiceError(404, 'Credit note not found');
    }
    return {
      ...doc,
      status: doc.status || 'ISSUED',
      creditNoteDate: doc.creditNoteDate || doc.createdAt,
      reasonCategory: doc.reasonCategory || 'OTHER'
    };
  }
};

export default creditNoteService;
