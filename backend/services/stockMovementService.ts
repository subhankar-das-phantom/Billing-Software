import mongoose, { PipelineStage } from 'mongoose';
import StockMovement from '../models/StockMovement';
import Batch from '../models/Batch';
import Purchase from '../models/Purchase';
import DebitNote from '../models/DebitNote';
import { fromPaiseBigInt, parseISTDateBoundary, toPaiseBigInt } from '../utils/paiseMath';

const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const Product = require('../models/Product');
const Admin = require('../models/Admin');
const Employee = require('../models/Employee');

export { parseISTDateBoundary };

export interface GetStockMovementsFilter {
  productId?: string;
  batchId?: string;
  batchNo?: string;
  type?: string;
  referenceType?: string;
  referenceId?: string;
  dateFrom?: string;
  dateTo?: string;
  groupBy?: 'voucher' | 'none';
}

export interface MovementVoucherMeta {
  kind: 'invoice' | 'purchase' | 'credit_note' | 'debit_note';
  id: string;
  number: string;
  partyName: string;
  url: string;
}

const INFLOW_TYPES = new Set([
  'PURCHASE',
  'OPENING_STOCK',
  'MANUAL_ADJUSTMENT_IN',
  'SALE_RETURN',
  'SALE_REVERSAL',
  'PURCHASE_RETURN_REVERSAL'
]);

const GROUPABLE_REF_TYPES = [
  'Invoice',
  'Purchase',
  'Purchase Cancellation',
  'Purchase Edit (Reversal)',
  'CreditNote',
  'CreditNote Cancellation',
  'DebitNote',
  'DebitNote Cancellation'
];

const INLINE_CHILD_CAP = 25;

