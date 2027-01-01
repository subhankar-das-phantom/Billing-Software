import mongoose, { ClientSession } from 'mongoose';
import Purchase from '../models/Purchase';
import Product from '../models/Product';
import Batch from '../models/Batch';
import Admin from '../models/Admin';
import DebitNote from '../models/DebitNote';
import { recordStockMovement, resolveLiveInventoryRepresentationInSession } from './inventoryService';
import { fromPaiseBigInt, toPaiseBigInt } from '../utils/paiseMath';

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

  const tenantObjectId = new mongoose.Types.ObjectId(String(tenantId));
  const tenantDoc = await Admin.findById(tenantObjectId)
    .select('preferences.enableBatchTracking')
    .session(session)
    .lean();
  const enableBatchTracking = tenantDoc?.preferences?.enableBatchTracking === true;
  const movementType =
    referenceTypeSuffix === 'Cancellation' ? 'PURCHASE_CANCELLATION' : 'PURCHASE_EDIT_REVERSAL';

  for (const item of purchase.items) {
    const receivedQuantity = item.quantity + (item.freeQuantity || 0);
    const liveRep = await resolveLiveInventoryRepresentationInSession(
      tenantObjectId,
      new mongoose.Types.ObjectId(String(item.productId)),
      enableBatchTracking,
      session
    );
    const mvValue = fromPaiseBigInt(toPaiseBigInt(item.purchaseRate || 0) * BigInt(item.quantity));

    if (liveRep === 'BATCH' && item.batchId) {
      const updatedBatch = await Batch.findOneAndUpdate(
        {
          _id: item.batchId,
          tenantId,
          productId: item.productId,
          isActive: true,
          remainingQty: { $gte: receivedQuantity }
        },
        { $inc: { remainingQty: -receivedQuantity } },
        { new: true, session }
      );

      if (!updatedBatch) {
        const exists = await Batch.exists({ _id: item.batchId, tenantId, productId: item.productId, isActive: true }).session(session);
        if (!exists) {
          throw new Error('The Batch associated with this purchase is no longer available.');
        }
        throw new Error(`Cannot edit or cancel purchase because some of the received stock for ${item.productName || item.productId} has already been consumed.`);
      }

      // BATCH mode authoritative contract: bump stockVersion & push capped stockHistory ONLY
      const updatedProduct = await Product.findOneAndUpdate(
        { _id: item.productId, tenantId },
        {
          $inc: { stockVersion: 1 },
          $push: {
            stockHistory: {
              $each: [{
                type: 'purchase_cancelled',
                changeQty: -receivedQuantity,
                reference: `Purchase ${referenceTypeSuffix} ${purchase.purchaseNumber}`,
                timestamp: new Date(),
                adjustedBy: actionBy
              }],
              $slice: -200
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
        type: movementType,
        quantity: receivedQuantity,
        rate: item.purchaseRate || 0,
        totalValue: mvValue,
        referenceType: `Purchase ${referenceTypeSuffix}`,
        referenceId: String(purchase._id),
        createdBy: actionBy
      }, session);
    } else if (liveRep === 'BATCH') {
      // Purchase completed in FREE mode before FREE_TO_BATCH migration: deduct active batches FEFO
      const activeBatches = await Batch.find({
        tenantId,
        productId: item.productId,
        isActive: true,
        remainingQty: { $gt: 0 }
      })
        .sort({ expiryDate: 1, createdAt: 1, _id: 1 })
        .session(session)
        .lean();

      const totalAvail = activeBatches.reduce((sum: number, b: any) => sum + (Number(b.remainingQty) || 0), 0);
      if (totalAvail < receivedQuantity) {
        throw new Error(`Cannot edit or cancel purchase because some of the received stock for ${item.productName || item.productId} has already been consumed.`);
      }

      let remaining = receivedQuantity;
      let remainingPaid = Number(item.quantity) || 0;
      for (const b of activeBatches) {
        if (remaining <= 0) break;
        const take = Math.min(Number(b.remainingQty) || 0, remaining);
        const slicePaid = Math.min(take, remainingPaid);
        remainingPaid -= slicePaid;
        const dec = await Batch.findOneAndUpdate(
          { _id: b._id, tenantId, productId: item.productId, isActive: true, remainingQty: { $gte: take } },
          { $inc: { remainingQty: -take } },
          { new: true, session }
        );
        if (!dec) {
          throw new Error(`Cannot edit or cancel purchase because some of the received stock for ${item.productName || item.productId} has already been consumed.`);
        }
        await recordStockMovement({
          tenantId,
          productId: item.productId,
          batchId: b._id as mongoose.Types.ObjectId,
          type: movementType,
          quantity: take,
          rate: item.purchaseRate || 0,
          totalValue: fromPaiseBigInt(toPaiseBigInt(item.purchaseRate || 0) * BigInt(slicePaid)),
          referenceType: `Purchase ${referenceTypeSuffix}`,
          referenceId: String(purchase._id),
          createdBy: actionBy
        }, session);
        remaining -= take;
      }

      await Product.updateOne(
        { _id: item.productId, tenantId },
        {
          $inc: { stockVersion: 1 },
          $push: {
            stockHistory: {
              $each: [{
                type: 'purchase_cancelled',
                changeQty: -receivedQuantity,
                reference: `Purchase ${referenceTypeSuffix} ${purchase.purchaseNumber}`,
                timestamp: new Date(),
                adjustedBy: actionBy
              }],
              $slice: -200
            }
          }
        },
        { session }
      );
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
              $each: [{
                type: 'purchase_cancelled',
                changeQty: -receivedQuantity,
                reference: `Purchase ${referenceTypeSuffix} ${purchase.purchaseNumber}`,
                timestamp: new Date(),
                adjustedBy: actionBy
              }],
              $slice: -200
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
        type: movementType,
        quantity: receivedQuantity,
        rate: item.purchaseRate || 0,
        totalValue: mvValue,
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
  // Safeguard E: Acquire parent Purchase write lock strictly via atomic conditional update
  // matching both absent (legacy) and 0 activeDebitNoteCount.
  const purchase = await Purchase.findOneAndUpdate(
    {
      _id: purchaseId,
      tenantId,
      status: 'COMPLETED',
      activeDebitNoteCount: { $in: [0, null] }
    },
    {
      $set: {
        status: 'CANCELLED',
        cancelledBy,
        cancelledAt: new Date()
      },
      $inc: { concurrencyVersion: 1 }
    },
    { new: false, session }
  );

  if (!purchase) {
    const existing = await Purchase.findOne({ _id: purchaseId, tenantId })
      .session(session)
      .select('status activeDebitNoteCount');
    if (!existing) {
      throw new Error('Purchase not found or does not belong to this tenant');
    }
    if (existing.status !== 'COMPLETED') {
      throw new Error(`Cannot cancel purchase in ${existing.status} status. Only COMPLETED purchases can be cancelled.`);
    }
    if ((existing.activeDebitNoteCount || 0) > 0) {
      throw new Error('Cannot cancel purchase because active debit note(s) exist against it. Cancel the debit note(s) first.');
    }
    throw new Error('Purchase could not be cancelled due to a concurrent update. Please retry.');
  }

  // Defense-in-depth inside the same transaction: verify zero ISSUED debit notes exist
  const hasIssuedDebitNote = await DebitNote.exists({
    tenantId,
    purchaseId: purchase._id,
    status: 'ISSUED'
  }).session(session);

  if (hasIssuedDebitNote) {
    throw new Error('Cannot cancel purchase because active debit note(s) exist against it. Cancel the debit note(s) first.');
  }

  await reversePurchaseInventory(tenantId, purchase, cancelledBy, 'Cancellation', session);
};
