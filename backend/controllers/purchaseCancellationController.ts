import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { cancelPurchase } from '../services/purchaseLifecycleService';
import Purchase from '../models/Purchase';

const getTenantId = require('../utils/getTenantId');
const { getAttribution } = require('../middleware/auth');

export const cancelPurchaseController = async (req: Request | any, res: Response) => {
  const session = await mongoose.startSession();

  try {
    const tenantId = getTenantId(req);
    const { id: purchaseId } = req.params;
    const cancelledBy = getAttribution(req);

    await session.withTransaction(async () => {
      await cancelPurchase(tenantId.toString(), purchaseId, cancelledBy, session);
    });

    const updatedPurchase = await Purchase.findOne({ _id: purchaseId, tenantId });

    res.status(200).json({
      success: true,
      message: 'Purchase cancelled successfully. Inventory reversed.',
      purchase: updatedPurchase
    });
  } catch (error: any) {
    console.error('Cancel Purchase Error:', error);
    const msg = error?.message || 'Error cancelling purchase';
    const statusCode =
      msg.includes('not found') ||
      msg.includes('Cannot cancel') ||
      msg.includes('debit note') ||
      msg.includes('invalid') ||
      msg.includes('Insufficient') ||
      msg.includes('no longer available')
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
