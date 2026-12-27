const mongoose = require('mongoose');
const ManualEntry = require('../models/ManualEntry');
const Customer = require('../models/Customer');
const { getAttribution } = require('../middleware/auth');
const getTenantId = require('../utils/getTenantId');
const { escapeRegex } = require('../utils/searchUtils');
const { round } = require('../utils/invoiceCalculator');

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
const resolveEntryDate = (inputDate) => {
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

/**
 * @desc    Create a new manual entry
 * @route   POST /api/manual-entries
 * @access  Private
 */
exports.createManualEntry = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { customerId, entryType, paymentType, amount, entryDate, description, notes } = req.body;
    const tenantId = getTenantId(req);
    const normalizedAmount = round(Number(amount));
    if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Amount must be greater than 0' });
    }

    let createdEntry = null;
    let updatedCustomer = null;

    await session.withTransaction(async () => {
      const customer = await Customer.findOne({ _id: customerId, tenantId }).session(session);
      if (!customer) {
        const err = new Error('Customer not found');
        err.statusCode = 404;
        throw err;
      }

      if (customer.isActive === false) {
        const err = new Error('Cannot create manual entry for an inactive customer');
        err.statusCode = 400;
        throw err;
      }

      let outstandingChange = 0;
      let totalPurchasesChange = 0;

      switch (entryType) {
        case 'opening_balance':
        case 'manual_bill':
          totalPurchasesChange = normalizedAmount;
          if (paymentType === 'Credit') {
            outstandingChange = normalizedAmount;
          }
          break;
        case 'payment_adjustment':
        case 'credit_adjustment':
          outstandingChange = -normalizedAmount;
          break;
        default: {
          const err = new Error('Invalid entry type');
          err.statusCode = 400;
          throw err;
        }
      }

      const [manualEntry] = await ManualEntry.create([{
        tenantId,
        customer: customerId,
        entryType,
        paymentType,
        amount: normalizedAmount,
        entryDate: resolveEntryDate(entryDate),
        description,
        notes: notes || '',
        affectInventory: false,
        excludeFromAnalytics: true,
        customerSnapshot: {
          customerName: customer.customerName,
          phone: customer.phone,
          outstandingBefore: customer.outstandingBalance || 0
        },
        createdBy: getAttribution(req)
      }], { session });
      createdEntry = manualEntry;

      const incrementFields = {};
      if (outstandingChange !== 0) incrementFields.outstandingBalance = outstandingChange;
      if (totalPurchasesChange !== 0) incrementFields.totalPurchases = totalPurchasesChange;

      if (Object.keys(incrementFields).length > 0) {
        updatedCustomer = await Customer.findOneAndUpdate(
          { _id: customerId, tenantId },
          { $inc: incrementFields },
          { new: true, session }
        );
      } else {
        updatedCustomer = customer;
      }
    });

    res.status(201).json({
      success: true,
      manualEntry: createdEntry,
      customerBalance: {
        outstandingBalance: updatedCustomer.outstandingBalance,
        totalPurchases: updatedCustomer.totalPurchases
      }
    });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    next(error);
  } finally {
    session.endSession();
  }
};

/**
 * @desc    Get all manual entries
 * @route   GET /api/manual-entries
 * @access  Private
 */
