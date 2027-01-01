const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const Customer = require('../models/Customer');
const CreditNote = require('../models/CreditNote');
const ManualEntry = require('../models/ManualEntry');
const getTenantId = require('../utils/getTenantId');

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const getISTBoundaries = (now = new Date()) => {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  const d = shifted.getUTCDate();
  const todayStartMs = Date.UTC(y, m, d, 0, 0, 0, 0) - IST_OFFSET_MS;
  return {
    now,
    thirtyDaysAgo: new Date(todayStartMs - 30 * DAY_MS),
    sixtyDaysAgo: new Date(todayStartMs - 60 * DAY_MS),
    ninetyDaysAgo: new Date(todayStartMs - 90 * DAY_MS),
    startOfMonth: new Date(Date.UTC(y, m, 1, 0, 0, 0, 0) - IST_OFFSET_MS)
  };
};

// Round to 2 decimal places safely (avoids JS floating point drift)
const round2 = (n) => {
  const num = Number(n) || 0;
  return Math.sign(num) * Math.round((Math.abs(num) + Number.EPSILON) * 100) / 100;
};

// @desc    Get outstanding report - customers with pending amounts
// @route   GET /api/reports/outstanding
// @access  Private
exports.getOutstandingReport = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;
    const { thirtyDaysAgo } = getISTBoundaries();

    const unpaidFilter = {
      tenantId,
      paymentStatus: { $in: ['Unpaid', 'Partial'] },
      status: { $ne: 'Cancelled' }
    };

    // Three separate aggregations + merge per customer in JS
    const [customerOutstanding, manualEntryOutstanding, creditNoteTotals] = await Promise.all([
      // Aggregation 1: Group unpaid invoices by customer
      Invoice.aggregate([
        { $match: unpaidFilter },
        { $addFields: { remaining: { $round: [{ $subtract: [{ $ifNull: ['$totals.netTotal', 0] }, { $ifNull: ['$paidAmount', 0] }] }, 2] } } },
        { $match: { remaining: { $gt: 0.01 } } },
        { $group: {
          _id: '$customer._id',
          customerName: { $first: '$customer.customerName' },
          phone: { $first: '$customer.phone' },
          address: { $first: '$customer.address' },
          outstandingBalance: { $sum: '$remaining' },
          invoiceCount: { $sum: 1 },
          overdueAmount: { $sum: {
            $cond: [{ $lt: ['$invoiceDate', thirtyDaysAgo] }, '$remaining', 0]
          }}
        }},
        { $sort: { outstandingBalance: -1, _id: 1 } }
      ]),

      // Aggregation 2: Unpaid Credit opening_balance and manual_bill entries per customer
      ManualEntry.aggregate([
        {
          $match: {
            tenantId,
            entryType: { $in: ['opening_balance', 'manual_bill'] },
            paymentType: 'Credit'
          }
        },
        {
          $addFields: {
            remaining: {
              $round: [{ $subtract: [{ $ifNull: ['$amount', 0] }, { $ifNull: ['$paidAmount', 0] }] }, 2]
            }
          }
        },
        { $match: { remaining: { $gt: 0.01 } } },
        {
          $group: {
            _id: '$customer',
            manualOutstanding: { $sum: '$remaining' },
            manualOverdue: {
              $sum: {
                $cond: [{ $lt: ['$entryDate', thirtyDaysAgo] }, '$remaining', 0]
              }
            }
          }
        }
      ]),

      // Aggregation 3: Active (non-cancelled) credit note totals per customer
      CreditNote.aggregate([
        { $match: { tenantId, status: { $ne: 'CANCELLED' } } },
        { $group: { _id: '$customer._id', total: { $sum: { $ifNull: ['$totals.netTotal', 0] } } } }
      ])
    ]);

    const creditMap = new Map(
      creditNoteTotals.filter(cn => cn._id).map(cn => [cn._id.toString(), Number(cn.total) || 0])
    );
    const customerMap = new Map();

    for (const c of customerOutstanding) {
      if (!c._id) continue;
      customerMap.set(c._id.toString(), {
        _id: c._id,
        customerName: c.customerName || 'Unknown',
        phone: c.phone || '',
        address: c.address || '',
        rawOutstanding: Number(c.outstandingBalance) || 0,
        rawOverdue: Number(c.overdueAmount) || 0,
        invoiceCount: Number(c.invoiceCount) || 0
      });
    }

    const missingCustomerIds = [];
    for (const me of manualEntryOutstanding) {
      if (!me._id) continue;
      const key = me._id.toString();
      if (customerMap.has(key)) {
        const entry = customerMap.get(key);
        entry.rawOutstanding += Number(me.manualOutstanding) || 0;
        entry.rawOverdue += Number(me.manualOverdue) || 0;
      } else {
        missingCustomerIds.push(me._id);
        customerMap.set(key, {
          _id: me._id,
          customerName: 'Unknown',
          phone: '',
          address: '',
          rawOutstanding: Number(me.manualOutstanding) || 0,
          rawOverdue: Number(me.manualOverdue) || 0,
          invoiceCount: 0
        });
      }
    }

    if (missingCustomerIds.length > 0) {
      const custDocs = await Customer.find({ tenantId, _id: { $in: missingCustomerIds } })
        .select('customerName phone address')
        .lean();
      for (const cd of custDocs) {
        const entry = customerMap.get(cd._id.toString());
        if (entry) {
          entry.customerName = cd.customerName || 'Unknown';
          entry.phone = cd.phone || '';
          entry.address = cd.address || '';
        }
      }
    }

    // Subtract Credit Notes PER CUSTOMER (never letting excess credit wipe out another customer's debt)
    const allCustomers = Array.from(customerMap.values()).map(c => {
      const cnTotal = creditMap.get(c._id.toString()) || 0;
      const netOutstanding = round2(Math.max(0, c.rawOutstanding - cnTotal));
      const netOverdue = round2(Math.min(netOutstanding, Math.max(0, c.rawOverdue)));
      return {
        _id: c._id,
        customerName: c.customerName,
        phone: c.phone,
        address: c.address,
        outstandingBalance: netOutstanding,
        overdueAmount: netOverdue,
        invoiceCount: c.invoiceCount
      };
    }).filter(c => c.outstandingBalance > 0)
      .sort((a, b) => (b.outstandingBalance - a.outstandingBalance) || String(a._id).localeCompare(String(b._id)));

    // Summary stats from ALL customers (not just current page)
    const totalOutstanding = round2(allCustomers.reduce((sum, c) => sum + c.outstandingBalance, 0));
    const customersWithDues = allCustomers.length;
    const overdueAmount = round2(Math.min(
      totalOutstanding,
      allCustomers.reduce((sum, c) => sum + c.overdueAmount, 0)
    ));

    // Paginate customers
    const customers = allCustomers.slice(skip, skip + limit).map(({ overdueAmount: _ov, ...rest }) => rest);

    res.status(200).json({
      success: true,
      summary: {
        totalOutstanding,
        overdueAmount,
        customersWithDues
      },
      customers,
      page,
      total: customersWithDues,
      hasMore: skip + limit < customersWithDues
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get ageing report - breakdown by days overdue
// @route   GET /api/reports/ageing
// @access  Private
exports.getAgeingReport = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const { thirtyDaysAgo, sixtyDaysAgo, ninetyDaysAgo } = getISTBoundaries();

    const unpaidFilter = {
      tenantId,
      paymentStatus: { $in: ['Unpaid', 'Partial'] },
      status: { $ne: 'Cancelled' }
    };

    // Same formula: remaining = totals.netTotal - (paidAmount || 0)
    // Round to 2 decimals to avoid floating-point ghost entries (e.g. 0.004 showing as ₹0.00)
    const remainingExpr = { $round: [{ $subtract: ['$totals.netTotal', { $ifNull: ['$paidAmount', 0] }] }, 2] };

    // Two parallel aggregations
    const [bucketSummaries, paginatedInvoices] = await Promise.all([
      // 1. Bucket summaries — same thresholds as before (30/60/90 days)
      Invoice.aggregate([
        { $match: unpaidFilter },
        { $addFields: { remaining: remainingExpr } },
        { $match: { remaining: { $gt: 0.01 } } },
        { $addFields: {
          bucket: { $switch: {
            branches: [
              { case: { $gte: ['$invoiceDate', thirtyDaysAgo] }, then: 'current' },
              { case: { $gte: ['$invoiceDate', sixtyDaysAgo] }, then: 'overdue30' },
              { case: { $gte: ['$invoiceDate', ninetyDaysAgo] }, then: 'overdue60' }
            ],
            default: 'overdue90'
          }}
        }},
        { $group: {
          _id: '$bucket',
          amount: { $sum: '$remaining' },
          count: { $sum: 1 }
        }}
      ]),

      // 2. Paginated invoice list (oldest first = most overdue)
      Invoice.aggregate([
        { $match: unpaidFilter },
        { $addFields: { remaining: remainingExpr } },
        { $match: { remaining: { $gt: 0.01 } } },
        { $project: {
          invoiceNumber: 1,
          invoiceDate: 1,
          'customer.customerName': 1,
          'customer._id': 1,
          'totals.netTotal': 1,
          paidAmount: 1,
          remaining: 1
        }},
        { $sort: { invoiceDate: 1, _id: 1 } },
        { $skip: skip },
        { $limit: limit }
      ])
    ]);

    // Build buckets — same keys and labels as before
    const bucketLabels = {
      current: '0-30 Days',
      overdue30: '31-60 Days',
      overdue60: '61-90 Days',
      overdue90: '90+ Days'
    };

    const buckets = {};
    for (const [key, label] of Object.entries(bucketLabels)) {
      const summary = bucketSummaries.find(b => b._id === key);
      buckets[key] = {
        label,
        amount: summary?.amount || 0,
        count: summary?.count || 0
      };
    }

    // Totals from bucket summaries — rounded safely
    const totalAmount = round2(Object.values(buckets).reduce((sum, b) => sum + b.amount, 0));
    const totalCount = Object.values(buckets).reduce((sum, b) => sum + b.count, 0);

    // Map invoices to same shape the frontend expects
    const invoices = paginatedInvoices.map(inv => ({
      _id: inv._id,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate,
      customerName: inv.customer?.customerName || 'Unknown',
      customerId: inv.customer?._id || null,
      totalAmount: round2(inv.totals?.netTotal || 0),
      paidAmount: round2(inv.paidAmount || 0),
      remainingAmount: round2(inv.remaining || 0)
    }));

    res.status(200).json({
      success: true,
      summary: {
        totalAmount,
        totalCount
      },
      buckets,
      invoices,
      page,
      total: totalCount,
      hasMore: page * limit < totalCount
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get credit dashboard stats
// @route   GET /api/reports/credit-stats
// @access  Private
exports.getCreditStats = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const { thirtyDaysAgo, startOfMonth } = getISTBoundaries();

    const unpaidFilter = {
      tenantId,
      paymentStatus: { $in: ['Unpaid', 'Partial'] },
      status: { $ne: 'Cancelled' }
    };

    // Per-customer aggregations so Credit Note excess never cancels another customer's debt
    const [customerInvoiceStats, manualEntryStats, paymentsThisMonth, meThisMonth, creditNotesByCustomer] = await Promise.all([
      Invoice.aggregate([
        { $match: unpaidFilter },
        { $project: {
          remaining: { $round: [{ $subtract: [{ $ifNull: ['$totals.netTotal', 0] }, { $ifNull: ['$paidAmount', 0] }] }, 2] },
          invoiceDate: 1,
          customerId: '$customer._id'
        }},
        { $match: { remaining: { $gt: 0.01 } } },
        { $group: {
          _id: '$customerId',
          outstanding: { $sum: '$remaining' },
          overdue: { $sum: {
            $cond: [{ $lt: ['$invoiceDate', thirtyDaysAgo] }, '$remaining', 0]
          }}
        }}
      ]),

      ManualEntry.aggregate([
        {
          $match: {
            tenantId,
            entryType: { $in: ['opening_balance', 'manual_bill'] },
            paymentType: 'Credit'
          }
        },
        {
          $addFields: {
            remaining: {
              $round: [{ $subtract: [{ $ifNull: ['$amount', 0] }, { $ifNull: ['$paidAmount', 0] }] }, 2]
            }
          }
        },
        { $match: { remaining: { $gt: 0.01 } } },
        {
          $group: {
            _id: '$customer',
            outstanding: { $sum: '$remaining' },
            overdue: {
              $sum: {
                $cond: [{ $lt: ['$entryDate', thirtyDaysAgo] }, '$remaining', 0]
              }
            }
          }
        }
      ]),

      // Payments this month
      Payment.aggregate([
        { $match: { tenantId, paymentDate: { $gte: startOfMonth } } },
        { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }
      ]),

      // ManualEntry adjustments this month (payment_adjustment + credit_adjustment)
      ManualEntry.aggregate([
        { $match: { tenantId, entryType: { $in: ['payment_adjustment', 'credit_adjustment'] }, entryDate: { $gte: startOfMonth } } },
        { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }
      ]),

      // Active (non-cancelled) credit notes grouped per customer
      CreditNote.aggregate([
        { $match: { tenantId, status: { $ne: 'CANCELLED' } } },
        { $group: { _id: '$customer._id', total: { $sum: { $ifNull: ['$totals.netTotal', 0] } } } }
      ])
    ]);

    const creditMap = new Map(
      creditNotesByCustomer.filter(c => c._id).map(c => [c._id.toString(), Number(c.total) || 0])
    );
    const byCustomer = new Map();

    for (const row of customerInvoiceStats) {
      if (!row._id) continue;
      byCustomer.set(row._id.toString(), {
        outstanding: Number(row.outstanding) || 0,
        overdue: Number(row.overdue) || 0
      });
    }
    for (const row of manualEntryStats) {
      if (!row._id) continue;
      const key = row._id.toString();
      const prev = byCustomer.get(key) || { outstanding: 0, overdue: 0 };
      prev.outstanding += Number(row.outstanding) || 0;
      prev.overdue += Number(row.overdue) || 0;
      byCustomer.set(key, prev);
    }

    let totalOutstanding = 0;
    let overdueAmount = 0;
    let customersWithDues = 0;

    for (const [custId, data] of byCustomer.entries()) {
      const cn = creditMap.get(custId) || 0;
      const netOut = round2(Math.max(0, data.outstanding - cn));
      if (netOut > 0) {
        customersWithDues += 1;
        totalOutstanding += netOut;
        overdueAmount += round2(Math.min(netOut, Math.max(0, data.overdue)));
      }
    }

    totalOutstanding = round2(totalOutstanding);
    overdueAmount = round2(Math.min(totalOutstanding, overdueAmount));

    // Combine Payment + ManualEntry for total collections this month
    const combinedPaymentsTotal = round2((paymentsThisMonth[0]?.total || 0) + (meThisMonth[0]?.total || 0));
    const combinedPaymentsCount = (paymentsThisMonth[0]?.count || 0) + (meThisMonth[0]?.count || 0);

    res.status(200).json({
      success: true,
      stats: {
        totalOutstanding,
        overdueAmount,
        customersWithDues,
        paymentsThisMonth: combinedPaymentsTotal,
        paymentsThisMonthCount: combinedPaymentsCount
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get recent payments
// @route   GET /api/reports/recent-payments
// @access  Private
exports.getRecentPayments = async (req, res, next) => {
  try {
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const tenantId = getTenantId(req);

    const payments = await Payment.find({ tenantId })
      .populate('customer', 'customerName phone')
      .sort({ createdAt: -1 })
      .limit(limit);

    res.status(200).json({
      success: true,
      count: payments.length,
      payments
    });
  } catch (error) {
    next(error);
  }
};
