import mongoose from 'mongoose';
import { getPreviousPeriod } from '../utils/dateUtils';
const Invoice = require('../../../../models/Invoice');
const Payment = require('../../../../models/Payment');
const CreditNote = require('../../../../models/CreditNote');
const ManualEntry = require('../../../../models/ManualEntry');

// ManualEntry types that represent actual cash/payment collections
const COLLECTION_ENTRY_TYPES = ['payment_adjustment', 'credit_adjustment'];

const round2 = (n: number): number => {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.sign(num) * Math.round((Math.abs(num) + 1e-10) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
};

export class SalesAnalyticsService {
  /**
   * Retrieves high-level overview metrics with previous period comparisons.
   */
  static async getOverview(tenantId: mongoose.Types.ObjectId | string, start: Date, end: Date) {
    const prevRange = getPreviousPeriod(start, end);
    const tenantObjectId = new mongoose.Types.ObjectId(tenantId.toString());

    // 1. Current Period Invoices (Revenue & Avg)
    const currentInvoiceAgg = await Invoice.aggregate([
      { 
        $match: { 
          tenantId: tenantObjectId, 
          invoiceDate: { $gte: start, $lte: end },
          status: { $ne: 'Cancelled' }
        } 
      },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$totals.netTotal' },
          totalInvoices: { $sum: 1 },
          avgInvoiceValue: { $avg: '$totals.netTotal' }
        }
      }
    ]);

    // 2. Previous Period Invoices
    const prevInvoiceAgg = await Invoice.aggregate([
      { 
        $match: { 
          tenantId: tenantObjectId, 
          invoiceDate: { $gte: prevRange.start, $lte: prevRange.end },
          status: { $ne: 'Cancelled' }
        } 
      },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$totals.netTotal' },
          totalInvoices: { $sum: 1 }
        }
      }
    ]);

    // 3. Current Period Collections (Payments + ManualEntry adjustments)
    const [currentPaymentColAgg, currentMeColAgg] = await Promise.all([
      Payment.aggregate([
        { $match: { tenantId: tenantObjectId, paymentDate: { $gte: start, $lte: end } } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]),
      ManualEntry.aggregate([
        { $match: { tenantId: tenantObjectId, entryType: { $in: COLLECTION_ENTRY_TYPES }, entryDate: { $gte: start, $lte: end } } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ])
    ]);

    // 4. Previous Period Collections (Payments + ManualEntry adjustments)
    const [prevPaymentColAgg, prevMeColAgg] = await Promise.all([
      Payment.aggregate([
        { $match: { tenantId: tenantObjectId, paymentDate: { $gte: prevRange.start, $lte: prevRange.end } } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]),
      ManualEntry.aggregate([
        { $match: { tenantId: tenantObjectId, entryType: { $in: COLLECTION_ENTRY_TYPES }, entryDate: { $gte: prevRange.start, $lte: prevRange.end } } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ])
    ]);

    // Combine Payment + ManualEntry collection totals
    const currentCollectionsAgg = [{ totalCollections: (currentPaymentColAgg[0]?.total || 0) + (currentMeColAgg[0]?.total || 0) }];
    const prevCollectionsAgg = [{ totalCollections: (prevPaymentColAgg[0]?.total || 0) + (prevMeColAgg[0]?.total || 0) }];

    // 5. Total Outstanding (All time, Unpaid/Partial Invoices + Credit ManualEntries, net of Credit Notes per customer)
    // Matches reportsController.js (getOutstandingReport / getCreditStats) for 100% paisa parity.
    const [outstandingInvoiceAgg, outstandingManualAgg, outstandingCreditNoteAgg] = await Promise.all([
      Invoice.aggregate([
        {
          $match: {
            tenantId: tenantObjectId,
            status: { $ne: 'Cancelled' },
            paymentStatus: { $in: ['Unpaid', 'Partial'] }
          }
        },
        {
          $addFields: {
            remaining: {
              $round: [
                {
                  $subtract: [
                    { $ifNull: ['$totals.netTotal', 0] },
                    { $ifNull: ['$paidAmount', 0] }
                  ]
                },
                2
              ]
            }
          }
        },
        { $match: { remaining: { $gt: 0.01 } } },
        {
          $group: {
            _id: '$customer._id',
            outstanding: { $sum: '$remaining' }
          }
        }
      ]),
      ManualEntry.aggregate([
        {
          $match: {
            tenantId: tenantObjectId,
            entryType: { $in: ['opening_balance', 'manual_bill'] },
            paymentType: 'Credit'
          }
        },
        {
          $addFields: {
            remaining: {
              $round: [
                {
                  $subtract: [
                    { $ifNull: ['$amount', 0] },
                    { $ifNull: ['$paidAmount', 0] }
                  ]
                },
                2
              ]
            }
          }
        },
        { $match: { remaining: { $gt: 0.01 } } },
        {
          $group: {
            _id: '$customer',
            outstanding: { $sum: '$remaining' }
          }
        }
      ]),
      CreditNote.aggregate([
        { $match: { tenantId: tenantObjectId, status: { $ne: 'CANCELLED' } } },
        {
          $group: {
            _id: '$customer._id',
            total: { $sum: { $ifNull: ['$totals.netTotal', 0] } }
          }
        }
      ])
    ]);

    const creditByCustomer = new Map<string, number>(
      outstandingCreditNoteAgg
        .filter((row: any) => row._id)
        .map((row: any) => [String(row._id), Number(row.total) || 0])
    );
    const dueByCustomer = new Map<string, number>();

    for (const row of outstandingInvoiceAgg) {
      if (!row._id) continue;
      const key = String(row._id);
      dueByCustomer.set(key, (dueByCustomer.get(key) || 0) + (Number(row.outstanding) || 0));
    }
    for (const row of outstandingManualAgg) {
      if (!row._id) continue;
      const key = String(row._id);
      dueByCustomer.set(key, (dueByCustomer.get(key) || 0) + (Number(row.outstanding) || 0));
    }

    let totalOutstanding = 0;
    for (const [custId, rawDue] of dueByCustomer.entries()) {
      const cnTotal = creditByCustomer.get(custId) || 0;
      const netDue = round2(Math.max(0, rawDue - cnTotal));
      totalOutstanding = round2(totalOutstanding + netDue);
    }

    // 6. Current Period Active Credit Notes
    const creditNotesAgg = await CreditNote.aggregate([
      { 
        $match: { 
          tenantId: tenantObjectId,
          status: { $ne: 'CANCELLED' },
          $or: [
            { creditNoteDate: { $gte: start, $lte: end } },
            { creditNoteDate: { $exists: false }, createdAt: { $gte: start, $lte: end } },
            { creditNoteDate: null, createdAt: { $gte: start, $lte: end } }
          ]
        } 
      },
      {
        $group: {
          _id: null,
          totalCreditNotes: { $sum: '$totals.netTotal' }
        }
      }
    ]);

    // Extract values safely
    const currentInvoiceData = currentInvoiceAgg[0] || { totalRevenue: 0, totalInvoices: 0, avgInvoiceValue: 0 };
    const prevInvoiceData = prevInvoiceAgg[0] || { totalRevenue: 0, totalInvoices: 0 };
    const currentColData = currentCollectionsAgg[0] || { totalCollections: 0 };
    const prevColData = prevCollectionsAgg[0] || { totalCollections: 0 };
    
    // Calculate Growths
    const calcGrowth = (current: number, previous: number) => {
      if (previous === 0) return current > 0 ? 100 : 0;
      return Number((((current - previous) / previous) * 100).toFixed(2));
    };

    return {
      totalRevenue: currentInvoiceData.totalRevenue,
      totalInvoices: currentInvoiceData.totalInvoices,
      avgInvoiceValue: currentInvoiceData.avgInvoiceValue || 0,
      totalCollections: currentColData.totalCollections,
      totalOutstanding,
      totalCreditNotes: creditNotesAgg[0]?.totalCreditNotes || 0,
      growth: {
        revenue: calcGrowth(currentInvoiceData.totalRevenue, prevInvoiceData.totalRevenue),
        invoices: calcGrowth(currentInvoiceData.totalInvoices, prevInvoiceData.totalInvoices),
        collections: calcGrowth(currentColData.totalCollections, prevColData.totalCollections)
      }
    };
  }

  /**
   * Get Monthly sales trend for a given year
   */
  static async getMonthlySales(tenantId: mongoose.Types.ObjectId | string, year: number) {
    const start = new Date(`${year}-01-01T00:00:00.000+05:30`);
    const end = new Date(`${year}-12-31T23:59:59.999+05:30`);
    const tenantObjectId = new mongoose.Types.ObjectId(tenantId.toString());

    const [invoiceAgg, paymentAgg, meAgg] = await Promise.all([
      Invoice.aggregate([
        { 
          $match: { 
            tenantId: tenantObjectId, 
            invoiceDate: { $gte: start, $lte: end },
            status: { $ne: 'Cancelled' }
          } 
        },
        {
          $group: {
            _id: { 
              month: { $month: { date: '$invoiceDate', timezone: 'Asia/Kolkata' } }, 
              year: { $year: { date: '$invoiceDate', timezone: 'Asia/Kolkata' } } 
            },
            revenue: { $sum: '$totals.netTotal' },
            invoiceCount: { $sum: 1 }
          }
        },
        { $sort: { '_id.month': 1 } }
      ]),
      Payment.aggregate([
        { 
          $match: { 
            tenantId: tenantObjectId, 
            paymentDate: { $gte: start, $lte: end }
          } 
        },
        {
          $group: {
            _id: { 
              month: { $month: { date: '$paymentDate', timezone: 'Asia/Kolkata' } }, 
              year: { $year: { date: '$paymentDate', timezone: 'Asia/Kolkata' } } 
            },
            collections: { $sum: '$amount' }
          }
        },
        { $sort: { '_id.month': 1 } }
      ]),
      ManualEntry.aggregate([
        {
          $match: {
            tenantId: tenantObjectId,
            entryType: { $in: COLLECTION_ENTRY_TYPES },
            entryDate: { $gte: start, $lte: end }
          }
        },
        {
          $group: {
            _id: {
              month: { $month: { date: '$entryDate', timezone: 'Asia/Kolkata' } },
              year: { $year: { date: '$entryDate', timezone: 'Asia/Kolkata' } }
            },
            collections: { $sum: '$amount' }
          }
        },
        { $sort: { '_id.month': 1 } }
      ])
    ]);

    // Fill in missing months with 0
    const results = Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      year,
      revenue: 0,
      invoiceCount: 0,
      collections: 0
    }));

    invoiceAgg.forEach((item: any) => {
      if (item._id.year !== year) return;
      const idx = item._id.month - 1;
      if (results[idx]) {
        results[idx].revenue = item.revenue;
        results[idx].invoiceCount = item.invoiceCount;
      }
    });

    // Merge Payment + ManualEntry collections into monthly totals
    paymentAgg.forEach((item: any) => {
      if (item._id.year !== year) return;
      const idx = item._id.month - 1;
      if (results[idx]) {
        results[idx].collections += item.collections;
      }
    });

    meAgg.forEach((item: any) => {
      if (item._id.year !== year) return;
      const idx = item._id.month - 1;
      if (results[idx]) {
        results[idx].collections += item.collections;
      }
    });

    return results;
  }

  /**
   * Get Daily sales for a given date range
   */
  static async getDailySales(tenantId: mongoose.Types.ObjectId | string, start: Date, end: Date) {
    const tenantObjectId = new mongoose.Types.ObjectId(tenantId.toString());

    // Run both aggregations in parallel
    const [invoiceAgg, paymentAgg, meAgg] = await Promise.all([
      Invoice.aggregate([
        { 
          $match: { 
            tenantId: tenantObjectId, 
            invoiceDate: { $gte: start, $lte: end },
            status: { $ne: 'Cancelled' }
          } 
        },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$invoiceDate", timezone: "Asia/Kolkata" } },
            revenue: { $sum: '$totals.netTotal' },
            invoiceCount: { $sum: 1 }
          }
        },
        { $sort: { '_id': 1 } }
      ]),
      Payment.aggregate([
        { 
          $match: { 
            tenantId: tenantObjectId, 
            paymentDate: { $gte: start, $lte: end }
          } 
        },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$paymentDate", timezone: "Asia/Kolkata" } },
            collections: { $sum: '$amount' }
          }
        },
        { $sort: { '_id': 1 } }
      ]),
      ManualEntry.aggregate([
        {
          $match: {
            tenantId: tenantObjectId,
            entryType: { $in: COLLECTION_ENTRY_TYPES },
            entryDate: { $gte: start, $lte: end }
          }
        },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$entryDate", timezone: "Asia/Kolkata" } },
            collections: { $sum: '$amount' }
          }
        },
        { $sort: { '_id': 1 } }
      ])
    ]);

    // Build a map of all dates from all datasets
    const dateMap = new Map<string, { revenue: number; invoiceCount: number; collections: number }>();

    invoiceAgg.forEach((a: any) => {
      dateMap.set(a._id, { revenue: a.revenue, invoiceCount: a.invoiceCount, collections: 0 });
    });

    // Merge Payment collections
    paymentAgg.forEach((a: any) => {
      const existing = dateMap.get(a._id);
      if (existing) {
        existing.collections += a.collections;
      } else {
        dateMap.set(a._id, { revenue: 0, invoiceCount: 0, collections: a.collections });
      }
    });

    // Merge ManualEntry collections
    meAgg.forEach((a: any) => {
      const existing = dateMap.get(a._id);
      if (existing) {
        existing.collections += a.collections;
      } else {
        dateMap.set(a._id, { revenue: 0, invoiceCount: 0, collections: a.collections });
      }
    });

    // Sort by date and return
    return Array.from(dateMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, data]) => ({
        date,
        revenue: data.revenue,
        invoiceCount: data.invoiceCount,
        collections: data.collections
      }));
  }

  /**
   * Get Yearly sales trend
   */
  static async getYearlySales(tenantId: mongoose.Types.ObjectId | string) {
    const tenantObjectId = new mongoose.Types.ObjectId(tenantId.toString());
    const agg = await Invoice.aggregate([
      { 
        $match: { 
          tenantId: tenantObjectId,
          status: { $ne: 'Cancelled' }
        } 
      },
      {
        $group: {
          _id: { year: { $year: { date: '$invoiceDate', timezone: 'Asia/Kolkata' } } },
          revenue: { $sum: '$totals.netTotal' },
          invoiceCount: { $sum: 1 }
        }
      },
      { $sort: { '_id.year': 1 } }
    ]);

    return agg.map((a: any) => ({
      year: a._id.year,
      revenue: a.revenue,
      invoiceCount: a.invoiceCount
    }));
  }

  /**
   * Top Products by revenue
   */
  static async getTopProducts(tenantId: mongoose.Types.ObjectId | string, start: Date, end: Date, limit: number = 10) {
    const tenantObjectId = new mongoose.Types.ObjectId(tenantId.toString());
    const agg = await Invoice.aggregate([
      { 
        $match: { 
          tenantId: tenantObjectId, 
          invoiceDate: { $gte: start, $lte: end },
          status: { $ne: 'Cancelled' }
        } 
      },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.product._id', // the product reference ObjectId
          productName: { $first: '$items.product.productName' },
          revenue: { $sum: '$items.totalAmount' },
          quantitySold: { $sum: '$items.quantitySold' },
          freeQuantity: { $sum: { $ifNull: ['$items.freeQuantity', 0] } }
        }
      },
      { $sort: { revenue: -1, _id: 1 } },
      { $limit: limit }
    ]);

    return agg;
  }

  /**
   * Top Customers by revenue
   */
  static async getTopCustomers(tenantId: mongoose.Types.ObjectId | string, start: Date, end: Date, limit: number = 10) {
    const tenantObjectId = new mongoose.Types.ObjectId(tenantId.toString());
    const agg = await Invoice.aggregate([
      { 
        $match: { 
          tenantId: tenantObjectId, 
          invoiceDate: { $gte: start, $lte: end },
          status: { $ne: 'Cancelled' }
        } 
      },
      {
        $group: {
          _id: '$customer._id', // customer ObjectId
          customerName: { $first: '$customer.customerName' },
          revenue: { $sum: '$totals.netTotal' },
          invoiceCount: { $sum: 1 }
        }
      },
      { $sort: { revenue: -1, _id: 1 } },
      { $limit: limit }
    ]);

    return agg;
  }

  /**
   * Payment trends by method
   */
  static async getPaymentTrends(tenantId: mongoose.Types.ObjectId | string, start: Date, end: Date) {
    const tenantObjectId = new mongoose.Types.ObjectId(tenantId.toString());
    const [paymentAgg, meAgg] = await Promise.all([
      Payment.aggregate([
        { $match: { tenantId: tenantObjectId, paymentDate: { $gte: start, $lte: end } } },
        { $group: { _id: '$paymentMethod', amount: { $sum: '$amount' } } }
      ]),
      ManualEntry.aggregate([
        { $match: { tenantId: tenantObjectId, entryType: { $in: COLLECTION_ENTRY_TYPES }, entryDate: { $gte: start, $lte: end } } },
        { $group: { _id: '$paymentMethod', amount: { $sum: '$amount' } } }
      ])
    ]);

    // Merge Payment + ManualEntry by method
    const methodMap = new Map<string, number>();
    for (const a of paymentAgg) {
      methodMap.set(a._id || 'Cash', (methodMap.get(a._id || 'Cash') || 0) + a.amount);
    }
    for (const a of meAgg) {
      methodMap.set(a._id || 'Cash', (methodMap.get(a._id || 'Cash') || 0) + a.amount);
    }

    return Array.from(methodMap.entries())
      .map(([method, amount]) => ({ method, amount }))
      .sort((a, b) => b.amount - a.amount);
  }
}
