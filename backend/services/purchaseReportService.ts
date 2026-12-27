import mongoose, { PipelineStage } from 'mongoose';
import Purchase from '../models/Purchase';
import StockMovement from '../models/StockMovement';

export interface ReportDateFilter {
  dateFrom?: string;
  dateTo?: string;
}

const toObjectId = (id: string | mongoose.Types.ObjectId): mongoose.Types.ObjectId => {
  return typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
};

const parseISTDateBoundary = (dateInput: string, endOfDay: boolean = false): Date | null => {
  if (!dateInput) return null;
  const raw = String(dateInput).trim();
  const ymdMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymdMatch) {
    const [, year, month, day] = ymdMatch;
    const timePart = endOfDay ? '23:59:59.999' : '00:00:00.000';
    const parsed = new Date(`${year}-${month}-${day}T${timePart}+05:30`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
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

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalValue: { $sum: { $ifNull: ['$totals.grandTotal', 0] } }
        }
      }
    ];

    const results = await Purchase.aggregate(pipeline);

    const summary = {
      completed: { count: 0, value: 0 },
      cancelled: { count: 0, value: 0 },
      draft: { count: 0, value: 0 },
      totalPurchases: { count: 0, value: 0 }
    };

    results.forEach(r => {
      const status = r._id as string;
      const count = r.count || 0;
      const value = Math.round(((r.totalValue || 0) + 1e-10) * 100) / 100;

      if (status === 'COMPLETED') {
        summary.completed = { count, value };
      } else if (status === 'CANCELLED') {
        summary.cancelled = { count, value };
      } else if (status === 'DRAFT') {
        summary.draft = { count, value };
      }
      summary.totalPurchases.count += count;
      summary.totalPurchases.value += value;
    });
    summary.totalPurchases.value = Math.round((summary.totalPurchases.value + 1e-10) * 100) / 100;

    return summary;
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
    const matchStage = buildPurchaseDateFilter(tenantId, filters);

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      {
        $group: {
          _id: {
            supplierId: '$supplierId',
            status: '$status'
          },
          count: { $sum: 1 },
          totalValue: { $sum: { $ifNull: ['$totals.grandTotal', 0] } },
          lastPurchaseDate: { $max: '$purchaseDate' }
        }
      },
      {
        $lookup: {
          from: 'suppliers',
          localField: '_id.supplierId',
          foreignField: '_id',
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
          totalValue: { $round: ['$totalValue', 2] },
          lastPurchaseDate: 1,
          _id: 0
        }
      },
      { $sort: { supplierName: 1, status: 1 } }
    ];

    return await Purchase.aggregate(pipeline);
  },

  async getProductWisePurchases(tenantId: string | mongoose.Types.ObjectId, filters: ReportDateFilter) {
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
          localField: '_id.productId',
          foreignField: '_id',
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

    const inTypes = ['PURCHASE', 'OPENING_STOCK', 'MANUAL_ADJUSTMENT_IN', 'SALE_RETURN', 'SALE_REVERSAL'];
    const outTypes = ['SALE', 'MANUAL_ADJUSTMENT_OUT', 'PURCHASE_RETURN'];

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
