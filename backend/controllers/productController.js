const mongoose = require('mongoose');
const Admin = require('../models/Admin');
const { assertFreeStockMutationAllowed, ensureProductMigratedToBatch, getProductEffectiveStock, buildEffectiveStockAggregation, recordStockMovement } = require('../services/inventoryService');
const Product = require('../models/Product');
const { LOW_STOCK_THRESHOLD } = require('../config/constants');
const { getAttribution } = require('../middleware/auth');
const { trackActivity, ACTIVITY_TYPES } = require('../utils/activityTracker');
const getTenantId = require('../utils/getTenantId');

const { escapeRegex, getSearchPattern } = require('../utils/searchUtils');

// @desc    Get all products
// @route   GET /api/products
// @access  Private
exports.getProducts = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const tenantObjectId = new mongoose.Types.ObjectId(tenantId.toString());

    let page = Math.max(1, parseInt(req.query.page, 10) || 1);
    let limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    let skip = (page - 1) * limit;

    const query = { tenantId: tenantObjectId, isActive: true };

    // Search
    if (req.query.search) {
      const usePrefix = req.query.prefix === 'true';
      const pattern = getSearchPattern(req.query.search, usePrefix);
      query.$or = [
        { productName: { $regex: pattern, $options: 'i' } },
        { hsnCode: { $regex: pattern, $options: 'i' } },
        { manufacturer: { $regex: pattern, $options: 'i' } }
      ];
    }

    // Batch query by IDs
    if (req.query.ids) {
      const idList = String(req.query.ids)
        .split(',')
        .map(id => id.trim())
        .filter(id => mongoose.Types.ObjectId.isValid(id))
        .map(id => new mongoose.Types.ObjectId(id));
      if (idList.length > 0) {
        query._id = { $in: idList };
        // When fetching by explicit IDs, do not restrict by isActive so historical
        // invoice items retain accurate product and stock representation
        delete query.isActive;
        // Do not skip when batch fetching specific entities
        skip = 0;
        if (!req.query.limit) {
          limit = Math.max(idList.length, 50);
        }
      }
    }

    const enableBatchTracking = req.admin?.preferences?.enableBatchTracking !== undefined
      ? req.admin.preferences.enableBatchTracking === true
      : (await Admin.findById(tenantId).select('preferences.enableBatchTracking').lean())?.preferences?.enableBatchTracking === true;

    const productPromise = Product.aggregate([
      { $match: query },
      { $sort: { createdAt: -1, _id: -1 } },
      { $skip: skip },
      { $limit: limit },
      // Strip stockHistory before lookups to minimize working RAM & payload size
      { $project: { stockHistory: 0 } },
      ...buildEffectiveStockAggregation(tenantId, enableBatchTracking)
    ]);

    const [products, total] = await Promise.all([
      productPromise,
      Product.countDocuments(query)
    ]);

    res.status(200).json({
      success: true,
      count: products.length,
      total,
      page,
      pages: Math.ceil(total / limit),
      products
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get product statistics
// @route   GET /api/products/stats
// @access  Private
exports.getProductStats = async (req, res, next) => {
  try {
    const today = new Date();
    const threshold = new Date(today);
    threshold.setDate(threshold.getDate() + 30);
    const tenantId = getTenantId(req);

    const baseQuery = { tenantId, isActive: true };

    if (req.query.search) {
      const usePrefix = req.query.prefix === 'true';
      const pattern = getSearchPattern(req.query.search, usePrefix);
      baseQuery.$or = [
        { productName: { $regex: pattern, $options: 'i' } },
        { hsnCode: { $regex: pattern, $options: 'i' } },
        { manufacturer: { $regex: pattern, $options: 'i' } }
      ];
    }

    const tenant = await Admin.findById(tenantId).select('preferences').lean();
    const enableBatchTracking = tenant?.preferences?.enableBatchTracking === true;

    // Use aggregation to count total, low stock, and out of stock
    const statsResult = await Product.aggregate([
      { $match: baseQuery },
      ...buildEffectiveStockAggregation(tenantId, enableBatchTracking),
      {
        $facet: {
          totalCount: [{ $count: 'count' }],
          lowStockCount: [
            { $match: { effectiveStockQty: { $lte: LOW_STOCK_THRESHOLD, $gt: 0 } } },
            { $count: 'count' }
          ],
          outOfStockCount: [
            { $match: { effectiveStockQty: { $lte: 0 } } },
            { $count: 'count' }
          ]
        }
      }
    ]);

    const total = statsResult[0]?.totalCount[0]?.count || 0;
    const lowStock = statsResult[0]?.lowStockCount[0]?.count || 0;
    const outOfStock = statsResult[0]?.outOfStockCount[0]?.count || 0;

    // Expiring soon is kept simple based on the Product's expiryDate
    // For a fully robust batch expiry check, we would aggregate on Batches.
    const expiringSoon = await Product.countDocuments({ ...baseQuery, expiryDate: { $gt: today, $lte: threshold } });

    res.status(200).json({
      success: true,
      total,
      lowStock,
      outOfStock,
      expiringSoon
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single product
// @route   GET /api/products/:id
// @access  Private
exports.getProduct = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    try {
      await ensureProductMigratedToBatch(tenantId, req.params.id);
    } catch (err) {
      if (err.message === 'Migration in progress') {
        return res.status(409).json({ 
          success: false, 
          message: 'Product is currently migrating to batch inventory. Please try again.' 
        });
      }
      throw err;
    }

    const product = await Product.findOne({
      _id: req.params.id,
      tenantId
    }).lean();

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    const stockInfo = await getProductEffectiveStock(tenantId, product);

    res.status(200).json({
      success: true,
      product: {
        ...product,
        effectiveStockQty: stockInfo.effectiveStockQty,
        inventoryRepresentation: stockInfo.inventoryRepresentation
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create product
// @route   POST /api/products
// @access  Private
exports.createProduct = async (req, res, next) => {
  try {
    const {
      productName,
      hsnCode,
      manufacturer,
      batchNo,
      expiryDate,
      oldMRP,
      newMRP,
      rate,
      gstPercentage,
      openingStockQty,
      unit
    } = req.body;

    const product = await Product.create({
      tenantId: getTenantId(req),
      productName,
      hsnCode,
      manufacturer,
      batchNo: batchNo || '',
      expiryDate: expiryDate || null,
      oldMRP,
      newMRP,
      rate,
      gstPercentage,
      openingStockQty,
      currentStockQty: openingStockQty || 0,
      unit,
      createdBy: getAttribution(req),
      stockHistory: openingStockQty ? [{
        type: 'opening',
        changeQty: openingStockQty,
        previousQty: 0,
        newQty: openingStockQty,
        reference: 'Opening Stock',
        timestamp: new Date(),
        adjustedBy: getAttribution(req)
      }] : []
    });

    // Track employee activity
    trackActivity(req, ACTIVITY_TYPES.PRODUCT_ADDED);

    if (openingStockQty && openingStockQty > 0) {
      await recordStockMovement({
        tenantId: getTenantId(req),
        productId: product._id,
        batchId: null,
        type: 'OPENING_STOCK',
        quantity: openingStockQty,
        rate: rate || 0,
        totalValue: (rate || 0) * openingStockQty,
        referenceType: 'Product',
        referenceId: String(product._id),
        createdBy: getAttribution(req)
      });
    }

    res.status(201).json({
      success: true,
      product
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update product
// @route   PUT /api/products/:id
// @access  Private
exports.updateProduct = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    let product = await Product.findOne({
      _id: req.params.id,
      tenantId
    });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // If request tries to modify currentStockQty, assert it's allowed
    if (req.body.currentStockQty !== undefined && Number(req.body.currentStockQty) !== product.currentStockQty) {
      await assertFreeStockMutationAllowed(tenantId);
    }

    const {
      productName,
      hsnCode,
      manufacturer,
      batchNo,
      expiryDate,
      oldMRP,
      newMRP,
      rate,
      gstPercentage,
      unit
    } = req.body;

    const updatePayload = {
      productName,
      hsnCode,
      manufacturer,
      oldMRP,
      newMRP,
      rate,
      gstPercentage,
      unit,
      lastUpdatedBy: getAttribution(req)
    };
    if (batchNo !== undefined) updatePayload.batchNo = batchNo || '';
    if (expiryDate !== undefined) updatePayload.expiryDate = expiryDate || null;

    product = await Product.findOneAndUpdate(
      { _id: req.params.id, tenantId },
      updatePayload,
      { new: true, runValidators: true }
    );

    // Track employee activity
    trackActivity(req, ACTIVITY_TYPES.PRODUCT_UPDATED);

    res.status(200).json({
      success: true,
      product
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Adjust product stock
// @route   PUT /api/products/:id/stock
// @access  Private
exports.adjustStock = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { quantity, type, reason } = req.body;
    const tenantId = getTenantId(req);
    
    // Assert free stock mutation is allowed
    await assertFreeStockMutationAllowed(tenantId);
    
    // Validate required fields
    if (quantity === undefined || quantity === null || Number(quantity) <= 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'Valid quantity is required' 
      });
    }

    if (!type || !['in', 'out'].includes(type)) {
      return res.status(400).json({ 
        success: false, 
        message: 'Valid type (in or out) is required' 
      });
    }

    const numericQty = Number(quantity);
    const adjustment = type === 'in' ? numericQty : -numericQty;

    const filter = {
      _id: req.params.id,
      tenantId
    };
    if (type === 'out') {
      filter.currentStockQty = { $gte: numericQty };
    }

    const runAdjustment = async (activeSession) => {
      const existsQuery = Product.findOne({ _id: req.params.id, tenantId }).select('_id currentStockQty rate');
      if (activeSession) existsQuery.session(activeSession);
      const currentProduct = await existsQuery;
      if (!currentProduct) {
        const err = new Error('Product not found');
        err.statusCode = 404;
        throw err;
      }

      const updateOpts = { new: true, runValidators: true, ...(activeSession ? { session: activeSession } : {}) };
      const updated = await Product.findOneAndUpdate(
        filter,
        {
          $inc: { currentStockQty: adjustment, stockVersion: 1 },
          $set: { lastUpdatedBy: getAttribution(req) }
        },
        updateOpts
      );

      if (!updated) {
        const err = new Error('Insufficient stock. Cannot remove more than available quantity.');
        err.statusCode = 400;
        throw err;
      }

      const previousQty = updated.currentStockQty - adjustment;
      const newQty = updated.currentStockQty;

      await Product.updateOne(
        { _id: updated._id, tenantId },
        {
          $push: {
            stockHistory: {
              type: 'adjustment',
              changeQty: adjustment,
              previousQty,
              newQty,
              reference: reason || 'Stock adjustment',
              timestamp: new Date(),
              adjustedBy: getAttribution(req)
            }
          }
        },
        activeSession ? { session: activeSession } : {}
      );

      await recordStockMovement({
        tenantId,
        productId: updated._id,
        batchId: null,
        type: type === 'in' ? 'MANUAL_ADJUSTMENT_IN' : 'MANUAL_ADJUSTMENT_OUT',
        quantity: Math.abs(adjustment),
        rate: updated.rate || 0,
        totalValue: (updated.rate || 0) * Math.abs(adjustment),
        referenceType: 'ProductAdjustment',
        referenceId: String(updated._id),
        createdBy: getAttribution(req)
      }, activeSession || undefined);

      return updated;
    };

    let product;
    try {
      await session.withTransaction(async () => {
        product = await runAdjustment(session);
      });
    } catch (txErr) {
      if (txErr.statusCode) throw txErr;
      const msg = String(txErr.message || '');
      if (msg.includes('Transaction numbers are only allowed') || msg.includes('replica set')) {
        product = await runAdjustment(null);
      } else {
        throw txErr;
      }
    }

    // Track employee activity
    trackActivity(req, ACTIVITY_TYPES.STOCK_ADJUSTED);

    res.status(200).json({
      success: true,
      product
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

// @desc    Delete product (soft delete)
// @route   DELETE /api/products/:id
// @access  Private
exports.deleteProduct = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const product = await Product.findOne({
      _id: req.params.id,
      tenantId
    });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    product.isActive = false;
    await product.save();

    res.status(200).json({
      success: true,
      message: 'Product deleted successfully'
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get low stock products
// @route   GET /api/products/stock/low
// @access  Private
exports.getLowStock = async (req, res, next) => {
  try {
    const threshold = parseInt(req.query.threshold) || LOW_STOCK_THRESHOLD;
    const tenantId = getTenantId(req);
    const tenant = await Admin.findById(tenantId).select('preferences').lean();
    const enableBatchTracking = tenant?.preferences?.enableBatchTracking === true;

    const lowStockProducts = await Product.aggregate([
      { $match: { tenantId, isActive: true } },
      ...buildEffectiveStockAggregation(tenantId, enableBatchTracking),
      { $match: { effectiveStockQty: { $lte: threshold } } },
      { $sort: { effectiveStockQty: 1 } }
    ]);

    res.status(200).json({
      success: true,
      count: lowStockProducts.length,
      products: lowStockProducts
    });
  } catch (error) {
    next(error);
  }
};

// Valid stock history types from the schema
const VALID_STOCK_HISTORY_TYPES = [
  'invoice', 'invoice_edit', 'invoice_edit_reversal',
  'invoice_cancelled', 'adjustment', 'opening', 'sales_return',
  'purchase', 'purchase_edit', 'purchase_edit_reversal', 'purchase_cancelled'
];

// @desc    Get paginated stock history for a product
// @route   GET /api/products/:id/stock-history
// @access  Private
//
// Cursor-based pagination using subdocument _id.
// Assumption: _id creation order matches chronological order (entries are always
// appended at the moment they occur, never backfilled). If historical imports
// are introduced, revisit to sort by timestamp DESC with _id as tiebreaker.
exports.getStockHistory = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const productId = req.params.id;

    // --- Validate & parse query params ---
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));

    let beforeCursor = null;
    if (req.query.before) {
      if (!mongoose.Types.ObjectId.isValid(req.query.before)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid cursor: "before" must be a valid ObjectId'
        });
      }
      beforeCursor = new mongoose.Types.ObjectId(req.query.before);
    }

    let typeFilter = null;
    if (req.query.type) {
      if (!VALID_STOCK_HISTORY_TYPES.includes(req.query.type)) {
        return res.status(400).json({
          success: false,
          message: `Invalid type filter. Must be one of: ${VALID_STOCK_HISTORY_TYPES.join(', ')}`
        });
      }
      typeFilter = req.query.type;
    }

    // --- Build aggregation pipeline ---
    const pipeline = [
      // Match the specific product
      { $match: { _id: new mongoose.Types.ObjectId(productId), tenantId: new mongoose.Types.ObjectId(tenantId) } },

      // Get total count of valid stock history entries before unwinding
      {
        $addFields: {
          _totalValidHistory: {
            $size: {
              $filter: {
                input: '$stockHistory',
                as: 'entry',
                cond: {
                  $and: [
                    { $ne: ['$$entry', null] },
                    { $ne: ['$$entry.timestamp', null] },
                    { $ne: ['$$entry.type', null] }
                  ]
                }
              }
            }
          }
        }
      },

      // Unwind the stock history array
      { $unwind: '$stockHistory' },

      // Filter out malformed entries (null, missing timestamp, missing type)
      {
        $match: {
          'stockHistory.timestamp': { $ne: null, $exists: true },
          'stockHistory.type': { $ne: null, $exists: true }
        }
      }
    ];

    // Apply cursor filter if provided
    if (beforeCursor) {
      pipeline.push({
        $match: { 'stockHistory._id': { $lt: beforeCursor } }
      });
    }

    // Apply type filter if provided
    if (typeFilter) {
      pipeline.push({
        $match: { 'stockHistory.type': typeFilter }
      });
    }

    // Sort by _id descending (newest first — ObjectIds are monotonically increasing)
    pipeline.push({ $sort: { 'stockHistory._id': -1 } });

    // Fetch limit + 1 to determine hasMore
    pipeline.push({ $limit: limit + 1 });

    // Group back into a single document with the items array and total
    pipeline.push({
      $group: {
        _id: '$_id',
        total: { $first: '$_totalValidHistory' },
        items: {
          $push: {
            _id: '$stockHistory._id',
            type: '$stockHistory.type',
            changeQty: '$stockHistory.changeQty',
            previousQty: '$stockHistory.previousQty',
            newQty: '$stockHistory.newQty',
            reference: '$stockHistory.reference',
            invoiceId: '$stockHistory.invoiceId',
            timestamp: '$stockHistory.timestamp',
            adjustedBy: '$stockHistory.adjustedBy'
          }
        }
      }
    });

    const result = await Product.aggregate(pipeline);

    // Handle case where product not found or no stock history
    if (!result || result.length === 0) {
      // Check if product exists
      const productExists = await Product.exists({ _id: productId, tenantId });
      if (!productExists) {
        return res.status(404).json({ success: false, message: 'Product not found' });
      }

      // Product exists but no stock history (or all filtered out)
      return res.status(200).json({
        items: [],
        pagination: {
          limit,
          total: 0,
          hasMore: false
        }
      });
    }

    const { items, total } = result[0];

    // Determine hasMore by checking if we got more than `limit` items
    const hasMore = items.length > limit;
    const paginatedItems = hasMore ? items.slice(0, limit) : items;

    // nextCursor is the _id of the last item in the current page
    const nextCursor = hasMore && paginatedItems.length > 0
      ? paginatedItems[paginatedItems.length - 1]._id
      : undefined;

    res.status(200).json({
      items: paginatedItems,
      pagination: {
        limit,
        total,
        hasMore,
        ...(nextCursor && { nextCursor })
      }
    });
  } catch (error) {
    next(error);
  }
};
