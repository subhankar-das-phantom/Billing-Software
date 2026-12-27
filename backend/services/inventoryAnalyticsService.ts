import mongoose, { PipelineStage } from 'mongoose';
import Batch from '../models/Batch';
import Product from '../models/Product';
import Purchase from '../models/Purchase';
import Invoice from '../models/Invoice';
import Admin from '../models/Admin';
import { buildEffectiveStockAggregation } from './inventoryService';

const { LOW_STOCK_THRESHOLD, INVOICE_STATUS } = require('../config/constants');

export interface AnalyticsFilter {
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

export const inventoryAnalyticsService = {
  /**
   * 1. Batch Expiry Intelligence (Read-Only)
   */
  async getBatchExpiryIntelligence(tenantId: string | mongoose.Types.ObjectId) {
    const tId = toObjectId(tenantId);
    const now = new Date();
    const d30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const d60 = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
    const d90 = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

    const pipeline: PipelineStage[] = [
      {
        $match: {
          tenantId: tId,
          isActive: true,
          remainingQty: { $gt: 0 }
        }
      },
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
        $project: {
          productId: 1,
          productName: { $ifNull: ['$product.productName', 'Unknown Product'] },
          hsnCode: { $ifNull: ['$product.hsnCode', ''] },
          manufacturer: { $ifNull: ['$product.manufacturer', ''] },
          batchNo: 1,
          expiryDate: 1,
          remainingQty: 1,
          rate: 1,
          mrp: 1,
          bucket: {
            $switch: {
              branches: [
                { case: { $eq: ['$expiryDate', null] }, then: 'NO_EXPIRY' },
                { case: { $lt: ['$expiryDate', now] }, then: 'EXPIRED' },
                { case: { $lte: ['$expiryDate', d30] }, then: 'DAYS_0_30' },
                { case: { $lte: ['$expiryDate', d60] }, then: 'DAYS_31_60' },
                { case: { $lte: ['$expiryDate', d90] }, then: 'DAYS_61_90' }
              ],
              default: 'DAYS_90_PLUS'
            }
          }
        }
      }
    ];

    const batches = await Batch.aggregate(pipeline);

    const buckets: Record<string, { label: string; key: string; batchCount: number; totalRemainingQty: number; productIds: Set<string> }> = {
      EXPIRED: { label: 'Expired', key: 'EXPIRED', batchCount: 0, totalRemainingQty: 0, productIds: new Set() },
      DAYS_0_30: { label: '0 – 30 Days', key: 'DAYS_0_30', batchCount: 0, totalRemainingQty: 0, productIds: new Set() },
      DAYS_31_60: { label: '31 – 60 Days', key: 'DAYS_31_60', batchCount: 0, totalRemainingQty: 0, productIds: new Set() },
      DAYS_61_90: { label: '61 – 90 Days', key: 'DAYS_61_90', batchCount: 0, totalRemainingQty: 0, productIds: new Set() },
      DAYS_90_PLUS: { label: '90+ Days', key: 'DAYS_90_PLUS', batchCount: 0, totalRemainingQty: 0, productIds: new Set() },
      NO_EXPIRY: { label: 'No Expiry', key: 'NO_EXPIRY', batchCount: 0, totalRemainingQty: 0, productIds: new Set() }
    };

    const criticalBatches: any[] = [];

    batches.forEach(b => {
      const bucket = buckets[b.bucket];
      if (bucket) {
        bucket.batchCount += 1;
        bucket.totalRemainingQty += (b.remainingQty || 0);
        if (b.productId) bucket.productIds.add(b.productId.toString());
      }
      if (b.bucket === 'EXPIRED' || b.bucket === 'DAYS_0_30') {
        criticalBatches.push({
          productId: b.productId,
          productName: b.productName,
          hsnCode: b.hsnCode,
          manufacturer: b.manufacturer,
          batchNo: b.batchNo,
          expiryDate: b.expiryDate,
          remainingQty: b.remainingQty,
          status: b.bucket === 'EXPIRED' ? 'EXPIRED' : 'EXPIRING_SOON'
        });
      }
    });

    // Sort earliest expiry first before slicing
    criticalBatches.sort((a, b) => new Date(a.expiryDate || 0).getTime() - new Date(b.expiryDate || 0).getTime());

    const summary = Object.values(buckets).map(b => ({
      key: b.key,
      label: b.label,
      batchCount: b.batchCount,
      totalRemainingQty: b.totalRemainingQty,
      uniqueProductCount: b.productIds.size
    }));

    return {
      summary,
      totalActiveBatches: batches.length,
      criticalBatches: criticalBatches.slice(0, 50)
    };
  },

