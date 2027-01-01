const Customer = require('../models/Customer');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const CreditNote = require('../models/CreditNote');
const ManualEntry = require('../models/ManualEntry');
const { getAttribution } = require('../middleware/auth');
const { trackActivity, ACTIVITY_TYPES } = require('../utils/activityTracker');
const mongoose = require('mongoose');
const getTenantId = require('../utils/getTenantId');

const { getSearchPattern, buildFuzzyPattern } = require('../utils/searchUtils');
const { buildCustomerFilter } = require('../utils/queryBuilders/buildCustomerFilter');
const { buildCustomerSearchRankingStages } = require('../utils/customerSearchRanking');

const { round } = require('../utils/invoiceCalculator');
const round2 = round;

const parseISTDateBoundary = (dateInput, endOfDay = false) => {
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

// @desc    Get customer ledger (merged financial history)
// @route   GET /api/customers/:id/ledger
// @access  Private
exports.getCustomerLedger = async (req, res, next) => {
  try {
    const customerId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid customer ID'
      });
    }
    const { startDate, endDate, sortOrder, limit = 200, offset = 0 } = req.query;

    const parsedLimit = Math.min(500, Math.max(1, parseInt(limit, 10) || 200));
    const parsedOffset = Math.max(0, parseInt(offset, 10) || 0);

    const objectId = new mongoose.Types.ObjectId(customerId);

    // Verify customer exists
    const tenantId = getTenantId(req);
    const customer = await Customer.findOne({ _id: objectId, tenantId }).lean();
    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found'
      });
    }

    if (customer.isActive === false) {
      return res.status(400).json({
        success: false,
        message: 'Cannot access ledger for inactive customer'
      });
    }

    // --- 1. Compute Opening Balance Using Aggregate ($unionWith) ---
    let openingBalanceDebit = 0;
    let openingBalanceCredit = 0;

    // Parse dates using IST boundaries
    const start = startDate ? parseISTDateBoundary(startDate, false) : null;
    const end = endDate ? (parseISTDateBoundary(endDate, true) || new Date()) : new Date();

    if (start) {
      const openingBalanceResult = await Invoice.aggregate([
        { 
          $match: { 
            tenantId,
            'customer._id': objectId, 
            invoiceDate: { $lt: start }, 
            status: { $ne: 'Cancelled' } 
          } 
        },
        { 
          $project: { _id: 0, debit: { $ifNull: ['$totals.finalTotal', '$totals.netTotal'] }, credit: { $literal: 0 } } 
        },
        {
          $unionWith: {
            coll: 'payments',
            pipeline: [
              { $match: { tenantId, customer: objectId, paymentDate: { $lt: start } } },
              { $project: { _id: 0, debit: { $literal: 0 }, credit: '$amount' } }
            ]
          }
        },
        {
          $unionWith: {
            coll: 'creditnotes',
            pipeline: [
              {
                $match: {
                  tenantId,
                  'customer._id': objectId,
                  status: { $ne: 'CANCELLED' },
                  $or: [
                    { creditNoteDate: { $lt: start } },
                    { creditNoteDate: { $exists: false }, createdAt: { $lt: start } },
                    { creditNoteDate: null, createdAt: { $lt: start } }
                  ]
                }
              },
              { $project: { _id: 0, debit: { $literal: 0 }, credit: '$totals.netTotal' } }
            ]
          }
        },
        {
          $unionWith: {
            coll: 'manualentries',
            pipeline: [
              { $match: { tenantId, customer: objectId, entryDate: { $lt: start } } },
              { 
                $project: { 
                  _id: 0, 
                  debit: { 
                    $cond: [{ $in: ['$entryType', ['opening_balance', 'manual_bill']] }, '$amount', 0] 
                  },
                  credit: { 
                    $cond: [{ $in: ['$entryType', ['payment_adjustment', 'credit_adjustment']] }, '$amount', 0] 
                  }
                } 
              }
            ]
          }
        },
        {
          $group: {
            _id: null,
            totalDebit: { $sum: '$debit' },
            totalCredit: { $sum: '$credit' }
          }
        }
      ]);

      if (openingBalanceResult.length > 0) {
        openingBalanceDebit = openingBalanceResult[0].totalDebit || 0;
        openingBalanceCredit = openingBalanceResult[0].totalCredit || 0;
      }
    }

    // Compute net opening balance 
    const netOpening = openingBalanceDebit - openingBalanceCredit;
    const isOpeningCredit = netOpening < 0;

    // --- 2. Fetch Ledger Entries Using Aggregate ($unionWith) ---
    const dateMatchInvoice = start ? { invoiceDate: { $gte: start, $lte: end } } : { invoiceDate: { $lte: end } };
    const dateMatchPayment = start ? { paymentDate: { $gte: start, $lte: end } } : { paymentDate: { $lte: end } };
    const dateMatchCreditNote = start
      ? {
          $or: [
            { creditNoteDate: { $gte: start, $lte: end } },
            { creditNoteDate: { $exists: false }, createdAt: { $gte: start, $lte: end } },
            { creditNoteDate: null, createdAt: { $gte: start, $lte: end } }
          ]
        }
      : {
          $or: [
            { creditNoteDate: { $lte: end } },
            { creditNoteDate: { $exists: false }, createdAt: { $lte: end } },
            { creditNoteDate: null, createdAt: { $lte: end } }
          ]
        };
    const dateMatchManual = start ? { entryDate: { $gte: start, $lte: end } } : { entryDate: { $lte: end } };

    const ledgerEntries = await Invoice.aggregate([
      // Invoices pipeline
      { 
        $match: { tenantId, 'customer._id': objectId, status: { $ne: 'Cancelled' }, ...dateMatchInvoice } 
      },
      { 
        $project: { 
          date: '$invoiceDate', 
          type: { $literal: 'Invoice' }, 
          debit: { $ifNull: ['$totals.finalTotal', '$totals.netTotal'] }, 
          credit: { $literal: 0 }, 
          ref: '$invoiceNumber', 
          linkId: '$_id', 
          linkType: { $literal: 'invoice' },
          items: '$items' 
        } 
      },
      // Payments union
      {
        $unionWith: {
          coll: 'payments',
          pipeline: [
            { $match: { tenantId, customer: objectId, ...dateMatchPayment } },
            { 
              $lookup: {
                from: 'invoices',
                localField: 'invoice',
                foreignField: '_id',
                as: 'invoiceData'
              }
            },
            {
              $project: { 
                date: '$paymentDate', 
                type: { $literal: 'Payment' }, 
                debit: { $literal: 0 }, 
                credit: '$amount', 
                ref: {
                  $cond: { 
                    if: { $gt: [{ $size: '$invoiceData' }, 0] }, 
                    then: { $arrayElemAt: ['$invoiceData.invoiceNumber', 0] }, 
                    else: '-' 
                  }
                },
                linkId: '$invoice', 
                linkType: { $literal: 'payment' },
                descriptionInfo: { 
                  method: '$paymentMethod', 
                  ref: '$referenceNumber', 
                  notes: '$notes' 
                }
              } 
            }
          ]
        }
      },
      // Credit Notes union (strictly active non-cancelled credit notes)
      {
        $unionWith: {
          coll: 'creditnotes',
          pipeline: [
            { $match: { tenantId, 'customer._id': objectId, status: { $ne: 'CANCELLED' }, ...dateMatchCreditNote } },
            { 
              $project: { 
                date: { $ifNull: ['$creditNoteDate', '$createdAt'] }, 
                type: { $literal: 'Credit Note' }, 
                debit: { $literal: 0 }, 
                credit: '$totals.netTotal', 
                ref: '$creditNoteNumber', 
                linkId: '$_id', 
                linkType: { $literal: 'creditNote' },
                invoiceNumber: '$invoiceNumber'
              } 
            }
          ]
        }
      },
      // Manual Entries union
      {
        $unionWith: {
          coll: 'manualentries',
          pipeline: [
            { $match: { tenantId, customer: objectId, ...dateMatchManual } },
            { 
              $project: { 
                date: '$entryDate', 
                type: {
                  $switch: {
                    branches: [
                      { case: { $eq: ['$entryType', 'opening_balance'] }, then: 'Opening Balance' },
                      { case: { $eq: ['$entryType', 'manual_bill'] }, then: 'Manual Bill' },
                      { case: { $eq: ['$entryType', 'payment_adjustment'] }, then: 'Payment Adjustment' },
                      { case: { $eq: ['$entryType', 'credit_adjustment'] }, then: 'Credit Adjustment' }
                    ],
                    default: '$entryType'
                  }
                }, 
                debit: { 
                  $cond: [{ $in: ['$entryType', ['opening_balance', 'manual_bill']] }, '$amount', 0] 
                },
                credit: { 
                  $cond: [{ $in: ['$entryType', ['payment_adjustment', 'credit_adjustment']] }, '$amount', 0] 
                }, 
                ref: { $concat: ['ME-', { $toUpper: { $substr: [{ $toString: '$_id' }, 18, 6] } }] }, 
                linkId: '$_id', 
                linkType: { $literal: 'manualEntry' },
                descriptionInfo: { 
                  desc: '$description',
                  method: '$paymentMethod'
                }
              } 
            }
          ]
        }
      },
      { $sort: { date: 1, linkType: 1, linkId: 1 } },
      {
        $facet: {
          metadata: [
            { $count: 'totalCount' }
          ],
          periodTotals: [
            {
              $group: {
                _id: null,
                periodDebit: { $sum: '$debit' },
                periodCredit: { $sum: '$credit' }
              }
            }
          ],
          skippedSum: [
            { $limit: parsedOffset > 0 ? parsedOffset : 1 },
            {
              $group: {
                _id: null,
                skippedDebit: { $sum: '$debit' },
                skippedCredit: { $sum: '$credit' }
              }
            }
          ],
          data: [
            { $skip: parsedOffset },
            { $limit: parsedLimit }
          ]
        }
      }
    ]);

    const result = ledgerEntries[0] || { metadata: [], periodTotals: [], skippedSum: [], data: [] };
    const rawData = result.data || [];
    const totalCount = result.metadata[0]?.totalCount || 0;
    const fullPeriodDebit = result.periodTotals?.[0]?.periodDebit || 0;
    const fullPeriodCredit = result.periodTotals?.[0]?.periodCredit || 0;
    
    let skippedDebit = 0;
    let skippedCredit = 0;
    
    if (parsedOffset > 0 && result.skippedSum.length > 0) {
      skippedDebit = result.skippedSum[0].skippedDebit || 0;
      skippedCredit = result.skippedSum[0].skippedCredit || 0;
    }

    // Build ledger array from sorted raw aggregated entries
    const entries = [];

    // Format fields in JS cleanly
    for (const item of rawData) {
      let description = '';
      let mode = '-';

      if (item.type === 'Invoice') {
        const productSummary = (item.items || [])
          .map(i => i.product?.productName || 'Product')
          .slice(0, 3)
          .join(', ');
        const suffix = item.items?.length > 3 ? ` +${item.items.length - 3} more` : '';
        description = productSummary + (suffix || '');
        delete item.items;
      } else if (item.type === 'Payment') {
        const info = item.descriptionInfo || {};
        mode = info.method || 'Cash';
        description = `${info.ref ? 'Ref: ' + info.ref : ''}${info.notes ? ' — ' + info.notes : ''}`.trim() || 'Payment Received';
        delete item.descriptionInfo;
      } else if (item.type === 'Credit Note') {
        description = `Return against ${item.invoiceNumber || 'Unknown'}`;
        delete item.invoiceNumber;
      } else {
        // Manual entry
        const info = item.descriptionInfo || {};
        if (item.type === 'Opening Balance') {
          description = 'Opening balance carried forward from previous records';
        } else {
          description = info.desc || item.type;
        }
        
        if (['Payment Adjustment', 'Opening Balance', 'Manual Bill'].includes(item.type)) {
           mode = info.method || 'Cash';
        }
        
        delete item.descriptionInfo;
      }

      item.description = description || item.type;
      item.mode = mode;
      item.debit = round2(item.debit);
      item.credit = round2(item.credit);

      entries.push(item);
    }

    // --- 3. Compute running balance ---
    let runningBalance = netOpening + (skippedDebit - skippedCredit);

    // If there is an opening balance, inject it as the first row natively
    // We only show the Opening Balance row on the FIRST page (offset === 0)
    if (start && netOpening !== 0 && parsedOffset === 0) {
      entries.unshift({
        date: start, // Place at start date
        type: 'Opening Balance',
        ref: '-',
        description: 'B/F Balance',
        debit: !isOpeningCredit ? round2(Math.abs(netOpening)) : 0,
        credit: isOpeningCredit ? round2(Math.abs(netOpening)) : 0,
        linkId: null,
        linkType: 'system',
        balance: round2(netOpening),
        isOpeningRow: true
      });
    } else if (parsedOffset > 0) {
      // If we are on page 2+, inject a "Brought Forward" row representing everything prior
      entries.unshift({
        date: rawData.length > 0 ? rawData[0].date : start || new Date(),
        type: 'Brought Forward',
        ref: '-',
        description: 'Balance from previous pages',
        debit: runningBalance > 0 ? round2(Math.abs(runningBalance)) : 0,
        credit: runningBalance < 0 ? round2(Math.abs(runningBalance)) : 0,
        linkId: null,
        linkType: 'system',
        balance: round2(runningBalance),
        isOpeningRow: true
      });
    }

    let currentBalance = round2(runningBalance);

    for (let i = 0; i < entries.length; i++) {
      if (entries[i].isOpeningRow) {
        continue;
      }
      currentBalance = round2(currentBalance + entries[i].debit - entries[i].credit);
      entries[i].balance = currentBalance;
    }

    // Full-period summary totals (accurate even when totalCount > parsedOffset + parsedLimit)
    const totalDebit = round2((start ? openingBalanceDebit : 0) + fullPeriodDebit);
    const totalCredit = round2((start ? openingBalanceCredit : 0) + fullPeriodCredit);

    // Reverse if requested
    if (sortOrder === 'desc') {
      entries.reverse();
    }

    res.status(200).json({
      success: true,
      count: entries.length,
      totalCount,
      hasMore: (parsedOffset + parsedLimit) < totalCount,
      ledger: entries,
      summary: {
        totalDebit,
        totalCredit,
        closingBalance: round2(totalDebit - totalCredit)
      }
    });

  } catch (error) {
    next(error);
  }
};