exports.getManualEntries = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const skip = (page - 1) * limit;
    const tenantId = getTenantId(req);

    const query = { tenantId };

    // Search by customer name or phone
    if (req.query.search) {
      const searchRegex = new RegExp(escapeRegex(req.query.search), 'i');
      query.$or = [
        { 'customerSnapshot.customerName': searchRegex },
        { 'customerSnapshot.phone': searchRegex }
      ];
    }

    // Filter by customer
    if (req.query.customerId) {
      query.customer = req.query.customerId;
    }

    // Filter by entry type
    if (req.query.entryType) {
      query.entryType = req.query.entryType;
    }

    // Filter by date range using IST boundaries
    if (req.query.startDate || req.query.endDate) {
      query.entryDate = {};
      if (req.query.startDate) {
        const start = parseISTDateBoundary(req.query.startDate, false);
        if (start) query.entryDate.$gte = start;
      }
      if (req.query.endDate) {
        const end = parseISTDateBoundary(req.query.endDate, true);
        if (end) query.entryDate.$lte = end;
      }
      if (Object.keys(query.entryDate).length === 0) {
        delete query.entryDate;
      }
    }

    const manualEntries = await ManualEntry.find(query)
      .populate('customer', 'customerName phone')
      .sort({ entryDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await ManualEntry.countDocuments(query);

    res.status(200).json({
      success: true,
      manualEntries,
      total,
      page,
      pages: Math.ceil(total / limit)
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get single manual entry
 * @route   GET /api/manual-entries/:id
 * @access  Private
 */
exports.getManualEntry = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const manualEntry = await ManualEntry.findOne({
      _id: req.params.id,
      tenantId
    })
      .populate('customer', 'customerName phone outstandingBalance');

    if (!manualEntry) {
      return res.status(404).json({
        success: false,
        message: 'Manual entry not found'
      });
    }

    res.status(200).json({
      success: true,
      manualEntry
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get manual entries for a specific customer
// @route   GET /api/manual-entries/customer/:customerId
// @access  Private
exports.getManualEntriesByCustomer = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;
    const tenantId = getTenantId(req);
    
    const query = { tenantId, customer: req.params.customerId };

    const manualEntries = await ManualEntry.find(query)
      .sort({ entryDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await ManualEntry.countDocuments(query);
    const pages = Math.ceil(total / limit);

    res.status(200).json({
      success: true,
      items: manualEntries,
      pagination: {
        page,
        limit,
        total,
        hasMore: page < pages
      },
      // Backward compatibility
      manualEntries
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get unpaid opening balance entries for a customer
 * @route   GET /api/manual-entries/customer/:customerId/unpaid
 * @access  Private
 */
exports.getUnpaidOpeningBalances = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const unpaidEntries = await ManualEntry.find({
      tenantId,
      customer: req.params.customerId,
      entryType: { $in: ['opening_balance', 'manual_bill'] },
      paymentType: 'Credit',
      $expr: { $gt: ['$amount', { $ifNull: ['$paidAmount', 0] }] }
    })
      .sort({ entryDate: -1 })
      .limit(200);

    res.status(200).json({
      success: true,
      manualEntries: unpaidEntries
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Record payment against an opening balance or credit manual bill entry
 * @route   POST /api/manual-entries/:id/payment
 * @access  Private
 */
exports.recordPaymentAgainstEntry = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const tenantId = getTenantId(req);
    const { amount, paymentDate, paymentMethod, referenceNumber, notes } = req.body;
    const normalizedAmount = round(Number(amount));

    if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Payment amount must be greater than 0'
      });
    }

    let updatedEntry = null;
    let paymentEntry = null;
    let updatedCustomer = null;

    await session.withTransaction(async () => {
      const existingEntry = await ManualEntry.findOne({
        _id: req.params.id,
        tenantId
      }).session(session);

      if (!existingEntry) {
        const err = new Error('Manual entry not found');
        err.statusCode = 404;
        throw err;
      }

      if (existingEntry.paymentType !== 'Credit' ||
          (existingEntry.entryType !== 'opening_balance' && existingEntry.entryType !== 'manual_bill')) {
        const err = new Error('This entry type cannot accept payments');
        err.statusCode = 400;
        throw err;
      }

      const customer = await Customer.findOne({
        _id: existingEntry.customer,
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

      const remainingBalance = round(existingEntry.amount - (existingEntry.paidAmount || 0));
      if (remainingBalance <= 0) {
        const err = new Error('This entry is already fully paid');
        err.statusCode = 400;
        throw err;
      }
      if (normalizedAmount > remainingBalance) {
        const err = new Error(`Payment amount cannot exceed remaining balance (₹${remainingBalance})`);
        err.statusCode = 400;
        throw err;
      }

      // Atomic conditional increment prevents concurrent overpayments
      updatedEntry = await ManualEntry.findOneAndUpdate(
        {
          _id: req.params.id,
          tenantId,
          paymentType: 'Credit',
          entryType: { $in: ['opening_balance', 'manual_bill'] },
          $expr: { $lte: [{ $add: [{ $ifNull: ['$paidAmount', 0] }, normalizedAmount] }, { $add: ['$amount', 0.001] }] }
        },
        { $inc: { paidAmount: normalizedAmount } },
        { new: true, session }
      );
      if (!updatedEntry) {
        const err = new Error('Payment conflicts with a concurrent update or exceeds remaining balance');
        err.statusCode = 409;
        throw err;
      }

      const [createdPay] = await ManualEntry.create([{
        tenantId,
        customer: existingEntry.customer,
        entryType: 'payment_adjustment',
        paymentType: 'Cash',
        amount: normalizedAmount,
        entryDate: resolveEntryDate(paymentDate),
        description: `Payment for ${existingEntry.entryType === 'opening_balance' ? 'Opening Balance' : 'Manual Bill'}`,
        notes: notes || '',
        paymentMethod: paymentMethod || 'Cash',
        referenceNumber: referenceNumber || '',
        parentEntry: existingEntry._id,
        customerSnapshot: {
          customerName: customer.customerName,
          phone: customer.phone,
          outstandingBefore: customer.outstandingBalance || 0
        },
        createdBy: getAttribution(req)
      }], { session });
      paymentEntry = createdPay;

      updatedCustomer = await Customer.findOneAndUpdate(
        { _id: existingEntry.customer, tenantId },
        { $inc: { outstandingBalance: -normalizedAmount } },
        { new: true, session }
      );
    });

    res.status(200).json({
      success: true,
      message: 'Payment recorded successfully',
      manualEntry: updatedEntry,
      paymentEntry,
      newRemainingBalance: round(Math.max(0, updatedEntry.amount - updatedEntry.paidAmount)),
      customerOutstandingBalance: updatedCustomer.outstandingBalance
    });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    next(error);
  } finally {
    session.endSession();
  }
};

/**
 * @desc    Update a manual entry (amount, date, description, notes, paymentMethod)
 * @route   PUT /api/manual-entries/:id
 * @access  Private/Admin
 */
exports.updateManualEntry = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const tenantId = getTenantId(req);
    const { amount, entryDate, description, notes, paymentMethod, referenceNumber } = req.body;
    let updatedDoc = null;

    await session.withTransaction(async () => {
      const manualEntry = await ManualEntry.findOne({
        _id: req.params.id,
        tenantId
      }).session(session);

      if (!manualEntry) {
        const err = new Error('Manual entry not found');
        err.statusCode = 404;
        throw err;
      }

      if (amount !== undefined) {
        const normalizedAmount = round(Number(amount));
        if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
          const err = new Error('Amount must be greater than 0');
          err.statusCode = 400;
          throw err;
        }
        if (['opening_balance', 'manual_bill'].includes(manualEntry.entryType) &&
            normalizedAmount < round(manualEntry.paidAmount || 0)) {
          const err = new Error(`Amount cannot be reduced below already paid amount (₹${round(manualEntry.paidAmount || 0)})`);
          err.statusCode = 400;
          throw err;
        }
      }

      let oldOutstandingChange = 0;
      let oldTotalPurchasesChange = 0;
      switch (manualEntry.entryType) {
        case 'opening_balance':
        case 'manual_bill':
          oldTotalPurchasesChange = manualEntry.amount;
          if (manualEntry.paymentType === 'Credit') oldOutstandingChange = manualEntry.amount;
          break;
        case 'payment_adjustment':
        case 'credit_adjustment':
          oldOutstandingChange = -manualEntry.amount;
          break;
      }

      if (amount !== undefined) manualEntry.amount = round(Number(amount));
      if (entryDate !== undefined) manualEntry.entryDate = resolveEntryDate(entryDate);
      if (description !== undefined) manualEntry.description = description;
      if (notes !== undefined) manualEntry.notes = notes;
      if (paymentMethod !== undefined) manualEntry.paymentMethod = paymentMethod;
      if (referenceNumber !== undefined) manualEntry.referenceNumber = referenceNumber;

      let newOutstandingChange = 0;
      let newTotalPurchasesChange = 0;
      switch (manualEntry.entryType) {
        case 'opening_balance':
        case 'manual_bill':
          newTotalPurchasesChange = manualEntry.amount;
          if (manualEntry.paymentType === 'Credit') newOutstandingChange = manualEntry.amount;
          break;
        case 'payment_adjustment':
        case 'credit_adjustment':
          newOutstandingChange = -manualEntry.amount;
          break;
      }

      const outstandingDelta = round(newOutstandingChange - oldOutstandingChange);
      const totalPurchasesDelta = round(newTotalPurchasesChange - oldTotalPurchasesChange);

      await manualEntry.save({ session });

      if (manualEntry.parentEntry && manualEntry.entryType === 'payment_adjustment' && amount !== undefined) {
        const paymentDelta = round((-newOutstandingChange) - (-oldOutstandingChange));
        if (paymentDelta !== 0) {
          await ManualEntry.findOneAndUpdate(
            { _id: manualEntry.parentEntry, tenantId },
            { $inc: { paidAmount: paymentDelta } },
            { session }
          );
        }
      }

      const incrementFields = {};
      if (outstandingDelta !== 0) incrementFields.outstandingBalance = outstandingDelta;
      if (totalPurchasesDelta !== 0) incrementFields.totalPurchases = totalPurchasesDelta;

      if (Object.keys(incrementFields).length > 0) {
        await Customer.findOneAndUpdate(
          { _id: manualEntry.customer, tenantId },
          { $inc: incrementFields },
          { session }
        );
      }

      updatedDoc = manualEntry;
    });

    res.status(200).json({
      success: true,
      message: 'Manual entry updated successfully',
      manualEntry: updatedDoc
    });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    next(error);
  } finally {
    session.endSession();
  }
};

/**
 * @desc    Delete manual entry (admin only)
 * @route   DELETE /api/manual-entries/:id
 * @access  Private/Admin
 */
exports.deleteManualEntry = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const tenantId = getTenantId(req);

    await session.withTransaction(async () => {
      // Prevent orphaning child payment_adjustment records linked to an opening_balance / manual_bill
      const hasChildren = await ManualEntry.exists({
        tenantId,
        parentEntry: req.params.id
      }).session(session);
      if (hasChildren) {
        const err = new Error('Delete linked payment adjustments first before deleting this entry');
        err.statusCode = 400;
        throw err;
      }

      // Atomic claim prevents double reversal on concurrent DELETE calls
      const manualEntry = await ManualEntry.findOneAndDelete(
        { _id: req.params.id, tenantId },
        { session }
      );

      if (!manualEntry) {
        const err = new Error('Manual entry not found');
        err.statusCode = 404;
        throw err;
      }

      let outstandingChange = 0;
      let totalPurchasesChange = 0;

      switch (manualEntry.entryType) {
        case 'opening_balance':
        case 'manual_bill':
          totalPurchasesChange = -round(manualEntry.amount);
          if (manualEntry.paymentType === 'Credit') {
            const remaining = Math.max(0, round(manualEntry.amount - (manualEntry.paidAmount || 0)));
            outstandingChange = -remaining;
          }
          break;
        case 'payment_adjustment':
        case 'credit_adjustment':
          outstandingChange = round(manualEntry.amount);
          break;
      }

      const incrementFields = {};
      if (outstandingChange !== 0) incrementFields.outstandingBalance = outstandingChange;
      if (totalPurchasesChange !== 0) incrementFields.totalPurchases = totalPurchasesChange;

      if (Object.keys(incrementFields).length > 0) {
        await Customer.findOneAndUpdate(
          { _id: manualEntry.customer, tenantId },
          { $inc: incrementFields },
          { session }
        );
      }

      if (manualEntry.parentEntry && manualEntry.entryType === 'payment_adjustment') {
        await ManualEntry.findOneAndUpdate(
          { _id: manualEntry.parentEntry, tenantId, paidAmount: { $gte: manualEntry.amount } },
          { $inc: { paidAmount: -manualEntry.amount } },
          { session }
        );
      }
    });

    res.status(200).json({
      success: true,
      message: 'Manual entry deleted successfully'
    });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    next(error);
  } finally {
    session.endSession();
  }
};
