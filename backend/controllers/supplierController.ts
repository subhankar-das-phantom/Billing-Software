import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Supplier from '../models/Supplier';
import Purchase from '../models/Purchase';
import DebitNote from '../models/DebitNote';
import getTenantId from '../utils/getTenantId';
import { getSearchPattern } from '../utils/searchUtils';
import {
  decimal128ToPaiseBigInt,
  fromAggregatePaiseBigInt,
  getISTDateKey,
  parseISTDateBoundary,
  toPaiseBigInt
} from '../utils/paiseMath';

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

    const tenantObjectId = new mongoose.Types.ObjectId(tenantId.toString());

    // Strictly COMPLETED purchases minus ISSUED debit notes via exact Decimal128 DB aggregations (O(1) Node heap)
    const [[purchaseAgg], [dnAgg]] = await Promise.all([
      Purchase.aggregate([
        { $match: { tenantId: tenantObjectId, supplierId: supplier._id, status: 'COMPLETED' } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            totalPurchases: { $sum: { $toDecimal: { $ifNull: ['$totals.grandTotal', 0] } } }
          }
        }
      ]),
      DebitNote.aggregate([
        { $match: { tenantId: tenantObjectId, supplierId: supplier._id, status: 'ISSUED' } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            totalDebitNotes: { $sum: { $toDecimal: { $ifNull: ['$totals.netTotal', 0] } } }
          }
        }
      ])
    ]);

    const purchaseCount = Number(purchaseAgg?.count) || 0;
    const totalPurchasesPaise = decimal128ToPaiseBigInt(purchaseAgg?.totalPurchases);
    const debitNoteCount = Number(dnAgg?.count) || 0;
    const totalDebitNotesPaise = decimal128ToPaiseBigInt(dnAgg?.totalDebitNotes);

    const openingPaise = toPaiseBigInt(supplier.openingBalance || 0);
    const netPurchasesPaise = totalPurchasesPaise - totalDebitNotesPaise;
    const balancePaise = openingPaise + netPurchasesPaise;

    res.status(200).json({
      success: true,
      supplier,
      summary: {
        purchaseCount,
        totalPurchases: fromAggregatePaiseBigInt(totalPurchasesPaise),
        debitNoteCount,
        totalDebitNotes: fromAggregatePaiseBigInt(totalDebitNotesPaise),
        netPurchases: fromAggregatePaiseBigInt(netPurchasesPaise),
        openingBalance: fromAggregatePaiseBigInt(openingPaise),
        balance: fromAggregatePaiseBigInt(balancePaise),
        balanceBasis: 'COMMERCIAL_ADJUSTED'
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

    // 1. Calculate opening balance via exact Decimal128 DB aggregations (O(1) Node heap)
    let openingPaise = toPaiseBigInt(supplier.openingBalance || 0);
    if (start) {
      const [[priorPurchasesAgg], [priorDnAgg]] = await Promise.all([
        Purchase.aggregate([
          {
            $match: {
              tenantId: tenantObjectId,
              supplierId: supplierObjectId,
              purchaseDate: { $lt: start },
              status: 'COMPLETED'
            }
          },
          { $group: { _id: null, total: { $sum: { $toDecimal: { $ifNull: ['$totals.grandTotal', 0] } } } } }
        ]),
        DebitNote.aggregate([
          {
            $match: {
              tenantId: tenantObjectId,
              supplierId: supplierObjectId,
              debitNoteDate: { $lt: start },
              status: 'ISSUED'
            }
          },
          { $group: { _id: null, total: { $sum: { $toDecimal: { $ifNull: ['$totals.netTotal', 0] } } } } }
        ])
      ]);

      openingPaise += decimal128ToPaiseBigInt(priorPurchasesAgg?.total);
      openingPaise -= decimal128ToPaiseBigInt(priorDnAgg?.total);
    }

    // 2. Fetch lightweight projected COMPLETED purchases & ISSUED debit notes (excludes heavy nested arrays & scopes tenant populate)
    const dateMatch: any = {};
    if (start) {
      dateMatch.$gte = start;
    }
    dateMatch.$lte = end;

    const [purchases, debitNotes] = await Promise.all([
      Purchase.find({
        tenantId: tenantObjectId,
        supplierId: supplierObjectId,
        status: 'COMPLETED',
        purchaseDate: dateMatch
      })
        .select('purchaseNumber purchaseDate createdAt supplierInvoiceNumber notes paymentType totals.grandTotal items.productId items.productName items.quantity')
        .populate({ path: 'items.productId', match: { tenantId: tenantObjectId }, select: 'productName' })
        .sort({ purchaseDate: 1, _id: 1 })
        .lean(),
      DebitNote.find({
        tenantId: tenantObjectId,
        supplierId: supplierObjectId,
        status: 'ISSUED',
        debitNoteDate: dateMatch
      })
        .select('debitNoteNumber debitNoteDate createdAt purchaseNumber supplierInvoiceNumber reason reasonCategory gstReconciliationStatus totals.netTotal items.productName items.quantityReturned items.freeQuantityReturned')
        .sort({ debitNoteDate: 1, _id: 1 })
        .lean()
    ]);

    // 3. Build unified chronological timeline (strictly sorted by date asc, createdAt asc, _id asc)
    interface RawTimelineEvent {
      date: Date;
      createdAt: Date;
      sortId: string;
      type: 'Purchase' | 'Debit Note';
      ref: string;
      supplierInvoiceNumber: string;
      description: string;
      debitPaise: bigint;
      creditPaise: bigint;
      linkId: any;
      linkType: 'purchase' | 'debitNote';
      itemCount: number;
      paymentType?: string;
      reasonCategory?: string;
      gstReconciliationStatus?: string;
    }

    const timeline: RawTimelineEvent[] = [];

    for (const p of purchases) {
      const amountPaise = toPaiseBigInt(p.totals?.grandTotal || 0);
      const itemNames = (p.items || [])
        .map((it: any) => {
          const name = it.productId?.productName || it.productName || 'Item';
          return `${name} (x${it.quantity})`;
        })
        .slice(0, 3)
        .join(', ');
      const extraItems = (p.items || []).length > 3 ? ` +${(p.items || []).length - 3} more` : '';
      const description =
        (p.notes ? `${p.notes} - ` : '') +
        (itemNames ? `${itemNames}${extraItems}` : `${p.items?.length || 0} items`);

      timeline.push({
        date: new Date(p.purchaseDate),
        createdAt: new Date(p.createdAt || p.purchaseDate),
        sortId: String(p._id),
        type: 'Purchase',
        ref: p.purchaseNumber,
        supplierInvoiceNumber: p.supplierInvoiceNumber || '-',
        description,
        debitPaise: 0n,
        creditPaise: amountPaise,
        linkId: p._id,
        linkType: 'purchase',
        itemCount: p.items?.length || 0,
        paymentType: (p as any).paymentType || 'Credit'
      });
    }

    for (const dn of debitNotes) {
      const amountPaise = toPaiseBigInt(dn.totals?.netTotal || 0);
      const itemNames = (dn.items || [])
        .map((it: any) => {
          const name = it.productName || 'Item';
          const qtyLabel =
            it.freeQuantityReturned > 0
              ? `x${it.quantityReturned}+${it.freeQuantityReturned}F`
              : `x${it.quantityReturned}`;
          return `${name} (${qtyLabel})`;
        })
        .slice(0, 3)
        .join(', ');
      const extraItems = (dn.items || []).length > 3 ? ` +${(dn.items || []).length - 3} more` : '';
      const reasonPrefix = dn.reason ? `${dn.reason} - ` : '';
      const description =
        reasonPrefix +
        (itemNames ? `${itemNames}${extraItems}` : `${dn.items?.length || 0} item(s) returned`);

      timeline.push({
        date: new Date(dn.debitNoteDate),
        createdAt: new Date(dn.createdAt || dn.debitNoteDate),
        sortId: String(dn._id),
        type: 'Debit Note',
        ref: dn.debitNoteNumber,
        supplierInvoiceNumber: dn.supplierInvoiceNumber || dn.purchaseNumber || '-',
        description,
        debitPaise: amountPaise,
        creditPaise: 0n,
        linkId: dn._id,
        linkType: 'debitNote',
        itemCount: dn.items?.length || 0,
        reasonCategory: dn.reasonCategory,
        gstReconciliationStatus: dn.gstReconciliationStatus
      });
    }

    // Sort by IST calendar day first, then exact creation timestamp & _id so same-day Debit Notes
    // (stored at 00:00 IST from date-only input) sort cleanly AFTER same-day Purchases (no false intraday negative balance)
    timeline.sort((a, b) => {
      const dayDiff = getISTDateKey(a.date).localeCompare(getISTDateKey(b.date));
      if (dayDiff !== 0) return dayDiff;
      const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
      if (createdDiff !== 0) return createdDiff;
      if (a.type !== b.type) return a.type === 'Purchase' ? -1 : 1;
      return a.sortId.localeCompare(b.sortId);
    });

    // 4. Compute exact BigInt paise running balance across chronological entries
    const ledgerEntries: any[] = [];
    let runningPaise = openingPaise;
    let totalDebitPaise = 0n;
    let totalCreditPaise = 0n;

    for (const ev of timeline) {
      totalDebitPaise += ev.debitPaise;
      totalCreditPaise += ev.creditPaise;
      runningPaise = runningPaise + ev.creditPaise - ev.debitPaise;

      ledgerEntries.push({
        date: ev.date,
        type: ev.type,
        ref: ev.ref,
        supplierInvoiceNumber: ev.supplierInvoiceNumber,
        description: ev.description,
        debit: fromAggregatePaiseBigInt(ev.debitPaise),
        credit: fromAggregatePaiseBigInt(ev.creditPaise),
        balance: fromAggregatePaiseBigInt(runningPaise),
        linkId: ev.linkId,
        linkType: ev.linkType,
        itemCount: ev.itemCount,
        ...(ev.paymentType ? { paymentType: ev.paymentType } : {}),
        ...(ev.reasonCategory ? { reasonCategory: ev.reasonCategory } : {}),
        ...(ev.gstReconciliationStatus ? { gstReconciliationStatus: ev.gstReconciliationStatus } : {})
      });
    }

    // If descending requested
    let finalLedger = ledgerEntries;
    if (sortOrder === 'desc') {
      finalLedger = [...ledgerEntries].reverse();
    }
    const paginatedLedger = finalLedger.slice(offsetParam, offsetParam + limitParam);

    res.status(200).json({
      success: true,
      supplier,
      ledger: paginatedLedger,
      summary: {
        openingBalance: fromAggregatePaiseBigInt(openingPaise),
        totalDebit: fromAggregatePaiseBigInt(totalDebitPaise),
        totalCredit: fromAggregatePaiseBigInt(totalCreditPaise),
        closingBalance: fromAggregatePaiseBigInt(runningPaise),
        totalPurchasesCount: purchases.length,
        totalDebitNotesCount: debitNotes.length,
        balanceBasis: 'COMMERCIAL_ADJUSTED'
      },
      totalCount: finalLedger.length
    });
  } catch (error) {
    next(error);
  }
};
