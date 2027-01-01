import mongoose, { PipelineStage } from 'mongoose';
import Purchase from '../models/Purchase';
import DebitNote from '../models/DebitNote';
import StockMovement from '../models/StockMovement';
import {
  decimal128ToPaiseBigInt,
  fromAggregatePaiseBigInt,
  parseISTDateBoundary
} from '../utils/paiseMath';

export interface ReportDateFilter {
  dateFrom?: string;
  dateTo?: string;
}

const toObjectId = (id: string | mongoose.Types.ObjectId): mongoose.Types.ObjectId => {
  return typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
};

const buildPurchaseDateFilter = (tenantId: string | mongoose.Types.ObjectId, filters: ReportDateFilter): any => {
  const matchStage: any = { tenantId: toObjectId(tenantId) };
  if (filters.dateFrom || filters.dateTo) {
    matchStage.purchaseDate = {};
    if (filters.dateFrom) {
      const start = parseISTDateBoundary(filters.dateFrom, false);
      if (start) matchStage.purchaseDate.$gte = start;
    }
    if (filters.dateTo) {
      const end = parseISTDateBoundary(filters.dateTo, true);
      if (end) matchStage.purchaseDate.$lte = end;
    }
    if (Object.keys(matchStage.purchaseDate).length === 0) {
      delete matchStage.purchaseDate;
    }
  }
  return matchStage;
};

const buildDebitNoteDateFilter = (tenantId: string | mongoose.Types.ObjectId, filters: ReportDateFilter): any => {
  const matchStage: any = { tenantId: toObjectId(tenantId), status: 'ISSUED' };
  if (filters.dateFrom || filters.dateTo) {
    matchStage.debitNoteDate = {};
    if (filters.dateFrom) {
      const start = parseISTDateBoundary(filters.dateFrom, false);
      if (start) matchStage.debitNoteDate.$gte = start;
    }
    if (filters.dateTo) {
      const end = parseISTDateBoundary(filters.dateTo, true);
      if (end) matchStage.debitNoteDate.$lte = end;
    }
    if (Object.keys(matchStage.debitNoteDate).length === 0) {
      delete matchStage.debitNoteDate;
    }
  }
  return matchStage;
};

const buildMovementDateFilter = (tenantId: string | mongoose.Types.ObjectId, filters: ReportDateFilter): any => {
  const matchStage: any = { tenantId: toObjectId(tenantId) };
  if (filters.dateFrom || filters.dateTo) {
    matchStage.createdAt = {};
    if (filters.dateFrom) {
      const start = parseISTDateBoundary(filters.dateFrom, false);
      if (start) matchStage.createdAt.$gte = start;
    }
    if (filters.dateTo) {
      const end = parseISTDateBoundary(filters.dateTo, true);
      if (end) matchStage.createdAt.$lte = end;
    }
    if (Object.keys(matchStage.createdAt).length === 0) {
      delete matchStage.createdAt;
    }
  }
  return matchStage;
};