// @desc    Get all customers
// @route   GET /api/customers
// @access  Private
exports.getCustomers = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const skip = (page - 1) * limit;

    const tenantId = getTenantId(req);
    const { filter: query, sort } = buildCustomerFilter(tenantId, req.query);
    const rawSearch = String(req.query.search || '').trim();
    const useFuzzy = req.query.fuzzy === 'true';

    const customerPromise = rawSearch
      ? Customer.aggregate([
        { $match: query },
        ...buildCustomerSearchRankingStages({ rawQuery: rawSearch, useFuzzy, sort, skip, limit })
      ])
      : Customer.find(query)
        .sort(sort)
        .skip(skip)
        .limit(limit);
    const [customers, total] = await Promise.all([
      customerPromise,
      Customer.countDocuments(query)
    ]);

    const includeOutstanding = req.query.includeOutstanding === 'true';
    let customersWithOutstanding = customers;

    if (includeOutstanding && customers.length > 0) {
      const customerIds = customers.map(c => c._id);

      const [invoiceOutstanding, manualOutstanding, unlinkedCredits, creditNoteDeductions] = await Promise.all([
        Invoice.aggregate([
          { $match: { tenantId, 'customer._id': { $in: customerIds }, status: { $ne: 'Cancelled' }, paymentType: 'Credit' } },
          { $project: { customerId: '$customer._id', remaining: { $subtract: [{ $ifNull: ['$totals.finalTotal', '$totals.netTotal'] }, { $ifNull: ['$paidAmount', 0] }] } } },
          { $match: { remaining: { $gt: 0 } } },
          { $group: { _id: '$customerId', total: { $sum: '$remaining' } } }
        ]),
        ManualEntry.aggregate([
          { $match: { tenantId, customer: { $in: customerIds }, entryType: { $in: ['opening_balance', 'manual_bill'] }, paymentType: 'Credit' } },
          { $project: { customerId: '$customer', remaining: { $subtract: ['$amount', { $ifNull: ['$paidAmount', 0] }] } } },
          { $match: { remaining: { $gt: 0 } } },
          { $group: { _id: '$customerId', total: { $sum: '$remaining' } } }
        ]),
        ManualEntry.aggregate([
          { $match: { tenantId, customer: { $in: customerIds }, entryType: { $in: ['payment_adjustment', 'credit_adjustment'] }, $or: [{ parentEntry: null }, { parentEntry: { $exists: false } }] } },
          { $group: { _id: '$customer', total: { $sum: '$amount' } } }
        ]),
        CreditNote.aggregate([
          { $match: { tenantId, 'customer._id': { $in: customerIds }, status: { $ne: 'CANCELLED' } } },
          { $group: { _id: '$customer._id', total: { $sum: '$totals.netTotal' } } }
        ])
      ]);

      const invoiceMap = new Map(invoiceOutstanding.map(row => [row._id.toString(), row.total || 0]));
      const manualMap = new Map(manualOutstanding.map(row => [row._id.toString(), row.total || 0]));
      const unlinkedCreditMap = new Map(unlinkedCredits.map(row => [row._id.toString(), row.total || 0]));
      const creditNoteMap = new Map(creditNoteDeductions.map(row => [row._id.toString(), row.total || 0]));

      customersWithOutstanding = customers.map(c => {
        const base = typeof c.toObject === 'function' ? c.toObject() : c;
        const key = c._id.toString();
        const total = (invoiceMap.get(key) || 0) + (manualMap.get(key) || 0) - (unlinkedCreditMap.get(key) || 0) - (creditNoteMap.get(key) || 0);
        return { ...base, calculatedOutstanding: round2(Math.max(0, total)) };
      });
    }

    res.status(200).json({
      success: true,
      count: customers.length,
      total,
      page,
      pages: Math.ceil(total / limit),
      customers: customersWithOutstanding
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Search customers
// @route   GET /api/customers/search
// @access  Private
exports.searchCustomers = async (req, res, next) => {
  try {
    const rawQuery = String(req.query.q || '').trim();

    if (!rawQuery) {
      return res.status(400).json({
        success: false,
        message: 'Please provide search query'
      });
    }

    const usePrefix = req.query.prefix === 'true';
    const useFuzzy = req.query.fuzzy === 'true';
    const pattern = getSearchPattern(rawQuery, usePrefix);
    const conditions = [
      { customerName: { $regex: pattern, $options: 'i' } },
      { phone: { $regex: pattern, $options: 'i' } },
      { gstin: { $regex: pattern, $options: 'i' } },
      { address: { $regex: pattern, $options: 'i' } }
    ];

    if (useFuzzy && rawQuery.length >= 2) {
      const fuzzyPattern = buildFuzzyPattern(rawQuery);
      if (fuzzyPattern && fuzzyPattern !== pattern) {
        conditions.push(
          { customerName: { $regex: fuzzyPattern, $options: 'i' } },
          { phone: { $regex: fuzzyPattern, $options: 'i' } },
          { gstin: { $regex: fuzzyPattern, $options: 'i' } },
          { address: { $regex: fuzzyPattern, $options: 'i' } }
        );
      }
    }

    const tenantId = getTenantId(req);
    const customers = await Customer.aggregate([
      {
        $match: {
          tenantId,
          isActive: true,
          $or: conditions
        }
      },
      ...buildCustomerSearchRankingStages({
        rawQuery,
        useFuzzy,
        sort: { customerName: 1, _id: 1 },
        limit: 10
      })
    ]);

    let customersWithOutstanding = customers;
    if (customers.length > 0) {
      const customerIds = customers.map(c => c._id);

      const [invoiceOutstanding, manualOutstanding, unlinkedCredits, creditNoteDeductions] = await Promise.all([
        Invoice.aggregate([
          { $match: { tenantId, 'customer._id': { $in: customerIds }, status: { $ne: 'Cancelled' }, paymentType: 'Credit' } },
          { $project: { customerId: '$customer._id', remaining: { $subtract: [{ $ifNull: ['$totals.finalTotal', '$totals.netTotal'] }, { $ifNull: ['$paidAmount', 0] }] } } },
          { $match: { remaining: { $gt: 0 } } },
          { $group: { _id: '$customerId', total: { $sum: '$remaining' } } }
        ]),
        ManualEntry.aggregate([
          { $match: { tenantId, customer: { $in: customerIds }, entryType: { $in: ['opening_balance', 'manual_bill'] }, paymentType: 'Credit' } },
          { $project: { customerId: '$customer', remaining: { $subtract: ['$amount', { $ifNull: ['$paidAmount', 0] }] } } },
          { $match: { remaining: { $gt: 0 } } },
          { $group: { _id: '$customerId', total: { $sum: '$remaining' } } }
        ]),
        ManualEntry.aggregate([
          { $match: { tenantId, customer: { $in: customerIds }, entryType: { $in: ['payment_adjustment', 'credit_adjustment'] }, $or: [{ parentEntry: null }, { parentEntry: { $exists: false } }] } },
          { $group: { _id: '$customer', total: { $sum: '$amount' } } }
        ]),
        CreditNote.aggregate([
          { $match: { tenantId, 'customer._id': { $in: customerIds }, status: { $ne: 'CANCELLED' } } },
          { $group: { _id: '$customer._id', total: { $sum: '$totals.netTotal' } } }
        ])
      ]);

      const invoiceMap = new Map(invoiceOutstanding.map(row => [row._id.toString(), row.total || 0]));
      const manualMap = new Map(manualOutstanding.map(row => [row._id.toString(), row.total || 0]));
      const unlinkedCreditMap = new Map(unlinkedCredits.map(row => [row._id.toString(), row.total || 0]));
      const creditNoteMap = new Map(creditNoteDeductions.map(row => [row._id.toString(), row.total || 0]));

      customersWithOutstanding = customers.map(c => {
        const base = typeof c.toObject === 'function' ? c.toObject() : c;
        const key = c._id.toString();
        const total = (invoiceMap.get(key) || 0) + (manualMap.get(key) || 0) - (unlinkedCreditMap.get(key) || 0) - (creditNoteMap.get(key) || 0);
        const liveDue = round2(Math.max(0, total));
        return {
          ...base,
          calculatedOutstanding: liveDue,
          outstandingBalance: liveDue
        };
      });
    }

    res.status(200).json({
      success: true,
      count: customersWithOutstanding.length,
      customers: customersWithOutstanding
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single customer (optionally with recent invoices)
// @route   GET /api/customers/:id
// @access  Private
exports.getCustomer = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const customer = await Customer.findOne({
      _id: req.params.id,
      tenantId
    });

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found'
      });
    }

    // Always calculate summary metrics for the frontend with real-time outstanding calculation
    const [
      paymentCount,
      creditNoteCount,
      manualEntryCount,
      unpaidInvoicesCount,
      invoiceRemainingAgg,
      manualRemainingAgg,
      unlinkedCreditAgg,
      creditNoteAgg
    ] = await Promise.all([
      Payment.countDocuments({ tenantId, customer: customer._id }),
      CreditNote.countDocuments({ tenantId, 'customer._id': customer._id, status: { $ne: 'CANCELLED' } }),
      ManualEntry.countDocuments({ tenantId, customer: customer._id }),
      Invoice.countDocuments({
        tenantId,
        'customer._id': customer._id,
        status: { $ne: 'Cancelled' },
        paymentStatus: { $in: ['Unpaid', 'Partial'] }
      }),
      Invoice.aggregate([
        { $match: { tenantId, 'customer._id': customer._id, status: { $ne: 'Cancelled' }, paymentType: 'Credit' } },
        { $project: { remaining: { $subtract: [{ $ifNull: ['$totals.finalTotal', '$totals.netTotal'] }, { $ifNull: ['$paidAmount', 0] }] } } },
        { $match: { remaining: { $gt: 0 } } },
        { $group: { _id: null, total: { $sum: '$remaining' } } }
      ]),
      ManualEntry.aggregate([
        { $match: { tenantId, customer: customer._id, entryType: { $in: ['opening_balance', 'manual_bill'] }, paymentType: 'Credit' } },
        { $project: { remaining: { $subtract: ['$amount', { $ifNull: ['$paidAmount', 0] }] } } },
        { $match: { remaining: { $gt: 0 } } },
        { $group: { _id: null, total: { $sum: '$remaining' } } }
      ]),
      ManualEntry.aggregate([
        { $match: { tenantId, customer: customer._id, entryType: { $in: ['payment_adjustment', 'credit_adjustment'] }, $or: [{ parentEntry: null }, { parentEntry: { $exists: false } }] } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]),
      CreditNote.aggregate([
        { $match: { tenantId, 'customer._id': customer._id, status: { $ne: 'CANCELLED' } } },
        { $group: { _id: null, total: { $sum: '$totals.netTotal' } } }
      ])
    ]);

    const liveInvoiceDue = invoiceRemainingAgg[0]?.total || 0;
    const liveManualDue = manualRemainingAgg[0]?.total || 0;
    const unlinkedCreditsTotal = unlinkedCreditAgg[0]?.total || 0;
    const creditNotesTotal = creditNoteAgg[0]?.total || 0;
    const liveDue = round2(Math.max(0, liveInvoiceDue + liveManualDue - unlinkedCreditsTotal - creditNotesTotal));

    // Optimistic concurrency-guarded self-heal: never overwrite a concurrent financial mutation
    if (Math.abs((customer.outstandingBalance || 0) - liveDue) > 0.01) {
      Customer.updateOne(
        {
          _id: customer._id,
          tenantId,
          updatedAt: customer.updatedAt,
          outstandingBalance: customer.outstandingBalance
        },
        { $set: { outstandingBalance: liveDue } }
      ).exec().catch(err => console.error('[Self-Heal] Customer balance reconciliation error:', err));
    }

    const customerObj = customer.toObject();
    customerObj.calculatedOutstanding = liveDue;
    customerObj.outstandingBalance = liveDue;

    const summary = {
      outstanding: liveDue,
      calculatedOutstanding: liveDue,
      credit: round2(creditNotesTotal),
      balance: liveDue,
      totalPurchases: customer.totalPurchases || 0,
      invoiceCount: customer.invoiceCount || 0,
      paymentCount,
      creditNoteCount,
      manualEntryCount,
      unpaidInvoicesCount
    };

    // Kept for backward compatibility if old clients request it
    const includeInvoices = req.query?.includeInvoices === 'true';
    let invoices = [];

    if (includeInvoices) {
      invoices = await Invoice.find({
        tenantId,
        'customer._id': customer._id
      })
        .sort({ invoiceDate: -1 })
        .limit(20);
    }

    res.status(200).json({
      success: true,
      customer: customerObj,
      summary,
      invoices: includeInvoices ? invoices : undefined
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create customer
// @route   POST /api/customers
// @access  Private
exports.createCustomer = async (req, res, next) => {
  try {
    const {
      customerName,
      address,
      phone,
      email,
      gstin,
      dlNo,
      customerCode,
      theme
    } = req.body;

    const customer = await Customer.create({
      tenantId: getTenantId(req),
      customerName,
      address,
      phone,
      email,
      gstin,
      dlNo,
      customerCode,
      theme,
      createdBy: getAttribution(req)
    });

    // Track employee activity
    trackActivity(req, ACTIVITY_TYPES.CUSTOMER_ADDED);

    res.status(201).json({
      success: true,
      customer
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update customer
// @route   PUT /api/customers/:id
// @access  Private
exports.updateCustomer = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    let customer = await Customer.findOne({
      _id: req.params.id,
      tenantId
    });

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found'
      });
    }

    const {
      customerName,
      address,
      phone,
      email,
      gstin,
      dlNo,
      customerCode,
      theme,
      isActive
    } = req.body;

    const updateFields = {};
    if (customerName !== undefined) updateFields.customerName = customerName;
    if (address !== undefined) updateFields.address = address;
    if (phone !== undefined) updateFields.phone = phone;
    if (email !== undefined) updateFields.email = email;
    if (gstin !== undefined) updateFields.gstin = gstin;
    if (dlNo !== undefined) updateFields.dlNo = dlNo;
    if (customerCode !== undefined) updateFields.customerCode = customerCode;
    if (theme !== undefined) updateFields.theme = theme;
    if (isActive !== undefined) updateFields.isActive = isActive;

    customer = await Customer.findOneAndUpdate(
      { _id: req.params.id, tenantId },
      updateFields,
      { new: true, runValidators: true }
    );

    res.status(200).json({
      success: true,
      customer
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete customer (soft delete)
// @route   DELETE /api/customers/:id
// @access  Private
exports.deleteCustomer = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const customer = await Customer.findOne({
      _id: req.params.id,
      tenantId
    });

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found'
      });
    }

    customer.isActive = false;
    await customer.save();

    res.status(200).json({
      success: true,
      message: 'Customer deleted successfully'
    });
  } catch (error) {
    next(error);
  }
};
