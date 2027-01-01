const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const Customer = require('../models/Customer');
const ManualEntry = require('../models/ManualEntry');
const CreditNote = require('../models/CreditNote');
const { getAttribution } = require('../middleware/auth');
const { trackActivity, ACTIVITY_TYPES } = require('../utils/activityTracker');
const getTenantId = require('../utils/getTenantId');

const { round } = require('../utils/invoiceCalculator');
const round2 = round;
const getRoundedNumber = (n) => round2(Number(n) || 0);

const derivePaymentStatus = (totalAmount, paidAmount, creditNoteTotal = 0) => {
  const roundedTotal = getRoundedNumber(totalAmount);
  const roundedPaid = getRoundedNumber(paidAmount);
  const roundedCN = getRoundedNumber(creditNoteTotal);
  const remaining = round2(roundedTotal - roundedPaid - roundedCN);

  if (remaining <= 0 && (roundedPaid > 0 || roundedCN > 0 || roundedTotal === 0)) return 'Paid';
  if (roundedPaid > 0 || roundedCN > 0) return 'Partial';
  return 'Unpaid';
};

const getInvoiceCreditNoteTotal = async (invoiceId, tenantId, session = null) => {
  const agg = CreditNote.aggregate([
    { $match: { invoiceId, tenantId, status: { $ne: 'CANCELLED' } } },
    {
      $group: {
        _id: null,
        total: { $sum: { $ifNull: ['$totals.netTotal', 0] } }
      }
    }
  ]);
  if (session) agg.session(session);
  const result = await agg;

  return getRoundedNumber(result[0]?.total);
};

const hasExplicitTime = (dateValue) => {
  if (!dateValue) return false;
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getUTCHours() !== 0 ||
    d.getUTCMinutes() !== 0 ||
    d.getUTCSeconds() !== 0 ||
    d.getUTCMilliseconds() !== 0
  );
};

const getCollectionSortDate = (entry) => {
  const paymentDate = entry?.paymentDate ? new Date(entry.paymentDate) : null;
  const createdAt = entry?.createdAt ? new Date(entry.createdAt) : null;

  if (hasExplicitTime(entry?.paymentDate) && paymentDate && !Number.isNaN(paymentDate.getTime())) {
    return paymentDate;
  }

  if (createdAt && !Number.isNaN(createdAt.getTime())) {
    return createdAt;
  }

  if (paymentDate && !Number.isNaN(paymentDate.getTime())) {
    return paymentDate;
  }

  return new Date(0);
};

const buildCollectionSortDateExpression = (dateField) => {
  const entryDate = `$${dateField}`;

  return {
    $cond: [
      {
        $ne: [
          {
            $dateToString: {
              format: '%H%M%S%L',
              date: { $ifNull: [entryDate, new Date(0)] },
              timezone: 'UTC'
            }
          },
          '000000000'
        ]
      },
      entryDate,
      { $ifNull: ['$createdAt', { $ifNull: [entryDate, new Date(0)] }] }
    ]
  };
};

// IST date boundary parser for accurate Indian timezone filtering (UTC+5:30)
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

// Preserve explicit recording time when date is provided without a time component
const resolvePaymentDate = (inputDate) => {
  if (!inputDate) return new Date();
  const raw = String(inputDate).trim();
  const ymdMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymdMatch) {
    const todayIST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    if (raw === todayIST) {
      return new Date();
    }
    const now = new Date();
    const [, year, month, day] = ymdMatch;
    const istTimeStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(now);
    const parsed = new Date(`${year}-${month}-${day}T${istTimeStr}+05:30`);
    return Number.isNaN(parsed.getTime()) ? new Date(raw) : parsed;
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
};