export const purchaseReportService = {
  async getPurchaseSummary(tenantId: string | mongoose.Types.ObjectId, filters: ReportDateFilter) {
    const matchStage = buildPurchaseDateFilter(tenantId, filters);
    const dnMatchStage = buildDebitNoteDateFilter(tenantId, filters);

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalValue: { $sum: { $toDecimal: { $ifNull: ['$totals.grandTotal', 0] } } }
        }
      }
    ];

    const dnPipeline: PipelineStage[] = [
      { $match: dnMatchStage },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          totalValue: { $sum: { $toDecimal: { $ifNull: ['$totals.netTotal', 0] } } }
        }
      }
    ];

    const [results, dnResults] = await Promise.all([
      Purchase.aggregate(pipeline),
      DebitNote.aggregate(dnPipeline)
    ]);

    let completedPaise = 0n;
    let cancelledPaise = 0n;
    let draftPaise = 0n;
    let totalPurchasePaise = 0n;
    let completedCount = 0;
    let cancelledCount = 0;
    let draftCount = 0;

    results.forEach(r => {
      const status = r._id as string;
      const count = r.count || 0;
      const valuePaise = decimal128ToPaiseBigInt(r.totalValue);

      if (status === 'COMPLETED') {
        completedCount = count;
        completedPaise = valuePaise;
      } else if (status === 'CANCELLED') {
        cancelledCount = count;
        cancelledPaise = valuePaise;
      } else if (status === 'DRAFT') {
        draftCount = count;
        draftPaise = valuePaise;
      }
      totalPurchasePaise += valuePaise;
    });

    const dnCount = Number(dnResults?.[0]?.count) || 0;
    const debitNotesPaise = decimal128ToPaiseBigInt(dnResults?.[0]?.totalValue);

    return {
      completed: { count: completedCount, value: fromAggregatePaiseBigInt(completedPaise) },
      cancelled: { count: cancelledCount, value: fromAggregatePaiseBigInt(cancelledPaise) },
      draft: { count: draftCount, value: fromAggregatePaiseBigInt(draftPaise) },
      totalPurchases: {
        count: completedCount + cancelledCount + draftCount,
        value: fromAggregatePaiseBigInt(totalPurchasePaise)
      },
      debitNotes: {
        count: dnCount,
        value: fromAggregatePaiseBigInt(debitNotesPaise)
      },
      netCompletedValue: fromAggregatePaiseBigInt(completedPaise - debitNotesPaise),
      dateBasis: {
        purchases: 'purchaseDate',
        debitNotes: 'debitNoteDate'
      }
    };
  },

  async getPurchaseStatusSummary(tenantId: string | mongoose.Types.ObjectId, filters: ReportDateFilter) {
    const matchStage = buildPurchaseDateFilter(tenantId, filters);

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalAmount: { $sum: { $ifNull: ['$totals.grandTotal', 0] } },
          totalTax: { $sum: { $ifNull: ['$totals.totalGST', 0] } },
          totalDiscount: { $sum: { $ifNull: ['$totals.totalDiscount', 0] } }
        }
      },
      {
        $project: {
          status: '$_id',
          count: 1,
          totalAmount: { $round: ['$totalAmount', 2] },
          totalTax: { $round: ['$totalTax', 2] },
          totalDiscount: { $round: ['$totalDiscount', 2] },
          _id: 0
        }
      },
      { $sort: { status: 1 } }
    ];

    return await Purchase.aggregate(pipeline);
  },

  async getSupplierWisePurchases(tenantId: string | mongoose.Types.ObjectId, filters: ReportDateFilter) {
    const tenantObjectId = toObjectId(tenantId);
    const matchStage = buildPurchaseDateFilter(tenantId, filters);
    const dnMatchStage = buildDebitNoteDateFilter(tenantId, filters);

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      {
        $group: {
          _id: {
            supplierId: '$supplierId',
            status: '$status'
          },
          count: { $sum: 1 },
          totalValueDec: { $sum: { $toDecimal: { $ifNull: ['$totals.grandTotal', 0] } } },
          lastPurchaseDate: { $max: '$purchaseDate' }
        }
      },
      {
        $lookup: {
          from: 'suppliers',
          let: { sid: '$_id.supplierId' },
          pipeline: [
            { $match: { $expr: { $and: [{ $eq: ['$_id', '$$sid'] }, { $eq: ['$tenantId', tenantObjectId] }] } } },
            { $project: { name: 1, phone: 1, gstin: 1 } }
          ],
          as: 'supplier'
        }
      },
      { $unwind: { path: '$supplier', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          supplierId: '$_id.supplierId',
          supplierName: { $ifNull: ['$supplier.name', 'Unknown Supplier'] },
          supplierPhone: { $ifNull: ['$supplier.phone', ''] },
          supplierGstin: { $ifNull: ['$supplier.gstin', ''] },
          status: '$_id.status',
          count: 1,
          totalValueDec: 1,
          lastPurchaseDate: 1,
          _id: 0
        }
      },
      { $sort: { supplierName: 1, status: 1 } }
    ];

    const dnAggPipeline: PipelineStage[] = [
      { $match: dnMatchStage },
      {
        $group: {
          _id: '$supplierId',
          count: { $sum: 1 },
          totalValueDec: { $sum: { $toDecimal: { $ifNull: ['$totals.netTotal', 0] } } },
          supplierName: { $first: '$supplier.name' },
          supplierPhone: { $first: '$supplier.phone' },
          supplierGstin: { $first: '$supplier.gstin' },
          lastReturnDate: { $max: '$debitNoteDate' }
        }
      }
    ];

    const [rows, dnAggRows] = await Promise.all([
      Purchase.aggregate(pipeline),
      DebitNote.aggregate(dnAggPipeline)
    ]);

    const dnBySupplier = new Map<
      string,
      { count: number; totalPaise: bigint; supplierName: string; supplierPhone: string; supplierGstin: string; lastReturnDate: Date | null }
    >();
    for (const r of dnAggRows as any[]) {
      dnBySupplier.set(String(r._id), {
        count: Number(r.count) || 0,
        totalPaise: decimal128ToPaiseBigInt(r.totalValueDec),
        supplierName: r.supplierName || 'Unknown Supplier',
        supplierPhone: r.supplierPhone || '',
        supplierGstin: r.supplierGstin || '',
        lastReturnDate: r.lastReturnDate || null
      });
    }

    const matchedCompletedSuppliers = new Set<string>();
    const mergedRows = rows.map((row: any) => {
      const totalPaise = decimal128ToPaiseBigInt(row.totalValueDec);
      const totalValue = fromAggregatePaiseBigInt(totalPaise);
      if (row.status !== 'COMPLETED') {
        return {
          supplierId: row.supplierId,
          supplierName: row.supplierName,
          supplierPhone: row.supplierPhone,
          supplierGstin: row.supplierGstin,
          status: row.status,
          count: row.count,
          totalValue,
          lastPurchaseDate: row.lastPurchaseDate,
          returnedCount: 0,
          returnedValue: 0,
          netValue: totalValue
        };
      }
      const sid = String(row.supplierId);
      matchedCompletedSuppliers.add(sid);
      const dnInfo = dnBySupplier.get(sid);
      const returnedPaise = dnInfo?.totalPaise || 0n;
      return {
        supplierId: row.supplierId,
        supplierName: row.supplierName,
        supplierPhone: row.supplierPhone,
        supplierGstin: row.supplierGstin,
        status: row.status,
        count: row.count,
        totalValue,
        lastPurchaseDate: row.lastPurchaseDate,
        returnedCount: dnInfo?.count || 0,
        returnedValue: fromAggregatePaiseBigInt(returnedPaise),
        netValue: fromAggregatePaiseBigInt(totalPaise - returnedPaise)
      };
    });

    // Full outer join: include suppliers with Debit Notes in this period even when they have 0 completed purchases in-period
    for (const [sid, dnInfo] of dnBySupplier.entries()) {
      if (matchedCompletedSuppliers.has(sid)) continue;
      mergedRows.push({
        supplierId: mongoose.Types.ObjectId.isValid(sid) ? new mongoose.Types.ObjectId(sid) : sid,
        supplierName: dnInfo.supplierName,
        supplierPhone: dnInfo.supplierPhone,
        supplierGstin: dnInfo.supplierGstin,
        status: 'COMPLETED',
        count: 0,
        totalValue: 0,
        lastPurchaseDate: dnInfo.lastReturnDate,
        returnedCount: dnInfo.count,
        returnedValue: fromAggregatePaiseBigInt(dnInfo.totalPaise),
        netValue: fromAggregatePaiseBigInt(-dnInfo.totalPaise)
      });
    }

    mergedRows.sort((a, b) => String(a.supplierName).localeCompare(String(b.supplierName)) || String(a.status).localeCompare(String(b.status)));
    return mergedRows;
  },

  async getProductWisePurchases(tenantId: string | mongoose.Types.ObjectId, filters: ReportDateFilter) {
    const tenantObjectId = toObjectId(tenantId);
    const matchStage = buildPurchaseDateFilter(tenantId, filters);

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      { $unwind: '$items' },
      {
        $group: {
          _id: {
            productId: '$items.productId',
            status: '$status'
          },
          quantity: { $sum: { $ifNull: ['$items.quantity', 0] } },
          freeQuantity: { $sum: { $ifNull: ['$items.freeQuantity', 0] } },
          totalValue: { $sum: { $ifNull: ['$items.total', 0] } },
          count: { $sum: 1 }
        }
      },
      {
        $lookup: {
          from: 'products',
          let: { pid: '$_id.productId' },
          pipeline: [
            { $match: { $expr: { $and: [{ $eq: ['$_id', '$$pid'] }, { $eq: ['$tenantId', tenantObjectId] }] } } },
            { $project: { productName: 1, sku: 1, hsnCode: 1 } }
          ],
          as: 'product'
        }
      },
      { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          productId: '$_id.productId',
          productName: { $ifNull: ['$product.productName', 'Unknown Product'] },
          sku: { $ifNull: ['$product.sku', ''] },
          hsnCode: { $ifNull: ['$product.hsnCode', ''] },
          status: '$_id.status',
          paidQuantity: '$quantity',
          freeQuantity: '$freeQuantity',
          receivedQuantity: { $add: ['$quantity', '$freeQuantity'] },
          totalValue: { $round: ['$totalValue', 2] },
          count: 1,
          _id: 0
        }
      },
      { $sort: { productName: 1, status: 1 } }
    ];

    return await Purchase.aggregate(pipeline);
  },

  async getInventoryFlowSummary(tenantId: string | mongoose.Types.ObjectId, filters: ReportDateFilter) {
    const matchStage = buildMovementDateFilter(tenantId, filters);

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      {
        $group: {
          _id: '$type',
          count: { $sum: 1 },
          quantity: { $sum: { $ifNull: ['$quantity', 0] } }
        }
      },
      { $sort: { _id: 1 } }
    ];

    const results = await StockMovement.aggregate(pipeline);

    const flow = {
      inflow: [] as any[],
      outflow: [] as any[],
      summary: [] as any[],
      totalInflowQty: 0,
      totalOutflowQty: 0
    };

    const inTypes = ['PURCHASE', 'OPENING_STOCK', 'MANUAL_ADJUSTMENT_IN', 'SALE_RETURN', 'SALE_REVERSAL', 'PURCHASE_RETURN_REVERSAL'];
    const outTypes = ['SALE', 'MANUAL_ADJUSTMENT_OUT', 'PURCHASE_RETURN', 'PURCHASE_CANCELLATION', 'PURCHASE_EDIT_REVERSAL'];

    results.forEach(r => {
      const item = { type: r._id, count: r.count, quantity: r.quantity };
      if (inTypes.includes(r._id)) {
        flow.inflow.push(item);
        flow.totalInflowQty += r.quantity;
      } else if (outTypes.includes(r._id)) {
        flow.outflow.push(item);
        flow.totalOutflowQty += r.quantity;
      }
      flow.summary.push(item);
    });

    return flow;
  }
};
