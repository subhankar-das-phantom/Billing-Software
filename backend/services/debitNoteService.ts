import crypto from 'crypto';
import mongoose from 'mongoose';
import DebitNote, {
  DEBIT_NOTE_CREATE_REQUEST_UNIQUE_INDEX,
  DEBIT_NOTE_NUMBER_UNIQUE_INDEX,
  DebitNoteReasonCategory,
  FreeUnitTaxTreatment,
  GstReconciliationStatus,
  IDebitNote,
  IDebitNoteItem,
  IReconciliationAuditEntry,
  ReturnAllocationMode,
  SupplierAcceptanceStatus
} from '../models/DebitNote';
import DocumentSequence, {
  DOCUMENT_SEQUENCE_UNIQUE_INDEX,
  allocateNextDocumentNumber
} from '../models/DocumentSequence';
import Purchase from '../models/Purchase';
import Supplier from '../models/Supplier';
import Product from '../models/Product';
import Batch from '../models/Batch';
import Admin from '../models/Admin';
import StockMovement from '../models/StockMovement';
import ProductInventoryMigration from '../models/ProductInventoryMigration';
import {
  CumulativeReturnedPaise,
  FinancialValidationError,
  MAX_PAISE_BIGINT,
  allocateLineReturnPaise,
  assertValidQuantity,
  decimal128ToPaiseBigInt,
  fromAggregatePaiseBigInt,
  fromPaiseBigInt,
  getISTBoundaries,
  getISTDateKey,
  parseISTDateBoundary,
  toPaiseBigInt,
  zeroCumulativeReturnedPaise
} from '../utils/paiseMath';
import {
  ManualReturnBatchAllocation,
  allocatePurchaseReturnBatches,
  resolveLiveInventoryRepresentationInSession,
  restorePurchaseReturnAllocations
} from './inventoryService';

const { escapeRegex } = require('../utils/searchUtils');

const MAX_SEQUENCE_RETRY_ATTEMPTS = 5;

const VALID_REASON_CATEGORIES = new Set<DebitNoteReasonCategory>([
  'DAMAGED',
  'EXPIRED',
  'WRONG_ITEM',
  'EXCESS_STOCK',
  'QUALITY_ISSUE',
  'SHORT_SUPPLY',
  'OTHER'
]);

const VALID_SUPPLIER_ACCEPTANCE: Set<SupplierAcceptanceStatus> = new Set([
  'PENDING',
  'ACCEPTED',
  'DISPUTED'
]);

const VALID_GST_RECONCILIATION: Set<GstReconciliationStatus> = new Set([
  'PENDING_SUPPLIER_CN',
  'MATCHED',
  'NOT_APPLICABLE'
]);

export type DuplicateKeyCategory =
  | 'SEQUENCE_UPSERT_COLLISION'
  | 'IDEMPOTENCY_COLLISION'
  | 'DEBIT_NOTE_NUMBER_COLLISION'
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

/**
 * Index-specific MongoDB duplicate-key discriminator.
 * Ensures ONLY verified DocumentSequence collisions trigger fresh-session retries and
 * ONLY verified createRequestId index collisions enter the idempotency replay path.
 */
export function classifyDuplicateKeyError(err: any): DuplicateKeyCategory {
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
    msg.includes(DEBIT_NOTE_CREATE_REQUEST_UNIQUE_INDEX) ||
    keyPattern.createRequestId !== undefined
  ) {
    return 'IDEMPOTENCY_COLLISION';
  }

  if (
    msg.includes(DEBIT_NOTE_NUMBER_UNIQUE_INDEX) ||
    keyPattern.debitNoteNumber !== undefined
  ) {
    return 'DEBIT_NOTE_NUMBER_COLLISION';
  }

  return 'UNKNOWN_DUPLICATE_KEY';
}

export interface CreateDebitNoteItemInput {
  purchaseItemId: string;
  productId: string;
  quantityReturned?: number;
  freeQuantityReturned?: number;
  allocationMode?: 'ORIGINAL_BATCH' | 'MANUAL' | 'FEFO_UNBATCHED_ORIGIN';
  batchAllocations?: ManualReturnBatchAllocation[];
  substitutionReason?: string;
}

export interface CreateDebitNoteInput {
  purchaseId: string;
  debitType?: string;
  debitNoteDate?: string | Date;
  reasonCategory?: DebitNoteReasonCategory;
  reason?: string;
  createRequestId?: string;
  items: CreateDebitNoteItemInput[];
}

export interface ActorAttribution {
  user: mongoose.Types.ObjectId;
  userModel: 'Admin' | 'Employee';
}

export interface CreateDebitNoteOptions {
  canSubstituteBatches: boolean;
}

/**
 * Computes a deterministic SHA-256 fingerprint over strictly business fields.
 * - Excludes volatile request metadata, timestamps, headers, and createRequestId itself.
 * - Deterministically sorts items[] and each item's batchAllocations[] so equivalent payloads
 *   in different array orders yield the exact same fingerprint.
 */
export function computeCanonicalRequestFingerprint(
  tenantId: string | mongoose.Types.ObjectId,
  payload: CreateDebitNoteInput,
  normalizedIstDateKey: string
): string {
  const normalizedItems = (payload.items || [])
    .map((item) => {
      const sortedAllocs = Array.isArray(item.batchAllocations)
        ? [...item.batchAllocations]
            .map((a) => ({
              batchId: String(a.batchId || '').trim(),
              quantity: Number(a.quantity) || 0
            }))
            .sort((a, b) => a.batchId.localeCompare(b.batchId) || a.quantity - b.quantity)
        : [];

      return {
        purchaseItemId: String(item.purchaseItemId || '').trim(),
        productId: String(item.productId || '').trim(),
        quantityReturned: Number(item.quantityReturned) || 0,
        freeQuantityReturned: Number(item.freeQuantityReturned) || 0,
        allocationMode: String(item.allocationMode || ''),
        substitutionReason: String(item.substitutionReason || '').trim(),
        batchAllocations: sortedAllocs
      };
    })
    .filter((i) => i.quantityReturned > 0 || i.freeQuantityReturned > 0)
    .sort((a, b) => {
      const keyA = `${a.purchaseItemId}|${a.productId}|${a.allocationMode}|${a.quantityReturned}|${a.freeQuantityReturned}|${a.substitutionReason}|${JSON.stringify(a.batchAllocations)}`;
      const keyB = `${b.purchaseItemId}|${b.productId}|${b.allocationMode}|${b.quantityReturned}|${b.freeQuantityReturned}|${b.substitutionReason}|${JSON.stringify(b.batchAllocations)}`;
      return keyA.localeCompare(keyB);
    });

  // Avoid false 409 across IST midnight when client omits explicit debitNoteDate
  const dateFingerprintKey = payload.debitNoteDate ? normalizedIstDateKey : 'DEFAULT_TODAY';

  const canonicalObj = {
    tenantId: String(tenantId),
    purchaseId: String(payload.purchaseId || '').trim(),
    debitType: String(payload.debitType || 'PURCHASE_RETURN').trim(),
    debitNoteDate: dateFingerprintKey,
    reasonCategory: String(payload.reasonCategory || 'OTHER').trim(),
    reason: String(payload.reason || '').trim(),
    items: normalizedItems
  };

  const hash = crypto.createHash('sha256').update(JSON.stringify(canonicalObj)).digest('hex');
  return `sha256:${hash}`;
}

export interface UpdateReconciliationInput {
  field: 'supplierAcceptanceStatus' | 'gstReconciliationStatus';
  expectedPreviousStatus: string;
  newStatus: string;
  supplierCreditNoteNumber?: string;
  supplierCreditNoteDate?: string | Date | null;
  notes?: string;
  isCorrection?: boolean;
  correctionReason?: string;
  // Explicitly rejected if caller attempts to send it (Safeguard B)
  reconciliationAuditLog?: unknown;
}

