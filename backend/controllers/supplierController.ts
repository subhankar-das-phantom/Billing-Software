import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Supplier from '../models/Supplier';
import Purchase from '../models/Purchase';
import getTenantId from '../utils/getTenantId';
import { getSearchPattern } from '../utils/searchUtils';

const ALLOWED_SUPPLIER_FIELDS = [
  'name',
  'contactPerson',
  'phone',
  'email',
  'gstin',
  'address',
  'state',
  'paymentTerms',
  'openingBalance',
  'notes',
  'isActive'
] as const;

export const pickSupplierFields = (body: Record<string, any> | undefined): Record<string, any> => {
  if (!body || typeof body !== 'object') return {};
  const sanitized: Record<string, any> = {};
  for (const field of ALLOWED_SUPPLIER_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, field) && body[field] !== undefined) {
      sanitized[field] = body[field];
    }
  }
  return sanitized;
};

export const createSupplier = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tenantId = getTenantId(req);
    const user = (req as any).user;
    const admin = (req as any).admin;
    const createdBy = {
      user: admin ? admin._id : user._id,
      userModel: (admin ? 'Admin' : 'Employee') as 'Admin' | 'Employee'
    };

    const supplierData = pickSupplierFields(req.body);
    const supplier = await Supplier.create({
      ...supplierData,
      tenantId,
      createdBy
    });

    res.status(201).json({ success: true, supplier });
  } catch (error) {
    next(error);
  }
};

export const getSuppliers = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tenantId = getTenantId(req);
    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 50));
    const skip = (page - 1) * limit;
    const search = req.query.search as string;

    const query: any = { tenantId, isActive: true };

    if (search) {
      const usePrefix = req.query.prefix === 'true';
      const pattern = getSearchPattern(search, usePrefix);
      query.$or = [
        { name: { $regex: pattern, $options: 'i' } },
        { phone: { $regex: pattern, $options: 'i' } },
        { gstin: { $regex: pattern, $options: 'i' } }
      ];
    }

    const suppliers = await Supplier.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Supplier.countDocuments(query);

    res.status(200).json({
      success: true,
      count: suppliers.length,
      total,
      page,
      pages: Math.ceil(total / limit),
      suppliers
    });
  } catch (error) {
    next(error);
  }
};

const parseISTDateBoundary = (dateInput: string, endOfDay = false): Date | null => {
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

export const getSupplier = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(String(req.params.id))) {
      return res.status(400).json({ success: false, message: 'Invalid supplier ID' });
    }
    const tenantId = getTenantId(req);
    const supplier = await Supplier.findOne({ _id: req.params.id, tenantId });

    if (!supplier) {
      return res.status(404).json({ success: false, message: 'Supplier not found' });
    }

    const [purchaseCount, spendResult] = await Promise.all([
      Purchase.countDocuments({ tenantId, supplierId: supplier._id, status: 'COMPLETED' }),
      Purchase.aggregate([
        { $match: { tenantId: new mongoose.Types.ObjectId(tenantId.toString()), supplierId: supplier._id, status: 'COMPLETED' } },
        { $group: { _id: null, totalSpend: { $sum: '$totals.grandTotal' } } }
      ])
    ]);

    const totalPurchases = spendResult[0]?.totalSpend || 0;
    const openingBalance = supplier.openingBalance || 0;
    const balance = openingBalance + totalPurchases;

    res.status(200).json({
      success: true,
      supplier,
      summary: {
        purchaseCount,
        totalPurchases,
        openingBalance,
        balance
      }
    });
  } catch (error) {
    next(error);
  }
};

export const updateSupplier = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(String(req.params.id))) {
      return res.status(400).json({ success: false, message: 'Invalid supplier ID' });
    }
    const tenantId = getTenantId(req);
    let supplier = await Supplier.findOne({ _id: req.params.id, tenantId });

    if (!supplier) {
      return res.status(404).json({ success: false, message: 'Supplier not found' });
    }

    const updates = pickSupplierFields(req.body);
    supplier = await Supplier.findOneAndUpdate(
      { _id: req.params.id, tenantId },
      { $set: updates },
      { new: true, runValidators: true }
    );

    res.status(200).json({ success: true, supplier });
  } catch (error) {
    next(error);
  }
};

export const deleteSupplier = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(String(req.params.id))) {
      return res.status(400).json({ success: false, message: 'Invalid supplier ID' });
    }
    const tenantId = getTenantId(req);
    const supplier = await Supplier.findOne({ _id: req.params.id, tenantId });

    if (!supplier) {
      return res.status(404).json({ success: false, message: 'Supplier not found' });
    }

    // Soft delete
    supplier.isActive = false;
    await supplier.save();

    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    next(error);
  }
};