  /**
   * 2. Product Sales Velocity (Deterministic Quartile Segmentation)
   * Excludes Title-Case 'Cancelled' invoices matching Invoice schema enum.
   */
  async getProductVelocity(tenantId: string | mongoose.Types.ObjectId, filter: AnalyticsFilter) {
    const tId = toObjectId(tenantId);

    const invoiceMatch: any = {
      tenantId: tId,
      status: { $ne: INVOICE_STATUS?.CANCELLED || 'Cancelled' }
    };

    if (filter.dateFrom || filter.dateTo) {
      invoiceMatch.invoiceDate = {};
      if (filter.dateFrom) {
        const start = parseISTDateBoundary(filter.dateFrom, false);
        if (start) invoiceMatch.invoiceDate.$gte = start;
      }
      if (filter.dateTo) {
        const end = parseISTDateBoundary(filter.dateTo, true);
        if (end) invoiceMatch.invoiceDate.$lte = end;
      }
      if (Object.keys(invoiceMatch.invoiceDate).length === 0) {
        delete invoiceMatch.invoiceDate;
      }
    }

    const salesPipeline: PipelineStage[] = [
      { $match: invoiceMatch },
      { $unwind: '$items' },
      {
        $group: {
          _id: { $ifNull: ['$items.product._id', '$items.product'] },
          unitsSold: {
            $sum: {
              $add: [
                { $ifNull: ['$items.quantitySold', { $ifNull: ['$items.quantity', 0] }] },
                { $ifNull: ['$items.freeQuantity', 0] }
              ]
            }
          },
          invoiceIds: { $addToSet: '$_id' },
          salesValue: {
            $sum: { $ifNull: ['$items.totalAmount', { $ifNull: ['$items.total', 0] }] }
          }
        }
      },
      {
        $project: {
          unitsSold: 1,
          orderCount: { $size: '$invoiceIds' },
          salesValue: { $round: ['$salesValue', 2] }
        }
      }
    ];

    const salesResults = await Invoice.aggregate(salesPipeline);
    const salesMap = new Map<string, { unitsSold: number; orderCount: number; salesValue: number }>();
    salesResults.forEach(s => {
      if (s._id) {
        salesMap.set(s._id.toString(), {
          unitsSold: s.unitsSold || 0,
          orderCount: s.orderCount || 0,
          salesValue: s.salesValue || 0
        });
      }
    });

    const tenant = await Admin.findById(tId).select('preferences').lean();
    const enableBatchTracking = tenant?.preferences?.enableBatchTracking === true;

    const products = await Product.aggregate([
      { $match: { tenantId: tId, isActive: true } },
      ...(buildEffectiveStockAggregation(tId, enableBatchTracking) as any[]),
      {
        $project: {
          _id: 1,
          productName: 1,
          hsnCode: 1,
          manufacturer: 1,
          unit: 1,
          effectiveStockQty: 1,
          rate: 1,
          newMRP: 1
        }
      }
    ]);

    const productList = products.map((p: any) => {
      const pid = p._id.toString();
      const sale = salesMap.get(pid) || { unitsSold: 0, orderCount: 0, salesValue: 0 };
      const currentStock = p.effectiveStockQty ?? 0;
      const totalUnits = sale.unitsSold + currentStock;
      const velocityRate = totalUnits > 0 ? Math.round((sale.unitsSold / totalUnits) * 100) : 0;

      return {
        productId: p._id,
        productName: p.productName,
        hsnCode: p.hsnCode || '',
        manufacturer: p.manufacturer || '',
        unit: p.unit || 'Pieces',
        currentStockQty: currentStock,
        unitsSold: sale.unitsSold,
        orderCount: sale.orderCount,
        salesValue: sale.salesValue,
        velocityRate,
        segment: 'NO_SALES'
      };
    });

    const sellingProducts = productList.filter(p => p.unitsSold > 0);
    sellingProducts.sort((a, b) => b.unitsSold - a.unitsSold);

    const totalSelling = sellingProducts.length;
    if (totalSelling > 0) {
      const q1Index = Math.ceil(totalSelling * 0.25);
      const q3Index = Math.ceil(totalSelling * 0.75);

      sellingProducts.forEach((p, idx) => {
        if (idx < q1Index) p.segment = 'FAST_MOVING';
        else if (idx < q3Index) p.segment = 'NORMAL';
        else p.segment = 'SLOW_MOVING';
      });
    }

    const fastMoving = sellingProducts
      .filter(p => p.segment === 'FAST_MOVING')
      .sort((a, b) => (b.unitsSold - a.unitsSold) || (b.velocityRate - a.velocityRate));

    const slowMoving = sellingProducts
      .filter(p => p.segment === 'SLOW_MOVING')
      .sort((a, b) => (a.unitsSold - b.unitsSold) || (b.currentStockQty - a.currentStockQty));

    const noSales = productList
      .filter(p => p.segment === 'NO_SALES')
      .sort((a, b) => b.currentStockQty - a.currentStockQty);

    const segments = {
      FAST_MOVING: fastMoving,
      NORMAL: sellingProducts.filter(p => p.segment === 'NORMAL'),
      SLOW_MOVING: slowMoving,
      NO_SALES: noSales
    };

    return {
      summary: {
        totalProducts: productList.length,
        fastMovingCount: segments.FAST_MOVING.length,
        normalCount: segments.NORMAL.length,
        slowMovingCount: segments.SLOW_MOVING.length,
        noSalesCount: segments.NO_SALES.length,
        totalUnitsSold: salesResults.reduce((acc, s) => acc + (s.unitsSold || 0), 0)
      },
      fastMovingTop: segments.FAST_MOVING.slice(0, 15),
      slowMovingTop: segments.SLOW_MOVING.slice(0, 15),
      noSalesTop: segments.NO_SALES.slice(0, 15)
    };
  },