const escapeRegex = (string) => {
  return String(string || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

const CANONICAL_PAYMENT_METHODS = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'NEFT/RTGS'];

// @desc    Get daily collections summary + payment list
// @route   GET /api/payments/collections
// @access  Private
exports.getCollections = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const tenantId = getTenantId(req);

    // Build IST date range (honoring isAllTime to allow searching all records)
    let startOfDay = null;
    let endOfDay = null;
    const isAllTime = req.query.isAllTime === 'true' || req.query.datePreset === 'all' || req.query.dateRange === 'all';

    if (!isAllTime) {
      if (req.query.date) {
        startOfDay = parseISTDateBoundary(req.query.date, false);
        endOfDay = parseISTDateBoundary(req.query.date, true);
      } else if (req.query.startDate || req.query.endDate) {
        if (req.query.startDate) startOfDay = parseISTDateBoundary(req.query.startDate, false);
        if (req.query.endDate) endOfDay = parseISTDateBoundary(req.query.endDate, true);
      } else {
        const istTodayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
        startOfDay = parseISTDateBoundary(istTodayStr, false);
        endOfDay = parseISTDateBoundary(istTodayStr, true);
      }
    }

    // Shared base scope predicates (tenant + date boundary + customerId)
    const basePaymentQuery = { tenantId };
    const baseMeQuery = {
      tenantId,
      entryType: { $in: ['payment_adjustment', 'credit_adjustment'] }
    };

    if (req.query.storeId) {
      basePaymentQuery.storeId = String(req.query.storeId).trim();
    }
    if (req.query.branchId) {
      basePaymentQuery.branchId = String(req.query.branchId).trim();
    }
    if (req.query.registerId) {
      basePaymentQuery.registerId = String(req.query.registerId).trim();
    }

    if (startOfDay || endOfDay) {
      basePaymentQuery.paymentDate = {};
      baseMeQuery.entryDate = {};
      if (startOfDay) {
        basePaymentQuery.paymentDate.$gte = startOfDay;
        baseMeQuery.entryDate.$gte = startOfDay;
      }
      if (endOfDay) {
        basePaymentQuery.paymentDate.$lte = endOfDay;
        baseMeQuery.entryDate.$lte = endOfDay;
      }
    }

    // Customer ID filter
    if (req.query.customerId) {
      const mongoose = require('mongoose');
      if (!mongoose.Types.ObjectId.isValid(req.query.customerId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid customerId'
        });
      }
      const custId = new mongoose.Types.ObjectId(req.query.customerId);
      basePaymentQuery.customer = custId;
      baseMeQuery.customer = custId;
    }

    // Table queries inherit from base scope
    const paymentQuery = { ...basePaymentQuery };
    const meQuery = { ...baseMeQuery };

    // Payment method filter (canonical only)
    const hasMethodFilter = Boolean(req.query.paymentMethod && CANONICAL_PAYMENT_METHODS.includes(req.query.paymentMethod));
    if (hasMethodFilter) {
      paymentQuery.paymentMethod = req.query.paymentMethod;
      meQuery.paymentMethod = req.query.paymentMethod;
    }

    // Guarded search: substring matching, max 50 chars, bounded customer lookups & amount search
    const rawSearch = String(req.query.search || '').trim().slice(0, 50);
    const hasSearchFilter = rawSearch.length >= 1;
    if (hasSearchFilter) {
      const escaped = escapeRegex(rawSearch);
      const prefixPattern = new RegExp(`^${escaped}`, 'i');
      const containsPattern = new RegExp(escaped, 'i');

      // Bounded customer lookup utilizing existing { tenantId: 1, customerName: 1 } / phone indexes
      const matchingCustomers = await Customer.find({
        tenantId,
        $or: [
          { customerName: containsPattern },
          { phone: containsPattern },
          { gstin: prefixPattern }
        ]
      }).select('_id').limit(100).lean();

      const matchingCustomerIds = matchingCustomers.map(c => c._id);

      const paymentOr = [
        { referenceNumber: containsPattern },
        { notes: containsPattern },
        { 'invoiceSnapshot.invoiceNumber': containsPattern }
      ];
      if (matchingCustomerIds.length > 0) {
        paymentOr.push({ customer: { $in: matchingCustomerIds } });
      }

      // Strict numeric amount parsing so strings like "500mg" don't match ₹500 payments
      const isStrictNumber = /^\d+(\.\d+)?$/.test(rawSearch);
      const numericAmount = isStrictNumber ? Number(rawSearch) : NaN;
      if (isStrictNumber && Number.isFinite(numericAmount) && numericAmount > 0) {
        paymentOr.push({ amount: numericAmount });
      }

      const meOr = [
        { referenceNumber: containsPattern },
        { description: containsPattern },
        { notes: containsPattern }
      ];
      if (matchingCustomerIds.length > 0) {
        meOr.push({ customer: { $in: matchingCustomerIds } });
      }
      if (isStrictNumber && Number.isFinite(numericAmount) && numericAmount > 0) {
        meOr.push({ amount: numericAmount });
      }

      paymentQuery.$and = paymentQuery.$and || [];
      paymentQuery.$and.push({ $or: paymentOr });

      meQuery.$and = meQuery.$and || [];
      meQuery.$and.push({ $or: meOr });
    }

    const isFiltered = hasMethodFilter || hasSearchFilter;

    // DB-side aggregation with $unionWith + $facet avoids loading unbounded tenant history into RAM
    const summaryPipeline = (pMatch, mMatch) => Payment.aggregate([
      { $match: pMatch },
      { $project: { amount: 1, paymentMethod: { $ifNull: ['$paymentMethod', 'Cash'] } } },
      {
        $unionWith: {
          coll: ManualEntry.collection.name,
          pipeline: [
            { $match: mMatch },
            { $project: { amount: 1, paymentMethod: { $ifNull: ['$paymentMethod', 'Cash'] } } }
          ]
        }
      },
      {
        $group: {
          _id: '$paymentMethod',
          count: { $sum: 1 },
          total: { $sum: '$amount' }
        }
      }
    ]).allowDiskUse(true);

    const paginatedPipeline = Payment.aggregate([
      { $match: paymentQuery },
      {
        $addFields: {
          sourceType: 'payment',
          sortDate: buildCollectionSortDateExpression('paymentDate')
        }
      },
      {
        $project: {
          _id: 1,
          sourceType: 1,
          paymentDate: 1,
          createdAt: 1,
          sortDate: 1,
          amount: 1,
          paymentMethod: { $ifNull: ['$paymentMethod', 'Cash'] },
          referenceNumber: 1,
          notes: 1,
          customer: 1,
          invoice: 1,
          invoiceSnapshot: 1,
          isCashBillPayment: 1,
          entryType: { $literal: null },
          createdBy: 1
        }
      },
      {
        $unionWith: {
          coll: ManualEntry.collection.name,
          pipeline: [
            { $match: meQuery },
            {
              $addFields: {
                sourceType: 'manual_entry',
                paymentDate: '$entryDate',
                sortDate: buildCollectionSortDateExpression('entryDate')
              }
            },
            {
              $project: {
                _id: 1,
                sourceType: 1,
                paymentDate: 1,
                createdAt: 1,
                sortDate: 1,
                amount: 1,
                paymentMethod: { $ifNull: ['$paymentMethod', 'Cash'] },
                referenceNumber: 1,
                notes: { $ifNull: ['$description', '$notes'] },
                customer: 1,
                invoice: { $literal: null },
                invoiceSnapshot: { $literal: null },
                isCashBillPayment: { $literal: false },
                entryType: 1,
                createdBy: 1
              }
            }
          ]
        }
      },
      {
        $facet: {
          items: [
            { $sort: { sortDate: -1, createdAt: -1, _id: -1 } },
            { $skip: (page - 1) * limit },
            { $limit: limit },
            {
              $lookup: {
                from: Customer.collection.name,
                localField: 'customer',
                foreignField: '_id',
                as: 'customerDoc'
              }
            },
            { $unwind: { path: '$customerDoc', preserveNullAndEmptyArrays: true } },
            {
              $lookup: {
                from: Invoice.collection.name,
                localField: 'invoice',
                foreignField: '_id',
                as: 'invoiceDoc'
              }
            },
            { $unwind: { path: '$invoiceDoc', preserveNullAndEmptyArrays: true } },
            {
              $lookup: {
                from: 'admins',
                localField: 'createdBy.user',
                foreignField: '_id',
                as: 'adminRecorder'
              }
            },
            {
              $lookup: {
                from: 'employees',
                localField: 'createdBy.user',
                foreignField: '_id',
                as: 'employeeRecorder'
              }
            }
          ],
          metadata: [{ $count: 'total' }]
        }
      }
    ]).allowDiskUse(true);

    const [pageAggResult, summaryGroups] = await Promise.all([
      paginatedPipeline,
      summaryPipeline(isFiltered ? basePaymentQuery : paymentQuery, isFiltered ? baseMeQuery : meQuery)
    ]);

    const pageResult = pageAggResult[0] || { items: [], metadata: [] };
    const total = pageResult.metadata?.[0]?.total || 0;

    const paginatedRecords = (pageResult.items || []).map((rec) => {
      const recorderDoc = rec.createdBy?.userModel === 'Employee'
        ? rec.employeeRecorder?.[0]
        : (rec.adminRecorder?.[0] || rec.employeeRecorder?.[0]);
      const invoiceObj = rec.sourceType === 'payment'
        ? (rec.invoiceDoc
            ? {
                id: rec.invoiceDoc._id?.toString() || '',
                invoiceNumber: rec.invoiceDoc.invoiceNumber || rec.invoiceSnapshot?.invoiceNumber || '-',
                netTotal: rec.invoiceDoc.totals?.netTotal ?? rec.invoiceSnapshot?.netTotal ?? null
              }
            : (rec.invoiceSnapshot?.invoiceNumber
                ? {
                    id: null,
                    invoiceNumber: rec.invoiceSnapshot.invoiceNumber,
                    netTotal: rec.invoiceSnapshot.netTotal ?? null
                  }
                : null))
        : null;

      return {
        id: rec._id.toString(),
        sourceType: rec.sourceType,
        paymentDate: rec.paymentDate,
        createdAt: rec.createdAt,
        effectiveDate: rec.sortDate || rec.paymentDate || rec.createdAt,
        amount: round2(rec.amount),
        paymentMethod: rec.paymentMethod || 'Cash',
        referenceNumber: rec.referenceNumber ? String(rec.referenceNumber).trim() : null,
        notes: rec.notes ? String(rec.notes).trim() : null,
        isCashBillPayment: Boolean(rec.isCashBillPayment),
        customer: {
          id: rec.customerDoc?._id?.toString() || (rec.customer ? String(rec.customer) : ''),
          name: rec.customerDoc?.customerName || 'Unknown',
          phone: rec.customerDoc?.phone || ''
        },
        invoice: invoiceObj,
        entryType: rec.entryType || null,
        recordedBy: recorderDoc
          ? {
              name: recorderDoc.name || recorderDoc.firmName || 'Admin',
              email: recorderDoc.email || '',
              role: rec.createdBy?.userModel || 'Admin'
            }
          : null
      };
    });

    let cashCollected = 0;
    let cashCount = 0;
    let nonCashCollected = 0;
    let nonCashCount = 0;

    const byMethod = {
      'Cash': { count: 0, total: 0 },
      'UPI': { count: 0, total: 0 },
      'Bank Transfer': { count: 0, total: 0 },
      'Cheque': { count: 0, total: 0 },
      'NEFT/RTGS': { count: 0, total: 0 }
    };

    for (const grp of (summaryGroups || [])) {
      const m = (grp._id in byMethod) ? grp._id : 'Cash';
      const amt = round2(grp.total || 0);
      const cnt = Number(grp.count) || 0;
      byMethod[m].count += cnt;
      byMethod[m].total = round2(byMethod[m].total + amt);

      if (m === 'Cash') {
        cashCollected = round2(cashCollected + amt);
        cashCount += cnt;
      } else {
        nonCashCollected = round2(nonCashCollected + amt);
        nonCashCount += cnt;
      }
    }

    const totalCollected = round2(cashCollected + nonCashCollected);
    const paymentCount = cashCount + nonCashCount;

    res.status(200).json({
      success: true,
      summary: {
        totalCollected,
        paymentCount,
        cashCollected,
        cashCount,
        nonCashCollected,
        nonCashCount,
        byMethod
      },
      count: paginatedRecords.length,
      total,
      page,
      pages: Math.ceil(total / limit) || 1,
      payments: paginatedRecords
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Record a new payment
// @desc    Create a payment
// @route   POST /api/payments
// @access  Private
exports.createPayment = async (req, res, next) => {
  const session = await mongoose.startSession();

  try {
    const { invoiceId, amount, paymentDate, paymentMethod, referenceNumber, notes } = req.body;
    const tenantId = getTenantId(req);

    const rawNum = Number(amount);
    if (!Number.isFinite(rawNum) || Number.isNaN(rawNum) || rawNum <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Payment amount must be greater than 0'
      });
    }

    if (req.body.currency && String(req.body.currency).trim().toUpperCase() !== 'INR') {
      return res.status(400).json({
        success: false,
        message: 'Unsupported currency: only INR is accepted'
      });
    }

    const normalizedAmount = getRoundedNumber(amount);
    if (normalizedAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Payment amount must be greater than 0'
      });
    }

    let createdPaymentDoc = null;
    let newPaidAmount = 0;
    let newPaymentStatus = 'Unpaid';
    let creditNoteTotal = 0;
    let invoiceNetTotal = 0;

    await session.withTransaction(async () => {
      // Validate invoice exists
      const invoice = await Invoice.findOne({
        _id: invoiceId,
        tenantId
      }).session(session);

      if (!invoice) {
        const err = new Error('Invoice not found');
        err.statusCode = 404;
        throw err;
      }

      if (invoice.status === 'Cancelled') {
        const err = new Error('Cannot record payment for cancelled invoice');
        err.statusCode = 400;
        throw err;
      }

      creditNoteTotal = await getInvoiceCreditNoteTotal(invoice._id, tenantId, session);
      invoiceNetTotal = getRoundedNumber(invoice.totals?.netTotal);

      // Calculate effective remaining amount after payments and credit note returns
      const remainingAmount = Math.max(
        0,
        round2(
          invoiceNetTotal
          - getRoundedNumber(invoice.paidAmount)
          - creditNoteTotal
        )
      );

      if (remainingAmount <= 0) {
        const err = new Error('Invoice is already fully paid or settled by credit notes');
        err.statusCode = 400;
        throw err;
      }

      if (normalizedAmount > remainingAmount) {
        const err = new Error(`Payment amount (₹${normalizedAmount}) exceeds remaining balance (₹${remainingAmount})`);
        err.statusCode = 400;
        throw err;
      }

      // Always fetch customer to check active status
      const customer = await Customer.findOne({
        _id: invoice.customer._id,
        tenantId
      }).session(session);

      if (!customer) {
        const err = new Error('Associated customer not found');
        err.statusCode = 404;
        throw err;
      }

      if (customer.isActive === false) {
        const err = new Error('Cannot record payment for an inactive customer');
        err.statusCode = 400;
        throw err;
      }

      const [payment] = await Payment.create([{
        tenantId,
        invoice: invoiceId,
        customer: invoice.customer._id,
        amount: normalizedAmount,
        paymentDate: resolvePaymentDate(paymentDate),
        paymentMethod: paymentMethod || 'Cash',
        referenceNumber: referenceNumber || '',
        notes: notes || '',
        invoiceSnapshot: {
          invoiceNumber: invoice.invoiceNumber,
          invoiceDate: invoice.invoiceDate,
          netTotal: invoice.totals?.netTotal
        },
        createdBy: getAttribution(req),
        storeId: req.body.storeId || invoice.storeId || null,
        branchId: req.body.branchId || invoice.branchId || null,
        registerId: req.body.registerId || invoice.registerId || null,
      }], { session });

      createdPaymentDoc = payment;

      newPaidAmount = getRoundedNumber(getRoundedNumber(invoice.paidAmount) + normalizedAmount);
      newPaymentStatus = derivePaymentStatus(invoice.totals?.netTotal, newPaidAmount, creditNoteTotal);

      await Invoice.findOneAndUpdate({
        _id: invoiceId,
        tenantId
      }, {
        $inc: { paidAmount: normalizedAmount },
        $set: { paymentStatus: newPaymentStatus }
      }, { session });

      // Update customer outstanding balance atomically when invoice is settled
      if (invoice.status !== 'Cancelled') {
        await Customer.findOneAndUpdate(
          { _id: invoice.customer._id, tenantId },
          { $inc: { outstandingBalance: -normalizedAmount } },
          { session }
        );
      }
    });

    // Track employee activity
    trackActivity(req, ACTIVITY_TYPES.PAYMENT_RECORDED, normalizedAmount);

    res.status(201).json({
      success: true,
      payment: createdPaymentDoc,
      invoiceUpdate: {
        paidAmount: newPaidAmount,
        paymentStatus: newPaymentStatus,
        remainingAmount: Math.max(0, round2(invoiceNetTotal - newPaidAmount - creditNoteTotal))
      }
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
    }

    // Fallback: if transactions aren't supported (standalone MongoDB), execute operations atomically
    if (error.code === 20 || error.codeName === 'IllegalOperation' || error.message?.includes('Transaction numbers are only allowed')) {
      try {
        const { invoiceId, amount, paymentDate, paymentMethod, referenceNumber, notes } = req.body;
        const tenantId = getTenantId(req);
        const invoice = await Invoice.findOne({ _id: invoiceId, tenantId });
        if (!invoice) {
          return res.status(404).json({ success: false, message: 'Invoice not found' });
        }
        if (invoice.status === 'Cancelled') {
          return res.status(400).json({ success: false, message: 'Cannot record payment for cancelled invoice' });
        }
        const creditNoteTotal = await getInvoiceCreditNoteTotal(invoice._id, tenantId);
        const normalizedAmount = getRoundedNumber(amount);
        const invoiceNet = getRoundedNumber(invoice.totals?.netTotal);
        const remainingAmount = Math.max(0, round2(invoiceNet - getRoundedNumber(invoice.paidAmount) - creditNoteTotal));
        if (remainingAmount <= 0) {
          return res.status(400).json({ success: false, message: 'Invoice is already fully paid or settled by credit notes' });
        }
        if (normalizedAmount > remainingAmount) {
          return res.status(400).json({ success: false, message: `Payment amount (₹${normalizedAmount}) exceeds remaining balance (₹${remainingAmount})` });
        }
        const customer = await Customer.findOne({ _id: invoice.customer._id, tenantId });
        if (!customer) {
          return res.status(404).json({ success: false, message: 'Associated customer not found' });
        }
        if (customer.isActive === false) {
          return res.status(400).json({ success: false, message: 'Cannot record payment for an inactive customer' });
        }
        const newPaidAmount = getRoundedNumber(getRoundedNumber(invoice.paidAmount) + normalizedAmount);
        const newPaymentStatus = derivePaymentStatus(invoice.totals?.netTotal, newPaidAmount, creditNoteTotal);

        const payment = await Payment.create({
          tenantId,
          invoice: invoiceId,
          customer: invoice.customer._id,
          amount: normalizedAmount,
          paymentDate: resolvePaymentDate(paymentDate),
          paymentMethod: paymentMethod || 'Cash',
          referenceNumber: referenceNumber || '',
          notes: notes || '',
          invoiceSnapshot: {
            invoiceNumber: invoice.invoiceNumber,
            invoiceDate: invoice.invoiceDate,
            netTotal: invoice.totals?.netTotal
          },
          createdBy: getAttribution(req),
        storeId: req.body.storeId || invoice.storeId || null,
        branchId: req.body.branchId || invoice.branchId || null,
        registerId: req.body.registerId || invoice.registerId || null,
        });

        await Invoice.findOneAndUpdate({
          _id: invoiceId,
          tenantId
        }, {
          $inc: { paidAmount: normalizedAmount },
          $set: { paymentStatus: newPaymentStatus }
        });

        if (invoice.status !== 'Cancelled') {
          await Customer.findOneAndUpdate(
            { _id: invoice.customer._id, tenantId },
            { $inc: { outstandingBalance: -normalizedAmount } }
          );
        }

        trackActivity(req, ACTIVITY_TYPES.PAYMENT_RECORDED, normalizedAmount);

        return res.status(201).json({
          success: true,
          payment,
          invoiceUpdate: {
            paidAmount: newPaidAmount,
            paymentStatus: newPaymentStatus,
            remainingAmount: Math.max(0, round2(getRoundedNumber(invoice.totals?.netTotal) - newPaidAmount - creditNoteTotal))
          }
        });
      } catch (fallbackErr) {
        return next(fallbackErr);
      }
    }

    next(error);
  } finally {
    session.endSession();
  }
};

