import mongoose, { ClientSession } from 'mongoose';
import Purchase from '../models/Purchase';
import Product from '../models/Product';
import Batch from '../models/Batch';
import Admin from '../models/Admin';
import { ensureProductMigratedToBatch, normalizeBatchNo, NO_BATCH_BATCH_NO, recordStockMovement } from './inventoryService';
import { reversePurchaseInventory } from './purchaseLifecycleService';

const round2 = (n: number): number => {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  const r = Math.sign(num) * Math.round((Math.abs(num) + 1e-10) * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
};

/**
 * Recomputes purchase item amounts and totals server-side so client totals can never drift or be forged.
 */
export const computePurchaseItemsAndTotals = (rawItems: any[]) => {
  let subtotal = 0;
  let totalDiscount = 0;
  let totalTaxable = 0;
  let totalGST = 0;
  let totalCGST = 0;
  let totalSGST = 0;
  let totalIGST = 0;

  const items = (rawItems || []).map((raw: any) => {
    const qty = Number(raw.quantity);
    const freeQty = Number(raw.freeQuantity) || 0;
    const purchaseRate = Number(raw.purchaseRate) || 0;
    const sellingRate = raw.sellingRate !== undefined && raw.sellingRate !== null && raw.sellingRate !== ''
      ? Number(raw.sellingRate)
      : purchaseRate;
    const mrp = Number(raw.mrp) || 0;
    const discount = Math.min(100, Math.max(0, Number(raw.discount) || 0));
    const gstPercent = raw.gstPercent !== undefined && raw.gstPercent !== null && raw.gstPercent !== ''
      ? Number(raw.gstPercent)
      : 0;

    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Invalid purchase quantity (${raw.quantity}) for item ${raw.productName || raw.productId}`);
    }
    if (!Number.isFinite(freeQty) || freeQty < 0) {
      throw new Error(`Invalid free quantity (${raw.freeQuantity}) for item ${raw.productName || raw.productId}`);
    }
    if (!Number.isFinite(purchaseRate) || purchaseRate < 0) {
      throw new Error(`Invalid purchase rate (${raw.purchaseRate}) for item ${raw.productName || raw.productId}`);
    }
    if (!Number.isFinite(gstPercent) || gstPercent < 0 || gstPercent > 100) {
      throw new Error(`Invalid GST percent (${raw.gstPercent}) for item ${raw.productName || raw.productId}`);
    }

    const itemTotal = round2(qty * purchaseRate);
    const discountAmount = round2((itemTotal * discount) / 100);
    const taxableAmount = round2(Math.max(0, itemTotal - discountAmount));
    const gstAmount = round2((taxableAmount * gstPercent) / 100);
    const cgstAmount = round2(gstAmount / 2);
    const sgstAmount = round2(gstAmount - cgstAmount);
    const igstAmount = 0;
    const total = round2(taxableAmount + gstAmount);

    subtotal += itemTotal;
    totalDiscount += discountAmount;
    totalTaxable += taxableAmount;
    totalGST += gstAmount;
    totalCGST += cgstAmount;
    totalSGST += sgstAmount;
    totalIGST += igstAmount;

    return {
      productId: raw.productId,
      productName: raw.productName,
      quantity: qty,
      freeQuantity: freeQty,
      purchaseRate: round2(purchaseRate),
      sellingRate: round2(sellingRate),
      mrp: round2(mrp),
      discount,
      gstPercent,
      cgstAmount,
      sgstAmount,
      igstAmount,
      gstAmount,
      taxableAmount,
      total,
      ...(raw.expiryDate ? { expiryDate: raw.expiryDate } : {}),
      ...(raw.batchNumber ? { batchNumber: String(raw.batchNumber).trim() } : {})
    };
  });

  const totals = {
    subtotal: round2(subtotal),
    totalDiscount: round2(totalDiscount),
    totalTaxable: round2(totalTaxable),
    totalGST: round2(totalGST),
    totalCGST: round2(totalCGST),
    totalSGST: round2(totalSGST),
    totalIGST: round2(totalIGST),
    grandTotal: round2(totalTaxable + totalGST)
  };

  return { items, totals };
};

export const processPurchaseCompletion = async (
  tenantId: string,
  purchaseId: string,
  session: ClientSession,
  options: { allowReapply?: boolean } = {}
): Promise<void> => {
  // 1. Validate Purchase & enforce DRAFT-only transition (prevents double-stock inflation / resurrecting CANCELLED POs)
  const purchase = await Purchase.findOne({ _id: purchaseId, tenantId }).session(session);

  if (!purchase) {
    throw new Error('Purchase not found or does not belong to this tenant');
  }
  if (!options.allowReapply && purchase.status !== 'DRAFT') {
    throw new Error(`Cannot complete purchase in ${purchase.status} status. Only DRAFT purchases can be completed.`);
  }
  if (!purchase.items || purchase.items.length === 0) {
    throw new Error('Cannot complete purchase with no items');
  }

  // 2. Load Tenant Preferences (Batch Tracking)
  const tenant = await Admin.findById(tenantId).select('preferences').session(session).lean();
  const enableBatchTracking = tenant?.preferences?.enableBatchTracking === true;

  // 3. Process each item
  for (const item of purchase.items) {
    const receivedQuantity = item.quantity + (item.freeQuantity || 0);

    // Verify Product exists and belongs to tenant
    const product = await Product.findOne({ _id: item.productId, tenantId }).session(session);
    if (!product) {
      throw new Error(`Product ${item.productId} not found or invalid`);
    }

    if (enableBatchTracking) {
      await ensureProductMigratedToBatch(tenantId, item.productId.toString(), session);

      const rawBatchNo = item.batchNumber ? String(item.batchNumber).trim() : '';
      const isUnnamed = !rawBatchNo || rawBatchNo === NO_BATCH_BATCH_NO;
      const batchNo = normalizeBatchNo(rawBatchNo);

      let batch = null;
      if (!isUnnamed) {
        batch = await Batch.findOne({
          tenantId,
          productId: item.productId,
          batchNo
        }).session(session);
      }

      if (batch) {
        const hasRemainingStock = (Number(batch.remainingQty) || 0) > 0;
        batch.remainingQty += receivedQuantity;
        batch.initialQty += receivedQuantity;
        batch.isActive = true;
        // Do not retroactively overwrite live pricing/expiry on an existing batch that still holds unsold stock
        if (!hasRemainingStock) {
          if (item.expiryDate) batch.expiryDate = item.expiryDate;
          if (item.sellingRate !== undefined && item.sellingRate !== null) batch.rate = item.sellingRate;
          if (item.mrp !== undefined && item.mrp !== null) batch.mrp = item.mrp;
          if (item.gstPercent !== undefined && item.gstPercent !== null) batch.gstPercent = item.gstPercent;
        }
        await batch.save({ session });
      } else {
        batch = new Batch({
          tenantId,
          productId: item.productId,
          batchNo,
          expiryDate: item.expiryDate || null,
          rate: item.sellingRate ?? item.purchaseRate ?? product.rate ?? 0,
          mrp: item.mrp ?? product.newMRP ?? 0,
          gstPercent: item.gstPercent ?? product.gstPercentage ?? 0,
          initialQty: receivedQuantity,
          remainingQty: receivedQuantity,
          isActive: true,
          createdBy: purchase.createdBy
        });
        await batch.save({ session });
      }

      item.batchId = batch._id as any;
      item.batchNumber = batch.batchNo ?? undefined;

      await Product.updateOne(
        { _id: item.productId, tenantId },
        {
          $inc: { currentStockQty: receivedQuantity, stockVersion: 1 },
          $push: {
            stockHistory: {
              type: 'purchase',
              changeQty: receivedQuantity,
              previousQty: product.currentStockQty,
              newQty: product.currentStockQty + receivedQuantity,
              reference: `Purchase ${purchase.purchaseNumber}`,
              timestamp: new Date(),
              adjustedBy: purchase.createdBy
            }
          }
        },
        { session }
      );

      await recordStockMovement({
        tenantId,
        productId: item.productId,
        batchId: batch._id,
        type: 'PURCHASE',
        quantity: receivedQuantity,
        rate: item.purchaseRate || 0,
        totalValue: round2((item.purchaseRate || 0) * item.quantity),
        referenceType: 'Purchase',
        referenceId: String(purchase._id),
        createdBy: purchase.createdBy
      }, session);
    } else {
      const updateDoc: any = {
        $inc: { currentStockQty: receivedQuantity, stockVersion: 1 },
        $push: {
          stockHistory: {
            type: 'purchase',
            changeQty: receivedQuantity,
            previousQty: product.currentStockQty,
            newQty: product.currentStockQty + receivedQuantity,
            reference: `Purchase ${purchase.purchaseNumber}`,
            timestamp: new Date(),
            adjustedBy: purchase.createdBy
          }
        }
      };
      if (item.batchNumber) {
        updateDoc.$set = { batchNo: item.batchNumber };
      }

      await Product.updateOne(
        { _id: item.productId, tenantId },
        updateDoc,
        { session }
      );

      await recordStockMovement({
        tenantId,
        productId: item.productId,
        batchId: null,
        type: 'PURCHASE',
        quantity: receivedQuantity,
        rate: item.purchaseRate || 0,
        totalValue: round2((item.purchaseRate || 0) * item.quantity),
        referenceType: 'Purchase',
        referenceId: String(purchase._id),
        createdBy: purchase.createdBy
      }, session);
    }
  }

  purchase.status = 'COMPLETED';
  await purchase.save({ session });
};

export const processPurchaseEdit = async (
  tenantId: string,
  purchaseId: string,
  updateData: any,
  updatedBy: { user: mongoose.Types.ObjectId; userModel: 'Admin' | 'Employee' },
  session: ClientSession
): Promise<mongoose.Document> => {
  const purchase = await Purchase.findOne({ _id: purchaseId, tenantId }).session(session);
  if (!purchase) {
    throw new Error('Purchase not found or does not belong to this tenant');
  }

  if (purchase.status === 'CANCELLED') {
    throw new Error('Cannot edit a cancelled purchase');
  }

  const wasCompleted = purchase.status === 'COMPLETED';

  // Reverse old inventory only if the purchase had already completed
  if (wasCompleted) {
    await reversePurchaseInventory(tenantId, purchase, updatedBy, 'Edit (Reversal)', session);
  }

  // Explicitly allowlist editable fields (never overwrite tenantId, status, purchaseNumber, createdBy)
  if (updateData.supplierId !== undefined) {
    purchase.supplierId = updateData.supplierId;
  }
  if (updateData.supplierInvoiceNumber !== undefined) {
    purchase.supplierInvoiceNumber = String(updateData.supplierInvoiceNumber || '').trim();
  }
  if (updateData.purchaseDate !== undefined) {
    purchase.purchaseDate = updateData.purchaseDate;
  }
  if (updateData.notes !== undefined) {
    purchase.notes = String(updateData.notes || '').trim();
  }
  if (Array.isArray(updateData.items) && updateData.items.length > 0) {
    const computed = computePurchaseItemsAndTotals(updateData.items);
    purchase.items = computed.items as any;
    purchase.totals = computed.totals;
  }
  purchase.updatedBy = updatedBy;
  await purchase.save({ session });

  // Re-apply inventory using internal reapply flag (for completed purchases only)
  if (wasCompleted) {
    await processPurchaseCompletion(tenantId, purchaseId, session, { allowReapply: true });
  }

  return purchase;
};
