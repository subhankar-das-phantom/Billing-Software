const mongoose = require('mongoose');
const Invoice = require('../../models/Invoice');
const CreditNote = require('../../models/CreditNote');
const Payment = require('../../models/Payment');
const Product = require('../../models/Product');
const Customer = require('../../models/Customer');
const Admin = require('../../models/Admin');
const { calculateItemAmounts, calculateInvoiceTotals, round } = require('../../utils/invoiceCalculator');
const { numberToWords } = require('../../utils/numberToWords');
const { getAttribution } = require('../../middleware/auth');
const { trackActivity, ACTIVITY_TYPES } = require('../../utils/activityTracker');
const { invalidateGstReportCache } = require('../gstReportController');
const getTenantId = require('../../utils/getTenantId');
const invoiceService = require('../../services/invoiceService').default || require('../../services/invoiceService');

const CREATE_INVOICE_TRANSACTION_RETRIES = 50;
const CREATE_INVOICE_RETRY_BASE_DELAY_MS = 25;
const UPDATE_INVOICE_TRANSACTION_RETRIES = 3;
const UPDATE_INVOICE_RETRY_BASE_DELAY_MS = 150;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const { escapeRegex, buildFuzzyPattern } = require('../../utils/searchUtils');

const parseISTDateBoundary = (dateInput, endOfDay = false) => {
  const raw = String(dateInput || '').trim();
  if (!raw) return null;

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

const hasTransientTransactionLabel = (error) => {
  if (!error) return false;

  if (error.errorLabelSet && typeof error.errorLabelSet.has === 'function') {
    return error.errorLabelSet.has('TransientTransactionError');
  }

  const topLevelLabels = Array.isArray(error.errorLabels) ? error.errorLabels : [];
  if (topLevelLabels.includes('TransientTransactionError')) return true;

  const responseLabels = Array.isArray(error.errorResponse?.errorLabels)
    ? error.errorResponse.errorLabels
    : [];

  return responseLabels.includes('TransientTransactionError');
};

const isRetryableInvoiceTransactionError = (error) => {
  const code = error?.code ?? error?.errorResponse?.code;
  const errmsg = String(error?.message || error?.errmsg || '');
  return (
    code === 112 ||
    code === 251 ||
    errmsg.includes('Write conflict') ||
    errmsg.includes('WriteConflict') ||
    hasTransientTransactionLabel(error)
  );
};

const round2 = round;
const getRoundedNumber = (n) => round2(Number(n) || 0);
const getInvoiceCreditNoteTotal = async (invoiceId, tenantId, session = null) => {
  const agg = CreditNote.aggregate([
    { $match: { invoiceId, tenantId, status: { $ne: 'CANCELLED' } } },
    { $group: { _id: null, total: { $sum: { $ifNull: ['$totals.netTotal', 0] } } } }
  ]);
  if (session) agg.session(session);
  const result = await agg;
  return getRoundedNumber(result[0]?.total);
};
const INVOICE_STATUSES = new Set(['Created', 'Printed', 'Cancelled']);
const PAYMENT_STATUSES = new Set(['Unpaid', 'Partial', 'Paid']);

const buildInvoiceItem = ({
  product,
  quantitySold,
  freeQuantity = 0,
  ratePerUnit,
  mrp,
  gstPercentage,
  batchNo,
  expiryDate,
  schemeDiscount = 0,
  batchAllocations,
  allocationMode,
  isIGST = false
}) => {
  const amounts = calculateItemAmounts(
    quantitySold,
    ratePerUnit,
    gstPercentage,
    schemeDiscount,
    isIGST
  );

  return {
    product: {
      _id: product._id,
      productName: product.productName,
      hsnCode: product.hsnCode,
      pack: product.pack,
      batchNo: batchNo || '',
      expiryDate: expiryDate || null,
      newMRP: mrp,
      gstPercentage
    },
    ...(batchAllocations ? { batchAllocations } : {}),
    ...(allocationMode ? { allocationMode } : {}),
    quantitySold,
    freeQuantity,
    ratePerUnit,
    schemeDiscount,
    ...amounts
  };
};

const splitInvoiceItemByBatchAllocations = ({ product, item, allocations, allocationMode, isIGST = false }) => {
  let remainingSold = Number(item.quantitySold) || 0;
  const splitItemsByKey = new Map();

  for (const allocation of allocations) {
    const allocatedQty = Number(allocation.quantity) || 0;
    const soldFromBatch = Math.min(remainingSold, allocatedQty);
    const freeFromBatch = allocatedQty - soldFromBatch;
    remainingSold -= soldFromBatch;

    const effectiveRate = item.ratePerUnit !== undefined && item.ratePerUnit !== null 
      ? item.ratePerUnit 
      : allocation.rate;

    const key = [
      effectiveRate,
      allocation.mrp,
      allocation.gstPercent,
      item.schemeDiscount || 0
    ].join('|');

    const existing = splitItemsByKey.get(key);
    if (existing) {
      existing.quantitySold += soldFromBatch;
      existing.freeQuantity += freeFromBatch;

      const existingAlloc = existing.batchAllocations.find(a => 
        a.batchId?.toString() === allocation.batchId?.toString()
      );
      if (existingAlloc) {
        existingAlloc.quantity += allocatedQty;
      } else {
        existing.batchAllocations.push(allocation);
      }

      Object.assign(existing, calculateItemAmounts(
        existing.quantitySold,
        existing.ratePerUnit,
        existing.product.gstPercentage,
        existing.schemeDiscount,
        isIGST
      ));
      continue;
    }

    splitItemsByKey.set(key, buildInvoiceItem({
      product,
      quantitySold: soldFromBatch,
      freeQuantity: freeFromBatch,
      ratePerUnit: effectiveRate,
      mrp: allocation.mrp,
      gstPercentage: allocation.gstPercent,
      batchNo: allocation.batchNo,
      expiryDate: allocation.expiryDate,
      schemeDiscount: item.schemeDiscount || 0,
      batchAllocations: [allocation],
      allocationMode,
      isIGST
    }));
  }

  return [...splitItemsByKey.values()];
};

const derivePaymentStatus = (totalAmount, paidAmount, creditNoteTotal = 0) => {
  const roundedTotal = getRoundedNumber(totalAmount);
  const roundedPaid = getRoundedNumber(paidAmount);
  const roundedCN = getRoundedNumber(creditNoteTotal);
  const remaining = round2(roundedTotal - roundedPaid - roundedCN);

  if (remaining <= 0 && (roundedPaid > 0 || roundedCN > 0 || roundedTotal === 0)) return 'Paid';
  if (roundedPaid > 0 || roundedCN > 0) return 'Partial';
  return 'Unpaid';
};

const getQueryValues = (query, key) => {
  const rawValues = [query[key], query[`${key}[]`]].filter(value => value !== undefined);
  return rawValues
    .flatMap(value => Array.isArray(value) ? value : String(value).split(','))
    .map(value => String(value).trim())
    .filter(Boolean);
};

const toMongoFilter = (values) => {
  if (values.length === 0) return undefined;
  return values.length === 1 ? values[0] : { $in: values };
};

const applyInvoiceStatusFilters = (query, reqQuery) => {
  const statusValues = getQueryValues(reqQuery, 'status').filter(value => value !== 'all');
  const paymentStatusValues = getQueryValues(reqQuery, 'paymentStatus').filter(value => value !== 'all');

  const lifecycleStatuses = statusValues.filter(value => INVOICE_STATUSES.has(value));
  const statusesUsedAsPaymentStatuses = statusValues.filter(value => PAYMENT_STATUSES.has(value));
  const paymentStatuses = [...new Set([
    ...paymentStatusValues.filter(value => PAYMENT_STATUSES.has(value)),
    ...statusesUsedAsPaymentStatuses
  ])];

  const lifecycleFilter = toMongoFilter(lifecycleStatuses);
  if (lifecycleFilter !== undefined) {
    query.status = lifecycleFilter;
  }

  const paymentStatusFilter = toMongoFilter(paymentStatuses);
  if (paymentStatusFilter !== undefined) {
    query.paymentStatus = paymentStatusFilter;
    if (lifecycleFilter === undefined) {
      query.status = { $ne: 'Cancelled' };
    }
  }

  return { paymentStatuses };
};

const shouldUsePayableFilter = (reqQuery, paymentStatuses) => {
  const payableOnly = String(reqQuery.payableOnly || reqQuery.onlyPayable || '').toLowerCase() === 'true';
  if (payableOnly) return true;

  return paymentStatuses.some(status => status === 'Unpaid' || status === 'Partial')
    && String(reqQuery.includeCreditNoteSettled || '').toLowerCase() !== 'true';
};

const getInvoicesWithCreditNotesPage = async (query, { sort, skip, limit, payableOnly = false }) => {
  const pipeline = [
    { $match: query },
    {
      $lookup: {
        from: CreditNote.collection.name,
        let: { invoiceId: '$_id', tenantId: '$tenantId' },
        pipeline: [
          {
            $match: {
              status: { $ne: 'CANCELLED' },
              $expr: {
                $and: [
                  { $eq: ['$invoiceId', '$$invoiceId'] },
                  { $eq: ['$tenantId', '$$tenantId'] }
                ]
              }
            }
          },
          {
            $group: {
              _id: null,
              total: { $sum: { $ifNull: ['$totals.netTotal', 0] } }
            }
          }
        ],
        as: 'creditNoteTotals'
      }
    },
    {
      $addFields: {
        creditNoteTotal: {
          $ifNull: [{ $arrayElemAt: ['$creditNoteTotals.total', 0] }, 0]
        }
      }
    },
    {
      $addFields: {
        effectiveDue: {
          $round: [
            {
              $subtract: [
                { $subtract: [{ $ifNull: ['$totals.netTotal', 0] }, { $ifNull: ['$paidAmount', 0] }] },
                '$creditNoteTotal'
              ]
            },
            2
          ]
        }
      }
    },
    ...(payableOnly ? [{ $match: { effectiveDue: { $gt: 0 } } }] : []),
    { $sort: sort },
    {
      $facet: {
        items: [
          { $skip: skip },
          { $limit: limit },
          { $project: { creditNoteTotals: 0 } }
        ],
        metadata: [{ $count: 'total' }]
      }
    }
  ];

  const result = await Invoice.aggregate(pipeline);

  const pageResult = result[0] || { items: [], metadata: [] };
  return {
    invoices: pageResult.items || [],
    total: pageResult.metadata[0]?.total || 0
  };
};

// @desc    Get all invoices
// @route   GET /api/invoices
// @access  Private
exports.getInvoices = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const skip = (page - 1) * limit;
    const tenantId = getTenantId(req);

    const query = { tenantId };

    const { paymentStatuses } = applyInvoiceStatusFilters(query, req.query);

    // Filter by date range
    if (req.query.startDate || req.query.endDate) {
      query.invoiceDate = {};

      if (req.query.startDate) {
        const start = parseISTDateBoundary(req.query.startDate, false);
        if (start) {
          query.invoiceDate.$gte = start;
        }
      }

      if (req.query.endDate) {
        const end = parseISTDateBoundary(req.query.endDate, true);
        if (end) {
          query.invoiceDate.$lte = end;
        }
      }

      if (Object.keys(query.invoiceDate).length === 0) {
        delete query.invoiceDate;
      }
    }

    // Search by invoice number and customer name (server-side)
    const search = String(req.query.search || '').trim();
    if (search) {
      const escaped = escapeRegex(search);
      const usePrefix = req.query.prefix === 'true';
      const useFuzzy = req.query.fuzzy === 'true';

      // Invoice numbers always use substring matching so suffix searches
      // like "0692" find "INV-2026-0692". Customer names respect the prefix
      // flag (prefix match is useful for name-starts-with lookups).
      const invoicePattern = escaped;
      const customerPattern = usePrefix ? `^${escaped}` : escaped;
      const primaryConditions = [
        { invoiceNumber: { $regex: invoicePattern, $options: 'i' } },
        { 'customer.customerName': { $regex: customerPattern, $options: 'i' } }
      ];

      if (useFuzzy && search.length >= 2) {
        const fuzzyPattern = buildFuzzyPattern(search);
        if (fuzzyPattern && fuzzyPattern !== invoicePattern) {
          primaryConditions.push(
            { invoiceNumber: { $regex: fuzzyPattern, $options: 'i' } },
            { 'customer.customerName': { $regex: fuzzyPattern, $options: 'i' } }
          );
        }
      }

      query.$or = primaryConditions;
    }

    const sort = { invoiceDate: -1, _id: -1 };
    const usePayableFilter = shouldUsePayableFilter(req.query, paymentStatuses);
    let invoices;
    let total;
    if (usePayableFilter) {
      const pageRes = await getInvoicesWithCreditNotesPage(query, { sort, skip, limit, payableOnly: true });
      invoices = pageRes.invoices;
      total = pageRes.total;
    } else {
      const [docs, totalCount] = await Promise.all([
        Invoice.find(query)
          .select('invoiceNumber invoiceDate customer.customerName customer.phone customer._id totals.netTotal totals.totalTaxable totals.totalGST totals.roundOff paymentType paymentStatus paidAmount isIGST status items._id createdAt')
          .sort(sort)
          .skip(skip)
          .limit(limit)
          .lean(),
        Invoice.countDocuments(query)
      ]);
      invoices = docs;
      total = totalCount;
    }

    const pages = Math.max(1, Math.ceil(total / limit));

    res.status(200).json({
      success: true,
      count: invoices.length,
      total,
      page,
      pages,
      hasMore: page < pages,
      invoices
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get invoice stats for cards
// @route   GET /api/invoices/stats
// @access  Private
exports.getInvoiceStats = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const tenantObjectId = new mongoose.Types.ObjectId(tenantId.toString());

    // Compute IST (+05:30) day and month boundaries deterministically regardless of server TZ
    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
    const nowIst = new Date(Date.now() + IST_OFFSET_MS);
    const y = nowIst.getUTCFullYear();
    const m = nowIst.getUTCMonth();
    const d = nowIst.getUTCDate();
    const todayStart = new Date(Date.UTC(y, m, d) - IST_OFFSET_MS);
    const tomorrowStart = new Date(Date.UTC(y, m, d + 1) - IST_OFFSET_MS);
    const monthStart = new Date(Date.UTC(y, m, 1) - IST_OFFSET_MS);
    const nextMonthStart = new Date(Date.UTC(y, m + 1, 1) - IST_OFFSET_MS);

    const [agg] = await Invoice.aggregate([
      { $match: { tenantId: tenantObjectId } },
      {
        $group: {
          _id: null,
          totalInvoices: { $sum: 1 },
          todayInvoices: {
            $sum: {
              $cond: [
                { $and: [{ $gte: ['$invoiceDate', todayStart] }, { $lt: ['$invoiceDate', tomorrowStart] }] },
                1,
                0
              ]
            }
          },
          thisMonthInvoices: {
            $sum: {
              $cond: [
                { $and: [{ $gte: ['$invoiceDate', monthStart] }, { $lt: ['$invoiceDate', nextMonthStart] }] },
                1,
                0
              ]
            }
          }
        }
      }
    ]);

    res.status(200).json({
      success: true,
      stats: {
        totalInvoices: agg?.totalInvoices || 0,
        todayInvoices: agg?.todayInvoices || 0,
        thisMonthInvoices: agg?.thisMonthInvoices || 0
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single invoice
// @route   GET /api/invoices/:id
// @access  Private
exports.getInvoice = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const invoice = await Invoice.findOne({
      _id: req.params.id,
      tenantId
    });

    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found'
      });
    }

    res.status(200).json({
      success: true,
      invoice
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get invoices by customer
// @route   GET /api/invoices/customer/:customerId
// @access  Private
exports.getCustomerInvoices = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;
    const tenantId = getTenantId(req);

    if (!mongoose.Types.ObjectId.isValid(req.params.customerId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid customer ID'
      });
    }

    const query = {
      tenantId,
      'customer._id': new mongoose.Types.ObjectId(req.params.customerId)
    };
    const { paymentStatuses } = applyInvoiceStatusFilters(query, req.query);

    const sort = { invoiceDate: -1, _id: -1 };
    const usePayableFilter = shouldUsePayableFilter(req.query, paymentStatuses);
    const includeCreditNoteTotals = String(req.query.includeCreditNoteTotals || 'true').toLowerCase() !== 'false';
    const { invoices, total } = usePayableFilter || includeCreditNoteTotals
      ? await getInvoicesWithCreditNotesPage(query, {
          sort,
          skip,
          limit,
          payableOnly: usePayableFilter
        })
      : {
          invoices: await Invoice.find(query)
            .sort(sort)
            .skip(skip)
            .limit(limit),
          total: await Invoice.countDocuments(query)
        };
    const pages = Math.ceil(total / limit);

    res.status(200).json({
      success: true,
      items: invoices,
      pagination: {
        page,
        limit,
        total,
        hasMore: page < pages
      },
      // Backward compatibility
      count: invoices.length,
      total,
      page,
      pages,
      invoices
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create invoice
// @route   POST /api/invoices
// @access  Private
exports.createInvoice = async (req, res, next) => {
  const createRequestId = typeof req.body?.createRequestId === 'string'
    ? req.body.createRequestId.trim()
    : '';
  const tenantId = getTenantId(req);

  if (req.body?.createRequestId !== undefined && !createRequestId) {
    return res.status(400).json({
      success: false,
      message: 'Invalid create request ID'
    });
  }

  if (createRequestId) {
    const existingInvoice = await Invoice.findOne({ createRequestId, tenantId });
    if (existingInvoice) {
      return res.status(200).json({
        success: true,
        invoice: existingInvoice,
        message: 'Invoice already created for this request'
      });
    }
  }

  let invoiceNumber = null;

  for (let attempt = 1; attempt <= CREATE_INVOICE_TRANSACTION_RETRIES; attempt += 1) {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const { customerId, items, paymentType, notes, isBatchTrackingEnabled } = req.body;
      const paymentTypeToUse = paymentType || 'Credit';
      const isIGST = Boolean(req.body?.isIGST);

      // Validate customer
      const customer = await Customer.findOne({
        _id: customerId,
        tenantId
      }).session(session);
      if (!customer) {
        await session.abortTransaction();
        return res.status(404).json({
          success: false,
          message: 'Customer not found'
        });
      }

      if (customer.isActive === false) {
        await session.abortTransaction();
        return res.status(400).json({
          success: false,
          message: 'Cannot create invoice for an inactive customer'
        });
      }

      // Resolve firm info from the tenant admin.
      const adminInfo = await Admin.findById(tenantId).session(session);

      if (!adminInfo) {
        await session.abortTransaction();
        return res.status(500).json({
          success: false,
          message: 'Firm settings not found'
        });
      }

      const enableBatchTracking = adminInfo.preferences?.enableBatchTracking === true;

      // Allocate sequential invoice number atomically once per creation attempt (preserved across transient WriteConflict retries)
      if (!invoiceNumber) {
        invoiceNumber = await invoiceService.generateNextInvoiceNumber(tenantId);
      }

      // Batch load products once to avoid N+1 queries during validation and pricing.
      const uniqueProductIds = [...new Set(items.map((item) => String(item.productId)))];
    const products = await Product.find({
      _id: { $in: uniqueProductIds },
      tenantId
    }).session(session);
    const productMap = new Map(products.map((product) => [product._id.toString(), product]));

    if (productMap.size !== uniqueProductIds.length) {
      const missingProductId = uniqueProductIds.find((id) => !productMap.has(id));
      await session.abortTransaction();
      return res.status(404).json({
        success: false,
        message: `Product not found: ${missingProductId}`
      });
    }

    const ProductInventoryMigration = require('../../models/ProductInventoryMigration').default || require('../../models/ProductInventoryMigration');
    const completedMigrations = await ProductInventoryMigration.find({
      tenantId,
      productId: { $in: uniqueProductIds },
      direction: 'FREE_TO_BATCH',
      status: 'COMPLETED'
    }).session(session).lean();
    const migratedProductIds = new Set(completedMigrations.map(m => m.productId.toString()));
    const stockMovementsCollector = [];

    const inventoryService = require('../../services/inventoryService');

    // Pre-merge identical items (same product + rate + discount)
    const mergedItemsMap = {};
    items.forEach((item) => {
      const productRef = productMap.get(String(item.productId));
      const rate = item.ratePerUnit !== undefined && item.ratePerUnit !== null
        ? Number(item.ratePerUnit)
        : (productRef?.rate ?? productRef?.newMRP ?? 0);
      const key = `${item.productId}_${rate}_${item.schemeDiscount || 0}`;
      if (mergedItemsMap[key]) {
        mergedItemsMap[key].quantitySold += item.quantitySold;
        mergedItemsMap[key].freeQuantity += (item.freeQuantity || 0);
        if (item.manualAllocations) {
          mergedItemsMap[key].manualAllocations = [
            ...(mergedItemsMap[key].manualAllocations || []),
            ...item.manualAllocations
          ];
        }
      } else {
        mergedItemsMap[key] = {
          productId: item.productId,
          quantitySold: item.quantitySold,
          freeQuantity: item.freeQuantity || 0,
          ratePerUnit: item.ratePerUnit,
          schemeDiscount: item.schemeDiscount || 0,
          allocationMode: item.allocationMode,
          manualAllocations: item.manualAllocations ? [...item.manualAllocations] : undefined
        };
      }
    });

    const mergedItemsList = Object.values(mergedItemsMap);

    // Process items and validate stock
    const processedItems = [];
    const stockDeductions = new Map();

    for (const item of mergedItemsList) {
      const productId = String(item.productId);
      const product = productMap.get(productId);

      const totalQty = item.quantitySold + (item.freeQuantity || 0);
      const alreadyReservedQty = stockDeductions.get(productId) || 0;
      const nextReservedQty = alreadyReservedQty + totalQty;

      // Resolve authoritative stock based on migration state
      const stockInfo = await inventoryService.getProductEffectiveStock(tenantId, product, enableBatchTracking);
      const availableStock = stockInfo.effectiveStockQty;

      // Check stock including repeated line-items of the same product.
      if (availableStock < nextReservedQty) {
        await session.abortTransaction();
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for ${product.productName}. Available: ${availableStock}, Required: ${nextReservedQty}`
        });
      }
      stockDeductions.set(productId, nextReservedQty);

      const rateToUse = item.ratePerUnit !== undefined && item.ratePerUnit !== null
        ? Number(item.ratePerUnit)
        : (product.rate ?? product.newMRP ?? 0);

      processedItems.push(buildInvoiceItem({
        product,
        quantitySold: item.quantitySold,
        freeQuantity: item.freeQuantity || 0,
        ratePerUnit: rateToUse,
        mrp: product.newMRP,
        gstPercentage: product.gstPercentage,
        batchNo: product.batchNo || '',
        expiryDate: product.expiryDate || null,
        schemeDiscount: item.schemeDiscount || 0,
        isIGST
      }));
    }

    // Calculate totals
    let totals = calculateInvoiceTotals(processedItems);
    totals.amountInWords = numberToWords(totals.finalTotal ?? totals.netTotal);

    const initialPaidAmount = paymentTypeToUse === 'Cash' ? (totals.finalTotal ?? totals.netTotal) : 0;
    const initialPaymentStatus = paymentTypeToUse === 'Cash' ? 'Paid' : 'Unpaid';

    // Create invoice
    const invoice = await Invoice.create([{
      tenantId,
      invoiceNumber,
      invoiceDate: new Date(),
      customer: {
        _id: customer._id,
        customerName: customer.customerName,
        address: customer.address,
        phone: customer.phone,
        gstin: customer.gstin,
        dlNo: customer.dlNo
      },
      distributor: {
        firmName: adminInfo.firmName,
        firmAddress: adminInfo.firmAddress,
        firmPhone: adminInfo.firmPhone || adminInfo.phone || '',
        firmGSTIN: adminInfo.firmGSTIN || '',
        firmDL: adminInfo.firmDL || '',
        paymentInformation: adminInfo.paymentInformation
      },
      items: processedItems,
      totals,
      paymentType: paymentTypeToUse,
      isIGST,
      paidAmount: initialPaidAmount,
      paymentStatus: initialPaymentStatus,
      notes,
      createRequestId: createRequestId || undefined,
      createdBy: getAttribution(req)
    }], { session });

    if (isBatchTrackingEnabled !== undefined && isBatchTrackingEnabled !== enableBatchTracking) {
      await session.abortTransaction();
      return res.status(409).json({
        success: false,
        message: 'Inventory settings have changed in another session. Please refresh the page to sync the latest settings.'
      });
    }

    // Update stock in bulk to minimize round-trips within the transaction.
    const stockTimestamp = new Date();
    const stockUpdateOperations = [];

    for (const [productId, deductedQty] of stockDeductions.entries()) {
      if (enableBatchTracking) continue; // Handled per-item below via inventoryService

      const product = productMap.get(productId);
      const previousQty = product.currentStockQty;
      const newQty = previousQty - deductedQty;

      stockUpdateOperations.push({
        updateOne: {
          filter: { _id: product._id, tenantId, currentStockQty: { $gte: deductedQty } },
          update: {
            $inc: { currentStockQty: -deductedQty, stockVersion: 1 },
            $push: {
              stockHistory: {
                type: 'invoice',
                invoiceId: invoice[0]._id,
                changeQty: -deductedQty,
                previousQty,
                newQty,
                reference: invoiceNumber,
                timestamp: stockTimestamp
              }
            }
          }
        }
      });
    }

    if (stockUpdateOperations.length > 0) {
      const bulkResult = await Product.bulkWrite(stockUpdateOperations, { session });
      if ((bulkResult.modifiedCount || 0) !== stockUpdateOperations.length) {
        await session.abortTransaction();
        return res.status(400).json({
          success: false,
          message: 'Insufficient stock for one or more products due to a concurrent sale. Please retry.'
        });
      }
    }

    if (!enableBatchTracking) {
      const StockMovement = require('../../models/StockMovement').default || require('../../models/StockMovement');
      const nonBatchMovements = [];

      for (const item of processedItems) {
        const totalQty = (item.quantitySold || 0) + (item.freeQuantity || 0);
        if (totalQty <= 0) continue;
        const prodId = item.product?._id || item.product;
        const product = productMap.get(prodId.toString());
        const rate = item.ratePerUnit || product?.rate || 0;

        nonBatchMovements.push({
          tenantId,
          productId: prodId,
          batchId: null,
          type: 'SALE',
          quantity: totalQty,
          rate,
          totalValue: rate * totalQty,
          referenceType: 'Invoice',
          referenceId: String(invoice[0]._id),
          createdBy: getAttribution(req),
          createdAt: invoice[0].invoiceDate || stockTimestamp
        });
      }

      if (nonBatchMovements.length > 0) {
        await StockMovement.insertMany(nonBatchMovements, { session });
      }
    }

    if (enableBatchTracking) {
      const inventoryService = require('../../services/inventoryService');
      const batchExpandedItems = [];

      for (let i = 0; i < invoice[0].items.length; i++) {
        const item = invoice[0].items[i];
        const originalItem = mergedItemsList[i];
        const product = productMap.get(item.product._id.toString());
        const totalQty = item.quantitySold + (item.freeQuantity || 0);
        let allocations = [];
        const isManual = (originalItem.allocationMode === 'MANUAL' || req.body.allocationMode === 'MANUAL') && originalItem.manualAllocations && originalItem.manualAllocations.length > 0 && req.body.allocationMode !== 'AUTO';
        
        const allocationOpts = {
          isBatchTrackingEnabled: enableBatchTracking,
          migratedProductIds,
          stockMovementsCollector,
          knownProduct: product
        };

        if (isManual) {
          allocations = await inventoryService.allocateManualStock(
            tenantId,
            item.product._id,
            originalItem.manualAllocations,
            totalQty,
            invoice[0]._id,
            invoiceNumber,
            session,
            allocationOpts
          );
        } else {
          allocations = await inventoryService.allocateFifoStock(
            tenantId,
            item.product._id,
            totalQty,
            invoice[0]._id,
            invoiceNumber,
            session,
            allocationOpts
          );
        }
        
        batchExpandedItems.push(...splitInvoiceItemByBatchAllocations({
          product,
          item: originalItem,
          allocations,
          allocationMode: originalItem.allocationMode || 'AUTO',
          isIGST
        }));
      }

      totals = calculateInvoiceTotals(batchExpandedItems);
      totals.amountInWords = numberToWords(totals.finalTotal ?? totals.netTotal);
      invoice[0].items = batchExpandedItems;
      invoice[0].totals = totals;
      if (paymentTypeToUse === 'Cash') {
        invoice[0].paidAmount = totals.finalTotal ?? totals.netTotal;
      }
      await invoice[0].save({ session });
    }

    const effectivePayableTotal = totals.finalTotal ?? totals.netTotal;

    // Auto-settle Cash invoices by creating a full Payment record visible in Payments tab
    if (paymentTypeToUse === 'Cash') {
      invoice[0].paidAmount = effectivePayableTotal;
      invoice[0].paymentStatus = 'Paid';
      await invoice[0].save({ session });

      if (effectivePayableTotal > 0) {
        await Payment.create([{
          tenantId,
          invoice: invoice[0]._id,
          customer: customer._id,
          amount: effectivePayableTotal,
          paymentDate: invoice[0].invoiceDate,
          paymentMethod: 'Cash',
          referenceNumber: '',
          notes: `Auto-recorded payment for Cash invoice ${invoiceNumber}`,
          isCashBillPayment: true,
          invoiceSnapshot: {
            invoiceNumber,
            invoiceDate: invoice[0].invoiceDate,
            netTotal: effectivePayableTotal
          },
          createdBy: getAttribution(req)
        }], { session });
      }
    }

    // Update customer stats
    const customerUpdate = {
      $inc: {
        totalPurchases: effectivePayableTotal,
        invoiceCount: 1
      },
      lastInvoiceDate: new Date()
    };

    // If Credit invoice, add to outstanding balance (Cash bills are auto-settled above)
    if (paymentTypeToUse === 'Credit') {
      customerUpdate.$inc.outstandingBalance = effectivePayableTotal;
    }

    await Customer.findOneAndUpdate(
      { _id: customerId, tenantId },
      customerUpdate,
      { session }
    );

    if (stockMovementsCollector.length > 0) {
      const StockMovement = require('../../models/StockMovement').default || require('../../models/StockMovement');
      await StockMovement.insertMany(stockMovementsCollector, { session });
    }

    await session.commitTransaction();

    // Invalidate GST report cache (tenant-scoped)
    invalidateGstReportCache(invoice[0].invoiceDate, tenantId);

    // Track employee activity
    trackActivity(req, ACTIVITY_TYPES.INVOICE_CREATED, { amount: effectivePayableTotal });

    return res.status(201).json({
      success: true,
      invoice: invoice[0]
    });
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }

    const duplicateCreateRequest =
      createRequestId
      && error?.code === 11000
      && (error?.keyPattern?.createRequestId || String(error?.message || '').includes('createRequestId'));

    if (duplicateCreateRequest) {
      const existingInvoice = await Invoice.findOne({ createRequestId, tenantId });
      if (existingInvoice) {
        return res.status(200).json({
          success: true,
          invoice: existingInvoice,
          message: 'Invoice already created for this request'
        });
      }
    }

    const isDuplicateInvoiceNumber =
      error?.code === 11000
      && (error?.keyPattern?.invoiceNumber || String(error?.message || '').includes('invoiceNumber'));

    if (isDuplicateInvoiceNumber) {
      invoiceNumber = null; // Re-allocate next number on duplicate collision
    }

    const shouldRetry =
      (isRetryableInvoiceTransactionError(error) || isDuplicateInvoiceNumber)
      && attempt < CREATE_INVOICE_TRANSACTION_RETRIES;

    if (shouldRetry) {
      const jitter = Math.floor(Math.random() * 45) + 15;
      await sleep(jitter);
      continue;
    }

    return next(error);
  } finally {
    session.endSession();
  }
}
};

// =============================================================================
// UPDATE INVOICE — PURE DELTA-BASED STOCK ADJUSTMENT
// =============================================================================
//
// STOCK RULE: Stock is modified in exactly ONE place — the delta loop (step 5).
//             There is NO restore step. NO stockUpdates array. NO second deduction.
//
// FLOW:
//   1. Fetch existing invoice
//   2. Idempotency guard
//   3. Build oldItemsMap (from existing invoice)
//   4. Build newItemsMap (from request) + validate inputs
//   5. Delta loop — THE ONLY STOCK CHANGE
//   6. Process items (amounts only, zero stock logic)
//   7. Calculate totals
//   8. Resolve customer
//   9. Update customer stats (delta-based)
//   10. Update invoice document
//   11. Commit
//
// @desc    Update invoice
// @route   PUT /api/invoices/:id
// @access  Private
exports.updateInvoice = async (req, res, next) => {
  for (let attempt = 1; attempt <= UPDATE_INVOICE_TRANSACTION_RETRIES; attempt += 1) {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const { customerId, items, paymentType, notes, lastKnownUpdatedAt, isBatchTrackingEnabled } = req.body;
      const tenantId = getTenantId(req);

    // ── STEP 1: Acquire upfront parent Invoice concurrency write lock ──
    // Serializes edits against concurrent Credit Note creation & invoice cancellation,
    // and prevents orphaning cnItem.invoiceItemId subdoc references on edited invoices.
    const existingInvoice = await Invoice.findOneAndUpdate(
      { _id: req.params.id, tenantId, status: { $ne: 'Cancelled' } },
      { $inc: { concurrencyVersion: 1 } },
      { new: false, session }
    );

    if (!existingInvoice) {
      const checkInv = await Invoice.findOne({ _id: req.params.id, tenantId })
        .select('status')
        .session(session)
        .lean();
      await session.abortTransaction();
      if (!checkInv) {
        return res.status(404).json({ success: false, message: 'Invoice not found' });
      }
      return res.status(400).json({ success: false, message: 'Cannot edit a cancelled invoice' });
    }

    // Block editing an invoice that has active (non-cancelled) Credit Notes
    // (Prevents regenerating invoice.items._id subdoc IDs and enabling 200% double returns)
    const hasActiveCreditNote =
      (Number(existingInvoice.activeCreditNoteCount) || 0) > 0 ||
      Boolean(
        await CreditNote.exists({
          invoiceId: existingInvoice._id,
          tenantId,
          status: { $ne: 'CANCELLED' }
        }).session(session)
      );

    if (hasActiveCreditNote) {
      await session.abortTransaction();
      return res.status(409).json({
        success: false,
        message: 'Cannot edit an invoice that has active Credit Notes. Cancel the Credit Note(s) first to preserve return lineage.'
      });
    }

    // ── STEP 2: Idempotency guard ──────────────────────────────────────
    if (
      lastKnownUpdatedAt &&
      new Date(lastKnownUpdatedAt).getTime() !== new Date(existingInvoice.updatedAt).getTime()
    ) {
      await session.abortTransaction();
      return res.status(409).json({
        success: false,
        message: 'Invoice has been modified by another user. Please refresh and try again.'
      });
    }

    // ── STEP 3: Build oldItemsMap from existing invoice ────────────────
    const oldItemsMap = {};
    for (const item of existingInvoice.items) {
      const pid = item.product._id.toString();
      oldItemsMap[pid] = (oldItemsMap[pid] || 0) + item.quantitySold + (item.freeQuantity || 0);
    }

    // ── STEP 4: Build newItemsMap from request + validate inputs ───────
    const newItemsMap = {};
    for (const item of items) {
      const sold = item.quantitySold;
      const free = item.freeQuantity || 0;

      if (!Number.isFinite(sold) || sold < 1 || !Number.isInteger(sold)) {
        await session.abortTransaction();
        return res.status(400).json({
          success: false,
          message: `Invalid sold quantity (${sold}) for product ${item.productId}. Must be a positive integer.`
        });
      }
      if (!Number.isFinite(free) || free < 0 || !Number.isInteger(free)) {
        await session.abortTransaction();
        return res.status(400).json({
          success: false,
          message: `Invalid free quantity (${free}) for product ${item.productId}. Must be a non-negative integer.`
        });
      }

      const pid = item.productId.toString();
      newItemsMap[pid] = (newItemsMap[pid] || 0) + sold + free;
    }

    // ── STEP 5: Delta-based or Batch-based stock adjustment ───────────────────────────
    const adminInfo = await Admin.findById(tenantId).session(session);
    const enableBatchTracking = adminInfo.preferences?.enableBatchTracking === true;

    if (isBatchTrackingEnabled !== undefined && isBatchTrackingEnabled !== enableBatchTracking) {
      await session.abortTransaction();
      return res.status(409).json({
        success: false,
        message: 'Inventory settings have changed in another session. Please refresh the page to sync the latest settings.'
      });
    }
    const inventoryService = require('../../services/inventoryService');

    const allProductIds = [
      ...new Set([...Object.keys(oldItemsMap), ...Object.keys(newItemsMap)])
    ].sort();

    const allProducts = await Product.find({
      _id: { $in: allProductIds },
      tenantId
    }).session(session);
    const productMap = {};
    for (const p of allProducts) {
      productMap[p._id.toString()] = p;
    }

    for (const pid of allProductIds) {
      if (!productMap[pid]) {
        await session.abortTransaction();
        return res.status(404).json({
          success: false,
          message: `Product ${pid} no longer exists. Cannot adjust stock.`
        });
      }
    }

    const ProductInventoryMigration = require('../../models/ProductInventoryMigration').default || require('../../models/ProductInventoryMigration');
    const completedMigrations = await ProductInventoryMigration.find({
      tenantId,
      productId: { $in: allProductIds },
      direction: 'FREE_TO_BATCH',
      status: 'COMPLETED'
    }).session(session).lean();
    const migratedProductIds = new Set(completedMigrations.map(m => m.productId.toString()));
    const stockMovementsCollector = [];

    // Determine which products are batch-managed in this transaction
    const batchManagedProducts = new Set();
    if (enableBatchTracking) {
      Object.keys(newItemsMap).forEach(pid => batchManagedProducts.add(pid));
    }
    for (const item of existingInvoice.items) {
      if (item.batchAllocations && item.batchAllocations.length > 0) {
        batchManagedProducts.add(item.product._id.toString());
      }
    }

    // Process non-batch-managed products via Delta
    for (const pid of allProductIds) {
      if (batchManagedProducts.has(pid)) continue;

      const oldQty = oldItemsMap[pid] || 0;
      const newQty = newItemsMap[pid] || 0;
      const delta = newQty - oldQty;

      if (delta === 0) continue;

      if (delta > 0) {
        const updated = await Product.findOneAndUpdate(
          { _id: pid, tenantId, currentStockQty: { $gte: delta } },
          {
            $inc: { currentStockQty: -delta, stockVersion: 1 },
            $push: {
              stockHistory: {
                type: 'invoice_edit', invoiceId: existingInvoice._id, changeQty: -delta,
                reference: `${existingInvoice.invoiceNumber} - Edit (deducted ${delta})`, timestamp: new Date()
              }
            }
          }, { session, new: true }
        );
        if (!updated) {
          await session.abortTransaction();
          return res.status(400).json({
            success: false, message: `Insufficient stock for ${productMap[pid].productName}. Additional required: ${delta}`
          });
        }

        const prodRate = productMap[pid]?.rate || productMap[pid]?.newMRP || 0;
        stockMovementsCollector.push({
          tenantId,
          productId: pid,
          batchId: null,
          type: 'SALE',
          quantity: delta,
          rate: prodRate,
          totalValue: prodRate * delta,
          referenceType: 'Invoice',
          referenceId: String(existingInvoice._id),
          createdBy: getAttribution(req),
          createdAt: new Date()
        });
      } else {
        await Product.findOneAndUpdate(
          { _id: pid, tenantId },
          {
            $inc: { currentStockQty: Math.abs(delta), stockVersion: 1 },
            $push: {
              stockHistory: {
                type: 'invoice_edit', invoiceId: existingInvoice._id, changeQty: Math.abs(delta),
                reference: `${existingInvoice.invoiceNumber} - Edit (restored ${Math.abs(delta)})`, timestamp: new Date()
              }
            }
          }, { session }
        );

        const prodRate = productMap[pid]?.rate || productMap[pid]?.newMRP || 0;
        const restoredQty = Math.abs(delta);
        stockMovementsCollector.push({
          tenantId,
          productId: pid,
          batchId: null,
          type: 'SALE_RETURN',
          quantity: restoredQty,
          rate: prodRate,
          totalValue: prodRate * restoredQty,
          referenceType: 'Invoice',
          referenceId: String(existingInvoice._id),
          createdBy: getAttribution(req),
          createdAt: new Date()
        });
      }
    }

    // Process batch-managed products via Full Restore (Full Deduct happens per item later)
    for (const item of existingInvoice.items) {
      const pid = item.product._id.toString();
      if (!batchManagedProducts.has(pid)) continue;

      const oldQty = item.quantitySold + (item.freeQuantity || 0);
      if (oldQty === 0) continue;

      if (item.batchAllocations && item.batchAllocations.length > 0) {
        await inventoryService.restoreBatchAllocations(
          tenantId, pid, item.batchAllocations, oldQty, existingInvoice._id,
          `${existingInvoice.invoiceNumber} - Edit (restored ${oldQty})`, 'invoice_edit_reversal', session,
          {
            knownProduct: productMap[pid],
            stockMovementsCollector
          }
        );
      } else {
        await Product.findOneAndUpdate(
          { _id: pid, tenantId },
          {
            $inc: { currentStockQty: oldQty, stockVersion: 1 },
            $push: {
              stockHistory: {
                type: 'invoice_edit_reversal', invoiceId: existingInvoice._id, changeQty: oldQty,
                reference: `${existingInvoice.invoiceNumber} - Edit (restored ${oldQty})`, timestamp: new Date()
              }
            }
          }, { session }
        );
      }
    }
    // ── END OF STOCK CHANGES ──────────────────────────────────────────

    // ── STEP 6: Process items for invoice (amounts only, NO stock logic)
    //
    // Smart duplicate merging:
    //   Same product + same rate + same discount → merge into one line
    //   Same product + different rate or discount → keep separate lines
    //
    const resolvedIsIGST = req.body?.isIGST !== undefined
      ? Boolean(req.body.isIGST)
      : Boolean(existingInvoice.isIGST);

    const mergeKey = (item, index) => {
      const productRef = productMap[item.productId.toString()];
      const rate = item.ratePerUnit !== undefined && item.ratePerUnit !== null
        ? Number(item.ratePerUnit)
        : (productRef?.rate ?? productRef?.newMRP ?? 0);
      return `${item.productId}_${rate}_${item.schemeDiscount || 0}`;
    };

    const mergedItemsMap = {};
    items.forEach((item, index) => {
      const key = mergeKey(item, index);
      if (mergedItemsMap[key]) {
        mergedItemsMap[key].quantitySold += item.quantitySold;
        mergedItemsMap[key].freeQuantity += (item.freeQuantity || 0);
        if (item.manualAllocations) {
          mergedItemsMap[key].manualAllocations = [
            ...(mergedItemsMap[key].manualAllocations || []),
            ...item.manualAllocations
          ];
        }
      } else {
        mergedItemsMap[key] = {
          productId: item.productId,
          quantitySold: item.quantitySold,
          freeQuantity: item.freeQuantity || 0,
          ratePerUnit: item.ratePerUnit,
          schemeDiscount: item.schemeDiscount || 0,
          allocationMode: item.allocationMode,
          manualAllocations: item.manualAllocations ? [...item.manualAllocations] : undefined
        };
      }
    });

    const processedItems = [];
    for (const item of Object.values(mergedItemsMap)) {
      const product = productMap[item.productId.toString()];
      if (!product) {
        await session.abortTransaction();
        return res.status(404).json({
          success: false,
          message: `Product not found: ${item.productId}`
        });
      }

      const rateToUse = item.ratePerUnit !== undefined && item.ratePerUnit !== null
        ? Number(item.ratePerUnit)
        : (product.rate ?? product.newMRP ?? 0);
      const pItem = buildInvoiceItem({
        product,
        quantitySold: item.quantitySold,
        freeQuantity: item.freeQuantity || 0,
        ratePerUnit: rateToUse,
        mrp: product.newMRP,
        gstPercentage: product.gstPercentage,
        batchNo: product.batchNo || '',
        expiryDate: product.expiryDate || null,
        schemeDiscount: item.schemeDiscount || 0,
        isIGST: resolvedIsIGST
      });

      const totalQty = item.quantitySold + (item.freeQuantity || 0);

      if (enableBatchTracking) {
        let allocations = [];
        const isManualMode = (item.allocationMode === 'MANUAL' || req.body.allocationMode === 'MANUAL') && item.manualAllocations && item.manualAllocations.length > 0 && req.body.allocationMode !== 'AUTO';
        const allocationOpts = {
          isBatchTrackingEnabled: enableBatchTracking,
          migratedProductIds,
          stockMovementsCollector,
          knownProduct: product
        };

        if (isManualMode) {
          allocations = await inventoryService.allocateManualStock(
            tenantId, product._id, item.manualAllocations, totalQty, existingInvoice._id,
            `${existingInvoice.invoiceNumber} - Edit`, session, allocationOpts
          );
        } else {
          allocations = await inventoryService.allocateFifoStock(
            tenantId, product._id, totalQty, existingInvoice._id,
            `${existingInvoice.invoiceNumber} - Edit`, session, allocationOpts
          );
        }
        processedItems.push(...splitInvoiceItemByBatchAllocations({
          product,
          item,
          allocations,
          allocationMode: isManualMode ? 'MANUAL' : 'AUTO',
          isIGST: resolvedIsIGST
        }));
        continue;
      } else if (batchManagedProducts.has(product._id.toString())) {
        // Full deduct for products that were batch-managed but aren't anymore
        await Product.findOneAndUpdate(
          { _id: product._id, tenantId },
          {
            $inc: { currentStockQty: -totalQty, stockVersion: 1 },
            $push: {
              stockHistory: {
                type: 'invoice_edit', invoiceId: existingInvoice._id, changeQty: -totalQty,
                reference: `${existingInvoice.invoiceNumber} - Edit (deducted ${totalQty})`, timestamp: new Date()
              }
            }
          }, { session }
        );
      }

      processedItems.push(pItem);
    }

    // ── STEP 7: Calculate totals & validate against existing payments/credit notes
    const totals = calculateInvoiceTotals(processedItems);
    totals.amountInWords = numberToWords(totals.finalTotal ?? totals.netTotal);

    // Negative / Overpayment Guardrail: Prevent reducing invoice total below already paid amount
    const existingPaidAmount = getRoundedNumber(existingInvoice.paidAmount);
    const newPayableTotal = totals.finalTotal ?? totals.netTotal;
    if (existingPaidAmount > 0 && newPayableTotal < existingPaidAmount) {
      await session.abortTransaction();
      return res.status(400).json({
        success: false,
        message: `Invoice total (₹${newPayableTotal.toFixed(2)}) cannot be reduced below already paid amount (₹${existingPaidAmount.toFixed(2)})`
      });
    }

    const existingCreditNotes = await CreditNote.find({
      invoiceId: existingInvoice._id,
      tenantId,
      status: { $ne: 'CANCELLED' }
    }).session(session).lean();
    const creditNoteTotal = round2(existingCreditNotes.reduce((sum, cn) => sum + (Number(cn.totals?.netTotal) || 0), 0));

    // Validate edited quantities do not drop below already-returned Credit Note quantities (paid & free)
    if (existingCreditNotes.length > 0) {
      const returnedPaidByProduct = {};
      const returnedFreeByProduct = {};
      for (const cn of existingCreditNotes) {
        for (const cnItem of (cn.items || [])) {
          const pid = cnItem.productId?.toString();
          if (pid) {
            returnedPaidByProduct[pid] = (returnedPaidByProduct[pid] || 0) + (Number(cnItem.quantityReturned) || 0);
            returnedFreeByProduct[pid] = (returnedFreeByProduct[pid] || 0) + (Number(cnItem.freeQuantityReturned) || 0);
          }
        }
      }
      const newSoldByProduct = {};
      const newFreeByProduct = {};
      for (const pItem of processedItems) {
        const pid = pItem.product._id.toString();
        newSoldByProduct[pid] = (newSoldByProduct[pid] || 0) + (Number(pItem.quantitySold) || 0);
        newFreeByProduct[pid] = (newFreeByProduct[pid] || 0) + (Number(pItem.freeQuantity) || 0);
      }
      for (const [pid, returnedQty] of Object.entries(returnedPaidByProduct)) {
        if ((newSoldByProduct[pid] || 0) < returnedQty) {
          await session.abortTransaction();
          return res.status(400).json({
            success: false,
            message: `Cannot reduce quantity below already returned quantity (${returnedQty}) for product ${productMap[pid]?.productName || pid}`
          });
        }
      }
      for (const [pid, returnedFree] of Object.entries(returnedFreeByProduct)) {
        if ((newFreeByProduct[pid] || 0) < returnedFree) {
          await session.abortTransaction();
          return res.status(400).json({
            success: false,
            message: `Cannot reduce free quantity below already returned free quantity (${returnedFree}) for product ${productMap[pid]?.productName || pid}`
          });
        }
      }
    }

    const autoCashPayment = await Payment.findOne({
      tenantId,
      invoice: existingInvoice._id,
      isCashBillPayment: true
    }).session(session);
    const oldPaidAmount = getRoundedNumber(existingInvoice.paidAmount);
    const newPaymentType = paymentType || existingInvoice.paymentType;
    const isCustomerChanging = Boolean(customerId && customerId !== existingInvoice.customer._id.toString());

    // ── STEP 8: Resolve customer ───────────────────────────────────────
    let customer = existingInvoice.customer;
    if (isCustomerChanging) {
      const nonAutoPaymentCount = await Payment.countDocuments({
        tenantId,
        invoice: existingInvoice._id,
        isCashBillPayment: { $ne: true }
      }).session(session);
      if (creditNoteTotal > 0 || nonAutoPaymentCount > 0) {
        await session.abortTransaction();
        return res.status(400).json({
          success: false,
          message: 'Cannot change customer on an invoice with recorded payments or credit notes'
        });
      }

      const newCustomer = await Customer.findOne({
        _id: customerId,
        tenantId
      }).session(session);
      if (!newCustomer) {
        await session.abortTransaction();
        return res.status(404).json({ success: false, message: 'Customer not found' });
      }
      if (newCustomer.isActive === false) {
        await session.abortTransaction();
        return res.status(400).json({ success: false, message: 'Cannot assign invoice to an inactive customer' });
      }
      customer = {
        _id: newCustomer._id,
        customerName: newCustomer.customerName,
        address: newCustomer.address,
        phone: newCustomer.phone,
        gstin: newCustomer.gstin,
        dlNo: newCustomer.dlNo
      };
    }

    // ── STEP 9: Synchronize auto-cash payment & customer stats ─────────
    let effectivePaidAmount = oldPaidAmount;
    const manualPaidAmount = Math.max(0, round2(oldPaidAmount - (autoCashPayment ? getRoundedNumber(autoCashPayment.amount) : 0)));

    if (newPaymentType === 'Cash') {
      const targetAutoAmt = Math.max(0, round2(totals.netTotal - manualPaidAmount - creditNoteTotal));
      if (totals.netTotal < round2(manualPaidAmount + creditNoteTotal)) {
        await session.abortTransaction();
        return res.status(400).json({
          success: false,
          message: `Invoice total (₹${totals.netTotal}) cannot be reduced below already paid and credited amount (₹${round2(manualPaidAmount + creditNoteTotal)})`
        });
      }

      if (autoCashPayment) {
        if (targetAutoAmt > 0) {
          autoCashPayment.amount = targetAutoAmt;
          autoCashPayment.customer = customer._id;
          autoCashPayment.invoiceSnapshot = {
            invoiceNumber: existingInvoice.invoiceNumber,
            invoiceDate: existingInvoice.invoiceDate,
            netTotal: totals.netTotal
          };
          await autoCashPayment.save({ session });
        } else {
          await Payment.deleteOne({ _id: autoCashPayment._id, tenantId }, { session });
        }
      } else if (targetAutoAmt > 0) {
        await Payment.create([{
          tenantId,
          invoice: existingInvoice._id,
          customer: customer._id,
          amount: targetAutoAmt,
          paymentDate: existingInvoice.invoiceDate || new Date(),
          paymentMethod: 'Cash',
          referenceNumber: '',
          notes: `Auto-recorded payment for Cash invoice ${existingInvoice.invoiceNumber}`,
          isCashBillPayment: true,
          invoiceSnapshot: {
            invoiceNumber: existingInvoice.invoiceNumber,
            invoiceDate: existingInvoice.invoiceDate,
            netTotal: totals.netTotal
          },
          createdBy: getAttribution(req)
        }], { session });
      }
      effectivePaidAmount = round2(manualPaidAmount + targetAutoAmt);
    } else {
      // Credit invoice: remove auto-cash settlement if switching Cash -> Credit
      if (autoCashPayment) {
        await Payment.deleteOne({ _id: autoCashPayment._id, tenantId }, { session });
        effectivePaidAmount = manualPaidAmount;
      }
      if (totals.netTotal < round2(effectivePaidAmount + creditNoteTotal)) {
        await session.abortTransaction();
        return res.status(400).json({
          success: false,
          message: `Invoice total (₹${totals.netTotal}) cannot be reduced below already paid and credited amount (₹${round2(effectivePaidAmount + creditNoteTotal)})`
        });
      }
    }

    const oldUnpaid = Math.max(0, round2(getRoundedNumber(existingInvoice.totals.netTotal) - oldPaidAmount - creditNoteTotal));
    const newUnpaid = Math.max(0, round2(totals.netTotal - effectivePaidAmount - creditNoteTotal));
    const newPaymentStatus = derivePaymentStatus(totals.netTotal, effectivePaidAmount, creditNoteTotal);

    if (isCustomerChanging) {
      // Reverse full old invoice from old customer
      const oldInc = {
        totalPurchases: -getRoundedNumber(existingInvoice.totals.netTotal),
        invoiceCount: -1
      };
      if (oldUnpaid > 0) oldInc.outstandingBalance = -oldUnpaid;
      const prevCust = await Customer.findOneAndUpdate(
        { _id: existingInvoice.customer._id, tenantId },
        { $inc: oldInc },
        { session, new: true }
      );
      if (prevCust && prevCust.totalPurchases < 0) {
        await Customer.updateOne({ _id: prevCust._id, tenantId }, { $set: { totalPurchases: 0 } }, { session });
      }

      // Apply full new invoice to new customer
      const newInc = {
        totalPurchases: totals.netTotal,
        invoiceCount: 1
      };
      if (newUnpaid > 0) newInc.outstandingBalance = newUnpaid;
      await Customer.findOneAndUpdate(
        { _id: customer._id, tenantId },
        { $inc: newInc, lastInvoiceDate: new Date() },
        { session }
      );
    } else {
      const totalsDelta = round2(totals.netTotal - getRoundedNumber(existingInvoice.totals.netTotal));
      const outstandingDelta = round2(newUnpaid - oldUnpaid);
      const incFields = {};
      if (totalsDelta !== 0) incFields.totalPurchases = totalsDelta;
      if (outstandingDelta !== 0) incFields.outstandingBalance = outstandingDelta;

      if (Object.keys(incFields).length > 0) {
        const updateDoc = { $inc: incFields };
        if (totalsDelta !== 0) updateDoc.lastInvoiceDate = new Date();
        const updatedCust = await Customer.findOneAndUpdate(
          { _id: customer._id, tenantId },
          updateDoc,
          { session, new: true }
        );
        if (updatedCust && updatedCust.totalPurchases < 0) {
          await Customer.updateOne({ _id: updatedCust._id, tenantId }, { $set: { totalPurchases: 0 } }, { session });
        }
      }
    }

    // ── STEP 10: Update invoice document (bumps concurrencyVersion for CN serialization) ─
    const updatedInvoice = await Invoice.findOneAndUpdate(
      { _id: req.params.id, tenantId },
      {
        $set: {
          customer,
          items: processedItems,
          totals,
          paymentType: newPaymentType,
          isIGST: resolvedIsIGST,
          paidAmount: effectivePaidAmount,
          paymentStatus: newPaymentStatus,
          notes: notes !== undefined ? notes : existingInvoice.notes,
          updatedAt: new Date()
        },
        $inc: { concurrencyVersion: 1 }
      },
      { new: true, session }
    );

    // ── STEP 11: Bulk write accumulated stock movements & Commit ──
    if (stockMovementsCollector.length > 0) {
      const StockMovement = require('../../models/StockMovement').default || require('../../models/StockMovement');
      await StockMovement.insertMany(stockMovementsCollector, { session });
    }

    await session.commitTransaction();

      // Invalidate GST report cache (tenant-scoped)
      invalidateGstReportCache(updatedInvoice.invoiceDate, tenantId);
      if (existingInvoice.invoiceDate && new Date(existingInvoice.invoiceDate).getTime() !== new Date(updatedInvoice.invoiceDate).getTime()) {
        invalidateGstReportCache(existingInvoice.invoiceDate, tenantId);
      }

      return res.status(200).json({
      success: true,
      message: 'Invoice updated successfully',
      invoice: updatedInvoice
      });
    } catch (error) {
      if (session.inTransaction()) {
        await session.abortTransaction();
      }

      const shouldRetry = isRetryableInvoiceTransactionError(error)
        && attempt < UPDATE_INVOICE_TRANSACTION_RETRIES;

      if (shouldRetry) {
        await sleep(UPDATE_INVOICE_RETRY_BASE_DELAY_MS * attempt);
        continue;
      }

      if (isRetryableInvoiceTransactionError(error) && !res.headersSent) {
        return res.status(503).json({
          success: false,
          message: 'Invoice update hit a temporary write conflict. Please retry.'
        });
      }

      return next(error);
    } finally {
      session.endSession();
    }
  }
};

// @desc    Update invoice status
// @route   PUT /api/invoices/:id/status
// @access  Private
exports.updateInvoiceStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    const tenantId = getTenantId(req);

    const invoice = await Invoice.findOne({
      _id: req.params.id,
      tenantId
    });

    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found'
      });
    }

    if (!INVOICE_STATUSES.has(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid invoice status'
      });
    }

    if (invoice.status === 'Cancelled' && status !== 'Cancelled') {
      return res.status(400).json({
        success: false,
        message: 'Cannot change status of a cancelled invoice'
      });
    }

    // Cancellation requires multi-document changes (stock + customer stats + auto-cash cleanup).
    if (status === 'Cancelled') {
      if (invoice.status === 'Cancelled') {
        return res.status(200).json({ success: true, invoice });
      }

      let cancelledInvoice = invoice;
      let session;
      const runCancellationWork = async (activeSession) => {
        // Acquire parent Invoice concurrency lock AND enforce zero active Credit Notes
        const claimed = await Invoice.findOneAndUpdate(
          {
            _id: req.params.id,
            tenantId,
            status: { $ne: 'Cancelled' },
            activeCreditNoteCount: { $in: [0, null] }
          },
          {
            $set: { status: 'Cancelled' },
            $inc: { concurrencyVersion: 1 }
          },
          activeSession ? { session: activeSession, new: true } : { new: true }
        );
        if (!claimed) {
          const checkQuery = Invoice.findOne({ _id: req.params.id, tenantId }).select('status activeCreditNoteCount');
          if (activeSession) checkQuery.session(activeSession);
          const cur = await checkQuery.lean();
          if (cur && cur.status === 'Cancelled') {
            const alreadyErr = new Error('Invoice is already cancelled');
            alreadyErr.statusCode = 400;
            throw alreadyErr;
          }
          const conflictErr = new Error('Cannot cancel an invoice that has active credit notes. Cancel the credit note(s) first.');
          conflictErr.statusCode = 409;
          throw conflictErr;
        }

        // Defensive verification against legacy invoices where activeCreditNoteCount was unset
        const cnExistsQuery = CreditNote.exists({
          invoiceId: claimed._id,
          tenantId,
          status: { $ne: 'CANCELLED' }
        });
        if (activeSession) cnExistsQuery.session(activeSession);
        if (await cnExistsQuery) {
          const conflictErr = new Error('Cannot cancel an invoice that has active credit notes. Cancel the credit note(s) first.');
          conflictErr.statusCode = 409;
          throw conflictErr;
        }

        const cnTotal = 0;
        const originalPaid = getRoundedNumber(claimed.paidAmount);

        // Remove any auto-generated Cash bill payment so cancelled Cash bills leave zero ghost collections
        const autoCashQuery = Payment.find({
          tenantId,
          invoice: claimed._id,
          isCashBillPayment: true
        });
        if (activeSession) autoCashQuery.session(activeSession);
        const autoCashPayments = await autoCashQuery;
        const removedAutoCashAmt = round2(autoCashPayments.reduce((sum, p) => sum + getRoundedNumber(p.amount), 0));
        if (autoCashPayments.length > 0) {
          await Payment.deleteMany(
            { _id: { $in: autoCashPayments.map(p => p._id) }, tenantId },
            activeSession ? { session: activeSession } : undefined
          );
        }

        // Restore stock for each item
        for (const item of claimed.items) {
          const totalQty = item.quantitySold + (item.freeQuantity || 0);

          if (item.batchAllocations && item.batchAllocations.length > 0) {
            const inventoryService = require('../../services/inventoryService');
            await inventoryService.restoreBatchAllocations(
              tenantId,
              item.product._id,
              item.batchAllocations,
              totalQty,
              claimed._id,
              `${claimed.invoiceNumber} - Cancelled`,
              'invoice_cancelled',
              activeSession || null
            );
          } else {
            await Product.findOneAndUpdate(
              { _id: item.product._id, tenantId },
              {
                $inc: { currentStockQty: totalQty, stockVersion: 1 },
                $push: {
                  stockHistory: {
                    type: 'invoice_cancelled',
                    invoiceId: claimed._id,
                    changeQty: totalQty,
                    reference: `${claimed.invoiceNumber} - Cancelled`,
                    timestamp: new Date()
                  }
                }
              },
              activeSession ? { session: activeSession } : undefined
            );

            const StockMovement = require('../../models/StockMovement').default || require('../../models/StockMovement');
            const rate = item.ratePerUnit || 0;
            await StockMovement.create([{
              tenantId,
              productId: item.product._id,
              batchId: null,
              type: 'SALE_REVERSAL',
              quantity: totalQty,
              rate,
              totalValue: rate * totalQty,
              referenceType: 'Invoice',
              referenceId: String(claimed._id),
              createdBy: getAttribution(req),
              createdAt: new Date()
            }], activeSession ? { session: activeSession } : undefined);
          }
        }

        // Reverse customer stats (subtract credit notes & paid amount to avoid over-reversal)
        const customerUpdate = {
          $inc: {
            totalPurchases: -getRoundedNumber(claimed.totals.netTotal),
            invoiceCount: -1
          }
        };

        const unpaidAmount = Math.max(0, round2(getRoundedNumber(claimed.totals.netTotal) - originalPaid - cnTotal));
        if (unpaidAmount > 0) {
          customerUpdate.$inc.outstandingBalance = -unpaidAmount;
        }

        await Customer.findOneAndUpdate(
          { _id: claimed.customer._id, tenantId },
          customerUpdate,
          activeSession ? { session: activeSession } : undefined
        );

        if (removedAutoCashAmt > 0) {
          claimed.paidAmount = Math.max(0, round2(originalPaid - removedAutoCashAmt));
          claimed.paymentStatus = claimed.paidAmount > 0 ? 'Partial' : 'Unpaid';
          await claimed.save(activeSession ? { session: activeSession } : undefined);
        }

        cancelledInvoice = claimed;
      };

      try {
        session = await mongoose.startSession();
        await session.withTransaction(async () => {
          await runCancellationWork(session);
        });
        invalidateGstReportCache(cancelledInvoice.invoiceDate, tenantId);
      } catch (txError) {
        if (txError?.statusCode) {
          return res.status(txError.statusCode).json({
            success: false,
            message: txError.message
          });
        }
        if (txError.code === 20 || txError.codeName === 'IllegalOperation') {
          await runCancellationWork(null);
          invalidateGstReportCache(cancelledInvoice.invoiceDate, tenantId);
        } else {
          throw txError;
        }
      } finally {
        if (session) session.endSession();
      }

      return res.status(200).json({
        success: true,
        invoice: cancelledInvoice
      });
    } else {
      // Simple status toggle (Created ↔ Printed) — single document, no transaction needed
      invoice.status = status;
      await invoice.save();
    }

    res.status(200).json({
      success: true,
      invoice
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Toggle invoice tax regime between Intra-state (CGST+SGST) and Inter-state (IGST)
// @route   PUT /api/invoices/:id/tax-type
// @access  Private
exports.updateInvoiceTaxType = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const isIGST = Boolean(req.body?.isIGST);
    const tenantId = getTenantId(req);
    let resultInvoice = null;
    let alreadyMatching = false;

    await session.withTransaction(async () => {
      resultInvoice = null;
      alreadyMatching = false;

      // Acquire parent Invoice concurrency write boundary first so concurrent Credit Note creation serializes
      const lockedInvoice = await Invoice.findOneAndUpdate(
        {
          _id: req.params.id,
          tenantId,
          status: { $ne: 'Cancelled' },
          activeCreditNoteCount: { $in: [0, null] }
        },
        { $inc: { concurrencyVersion: 1 } },
        { new: true, session }
      );

      if (!lockedInvoice) {
        const check = await Invoice.findOne({ _id: req.params.id, tenantId })
          .select('status activeCreditNoteCount')
          .session(session)
          .lean();
        if (!check) {
          const err = new Error('Invoice not found');
          err.statusCode = 404;
          throw err;
        }
        if (check.status === 'Cancelled') {
          const err = new Error('Cannot change tax type of a cancelled invoice');
          err.statusCode = 400;
          throw err;
        }
        const err = new Error('Cannot switch tax type after a credit note has been issued against this invoice');
        err.statusCode = 400;
        throw err;
      }

      const hasCreditNote = await CreditNote.exists({
        invoiceId: lockedInvoice._id,
        tenantId,
        status: { $ne: 'CANCELLED' }
      }).session(session);
      if (hasCreditNote) {
        const err = new Error('Cannot switch tax type after a credit note has been issued against this invoice');
        err.statusCode = 400;
        throw err;
      }

      if (Boolean(lockedInvoice.isIGST) === isIGST && lockedInvoice.totals?.totalIGST !== undefined) {
        alreadyMatching = true;
        resultInvoice = lockedInvoice;
        return;
      }

      const existingObj = lockedInvoice.toObject();
      const updatedItems = (existingObj.items || []).map((item) => {
        const gstAmt = getRoundedNumber(item.gstAmount);
        if (isIGST) {
          return { ...item, cgstAmount: 0, sgstAmount: 0, igstAmount: gstAmt };
        }
        const cgstAmount = round2(gstAmt / 2);
        const sgstAmount = round2(gstAmt - cgstAmount);
        return { ...item, cgstAmount, sgstAmount, igstAmount: 0 };
      });

      let totalCGST = 0;
      let totalSGST = 0;
      let totalIGST = 0;
      for (const item of updatedItems) {
        totalCGST += Number(item.cgstAmount) || 0;
        totalSGST += Number(item.sgstAmount) || 0;
        totalIGST += Number(item.igstAmount) || 0;
      }

      lockedInvoice.isIGST = isIGST;
      lockedInvoice.items = updatedItems;
      lockedInvoice.totals = {
        ...(existingObj.totals || {}),
        totalCGST: round2(totalCGST),
        totalSGST: round2(totalSGST),
        totalIGST: round2(totalIGST)
      };
      await lockedInvoice.save({ session });
      resultInvoice = lockedInvoice;
    });

    if (!alreadyMatching && resultInvoice?.invoiceDate) {
      invalidateGstReportCache(resultInvoice.invoiceDate, tenantId);
    }

    return res.status(200).json({
      success: true,
      invoice: resultInvoice,
      message: alreadyMatching
        ? (isIGST ? 'Invoice is already set to IGST (Out-of-state bill)' : 'Invoice is already set to CGST + SGST (Intra-state bill)')
        : (isIGST ? 'Invoice switched to IGST (Out-of-state bill)' : 'Invoice switched to CGST + SGST (Intra-state bill)')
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
    await session.endSession();
  }
};