function escapeRegex(text: string): string {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

function isObjectIdStr(val: unknown): val is string {
  return typeof val === 'string' && val.length === 24 && mongoose.Types.ObjectId.isValid(val);
}

/**
 * Post-pagination batched voucher metadata resolver (Zero N+1 queries).
 * Bounded strictly to the active page (<= 100 rows or groups; or export batches).
 */
async function resolveVoucherMap(
  tenantObjectId: mongoose.Types.ObjectId,
  records: Array<{
    referenceType?: string | null;
    referenceId?: string | null;
    debitNoteId?: any;
    creditNoteId?: any;
  }>
) {
  const invoiceIds = new Set<string>();
  const purchaseIds = new Set<string>();
  const debitNoteIds = new Set<string>();
  const debitNoteNumbers = new Set<string>();
  const creditNoteIds = new Set<string>();
  const creditNoteNumbers = new Set<string>();

  for (const r of records) {
    const refType = r.referenceType || '';
    const refId = typeof r.referenceId === 'string' ? r.referenceId.trim() : '';

    if (r.creditNoteId) {
      creditNoteIds.add(String(r.creditNoteId));
    } else if (refType === 'CreditNote' || refType === 'CreditNote Cancellation') {
      if (isObjectIdStr(refId)) creditNoteIds.add(refId);
      else if (refId) creditNoteNumbers.add(refId);
    }

    if (r.debitNoteId) {
      debitNoteIds.add(String(r.debitNoteId));
    } else if (refType === 'DebitNote' || refType === 'DebitNote Cancellation') {
      if (isObjectIdStr(refId)) debitNoteIds.add(refId);
      else if (refId) debitNoteNumbers.add(refId);
    }

    if (refType === 'Invoice' && isObjectIdStr(refId)) {
      invoiceIds.add(refId);
    } else if (
      (refType === 'Purchase' || refType === 'Purchase Cancellation' || refType === 'Purchase Edit (Reversal)') &&
      isObjectIdStr(refId)
    ) {
      purchaseIds.add(refId);
    }
  }

  const cnOrClauses: any[] = [];
  if (creditNoteIds.size > 0) {
    cnOrClauses.push({ _id: { $in: Array.from(creditNoteIds).map((id) => new mongoose.Types.ObjectId(id)) } });
  }
  if (creditNoteNumbers.size > 0) {
    cnOrClauses.push({ creditNoteNumber: { $in: Array.from(creditNoteNumbers) } });
  }

  const dnOrClauses: any[] = [];
  if (debitNoteIds.size > 0) {
    dnOrClauses.push({ _id: { $in: Array.from(debitNoteIds).map((id) => new mongoose.Types.ObjectId(id)) } });
  }
  if (debitNoteNumbers.size > 0) {
    dnOrClauses.push({ debitNoteNumber: { $in: Array.from(debitNoteNumbers) } });
  }

  const [invoices, purchases, creditNotes, debitNotes] = await Promise.all([
    invoiceIds.size > 0
      ? Invoice.find({
          tenantId: tenantObjectId,
          _id: { $in: Array.from(invoiceIds).map((id) => new mongoose.Types.ObjectId(id)) }
        })
          .select('invoiceNumber customer.customerName')
          .lean()
      : Promise.resolve([]),
    purchaseIds.size > 0
      ? Purchase.find({
          tenantId: tenantObjectId,
          _id: { $in: Array.from(purchaseIds).map((id) => new mongoose.Types.ObjectId(id)) }
        })
          .select('purchaseNumber supplierId')
          .populate('supplierId', 'name')
          .lean()
      : Promise.resolve([]),
    cnOrClauses.length > 0
      ? CreditNote.find({ tenantId: tenantObjectId, $or: cnOrClauses })
          .select('creditNoteNumber customer.customerName')
          .lean()
      : Promise.resolve([]),
    dnOrClauses.length > 0
      ? DebitNote.find({ tenantId: tenantObjectId, $or: dnOrClauses })
          .select('debitNoteNumber supplier.name')
          .lean()
      : Promise.resolve([])
  ]);

  const invoiceById = new Map<string, MovementVoucherMeta>();
  for (const inv of invoices as any[]) {
    const id = String(inv._id);
    invoiceById.set(id, {
      kind: 'invoice',
      id,
      number: inv.invoiceNumber || 'Invoice',
      partyName: inv.customer?.customerName || '',
      url: `/invoices/${id}`
    });
  }

  const purchaseById = new Map<string, MovementVoucherMeta>();
  for (const p of purchases as any[]) {
    const id = String(p._id);
    purchaseById.set(id, {
      kind: 'purchase',
      id,
      number: p.purchaseNumber || 'Purchase',
      partyName: p.supplierId?.name || '',
      url: `/purchases/${id}`
    });
  }

  const cnById = new Map<string, MovementVoucherMeta>();
  const cnByNum = new Map<string, MovementVoucherMeta>();
  for (const cn of creditNotes as any[]) {
    const id = String(cn._id);
    const meta: MovementVoucherMeta = {
      kind: 'credit_note',
      id,
      number: cn.creditNoteNumber || 'Credit Note',
      partyName: cn.customer?.customerName || '',
      url: `/credit-notes/${id}`
    };
    cnById.set(id, meta);
    if (cn.creditNoteNumber) cnByNum.set(String(cn.creditNoteNumber), meta);
  }

  const dnById = new Map<string, MovementVoucherMeta>();
  const dnByNum = new Map<string, MovementVoucherMeta>();
  for (const dn of debitNotes as any[]) {
    const id = String(dn._id);
    const meta: MovementVoucherMeta = {
      kind: 'debit_note',
      id,
      number: dn.debitNoteNumber || 'Debit Note',
      partyName: dn.supplier?.name || '',
      url: `/debit-notes/${id}`
    };
    dnById.set(id, meta);
    if (dn.debitNoteNumber) dnByNum.set(String(dn.debitNoteNumber), meta);
  }

  return function getVoucher(r: {
    referenceType?: string | null;
    referenceId?: string | null;
    debitNoteId?: any;
    creditNoteId?: any;
  }): MovementVoucherMeta | null {
    const refType = r.referenceType || '';
    const refId = typeof r.referenceId === 'string' ? r.referenceId.trim() : '';

    if (r.creditNoteId) {
      const hit = cnById.get(String(r.creditNoteId));
      if (hit) return hit;
    }
    if (refType === 'CreditNote' || refType === 'CreditNote Cancellation') {
      const hit = (isObjectIdStr(refId) ? cnById.get(refId) : null) || (refId ? cnByNum.get(refId) : null);
      if (hit) return hit;
    }

    if (r.debitNoteId) {
      const hit = dnById.get(String(r.debitNoteId));
      if (hit) return hit;
    }
    if (refType === 'DebitNote' || refType === 'DebitNote Cancellation') {
      const hit = (isObjectIdStr(refId) ? dnById.get(refId) : null) || (refId ? dnByNum.get(refId) : null);
      if (hit) return hit;
    }

    if (refType === 'Invoice' && isObjectIdStr(refId)) {
      return invoiceById.get(refId) || null;
    }
    if (
      (refType === 'Purchase' || refType === 'Purchase Cancellation' || refType === 'Purchase Edit (Reversal)') &&
      isObjectIdStr(refId)
    ) {
      return purchaseById.get(refId) || null;
    }

    return null;
  };
}

function buildVoucherGroupKeyExpression(): any {
  return {
    $cond: {
      if: { $ne: [{ $ifNull: ['$creditNoteId', null] }, null] },
      then: { $concat: ['$type', '|CN|', { $toString: '$creditNoteId' }] },
      else: {
        $cond: {
          if: { $ne: [{ $ifNull: ['$debitNoteId', null] }, null] },
          then: { $concat: ['$type', '|DN|', { $toString: '$debitNoteId' }] },
          else: {
            $cond: {
              if: {
                $and: [
                  { $in: [{ $ifNull: ['$referenceType', ''] }, GROUPABLE_REF_TYPES] },
                  { $gt: [{ $strLenCP: { $ifNull: ['$referenceId', ''] } }, 0] }
                ]
              },
              then: {
                $concat: [
                  '$type',
                  '|',
                  { $ifNull: ['$referenceType', ''] },
                  '|',
                  { $ifNull: ['$referenceId', ''] }
                ]
              },
              else: { $concat: ['SINGLE|', { $toString: '$_id' }] }
            }
          }
        }
      }
    }
  };
}

function computeGroupKeyJS(doc: any): string {
  if (doc.creditNoteId) return `${doc.type}|CN|${String(doc.creditNoteId)}`;
  if (doc.debitNoteId) return `${doc.type}|DN|${String(doc.debitNoteId)}`;
  const refType = doc.referenceType || '';
  const refId = typeof doc.referenceId === 'string' ? doc.referenceId : '';
  if (GROUPABLE_REF_TYPES.includes(refType) && refId.length > 0) {
    return `${doc.type}|${refType}|${refId}`;
  }
  return `SINGLE|${String(doc._id)}`;
}

async function buildMatchStage(
  tenantObjectId: mongoose.Types.ObjectId,
  filters: GetStockMovementsFilter
): Promise<Record<string, any>> {
  const matchStage: Record<string, any> = { tenantId: tenantObjectId };

  if (filters.productId) {
    if (mongoose.Types.ObjectId.isValid(filters.productId)) {
      matchStage.productId = new mongoose.Types.ObjectId(filters.productId);
    } else {
      matchStage.productId = null;
    }
  }

  const rawBatchQuery = (filters.batchId || filters.batchNo || '').trim().slice(0, 50);
  if (rawBatchQuery) {
    const isObjectId = mongoose.Types.ObjectId.isValid(rawBatchQuery) && rawBatchQuery.length === 24;

    const matchingBatches = await Batch.find({
      tenantId: tenantObjectId,
      $or: [
        ...(isObjectId ? [{ _id: new mongoose.Types.ObjectId(rawBatchQuery) }] : []),
        { batchNo: { $regex: escapeRegex(rawBatchQuery), $options: 'i' } }
      ]
    })
      .select('_id')
      .limit(500)
      .lean();

    if (matchingBatches.length > 0) {
      matchStage.batchId = { $in: matchingBatches.map((b) => b._id) };
    } else {
      matchStage.batchId = new mongoose.Types.ObjectId();
    }
  }

  if (filters.type) {
    matchStage.type = filters.type;
  }
  if (filters.referenceType) {
    matchStage.referenceType = filters.referenceType;
  }
  if (filters.referenceId) {
    matchStage.referenceId = filters.referenceId;
  }

  if (filters.dateFrom || filters.dateTo) {
    const createdAtRange: Record<string, Date> = {};
    if (filters.dateFrom) {
      const fromDate = parseISTDateBoundary(filters.dateFrom, false);
      if (fromDate) createdAtRange.$gte = fromDate;
    }
    if (filters.dateTo) {
      const toDate = parseISTDateBoundary(filters.dateTo, true);
      if (toDate) createdAtRange.$lte = toDate;
    }
    if (Object.keys(createdAtRange).length > 0) {
      matchStage.createdAt = createdAtRange;
    }
  }

  return matchStage;
}

export const stockMovementService = {
  async getStockMovements(
    tenantId: string | mongoose.Types.ObjectId,
    filters: GetStockMovementsFilter,
    page: number = 1,
    limit: number = 20
  ) {
    const tenantObjectId =
      tenantId instanceof mongoose.Types.ObjectId
        ? tenantId
        : new mongoose.Types.ObjectId(String(tenantId));
    const matchStage = await buildMatchStage(tenantObjectId, filters);

    if (filters.groupBy === 'voucher') {
      return this.getGroupedStockMovements(tenantObjectId, matchStage, page, limit);
    }

    const skip = (page - 1) * limit;

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      { $sort: { createdAt: -1, _id: -1 } },
      { $skip: skip },
      { $limit: limit },
      {
        $lookup: {
          from: 'products',
          localField: 'productId',
          foreignField: '_id',
          as: 'product'
        }
      },
      { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'batches',
          localField: 'batchId',
          foreignField: '_id',
          as: 'batch'
        }
      },
      { $unwind: { path: '$batch', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'employees',
          localField: 'createdBy.user',
          foreignField: '_id',
          as: 'employee'
        }
      },
      { $unwind: { path: '$employee', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'admins',
          localField: 'createdBy.user',
          foreignField: '_id',
          as: 'admin'
        }
      },
      { $unwind: { path: '$admin', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          tenantId: 1,
          type: 1,
          quantity: 1,
          direction: {
            $cond: {
              if: { $in: ['$type', Array.from(INFLOW_TYPES)] },
              then: 'IN',
              else: 'OUT'
            }
          },
          signedQuantity: {
            $cond: {
              if: { $in: ['$type', Array.from(INFLOW_TYPES)] },
              then: '$quantity',
              else: { $multiply: ['$quantity', -1] }
            }
          },
          rate: 1,
          totalValue: 1,
          referenceType: 1,
          referenceId: 1,
          sourceMovementId: 1,
          debitNoteId: 1,
          creditNoteId: 1,
          substitutionReason: 1,
          createdAt: 1,
          'product._id': 1,
          'product.productName': 1,
          'product.sku': 1,
          'batch._id': 1,
          'batch.batchNo': 1,
          'batch.batchNumber': '$batch.batchNo',
          'batch.expiryDate': 1,
          createdBy: {
            $cond: {
              if: { $eq: ['$createdBy.userModel', 'Admin'] },
              then: {
                _id: '$admin._id',
                name: { $ifNull: ['$admin.name', { $ifNull: ['$admin.firmName', 'Admin'] }] },
                model: 'Admin'
              },
              else: {
                _id: '$employee._id',
                name: { $ifNull: ['$employee.name', 'Employee'] },
                model: 'Employee'
              }
            }
          }
        }
      }
    ];

    const [rawRows, totalCount] = await Promise.all([
      StockMovement.aggregate(pipeline).allowDiskUse(true),
      StockMovement.countDocuments(matchStage)
    ]);

    const getVoucher = await resolveVoucherMap(tenantObjectId, rawRows);
    const data = rawRows.map((row: any) => {
      const voucher = getVoucher(row);
      return {
        ...row,
        voucher,
        // Ensure creditNoteId is always populated for legacy CreditNote rows so UI links work uniformly
        creditNoteId: row.creditNoteId || (voucher?.kind === 'credit_note' ? voucher.id : null),
        debitNoteId: row.debitNoteId || (voucher?.kind === 'debit_note' ? voucher.id : null)
      };
    });

    return {
      data,
      groupBy: 'none' as const,
      pagination: {
        page,
        limit,
        total: totalCount,
        totalMovements: totalCount
      }
    };
  },

  /**
   * Scalable voucher-grouped ledger pagination:
   * - Lightweight scalar $group (zero $$ROOT RAM bloat, allowDiskUse: true)
   * - Paginates whole voucher events so multi-line invoices never split across pages
   * - Hydrates ONLY the 20 groups on the active page in 1 batched query + batched $in Maps (Zero N+1)
   */
  async getGroupedStockMovements(
    tenantObjectId: mongoose.Types.ObjectId,
    matchStage: Record<string, any>,
    page: number,
    limit: number
  ) {
    const skip = (page - 1) * limit;

    const groupPipeline: PipelineStage[] = [
      { $match: matchStage },
      {
        $group: {
          _id: buildVoucherGroupKeyExpression(),
          latestAt: { $max: '$createdAt' },
          maxId: { $max: '$_id' },
          lineCount: { $sum: 1 },
          type: { $first: '$type' },
          referenceType: { $first: '$referenceType' },
          referenceId: { $first: '$referenceId' },
          debitNoteId: { $first: '$debitNoteId' },
          creditNoteId: { $first: '$creditNoteId' }
        }
      },
      { $sort: { latestAt: -1, maxId: -1 } },
      {
        $facet: {
          groups: [{ $skip: skip }, { $limit: limit }],
          meta: [
            {
              $group: {
                _id: null,
                totalGroups: { $sum: 1 },
                totalMovements: { $sum: '$lineCount' }
              }
            }
          ]
        }
      }
    ];

    const [facetRes] = await StockMovement.aggregate(groupPipeline).allowDiskUse(true);
    const pageGroups: any[] = facetRes?.groups || [];
    const totalGroups = Number(facetRes?.meta?.[0]?.totalGroups) || 0;
    const totalMovements = Number(facetRes?.meta?.[0]?.totalMovements) || 0;

    if (pageGroups.length === 0) {
      return {
        data: [],
        groupBy: 'voucher' as const,
        pagination: {
          page,
          limit,
          total: totalGroups,
          totalGroups,
          totalMovements
        }
      };
    }

    // Build ONE tightly scoped $or query fetching child movements ONLY for the <=20 groups on this page
    const singleIds: mongoose.Types.ObjectId[] = [];
    const cnGroupClauses: Array<{ type: string; creditNoteId: any }> = [];
    const dnGroupClauses: Array<{ type: string; debitNoteId: any }> = [];
    const refGroupClauses: Array<{ type: string; referenceType: string; referenceId: string }> = [];

    for (const g of pageGroups) {
      const key = String(g._id);
      if (key.startsWith('SINGLE|')) {
        const rawId = key.slice('SINGLE|'.length);
        if (mongoose.Types.ObjectId.isValid(rawId)) {
          singleIds.push(new mongoose.Types.ObjectId(rawId));
        }
      } else if (g.creditNoteId) {
        cnGroupClauses.push({ type: g.type, creditNoteId: g.creditNoteId });
      } else if (g.debitNoteId) {
        dnGroupClauses.push({ type: g.type, debitNoteId: g.debitNoteId });
      } else if (g.referenceType && g.referenceId) {
        refGroupClauses.push({
          type: g.type,
          referenceType: g.referenceType,
          referenceId: g.referenceId
        });
      }
    }

    const orClauses: any[] = [];
    if (singleIds.length > 0) orClauses.push({ _id: { $in: singleIds } });
    for (const c of cnGroupClauses) orClauses.push(c);
    for (const c of dnGroupClauses) orClauses.push(c);
    for (const c of refGroupClauses) orClauses.push(c);

    // Preserve any active matchStage constraints (productId, batchId, dateFrom/dateTo, type)
    const childMatch: Record<string, any> = {
      ...matchStage,
      $or: orClauses
    };

    const childDocs = await StockMovement.find(childMatch)
      .sort({ createdAt: -1, _id: -1 })
      .lean();

    // Batched $in hydration for Products, Batches, Admins, Employees, and Vouchers (Zero N+1)
    const productIds = new Set<string>();
    const batchIds = new Set<string>();
    const adminIds = new Set<string>();
    const employeeIds = new Set<string>();

    for (const doc of childDocs as any[]) {
      if (doc.productId) productIds.add(String(doc.productId));
      if (doc.batchId) batchIds.add(String(doc.batchId));
      if (doc.createdBy?.user) {
        if (doc.createdBy.userModel === 'Admin') adminIds.add(String(doc.createdBy.user));
        else employeeIds.add(String(doc.createdBy.user));
      }
    }

    const [products, batches, admins, employees, getVoucher] = await Promise.all([
      productIds.size > 0
        ? Product.find({
            tenantId: tenantObjectId,
            _id: { $in: Array.from(productIds).map((id) => new mongoose.Types.ObjectId(id)) }
          })
            .select('productName sku')
            .lean()
        : Promise.resolve([]),
      batchIds.size > 0
        ? Batch.find({
            tenantId: tenantObjectId,
            _id: { $in: Array.from(batchIds).map((id) => new mongoose.Types.ObjectId(id)) }
          })
            .select('batchNo expiryDate')
            .lean()
        : Promise.resolve([]),
      adminIds.size > 0
        ? Admin.find({ _id: { $in: Array.from(adminIds).map((id) => new mongoose.Types.ObjectId(id)) } })
            .select('name firmName')
            .lean()
        : Promise.resolve([]),
      employeeIds.size > 0
        ? Employee.find({
            createdByAdmin: tenantObjectId,
            _id: { $in: Array.from(employeeIds).map((id) => new mongoose.Types.ObjectId(id)) }
          })
            .select('name')
            .lean()
        : Promise.resolve([]),
      resolveVoucherMap(tenantObjectId, pageGroups)
    ]);

    const productMap = new Map<string, any>((products as any[]).map((p) => [String(p._id), p]));
    const batchMap = new Map<string, any>((batches as any[]).map((b) => [String(b._id), b]));
    const adminMap = new Map<string, any>((admins as any[]).map((a) => [String(a._id), a]));
    const empMap = new Map<string, any>((employees as any[]).map((e) => [String(e._id), e]));

    const formatChild = (doc: any, voucher: MovementVoucherMeta | null) => {
      const isInflow = INFLOW_TYPES.has(doc.type);
      const qty = Math.abs(Number(doc.quantity) || 0);
      const prod = doc.productId ? productMap.get(String(doc.productId)) : null;
      const batch = doc.batchId ? batchMap.get(String(doc.batchId)) : null;
      const isAdminActor = doc.createdBy?.userModel === 'Admin';
      const actorDoc = doc.createdBy?.user
        ? (isAdminActor ? adminMap.get(String(doc.createdBy.user)) : empMap.get(String(doc.createdBy.user)))
        : null;

      return {
        _id: doc._id,
        type: doc.type,
        quantity: qty,
        direction: isInflow ? 'IN' : 'OUT',
        signedQuantity: isInflow ? qty : -qty,
        rate: Number(doc.rate) || 0,
        totalValue: Number(doc.totalValue ?? qty * (Number(doc.rate) || 0)) || 0,
        referenceType: doc.referenceType || null,
        referenceId: doc.referenceId || null,
        sourceMovementId: doc.sourceMovementId || null,
        debitNoteId: doc.debitNoteId || (voucher?.kind === 'debit_note' ? voucher.id : null),
        creditNoteId: doc.creditNoteId || (voucher?.kind === 'credit_note' ? voucher.id : null),
        substitutionReason: doc.substitutionReason || null,
        createdAt: doc.createdAt,
        voucher,
        product: prod ? { _id: prod._id, productName: prod.productName, sku: prod.sku } : null,
        batch: batch
          ? { _id: batch._id, batchNo: batch.batchNo, batchNumber: batch.batchNo, expiryDate: batch.expiryDate }
          : null,
        createdBy: {
          _id: actorDoc?._id || doc.createdBy?.user || null,
          name: isAdminActor
            ? actorDoc?.name || actorDoc?.firmName || 'Admin'
            : actorDoc?.name || 'Employee',
          model: isAdminActor ? 'Admin' : 'Employee'
        }
      };
    };

    // Bucket hydrated children by groupKey
    const childrenByGroup = new Map<string, any[]>();
    for (const doc of childDocs as any[]) {
      const k = computeGroupKeyJS(doc);
      if (!childrenByGroup.has(k)) childrenByGroup.set(k, []);
      childrenByGroup.get(k)!.push(doc);
    }

    const data = pageGroups
      .map((g) => {
        const key = String(g._id);
        const voucher = getVoucher(g);
        const rawChildren = childrenByGroup.get(key) || [];
        if (rawChildren.length === 0) return null;

        const children = rawChildren.map((doc) => formatChild(doc, voucher));
        const first = children[0];
        const isInflow = INFLOW_TYPES.has(g.type);

        // Single-line voucher -> emit crisp standalone flat row (no accordion noise!)
        if (children.length === 1) {
          return {
            ...first,
            isGroup: false,
            lineCount: 1
          };
        }

        // Multi-line voucher -> exact BigInt paise aggregate + preloaded children
        let totalQty = 0;
        let totalValPaise = 0n;
        const uniqueProductIds = new Set<string>();
        const previewNames: string[] = [];
        let batchedCount = 0;

        for (const ch of children) {
          totalQty += Math.abs(ch.quantity || 0);
          totalValPaise += toPaiseBigInt(ch.totalValue || 0);
          const pid = ch.product?._id ? String(ch.product._id) : ch.product?.productName || String(ch._id);
          if (!uniqueProductIds.has(pid)) {
            uniqueProductIds.add(pid);
            if (previewNames.length < 3 && ch.product?.productName) {
              previewNames.push(ch.product.productName);
            }
          }
          const bNo = ch.batch?.batchNo;
          if (bNo && bNo !== 'UNNAMED') batchedCount++;
        }

        return {
          _id: `grp_${key}`,
          groupKey: key,
          isGroup: true,
          lineCount: children.length,
          uniqueProductCount: uniqueProductIds.size,
          productPreview: previewNames,
          batchedCount,
          type: g.type,
          direction: isInflow ? 'IN' : 'OUT',
          quantity: totalQty,
          signedQuantity: isInflow ? totalQty : -totalQty,
          rate: 0,
          totalValue: fromPaiseBigInt(totalValPaise),
          referenceType: g.referenceType || null,
          referenceId: g.referenceId || null,
          debitNoteId: g.debitNoteId || (voucher?.kind === 'debit_note' ? voucher.id : null),
          creditNoteId: g.creditNoteId || (voucher?.kind === 'credit_note' ? voucher.id : null),
          voucher,
          createdAt: g.latestAt || first.createdAt,
          createdBy: first.createdBy,
          totalItemCount: children.length,
          hasMoreItems: children.length > INLINE_CHILD_CAP,
          items: children.slice(0, INLINE_CHILD_CAP)
        };
      })
      .filter(Boolean);

    return {
      data,
      groupBy: 'voucher' as const,
      pagination: {
        page,
        limit,
        total: totalGroups,
        totalGroups,
        totalMovements
      }
    };
  }
};
