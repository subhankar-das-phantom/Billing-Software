const mongoose = require('mongoose');
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const getTenantId = require('../utils/getTenantId');

// ============================================================================
// IN-MEMORY CACHE — Date-range-aware invalidation
// ============================================================================

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_CACHE_ENTRIES = 500;
const MAX_DATE_RANGE_MS = 366 * 24 * 60 * 60 * 1000;
const cache = new Map();

const setBoundedCache = (key, value) => {
  const now = Date.now();
  if (cache.size >= MAX_CACHE_ENTRIES && !cache.has(key)) {
    for (const [k, entry] of cache) {
      if ((now - entry.timestamp) >= CACHE_TTL_MS) {
        cache.delete(k);
      }
    }
    while (cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
};

/**
 * Build a deterministic cache key from query parameters.
 */
const buildCacheKey = (tenantId, startDate, endDate, excludedProductIds) => {
  const sorted = [...excludedProductIds].sort().join(',');
  return `${tenantId}|${startDate}|${endDate}|${sorted}`;
};

/**
 * Invalidate GST report cache entries whose date range overlaps with
 * the given invoice date. If no date is provided, clears ALL entries.
 *
 * @param {Date|string|null} invoiceDate — the date of the mutated invoice
 */
const invalidateGstReportCache = (invoiceDate, tenantId = null) => {
  if (!invoiceDate) {
    // Fallback: brute-force clear when date is unavailable
    cache.clear();
    return;
  }

  const invTs = new Date(invoiceDate).getTime();
  if (Number.isNaN(invTs)) {
    cache.clear();
    return;
  }

  // Walk cache entries and delete only those whose range overlaps
  for (const [key, entry] of cache) {
    // key format: "tenantId|YYYY-MM-DD|YYYY-MM-DD|excludedIds"
    const [keyTenantId, startRaw, endRaw] = key.split('|');

    if (tenantId && keyTenantId !== String(tenantId)) {
      continue;
    }

    const start = parseISTDateBoundary(startRaw, false);
    const end = parseISTDateBoundary(endRaw, true);

    if (!start || !end) {
      // Malformed key — remove to be safe
      cache.delete(key);
      continue;
    }

    if (invTs >= start.getTime() && invTs <= end.getTime()) {
      cache.delete(key);
    }
  }
};

// ============================================================================
// DATE PARSING (IST-aware, same pattern as invoiceController)
// ============================================================================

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

// ============================================================================
// STANDARD GST SLABS (always guaranteed in output, even if zero)
// ============================================================================

const STANDARD_SLABS = [0, 5, 12, 18, 28];

// ============================================================================
// CONTROLLER: GET /api/reports/gst
// ============================================================================

// @desc    Get GST sales summary report
// @route   GET /api/reports/gst
// @access  Private
exports.getGstReport = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const { startDate: startRaw, endDate: endRaw, excludedProductIds: excludedRaw } = req.query;

    // --- Validate dates ---
    if (!startRaw || !endRaw) {
      return res.status(400).json({
        success: false,
        message: 'startDate and endDate are required query parameters'
      });
    }

    const startDate = parseISTDateBoundary(startRaw, false);
    const endDate = parseISTDateBoundary(endRaw, true);

    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: 'Invalid date format. Use YYYY-MM-DD.'
      });
    }

    if (startDate > endDate) {
      return res.status(400).json({
        success: false,
        message: 'startDate must be before endDate'
      });
    }

    if ((endDate.getTime() - startDate.getTime()) > MAX_DATE_RANGE_MS) {
      return res.status(400).json({
        success: false,
        message: 'Date range cannot exceed 365 days'
      });
    }

    // --- Parse excluded product IDs ---
    let excludedProductIds = [];
    if (excludedRaw) {
      const rawExcludedStr = Array.isArray(excludedRaw) ? excludedRaw.join(',') : String(excludedRaw);
      excludedProductIds = rawExcludedStr
        .split(',')
        .map(id => id.trim())
        .filter(id => mongoose.Types.ObjectId.isValid(id));
    }

    const excludedObjectIds = excludedProductIds.map(id => new mongoose.Types.ObjectId(id));

    // --- Check cache ---
    const cacheKey = buildCacheKey(tenantId, startRaw, endRaw, excludedProductIds);
    const cached = cache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp) < CACHE_TTL_MS) {
      return res.status(200).json(cached.data);
    }

    // --- Build aggregation pipeline ---
    // Global $match + $project run ONCE, then $facet branches
    // over the already-filtered, lightweight doc set.
    const globalMatch = {
      $match: { tenantId, invoiceDate: { $gte: startDate, $lte: endDate } }
    };

    const globalProject = {
      $project: {
        items: 1,
        invoiceDate: 1,
        status: 1,
        invoiceNumber: 1,
        isIGST: 1,
        'totals.totalIGST': 1
      }
    };

    const facetPipeline = {
      // Facet 1: Invoice stats (total + cancelled + interState count) — all statuses
      stats: [
        {
          $group: {
            _id: null,
            totalInvoices: { $sum: 1 },
            cancelledInvoices: {
              $sum: { $cond: [{ $eq: ['$status', 'Cancelled'] }, 1, 0] }
            },
            interStateInvoices: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $ne: ['$status', 'Cancelled'] },
                      {
                        $or: [
                          { $eq: ['$isIGST', true] },
                          { $gt: [{ $ifNull: ['$totals.totalIGST', 0] }, 0] }
                        ]
                      }
                    ]
                  },
                  1,
                  0
                ]
              }
            }
          }
        }
      ],

      // Facet 2: Invoice number range — all statuses
      range: [
        {
          $group: {
            _id: null,
            minInvoice: { $min: '$invoiceNumber' },
            maxInvoice: { $max: '$invoiceNumber' }
          }
        }
      ],

      // Facet 3: GST slab sales (excluding cancelled & excluded products)
      slabSales: [
        { $match: { status: { $ne: 'Cancelled' } } },
        { $unwind: '$items' },
        ...(excludedObjectIds.length > 0
          ? [{ $match: { 'items.product._id': { $nin: excludedObjectIds } } }]
          : []),
        {
          $group: {
            _id: '$items.product.gstPercentage',
            sales: { $sum: { $add: ['$items.taxableAmount', '$items.gstAmount'] } },
            taxable: { $sum: { $ifNull: ['$items.taxableAmount', 0] } },
            cgst: { $sum: { $ifNull: ['$items.cgstAmount', 0] } },
            sgst: { $sum: { $ifNull: ['$items.sgstAmount', 0] } },
            igst: { $sum: { $ifNull: ['$items.igstAmount', 0] } },
            totalGst: { $sum: { $ifNull: ['$items.gstAmount', 0] } }
          }
        }
      ],

      // Facet 4: Excluded sales total (only when exclusions provided)
      ...(excludedObjectIds.length > 0
        ? {
            excludedSales: [
              { $match: { status: { $ne: 'Cancelled' } } },
              { $unwind: '$items' },
              { $match: { 'items.product._id': { $in: excludedObjectIds } } },
              {
                $group: {
                  _id: null,
                  total: { $sum: { $add: ['$items.taxableAmount', '$items.gstAmount'] } }
                }
              }
            ]
          }
        : {})
    };

    const cnPipeline = [
      {
        $match: {
          tenantId,
          status: { $ne: 'CANCELLED' },
          $or: [
            { creditNoteDate: { $gte: startDate, $lte: endDate } },
            { creditNoteDate: { $exists: false }, createdAt: { $gte: startDate, $lte: endDate } },
            { creditNoteDate: null, createdAt: { $gte: startDate, $lte: endDate } }
          ]
        }
      },
      {
        $facet: {
          meta: [{ $count: 'count' }],
          slabReturns: [
            { $unwind: '$items' },
            ...(excludedObjectIds.length > 0
              ? [{ $match: { 'items.productId': { $nin: excludedObjectIds } } }]
              : []),
            {
              $group: {
                _id: '$items.gstPercent',
                sales: { $sum: { $add: [{ $ifNull: ['$items.taxableAmount', 0] }, { $ifNull: ['$items.gstAmount', 0] }] } },
                taxable: { $sum: { $ifNull: ['$items.taxableAmount', 0] } },
                cgst: { $sum: { $ifNull: ['$items.cgstAmount', 0] } },
                sgst: { $sum: { $ifNull: ['$items.sgstAmount', 0] } },
                igst: { $sum: { $ifNull: ['$items.igstAmount', 0] } },
                totalGst: { $sum: { $ifNull: ['$items.gstAmount', 0] } }
              }
            }
          ]
        }
      }
    ];

    const [[result], [cnResult]] = await Promise.all([
      Invoice.aggregate([globalMatch, globalProject, { $facet: facetPipeline }]),
      CreditNote.aggregate(cnPipeline)
    ]);

    // --- Process results ---

    // Stats
    const statsDoc = result.stats[0] || { totalInvoices: 0, cancelledInvoices: 0, interStateInvoices: 0 };
    const activeInvoices = statsDoc.totalInvoices - statsDoc.cancelledInvoices;
    const interStateInvoices = statsDoc.interStateInvoices || 0;
    const creditNotesCount = cnResult?.meta?.[0]?.count || 0;
    const stats = {
      totalInvoices: statsDoc.totalInvoices,
      cancelledInvoices: statsDoc.cancelledInvoices,
      activeInvoices,
      interStateInvoices,
      intraStateInvoices: Math.max(0, activeInvoices - interStateInvoices),
      creditNotesCount
    };

    // Range
    const rangeDoc = result.range[0] || { minInvoice: null, maxInvoice: null };
    const range = {
      minInvoice: rangeDoc.minInvoice,
      maxInvoice: rangeDoc.maxInvoice
    };

    const round2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;

    // Dynamic + fallback slab normalization:
    // Start with gross sales per slab, then deduct statutory Section 34(1) ISSUED Credit Notes.
    const slabs = {};
    for (const slab of STANDARD_SLABS) {
      slabs[slab] = { sales: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, totalGst: 0 };
    }
    for (const doc of result.slabSales) {
      const pct = doc._id;
      if (pct !== null && pct !== undefined) {
        slabs[pct] = {
          sales: round2(doc.sales),
          taxable: round2(doc.taxable),
          cgst: round2(doc.cgst),
          sgst: round2(doc.sgst),
          igst: round2(doc.igst),
          totalGst: round2(doc.totalGst)
        };
      }
    }

    const grossSales = round2(Object.values(slabs).reduce((sum, s) => sum + s.sales, 0));

    // Deduct statutory Credit Notes per GST slab (CGST Section 34(1) / GSTR-1 Table 9B)
    const cnTotals = { sales: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, totalGst: 0 };
    for (const cnDoc of (cnResult?.slabReturns || [])) {
      const pct = cnDoc._id;
      if (pct === null || pct === undefined) continue;
      if (!slabs[pct]) {
        slabs[pct] = { sales: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, totalGst: 0 };
      }
      const cnSales = round2(cnDoc.sales);
      const cnTaxable = round2(cnDoc.taxable);
      const cnCgst = round2(cnDoc.cgst);
      const cnSgst = round2(cnDoc.sgst);
      const cnIgst = round2(cnDoc.igst);
      const cnGst = round2(cnDoc.totalGst);

      slabs[pct] = {
        sales: round2(slabs[pct].sales - cnSales),
        taxable: round2(slabs[pct].taxable - cnTaxable),
        cgst: round2(slabs[pct].cgst - cnCgst),
        sgst: round2(slabs[pct].sgst - cnSgst),
        igst: round2(slabs[pct].igst - cnIgst),
        totalGst: round2(slabs[pct].totalGst - cnGst)
      };

      cnTotals.sales = round2(cnTotals.sales + cnSales);
      cnTotals.taxable = round2(cnTotals.taxable + cnTaxable);
      cnTotals.cgst = round2(cnTotals.cgst + cnCgst);
      cnTotals.sgst = round2(cnTotals.sgst + cnSgst);
      cnTotals.igst = round2(cnTotals.igst + cnIgst);
      cnTotals.totalGst = round2(cnTotals.totalGst + cnGst);
    }

    // Aggregate net tax & sales totals across all slabs (Invoices minus ISSUED Credit Notes)
    const slabValues = Object.values(slabs);
    const totalSales = slabValues.reduce((sum, s) => sum + s.sales, 0);
    const taxTotals = {
      taxable: round2(slabValues.reduce((sum, s) => sum + s.taxable, 0)),
      cgst: round2(slabValues.reduce((sum, s) => sum + s.cgst, 0)),
      sgst: round2(slabValues.reduce((sum, s) => sum + s.sgst, 0)),
      igst: round2(slabValues.reduce((sum, s) => sum + s.igst, 0)),
      totalGst: round2(slabValues.reduce((sum, s) => sum + s.totalGst, 0))
    };

    // Excluded sales
    const excludedSales = excludedObjectIds.length > 0
      ? round2(result.excludedSales?.[0]?.total)
      : 0;

    // --- Build response ---
    const responseData = {
      success: true,
      stats,
      range,
      slabs,
      taxTotals,
      grossSales,
      creditNoteStats: {
        count: creditNotesCount,
        totalAmount: cnTotals.sales,
        ...cnTotals
      },
      totalSales: round2(totalSales),
      excludedSales
    };

    // Store in cache (bounded to MAX_CACHE_ENTRIES)
    setBoundedCache(cacheKey, { data: responseData, timestamp: Date.now() });

    res.status(200).json(responseData);
  } catch (error) {
    next(error);
  }
};

// Export cache invalidation for use in invoiceController
exports.invalidateGstReportCache = invalidateGstReportCache;