  /**
   * 3. Stock Risk Indicators (Effective batch-aware stock + centralized LOW_STOCK_THRESHOLD)
   */
  async getStockRiskIndicators(tenantId: string | mongoose.Types.ObjectId) {
    const tId = toObjectId(tenantId);
    const threshold = Number(LOW_STOCK_THRESHOLD) || 5;
    const tenant = await Admin.findById(tId).select('preferences').lean();
    const enableBatchTracking = tenant?.preferences?.enableBatchTracking === true;

    const products = await Product.aggregate([
      { $match: { tenantId: tId, isActive: true } },
      ...(buildEffectiveStockAggregation(tId, enableBatchTracking) as any[]),
      {
        $project: {
          _id: 1,
          productName: 1,
          hsnCode: 1,
          manufacturer: 1,
          unit: 1,
          effectiveStockQty: 1,
          rate: 1,
          newMRP: 1
        }
      }
    ]);

    let outOfStockCount = 0;
    let lowStockCount = 0;
    let healthyCount = 0;
    let totalStockUnits = 0;

    const outOfStockItems: any[] = [];
    const lowStockItems: any[] = [];
    const healthyItems: any[] = [];

    products.forEach((p: any) => {
      const qty = p.effectiveStockQty ?? 0;
      totalStockUnits += qty;

      const itemData = {
        productId: p._id,
        productName: p.productName,
        hsnCode: p.hsnCode || '',
        manufacturer: p.manufacturer || '',
        unit: p.unit || 'Pieces',
        currentStockQty: qty,
        rate: p.rate || 0,
        newMRP: p.newMRP || 0
      };

      if (qty <= 0) {
        outOfStockCount++;
        outOfStockItems.push({ ...itemData, risk: 'OUT_OF_STOCK' });
      } else if (qty <= threshold) {
        lowStockCount++;
        lowStockItems.push({ ...itemData, risk: 'LOW_STOCK' });
      } else {
        healthyCount++;
        healthyItems.push({ ...itemData, risk: 'HEALTHY' });
      }
    });

    outOfStockItems.sort((a, b) => a.productName.localeCompare(b.productName));
    lowStockItems.sort((a, b) => (a.currentStockQty - b.currentStockQty) || a.productName.localeCompare(b.productName));
    healthyItems.sort((a, b) => (b.currentStockQty - a.currentStockQty) || a.productName.localeCompare(b.productName));

    return {
      summary: {
        totalProducts: products.length,
        totalStockUnits,
        outOfStockCount,
        lowStockCount,
        healthyCount
      },
      outOfStockItems: outOfStockItems.slice(0, 100),
      lowStockItems: lowStockItems.slice(0, 100),
      healthyItems: healthyItems.slice(0, 100)
    };
  },

