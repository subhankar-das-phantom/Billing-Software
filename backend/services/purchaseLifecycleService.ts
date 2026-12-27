import mongoose, { ClientSession } from 'mongoose';
import Purchase from '../models/Purchase';
import Product from '../models/Product';
import Batch from '../models/Batch';
import { recordStockMovement } from './inventoryService';

const round2 = (n: number): number => {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  const r = Math.sign(num) * Math.round((Math.abs(num) + 1e-10) * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
};

export const reversePurchaseInventory = async (
  tenantId: string,
  purchase: mongoose.Document & any,
  actionBy: { user: mongoose.Types.ObjectId; userModel: 'Admin' | 'Employee' },
  referenceTypeSuffix: string = 'Cancellation',
  session: ClientSession
): Promise<void> => {
  if (!purchase.items || purchase.items.length === 0) {
    throw new Error('Cannot reverse purchase with no items');
  }

  for (const item of purchase.items) {
    const receivedQuantity = item.quantity + (item.freeQuantity || 0);

    // Branch strictly on whether the purchase line actually recorded a batchId
    // so toggling batch tracking later never corrupts the wrong ledger
    if (item.batchId) {
      const updatedBatch = await Batch.findOneAndUpdate(
        {
          _id: item.batchId,
          tenantId,
          productId: item.productId,
          remainingQty: { $gte: receivedQuantity }
        },
        { $inc: { remainingQty: -receivedQuantity } },
        { new: true, session }
      );

      if (!updatedBatch) {
        const exists = await Batch.exists({ _id: item.batchId, tenantId, productId: item.productId }).session(session);
        if (!exists) {
          throw new Error('The Batch associated with this purchase is no longer available.');
        }
        throw new Error(`Cannot edit or cancel purchase because some of the received stock for ${item.productName || item.productId} has already been consumed.`);
      }

      const updatedProduct = await Product.findOneAndUpdate(
        { _id: item.productId, tenantId },
        {
          $inc: { stockVersion: 1, currentStockQty: -receivedQuantity },
          $push: {
            stockHistory: {
              type: 'purchase_cancelled',
              changeQty: -receivedQuantity,
              reference: `Purchase ${referenceTypeSuffix} ${purchase.purchaseNumber}`,
              timestamp: new Date(),
              adjustedBy: actionBy
            }
          }
        },
        { new: true, session }
      );

      if (!updatedProduct) {
        throw new Error(`Product ${item.productId} not found or invalid`);
      }

      await recordStockMovement({
        tenantId,
        productId: item.productId,
        batchId: updatedBatch._id,
        type: 'PURCHASE_RETURN',
        quantity: receivedQuantity,
        rate: item.purchaseRate || 0,
        totalValue: round2((item.purchaseRate || 0) * item.quantity),
        referenceType: `Purchase ${referenceTypeSuffix}`,
        referenceId: String(purchase._id),
        createdBy: actionBy
      }, session);
    } else {
      // Atomic conditional decrement handles duplicate product lines cleanly without stale snapshots
      const updatedProduct = await Product.findOneAndUpdate(
        {
          _id: item.productId,
          tenantId,
          currentStockQty: { $gte: receivedQuantity }
        },
        {
          $inc: { stockVersion: 1, currentStockQty: -receivedQuantity },
          $push: {
            stockHistory: {
              type: 'purchase_cancelled',
              changeQty: -receivedQuantity,
              reference: `Purchase ${referenceTypeSuffix} ${purchase.purchaseNumber}`,
              timestamp: new Date(),
              adjustedBy: actionBy
            }
          }
        },
        { new: true, session }
      );

      if (!updatedProduct) {
        const exists = await Product.exists({ _id: item.productId, tenantId }).session(session);
        if (!exists) {
          throw new Error(`Product ${item.productId} not found or invalid`);
        }
        throw new Error(`Cannot edit or cancel purchase because some of the received stock for ${item.productName || item.productId} has already been consumed.`);
      }

      await recordStockMovement({
        tenantId,
        productId: item.productId,
        batchId: null,
        type: 'PURCHASE_RETURN',
        quantity: receivedQuantity,
        rate: item.purchaseRate || 0,
        totalValue: round2((item.purchaseRate || 0) * item.quantity),
        referenceType: `Purchase ${referenceTypeSuffix}`,
        referenceId: String(purchase._id),
        createdBy: actionBy
      }, session);
    }
  }
};

export const cancelPurchase = async (
  tenantId: string,
  purchaseId: string,
  cancelledBy: { user: mongoose.Types.ObjectId; userModel: 'Admin' | 'Employee' },
  session: ClientSession
): Promise<void> => {
  const purchase = await Purchase.findOneAndUpdate(
    { _id: purchaseId, tenantId, status: 'COMPLETED' },
    {
      $set: {
        status: 'CANCELLED',
        cancelledBy,
        cancelledAt: new Date()
      }
    },
    { new: false, session }
  );

  if (!purchase) {
    const existing = await Purchase.findOne({ _id: purchaseId, tenantId }).session(session).select('status');
    if (!existing) {
      throw new Error('Purchase not found or does not belong to this tenant');
    }
    throw new Error(`Cannot cancel purchase in ${existing.status} status. Only COMPLETED purchases can be cancelled.`);
  }

  await reversePurchaseInventory(tenantId, purchase, cancelledBy, 'Cancellation', session);
};
