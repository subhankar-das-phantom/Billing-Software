import mongoose, { ClientSession } from 'mongoose';
import Purchase from '../models/Purchase';
import Product from '../models/Product';
import Batch from '../models/Batch';
import Admin from '../models/Admin';
import Supplier from '../models/Supplier';
import DebitNote from '../models/DebitNote';
import { ensureProductMigratedToBatch, normalizeBatchNo, NO_BATCH_BATCH_NO, recordStockMovement } from './inventoryService';
import { reversePurchaseInventory } from './purchaseLifecycleService';
import {
  fromAggregatePaiseBigInt,
  fromPaiseBigInt,
  percentToMicroBigInt,
  roundHalfAwayFromZeroDiv,
  toPaiseBigInt
} from '../utils/paiseMath';

/**
 * Recomputes purchase item amounts and totals server-side using exact BigInt paise arithmetic.
 * Guarantees 100% mathematical parity with paiseMath.ts assertOriginalPurchaseLineReconciles
 * (prevents unrounded purchaseRate or > ₹10.48L float epsilon drift from bricking Debit Notes).
 */
export const computePurchaseItemsAndTotals = (rawItems: any[]) => {
  let subtotalPaise = 0n;
  let totalDiscountPaise = 0n;
  let totalTaxablePaise = 0n;
  let totalGstPaise = 0n;
  let totalCgstPaise = 0n;
  let totalSgstPaise = 0n;
  let totalIgstPaise = 0n;

  const items = (rawItems || []).map((raw: any) => {
    const qty = Number(raw.quantity);
    const freeQty = Number(raw.freeQuantity) || 0;
    const rawPurchaseRate = Number(raw.purchaseRate) || 0;
    const rawSellingRate = raw.sellingRate !== undefined && raw.sellingRate !== null && raw.sellingRate !== ''
      ? Number(raw.sellingRate)
      : rawPurchaseRate;
    const rawMrp = Number(raw.mrp) || 0;
    const discount = Math.min(100, Math.max(0, Number(raw.discount) || 0));
    const gstPercent = raw.gstPercent !== undefined && raw.gstPercent !== null && raw.gstPercent !== ''
      ? Number(raw.gstPercent)
      : 0;

    if (!Number.isFinite(qty) || !Number.isInteger(qty) || qty <= 0) {
      throw new Error(`Invalid purchase quantity (${raw.quantity}) for item ${raw.productName || raw.productId}`);
    }
    if (!Number.isFinite(freeQty) || !Number.isInteger(freeQty) || freeQty < 0) {
      throw new Error(`Invalid free quantity (${raw.freeQuantity}) for item ${raw.productName || raw.productId}`);
    }
    if (!Number.isFinite(rawPurchaseRate) || rawPurchaseRate < 0) {
      throw new Error(`Invalid purchase rate (${raw.purchaseRate}) for item ${raw.productName || raw.productId}`);
    }
    if (!Number.isFinite(gstPercent) || gstPercent < 0 || gstPercent > 100) {
      throw new Error(`Invalid GST percent (${raw.gstPercent}) for item ${raw.productName || raw.productId}`);
    }

    // Round rate to exact integer paise FIRST so persisted purchaseRate * quantity === subtotalPaise
    const ratePaise = toPaiseBigInt(rawPurchaseRate);
    const sellingRatePaise = toPaiseBigInt(rawSellingRate);
    const mrpPaise = toPaiseBigInt(rawMrp);

    const itemTotalPaise = ratePaise * BigInt(qty);
    const discountMicro = percentToMicroBigInt(discount);
    const discountPaise = roundHalfAwayFromZeroDiv(itemTotalPaise * discountMicro, 100_000_000n);
    const taxablePaise = itemTotalPaise > discountPaise ? itemTotalPaise - discountPaise : 0n;
    const gstMicro = percentToMicroBigInt(gstPercent);
    const gstPaise = roundHalfAwayFromZeroDiv(taxablePaise * gstMicro, 100_000_000n);
    const cgstPaise = roundHalfAwayFromZeroDiv(gstPaise, 2n);
    const sgstPaise = gstPaise - cgstPaise;
    const igstPaise = 0n;
    const totalPaise = taxablePaise + gstPaise;

    subtotalPaise += itemTotalPaise;
    totalDiscountPaise += discountPaise;
    totalTaxablePaise += taxablePaise;
    totalGstPaise += gstPaise;
    totalCgstPaise += cgstPaise;
    totalSgstPaise += sgstPaise;
    totalIgstPaise += igstPaise;

    return {
      productId: raw.productId,
      productName: raw.productName,
      quantity: qty,
      freeQuantity: freeQty,
      purchaseRate: fromPaiseBigInt(ratePaise),
      sellingRate: fromPaiseBigInt(sellingRatePaise),
      mrp: fromPaiseBigInt(mrpPaise),
      discount,
      gstPercent,
      cgstAmount: fromPaiseBigInt(cgstPaise),
      sgstAmount: fromPaiseBigInt(sgstPaise),
      igstAmount: fromPaiseBigInt(igstPaise),
      gstAmount: fromPaiseBigInt(gstPaise),
      taxableAmount: fromPaiseBigInt(taxablePaise),
      total: fromPaiseBigInt(totalPaise),
      ...(raw.expiryDate ? { expiryDate: raw.expiryDate } : {}),
      ...(raw.batchNumber ? { batchNumber: String(raw.batchNumber).trim() } : {})
    };
  });

  const totals = {
    subtotal: fromAggregatePaiseBigInt(subtotalPaise),
    totalDiscount: fromAggregatePaiseBigInt(totalDiscountPaise),
    totalTaxable: fromAggregatePaiseBigInt(totalTaxablePaise),
    totalGST: fromAggregatePaiseBigInt(totalGstPaise),
    totalCGST: fromAggregatePaiseBigInt(totalCgstPaise),
    totalSGST: fromAggregatePaiseBigInt(totalSgstPaise),
    totalIGST: fromAggregatePaiseBigInt(totalIgstPaise),
    grandTotal: fromAggregatePaiseBigInt(totalTaxablePaise + totalGstPaise)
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

      // BATCH mode authoritative contract: bump stockVersion & push capped stockHistory ONLY
      // (never mutate Product.currentStockQty when Batch.remainingQty is sole stock authority)
      await Product.updateOne(
        { _id: item.productId, tenantId },
        {
          $inc: { stockVersion: 1 },
          $push: {
            stockHistory: {
              $each: [{
                type: 'purchase',
                changeQty: receivedQuantity,
                reference: `Purchase ${purchase.purchaseNumber}`,
                timestamp: new Date(),
                adjustedBy: purchase.createdBy
              }],
              $slice: -200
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
        totalValue: fromPaiseBigInt(toPaiseBigInt(item.purchaseRate || 0) * BigInt(item.quantity)),
        referenceType: 'Purchase',
        referenceId: String(purchase._id),
        createdBy: purchase.createdBy
      }, session);
    } else {
      const updateDoc: any = {
        $inc: { currentStockQty: receivedQuantity, stockVersion: 1 },
        $push: {
          stockHistory: {
            $each: [{
              type: 'purchase',
              changeQty: receivedQuantity,
              previousQty: product.currentStockQty,
              newQty: product.currentStockQty + receivedQuantity,
              reference: `Purchase ${purchase.purchaseNumber}`,
              timestamp: new Date(),
              adjustedBy: purchase.createdBy
            }],
            $slice: -200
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
        totalValue: fromPaiseBigInt(toPaiseBigInt(item.purchaseRate || 0) * BigInt(item.quantity)),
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
  // Safeguard E: Acquire parent Purchase write lock atomically before reading or reversing inventory
  const purchase = await Purchase.findOneAndUpdate(
    {
      _id: purchaseId,
      tenantId,
      status: { $in: ['DRAFT', 'COMPLETED'] },
      activeDebitNoteCount: { $in: [0, null] }
    },
    {
      $inc: { concurrencyVersion: 1 }
    },
    { new: true, session }
  );

  if (!purchase) {
    const existing = await Purchase.findOne({ _id: purchaseId, tenantId })
      .session(session)
      .select('status activeDebitNoteCount');
    if (!existing) {
      throw new Error('Purchase not found or does not belong to this tenant');
    }
    if (existing.status === 'CANCELLED') {
      throw new Error('Cannot edit a cancelled purchase');
    }
    if ((existing.activeDebitNoteCount || 0) > 0) {
      throw new Error('Cannot edit purchase because active debit note(s) exist against it. Cancel the debit note(s) first.');
    }
    throw new Error('Purchase could not be edited due to a concurrent update. Please retry.');
  }

  // Defense-in-depth inside the same transaction
  const hasIssuedDebitNote = await DebitNote.exists({
    tenantId,
    purchaseId: purchase._id,
    status: 'ISSUED'
  }).session(session);

  if (hasIssuedDebitNote) {
    throw new Error('Cannot edit purchase because active debit note(s) exist against it. Cancel the debit note(s) first.');
  }

  // Cross-Tenant IDOR Guard: validate foreign keys belong strictly to tenantId before mutating
  if (updateData.supplierId !== undefined) {
    if (!mongoose.Types.ObjectId.isValid(String(updateData.supplierId))) {
      throw new Error('Supplier not found or invalid');
    }
    const supplierExists = await Supplier.exists({
      _id: updateData.supplierId,
      tenantId
    }).session(session);
    if (!supplierExists) {
      throw new Error('Supplier not found or does not belong to this tenant');
    }
  }

  if (Array.isArray(updateData.items) && updateData.items.length > 0) {
    const uniqueProductIds = [...new Set<string>(updateData.items.map((it: any) => String(it.productId || '')))];
    for (const pid of uniqueProductIds) {
      if (!mongoose.Types.ObjectId.isValid(pid)) {
        throw new Error(`Product ${pid} is invalid`);
      }
    }
    const ownedCount = await Product.countDocuments({
      _id: { $in: uniqueProductIds },
      tenantId
    }).session(session);
    if (ownedCount !== uniqueProductIds.length) {
      throw new Error('One or more products are invalid or do not belong to this tenant');
    }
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