  /**
   * 4. Supplier Procurement Activity
   * Uses $totals.grandTotal / $totals.totalGST and avoids 16MB $push: '$items' via two-stage aggregation.
   */
  async getSupplierProcurementActivity(tenantId: string | mongoose.Types.ObjectId, filter: AnalyticsFilter) {
    const tId = toObjectId(tenantId);

    const purchaseMatch: any = {
      tenantId: tId,
      status: 'COMPLETED'
    };

    if (filter.dateFrom || filter.dateTo) {
      purchaseMatch.purchaseDate = {};
      if (filter.dateFrom) {
        const start = parseISTDateBoundary(filter.dateFrom, false);
        if (start) purchaseMatch.purchaseDate.$gte = start;
      }
      if (filter.dateTo) {
        const end = parseISTDateBoundary(filter.dateTo, true);
        if (end) purchaseMatch.purchaseDate.$lte = end;
      }
      if (Object.keys(purchaseMatch.purchaseDate).length === 0) {
        delete purchaseMatch.purchaseDate;
      }
    }

    const [orderStats, qtyStats] = await Promise.all([
      Purchase.aggregate([
        { $match: purchaseMatch },
        {
          $group: {
            _id: '$supplierId',
            orderCount: { $sum: 1 },
            totalAmount: { $sum: { $ifNull: ['$totals.grandTotal', 0] } },
            totalTax: { $sum: { $ifNull: ['$totals.totalGST', 0] } },
            lastPurchaseDate: { $max: '$purchaseDate' }
          }
        },
        {
          $lookup: {
            from: 'suppliers',
            localField: '_id',
            foreignField: '_id',
            as: 'supplier'
          }
        },
        { $unwind: { path: '$supplier', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            supplierId: '$_id',
            supplierName: { $ifNull: ['$supplier.name', 'Unknown Supplier'] },
            supplierPhone: { $ifNull: ['$supplier.phone', ''] },
            supplierGstin: { $ifNull: ['$supplier.gstin', ''] },
            orderCount: 1,
            totalAmount: { $round: ['$totalAmount', 2] },
            totalTax: { $round: ['$totalTax', 2] },
            lastPurchaseDate: 1,
            _id: 0
          }
        },
        { $sort: { totalAmount: -1 } }
      ]),
      Purchase.aggregate([
        { $match: purchaseMatch },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$supplierId',
            baseQuantity: { $sum: { $ifNull: ['$items.quantity', 0] } },
            freeQuantity: { $sum: { $ifNull: ['$items.freeQuantity', 0] } }
          }
        }
      ])
    ]);

    const qtyMap = new Map<string, { baseQuantity: number; freeQuantity: number }>();
    qtyStats.forEach((q: any) => {
      if (q._id) {
        qtyMap.set(q._id.toString(), {
          baseQuantity: q.baseQuantity || 0,
          freeQuantity: q.freeQuantity || 0
        });
      }
    });

    const suppliers = orderStats.map((s: any) => {
      const q = qtyMap.get(String(s.supplierId)) || { baseQuantity: 0, freeQuantity: 0 };
      return {
        supplierId: s.supplierId,
        supplierName: s.supplierName,
        supplierPhone: s.supplierPhone,
        supplierGstin: s.supplierGstin,
        orderCount: s.orderCount,
        totalAmount: s.totalAmount,
        totalTax: s.totalTax,
        baseQuantity: q.baseQuantity,
        freeQuantity: q.freeQuantity,
        receivedQuantity: q.baseQuantity + q.freeQuantity,
        lastPurchaseDate: s.lastPurchaseDate
      };
    });

    const totalOrders = suppliers.reduce((acc, s) => acc + s.orderCount, 0);
    const totalPurchasedValue = Math.round((suppliers.reduce((acc, s) => acc + s.totalAmount, 0) + 1e-10) * 100) / 100;
    const totalPhysicalQuantity = suppliers.reduce((acc, s) => acc + s.receivedQuantity, 0);

    return {
      summary: {
        activeSuppliersCount: suppliers.length,
        totalOrders,
        totalPurchasedValue,
        totalPhysicalQuantity
      },
      suppliers
    };
  }
};
