import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { processPurchaseCompletion } from '../services/purchaseInventoryService';
import Purchase from '../models/Purchase';

const getTenantId = require('../utils/getTenantId');

export const completePurchase = async (req: Request | any, res: Response) => {
  const session = await mongoose.startSession();

  try {
    const tenantId = getTenantId(req);
    const { id: purchaseId } = req.params;

    await session.withTransaction(async () => {
      await processPurchaseCompletion(tenantId.toString(), purchaseId, session);
    });

    const updatedPurchase = await Purchase.findOne({ _id: purchaseId, tenantId });

    res.status(200).json({
      success: true,
      message: 'Purchase completed successfully. Inventory updated.',
      purchase: updatedPurchase
    });
  } catch (error: any) {
    console.error('Complete Purchase Error:', error);
    const msg = error?.message || 'Error completing purchase';
    const statusCode =
      msg.includes('not found') ||
      msg.includes('Cannot complete') ||
      msg.includes('DRAFT') ||
      msg.includes('invalid')
        ? 400
        : 500;

    res.status(statusCode).json({
      success: false,
      message: msg
    });
  } finally {
    session.endSession();
  }
};
