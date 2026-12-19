const mongoose = require('mongoose');
const CreditNote = require('../models/CreditNote');
const Invoice = require('../models/Invoice');
const Product = require('../models/Product');
const Customer = require('../models/Customer');
const Admin = require('../models/Admin');
const { calculateItemAmounts, round } = require('../utils/invoiceCalculator');
const { getAttribution } = require('../middleware/auth');
const getTenantId = require('../utils/getTenantId');
const Batch = require('../models/Batch');
const inventoryService = require('../services/inventoryService');

// @desc    Create credit note (sales return)
// @route   POST /api/credit-notes
// @access  Private
exports.createCreditNote = async (req, res, next) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const { invoiceId, items, reason } = req.body;
    const tenantId = getTenantId(req);

    const tenant = await Admin.findById(tenantId).select('preferences').lean();
    const enableBatchTracking = tenant?.preferences?.enableBatchTracking === true;

    // 1. Validate invoice
    const invoice = await Invoice.findOne({
      _id: invoiceId,
      tenantId
    }).session(session);
    if (!invoice) {
      await session.abortTransaction();
      return res.status(404).json({
        success: false,
        message: 'Invoice not found'
      });
    }

    if (invoice.status === 'Cancelled') {
      await session.abortTransaction();
      return res.status(400).json({
        success: false,
        message: 'Cannot create credit note for a cancelled invoice'
      });
    }

    // 2. Get existing credit notes for this invoice to check already-returned quantities
    const existingCreditNotes = await CreditNote.find({ invoiceId, tenantId }).session(session);
    const alreadyReturned = {};
    for (const cn of existingCreditNotes) {
      for (const item of cn.items) {
        const key = item.invoiceItemId?.toString() || item.productId.toString();
        alreadyReturned[key] = (alreadyReturned[key] || 0) + item.quantityReturned;
      }
    }

    // 3. Validate and process each return item
    const isIGST = Boolean(invoice.isIGST || (Number(invoice.totals?.totalIGST) || 0) > 0);
    const processedItems = [];
    
    for (const returnItem of items) {
      // Find the matching invoice row first; split batch invoices can have
      // multiple rows for the same product with different commercial values.
      const invoiceItem = returnItem.invoiceItemId
        ? invoice.items.id(returnItem.invoiceItemId)
        : invoice.items.find(ii =>
            ii.product._id.toString() === returnItem.productId
            && (!returnItem.batchId || ii.batchAllocations?.some(a => a.batchId?.toString() === returnItem.batchId))
          );

      if (!invoiceItem) {
        await session.abortTransaction();
        return res.status(400).json({
          success: false,
          message: `Product ${returnItem.productId} was not part of this invoice`
        });
      }

      // Check return quantity against sold quantity minus already returned
      const key = invoiceItem._id?.toString() || returnItem.productId;
      const previouslyReturned = alreadyReturned[key] || 0;
      const maxReturnable = Math.max(0, invoiceItem.quantitySold - previouslyReturned);

      if (returnItem.quantityReturned > maxReturnable) {
        await session.abortTransaction();
        return res.status(400).json({
          success: false,
          message: `Cannot return ${returnItem.quantityReturned} of ${invoiceItem.product.productName}. Maximum returnable: ${maxReturnable} (sold: ${invoiceItem.quantitySold}, already returned: ${previouslyReturned})`
        });
      }

      if (returnItem.quantityReturned <= 0) {
        continue; // Skip items with 0 return quantity
      }

      // Calculate credit amounts using the original rate
      const rate = invoiceItem.ratePerUnit;
      const gstPercent = invoiceItem.product.gstPercentage;
      const amounts = calculateItemAmounts(
        returnItem.quantityReturned,
        rate,
        gstPercent,
        0, // No discount on returns
        isIGST
      );

      processedItems.push({
        invoiceItemId: invoiceItem._id,
        productId: invoiceItem.product._id,
        batchId: returnItem.batchId,
        batchNo: returnItem.batchNo || invoiceItem.batchAllocations?.[0]?.batchNo || invoiceItem.product.batchNo,
        productName: invoiceItem.product.productName,
        quantityReturned: returnItem.quantityReturned,
        rate,
        gstPercent,
        taxableAmount: amounts.taxableAmount,
        gstAmount: amounts.gstAmount,
        cgstAmount: amounts.cgstAmount,
        sgstAmount: amounts.sgstAmount,
        igstAmount: amounts.igstAmount,
        totalAmount: amounts.totalAmount
      });
    }

    if (processedItems.length === 0) {
      await session.abortTransaction();
      return res.status(400).json({
        success: false,
        message: 'No items to return'
      });
    }

    // 4. Generate credit note number upfront so audit records carry the final ID
    const lastCN = await CreditNote.findOne({ tenantId }).sort({ createdAt: -1 }).session(session);
    let creditNoteNumber;
    if (lastCN && lastCN.creditNoteNumber) {
      const lastNum = parseInt(lastCN.creditNoteNumber.split('-').pop());
      creditNoteNumber = `CN-${new Date().getFullYear()}-${String(isNaN(lastNum) ? 1 : lastNum + 1).padStart(4, '0')}`;
    } else {
      creditNoteNumber = `CN-${new Date().getFullYear()}-0001`;
    }

    const attribution = getAttribution(req);

    // 5. Restore stock to product's currentStockQty or Batch and record StockMovement
    for (const returnItem of items) {
      if (returnItem.quantityReturned <= 0) continue;

      const invoiceItem = returnItem.invoiceItemId
        ? invoice.items.id(returnItem.invoiceItemId)
        : invoice.items.find(ii =>
            ii.product._id.toString() === returnItem.productId
            && (!returnItem.batchId || ii.batchAllocations?.some(a => a.batchId?.toString() === returnItem.batchId))
          );
      if (!invoiceItem) continue;

      const batchAllocation = returnItem.batchId
        ? invoiceItem.batchAllocations?.find(a => a.batchId?.toString() === returnItem.batchId)
        : invoiceItem.batchAllocations?.[0];

      if (enableBatchTracking && batchAllocation?.batchId) {
        const allocationForRestore = typeof batchAllocation.toObject === 'function'
          ? batchAllocation.toObject()
          : batchAllocation;

        // If it's a batch return, we restore it to the batch
        await inventoryService.restoreBatchAllocations(
          tenantId,
          invoiceItem.product._id,
          [{ ...allocationForRestore, quantity: returnItem.quantityReturned }],
          returnItem.quantityReturned,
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
        const newQty = previousQty + returnItem.quantityReturned;

        await Product.updateOne(
          { _id: invoiceItem.product._id, tenantId },
          {
            $inc: { currentStockQty: returnItem.quantityReturned, stockVersion: 1 },
            $push: {
              stockHistory: {
                type: 'sales_return',
                changeQty: returnItem.quantityReturned,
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

        // Record stock movement so Inventory Ledger sees this sales return
        await inventoryService.recordStockMovement({
          tenantId,
          productId: invoiceItem.product._id,
          batchId: null,
          type: 'SALE_RETURN',
          quantity: returnItem.quantityReturned,
          rate: invoiceItem.ratePerUnit || 0,
          totalValue: (invoiceItem.ratePerUnit || 0) * returnItem.quantityReturned,
          referenceType: 'CreditNote',
          referenceId: creditNoteNumber,
          createdBy: attribution
        }, session);
      }
    }

    // 6. Calculate totals
    const totals = processedItems.reduce((acc, item) => {
      acc.totalTaxable += item.taxableAmount;
      acc.totalGST += item.gstAmount;
      acc.totalCGST += item.cgstAmount;
      acc.totalSGST += item.sgstAmount;
      acc.totalIGST += item.igstAmount || 0;
      acc.netTotal += item.totalAmount;
      return acc;
    }, { totalTaxable: 0, totalGST: 0, totalCGST: 0, totalSGST: 0, totalIGST: 0, netTotal: 0 });

    // Round totals
    Object.keys(totals).forEach(key => {
      totals[key] = round(totals[key]);
    });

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
      createdBy: getAttribution(req)
    }], { session });

    // 8. Update customer credit balance
    await Customer.findOneAndUpdate(
      { _id: invoice.customer._id, tenantId },
      { $inc: { creditBalance: totals.netTotal } },
      { session }
    );

    await session.commitTransaction();

    res.status(201).json({
      success: true,
      creditNote: creditNote[0]
    });
  } catch (error) {
    await session.abortTransaction();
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