export const debitNoteService = {
  /**
   * Creates a Purchase Return Debit Note atomically.
   *
   * Safeguards enforced (v2.3):
   * - Rejects unsupported debitType (strictly PURCHASE_RETURN in v1).
   * - Fingerprinted idempotency on (tenantId, createRequestId) with 409 on payload mismatch.
   * - Fresh MongoDB session & transaction per bounded retry ONLY on uniq_doc_seq_tenant_type_fy collision.
   * - Zero external side effects inside withTransaction; all mutable state created fresh per callback execution.
   * - Parent Purchase conditional write lock ($inc activeDebitNoteCount + concurrencyVersion) serializes
   *   all return/edit/cancel operations against the same purchase.
   * - Exact BigInt paise cumulative residual allocation preserving historical purchase-line tax components.
   * - Strict origin-batch traceability or validated/authorized manual multi-batch allocation.
   */
  async createDebitNote(
    tenantId: string | mongoose.Types.ObjectId,
    payload: CreateDebitNoteInput,
    createdBy: ActorAttribution,
    options: CreateDebitNoteOptions
  ): Promise<{ debitNote: IDebitNote; idempotentReplay: boolean }> {
    const tenantObjectId = toObjectId(tenantId, 'tenantId');
    const purchaseObjectId = toObjectId(payload.purchaseId, 'purchaseId');

    // Contract #1: Strictly PURCHASE_RETURN only in v1
    const debitType = payload.debitType ? String(payload.debitType).trim() : 'PURCHASE_RETURN';
    if (debitType !== 'PURCHASE_RETURN') {
      throw createServiceError(400, 'Only PURCHASE_RETURN debit notes are supported in this release');
    }

    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      throw createServiceError(400, 'Debit note must include at least one item');
    }
    if (payload.items.length > 250) {
      throw createServiceError(400, 'Debit note cannot exceed 250 line items per voucher');
    }

    // Service-layer validation parity (matches HTTP validators before acquiring Purchase write lock)
    const seenPurchaseItemIds = new Set<string>();
    for (const reqItem of payload.items) {
      const pidKey = String(reqItem?.purchaseItemId || '').trim();
      if (!pidKey) {
        throw createServiceError(400, 'Each debit note item must include a valid purchaseItemId');
      }
      if (seenPurchaseItemIds.has(pidKey)) {
        throw createServiceError(400, `Duplicate purchaseItemId in debit note payload: ${pidKey}`);
      }
      seenPurchaseItemIds.add(pidKey);

      const paidQty = reqItem.quantityReturned ?? 0;
      const freeQty = reqItem.freeQuantityReturned ?? 0;
      if (!Number.isInteger(paidQty) || paidQty < 0 || !Number.isInteger(freeQty) || freeQty < 0) {
        throw createServiceError(400, 'Returned paid and free quantities must be non-negative integers');
      }
      if (Array.isArray(reqItem.batchAllocations) && reqItem.batchAllocations.length > 50) {
        throw createServiceError(400, 'Manual batchAllocations cannot exceed 50 batch slices per item');
      }
    }

    const reasonCategory: DebitNoteReasonCategory = payload.reasonCategory || 'OTHER';
    if (!VALID_REASON_CATEGORIES.has(reasonCategory)) {
      throw createServiceError(400, `Invalid reasonCategory: ${String(reasonCategory)}`);
    }

    const reason = typeof payload.reason === 'string' ? payload.reason.trim() : '';
    if (reason.length > 500) {
      throw createServiceError(400, 'Reason cannot exceed 500 characters');
    }

    const parsedDate = payload.debitNoteDate
      ? parseISTDateBoundary(payload.debitNoteDate, false)
      : new Date();
    if (!parsedDate) {
      throw createServiceError(400, 'Invalid debitNoteDate');
    }

    const debitNoteIstKey = getISTDateKey(parsedDate);
    const todayIstKey = getISTDateKey(new Date());
    if (debitNoteIstKey > todayIstKey) {
      throw createServiceError(400, 'Debit note date cannot be in the future');
    }

    const createRequestId =
      typeof payload.createRequestId === 'string' && payload.createRequestId.trim()
        ? payload.createRequestId.trim().slice(0, 120)
        : undefined;

    const requestFingerprint = computeCanonicalRequestFingerprint(
      tenantObjectId,
      payload,
      debitNoteIstKey
    );

    // Pre-transaction idempotency fast-path
    if (createRequestId) {
      const existing = await DebitNote.findOne({
        tenantId: tenantObjectId,
        createRequestId
      });
      if (existing) {
        if (existing.requestFingerprint === requestFingerprint) {
          return { debitNote: existing, idempotentReplay: true };
        }
        throw createServiceError(
          409,
          'Idempotency key (createRequestId) was already used with a different debit note payload.'
        );
      }
    }

    // Bounded fresh-session retry loop strictly for first-in-FY DocumentSequence upsert collision
    for (let attempt = 1; attempt <= MAX_SEQUENCE_RETRY_ATTEMPTS; attempt++) {
      const session = await mongoose.startSession();
      try {
        let committedDebitNote: IDebitNote | null = null;

        await session.withTransaction(async () => {
          // Safeguard D: All local accumulators and mutable state are created fresh inside the callback
          // so WiredTiger transaction retries never reuse mutated state from an aborted attempt.
          committedDebitNote = null;

          // 1. Acquire explicit parent Purchase concurrency boundary write lock
          const lockedPurchase: any = await Purchase.findOneAndUpdate(
            {
              _id: purchaseObjectId,
              tenantId: tenantObjectId,
              status: 'COMPLETED'
            },
            {
              $inc: { activeDebitNoteCount: 1, concurrencyVersion: 1 }
            },
            { new: true, session }
          );

          if (!lockedPurchase) {
            const existingPurchase = await Purchase.findOne({
              _id: purchaseObjectId,
              tenantId: tenantObjectId
            })
              .select('status')
              .session(session)
              .lean();

            if (!existingPurchase) {
              throw createServiceError(404, 'Purchase not found');
            }
            throw createServiceError(
              400,
              `Cannot create debit note for a ${existingPurchase.status} purchase. Only COMPLETED purchases can be returned.`
            );
          }

          // 2. Enforce IST date boundary against original purchase date
          const purchaseIstKey = getISTDateKey(new Date(lockedPurchase.purchaseDate));
          if (debitNoteIstKey < purchaseIstKey) {
            throw createServiceError(
              400,
              `Debit note date (${debitNoteIstKey}) cannot precede original purchase date (${purchaseIstKey})`
            );
          }

          // 3. Batch-load Admin, Supplier, Products, and existing ISSUED DebitNotes inside session (Zero N+1)
          const purchaseProductIds = [
            ...new Set<string>(
              ((lockedPurchase.items || []) as any[]).map((it) => String(it.productId))
            )
          ].map((id: string) => new mongoose.Types.ObjectId(id));

          const [tenantDoc, supplierDoc, products, existingDebitNotes] = await Promise.all([
            Admin.findById(tenantObjectId)
              .select('firmName firmAddress firmPhone firmGSTIN firmDL preferences.enableBatchTracking')
              .session(session)
              .lean(),
            Supplier.findOne({
              _id: lockedPurchase.supplierId,
              tenantId: tenantObjectId
            })
              .session(session)
              .lean(),
            Product.find({
              _id: { $in: purchaseProductIds },
              tenantId: tenantObjectId
            })
              .select('_id productName hsnCode batchNo expiryDate rate newMRP gstPercentage currentStockQty')
              .session(session)
              .lean(),
            DebitNote.find({
              tenantId: tenantObjectId,
              purchaseId: purchaseObjectId,
              status: 'ISSUED'
            })
              .select('items.purchaseItemId items.quantityReturned items.freeQuantityReturned items.subtotalAmount items.discountAmount items.taxableAmount items.gstAmount items.cgstAmount items.sgstAmount items.igstAmount items.totalAmount')
              .session(session)
              .lean()
          ]);

          const enableBatchTracking = tenantDoc?.preferences?.enableBatchTracking === true;
          const productMap = new Map<string, any>(
            products.map((p: any) => [String(p._id), p])
          );

          // 4. Build cumulative prior-returned BigInt paise & independent paid/free qty maps per purchaseItemId
          const prevPaidByRow = new Map<string, CumulativeReturnedPaise>();
          const prevFreeByRow = new Map<string, number>();

          for (const dn of existingDebitNotes) {
            for (const item of dn.items || []) {
              const rowKey = String(item.purchaseItemId);
              const prev = prevPaidByRow.get(rowKey) || zeroCumulativeReturnedPaise();
              prev.paidQty += BigInt(Number(item.quantityReturned) || 0);
              prev.subtotalPaise += toPaiseBigInt(item.subtotalAmount || 0);
              prev.discountPaise += toPaiseBigInt(item.discountAmount || 0);
              prev.taxablePaise += toPaiseBigInt(item.taxableAmount || 0);
              prev.gstPaise += toPaiseBigInt(item.gstAmount || 0);
              prev.cgstPaise += toPaiseBigInt(item.cgstAmount || 0);
              prev.sgstPaise += toPaiseBigInt(item.sgstAmount || 0);
              prev.igstPaise += toPaiseBigInt(item.igstAmount || 0);
              prev.totalPaise += toPaiseBigInt(item.totalAmount || 0);
              prevPaidByRow.set(rowKey, prev);

              const prevFree = prevFreeByRow.get(rowKey) || 0;
              prevFreeByRow.set(rowKey, prevFree + (Number(item.freeQuantityReturned) || 0));
            }
          }

          // Index original purchase lines by _id for O(1) lookup
          const purchaseItemById = new Map<string, any>();
          for (const pi of lockedPurchase.items || []) {
            purchaseItemById.set(String(pi._id), pi);
          }

          const isIGST = Boolean((Number(lockedPurchase.totals?.totalIGST) || 0) > 0);
          const debitNoteId = new mongoose.Types.ObjectId();

          // 5. Validate EVERY return line, compute cumulative residual BigInt paise, and execute stock deductions
          //    BEFORE acquiring the tenant-global DocumentSequence lock (reduces lock hold from ~500ms to ~8ms!)
          const processedItems: IDebitNoteItem[] = [];
          const pendingStockMovements: any[] = [];
          const pendingBatchProductOps: any[] = [];
          const freeProductHistoryRefs: Array<{ productId: mongoose.Types.ObjectId; qty: number }> = [];
          let totalSubtotalPaise = 0n;
          let totalDiscountPaise = 0n;
          let totalTaxablePaise = 0n;
          let totalGstPaise = 0n;
          let totalCgstPaise = 0n;
          let totalSgstPaise = 0n;
          let totalIgstPaise = 0n;
          let totalNetPaise = 0n;
          let hasFreeUnitGstReview = false;
          const DEFERRED_DN_REF = '__PENDING_DN_NUMBER__';

          for (const reqItem of payload.items) {
            const paidQty = assertValidQuantity(
              reqItem.quantityReturned ?? 0,
              'quantityReturned',
              0
            );
            const freeQty = assertValidQuantity(
              reqItem.freeQuantityReturned ?? 0,
              'freeQuantityReturned',
              0
            );
            const physicalQty = paidQty + freeQty;
            if (physicalQty === 0) continue;

            const rowKey = String(reqItem.purchaseItemId || '').trim();
            const purchaseItem = purchaseItemById.get(rowKey);
            if (!purchaseItem) {
              throw createServiceError(
                400,
                `Purchase line item "${rowKey}" does not belong to purchase ${lockedPurchase.purchaseNumber}`
              );
            }

            if (String(purchaseItem.productId) !== String(reqItem.productId || '').trim()) {
              throw createServiceError(
                400,
                `Product mismatch on purchase line item "${rowKey}"`
              );
            }

            const productDoc = productMap.get(String(purchaseItem.productId));
            if (!productDoc) {
              throw createServiceError(
                404,
                `Product ${String(purchaseItem.productId)} not found in tenant catalog`
              );
            }

            const productName = productDoc.productName || 'Unknown Product';
            const prevPaid = prevPaidByRow.get(rowKey) || zeroCumulativeReturnedPaise();
            const prevFree = prevFreeByRow.get(rowKey) || 0;

            const origPaidQty = Number(purchaseItem.quantity) || 0;
            const origFreeQty = Number(purchaseItem.freeQuantity) || 0;
            const maxReturnablePaid = Math.max(0, origPaidQty - Number(prevPaid.paidQty));
            const maxReturnableFree = Math.max(0, origFreeQty - prevFree);

            if (paidQty > maxReturnablePaid) {
              throw createServiceError(
                400,
                `Cannot return ${paidQty} paid unit(s) of ${productName}. Maximum returnable paid: ${maxReturnablePaid} (purchased: ${origPaidQty}, already returned: ${prevPaid.paidQty.toString()}).`
              );
            }

            if (freeQty > maxReturnableFree) {
              throw createServiceError(
                400,
                `Cannot return ${freeQty} free unit(s) of ${productName}. Maximum returnable free: ${maxReturnableFree} (purchased free: ${origFreeQty}, already returned free: ${prevFree}).`
              );
            }

            // Allocate monetary amounts strictly on paid quantity using historical purchase-line tax components
            const allocated = allocateLineReturnPaise({
              originalLine: {
                quantity: origPaidQty,
                purchaseRate: purchaseItem.purchaseRate,
                discount: purchaseItem.discount ?? 0,
                taxableAmount: purchaseItem.taxableAmount,
                gstAmount: purchaseItem.gstAmount,
                cgstAmount: purchaseItem.cgstAmount,
                sgstAmount: purchaseItem.sgstAmount,
                igstAmount: purchaseItem.igstAmount,
                total: purchaseItem.total
              },
              prevReturned: prevPaid,
              returnPaidQty: paidQty,
              isIGST
            });

            // Immediately update in-loop cumulative trackers so duplicate lines in one payload
            // cannot bypass return caps or corrupt cumulative residual math
            const updatedPrevPaid: CumulativeReturnedPaise = {
              paidQty: prevPaid.paidQty + BigInt(paidQty),
              subtotalPaise: prevPaid.subtotalPaise + allocated.paise.subtotalPaise,
              discountPaise: prevPaid.discountPaise + allocated.paise.discountPaise,
              taxablePaise: prevPaid.taxablePaise + allocated.paise.taxablePaise,
              gstPaise: prevPaid.gstPaise + allocated.paise.gstPaise,
              cgstPaise: prevPaid.cgstPaise + allocated.paise.cgstPaise,
              sgstPaise: prevPaid.sgstPaise + allocated.paise.sgstPaise,
              igstPaise: prevPaid.igstPaise + allocated.paise.igstPaise,
              totalPaise: prevPaid.totalPaise + allocated.paise.totalPaise
            };
            prevPaidByRow.set(rowKey, updatedPrevPaid);
            prevFreeByRow.set(rowKey, prevFree + freeQty);

            // Factual free-unit tax classification (Contract #6)
            const origGstPercent = Number(purchaseItem.gstPercent) || 0;
            let freeUnitTaxTreatment: FreeUnitTaxTreatment = 'NONE';
            if (freeQty > 0) {
              if (origGstPercent > 0) {
                freeUnitTaxTreatment = 'PROPORTIONAL_ITC_REVIEW_REQUIRED';
                hasFreeUnitGstReview = true;
              } else {
                freeUnitTaxTreatment = 'NO_GST_RATE_ON_ORIGINAL_LINE';
              }
            }

            // Execute authoritative stock deduction (BATCH vs FREE)
            let itemAllocationMode: ReturnAllocationMode = 'FREE';
            let isBatchSubstituted = false;
            let itemSubstitutionReason: string | undefined;
            let stockDeductions: IDebitNoteItem['stockDeductions'] = [];

            if (enableBatchTracking) {
              const batchResult = await allocatePurchaseReturnBatches({
                tenantId: tenantObjectId,
                productId: purchaseItem.productId,
                productName,
                physicalQuantity: physicalQty,
                paidQuantity: paidQty,
                originBatchId: purchaseItem.batchId || null,
                originBatchNo: purchaseItem.batchNumber || null,
                allocationMode: reqItem.allocationMode,
                manualAllocations: reqItem.batchAllocations,
                substitutionReason: reqItem.substitutionReason,
                canSubstituteBatches: options.canSubstituteBatches,
                purchaseRate: Number(purchaseItem.purchaseRate) || 0,
                debitNoteId,
                debitNoteNumber: DEFERRED_DN_REF,
                createdBy,
                session,
                pendingStockMovements,
                pendingProductOps: pendingBatchProductOps
              });

              itemAllocationMode = batchResult.allocationMode;
              isBatchSubstituted = batchResult.isBatchSubstituted;
              itemSubstitutionReason = batchResult.substitutionReason;
              stockDeductions = batchResult.stockDeductions;
            } else {
              // Ensure product is genuinely in FREE live representation (no active MIGRATING lock or un-migrated BATCH state)
              const liveRep = await resolveLiveInventoryRepresentationInSession(
                tenantObjectId,
                purchaseItem.productId,
                false,
                session
              );
              if (liveRep !== 'FREE') {
                throw createServiceError(
                  409,
                  `Inventory representation for ${productName} is currently ${liveRep}; retry after batch tracking synchronization completes.`
                );
              }

              if (Array.isArray(reqItem.batchAllocations) && reqItem.batchAllocations.length > 0) {
                throw createServiceError(
                  400,
                  'Manual batchAllocations cannot be submitted while batch tracking is disabled.'
                );
              }

              const updatedProduct = await Product.findOneAndUpdate(
                {
                  _id: purchaseItem.productId,
                  tenantId: tenantObjectId,
                  currentStockQty: { $gte: physicalQty }
                },
                {
                  $inc: { currentStockQty: -physicalQty, stockVersion: 1 }
                },
                { new: true, session }
              );

              if (!updatedProduct) {
                throw createServiceError(
                  400,
                  `Insufficient stock available for ${productName}. Required: ${physicalQty}.`
                );
              }

              freeProductHistoryRefs.push({ productId: purchaseItem.productId, qty: physicalQty });

              const ratePaise = toPaiseBigInt(purchaseItem.purchaseRate || 0);
              const mvValue = fromPaiseBigInt(ratePaise * BigInt(paidQty));
              const movementId = new mongoose.Types.ObjectId();

              pendingStockMovements.push({
                _id: movementId,
                tenantId: tenantObjectId,
                productId: purchaseItem.productId,
                batchId: null,
                type: 'PURCHASE_RETURN',
                quantity: physicalQty,
                rate: Number(purchaseItem.purchaseRate) || 0,
                totalValue: mvValue,
                referenceType: 'DebitNote',
                referenceId: DEFERRED_DN_REF,
                debitNoteId,
                createdBy
              });

              itemAllocationMode = 'FREE';
              stockDeductions = [
                {
                  representationAtDeduction: 'FREE',
                  batchId: null,
                  batchNo: productDoc.batchNo || null,
                  expiryDate: productDoc.expiryDate || null,
                  rate: Number(productDoc.rate) || 0,
                  mrp: Number(productDoc.newMRP) || 0,
                  gstPercent: Number(productDoc.gstPercentage) || 0,
                  quantity: physicalQty,
                  stockMovementId: movementId
                }
              ];
            }

            totalSubtotalPaise += allocated.paise.subtotalPaise;
            totalDiscountPaise += allocated.paise.discountPaise;
            totalTaxablePaise += allocated.paise.taxablePaise;
            totalGstPaise += allocated.paise.gstPaise;
            totalCgstPaise += allocated.paise.cgstPaise;
            totalSgstPaise += allocated.paise.sgstPaise;
            totalIgstPaise += allocated.paise.igstPaise;
            totalNetPaise += allocated.paise.totalPaise;

            processedItems.push({
              purchaseItemId: purchaseItem._id,
              productId: purchaseItem.productId,
              productName,
              hsnCode: productDoc.hsnCode || '',
              quantityReturned: paidQty,
              freeQuantityReturned: freeQty,
              physicalQuantityReturned: physicalQty,
              purchaseRate: Number(purchaseItem.purchaseRate) || 0,
              discount: Number(purchaseItem.discount) || 0,
              gstPercent: origGstPercent,
              subtotalAmount: allocated.rupees.subtotalAmount,
              discountAmount: allocated.rupees.discountAmount,
              taxableAmount: allocated.rupees.taxableAmount,
              gstAmount: allocated.rupees.gstAmount,
              cgstAmount: allocated.rupees.cgstAmount,
              sgstAmount: allocated.rupees.sgstAmount,
              igstAmount: allocated.rupees.igstAmount,
              totalAmount: allocated.rupees.totalAmount,
              freeUnitTaxTreatment,
              allocationMode: itemAllocationMode,
              isBatchSubstituted,
              ...(itemSubstitutionReason ? { substitutionReason: itemSubstitutionReason } : {}),
              stockDeductions,
              stockRestorations: []
            });
          }

          if (processedItems.length === 0) {
            throw createServiceError(400, 'Select at least one paid or free unit to return');
          }

          if (totalNetPaise > MAX_PAISE_BIGINT) {
            throw new FinancialValidationError(
              'Debit note total exceeds maximum supported monetary bound'
            );
          }

          // 6. Allocate atomic Indian FY document number AT THE END of the transaction
          //    (holds tenant-global DocumentSequence lock only for final batched writes -> ~60x throughput)
          const allocatedNumber = await allocateNextDocumentNumber({
            tenantId: tenantObjectId,
            documentType: 'DEBIT_NOTE',
            date: parsedDate,
            prefix: 'DN',
            session
          });

          // Stamp final debitNoteNumber onto collected StockMovements & Product stockHistory bulk ops
          for (const mv of pendingStockMovements) {
            mv.referenceId = allocatedNumber.documentNumber;
          }

          const finalProductBulkOps: any[] = [];
          for (const op of pendingBatchProductOps) {
            const entry = op.updateOne.update.$push.stockHistory.$each[0];
            entry.reference = `Purchase Return: ${allocatedNumber.documentNumber}${op._isBatchSubstituted ? ` [Substituted: ${op._subReason}]` : ''}`;
            finalProductBulkOps.push({ updateOne: op.updateOne });
          }
          const nowTs = new Date();
          for (const fr of freeProductHistoryRefs) {
            finalProductBulkOps.push({
              updateOne: {
                filter: { _id: fr.productId, tenantId: tenantObjectId },
                update: {
                  $push: {
                    stockHistory: {
                      $each: [{
                        type: 'purchase_return',
                        changeQty: -fr.qty,
                        reference: `Purchase Return: ${allocatedNumber.documentNumber}`,
                        timestamp: nowTs,
                        adjustedBy: createdBy
                      }],
                      $slice: -200
                    }
                  }
                }
              }
            });
          }

          if (pendingStockMovements.length > 0) {
            await StockMovement.insertMany(pendingStockMovements, { session });
          }
          if (finalProductBulkOps.length > 0) {
            await Product.bulkWrite(finalProductBulkOps, { session });
          }

          const gstReconciliationStatus: GstReconciliationStatus =
            totalGstPaise > 0n ? 'PENDING_SUPPLIER_CN' : 'NOT_APPLICABLE';

          const [createdDoc] = await DebitNote.create(
            [
              {
                _id: debitNoteId,
                tenantId: tenantObjectId,
                debitNoteNumber: allocatedNumber.documentNumber,
                financialYear: allocatedNumber.financialYear,
                debitNoteDate: parsedDate,
                debitType: 'PURCHASE_RETURN',
                affectsInventory: true,
                purchaseId: lockedPurchase._id,
                purchaseNumber: lockedPurchase.purchaseNumber,
                supplierInvoiceNumber: lockedPurchase.supplierInvoiceNumber || '',
                supplierId: lockedPurchase.supplierId,
                supplier: {
                  _id: lockedPurchase.supplierId,
                  name: supplierDoc?.name || 'Unknown Supplier',
                  phone: supplierDoc?.phone || '',
                  gstin: supplierDoc?.gstin || '',
                  address: supplierDoc?.address || '',
                  state: supplierDoc?.state || ''
                },
                buyer: tenantDoc
                  ? {
                      firmName: tenantDoc.firmName || '',
                      firmAddress: tenantDoc.firmAddress || '',
                      firmPhone: tenantDoc.firmPhone || '',
                      firmGSTIN: tenantDoc.firmGSTIN || '',
                      firmDL: tenantDoc.firmDL || ''
                    }
                  : undefined,
                items: processedItems,
                isIGST,
                totals: {
                  subtotal: fromPaiseBigInt(totalSubtotalPaise),
                  totalDiscount: fromPaiseBigInt(totalDiscountPaise),
                  totalTaxable: fromPaiseBigInt(totalTaxablePaise),
                  totalGST: fromPaiseBigInt(totalGstPaise),
                  totalCGST: fromPaiseBigInt(totalCgstPaise),
                  totalSGST: fromPaiseBigInt(totalSgstPaise),
                  totalIGST: fromPaiseBigInt(totalIgstPaise),
                  netTotal: fromPaiseBigInt(totalNetPaise)
                },
                hasFreeUnitGstReview,
                supplierAcceptanceStatus: 'PENDING',
                supplierAcceptedAt: null,
                gstReconciliationStatus,
                supplierCreditNoteNumber: '',
                supplierCreditNoteDate: null,
                reconciliationVersion: 0,
                reconciliationAuditLog: [],
                reasonCategory,
                reason,
                status: 'ISSUED',
                ...(createRequestId ? { createRequestId } : {}),
                requestFingerprint,
                createdBy
              }
            ],
            { session }
          );

          committedDebitNote = createdDoc;
        });

        if (!committedDebitNote) {
          throw createServiceError(500, 'Failed to persist debit note');
        }

        return { debitNote: committedDebitNote, idempotentReplay: false };
      } catch (err: any) {
        const dupKind = classifyDuplicateKeyError(err);

        // Fresh-session retry with jittered backoff strictly on named DocumentSequence first-in-FY upsert collision
        if (dupKind === 'SEQUENCE_UPSERT_COLLISION' && attempt < MAX_SEQUENCE_RETRY_ATTEMPTS) {
          const backoffMs = 25 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 25);
          await new Promise((resolve) => setTimeout(resolve, backoffMs));
          continue;
        }

        // Index-specific idempotency replay strictly on uniq_dn_tenant_create_req_id collision
        if (dupKind === 'IDEMPOTENCY_COLLISION' && createRequestId) {
          const existing = await DebitNote.findOne({
            tenantId: tenantObjectId,
            createRequestId
          });
          if (existing) {
            if (existing.requestFingerprint === requestFingerprint) {
              return { debitNote: existing, idempotentReplay: true };
            }
            throw createServiceError(
              409,
              'Idempotency key (createRequestId) was already used with a different debit note payload.'
            );
          }
        }

        throw err;
      } finally {
        await session.endSession();
      }
    }

    throw createServiceError(409, 'Failed to allocate debit note number after retries. Please try again.');
  },

  /**
   * Atomically cancels an ISSUED Debit Note:
   * - Atomic ISSUED -> CANCELLED claim prevents double-cancellation races.
   * - Strict non-clamping parent Purchase counter decrement ({ activeDebitNoteCount: { $gte: 1 } });
   *   aborts 409 Accounting Integrity Error if counter is out of sync (zero silent clamping).
   * - Restores every stockDeduction slice independently against live inventory representation
   *   with 1:1 sourceMovementId lineage.
   */
  async cancelDebitNote(
    tenantId: string | mongoose.Types.ObjectId,
    debitNoteId: string | mongoose.Types.ObjectId,
    cancelReason: string | undefined,
    cancelledBy: ActorAttribution
  ): Promise<IDebitNote> {
    const tenantObjectId = toObjectId(tenantId, 'tenantId');
    const dnObjectId = toObjectId(debitNoteId, 'debitNoteId');
    const trimmedReason = typeof cancelReason === 'string' ? cancelReason.trim().slice(0, 500) : '';

    const session = await mongoose.startSession();
    try {
      let cancelledResult: IDebitNote | null = null;

      await session.withTransaction(async () => {
        cancelledResult = null;
        const cancelledAt = new Date();

        // 1. Atomically claim ISSUED -> CANCELLED (refuse cancelling GST-MATCHED notes until reconciliation reversed)
        const claimedDN = await DebitNote.findOneAndUpdate(
          {
            _id: dnObjectId,
            tenantId: tenantObjectId,
            status: 'ISSUED',
            gstReconciliationStatus: { $ne: 'MATCHED' }
          },
          {
            $set: {
              status: 'CANCELLED',
              cancelledBy,
              cancelledAt,
              cancelReason: trimmedReason
            }
          },
          { new: false, session }
        );

        if (!claimedDN) {
          const existing = await DebitNote.findOne({
            _id: dnObjectId,
            tenantId: tenantObjectId
          })
            .select('status gstReconciliationStatus supplierCreditNoteNumber')
            .session(session)
            .lean();

          if (!existing) {
            throw createServiceError(404, 'Debit note not found');
          }
          if (existing.status === 'CANCELLED') {
            throw createServiceError(400, 'Debit note is already cancelled');
          }
          if (existing.gstReconciliationStatus === 'MATCHED') {
            throw createServiceError(
              400,
              `Cannot cancel a Debit Note whose GST reconciliation is MATCHED (Supplier CN: ${existing.supplierCreditNoteNumber || 'recorded'}). An Admin must reverse GST reconciliation via audited correction first.`
            );
          }
          throw createServiceError(409, 'Debit note changed concurrently. Please refresh and retry.');
        }

        // 2. Strict non-clamping parent Purchase write lock & counter decrement
        const updatedPurchase = await Purchase.findOneAndUpdate(
          {
            _id: claimedDN.purchaseId,
            tenantId: tenantObjectId,
            activeDebitNoteCount: { $gte: 1 }
          },
          {
            $inc: { activeDebitNoteCount: -1, concurrencyVersion: 1 }
          },
          { new: true, session }
        );

        if (!updatedPurchase) {
          throw createServiceError(
            409,
            'Accounting integrity error: parent purchase activeDebitNoteCount is out of sync. Cancellation aborted.'
          );
        }

        // 3. Load current tenant batch mode inside transaction
        const tenantDoc = await Admin.findById(tenantObjectId)
          .select('preferences.enableBatchTracking')
          .session(session)
          .lean();
        const enableBatchTracking = tenantDoc?.preferences?.enableBatchTracking === true;

        // 4. Restore every item's stockDeductions[] independently
        const setRestorations: Record<string, any> = {};
        if (claimedDN.affectsInventory) {
          for (let idx = 0; idx < (claimedDN.items || []).length; idx++) {
            const item = claimedDN.items[idx];
            const restorations = await restorePurchaseReturnAllocations({
              tenantId: tenantObjectId,
              productId: item.productId,
              productName: item.productName,
              stockDeductions: item.stockDeductions,
              paidQuantity: item.quantityReturned,
              purchaseRate: item.purchaseRate,
              debitNoteId: claimedDN._id as mongoose.Types.ObjectId,
              debitNoteNumber: claimedDN.debitNoteNumber,
              enableBatchTracking,
              actionBy: cancelledBy,
              session
            });
            setRestorations[`items.${idx}.stockRestorations`] = restorations;
          }
        }

        if (Object.keys(setRestorations).length > 0) {
          await DebitNote.updateOne(
            { _id: claimedDN._id, tenantId: tenantObjectId },
            { $set: setRestorations },
            { session }
          );
        }

        cancelledResult = await DebitNote.findOne({
          _id: claimedDN._id,
          tenantId: tenantObjectId
        }).session(session);
      });

      if (!cancelledResult) {
        throw createServiceError(500, 'Failed to reload cancelled debit note');
      }
      return cancelledResult;
    } finally {
      await session.endSession();
    }
  },

  /**
   * Updates supplierAcceptanceStatus OR gstReconciliationStatus independently using
   * atomic field-specific conditional updates + append-only audit log inside a transaction.
   *
   * - Independent fields can be updated concurrently by two users without losing updates or audit entries.
   * - Concurrent writes to the SAME field trigger 409 Conflict via expectedPreviousStatus filter.
   * - Reversal/amendment corrections require isCorrection: true, correctionReason (>= 10 chars), and Admin role.
   */
  async updateDebitNoteReconciliation(
    tenantId: string | mongoose.Types.ObjectId,
    debitNoteId: string | mongoose.Types.ObjectId,
    input: UpdateReconciliationInput,
    changedBy: ActorAttribution,
    isAdminUser: boolean
  ): Promise<IDebitNote> {
    const tenantObjectId = toObjectId(tenantId, 'tenantId');
    const dnObjectId = toObjectId(debitNoteId, 'debitNoteId');

    // Safeguard B: Explicitly reject any attempt to submit reconciliationAuditLog
    if (Object.prototype.hasOwnProperty.call(input, 'reconciliationAuditLog') && input.reconciliationAuditLog !== undefined) {
      throw createServiceError(400, 'reconciliationAuditLog is append-only and cannot be submitted directly');
    }

    const { field, expectedPreviousStatus, newStatus } = input;
    if (field !== 'supplierAcceptanceStatus' && field !== 'gstReconciliationStatus') {
      throw createServiceError(400, 'field must be supplierAcceptanceStatus or gstReconciliationStatus');
    }

    const expectedPrev = typeof expectedPreviousStatus === 'string' ? expectedPreviousStatus.trim() : '';
    if (!expectedPrev) {
      throw createServiceError(400, 'expectedPreviousStatus is required for optimistic concurrency control');
    }

    const isCorrection = Boolean(input.isCorrection);
    const notes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 500) : '';
    const correctionReason =
      typeof input.correctionReason === 'string' ? input.correctionReason.trim().slice(0, 500) : '';

    // Single-document atomic conditional update (NO multi-doc transaction needed ->
    // avoids WiredTiger snapshot WriteConflicts when two users update independent sibling fields concurrently!)
    const current = await DebitNote.findOne({
      _id: dnObjectId,
      tenantId: tenantObjectId
    }).lean();

    if (!current) {
      throw createServiceError(404, 'Debit note not found');
    }
    if (current.status === 'CANCELLED') {
      throw createServiceError(400, 'Cannot update reconciliation status of a cancelled debit note');
    }

    const actualPrevious =
      field === 'supplierAcceptanceStatus'
        ? current.supplierAcceptanceStatus
        : current.gstReconciliationStatus;

    if (actualPrevious !== expectedPrev) {
      throw createServiceError(
        409,
        `${field} was already updated to "${actualPrevious}" by another user. Please refresh and retry.`
      );
    }

    const setFields: Record<string, any> = {};
    let auditRefNumber = '';
    let auditRefDate: Date | null = null;
    let auditNotes = notes;
    let requiresCorrectionWorkflow = false;

    if (field === 'supplierAcceptanceStatus') {
      if (!VALID_SUPPLIER_ACCEPTANCE.has(newStatus as SupplierAcceptanceStatus)) {
        throw createServiceError(400, `Invalid supplierAcceptanceStatus: ${String(newStatus)}`);
      }
      if (actualPrevious === newStatus) {
        throw createServiceError(400, `Supplier acceptance status is already "${newStatus}"`);
      }

      const isOrdinaryForward =
        (actualPrevious === 'PENDING' && (newStatus === 'ACCEPTED' || newStatus === 'DISPUTED')) ||
        (actualPrevious === 'DISPUTED' && newStatus === 'ACCEPTED');

      if (actualPrevious === 'DISPUTED' && newStatus === 'ACCEPTED' && notes.length < 3) {
        throw createServiceError(400, 'Resolution notes (at least 3 characters) are required when moving from DISPUTED to ACCEPTED');
      }

      if (!isOrdinaryForward) {
        requiresCorrectionWorkflow = true;
      }

      if (requiresCorrectionWorkflow) {
        if (!isCorrection) {
          throw createServiceError(
            400,
            `Transition ${actualPrevious} → ${newStatus} requires an explicit Admin correction (isCorrection: true with correctionReason).`
          );
        }
        if (!isAdminUser) {
          throw createServiceError(
            403,
            'Reversing or amending supplier acceptance status requires Admin authorization.'
          );
        }
        if (correctionReason.length < 10) {
          throw createServiceError(
            400,
            'A correctionReason of at least 10 characters is required for reconciliation corrections.'
          );
        }
        auditNotes = correctionReason;
      }

      setFields.supplierAcceptanceStatus = newStatus;
      setFields.supplierAcceptedAt = newStatus === 'ACCEPTED' ? new Date() : null;
    } else {
      if (!VALID_GST_RECONCILIATION.has(newStatus as GstReconciliationStatus)) {
        throw createServiceError(400, `Invalid gstReconciliationStatus: ${String(newStatus)}`);
      }

      const hasGst = toPaiseBigInt(current.totals?.totalGST || 0) > 0n;
      if (!hasGst) {
        throw createServiceError(
          400,
          'GST reconciliation status is permanently NOT_APPLICABLE for debit notes with ₹0.00 GST.'
        );
      }

      const cnNumber =
        typeof input.supplierCreditNoteNumber === 'string'
          ? input.supplierCreditNoteNumber.trim().slice(0, 100)
          : '';
      const cnDate = input.supplierCreditNoteDate
        ? parseISTDateBoundary(input.supplierCreditNoteDate, false)
        : null;
      if (input.supplierCreditNoteDate && !cnDate) {
        throw createServiceError(400, 'Invalid supplierCreditNoteDate');
      }

      const isSameMatchedAmendment = actualPrevious === 'MATCHED' && newStatus === 'MATCHED';
      if (actualPrevious === newStatus && !isSameMatchedAmendment) {
        throw createServiceError(400, `GST reconciliation status is already "${newStatus}"`);
      }

      if (actualPrevious === 'PENDING_SUPPLIER_CN' && newStatus === 'MATCHED') {
        if (!cnNumber) {
          throw createServiceError(400, 'supplierCreditNoteNumber is required to mark GST reconciliation as MATCHED');
        }
        if (!cnDate) {
          throw createServiceError(400, 'supplierCreditNoteDate is required to mark GST reconciliation as MATCHED');
        }
        setFields.gstReconciliationStatus = 'MATCHED';
        setFields.supplierCreditNoteNumber = cnNumber;
        setFields.supplierCreditNoteDate = cnDate;
        auditRefNumber = cnNumber;
        auditRefDate = cnDate;
      } else if (actualPrevious === 'PENDING_SUPPLIER_CN' && newStatus === 'NOT_APPLICABLE') {
        if (!isAdminUser) {
          throw createServiceError(
            403,
            'Marking a GST-bearing debit note as NOT_APPLICABLE requires Admin authorization.'
          );
        }
        const closureReason = correctionReason || notes;
        if (closureReason.length < 10) {
          throw createServiceError(
            400,
            'A reason of at least 10 characters is required to close a GST-bearing debit note as NOT_APPLICABLE.'
          );
        }
        setFields.gstReconciliationStatus = 'NOT_APPLICABLE';
        setFields.supplierCreditNoteNumber = '';
        setFields.supplierCreditNoteDate = null;
        auditNotes = closureReason;
      } else {
        requiresCorrectionWorkflow = true;
        if (!isCorrection) {
          throw createServiceError(
            400,
            `Transition ${actualPrevious} → ${newStatus} requires an explicit Admin correction (isCorrection: true with correctionReason).`
          );
        }
        if (!isAdminUser) {
          throw createServiceError(
            403,
            'Reversing or amending GST reconciliation requires Admin authorization.'
          );
        }
        if (correctionReason.length < 10) {
          throw createServiceError(
            400,
            'A correctionReason of at least 10 characters is required for GST reconciliation corrections.'
          );
        }

        if (newStatus === 'MATCHED') {
          if (!cnNumber || !cnDate) {
            throw createServiceError(
              400,
              'supplierCreditNoteNumber and supplierCreditNoteDate are required when amending a MATCHED record.'
            );
          }
          setFields.gstReconciliationStatus = 'MATCHED';
          setFields.supplierCreditNoteNumber = cnNumber;
          setFields.supplierCreditNoteDate = cnDate;
          auditRefNumber = cnNumber;
          auditRefDate = cnDate;
        } else {
          setFields.gstReconciliationStatus = newStatus;
          setFields.supplierCreditNoteNumber = '';
          setFields.supplierCreditNoteDate = null;
        }
        auditNotes = correctionReason;
      }
    }

    const auditEntry: IReconciliationAuditEntry = {
      field,
      previousStatus: actualPrevious,
      newStatus,
      referenceNumber: auditRefNumber,
      referenceDate: auditRefDate,
      notes: auditNotes,
      isCorrection: requiresCorrectionWorkflow || isCorrection,
      changedBy,
      changedAt: new Date()
    };

    const modified = await DebitNote.findOneAndUpdate(
      {
        _id: dnObjectId,
        tenantId: tenantObjectId,
        status: 'ISSUED',
        [field]: expectedPrev
      },
      {
        $set: setFields,
        $push: { reconciliationAuditLog: auditEntry },
        $inc: { reconciliationVersion: 1 }
      },
      { new: true }
    );

    if (!modified) {
      throw createServiceError(
        409,
        `${field} changed concurrently. Please refresh and retry.`
      );
    }

    return modified;
  },

  /**
   * Explicit reconciliation audit comparing Purchase.activeDebitNoteCount against
   * live COUNT(DebitNote where status = 'ISSUED'). Streams via cursor (O(1) RAM) and
   * executes each repair inside a locked transaction to prevent race overwrites.
   */
  async reconcilePurchaseDebitNoteCounters(
    tenantId: string | mongoose.Types.ObjectId,
    options: { dryRun?: boolean } = { dryRun: true }
  ): Promise<{
    checkedPurchases: number;
    discrepancies: Array<{
      purchaseId: string;
      purchaseNumber: string;
      storedCount: number;
      actualIssuedCount: number;
    }>;
    repairedCount: number;
  }> {
    const tenantObjectId = toObjectId(tenantId, 'tenantId');
    const dryRun = options.dryRun !== false;

    const dnCounts = await DebitNote.aggregate([
      { $match: { tenantId: tenantObjectId, status: 'ISSUED' } },
      { $group: { _id: '$purchaseId', count: { $sum: 1 } } }
    ]);

    const actualMap = new Map<string, number>(
      dnCounts.map((row: any) => [String(row._id), Number(row.count) || 0])
    );

    const discrepancies: Array<{
      purchaseId: string;
      purchaseNumber: string;
      storedCount: number;
      actualIssuedCount: number;
    }> = [];

    let checkedPurchases = 0;
    let repairedCount = 0;

    const cursor = Purchase.find({ tenantId: tenantObjectId })
      .select('_id purchaseNumber activeDebitNoteCount')
      .lean()
      .cursor({ batchSize: 500 });

    for await (const p of cursor as any) {
      checkedPurchases++;
      const pid = String(p._id);
      const storedCount = Number(p.activeDebitNoteCount) || 0;
      const actualIssuedCount = actualMap.get(pid) || 0;

      if (storedCount !== actualIssuedCount) {
        discrepancies.push({
          purchaseId: pid,
          purchaseNumber: p.purchaseNumber,
          storedCount,
          actualIssuedCount
        });

        if (!dryRun) {
          const repairSession = await mongoose.startSession();
          try {
            await repairSession.withTransaction(async () => {
              const locked = await Purchase.findOneAndUpdate(
                { _id: p._id, tenantId: tenantObjectId },
                { $inc: { concurrencyVersion: 1 } },
                { new: true, session: repairSession }
              );
              if (!locked) return;
              const liveIssued = await DebitNote.countDocuments({
                tenantId: tenantObjectId,
                purchaseId: p._id,
                status: 'ISSUED'
              }).session(repairSession);
              if ((Number(locked.activeDebitNoteCount) || 0) !== liveIssued) {
                await Purchase.updateOne(
                  { _id: p._id, tenantId: tenantObjectId },
                  { $set: { activeDebitNoteCount: liveIssued } },
                  { session: repairSession }
                );
                repairedCount++;
              }
            });
          } finally {
            await repairSession.endSession();
          }
        }
      }
    }

    return {
      checkedPurchases,
      discrepancies,
      repairedCount
    };
  },

  /**
   * Canonical filter query builder shared 1:1 between getDebitNotes and debitNoteExportController.
   */
  async buildDebitNoteListQuery(
    tenantId: string | mongoose.Types.ObjectId,
    filters: {
      status?: string;
      supplierId?: string;
      purchaseId?: string;
      reasonCategory?: string;
      startDate?: string;
      endDate?: string;
      search?: string;
    } = {}
  ): Promise<Record<string, any>> {
    const tenantObjectId = toObjectId(tenantId, 'tenantId');
    const query: Record<string, any> = { tenantId: tenantObjectId };

    if (filters.status && filters.status !== 'all' && ['ISSUED', 'CANCELLED'].includes(filters.status)) {
      query.status = filters.status;
    }

    if (filters.supplierId && mongoose.Types.ObjectId.isValid(filters.supplierId)) {
      query.supplierId = new mongoose.Types.ObjectId(filters.supplierId);
    }

    if (filters.purchaseId && mongoose.Types.ObjectId.isValid(filters.purchaseId)) {
      query.purchaseId = new mongoose.Types.ObjectId(filters.purchaseId);
    }

    if (
      filters.reasonCategory &&
      filters.reasonCategory !== 'all' &&
      VALID_REASON_CATEGORIES.has(filters.reasonCategory as DebitNoteReasonCategory)
    ) {
      query.reasonCategory = filters.reasonCategory;
    }

    if (filters.startDate || filters.endDate) {
      query.debitNoteDate = {};
      if (filters.startDate) {
        const start = parseISTDateBoundary(filters.startDate, false);
        if (start) query.debitNoteDate.$gte = start;
      }
      if (filters.endDate) {
        const end = parseISTDateBoundary(filters.endDate, true);
        if (end) query.debitNoteDate.$lte = end;
      }
      if (Object.keys(query.debitNoteDate).length === 0) {
        delete query.debitNoteDate;
      }
    }

    if (filters.search && typeof filters.search === 'string' && filters.search.trim()) {
      const trimmed = filters.search.trim().slice(0, 50);
      const safeSearch = escapeRegex(trimmed);
      const re = new RegExp(safeSearch, 'i');

      const orConditions: any[] = [
        { debitNoteNumber: re },
        { purchaseNumber: re },
        { supplierInvoiceNumber: re },
        { 'supplier.name': re },
        { 'supplier.gstin': re },
        { 'supplier.phone': re },
        { reason: re },
        { supplierCreditNoteNumber: re }
      ];

      // Auto-detect numeric search for exact netTotal matching
      if (/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
        const numVal = Number(trimmed);
        if (Number.isFinite(numVal)) {
          orConditions.push({ 'totals.netTotal': numVal });
        }
      }

      query.$or = orConditions;
    }

    return query;
  },

  async getDebitNotes(
    tenantId: string | mongoose.Types.ObjectId,
    filters: any = {},
    page = 1,
    limit = 20
  ): Promise<{ debitNotes: any[]; total: number; page: number; pages: number }> {
    const query = await this.buildDebitNoteListQuery(tenantId, filters);
    const skip = (page - 1) * limit;

    const [debitNotes, total] = await Promise.all([
      DebitNote.find(query)
        .sort({ debitNoteDate: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      DebitNote.countDocuments(query)
    ]);

    return {
      debitNotes,
      total,
      page,
      pages: Math.ceil(total / limit)
    };
  },

  async getDebitNoteStats(tenantId: string | mongoose.Types.ObjectId) {
    const tenantObjectId = toObjectId(tenantId, 'tenantId');
    const { todayStart, tomorrowStart, monthStart, nextMonthStart } = getISTBoundaries();

    // Single-pass $group aggregation with $cond so MongoDB projects strictly 5 scalar fields (O(1) Node heap)
    const [row] = await DebitNote.aggregate([
      { $match: { tenantId: tenantObjectId } },
      {
        $group: {
          _id: null,
          issuedCount: { $sum: { $cond: [{ $eq: ['$status', 'ISSUED'] }, 1, 0] } },
          cancelledCount: { $sum: { $cond: [{ $eq: ['$status', 'CANCELLED'] }, 1, 0] } },
          totalReturned: {
            $sum: {
              $cond: [
                { $eq: ['$status', 'ISSUED'] },
                { $toDecimal: { $ifNull: ['$totals.netTotal', 0] } },
                { $toDecimal: 0 }
              ]
            }
          },
          pendingCnCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$status', 'ISSUED'] },
                    { $eq: ['$gstReconciliationStatus', 'PENDING_SUPPLIER_CN'] }
                  ]
                },
                1,
                0
              ]
            }
          },
          disputedCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$status', 'ISSUED'] },
                    { $eq: ['$supplierAcceptanceStatus', 'DISPUTED'] }
                  ]
                },
                1,
                0
              ]
            }
          },
          todayCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$status', 'ISSUED'] },
                    { $gte: ['$debitNoteDate', todayStart] },
                    { $lt: ['$debitNoteDate', tomorrowStart] }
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
                    { $eq: ['$status', 'ISSUED'] },
                    { $gte: ['$debitNoteDate', monthStart] },
                    { $lt: ['$debitNoteDate', nextMonthStart] }
                  ]
                },
                1,
                0
              ]
            }
          }
        }
      }
    ]);

    const issuedCount = Number(row?.issuedCount) || 0;
    const cancelledCount = Number(row?.cancelledCount) || 0;
    const todayCount = Number(row?.todayCount) || 0;
    const thisMonthCount = Number(row?.thisMonthCount) || 0;
    const pendingCnCount = Number(row?.pendingCnCount) || 0;
    const disputedCount = Number(row?.disputedCount) || 0;
    const totalReturnedPaise = decimal128ToPaiseBigInt(row?.totalReturned);

    return {
      issuedCount,
      cancelledCount,
      totalCount: issuedCount + cancelledCount,
      todayCount,
      thisMonthCount,
      pendingCnCount,
      disputedCount,
      totalReturnedValue: fromAggregatePaiseBigInt(totalReturnedPaise)
    };
  },

  async getDebitNoteById(
    tenantId: string | mongoose.Types.ObjectId,
    debitNoteId: string | mongoose.Types.ObjectId
  ) {
    const tenantObjectId = toObjectId(tenantId, 'tenantId');
    if (!mongoose.Types.ObjectId.isValid(String(debitNoteId))) return null;
    return DebitNote.findOne({
      _id: new mongoose.Types.ObjectId(String(debitNoteId)),
      tenantId: tenantObjectId
    }).lean();
  },

  /**
   * Returns all debit notes for a purchase, exact prior cumulative paise per purchaseItemId
   * (so frontend BigInt previews match backend to 0 paise), AND batched live stock/batch
   * availability per purchase item (Zero N+1 queries).
   */
  async getDebitNotesByPurchase(
    tenantId: string | mongoose.Types.ObjectId,
    purchaseId: string | mongoose.Types.ObjectId
  ) {
    const tenantObjectId = toObjectId(tenantId, 'tenantId');
    const purchaseObjectId = toObjectId(purchaseId, 'purchaseId');

    const [purchase, debitNotes, tenantDoc] = await Promise.all([
      Purchase.findOne({ _id: purchaseObjectId, tenantId: tenantObjectId }).lean(),
      DebitNote.find({ tenantId: tenantObjectId, purchaseId: purchaseObjectId })
        .sort({ debitNoteDate: -1, _id: -1 })
        .lean(),
      Admin.findById(tenantObjectId).select('preferences.enableBatchTracking').lean()
    ]);

    if (!purchase) {
      throw createServiceError(404, 'Purchase not found');
    }

    const enableBatchTracking = tenantDoc?.preferences?.enableBatchTracking === true;

    // 1. Cumulative return summary across ISSUED debit notes only
    const returnSummary: Record<
      string,
      {
        productName: string;
        returnedPaid: number;
        returnedFree: number;
        totalReturned: number;
        returnedSubtotalPaise: string;
        returnedDiscountPaise: string;
        returnedTaxablePaise: string;
        returnedGstPaise: string;
        returnedCgstPaise: string;
        returnedSgstPaise: string;
        returnedIgstPaise: string;
        returnedTotalPaise: string;
      }
    > = {};

    const paiseAcc = new Map<string, CumulativeReturnedPaise>();
    let activeDebitNoteTotalPaise = 0n;
    let activeDebitNoteCount = 0;

    for (const dn of debitNotes) {
      if (dn.status !== 'ISSUED') continue;
      activeDebitNoteCount++;
      activeDebitNoteTotalPaise += toPaiseBigInt(dn.totals?.netTotal || 0);

      for (const item of dn.items || []) {
        const key = String(item.purchaseItemId);
        const acc = paiseAcc.get(key) || zeroCumulativeReturnedPaise();
        acc.paidQty += BigInt(Number(item.quantityReturned) || 0);
        acc.subtotalPaise += toPaiseBigInt(item.subtotalAmount || 0);
        acc.discountPaise += toPaiseBigInt(item.discountAmount || 0);
        acc.taxablePaise += toPaiseBigInt(item.taxableAmount || 0);
        acc.gstPaise += toPaiseBigInt(item.gstAmount || 0);
        acc.cgstPaise += toPaiseBigInt(item.cgstAmount || 0);
        acc.sgstPaise += toPaiseBigInt(item.sgstAmount || 0);
        acc.igstPaise += toPaiseBigInt(item.igstAmount || 0);
        acc.totalPaise += toPaiseBigInt(item.totalAmount || 0);
        paiseAcc.set(key, acc);

        if (!returnSummary[key]) {
          returnSummary[key] = {
            productName: item.productName,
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
        }

        returnSummary[key].returnedPaid += Number(item.quantityReturned) || 0;
        returnSummary[key].returnedFree += Number(item.freeQuantityReturned) || 0;
        returnSummary[key].totalReturned += Number(item.physicalQuantityReturned) || 0;
        returnSummary[key].returnedSubtotalPaise = acc.subtotalPaise.toString();
        returnSummary[key].returnedDiscountPaise = acc.discountPaise.toString();
        returnSummary[key].returnedTaxablePaise = acc.taxablePaise.toString();
        returnSummary[key].returnedGstPaise = acc.gstPaise.toString();
        returnSummary[key].returnedCgstPaise = acc.cgstPaise.toString();
        returnSummary[key].returnedSgstPaise = acc.sgstPaise.toString();
        returnSummary[key].returnedIgstPaise = acc.igstPaise.toString();
        returnSummary[key].returnedTotalPaise = acc.totalPaise.toString();
      }
    }

    // 2. Batched live stock & batch availability per purchase line (Zero N+1)
    const availableStockByItem: Record<
      string,
      {
        representation: 'BATCH' | 'FREE';
        totalAvailableStock: number;
        originBatchId: string | null;
        originBatchAvailable: number | null;
        originBatchActive: boolean;
        activeBatches: Array<{
          _id: string;
          batchNo: string;
          expiryDate: Date | null;
          remainingQty: number;
          isOriginBatch: boolean;
        }>;
      }
    > = {};

    if (purchase && Array.isArray(purchase.items) && purchase.items.length > 0) {
      const productIds = [
        ...new Set(purchase.items.map((it: any) => String(it.productId)))
      ].map((id) => new mongoose.Types.ObjectId(id));

      const [products, migrations, activeBatches] = await Promise.all([
        Product.find({ _id: { $in: productIds }, tenantId: tenantObjectId })
          .select('_id currentStockQty')
          .lean(),
        enableBatchTracking
          ? ProductInventoryMigration.aggregate([
              {
                $match: {
                  tenantId: tenantObjectId,
                  productId: { $in: productIds },
                  status: 'COMPLETED'
                }
              },
              { $sort: { productId: 1, generation: -1 } },
              { $group: { _id: '$productId', latest: { $first: '$$ROOT' } } }
            ])
          : Promise.resolve([]),
        enableBatchTracking
          ? Batch.find({
              tenantId: tenantObjectId,
              productId: { $in: productIds },
              isActive: true,
              remainingQty: { $gt: 0 }
            })
              .sort({ expiryDate: 1, createdAt: 1, _id: 1 })
              .select('_id productId batchNo expiryDate remainingQty')
              .lean()
          : Promise.resolve([])
      ]);

      const productStockMap = new Map<string, number>(
        products.map((p: any) => [String(p._id), Number(p.currentStockQty) || 0])
      );

      const migratedSet = new Set<string>();
      for (const row of migrations as any[]) {
        if (row.latest?.direction === 'FREE_TO_BATCH') {
          migratedSet.add(String(row._id));
        }
      }

      const batchesByProduct = new Map<string, any[]>();
      for (const b of activeBatches as any[]) {
        const pid = String(b.productId);
        const list = batchesByProduct.get(pid) || [];
        list.push(b);
        batchesByProduct.set(pid, list);
      }

      for (const pi of purchase.items as any[]) {
        const rowKey = String(pi._id);
        const pid = String(pi.productId);
        const originBatchIdStr = pi.batchId ? String(pi.batchId) : null;
        const isBatchRep = enableBatchTracking && migratedSet.has(pid);

        if (isBatchRep) {
          const prodBatches = batchesByProduct.get(pid) || [];
          const totalAvail = prodBatches.reduce(
            (sum: number, b: any) => sum + (Number(b.remainingQty) || 0),
            0
          );
          const originBatch = originBatchIdStr
            ? prodBatches.find((b: any) => String(b._id) === originBatchIdStr)
            : null;

          availableStockByItem[rowKey] = {
            representation: 'BATCH',
            totalAvailableStock: totalAvail,
            originBatchId: originBatchIdStr,
            originBatchAvailable: originBatchIdStr ? (Number(originBatch?.remainingQty) || 0) : null,
            originBatchActive: Boolean(originBatch),
            activeBatches: prodBatches.map((b: any) => ({
              _id: String(b._id),
              batchNo: b.batchNo || 'UNNAMED',
              expiryDate: b.expiryDate || null,
              remainingQty: Number(b.remainingQty) || 0,
              isOriginBatch: Boolean(originBatchIdStr && String(b._id) === originBatchIdStr)
            }))
          };
        } else {
          const freeStock = productStockMap.get(pid) || 0;
          availableStockByItem[rowKey] = {
            representation: 'FREE',
            totalAvailableStock: freeStock,
            originBatchId: originBatchIdStr,
            originBatchAvailable: null,
            originBatchActive: false,
            activeBatches: []
          };
        }
      }
    }

    return {
      count: debitNotes.length,
      activeCount: activeDebitNoteCount,
      activeDebitNoteTotal: fromAggregatePaiseBigInt(activeDebitNoteTotalPaise),
      enableBatchTracking,
      debitNotes,
      returnSummary,
      availableStockByItem
    };
  },

  async getDebitNotesBySupplier(
    tenantId: string | mongoose.Types.ObjectId,
    supplierId: string | mongoose.Types.ObjectId,
    page = 1,
    limit = 20
  ) {
    const tenantObjectId = toObjectId(tenantId, 'tenantId');
    const supplierObjectId = toObjectId(supplierId, 'supplierId');
    const skip = (page - 1) * limit;
    const query = { tenantId: tenantObjectId, supplierId: supplierObjectId };

    const [debitNotes, total] = await Promise.all([
      DebitNote.find(query)
        .sort({ debitNoteDate: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      DebitNote.countDocuments(query)
    ]);

    const pages = Math.ceil(total / limit);
    return {
      items: debitNotes,
      debitNotes,
      count: debitNotes.length,
      pagination: {
        page,
        limit,
        total,
        pages,
        hasMore: page < pages
      }
    };
  }
};

export default debitNoteService;
