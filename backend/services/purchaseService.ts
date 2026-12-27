import mongoose, { ClientSession } from 'mongoose';
import Purchase, { IPurchase } from '../models/Purchase';
import Supplier from '../models/Supplier';
import { computePurchaseItemsAndTotals } from './purchaseInventoryService';

const { escapeRegex } = require('../utils/searchUtils');

const parseISTDateBoundary = (dateInput: string, endOfDay: boolean = false): Date | null => {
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

const getISTBoundaries = () => {
  const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const shifted = new Date(Date.now() + IST_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  const d = shifted.getUTCDate();
  const todayStartMs = Date.UTC(y, m, d) - IST_OFFSET_MS;
  return {
    todayStart: new Date(todayStartMs),
    tomorrowStart: new Date(todayStartMs + DAY_MS),
    monthStart: new Date(Date.UTC(y, m, 1) - IST_OFFSET_MS),
    nextMonthStart: new Date(Date.UTC(y, m + 1, 1) - IST_OFFSET_MS)
  };
};

export const purchaseService = {
  async createDraftPurchase(
    tenantId: string,
    purchaseData: any,
    session: ClientSession
  ): Promise<IPurchase> {
    const lastPurchase = await Purchase.findOne({ tenantId })
      .sort({ createdAt: -1 })
      .select('purchaseNumber')
      .session(session);

    let purchaseNumber: string;
    const currentYear = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(new Date());
    if (lastPurchase) {
      const lastNum = parseInt(String(lastPurchase.purchaseNumber || '').split('-').pop() || '0', 10);
      const nextNum = Number.isFinite(lastNum) ? lastNum + 1 : 1;
      purchaseNumber = `PUR-${currentYear}-${String(nextNum).padStart(4, '0')}`;
    } else {
      purchaseNumber = `PUR-${currentYear}-0001`;
    }

    const computed = computePurchaseItemsAndTotals(purchaseData.items || []);

    const purchase = new Purchase({
      tenantId,
      purchaseNumber,
      supplierId: purchaseData.supplierId,
      purchaseDate: purchaseData.purchaseDate || new Date(),
      supplierInvoiceNumber: purchaseData.supplierInvoiceNumber ? String(purchaseData.supplierInvoiceNumber).trim() : undefined,
      notes: purchaseData.notes ? String(purchaseData.notes).trim() : undefined,
      items: computed.items,
      totals: computed.totals,
      status: 'DRAFT',
      createdBy: purchaseData.createdBy
    });

    await purchase.save({ session });
    return purchase;
  },

  async getPurchases(
    tenantId: string,
    filters: any = {},
    page: number = 1,
    limit: number = 10
  ): Promise<{ purchases: IPurchase[]; total: number; pages: number }> {
    const query: any = { tenantId };

    if (typeof filters.status === 'string' && filters.status !== 'all' && ['DRAFT', 'COMPLETED', 'CANCELLED'].includes(filters.status)) {
      query.status = filters.status;
    }

    if (typeof filters.supplierId === 'string' && mongoose.Types.ObjectId.isValid(filters.supplierId)) {
      query.supplierId = filters.supplierId;
    }

    if (filters.startDate || filters.endDate) {
      query.purchaseDate = {};
      if (filters.startDate) {
        const start = parseISTDateBoundary(filters.startDate, false);
        if (start) query.purchaseDate.$gte = start;
      }
      if (filters.endDate) {
        const end = parseISTDateBoundary(filters.endDate, true);
        if (end) query.purchaseDate.$lte = end;
      }
      if (Object.keys(query.purchaseDate).length === 0) {
        delete query.purchaseDate;
      }
    }

    if (filters.search && typeof filters.search === 'string' && filters.search.trim()) {
      const safeSearch = escapeRegex(filters.search.trim().slice(0, 50));
      const searchRegex = new RegExp(safeSearch, 'i');
      const matchingSuppliers = await Supplier.find({
        tenantId,
        $or: [
          { name: searchRegex },
          { gstin: searchRegex },
          { phone: searchRegex }
        ]
      }).select('_id').limit(100).lean();

      const supplierIds = matchingSuppliers.map(s => s._id);

      query.$or = [
        { purchaseNumber: searchRegex },
        { supplierInvoiceNumber: searchRegex },
        ...(supplierIds.length > 0 ? [{ supplierId: { $in: supplierIds } }] : [])
      ];
    }

    const skip = (page - 1) * limit;

    const [purchases, total] = await Promise.all([
      Purchase.find(query)
        .populate('supplierId', 'name gstin address phone')
        .sort({ purchaseDate: -1, createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Purchase.countDocuments(query)
    ]);

    return {
      purchases: purchases as unknown as IPurchase[],
      total,
      pages: Math.ceil(total / limit)
    };
  },

  async getPurchaseStats(tenantId: string): Promise<{ totalPurchases: number; todayPurchases: number; thisMonthPurchases: number; totalSpend: number }> {
    const { todayStart, tomorrowStart, monthStart, nextMonthStart } = getISTBoundaries();
    const completedQuery = { tenantId, status: 'COMPLETED' };

    const [totalPurchases, todayPurchases, thisMonthPurchases, spendResult] = await Promise.all([
      Purchase.countDocuments(completedQuery),
      Purchase.countDocuments({ ...completedQuery, purchaseDate: { $gte: todayStart, $lt: tomorrowStart } }),
      Purchase.countDocuments({ ...completedQuery, purchaseDate: { $gte: monthStart, $lt: nextMonthStart } }),
      Purchase.aggregate([
        { $match: { tenantId: new mongoose.Types.ObjectId(tenantId), status: 'COMPLETED' } },
        { $group: { _id: null, totalSpend: { $sum: { $ifNull: ['$totals.grandTotal', 0] } } } }
      ])
    ]);

    const totalSpend = spendResult[0]?.totalSpend || 0;

    return {
      totalPurchases,
      todayPurchases,
      thisMonthPurchases,
      totalSpend
    };
  },

  async getPurchaseById(tenantId: string, purchaseId: string): Promise<IPurchase | null> {
    if (!mongoose.Types.ObjectId.isValid(purchaseId)) return null;
    return Purchase.findOne({ _id: purchaseId, tenantId })
      .populate('supplierId', 'name gstin address phone email state')
      .populate('items.productId', 'productName hsnCode pack')
      .lean() as unknown as IPurchase | null;
  },

  async updateDraftPurchase(
    tenantId: string,
    purchaseId: string,
    updateData: any,
    session: ClientSession
  ): Promise<IPurchase | null> {
    const purchase = await Purchase.findOne({ _id: purchaseId, tenantId }).session(session);
    if (!purchase) {
      throw new Error('Purchase not found');
    }
    if (purchase.status !== 'DRAFT') {
      throw new Error('Only DRAFT purchases can be updated');
    }

    if (updateData.supplierId !== undefined) purchase.supplierId = updateData.supplierId;
    if (updateData.supplierInvoiceNumber !== undefined) purchase.supplierInvoiceNumber = String(updateData.supplierInvoiceNumber || '').trim();
    if (updateData.purchaseDate !== undefined) purchase.purchaseDate = updateData.purchaseDate;
    if (updateData.notes !== undefined) purchase.notes = String(updateData.notes || '').trim();
    if (Array.isArray(updateData.items) && updateData.items.length > 0) {
      const computed = computePurchaseItemsAndTotals(updateData.items);
      purchase.items = computed.items as any;
      purchase.totals = computed.totals;
    }
    await purchase.save({ session });
    return purchase;
  },

  async deleteDraftPurchase(
    tenantId: string,
    purchaseId: string,
    session: ClientSession
  ): Promise<boolean> {
    const purchase = await Purchase.findOne({ _id: purchaseId, tenantId }).session(session);
    if (!purchase) {
      throw new Error('Purchase not found');
    }
    if (purchase.status !== 'DRAFT') {
      throw new Error('Only DRAFT purchases can be deleted. Completed purchases must be cancelled.');
    }

    await Purchase.deleteOne({ _id: purchaseId, tenantId }).session(session);
    return true;
  }
};