// @desc    Record FIFO payments in parallel atomically (creates distinct Payment/ManualEntry records per target)
// @route   POST /api/payments/fifo
// @access  Private
exports.createFifoPayments = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { customerId, allocations, paymentDate, paymentMethod, referenceNumber, notes } = req.body;
    const tenantId = getTenantId(req);

    if (!Array.isArray(allocations) || allocations.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one allocation is required'
      });
    }

    // Reject duplicate (type, id) pairs and invalid amounts up front
    const seenKeys = new Set();
    const normalizedAllocations = [];
    for (const alloc of allocations) {
      const type = alloc?.type;
      const idStr = String(alloc?.id || '');
      const amt = getRoundedNumber(alloc?.amount);
      if (!['invoice', 'entry'].includes(type) || !mongoose.Types.ObjectId.isValid(idStr)) {
        return res.status(400).json({ success: false, message: 'Invalid allocation entry' });
      }
      if (amt <= 0) {
        return res.status(400).json({ success: false, message: 'All allocation amounts must be greater than 0' });
      }
      const key = `${type}:${idStr}`;
      if (seenKeys.has(key)) {
        return res.status(400).json({ success: false, message: 'Duplicate allocation target in FIFO payload' });
      }
      seenKeys.add(key);
      normalizedAllocations.push({ type, id: new mongoose.Types.ObjectId(idStr), idStr, amount: amt });
    }

    const customerObjId = new mongoose.Types.ObjectId(String(customerId));
    const invoiceIds = normalizedAllocations.filter(a => a.type === 'invoice').map(a => a.id);
    const entryIds = normalizedAllocations.filter(a => a.type === 'entry').map(a => a.id);
    const resolvedDate = resolvePaymentDate(paymentDate);
    const resolvedMethod = paymentMethod || 'Cash';
    const resolvedRef = referenceNumber || '';
    const resolvedNotes = notes || '';
    const attribution = getAttribution(req);

    let createdPayments = [];
    let createdManualEntries = [];
    let totalAllocated = 0;
    let totalInvoiceAmount = 0;
    let updatedCustomerBalance = 0;

    const executeFifo = async (activeSession) => {
      const sessionOpt = activeSession ? { session: activeSession } : {};

      const customerQuery = Customer.findOne({ _id: customerObjId, tenantId });
      if (activeSession) customerQuery.session(activeSession);

      const invoicesQuery = invoiceIds.length > 0
        ? Invoice.find({ _id: { $in: invoiceIds }, tenantId })
        : Promise.resolve([]);
      if (invoiceIds.length > 0 && activeSession) invoicesQuery.session(activeSession);

      const cnAgg = invoiceIds.length > 0
        ? CreditNote.aggregate([
            { $match: { tenantId, invoiceId: { $in: invoiceIds }, status: { $ne: 'CANCELLED' } } },
            { $group: { _id: '$invoiceId', total: { $sum: { $ifNull: ['$totals.netTotal', 0] } } } }
          ])
        : Promise.resolve([]);
      if (invoiceIds.length > 0 && activeSession) cnAgg.session(activeSession);

      const entriesQuery = entryIds.length > 0
        ? ManualEntry.find({ _id: { $in: entryIds }, tenantId })
        : Promise.resolve([]);
      if (entryIds.length > 0 && activeSession) entriesQuery.session(activeSession);

      // Batched parallel reads (zero N+1)
      const [customer, invoices, cnRows, entries] = await Promise.all([
        customerQuery,
        invoicesQuery,
        cnAgg,
        entriesQuery
      ]);

      if (!customer) {
        const err = new Error('Associated customer not found');
        err.statusCode = 404;
        throw err;
      }
      if (customer.isActive === false) {
        const err = new Error('Cannot record payment for an inactive customer');
        err.statusCode = 400;
        throw err;
      }

      const invoiceMap = new Map(invoices.map(inv => [inv._id.toString(), inv]));
      const cnMap = new Map(cnRows.map(row => [row._id.toString(), getRoundedNumber(row.total)]));
      const entryMap = new Map(entries.map(en => [en._id.toString(), en]));

      const paymentDocs = [];
      const invoiceBulkOps = [];
      const meAdjustmentDocs = [];
      const meParentBulkOps = [];
      let sumAllocated = 0;
      let sumInvoiceAmt = 0;

      for (const alloc of normalizedAllocations) {
        if (alloc.type === 'invoice') {
          const invoice = invoiceMap.get(alloc.idStr);
          if (!invoice) {
            const err = new Error('One or more selected invoices were not found');
            err.statusCode = 404;
            throw err;
          }
          if (String(invoice.customer?._id) !== String(customerObjId)) {
            const err = new Error(`Invoice ${invoice.invoiceNumber} does not belong to the selected customer`);
            err.statusCode = 400;
            throw err;
          }
          if (invoice.status === 'Cancelled') {
            const err = new Error(`Cannot record payment for cancelled invoice ${invoice.invoiceNumber}`);
            err.statusCode = 400;
            throw err;
          }

          const cnTotal = cnMap.get(alloc.idStr) || 0;
          const netTotal = getRoundedNumber(invoice.totals?.netTotal);
          const currentPaid = getRoundedNumber(invoice.paidAmount);
          const remaining = Math.max(0, round2(netTotal - currentPaid - cnTotal));
          if (remaining <= 0) {
            const err = new Error(`Invoice ${invoice.invoiceNumber} is already fully paid or settled by credit notes`);
            err.statusCode = 400;
            throw err;
          }
          if (alloc.amount > remaining) {
            const err = new Error(`Amount (₹${alloc.amount}) for invoice ${invoice.invoiceNumber} exceeds remaining balance (₹${remaining})`);
            err.statusCode = 400;
            throw err;
          }

          const newPaidAmount = getRoundedNumber(currentPaid + alloc.amount);
          const newPaymentStatus = derivePaymentStatus(netTotal, newPaidAmount, cnTotal);

          paymentDocs.push({
            tenantId,
            invoice: invoice._id,
            customer: customerObjId,
            amount: alloc.amount,
            paymentDate: resolvedDate,
            paymentMethod: resolvedMethod,
            referenceNumber: resolvedRef,
            notes: resolvedNotes,
            invoiceSnapshot: {
              invoiceNumber: invoice.invoiceNumber,
              invoiceDate: invoice.invoiceDate,
              netTotal: invoice.totals?.netTotal
            },
            createdBy: attribution
          });

          invoiceBulkOps.push({
            updateOne: {
              filter: { _id: invoice._id, tenantId, status: { $ne: 'Cancelled' } },
              update: {
                $inc: { paidAmount: alloc.amount },
                $set: { paymentStatus: newPaymentStatus }
              }
            }
          });

          sumInvoiceAmt = round2(sumInvoiceAmt + alloc.amount);
          sumAllocated = round2(sumAllocated + alloc.amount);
        } else {
          const entry = entryMap.get(alloc.idStr);
          if (!entry) {
            const err = new Error('One or more selected manual entries were not found');
            err.statusCode = 404;
            throw err;
          }
          if (String(entry.customer) !== String(customerObjId)) {
            const err = new Error('Manual entry does not belong to the selected customer');
            err.statusCode = 400;
            throw err;
          }
          if (entry.paymentType !== 'Credit' || !['opening_balance', 'manual_bill'].includes(entry.entryType)) {
            const err = new Error('Selected manual entry cannot accept payments');
            err.statusCode = 400;
            throw err;
          }

          const remaining = round2(getRoundedNumber(entry.amount) - getRoundedNumber(entry.paidAmount));
          if (remaining <= 0) {
            const err = new Error('Selected manual entry is already fully paid');
            err.statusCode = 400;
            throw err;
          }
          if (alloc.amount > remaining) {
            const err = new Error(`Amount (₹${alloc.amount}) exceeds remaining balance (₹${remaining}) on manual entry`);
            err.statusCode = 400;
            throw err;
          }

          meAdjustmentDocs.push({
            tenantId,
            customer: customerObjId,
            entryType: 'payment_adjustment',
            paymentType: 'Cash',
            amount: alloc.amount,
            entryDate: resolvedDate,
            description: `Payment for ${entry.entryType === 'opening_balance' ? 'Opening Balance' : 'Manual Bill'}`,
            notes: resolvedNotes,
            paymentMethod: resolvedMethod,
            referenceNumber: resolvedRef,
            parentEntry: entry._id,
            customerSnapshot: {
              customerName: customer.customerName,
              phone: customer.phone,
              outstandingBefore: customer.outstandingBalance || 0
            },
            createdBy: attribution
          });

          meParentBulkOps.push({
            updateOne: {
              filter: {
                _id: entry._id,
                tenantId,
                paymentType: 'Credit',
                entryType: { $in: ['opening_balance', 'manual_bill'] },
                $expr: { $lte: [{ $add: [{ $ifNull: ['$paidAmount', 0] }, alloc.amount] }, { $add: ['$amount', 0.001] }] }
              },
              update: {
                $inc: { paidAmount: alloc.amount }
              }
            }
          });

          sumAllocated = round2(sumAllocated + alloc.amount);
        }
      }

      // Parallel independent writes — each invoice/entry gets its own distinct record
      const [insertedPayments, invoiceBulkRes, insertedMEs, meParentBulkRes] = await Promise.all([
        paymentDocs.length > 0 ? Payment.insertMany(paymentDocs, sessionOpt) : Promise.resolve([]),
        invoiceBulkOps.length > 0 ? Invoice.bulkWrite(invoiceBulkOps, sessionOpt) : Promise.resolve(null),
        meAdjustmentDocs.length > 0 ? ManualEntry.insertMany(meAdjustmentDocs, sessionOpt) : Promise.resolve([]),
        meParentBulkOps.length > 0 ? ManualEntry.bulkWrite(meParentBulkOps, sessionOpt) : Promise.resolve(null)
      ]);

      if (invoiceBulkRes && invoiceBulkRes.modifiedCount !== invoiceBulkOps.length) {
        const err = new Error('One or more invoices changed concurrently. Please refresh and try again.');
        err.statusCode = 409;
        throw err;
      }
      if (meParentBulkRes && meParentBulkRes.modifiedCount !== meParentBulkOps.length) {
        const err = new Error('One or more manual entries changed concurrently or exceeded remaining balance. Please refresh and try again.');
        err.statusCode = 409;
        throw err;
      }

      // Single atomic customer balance decrement (avoids WriteConflict storms)
      const updatedCustomer = await Customer.findOneAndUpdate(
        { _id: customerObjId, tenantId },
        { $inc: { outstandingBalance: -sumAllocated } },
        { new: true, ...sessionOpt }
      );

      createdPayments = insertedPayments;
      createdManualEntries = insertedMEs;
      totalAllocated = sumAllocated;
      totalInvoiceAmount = sumInvoiceAmt;
      updatedCustomerBalance = updatedCustomer?.outstandingBalance ?? 0;
    };

    try {
      await session.withTransaction(async () => {
        await executeFifo(session);
      });
    } catch (txError) {
      if (txError.statusCode) throw txError;
      const isReplicaSetMissing =
        txError.message?.includes('Transaction numbers are only allowed') ||
        txError.message?.includes('replica set');
      if (!isReplicaSetMissing) throw txError;
      await executeFifo(null);
    }

    if (createdPayments.length > 0) {
      trackActivity(req, ACTIVITY_TYPES.PAYMENT_RECORDED, {
        amount: totalInvoiceAmount,
        count: createdPayments.length
      });
    }

    res.status(201).json({
      success: true,
      message: 'FIFO payments recorded successfully',
      count: createdPayments.length + createdManualEntries.length,
      totalAllocated,
      payments: createdPayments,
      manualEntries: createdManualEntries,
      customerOutstandingBalance: updatedCustomerBalance
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
    }
    next(error);
  } finally {
    session.endSession();
  }
};

