import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { purchaseService } from '../services/purchaseService';
import Supplier from '../models/Supplier';
import Product from '../models/Product';
import Purchase from '../models/Purchase';
import { processPurchaseCompletion, processPurchaseEdit } from '../services/purchaseInventoryService';

const getTenantId = require('../utils/getTenantId');
const { getAttribution } = require('../middleware/auth');

export const createPurchase = async (req: Request | any, res: Response) => {
  const session = await mongoose.startSession();

  try {
    const tenantId = getTenantId(req);
    const { supplierId, items, ...purchaseData } = req.body;

    if (!supplierId) {
      return res.status(400).json({ success: false, message: 'Supplier is required' });
    }
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Purchase must have at least one item' });
    }

    let createdPurchaseId: string | null = null;

    await session.withTransaction(async () => {
      const supplier = await Supplier.findOne({ _id: supplierId, tenantId }).session(session);
      if (!supplier) {
        const err: any = new Error('Supplier not found or does not belong to this tenant');
        err.statusCode = 404;
        throw err;
      }

      const uniqueProductIds = [...new Set(items.map((item: any) => String(item.productId)))];
      const products = await Product.find({ _id: { $in: uniqueProductIds }, tenantId }).session(session);
      if (products.length !== uniqueProductIds.length) {
        const err: any = new Error('One or more products are invalid or do not belong to this tenant');
        err.statusCode = 400;
        throw err;
      }

      const createdBy = getAttribution(req);

      const purchase = await purchaseService.createDraftPurchase(
        tenantId.toString(),
        {
          ...purchaseData,
          supplierId,
          items,
          createdBy
        },
        session
      );

      await processPurchaseCompletion(tenantId.toString(), String(purchase._id), session);
      createdPurchaseId = String(purchase._id);
    });

    const completedPurchase = await Purchase.findOne({ _id: createdPurchaseId, tenantId });

    res.status(201).json({
      success: true,
      message: 'Purchase saved and inventory updated successfully',
      purchase: completedPurchase
    });
  } catch (error: any) {
    console.error('Create Purchase Error:', error);
    const statusCode = error?.statusCode || 500;
    res.status(statusCode).json({
      success: false,
      message: error.message || 'Error creating purchase'
    });
  } finally {
    session.endSession();
  }
};

export const getPurchases = async (req: Request | any, res: Response) => {
  try {
    const tenantId = getTenantId(req);
    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));

    const filters: any = {};
    if (req.query.status) filters.status = req.query.status;
    if (req.query.supplierId) filters.supplierId = req.query.supplierId;
    if (req.query.search) filters.search = req.query.search;
    if (req.query.startDate) filters.startDate = req.query.startDate;
    if (req.query.endDate) filters.endDate = req.query.endDate;

    const result = await purchaseService.getPurchases(tenantId.toString(), filters, page, limit);

    res.status(200).json({
      success: true,
      ...result
    });
  } catch (error: any) {
    console.error('Get Purchases Error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching purchases'
    });
  }
};

export const getPurchaseStats = async (req: Request | any, res: Response) => {
  try {
    const tenantId = getTenantId(req);
    const stats = await purchaseService.getPurchaseStats(tenantId.toString());

    res.status(200).json({
      success: true,
      stats
    });
  } catch (error: any) {
    console.error('Get Purchase Stats Error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching purchase stats'
    });
  }
};

export const getPurchase = async (req: Request | any, res: Response) => {
  try {
    const tenantId = getTenantId(req);
    const { id } = req.params;

    const purchase = await purchaseService.getPurchaseById(tenantId.toString(), id);
    if (!purchase) {
      return res.status(404).json({ success: false, message: 'Purchase not found' });
    }

    res.status(200).json({
      success: true,
      purchase
    });
  } catch (error: any) {
    console.error('Get Purchase Error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching purchase details'
    });
  }
};

export const updatePurchase = async (req: Request | any, res: Response) => {
  const session = await mongoose.startSession();

  try {
    const tenantId = getTenantId(req);
    const { id } = req.params;
    const updateData = req.body;
    const updatedBy = getAttribution(req);

    let purchase: any = null;
    await session.withTransaction(async () => {
      purchase = await processPurchaseEdit(
        tenantId.toString(),
        id,
        updateData,
        updatedBy,
        session
      );
    });

    res.status(200).json({
      success: true,
      message: 'Purchase updated successfully',
      purchase
    });
  } catch (error: any) {
    console.error('Update Purchase Error:', error);
    const msg = error?.message || 'Error updating purchase';
    res.status(msg.includes('not found') || msg.includes('DRAFT') || msg.includes('invalid') ? 400 : 500).json({
      success: false,
      message: msg
    });
  } finally {
    session.endSession();
  }
};

export const deletePurchase = async (req: Request | any, res: Response) => {
  const session = await mongoose.startSession();

  try {
    const tenantId = getTenantId(req);
    const { id } = req.params;

    await session.withTransaction(async () => {
      await purchaseService.deleteDraftPurchase(tenantId.toString(), id, session);
    });

    res.status(200).json({
      success: true,
      message: 'Draft purchase deleted successfully'
    });
  } catch (error: any) {
    console.error('Delete Purchase Error:', error);
    const msg = error?.message || 'Error deleting purchase';
    res.status(msg.includes('not found') || msg.includes('DRAFT') ? 400 : 500).json({
      success: false,
      message: msg
    });
  } finally {
    session.endSession();
  }
};
