import mongoose, { ClientSession } from 'mongoose';
import Purchase, { IPurchase } from '../models/Purchase';
import Supplier from '../models/Supplier';
import Product from '../models/Product';
import DebitNote from '../models/DebitNote';
import { allocateNextDocumentNumber } from '../models/DocumentSequence';
import { computePurchaseItemsAndTotals } from './purchaseInventoryService';
import {
  decimal128ToPaiseBigInt,
  fromAggregatePaiseBigInt,
  getISTBoundaries,
  parseISTDateBoundary,
  toPaiseBigInt
} from '../utils/paiseMath';

const { escapeRegex } = require('../utils/searchUtils');

export const purchaseService = {
  async createDraftPurchase(
    tenantId: string,
    purchaseData: any,
    session: ClientSession
  ): Promise<IPurchase> {
    const purchaseDate = purchaseData.purchaseDate ? new Date(purchaseData.purchaseDate) : new Date();
    const allocated = await allocateNextDocumentNumber({
      tenantId,
      documentType: 'PURCHASE',
      date: Number.isNaN(purchaseDate.getTime()) ? new Date() : purchaseDate,
      prefix: 'PUR',
      session
    });

    const computed = computePurchaseItemsAndTotals(purchaseData.items || []);

    const purchase = new Purchase({
      tenantId,
      purchaseNumber: allocated.documentNumber,
      supplierId: purchaseData.supplierId,
      purchaseDate: Number.isNaN(purchaseDate.getTime()) ? new Date() : purchaseDate,
      supplierInvoiceNumber: purchaseData.supplierInvoiceNumber ? String(purchaseData.supplierInvoiceNumber).trim() : undefined,
      notes: purchaseData.notes ? String(purchaseData.notes).trim() : undefined,
      items: computed.items,
      totals: computed.totals,
      status: 'DRAFT',
      createdBy: purchaseData.createdBy
    });

    await purchase.save({ session });
    return purchase;
  },

  async getPurchases(
    tenantId: string,
    filters: any = {},
    page: number = 1,
    limit: number = 10
  ): Promise<{ purchases: IPurchase[]; total: number; pages: number }> {
    const query: any = { tenantId };

    if (typeof filters.status === 'string' && filters.status !== 'all' && ['DRAFT', 'COMPLETED', 'CANCELLED'].includes(filters.status)) {
      query.status = filters.status;
    }

    if (typeof filters.supplierId === 'string' && mongoose.Types.ObjectId.isValid(filters.supplierId)) {
      query.supplierId = filters.supplierId;
    }

    if (filters.startDate || filters.endDate) {
      query.purchaseDate = {};
      if (filters.startDate) {
        const start = parseISTDateBoundary(filters.startDate, false);
        if (start) query.purchaseDate.$gte = start;
      }
      if (filters.endDate) {
        const end = parseISTDateBoundary(filters.endDate, true);
        if (end) query.purchaseDate.$lte = end;
      }
      if (Object.keys(query.purchaseDate).length === 0) {
        delete query.purchaseDate;
      }
    }

    if (filters.search && typeof filters.search === 'string' && filters.search.trim()) {
      const safeSearch = escapeRegex(filters.search.trim().slice(0, 50));
      const searchRegex = new RegExp(safeSearch, 'i');
      const matchingSuppliers = await Supplier.find({
        tenantId,
        $or: [
          { name: searchRegex },
          { gstin: searchRegex },
          { phone: searchRegex }
        ]
      }).select('_id').limit(100).lean();

      const supplierIds = matchingSuppliers.map(s => s._id);

      query.$or = [
        { purchaseNumber: searchRegex },
        { supplierInvoiceNumber: searchRegex },
        ...(supplierIds.length > 0 ? [{ supplierId: { $in: supplierIds } }] : [])
      ];
    }

    const skip = (page - 1) * limit;

    const [purchases, total] = await Promise.all([
      Purchase.find(query)
        .populate({ path: 'supplierId', match: { tenantId }, select: 'name gstin address phone' })
        .sort({ purchaseDate: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Purchase.countDocuments(query)
    ]);

    // Single batched aggregation for ISSUED Debit Note totals per purchase on this page (Zero N+1)
    let enrichedPurchases: any[] = purchases;
    if (purchases.length > 0) {
      const tenantObjectId = new mongoose.Types.ObjectId(tenantId);
      const purchaseIds = purchases.map((p: any) => p._id);
      const activeDebitNotes = await DebitNote.find({
        tenantId: tenantObjectId,
        purchaseId: { $in: purchaseIds },
        status: 'ISSUED'
      })
        .select('purchaseId totals.netTotal')
        .lean();

      const dnMap = new Map<string, { count: number; totalPaise: bigint }>();
      for (const dn of activeDebitNotes) {
        const key = String(dn.purchaseId);
        const cur = dnMap.get(key) || { count: 0, totalPaise: 0n };
        cur.count += 1;
        cur.totalPaise += toPaiseBigInt(dn.totals?.netTotal || 0);
        dnMap.set(key, cur);
      }

      enrichedPurchases = purchases.map((p: any) => {
        const dnInfo = dnMap.get(String(p._id));
        const grandPaise = toPaiseBigInt(p.totals?.grandTotal || 0);
        const dnPaise = dnInfo?.totalPaise || 0n;
        return {
          ...p,
          debitNoteCount: dnInfo?.count || 0,
          debitNoteTotal: fromAggregatePaiseBigInt(dnPaise),
          netPurchaseTotal: fromAggregatePaiseBigInt(grandPaise > dnPaise ? grandPaise - dnPaise : 0n)
        };
      });
    }

    return {
      purchases: enrichedPurchases as unknown as IPurchase[],
      total,
      pages: Math.ceil(total / limit)
    };
  },

  async getPurchaseStats(tenantId: string): Promise<{
    totalPurchases: number;
    todayPurchases: number;
    thisMonthPurchases: number;
    totalSpend: number;
    totalDebitNotes: number;
    debitNoteCount: number;
    netSpend: number;
  }> {
    const { todayStart, tomorrowStart, monthStart, nextMonthStart } = getISTBoundaries();
    const tenantObjectId = new mongoose.Types.ObjectId(tenantId);

    // Exact Decimal128 DB aggregations (O(1) Node heap even at 200k+ purchases)
    const [[purchaseFacet], [dnAgg]] = await Promise.all([
      Purchase.aggregate([
        { $match: { tenantId: tenantObjectId, status: 'COMPLETED' } },
        {
          $facet: {
            totals: [
              {
                $group: {
                  _id: null,
                  count: { $sum: 1 },
                  totalSpend: { $sum: { $toDecimal: { $ifNull: ['$totals.grandTotal', 0] } } }
                }
              }
            ],
            today: [
              { $match: { purchaseDate: { $gte: todayStart, $lt: tomorrowStart } } },
              { $count: 'count' }
            ],
            thisMonth: [
              { $match: { purchaseDate: { $gte: monthStart, $lt: nextMonthStart } } },
              { $count: 'count' }
            ]
          }
        }
      ]),
      DebitNote.aggregate([
        { $match: { tenantId: tenantObjectId, status: 'ISSUED' } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            totalDebitNotes: { $sum: { $toDecimal: { $ifNull: ['$totals.netTotal', 0] } } }
          }
        }
      ])
    ]);

    const totalPurchases = Number(purchaseFacet?.totals?.[0]?.count) || 0;
    const todayPurchases = Number(purchaseFacet?.today?.[0]?.count) || 0;
    const thisMonthPurchases = Number(purchaseFacet?.thisMonth?.[0]?.count) || 0;
    const totalSpendPaise = decimal128ToPaiseBigInt(purchaseFacet?.totals?.[0]?.totalSpend);
    const debitNoteCount = Number(dnAgg?.count) || 0;
    const totalDebitNotesPaise = decimal128ToPaiseBigInt(dnAgg?.totalDebitNotes);

    return {
      totalPurchases,
      todayPurchases,
      thisMonthPurchases,
      totalSpend: fromAggregatePaiseBigInt(totalSpendPaise),
      totalDebitNotes: fromAggregatePaiseBigInt(totalDebitNotesPaise),
      debitNoteCount,
      netSpend: fromAggregatePaiseBigInt(totalSpendPaise - totalDebitNotesPaise)
    };
  },

  async getPurchaseById(tenantId: string, purchaseId: string): Promise<IPurchase | null> {
    if (!mongoose.Types.ObjectId.isValid(purchaseId)) return null;
    return Purchase.findOne({ _id: purchaseId, tenantId })
      .populate({ path: 'supplierId', match: { tenantId }, select: 'name gstin address phone email state' })
      .populate({ path: 'items.productId', match: { tenantId }, select: 'productName hsnCode pack' })
      .lean() as unknown as IPurchase | null;
  },

  async updateDraftPurchase(
    tenantId: string,
    purchaseId: string,
    updateData: any,
    session: ClientSession
  ): Promise<IPurchase | null> {
    const purchase = await Purchase.findOne({ _id: purchaseId, tenantId }).session(session);
    if (!purchase) {
      throw new Error('Purchase not found');
    }
    if (purchase.status !== 'DRAFT') {
      throw new Error('Only DRAFT purchases can be updated');
    }

    // Cross-Tenant IDOR Guard
    if (updateData.supplierId !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(String(updateData.supplierId))) {
        throw new Error('Supplier not found or invalid');
      }
      const supplierExists = await Supplier.exists({ _id: updateData.supplierId, tenantId }).session(session);
      if (!supplierExists) {
        throw new Error('Supplier not found or does not belong to this tenant');
      }
      purchase.supplierId = updateData.supplierId;
    }
    if (updateData.supplierInvoiceNumber !== undefined) purchase.supplierInvoiceNumber = String(updateData.supplierInvoiceNumber || '').trim();
    if (updateData.purchaseDate !== undefined) purchase.purchaseDate = updateData.purchaseDate;
    if (updateData.notes !== undefined) purchase.notes = String(updateData.notes || '').trim();
    if (Array.isArray(updateData.items) && updateData.items.length > 0) {
      const uniqueProductIds = [...new Set<string>(updateData.items.map((it: any) => String(it.productId || '')))];
      for (const pid of uniqueProductIds) {
        if (!mongoose.Types.ObjectId.isValid(pid)) {
          throw new Error(`Product ${pid} is invalid`);
        }
      }
      const ownedCount = await Product.countDocuments({ _id: { $in: uniqueProductIds }, tenantId }).session(session);
      if (ownedCount !== uniqueProductIds.length) {
        throw new Error('One or more products are invalid or do not belong to this tenant');
      }
      const computed = computePurchaseItemsAndTotals(updateData.items);
      purchase.items = computed.items as any;
      purchase.totals = computed.totals;
    }
    await purchase.save({ session });
    return purchase;
  },

  async deleteDraftPurchase(
    tenantId: string,
    purchaseId: string,
    session: ClientSession
  ): Promise<boolean> {
    const purchase = await Purchase.findOne({ _id: purchaseId, tenantId }).session(session);
    if (!purchase) {
      throw new Error('Purchase not found');
    }
    if (purchase.status !== 'DRAFT') {
      throw new Error('Only DRAFT purchases can be deleted. Completed purchases must be cancelled.');
    }

    await Purchase.deleteOne({ _id: purchaseId, tenantId }).session(session);
    return true;
  }
};