// @desc    Get all payments
// @route   GET /api/payments
// @access  Private
exports.getPayments = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const skip = (page - 1) * limit;
    const tenantId = getTenantId(req);

    const query = { tenantId };

    // Filter by customer (cast to ObjectId so aggregate $match matches!)
    if (req.query.customerId) {
      if (!mongoose.Types.ObjectId.isValid(String(req.query.customerId))) {
        return res.status(400).json({ success: false, message: 'Invalid customer ID' });
      }
      query.customer = new mongoose.Types.ObjectId(String(req.query.customerId));
    }

    // Filter by payment method
    if (req.query.paymentMethod) {
      query.paymentMethod = String(req.query.paymentMethod);
    }

    // Filter by date range using IST boundaries
    if (req.query.startDate || req.query.endDate) {
      query.paymentDate = {};
      if (req.query.startDate) {
        const start = parseISTDateBoundary(req.query.startDate, false);
        if (start) query.paymentDate.$gte = start;
      }
      if (req.query.endDate) {
        const end = parseISTDateBoundary(req.query.endDate, true);
        if (end) query.paymentDate.$lte = end;
      }
      if (Object.keys(query.paymentDate).length === 0) {
        delete query.paymentDate;
      }
    }

    const payments = await Payment.find(query)
      .populate('customer', 'customerName phone')
      .populate('invoice', 'invoiceNumber totals.netTotal')
      .sort({ paymentDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Payment.countDocuments(query);

    // Calculate totals
    const aggregation = await Payment.aggregate([
      { $match: query },
      { $group: { _id: null, totalAmount: { $sum: '$amount' } } }
    ]);

    res.status(200).json({
      success: true,
      count: payments.length,
      total,
      totalAmount: aggregation[0]?.totalAmount || 0,
      page,
      pages: Math.ceil(total / limit),
      payments
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single payment
// @route   GET /api/payments/:id
// @access  Private
exports.getPayment = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const payment = await Payment.findOne({
      _id: req.params.id,
      tenantId
    })
      .populate('customer', 'customerName phone address')
      .populate('invoice', 'invoiceNumber invoiceDate totals');

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Payment not found'
      });
    }

    res.status(200).json({
      success: true,
      payment
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get payments by customer
// @route   GET /api/payments/customer/:customerId
// @access  Private
exports.getPaymentsByCustomer = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;
    const tenantId = getTenantId(req);
    const customerId = req.params.customerId;

    const mongoose = require('mongoose');
    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid customerId'
      });
    }

    const customerObjectId = new mongoose.Types.ObjectId(customerId);
    
    const query = { tenantId, customer: customerObjectId };
    const meQuery = {
      tenantId,
      customer: customerObjectId,
      entryType: { $in: ['payment_adjustment', 'credit_adjustment'] }
    };

    const [result = {}] = await Payment.aggregate([
      { $match: query },
      {
        $addFields: {
          sortDate: buildCollectionSortDateExpression('paymentDate'),
          isManualEntry: false
        }
      },
      {
        $project: {
          _id: 1,
          paymentDate: 1,
          createdAt: 1,
          amount: 1,
          paymentMethod: 1,
          referenceNumber: 1,
          notes: 1,
          customer: 1,
          invoice: 1,
          invoiceSnapshot: 1,
          isManualEntry: 1,
          sortDate: 1
        }
      },
      {
        $unionWith: {
          coll: ManualEntry.collection.name,
          pipeline: [
            { $match: meQuery },
            {
              $addFields: {
                paymentDate: '$entryDate',
                sortDate: buildCollectionSortDateExpression('entryDate'),
                isManualEntry: true
              }
            },
            {
              $project: {
                _id: 1,
                paymentDate: 1,
                createdAt: 1,
                amount: 1,
                paymentMethod: { $ifNull: ['$paymentMethod', 'Cash'] },
                referenceNumber: { $ifNull: ['$referenceNumber', ''] },
                notes: { $ifNull: ['$description', '$notes'] },
                customer: 1,
                invoice: { $literal: null },
                invoiceSnapshot: { $literal: null },
                isManualEntry: 1,
                entryType: 1,
                description: 1,
                sortDate: 1
              }
            }
          ]
        }
      },
      {
        $facet: {
          items: [
            { $sort: { sortDate: -1, createdAt: -1, _id: -1 } },
            { $skip: skip },
            { $limit: limit },
            {
              $lookup: {
                from: Invoice.collection.name,
                localField: 'invoice',
                foreignField: '_id',
                as: 'invoiceDoc'
              }
            },
            { $unwind: { path: '$invoiceDoc', preserveNullAndEmptyArrays: true } },
            {
              $lookup: {
                from: Customer.collection.name,
                localField: 'customer',
                foreignField: '_id',
                as: 'customerDoc'
              }
            },
            { $unwind: { path: '$customerDoc', preserveNullAndEmptyArrays: true } },
            {
              $project: {
                _id: 1,
                paymentDate: 1,
                createdAt: 1,
                amount: 1,
                paymentMethod: 1,
                referenceNumber: 1,
                notes: 1,
                customer: {
                  $cond: [
                    { $ifNull: ['$customerDoc._id', false] },
                    {
                      _id: '$customerDoc._id',
                      customerName: '$customerDoc.customerName',
                      phone: '$customerDoc.phone'
                    },
                    '$customer'
                  ]
                },
                invoice: {
                  $cond: [
                    { $ifNull: ['$invoiceDoc._id', false] },
                    {
                      _id: '$invoiceDoc._id',
                      invoiceNumber: '$invoiceDoc.invoiceNumber',
                      invoiceDate: '$invoiceDoc.invoiceDate',
                      totals: { netTotal: '$invoiceDoc.totals.netTotal' },
                      paidAmount: '$invoiceDoc.paidAmount',
                      paymentType: '$invoiceDoc.paymentType'
                    },
                    null
                  ]
                },
                invoiceSnapshot: 1,
                isManualEntry: 1,
                entryType: 1,
                description: 1
              }
            }
          ],
          metadata: [{ $count: 'total' }],
          totals: [{ $group: { _id: null, totalPaid: { $sum: '$amount' } } }]
        }
      }
    ]).allowDiskUse(true);

    const paginatedPayments = result.items || [];
    const total = result.metadata?.[0]?.total || 0;
    const pages = Math.ceil(total / limit);
    const totalPaid = result.totals?.[0]?.totalPaid || 0;

    res.status(200).json({
      success: true,
      items: paginatedPayments,
      pagination: {
        page,
        limit,
        total,
        hasMore: page < pages
      },
      // Backward compatibility
      count: paginatedPayments.length,
      totalPaid,
      payments: paginatedPayments
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get payments by invoice
// @route   GET /api/payments/invoice/:invoiceId
// @access  Private
exports.getPaymentsByInvoice = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const invoice = await Invoice.findOne({
      _id: req.params.invoiceId,
      tenantId
    });
    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found'
      });
    }

    const payments = await Payment.find({ invoice: req.params.invoiceId, tenantId })
      .sort({ paymentDate: -1 });

    const creditNoteTotal = await getInvoiceCreditNoteTotal(invoice._id, tenantId);
    const totalPaid = round2(payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0));
    const remainingAmount = Math.max(0, round2(getRoundedNumber(invoice.totals.netTotal) - totalPaid - creditNoteTotal));

    res.status(200).json({
      success: true,
      count: payments.length,
      invoiceTotal: invoice.totals.netTotal,
      creditNoteTotal,
      totalPaid,
      remainingAmount,
      paymentStatus: invoice.paymentStatus,
      payments
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a payment
// @route   PUT /api/payments/:id
// @access  Private
exports.updatePayment = async (req, res, next) => {
  const session = await mongoose.startSession();

  try {
    const { amount, paymentDate, paymentMethod, referenceNumber, notes } = req.body;
    const tenantId = getTenantId(req);

    let updatedPaymentDoc = null;

    await session.withTransaction(async () => {
      const payment = await Payment.findOne({
        _id: req.params.id,
        tenantId
      }).session(session);

      if (!payment) {
        const err = new Error('Payment not found');
        err.statusCode = 404;
        throw err;
      }

      const invoice = await Invoice.findOne({
        _id: payment.invoice,
        tenantId
      }).session(session);

      if (!invoice) {
        const err = new Error('Associated invoice not found');
        err.statusCode = 404;
        throw err;
      }

      if (invoice.status === 'Cancelled') {
        const err = new Error('Cannot edit payment for a cancelled invoice');
        err.statusCode = 400;
        throw err;
      }

      // If amount is being changed, validate it
      if (amount !== undefined) {
        const rawNum = Number(amount);
        if (!Number.isFinite(rawNum) || Number.isNaN(rawNum) || rawNum <= 0) {
          const err = new Error('Payment amount must be greater than 0');
          err.statusCode = 400;
          throw err;
        }

        const newAmount = round2(amount);
        if (newAmount <= 0) {
          const err = new Error('Payment amount must be greater than 0');
          err.statusCode = 400;
          throw err;
        }

        // How much room is available after payments AND credit notes?
        const creditNoteTotal = await getInvoiceCreditNoteTotal(invoice._id, tenantId, session);
        const currentRemaining = Math.max(0, round2(getRoundedNumber(invoice.totals?.netTotal) - getRoundedNumber(invoice.paidAmount) - creditNoteTotal));
        const maxAllowed = round2(currentRemaining + getRoundedNumber(payment.amount));

        if (newAmount > maxAllowed) {
          const err = new Error(`Payment amount (₹${newAmount}) exceeds maximum allowed (₹${maxAllowed})`);
          err.statusCode = 400;
          throw err;
        }

        // Update invoice paidAmount by the delta
        const delta = round2(newAmount - getRoundedNumber(payment.amount));
        if (delta !== 0) {
          if (invoice.status !== 'Cancelled') {
            const customer = await Customer.findOne({
              _id: payment.customer,
              tenantId
            }).session(session);

            if (!customer) {
              const err = new Error('Associated customer not found');
              err.statusCode = 404;
              throw err;
            }

            // Atomic decrement: delta > 0 reduces balance (-delta), delta < 0 increases balance (-delta)
            await Customer.findOneAndUpdate(
              { _id: payment.customer, tenantId },
              { $inc: { outstandingBalance: -delta } },
              { session }
            );
          }

          const newPaidAmount = round2(getRoundedNumber(invoice.paidAmount) + delta);
          const newPaymentStatus = derivePaymentStatus(invoice.totals?.netTotal, newPaidAmount, creditNoteTotal);

          await Invoice.findOneAndUpdate({
            _id: invoice._id,
            tenantId
          }, {
            $inc: { paidAmount: delta },
            $set: { paymentStatus: newPaymentStatus }
          }, { session });
        }

        payment.amount = newAmount;
      }

      // Update other fields if provided
      if (paymentDate !== undefined) payment.paymentDate = resolvePaymentDate(paymentDate);
      if (paymentMethod !== undefined) payment.paymentMethod = paymentMethod;
      if (referenceNumber !== undefined) payment.referenceNumber = referenceNumber;
      if (notes !== undefined) payment.notes = notes;

      await payment.save({ session });
      updatedPaymentDoc = payment;
    });

    res.status(200).json({
      success: true,
      message: 'Payment updated successfully',
      payment: updatedPaymentDoc
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
    }
    next(error);
  } finally {
    session.endSession();
  }
};

// @desc    Delete/reverse a payment
// @route   DELETE /api/payments/:id
// @access  Private
exports.deletePayment = async (req, res, next) => {
  const session = await mongoose.startSession();

  try {
    const tenantId = getTenantId(req);

    await session.withTransaction(async () => {
      const payment = await Payment.findOne({
        _id: req.params.id,
        tenantId
      }).session(session);

      if (!payment) {
        const err = new Error('Payment not found');
        err.statusCode = 404;
        throw err;
      }

      // Get the invoice
      const invoice = await Invoice.findOne({
        _id: payment.invoice,
        tenantId
      }).session(session);

      if (!invoice) {
        const err = new Error('Associated invoice not found');
        err.statusCode = 404;
        throw err;
      }

      // Reverse the payment on invoice (accounting for Credit Notes)
      const creditNoteTotal = await getInvoiceCreditNoteTotal(invoice._id, tenantId, session);
      const newPaidAmount = Math.max(0, round2(getRoundedNumber(invoice.paidAmount) - getRoundedNumber(payment.amount)));
      const newPaymentStatus = derivePaymentStatus(invoice.totals?.netTotal, newPaidAmount, creditNoteTotal);

      await Invoice.findOneAndUpdate({
        _id: payment.invoice,
        tenantId
      }, {
        $inc: { paidAmount: -payment.amount },
        $set: { paymentStatus: newPaymentStatus }
      }, { session });

      // Increase customer outstanding balance atomically (reversing a Cash bill payment re-opens its due!)
      if (invoice.status !== 'Cancelled') {
        await Customer.findOneAndUpdate({
          _id: payment.customer,
          tenantId
        }, {
          $inc: { outstandingBalance: payment.amount }
        }, { session });
      }

      // Delete the payment
      await Payment.findOneAndDelete({
        _id: req.params.id,
        tenantId
      }, { session });
    });

    res.status(200).json({
      success: true,
      message: 'Payment deleted and reversed successfully'
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
    }
    next(error);
  } finally {
    session.endSession();
  }
};

