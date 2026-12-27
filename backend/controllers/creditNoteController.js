const mongoose = require('mongoose');
const CreditNote = require('../models/CreditNote');
const Invoice = require('../models/Invoice');
const Product = require('../models/Product');
const Customer = require('../models/Customer');
const Admin = require('../models/Admin');
const { calculateItemAmounts, calculateCreditNoteTotals, round } = require('../utils/invoiceCalculator');
const { getAttribution } = require('../middleware/auth');
const getTenantId = require('../utils/getTenantId');
const { invalidateGstReportCache } = require('./gstReportController');
const Batch = require('../models/Batch');
const inventoryService = require('../services/inventoryService');

const derivePaymentStatus = (totalAmount, paidAmount, creditNoteTotal = 0) => {
  const roundedTotal = round(Number(totalAmount) || 0);
  const roundedPaid = round(Number(paidAmount) || 0);
  const roundedCN = round(Number(creditNoteTotal) || 0);
  const remaining = round(roundedTotal - roundedPaid - roundedCN);
  if (remaining <= 0 && (roundedPaid > 0 || roundedCN > 0 || roundedTotal === 0)) return 'Paid';
  if (roundedPaid > 0 || roundedCN > 0) return 'Partial';
  return 'Unpaid';
};

// @desc    Create credit note (sales return)
// @route   POST /api/credit-notes
// @access  Private
exports.createCreditNote = async (req, res, next) => {
  const session = await mongoose.startSession();

  try {
    const { invoiceId, items, reason } = req.body;
    const tenantId = getTenantId(req);
    let createdCreditNote = null;
    let invoiceDateForCache = null;

    await session.withTransaction(async () => {
      const tenant = await Admin.findById(tenantId).select('preferences').session(session).lean();
      const enableBatchTracking = tenant?.preferences?.enableBatchTracking === true;

      // 1. Validate invoice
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
        const err = new Error('Cannot create credit note for a cancelled invoice');
        err.statusCode = 400;
        throw err;
      }

      invoiceDateForCache = invoice.invoiceDate;

      // 2. Get existing credit notes for this invoice to check already-returned quantities
      const existingCreditNotes = await CreditNote.find({ invoiceId, tenantId }).session(session).lean();
      const alreadyReturnedByRow = {};
      const alreadyReturnedLegacyByProduct = {};
      const alreadyReturnedByBatch = {};
      let prevCreditNoteTotal = 0;

      for (const cn of existingCreditNotes) {
        prevCreditNoteTotal = round(prevCreditNoteTotal + (Number(cn.totals?.netTotal) || 0));
        for (const item of (cn.items || [])) {
          const qty = Number(item.quantityReturned) || 0;
          if (item.invoiceItemId) {
            const rKey = item.invoiceItemId.toString();
            alreadyReturnedByRow[rKey] = (alreadyReturnedByRow[rKey] || 0) + qty;
          } else if (item.productId) {
            const pKey = item.productId.toString();
            alreadyReturnedLegacyByProduct[pKey] = (alreadyReturnedLegacyByProduct[pKey] || 0) + qty;
          }
          if (item.batchId) {
            const bKey = `${item.invoiceItemId?.toString() || item.productId?.toString()}_${item.batchId.toString()}`;
            alreadyReturnedByBatch[bKey] = (alreadyReturnedByBatch[bKey] || 0) + qty;
          }
        }
      }

      // 3. Validate and process each return item
      const isIGST = Boolean(invoice.isIGST || (Number(invoice.totals?.totalIGST) || 0) > 0);
      const processedItems = [];
      const resolvedReturnPlan = [];

      for (const returnItem of items) {
        const qtyReturned = Number(returnItem.quantityReturned) || 0;
        if (qtyReturned <= 0) continue;

        if (!Number.isInteger(qtyReturned)) {
          const err = new Error('Return quantity must be a positive integer');
          err.statusCode = 400;
          throw err;
        }

        // Find the matching invoice row first; split batch invoices can have
        // multiple rows for the same product with different commercial values.
        const invoiceItem = returnItem.invoiceItemId
          ? invoice.items.id(returnItem.invoiceItemId)
          : invoice.items.find(ii =>
              ii.product._id.toString() === String(returnItem.productId)
              && (!returnItem.batchId || ii.batchAllocations?.some(a => a.batchId?.toString() === String(returnItem.batchId)))
            );

        if (!invoiceItem) {
          const err = new Error(`Product ${returnItem.productId} was not part of this invoice`);
          err.statusCode = 400;
          throw err;
        }

        const rowKey = invoiceItem._id?.toString() || String(returnItem.productId);
        const prodKey = invoiceItem.product._id.toString();
        const rowReturned = alreadyReturnedByRow[rowKey] || 0;
        const legacyReturned = alreadyReturnedLegacyByProduct[prodKey] || 0;
        const previouslyReturned = rowReturned + legacyReturned;
        const maxReturnable = Math.max(0, invoiceItem.quantitySold - previouslyReturned);

        if (qtyReturned > maxReturnable) {
          const err = new Error(`Cannot return ${qtyReturned} of ${invoiceItem.product.productName}. Maximum returnable: ${maxReturnable} (sold: ${invoiceItem.quantitySold}, already returned: ${previouslyReturned})`);
          err.statusCode = 400;
          throw err;
        }

        // Immediately record inside loop so duplicate lines in one request cannot bypass maxReturnable
        alreadyReturnedByRow[rowKey] = rowReturned + qtyReturned;

        // Calculate credit amounts using the original rate AND schemeDiscount
        const rate = invoiceItem.ratePerUnit;
        const gstPercent = invoiceItem.product.gstPercentage;
        const schemeDiscount = Number(invoiceItem.schemeDiscount) || 0;
        const amounts = calculateItemAmounts(
          qtyReturned,
          rate,
          gstPercent,
          schemeDiscount,
          isIGST
        );

        processedItems.push({
          invoiceItemId: invoiceItem._id,
          productId: invoiceItem.product._id,
          batchId: returnItem.batchId,
          batchNo: returnItem.batchNo || invoiceItem.batchAllocations?.[0]?.batchNo || invoiceItem.product.batchNo,
          productName: invoiceItem.product.productName,
          quantityReturned: qtyReturned,
          rate,
          gstPercent,
          taxableAmount: amounts.taxableAmount,
          gstAmount: amounts.gstAmount,
          cgstAmount: amounts.cgstAmount,
          sgstAmount: amounts.sgstAmount,
          igstAmount: amounts.igstAmount,
          totalAmount: amounts.totalAmount
        });

        resolvedReturnPlan.push({ returnItem, invoiceItem, qtyReturned, rowKey });
      }

      if (processedItems.length === 0) {
        const err = new Error('No items to return');
        err.statusCode = 400;
        throw err;
      }

      // 4. Generate credit note number upfront so audit records carry the final ID
      const lastCN = await CreditNote.findOne({ tenantId }).sort({ createdAt: -1 }).session(session);
      let creditNoteNumber;
      if (lastCN && lastCN.creditNoteNumber) {
        const lastNum = parseInt(lastCN.creditNoteNumber.split('-').pop(), 10);
        creditNoteNumber = `CN-${new Date().getFullYear()}-${String(isNaN(lastNum) ? 1 : lastNum + 1).padStart(4, '0')}`;
      } else {
        creditNoteNumber = `CN-${new Date().getFullYear()}-0001`;
      }

      const attribution = getAttribution(req);

      // 5. Restore stock to product's currentStockQty or Batch(es) and record StockMovement
      for (const { returnItem, invoiceItem, qtyReturned, rowKey } of resolvedReturnPlan) {
        const hasAllocations = Array.isArray(invoiceItem.batchAllocations) && invoiceItem.batchAllocations.length > 0;

        if (enableBatchTracking && hasAllocations) {
          const allocationsToRestore = [];

          if (returnItem.batchId) {
            const matchAlloc = invoiceItem.batchAllocations.find(a => a.batchId?.toString() === String(returnItem.batchId));
            if (!matchAlloc) {
              const err = new Error(`Batch ${returnItem.batchId} was not allocated for ${invoiceItem.product.productName}`);
              err.statusCode = 400;
              throw err;
            }
            const allocObj = typeof matchAlloc.toObject === 'function' ? matchAlloc.toObject() : matchAlloc;
            const bKey = `${rowKey}_${String(returnItem.batchId)}`;
            const batchPrevReturned = alreadyReturnedByBatch[bKey] || 0;
            const batchAvail = Math.max(0, (Number(allocObj.quantity) || 0) - batchPrevReturned);
            if (qtyReturned > batchAvail) {
              const err = new Error(`Cannot return ${qtyReturned} to batch ${allocObj.batchNo || returnItem.batchId}. Remaining allocated: ${batchAvail}`);
              err.statusCode = 400;
              throw err;
            }
            alreadyReturnedByBatch[bKey] = batchPrevReturned + qtyReturned;
            allocationsToRestore.push({ ...allocObj, quantity: qtyReturned });
          } else {
            // Distribute LIFO across batchAllocations, capping each restore to its remaining allocated qty
            let rem = qtyReturned;
            for (let idx = invoiceItem.batchAllocations.length - 1; idx >= 0 && rem > 0; idx--) {
              const alloc = invoiceItem.batchAllocations[idx];
              const allocObj = typeof alloc.toObject === 'function' ? alloc.toObject() : alloc;
              const bid = allocObj.batchId?.toString() || '';
              const bKey = bid ? `${rowKey}_${bid}` : null;
              const batchPrevReturned = bKey ? (alreadyReturnedByBatch[bKey] || 0) : 0;
              const batchAvail = Math.max(0, (Number(allocObj.quantity) || 0) - batchPrevReturned);
              if (batchAvail <= 0) continue;
              const take = Math.min(rem, batchAvail);
              if (bKey) alreadyReturnedByBatch[bKey] = batchPrevReturned + take;
              allocationsToRestore.push({ ...allocObj, quantity: take });
              rem -= take;
            }
            if (rem > 0) {
              const fallbackAlloc = invoiceItem.batchAllocations[0];
              const fbObj = typeof fallbackAlloc.toObject === 'function' ? fallbackAlloc.toObject() : fallbackAlloc;
              allocationsToRestore.push({ ...fbObj, quantity: rem });
            }
          }

          await inventoryService.restoreBatchAllocations(
            tenantId,
            invoiceItem.product._id,
            allocationsToRestore,
            qtyReturned,
            invoice._id,
            `Sales Return: ${creditNoteNumber}`,
            'sales_return',
            session,
            {
              referenceType: 'CreditNote',
              referenceId: creditNoteNumber,
              createdBy: attribution
            }
          );
        } else {
          const productDoc = await Product.findOne({ _id: invoiceItem.product._id, tenantId }).session(session);
          const previousQty = productDoc ? (productDoc.currentStockQty ?? 0) : 0;
          const newQty = previousQty + qtyReturned;

          await Product.updateOne(
            { _id: invoiceItem.product._id, tenantId },
            {
              $inc: { currentStockQty: qtyReturned, stockVersion: 1 },
              $push: {
                stockHistory: {
                  type: 'sales_return',
                  changeQty: qtyReturned,
                  previousQty,
                  newQty,
                  reference: `Sales Return: ${creditNoteNumber}`,
                  timestamp: new Date(),
                  adjustedBy: attribution
                }
              }
            },
            { session }
          );

          await inventoryService.recordStockMovement({
            tenantId,
            productId: invoiceItem.product._id,
            batchId: null,
            type: 'SALE_RETURN',
            quantity: qtyReturned,
            rate: invoiceItem.ratePerUnit || 0,
            totalValue: (invoiceItem.ratePerUnit || 0) * qtyReturned,
            referenceType: 'CreditNote',
            referenceId: creditNoteNumber,
            createdBy: attribution
          }, session);
        }
      }

      // 6. Calculate canonical rounded credit note totals (integer netTotal + rawNetTotal + roundOff)
      const totals = calculateCreditNoteTotals(processedItems);

      // 7. Get admin info and create credit note
      const adminInfo = await Admin.findById(tenantId).session(session);

      const creditNote = await CreditNote.create([{
        tenantId,
        creditNoteNumber,
        invoiceId: invoice._id,
        invoiceNumber: invoice.invoiceNumber,
        customer: {
          _id: invoice.customer._id,
          customerName: invoice.customer.customerName,
          phone: invoice.customer.phone,
          gstin: invoice.customer.gstin
        },
        distributor: adminInfo ? {
          firmName: adminInfo.firmName,
          firmAddress: adminInfo.firmAddress,
          firmPhone: adminInfo.firmPhone || adminInfo.phone || '',
          firmGSTIN: adminInfo.firmGSTIN || '',
          firmDL: adminInfo.firmDL || ''
        } : undefined,
        items: processedItems,
        isIGST,
        totals,
        reason: reason || '',
        createdBy: attribution
      }], { session });

      createdCreditNote = creditNote[0];

      // 8. Sync parent invoice paymentStatus (CN + paidAmount against invoice netTotal)
      const totalCNForInvoice = round(prevCreditNoteTotal + totals.netTotal);
      const newInvoicePaymentStatus = derivePaymentStatus(invoice.totals?.netTotal, invoice.paidAmount, totalCNForInvoice);
      if (invoice.paymentStatus !== newInvoicePaymentStatus) {
        await Invoice.updateOne(
          { _id: invoice._id, tenantId },
          { $set: { paymentStatus: newInvoicePaymentStatus } },
          { session }
        );
      }

      // 9. Update customer credit balance & immediately reduce outstandingBalance by unpaid portion covered by CN
      const invoiceUnpaidBeforeCN = Math.max(0, round((Number(invoice.totals?.netTotal) || 0) - (Number(invoice.paidAmount) || 0) - prevCreditNoteTotal));
      const outstandingReduction = Math.min(totals.netTotal, invoiceUnpaidBeforeCN);
      const customerInc = { creditBalance: totals.netTotal };
      if (outstandingReduction > 0) {
        customerInc.outstandingBalance = -outstandingReduction;
      }

      await Customer.findOneAndUpdate(
        { _id: invoice.customer._id, tenantId },
        { $inc: customerInc },
        { session }
      );
    });

    if (invoiceDateForCache) {
      invalidateGstReportCache(invoiceDateForCache, tenantId);
    }

    res.status(201).json({
      success: true,
      creditNote: createdCreditNote
    });
  } catch (error) {
    if (error?.statusCode) {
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

// @desc    Get all credit notes
// @route   GET /api/credit-notes
// @access  Private
exports.getCreditNotes = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const skip = (page - 1) * limit;
    const tenantId = getTenantId(req);
    const query = { tenantId };

    const creditNotes = await CreditNote.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await CreditNote.countDocuments(query);

    res.status(200).json({
      success: true,
      count: creditNotes.length,
      total,
      page,
      pages: Math.ceil(total / limit),
      creditNotes
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get credit notes for an invoice
// @route   GET /api/credit-notes/invoice/:invoiceId
// @access  Private
exports.getCreditNotesByInvoice = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const creditNotes = await CreditNote.find({
      tenantId,
      invoiceId: req.params.invoiceId
    }).sort({ createdAt: -1 });

    // Calculate total returned per invoice row when available; fall back to product
    // for credit notes created before row-level tracking existed.
    const returnSummary = {};
    for (const cn of creditNotes) {
      for (const item of cn.items) {
        const key = item.invoiceItemId?.toString() || item.productId.toString();
        if (!returnSummary[key]) {
          returnSummary[key] = {
            productName: item.productName,
            totalReturned: 0
          };
        }
        returnSummary[key].totalReturned += item.quantityReturned;
      }
    }

    res.status(200).json({
      success: true,
      count: creditNotes.length,
      creditNotes,
      returnSummary
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get credit notes for a customer
// @route   GET /api/credit-notes/customer/:customerId
// @access  Private
exports.getCreditNotesByCustomer = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;
    const tenantId = getTenantId(req);

    const query = { tenantId, 'customer._id': req.params.customerId };

    const creditNotes = await CreditNote.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await CreditNote.countDocuments(query);
    const pages = Math.ceil(total / limit);

    res.status(200).json({
      success: true,
      items: creditNotes,
      pagination: {
        page,
        limit,
        total,
        hasMore: page < pages
      },
      // Backward compatibility
      count: creditNotes.length,
      creditNotes
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single credit note by ID
// @route   GET /api/credit-notes/:id
// @access  Private
exports.getCreditNote = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const creditNote = await CreditNote.findOne({
      _id: req.params.id,
      tenantId
    });
    if (!creditNote) {
      return res.status(404).json({
        success: false,
        message: 'Credit note not found'
      });
    }

    res.status(200).json({
      success: true,
      creditNote
    });
  } catch (error) {
    next(error);
  }
};