export const getSupplierLedger = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tenantId = getTenantId(req);
    const supplierId = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(supplierId)) {
      return res.status(400).json({ success: false, message: 'Invalid supplier ID' });
    }
    const { startDate, endDate, sortOrder = 'asc' } = req.query;
    const limitParam = req.query.limit ? Math.min(500, Math.max(1, parseInt(String(req.query.limit), 10) || 500)) : 500;
    const offsetParam = Math.max(0, parseInt(String(req.query.offset || '0'), 10) || 0);

    const supplierObjectId = new mongoose.Types.ObjectId(supplierId);
    const tenantObjectId = new mongoose.Types.ObjectId(String(tenantId));

    const supplier = await Supplier.findOne({ _id: supplierObjectId, tenantId: tenantObjectId }).lean();
    if (!supplier) {
      return res.status(404).json({ success: false, message: 'Supplier not found' });
    }

    const start = startDate ? parseISTDateBoundary(String(startDate), false) : null;
    const end = endDate ? (parseISTDateBoundary(String(endDate), true) || new Date()) : new Date();

    // 1. Calculate opening balance: supplier.openingBalance + all COMPLETED purchases before start date
    let openingBalance = supplier.openingBalance || 0;
    if (start) {
      const priorPurchases = await Purchase.aggregate([
        {
          $match: {
            tenantId: tenantObjectId,
            supplierId: supplierObjectId,
            purchaseDate: { $lt: start },
            status: 'COMPLETED'
          }
        },
        {
          $group: {
            _id: null,
            totalPrior: { $sum: '$totals.grandTotal' }
          }
        }
      ]);
      const priorPurchasesTotal = priorPurchases[0]?.totalPrior || 0;
      openingBalance += priorPurchasesTotal;
    }

    // 2. Fetch COMPLETED purchases in range (bounded to avoid unbounded memory loads)
    const dateMatch: any = {};
    if (start) {
      dateMatch.$gte = start;
    }
    dateMatch.$lte = end;

    const purchases = await Purchase.find({
      tenantId: tenantObjectId,
      supplierId: supplierObjectId,
      status: 'COMPLETED',
      purchaseDate: dateMatch
    })
      .populate('items.productId', 'productName hsnCode')
      .sort({ purchaseDate: 1, createdAt: 1, _id: 1 })
      .lean();

    // 3. Build chronological ledger entries
    const ledgerEntries: any[] = [];
    let runningBalance = openingBalance;

    for (const p of purchases) {
      const amount = p.totals?.grandTotal || 0;
      runningBalance += amount;
      
      const itemNames = (p.items || [])
        .map((it: any) => {
          const name = it.productId?.productName || it.productName || 'Item';
          return `${name} (x${it.quantity})`;
        })
        .slice(0, 3)
        .join(', ');
      
      const extraItems = (p.items || []).length > 3 ? ` +${(p.items || []).length - 3} more` : '';
      const description = (p.notes ? `${p.notes} - ` : '') + (itemNames ? `${itemNames}${extraItems}` : `${p.items?.length || 0} items`);

      ledgerEntries.push({
        date: p.purchaseDate,
        type: 'Purchase',
        ref: p.purchaseNumber,
        supplierInvoiceNumber: p.supplierInvoiceNumber || '-',
        description,
        debit: 0,
        credit: amount,
        balance: runningBalance,
        linkId: p._id,
        linkType: 'purchase',
        itemCount: p.items?.length || 0,
        paymentType: (p as any).paymentType || 'Credit'
      });
    }

    // If descending requested
    let finalLedger = ledgerEntries;
    if (sortOrder === 'desc') {
      finalLedger = [...ledgerEntries].reverse();
    }
    const paginatedLedger = finalLedger.slice(offsetParam, offsetParam + limitParam);

    const totalDebit = 0;
    const totalCredit = purchases.reduce((sum, p) => sum + (p.totals?.grandTotal || 0), 0);
    const closingBalance = runningBalance;

    res.status(200).json({
      success: true,
      supplier,
      ledger: paginatedLedger,
      summary: {
        openingBalance,
        totalDebit,
        totalCredit,
        closingBalance,
        totalPurchasesCount: purchases.length
      },
      totalCount: finalLedger.length
    });
  } catch (error) {
    next(error);
  }
};
