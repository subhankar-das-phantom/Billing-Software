import mongoose, { ClientSession } from 'mongoose';
import Batch from '../models/Batch';
// @ts-ignore
import Product from '../models/Product';
import Admin from '../models/Admin';
import ProductInventoryMigration from '../models/ProductInventoryMigration';
import StockMovement, { IStockMovement } from '../models/StockMovement';
import { MAX_QUANTITY, fromPaiseBigInt, toPaiseBigInt } from '../utils/paiseMath';
import type { IStockDeductionSlice, IStockRestorationSlice, ReturnAllocationMode } from '../models/DebitNote';

export const NO_BATCH_BATCH_NO = 'UNNAMED';
const MIGRATION_IN_PROGRESS_MESSAGE = 'Migration in progress';

export const normalizeBatchNo = (batchNo: unknown): string => {
  if (typeof batchNo === 'string') {
    const trimmed = batchNo.trim();
    return trimmed || NO_BATCH_BATCH_NO;
  }

  return batchNo ? String(batchNo) : NO_BATCH_BATCH_NO;
};

const createMigrationInProgressError = () => {
  const error = new Error(MIGRATION_IN_PROGRESS_MESSAGE) as Error & { statusCode?: number };
  error.statusCode = 409;
  return error;
};

export type StockMovementType = 'PURCHASE' | 'OPENING_STOCK' | 'MANUAL_ADJUSTMENT_IN' | 'MANUAL_ADJUSTMENT_OUT' | 'SALE' | 'SALE_REVERSAL' | 'SALE_RETURN' | 'SALE_RETURN_REVERSAL' | 'PURCHASE_RETURN' | 'PURCHASE_RETURN_REVERSAL' | 'PURCHASE_CANCELLATION' | 'PURCHASE_EDIT_REVERSAL';

export const recordStockMovement = async (
  data: {
    tenantId: mongoose.Types.ObjectId | string;
    productId: mongoose.Types.ObjectId | string;
    batchId?: mongoose.Types.ObjectId | string | null;
    storeId?: string | null;
    branchId?: string | null;
    warehouseLocation?: string | null;
    type: StockMovementType;
    quantity: number;
    rate?: number;
    totalValue?: number;
    referenceType?: string | null;
    referenceId?: string | null;
    sourceMovementId?: mongoose.Types.ObjectId | string | null;
    debitNoteId?: mongoose.Types.ObjectId | string | null;
    creditNoteId?: mongoose.Types.ObjectId | string | null;
    substitutionReason?: string | null;
    createdBy?: { user: mongoose.Types.ObjectId | string; userModel: 'Admin' | 'Employee' };
  },
  session?: ClientSession | null
): Promise<IStockMovement> => {
  const movement = new StockMovement(data);
  if (session && session.inTransaction && session.inTransaction()) {
    return await movement.save({ session });
  }
  return await movement.save();
};

interface ManualAllocation {
  batchId: string;
  quantity: number;
}

interface AllocationRecord {
  batchId: mongoose.Types.ObjectId;
  batchNo: string | null;
  quantity: number;
  expiryDate: Date | null;
  rate: number;
  mrp: number;
  gstPercent: number;
}

export interface AllocationOptions {
  isBatchTrackingEnabled?: boolean;
  migratedProductIds?: Set<string>;
  stockMovementsCollector?: any[];
  knownProduct?: any;
  storeId?: string | null;
  branchId?: string | null;
  warehouseLocation?: string | null;
}

export const allocateFifoStock = async (
  tenantId: mongoose.Types.ObjectId | string,
  productId: mongoose.Types.ObjectId | string,
  quantity: number,
  invoiceId: mongoose.Types.ObjectId | string,
  invoiceNumber: string,
  session?: ClientSession | null,
  options?: AllocationOptions
): Promise<AllocationRecord[]> => {
  const pidStr = productId.toString();
  const isMigrated = options?.migratedProductIds?.has(pidStr);
  if (!isMigrated) {
    await ensureProductMigratedToBatch(tenantId, productId, session as any, options?.isBatchTrackingEnabled);
  }

  // Get all active batches sorted by earliest expiry first (FIFO) scoped to store/branch boundaries
  const batchQuery: any = {
    tenantId,
    productId,
    remainingQty: { $gt: 0 },
    isActive: true
  };
  if (options?.storeId !== undefined) {
    batchQuery.storeId = options.storeId;
  }
  if (options?.branchId !== undefined) {
    batchQuery.branchId = options.branchId;
  }
  if (options?.warehouseLocation !== undefined) {
    batchQuery.warehouseLocation = options.warehouseLocation;
  }

  let batchesFind = Batch.find(batchQuery).sort({ expiryDate: 1, createdAt: 1 });
  if (session && session.inTransaction && session.inTransaction()) {
    batchesFind = batchesFind.session(session);
  }
  const batches = await batchesFind;

  const totalAvailable = batches.reduce((sum, b) => sum + b.remainingQty, 0);

  if (totalAvailable < quantity) {
    throw new Error(`Insufficient stock. Available: ${totalAvailable}, Required: ${quantity}`);
  }

  const consumptionRecords: AllocationRecord[] = [];
  let remaining = quantity;

  for (const batch of batches) {
    if (remaining <= 0) break;

    const take = Math.min(batch.remainingQty, remaining);

    // Deduct stock from this batch
    const batchUpdateOpts: any = {};
    if (session && session.inTransaction && session.inTransaction()) {
      batchUpdateOpts.session = session;
    }
    await Batch.findByIdAndUpdate(
      batch._id,
      { $inc: { remainingQty: -take } },
      batchUpdateOpts
    );

    consumptionRecords.push({
      batchId: batch._id as mongoose.Types.ObjectId,
      batchNo: batch.batchNo,
      quantity: take,
      expiryDate: batch.expiryDate || null,
      rate: batch.rate || 0,
      mrp: batch.mrp || 0,
      gstPercent: batch.gstPercent || 0
    });

    const movementData = {
      tenantId,
      productId,
      batchId: batch._id,
      storeId: batch.storeId || options?.storeId || null,
      branchId: batch.branchId || options?.branchId || null,
      warehouseLocation: batch.warehouseLocation || options?.warehouseLocation || null,
      type: 'SALE' as const,
      quantity: take,
      rate: batch.rate || 0,
      totalValue: (batch.rate || 0) * take,
      referenceType: 'Invoice',
      referenceId: String(invoiceId),
      createdAt: new Date()
    };

    if (options?.stockMovementsCollector) {
      options.stockMovementsCollector.push(movementData);
    } else {
      await recordStockMovement(movementData, session);
    }

    remaining -= take;
  }

  // Deduct from parent product and add history
  const ProductModel = mongoose.model('Product');
  let productFind = ProductModel.findOne({ _id: productId, tenantId });
  if (session && session.inTransaction && session.inTransaction()) {
    productFind = productFind.session(session);
  }
  const product = options?.knownProduct || await productFind;
  if (product) {
    const previousQty = product.currentStockQty;
    const newQty = previousQty - quantity;

    const prodUpdateOpts: any = {};
    if (session && session.inTransaction && session.inTransaction()) {
      prodUpdateOpts.session = session;
    }
    await ProductModel.updateOne(
      { _id: productId, tenantId },
      {
        $inc: { stockVersion: 1 },
        $push: {
          stockHistory: {
            type: 'invoice',
            invoiceId,
            changeQty: -quantity,
            previousQty,
            newQty,
            reference: invoiceNumber,
            timestamp: new Date()
          }
        }
      },
      prodUpdateOpts
    );

    // Record StockMovement for FREE stock mode (if no batches were consumed, or as a general product movement)
    if (consumptionRecords.length === 0) {
      const freeMovement = {
        tenantId,
        productId,
        batchId: null,
        type: 'SALE' as const,
        quantity,
        rate: product.rate || 0,
        totalValue: (product.rate || 0) * quantity,
        referenceType: 'Invoice',
        referenceId: String(invoiceId),
        createdAt: new Date()
      };
      if (options?.stockMovementsCollector) {
        options.stockMovementsCollector.push(freeMovement);
      } else {
        await recordStockMovement(freeMovement, session);
      }
    }
  }

  return consumptionRecords;
};

export const allocateManualStock = async (
  tenantId: mongoose.Types.ObjectId | string,
  productId: mongoose.Types.ObjectId | string,
  manualAllocations: ManualAllocation[],
  quantity: number,
  invoiceId: mongoose.Types.ObjectId | string,
  invoiceNumber: string,
  session?: ClientSession | null,
  options?: AllocationOptions
): Promise<AllocationRecord[]> => {
  const pidStr = productId.toString();
  const isMigrated = options?.migratedProductIds?.has(pidStr);
  if (!isMigrated) {
    await ensureProductMigratedToBatch(tenantId, productId, session as any, options?.isBatchTrackingEnabled);
  }

  let totalAllocated = 0;
  const consumptionRecords: AllocationRecord[] = [];

  for (const alloc of manualAllocations) {
    if (!alloc.batchId || alloc.quantity <= 0 || !Number.isInteger(alloc.quantity)) {
      throw new Error(`Invalid manual allocation quantity for batch ${alloc.batchId}`);
    }

    const batchQuery: any = {
      _id: alloc.batchId,
      tenantId,
      productId,
      isActive: true
    };
    if (options?.storeId !== undefined) {
      batchQuery.storeId = options.storeId;
    }
    if (options?.branchId !== undefined) {
      batchQuery.branchId = options.branchId;
    }
    if (options?.warehouseLocation !== undefined) {
      batchQuery.warehouseLocation = options.warehouseLocation;
    }

    let batchFind = Batch.findOne(batchQuery);
    if (session && session.inTransaction && session.inTransaction()) {
      batchFind = batchFind.session(session);
    }
    const batch = await batchFind;

    if (!batch) {
      throw new Error(`Batch not found or does not belong to this product/tenant/store: ${alloc.batchId}`);
    }

    if (batch.remainingQty < alloc.quantity) {
      throw new Error(`Insufficient stock in batch ${batch.batchNo}. Available: ${batch.remainingQty}, Requested: ${alloc.quantity}`);
    }

    // Deduct stock from this batch
    const manualUpdateOpts: any = {};
    if (session && session.inTransaction && session.inTransaction()) {
      manualUpdateOpts.session = session;
    }
    await Batch.findByIdAndUpdate(
      batch._id,
      { $inc: { remainingQty: -alloc.quantity } },
      manualUpdateOpts
    );

    consumptionRecords.push({
      batchId: batch._id as mongoose.Types.ObjectId,
      batchNo: batch.batchNo,
      quantity: alloc.quantity,
      expiryDate: batch.expiryDate || null,
      rate: batch.rate || 0,
      mrp: batch.mrp || 0,
      gstPercent: batch.gstPercent || 0
    });

    const movementData = {
      tenantId,
      productId,
      batchId: batch._id,
      type: 'SALE' as const,
      quantity: alloc.quantity,
      rate: batch.rate || 0,
      totalValue: (batch.rate || 0) * alloc.quantity,
      referenceType: 'Invoice',
      referenceId: String(invoiceId),
      createdAt: new Date()
    };

    if (options?.stockMovementsCollector) {
      options.stockMovementsCollector.push(movementData);
    } else {
      await recordStockMovement(movementData, session);
    }

    totalAllocated += alloc.quantity;
  }

  if (totalAllocated !== quantity) {
    throw new Error(`Total manual allocation (${totalAllocated}) does not match requested sale quantity (${quantity})`);
  }

  // Deduct from parent product and add history
  const ProductModel = mongoose.model('Product');
  let productFind = ProductModel.findOne({ _id: productId, tenantId });
  if (session && session.inTransaction && session.inTransaction()) {
    productFind = productFind.session(session);
  }
  const product = options?.knownProduct || await productFind;
  if (product) {
    const previousQty = product.currentStockQty;
    const newQty = previousQty - quantity;

    const prodUpdateOpts: any = {};
    if (session && session.inTransaction && session.inTransaction()) {
      prodUpdateOpts.session = session;
    }
    await ProductModel.updateOne(
      { _id: productId, tenantId },
      {
        $inc: { stockVersion: 1 },
        $push: {
          stockHistory: {
            type: 'invoice',
            invoiceId,
            changeQty: -quantity,
            previousQty,
            newQty,
            reference: invoiceNumber,
            timestamp: new Date()
          }
        }
      },
      prodUpdateOpts
    );
  }

  return consumptionRecords;
};

export const restoreBatchAllocations = async (
  tenantId: mongoose.Types.ObjectId | string,
  productId: mongoose.Types.ObjectId | string,
  allocations: AllocationRecord[],
  quantityToRestore: number,
  invoiceId: mongoose.Types.ObjectId | string,
  invoiceNumber: string,
  type: 'invoice_cancelled' | 'invoice_edit_reversal' | 'sales_return' = 'invoice_cancelled',
  session: ClientSession,
  options?: {
    referenceType?: string;
    referenceId?: string;
    createdBy?: { user: mongoose.Types.ObjectId | string; userModel: 'Admin' | 'Employee' };
    knownProduct?: any;
    stockMovementsCollector?: any[];
  }
): Promise<void> => {
  const movementRefType = options?.referenceType || (type === 'sales_return' ? 'CreditNote' : 'Invoice');
  const movementRefId = options?.referenceId || (type === 'sales_return' ? invoiceNumber : String(invoiceId));

  if (allocations && allocations.length > 0) {
    for (const alloc of allocations) {
      await Batch.updateOne(
        { _id: alloc.batchId, tenantId },
        { $inc: { remainingQty: alloc.quantity } },
        { session }
      );

      const movementData = {
        tenantId,
        productId,
        batchId: alloc.batchId,
        type: (type === 'invoice_cancelled' ? 'SALE_REVERSAL' : 'SALE_RETURN') as StockMovementType,
        quantity: alloc.quantity,
        rate: alloc.rate || 0,
        totalValue: (alloc.rate || 0) * alloc.quantity,
        referenceType: movementRefType,
        referenceId: movementRefId,
        createdBy: options?.createdBy,
        createdAt: new Date()
      };

      if (options?.stockMovementsCollector) {
        options.stockMovementsCollector.push(movementData);
      } else {
        await recordStockMovement(movementData, session);
      }
    }
  }

  // Restore parent product stock
  const ProductModel = mongoose.model('Product');
  const product = options?.knownProduct || await ProductModel.findOne({ _id: productId, tenantId }).session(session);
  if (product) {
    const previousQty = product.currentStockQty;
    const newQty = previousQty + quantityToRestore;

    await ProductModel.updateOne(
      { _id: productId, tenantId },
      {
        $inc: { stockVersion: 1 },
        $push: {
          stockHistory: {
            type,
            invoiceId,
            changeQty: quantityToRestore,
            previousQty,
            newQty,
            reference: invoiceNumber,
            timestamp: new Date(),
            ...(options?.createdBy ? { adjustedBy: options.createdBy } : {})
          }
        }
      },
      { session }
    );

    if (!allocations || allocations.length === 0) {
      const freeMovement = {
        tenantId,
        productId,
        batchId: null,
        type: (type === 'invoice_cancelled' ? 'SALE_REVERSAL' : 'SALE_RETURN') as StockMovementType,
        quantity: quantityToRestore,
        rate: product.rate || 0,
        totalValue: (product.rate || 0) * quantityToRestore,
        referenceType: movementRefType,
        referenceId: movementRefId,
        createdBy: options?.createdBy,
        createdAt: new Date()
      };
      if (options?.stockMovementsCollector) {
        options.stockMovementsCollector.push(freeMovement);
      } else {
        await recordStockMovement(freeMovement, session);
      }
    }
  }
};

export const validateStockAvailability = async (
  tenantId: mongoose.Types.ObjectId | string,
  productId: mongoose.Types.ObjectId | string,
  quantity: number
): Promise<boolean> => {
  const ProductModel = mongoose.model('Product');
  const product = await ProductModel.findOne({ _id: productId, tenantId }).lean();
  if (!product) return false;
  const stockInfo = await getProductEffectiveStock(tenantId, product);
  return stockInfo.effectiveStockQty >= quantity;
};

export const createBatch = async (
  tenantId: mongoose.Types.ObjectId | string,
  data: Partial<any>,
  session?: ClientSession
) => {
  const batch = new Batch({
    tenantId,
    ...data,
    batchNo: normalizeBatchNo(data.batchNo),
    remainingQty: data.initialQty || data.stock || 0
  });
  if (session) {
    return batch.save({ session });
  }
  return batch.save();
};

export const ensureProductMigratedToBatch = async (
  tenantId: mongoose.Types.ObjectId | string,
  productId: mongoose.Types.ObjectId | string,
  providedSession?: mongoose.ClientSession,
  isBatchTrackingEnabled?: boolean
): Promise<void> => {
  let enableBatchTracking = isBatchTrackingEnabled;
  if (enableBatchTracking === undefined) {
    const tenant = await Admin.findById(tenantId).select('preferences').lean();
    enableBatchTracking = tenant?.preferences?.enableBatchTracking === true;
  }
  if (!enableBatchTracking) return;

  // Optimistic pre-check ONLY when no session was provided (never read outside an active transaction snapshot!)
  if (!providedSession) {
    let preCheck = await ProductInventoryMigration.findOne({
      tenantId,
      productId
    }).sort({ generation: -1 }).lean();
    if (preCheck && !(preCheck.direction === 'FREE_TO_BATCH' && preCheck.status === 'COMPLETED')) {
      if (preCheck.direction === 'FREE_TO_BATCH' && preCheck.status === 'MIGRATING') {
        throw createMigrationInProgressError();
      }
      preCheck = null;
    }
    if (preCheck) return; // Already migrated — skip transaction entirely
  }

  const runMigration = async (session: mongoose.ClientSession) => {
    const latestMigration = await ProductInventoryMigration.findOne({
      tenantId,
      productId,
    }).sort({ generation: -1 }).session(session);

    let generation = 1;
    if (latestMigration) {
      if (latestMigration.direction === 'FREE_TO_BATCH' && latestMigration.status === 'COMPLETED') {
        return; // Already migrated (confirmed inside txn)
      }
      if (latestMigration.direction === 'FREE_TO_BATCH' && latestMigration.status === 'MIGRATING') {
        throw createMigrationInProgressError();
      }
      generation = latestMigration.generation + 1;
    }

    const migration = new ProductInventoryMigration({
      tenantId,
      productId,
      generation,
      direction: 'FREE_TO_BATCH',
      status: 'MIGRATING',
      startedAt: new Date()
    });
    try {
      await migration.save({ session });
    } catch (err: any) {
      if (err?.code === 11000) {
        throw createMigrationInProgressError();
      }
      throw err;
    }

    try {
      const product = await Product.findOne({ _id: productId, tenantId }).session(session);
      if (!product) throw new Error('Product not found');

      const qty = product.currentStockQty || 0;
      
      if (qty > 0) {
        const batch = new Batch({
          tenantId,
          productId,
          batchNo: normalizeBatchNo(product.batchNo),
          expiryDate: product.expiryDate || null,
          rate: product.rate || 0,
          mrp: product.newMRP || 0,
          gstPercent: product.gstPercentage || 0,
          initialQty: qty,
          remainingQty: qty,
          isActive: true,
          createdBy: {
            user: tenantId, 
            userModel: 'Admin'
          }
        });
        await batch.save({ session });
        
        await Product.updateOne(
          { _id: productId, tenantId },
          { 
            $set: { currentStockQty: 0 },
            $inc: { stockVersion: 1 },
            $push: {
              stockHistory: {
                $each: [{
                  type: 'adjustment',
                  changeQty: -qty,
                  previousQty: qty,
                  newQty: 0,
                  reference: 'Legacy stock migrated to Batch',
                  timestamp: new Date()
                }],
                $slice: -200
              }
            }
          },
          { session }
        );
      } else {
        // Always bump stockVersion even when qty === 0 so WiredTiger enforces a write-conflict
        // barrier against any concurrent FREE-mode stock restoration (eliminates phantom-inventory race).
        await Product.updateOne(
          { _id: productId, tenantId },
          {
            $set: { currentStockQty: 0 },
            $inc: { stockVersion: 1 }
          },
          { session }
        );
      }

      migration.status = 'COMPLETED';
      migration.completedAt = new Date();
      await migration.save({ session });

    } catch (err: any) {
      migration.status = 'FAILED';
      migration.error = err.message;
      await migration.save({ session });
      throw err;
    }
  };

  if (providedSession) {
    await runMigration(providedSession);
  } else {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await runMigration(session);
      });
    } finally {
      session.endSession();
    }
  }
};

export const ensureProductBatchMigrated = async (
  tenantId: mongoose.Types.ObjectId | string,
  productId: mongoose.Types.ObjectId | string,
  defaultBatchNoOrSession: string | mongoose.ClientSession = NO_BATCH_BATCH_NO,
  maybeSession?: mongoose.ClientSession
): Promise<void> => {
  const providedSession = typeof defaultBatchNoOrSession === 'string'
    ? maybeSession
    : defaultBatchNoOrSession;

  await ensureProductMigratedToBatch(tenantId, productId, providedSession);
};

export const toggleBatchTracking = async (
  tenantId: mongoose.Types.ObjectId | string,
  enable: boolean
): Promise<void> => {
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const tenant = await Admin.findById(tenantId).session(session);
      if (!tenant) throw new Error('Tenant not found');

      if (enable) {
        tenant.set('preferences.enableBatchTracking', true);
        await tenant.save({ session });
      } else {
        tenant.set('preferences.enableBatchTracking', false);
        await tenant.save({ session });

        const tenantObjectId = new mongoose.Types.ObjectId(tenantId.toString());

        const activeMigrating = await ProductInventoryMigration.exists({
          tenantId: tenantObjectId,
          status: 'MIGRATING'
        }).session(session);
        if (activeMigrating) {
          throw createMigrationInProgressError();
        }

        const latestMigrationRows = await ProductInventoryMigration.aggregate([
          { $match: { tenantId: tenantObjectId, status: 'COMPLETED' } },
          { $sort: { productId: 1, generation: -1 } },
          { $group: { _id: '$productId', latest: { $first: '$$ROOT' } } },
          { $match: { 'latest.direction': 'FREE_TO_BATCH' } }
        ]).session(session);

        const migrations = latestMigrationRows.map(row => row.latest);
        const productIds = migrations.map(m => m.productId);

        if (productIds.length > 0) {
          const [batchAgg, maxGenAgg] = await Promise.all([
            Batch.aggregate([
              { $match: { tenantId: tenantObjectId, productId: { $in: productIds }, isActive: true } },
              { $sort: { updatedAt: -1 } },
              {
                $group: {
                  _id: '$productId',
                  totalStock: { $sum: '$remainingQty' },
                  latestBatch: { $first: '$$ROOT' }
                }
              }
            ]).session(session),
            ProductInventoryMigration.aggregate([
              { $match: { tenantId: tenantObjectId, productId: { $in: productIds } } },
              { $group: { _id: '$productId', maxGen: { $max: '$generation' } } }
            ]).session(session)
          ]);

          const stockMap = new Map<string, number>();
          const latestBatchMap = new Map<string, any>();
          batchAgg.forEach((b: any) => {
            stockMap.set(b._id.toString(), b.totalStock);
            latestBatchMap.set(b._id.toString(), b.latestBatch);
          });

          const maxGenMap = new Map<string, number>();
          maxGenAgg.forEach((g: any) => {
            maxGenMap.set(g._id.toString(), Number(g.maxGen) || 0);
          });

          const timestamp = new Date();
          const CHUNK_SIZE = 500;

          // Batched chunk writes (replaces 4*N serial round-trips inside transaction)
          for (let i = 0; i < migrations.length; i += CHUNK_SIZE) {
            const chunk = migrations.slice(i, i + CHUNK_SIZE);
            const chunkPids = chunk.map((m: any) => m.productId);
            const productOps: any[] = [];
            const reverseMigrations: any[] = [];

            for (const migration of chunk) {
              const pid = migration.productId.toString();
              const effectiveStock = stockMap.get(pid) || 0;
              const latestBatch = latestBatchMap.get(pid);

              const updateSet: any = {
                currentStockQty: effectiveStock,
                batchNo: ''
              };

              if (latestBatch) {
                updateSet.batchNo = latestBatch.batchNo === NO_BATCH_BATCH_NO ? '' : latestBatch.batchNo;
                if (latestBatch.rate !== undefined) updateSet.rate = latestBatch.rate;
                if (latestBatch.mrp !== undefined) updateSet.newMRP = latestBatch.mrp;
                if (latestBatch.gstPercent !== undefined) updateSet.gstPercentage = latestBatch.gstPercent;
                if (latestBatch.expiryDate !== undefined) updateSet.expiryDate = latestBatch.expiryDate;
              }

              productOps.push({
                updateOne: {
                  filter: { _id: migration.productId, tenantId: tenantObjectId },
                  update: { $set: updateSet, $inc: { stockVersion: 1 } }
                }
              });

              reverseMigrations.push({
                tenantId: tenantObjectId,
                productId: migration.productId,
                generation: (maxGenMap.get(pid) ?? migration.generation ?? 0) + 1,
                direction: 'BATCH_TO_FREE',
                status: 'COMPLETED',
                startedAt: timestamp,
                completedAt: timestamp
              });
            }

            if (productOps.length > 0) {
              await Product.bulkWrite(productOps, { session });
            }
            await Batch.updateMany(
              { tenantId: tenantObjectId, productId: { $in: chunkPids } },
              { $set: { remainingQty: 0, isActive: false } },
              { session }
            );
            if (reverseMigrations.length > 0) {
              await ProductInventoryMigration.insertMany(reverseMigrations, { session });
            }
          }
        }
      }
    });
  } finally {
    await session.endSession();
  }
};

export interface InventoryRepresentation {
  currentStockQty: number;
  effectiveStockQty: number;
  inventoryRepresentation: 'FREE' | 'BATCH';
}

export const getProductEffectiveStock = async (
  tenantId: mongoose.Types.ObjectId | string,
  product: any,
  isBatchTrackingEnabled?: boolean
): Promise<InventoryRepresentation> => {
  let enableBatchTracking = isBatchTrackingEnabled;
  if (enableBatchTracking === undefined) {
    const tenant = await Admin.findById(tenantId).select('preferences').lean();
    enableBatchTracking = tenant?.preferences?.enableBatchTracking === true;
  }

  if (!enableBatchTracking) {
    return {
      currentStockQty: product.currentStockQty || 0,
      effectiveStockQty: product.currentStockQty || 0,
      inventoryRepresentation: 'FREE'
    };
  }

  const migration = await ProductInventoryMigration.findOne({
    tenantId,
    productId: product._id,
    status: 'COMPLETED'
  }).sort({ generation: -1 }).lean();

  if (migration?.direction === 'FREE_TO_BATCH' && migration.status === 'COMPLETED') {
    const batches = await Batch.find({
      tenantId,
      productId: product._id,
      isActive: true,
      remainingQty: { $gt: 0 }
    }).lean();

    const sumBatches = batches.reduce((sum, b) => sum + (b.remainingQty || 0), 0);

    return {
      currentStockQty: product.currentStockQty || 0,
      effectiveStockQty: sumBatches,
      inventoryRepresentation: 'BATCH'
    };
  }

  return {
    currentStockQty: product.currentStockQty || 0,
    effectiveStockQty: product.currentStockQty || 0,
    inventoryRepresentation: 'FREE'
  };
};

export const buildEffectiveStockAggregation = (
  tenantId: mongoose.Types.ObjectId | string,
  enableBatchTracking: boolean
) => {
  if (!enableBatchTracking) {
    return [
      {
        $addFields: {
          effectiveStockQty: '$currentStockQty',
          inventoryRepresentation: 'FREE'
        }
      }
    ];
  }

  return [
    {
      $lookup: {
        from: 'productinventorymigrations',
        let: { pid: '$_id' },
        pipeline: [
          { $match: { $expr: { $and: [
            { $eq: ['$tenantId', new mongoose.Types.ObjectId(tenantId.toString())] },
            { $eq: ['$productId', '$$pid'] },
            { $eq: ['$status', 'COMPLETED'] }
          ]}}},
          { $sort: { generation: -1 } },
          { $limit: 1 }
        ],
        as: 'latestMigration'
      }
    },
    {
      $lookup: {
        from: 'batches',
        let: { pid: '$_id' },
        pipeline: [
          { $match: { $expr: { $and: [
            { $eq: ['$tenantId', new mongoose.Types.ObjectId(tenantId.toString())] },
            { $eq: ['$productId', '$$pid'] },
            { $eq: ['$isActive', true] }
          ]}}}
        ],
        as: 'activeBatches'
      }
    },
    {
      $addFields: {
        isMigrated: {
          $and: [
            { $gt: [{ $size: '$latestMigration' }, 0] },
            { $eq: [{ $arrayElemAt: ['$latestMigration.direction', 0] }, 'FREE_TO_BATCH'] },
            { $eq: [{ $arrayElemAt: ['$latestMigration.status', 0] }, 'COMPLETED'] }
          ]
        }
      }
    },
    {
      $addFields: {
        inventoryRepresentation: {
          $cond: [{ $eq: ['$isMigrated', true] }, 'BATCH', 'FREE']
        },
        effectiveStockQty: {
          $cond: [
            { $eq: ['$isMigrated', true] },
            { $sum: '$activeBatches.remainingQty' },
            '$currentStockQty'
          ]
        }
      }
    },
    {
      $project: {
        latestMigration: 0,
        activeBatches: 0,
        isMigrated: 0
      }
    }
  ];
};

export const assertFreeStockMutationAllowed = async (
  tenantId: mongoose.Types.ObjectId | string
): Promise<void> => {
  const tenant = await Admin.findById(tenantId).select('preferences').lean();
  if (tenant?.preferences?.enableBatchTracking === true) {
    throw new Error('Direct free stock mutations are not allowed while batch tracking is enabled. Adjust stock through batches.');
  }
};

// ============================================================================
// PURCHASE RETURN (DEBIT NOTE) MULTI-BATCH ALLOCATION & DETERMINISTIC RESTORATION
// ============================================================================

const createInventoryHttpError = (statusCode: number, message: string) => {
  const err = new Error(message) as Error & { statusCode?: number };
  err.statusCode = statusCode;
  return err;
};

export interface ManualReturnBatchAllocation {
  batchId: string;
  quantity: number;
}

export interface AllocatePurchaseReturnBatchesParams {
  tenantId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  productName: string;
  physicalQuantity: number;
  paidQuantity?: number;
  originBatchId?: mongoose.Types.ObjectId | null;
  originBatchNo?: string | null;
  allocationMode?: 'ORIGINAL_BATCH' | 'MANUAL' | 'FEFO_UNBATCHED_ORIGIN';
  manualAllocations?: ManualReturnBatchAllocation[];
  substitutionReason?: string;
  canSubstituteBatches: boolean;
  purchaseRate: number;
  debitNoteId: mongoose.Types.ObjectId;
  debitNoteNumber: string;
  createdBy: { user: mongoose.Types.ObjectId; userModel: 'Admin' | 'Employee' };
  session: ClientSession;
  pendingStockMovements?: any[];
  pendingProductOps?: any[];
}

export interface AllocatePurchaseReturnBatchesResult {
  allocationMode: ReturnAllocationMode;
  isBatchSubstituted: boolean;
  substitutionReason?: string;
  stockDeductions: IStockDeductionSlice[];
}

/**
 * Resolves a product's current live inventory representation strictly inside an active session.
 * Rejects with 409 Conflict if any migration for the product is currently MIGRATING.
 */
export const resolveLiveInventoryRepresentationInSession = async (
  tenantId: mongoose.Types.ObjectId,
  productId: mongoose.Types.ObjectId,
  enableBatchTracking: boolean,
  session: ClientSession
): Promise<'BATCH' | 'FREE'> => {
  const activeMigration = await ProductInventoryMigration.exists({
    tenantId,
    productId,
    status: 'MIGRATING'
  }).session(session);
  if (activeMigration) {
    throw createInventoryHttpError(
      409,
      'Inventory migration is currently in progress for this product. Please retry shortly.'
    );
  }

  const latestCompleted = await ProductInventoryMigration.findOne({
    tenantId,
    productId,
    status: 'COMPLETED'
  })
    .sort({ generation: -1 })
    .session(session)
    .lean();

  if (latestCompleted?.direction === 'FREE_TO_BATCH') {
    return 'BATCH';
  }

  return 'FREE';
};

/**
 * Allocates and atomically deducts BATCH-mode stock for a Purchase Return Debit Note line.
 *
 * Enforces v2.3 Contracts #3 & #4:
 * - Default ORIGINAL_BATCH mode deducts strictly from the original purchaseItem.batchId (zero silent FEFO fallback).
 * - Explicit MANUAL mode validates all 8 rules:
 *     1. SUM(alloc.quantity) === physicalQuantity
 *     2. Positive integer quantities <= MAX_QUANTITY
 *     3. Tenant & product ownership on every batchId
 *     4. Active batches only (isActive: true)
 *     5. Rejects duplicate batchIds within an item
 *     6. Atomic conditional decrement { remainingQty: { $gte: qty }, isActive: true } per slice
 *     7. Any slice failure throws and aborts the entire transaction
 *     8. Cross-batch substitution requires Admin or batches.edit permission + substitutionReason (3-300 chars)
 * - In BATCH mode, Batch.remainingQty is sole authoritative stock; Product updates only stockVersion + stockHistory.
 */
export const allocatePurchaseReturnBatches = async (
  params: AllocatePurchaseReturnBatchesParams
): Promise<AllocatePurchaseReturnBatchesResult> => {
  const {
    tenantId,
    productId,
    productName,
    physicalQuantity,
    paidQuantity,
    originBatchId,
    originBatchNo,
    allocationMode,
    manualAllocations,
    substitutionReason,
    canSubstituteBatches,
    purchaseRate,
    debitNoteId,
    debitNoteNumber,
    createdBy,
    session,
    pendingStockMovements,
    pendingProductOps
  } = params;

  if (!Number.isInteger(physicalQuantity) || physicalQuantity < 1 || physicalQuantity > MAX_QUANTITY) {
    throw createInventoryHttpError(400, `Invalid return physical quantity (${physicalQuantity}) for ${productName}`);
  }

  // Ensure unmigrated products transition atomically under batch tracking
  await ensureProductMigratedToBatch(tenantId, productId, session, true);

  // Guard against any concurrent MIGRATING state
  const liveRep = await resolveLiveInventoryRepresentationInSession(tenantId, productId, true, session);
  if (liveRep !== 'BATCH') {
    throw createInventoryHttpError(409, `Product ${productName} is not in BATCH representation`);
  }

  const trimmedSubReason = typeof substitutionReason === 'string' ? substitutionReason.trim() : '';
  const hasManual = Array.isArray(manualAllocations) && manualAllocations.length > 0;

  let resolvedMode: ReturnAllocationMode;
  let isBatchSubstituted = false;
  let plan: Array<{ batch: any; quantity: number }> = [];

  if (hasManual || allocationMode === 'MANUAL') {
    if (!hasManual) {
      throw createInventoryHttpError(400, `Manual allocation mode requires non-empty batchAllocations for ${productName}`);
    }

    const seenBatchIds = new Set<string>();
    let sumQty = 0;
    const objectIds: mongoose.Types.ObjectId[] = [];

    for (const alloc of manualAllocations!) {
      const bid = String(alloc.batchId || '').trim();
      if (!mongoose.Types.ObjectId.isValid(bid)) {
        throw createInventoryHttpError(400, `Invalid batchId "${bid}" in manual allocations for ${productName}`);
      }
      if (seenBatchIds.has(bid)) {
        throw createInventoryHttpError(
          400,
          `Duplicate batchId "${bid}" in manual batch allocations for ${productName}`
        );
      }
      seenBatchIds.add(bid);

      if (!Number.isInteger(alloc.quantity) || alloc.quantity < 1 || alloc.quantity > MAX_QUANTITY) {
        throw createInventoryHttpError(
          400,
          `Invalid allocation quantity (${alloc.quantity}) for batch ${bid} on ${productName}`
        );
      }
      sumQty += alloc.quantity;
      objectIds.push(new mongoose.Types.ObjectId(bid));
    }

    if (sumQty !== physicalQuantity) {
      throw createInventoryHttpError(
        400,
        `Manual batch allocation sum (${sumQty}) must equal total returned units (${physicalQuantity}) for ${productName}`
      );
    }

    // Batch-fetch all requested batches inside transaction (Zero N+1)
    const foundBatches = await Batch.find({
      _id: { $in: objectIds },
      tenantId,
      productId
    })
      .session(session)
      .lean();

    const batchMap = new Map<string, any>(foundBatches.map((b: any) => [String(b._id), b]));

    for (const alloc of manualAllocations!) {
      const bid = String(alloc.batchId).trim();
      const batch = batchMap.get(bid);
      if (!batch) {
        throw createInventoryHttpError(
          400,
          `Batch ${bid} does not exist or does not belong to ${productName} in this tenant`
        );
      }
      if (!batch.isActive) {
        throw createInventoryHttpError(
          400,
          `Batch ${batch.batchNo || bid} is inactive and cannot be used for purchase return`
        );
      }
      if (originBatchId && bid !== String(originBatchId)) {
        isBatchSubstituted = true;
      }
      plan.push({ batch, quantity: alloc.quantity });
    }

    if (isBatchSubstituted) {
      if (!canSubstituteBatches) {
        throw createInventoryHttpError(
          403,
          'Returning stock from an alternate batch requires Admin or batches.edit permission.'
        );
      }
      if (trimmedSubReason.length < 3 || trimmedSubReason.length > 300) {
        throw createInventoryHttpError(
          400,
          'A substitutionReason (3–300 characters) is required when deducting stock from an alternate batch.'
        );
      }
    }

    resolvedMode = 'MANUAL';
  } else if (originBatchId) {
    // Strict Origin-Batch Traceability: never silently fall back to unrelated FEFO lots
    if (allocationMode === 'FEFO_UNBATCHED_ORIGIN') {
      throw createInventoryHttpError(
        400,
        `Cannot use FEFO_UNBATCHED_ORIGIN for ${productName} because the original purchase batch is identifiable. Use ORIGINAL_BATCH or authorized MANUAL allocation.`
      );
    }

    const originBatch = await Batch.findOne({
      _id: originBatchId,
      tenantId,
      productId,
      isActive: true
    })
      .session(session)
      .lean();

    if (!originBatch) {
      throw createInventoryHttpError(
        400,
        `Original batch (${originBatchNo || String(originBatchId)}) for ${productName} is no longer active. Submit an explicit authorized manual batch allocation with a substitution reason.`
      );
    }

    const avail = Number(originBatch.remainingQty) || 0;
    if (avail < physicalQuantity) {
      throw createInventoryHttpError(
        400,
        `Original batch ${originBatch.batchNo} for ${productName} has only ${avail} unit(s) available (requested ${physicalQuantity}). Submit an explicit authorized manual batch allocation with a substitution reason to return from alternate batch(es).`
      );
    }

    resolvedMode = 'ORIGINAL_BATCH';
    plan = [{ batch: originBatch, quantity: physicalQuantity }];
  } else {
    // Purchase completed in FREE mode before FREE_TO_BATCH migration (no originBatchId recorded)
    const activeBatches = await Batch.find({
      tenantId,
      productId,
      isActive: true,
      remainingQty: { $gt: 0 }
    })
      .sort({ expiryDate: 1, createdAt: 1, _id: 1 })
      .session(session)
      .lean();

    const totalAvail = activeBatches.reduce((sum: number, b: any) => sum + (Number(b.remainingQty) || 0), 0);
    if (totalAvail < physicalQuantity) {
      throw createInventoryHttpError(
        400,
        `Insufficient batch stock for ${productName}. Available: ${totalAvail}, Requested: ${physicalQuantity}`
      );
    }

    if (activeBatches.length > 1 && allocationMode !== 'FEFO_UNBATCHED_ORIGIN') {
      throw createInventoryHttpError(
        400,
        `Multiple active batches exist for migrated product ${productName}. Provide explicit batchAllocations or confirm allocationMode "FEFO_UNBATCHED_ORIGIN".`
      );
    }

    let remaining = physicalQuantity;
    for (const batch of activeBatches) {
      if (remaining <= 0) break;
      const take = Math.min(Number(batch.remainingQty) || 0, remaining);
      if (take > 0) {
        plan.push({ batch, quantity: take });
        remaining -= take;
      }
    }

    resolvedMode = 'FEFO_UNBATCHED_ORIGIN';
  }

  // Execute atomic conditional decrement for EVERY planned slice
  // Paid-unit valuation matches PURCHASE StockMovement semantics (free units valued at ₹0)
  const ratePaise = toPaiseBigInt(purchaseRate);
  let remainingPaidUnitsForValuation = paidQuantity !== undefined ? Math.max(0, paidQuantity) : physicalQuantity;
  const stockDeductions: IStockDeductionSlice[] = [];

  for (const slice of plan) {
    const updatedBatch = await Batch.findOneAndUpdate(
      {
        _id: slice.batch._id,
        tenantId,
        productId,
        isActive: true,
        remainingQty: { $gte: slice.quantity }
      },
      { $inc: { remainingQty: -slice.quantity } },
      { new: true, session }
    );

    if (!updatedBatch) {
      throw createInventoryHttpError(
        400,
        `Insufficient stock in batch ${slice.batch.batchNo || String(slice.batch._id)} for ${productName}. Transaction aborted.`
      );
    }

    const isSliceSubstituted = Boolean(originBatchId && String(updatedBatch._id) !== String(originBatchId));
    const slicePaidUnits = Math.min(slice.quantity, remainingPaidUnitsForValuation);
    remainingPaidUnitsForValuation -= slicePaidUnits;
    const sliceValue = fromPaiseBigInt(ratePaise * BigInt(slicePaidUnits));

    let movementId: mongoose.Types.ObjectId;
    if (pendingStockMovements) {
      movementId = new mongoose.Types.ObjectId();
      pendingStockMovements.push({
        _id: movementId,
        tenantId,
        productId,
        batchId: updatedBatch._id as mongoose.Types.ObjectId,
        type: 'PURCHASE_RETURN',
        quantity: slice.quantity,
        rate: purchaseRate,
        totalValue: sliceValue,
        referenceType: 'DebitNote',
        referenceId: debitNoteNumber,
        debitNoteId,
        substitutionReason: isSliceSubstituted ? trimmedSubReason : null,
        createdBy
      });
    } else {
      const movement = await recordStockMovement(
        {
          tenantId,
          productId,
          batchId: updatedBatch._id as mongoose.Types.ObjectId,
          type: 'PURCHASE_RETURN',
          quantity: slice.quantity,
          rate: purchaseRate,
          totalValue: sliceValue,
          referenceType: 'DebitNote',
          referenceId: debitNoteNumber,
          debitNoteId,
          substitutionReason: isSliceSubstituted ? trimmedSubReason : null,
          createdBy
        },
        session
      );
      movementId = movement._id as mongoose.Types.ObjectId;
    }

    stockDeductions.push({
      representationAtDeduction: 'BATCH',
      batchId: updatedBatch._id as mongoose.Types.ObjectId,
      batchNo: updatedBatch.batchNo ?? null,
      expiryDate: updatedBatch.expiryDate ?? null,
      rate: Number(updatedBatch.rate) || 0,
      mrp: Number(updatedBatch.mrp) || 0,
      gstPercent: Number(updatedBatch.gstPercent) || 0,
      quantity: slice.quantity,
      stockMovementId: movementId
    });
  }

  // BATCH mode authoritative contract: bump stockVersion & push capped stockHistory ONLY (never mutate Product.currentStockQty)
  const historyEntry = {
    type: 'purchase_return',
    changeQty: -physicalQuantity,
    reference: `Purchase Return: ${debitNoteNumber}${isBatchSubstituted ? ` [Substituted: ${trimmedSubReason}]` : ''}`,
    timestamp: new Date(),
    adjustedBy: createdBy
  };

  if (pendingProductOps) {
    pendingProductOps.push({
      updateOne: {
        filter: { _id: productId, tenantId },
        update: {
          $inc: { stockVersion: 1 },
          $push: { stockHistory: { $each: [historyEntry], $slice: -200 } }
        }
      },
      _isBatchSubstituted: isBatchSubstituted,
      _subReason: trimmedSubReason
    });
  } else {
    await Product.updateOne(
      { _id: productId, tenantId },
      {
        $inc: { stockVersion: 1 },
        $push: { stockHistory: { $each: [historyEntry], $slice: -200 } }
      },
      { session }
    );
  }

  return {
    allocationMode: resolvedMode,
    isBatchSubstituted,
    ...(isBatchSubstituted ? { substitutionReason: trimmedSubReason } : {}),
    stockDeductions
  };
};

export interface RestorePurchaseReturnAllocationsParams {
  tenantId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  productName: string;
  stockDeductions: IStockDeductionSlice[];
  paidQuantity?: number;
  purchaseRate: number;
  debitNoteId: mongoose.Types.ObjectId;
  debitNoteNumber: string;
  enableBatchTracking: boolean;
  actionBy: { user: mongoose.Types.ObjectId; userModel: 'Admin' | 'Employee' };
  session: ClientSession;
}

/**
 * Independently restores every stockDeduction slice during Debit Note cancellation.
 *
 * Enforces v2.3 Contract #5 & Safeguard C:
 * - Resolves the product's CURRENT live representation (FREE vs BATCH) inside the transaction.
 * - In FREE mode: restores strictly to Product.currentStockQty; NEVER resurrects deactivated batches.
 * - In BATCH mode:
 *     1. ORIGINAL_BATCH: exact batchId if still active.
 *     2. MATCHING_ACTIVE_BATCH: exact (tenantId, productId, normalizedBatchNo, exact expiryDate, isActive: true)
 *        sorted deterministically by { createdAt: 1, _id: 1 } — NEVER merges into a different-expiry batch.
 *     3. NEW_RESTORATION_BATCH: creates a fresh active Batch retaining exact original snapshots
 *        (batchNo, expiryDate, rate, mrp, gstPercent).
 * - Writes exactly ONE PURCHASE_RETURN_REVERSAL StockMovement per original deduction slice linked 1:1 via sourceMovementId.
 */
export const restorePurchaseReturnAllocations = async (
  params: RestorePurchaseReturnAllocationsParams
): Promise<IStockRestorationSlice[]> => {
  const {
    tenantId,
    productId,
    productName,
    stockDeductions,
    paidQuantity,
    purchaseRate,
    debitNoteId,
    debitNoteNumber,
    enableBatchTracking,
    actionBy,
    session
  } = params;

  if (!Array.isArray(stockDeductions) || stockDeductions.length === 0) {
    throw createInventoryHttpError(409, `Cannot restore stock for ${productName}: missing stockDeductions audit trail`);
  }

  const liveRep = await resolveLiveInventoryRepresentationInSession(
    tenantId,
    productId,
    enableBatchTracking,
    session
  );

  const ratePaise = toPaiseBigInt(purchaseRate);
  const totalDeductedUnits = stockDeductions.reduce((s, sl) => s + (Number(sl.quantity) || 0), 0);
  let remainingPaidForValuation = paidQuantity !== undefined ? Math.max(0, paidQuantity) : totalDeductedUnits;
  const now = new Date();
  const restorations: IStockRestorationSlice[] = [];
  let totalRestoredUnits = 0;

  if (liveRep === 'FREE') {
    const reversalDocs: any[] = [];
    for (const slice of stockDeductions) {
      totalRestoredUnits += slice.quantity;
      const slicePaid = Math.min(slice.quantity, remainingPaidForValuation);
      remainingPaidForValuation -= slicePaid;
      const sliceValue = fromPaiseBigInt(ratePaise * BigInt(slicePaid));
      const revId = new mongoose.Types.ObjectId();

      reversalDocs.push({
        _id: revId,
        tenantId,
        productId,
        batchId: null,
        type: 'PURCHASE_RETURN_REVERSAL',
        quantity: slice.quantity,
        rate: purchaseRate,
        totalValue: sliceValue,
        referenceType: 'DebitNote Cancellation',
        referenceId: debitNoteNumber,
        sourceMovementId: slice.stockMovementId,
        debitNoteId,
        createdBy: actionBy
      });

      restorations.push({
        representationAtRestoration: 'FREE',
        restoredBatchId: null,
        restoredBatchNo: null,
        quantity: slice.quantity,
        restoredAt: now,
        restorationStrategy: 'FREE_STOCK',
        sourceMovementId: slice.stockMovementId,
        reversalStockMovementId: revId
      });
    }

    if (reversalDocs.length > 0) {
      await StockMovement.insertMany(reversalDocs, { session });
    }

    const updatedProduct = await Product.findOneAndUpdate(
      { _id: productId, tenantId },
      {
        $inc: { currentStockQty: totalRestoredUnits, stockVersion: 1 },
        $push: {
          stockHistory: {
            $each: [{
              type: 'purchase_return_reversal',
              changeQty: totalRestoredUnits,
              reference: `Debit Note Cancelled: ${debitNoteNumber}`,
              timestamp: now,
              adjustedBy: actionBy
            }],
            $slice: -200
          }
        }
      },
      { new: true, session }
    );

    if (!updatedProduct) {
      throw createInventoryHttpError(404, `Product ${productName} not found during stock restoration`);
    }

    return restorations;
  }

  // BATCH mode restoration (one independent restoration per original deduction slice)
  for (const slice of stockDeductions) {
    totalRestoredUnits += slice.quantity;
    let restoredBatch: any = null;
    let strategy: 'ORIGINAL_BATCH' | 'MATCHING_ACTIVE_BATCH' | 'NEW_RESTORATION_BATCH' = 'ORIGINAL_BATCH';

    // Priority 1: ORIGINAL_BATCH (exact batchId & active)
    if (slice.batchId) {
      restoredBatch = await Batch.findOneAndUpdate(
        {
          _id: slice.batchId,
          tenantId,
          productId,
          isActive: true
        },
        { $inc: { remainingQty: slice.quantity } },
        { new: true, session }
      );
      if (restoredBatch) {
        strategy = 'ORIGINAL_BATCH';
      }
    }

    // Priority 2: MATCHING_ACTIVE_BATCH (exact normalized batchNo AND exact expiryDate, active)
    const normalizedNo = normalizeBatchNo(slice.batchNo);
    const exactExpiryFilter = slice.expiryDate ? new Date(slice.expiryDate) : null;

    if (!restoredBatch) {
      restoredBatch = await Batch.findOneAndUpdate(
        {
          tenantId,
          productId,
          batchNo: normalizedNo,
          expiryDate: exactExpiryFilter,
          isActive: true
        },
        { $inc: { remainingQty: slice.quantity } },
        {
          sort: { createdAt: 1, _id: 1 },
          new: true,
          session
        }
      );
      if (restoredBatch) {
        strategy = 'MATCHING_ACTIVE_BATCH';
      }
    }

    // Priority 3: NEW_RESTORATION_BATCH (preserve exact original batch snapshots)
    if (!restoredBatch) {
      const validGstSlabs = [0, 5, 12, 18, 28];
      const rawGst = Number(slice.gstPercent) || 0;
      const safeGst = validGstSlabs.includes(rawGst)
        ? rawGst
        : validGstSlabs.reduce((prev, curr) =>
            Math.abs(curr - rawGst) < Math.abs(prev - rawGst) ? curr : prev
          );
      const newBatch = new Batch({
        tenantId,
        productId,
        batchNo: normalizedNo,
        expiryDate: exactExpiryFilter,
        rate: Number(slice.rate) || 0,
        mrp: Number(slice.mrp) || 0,
        gstPercent: safeGst,
        initialQty: slice.quantity,
        remainingQty: slice.quantity,
        isActive: true,
        createdBy: actionBy
      });
      restoredBatch = await newBatch.save({ session });
      strategy = 'NEW_RESTORATION_BATCH';
    }

    const slicePaid = Math.min(slice.quantity, remainingPaidForValuation);
    remainingPaidForValuation -= slicePaid;
    const sliceValue = fromPaiseBigInt(ratePaise * BigInt(slicePaid));

    const reversalMovement = await recordStockMovement(
      {
        tenantId,
        productId,
        batchId: restoredBatch._id as mongoose.Types.ObjectId,
        type: 'PURCHASE_RETURN_REVERSAL',
        quantity: slice.quantity,
        rate: purchaseRate,
        totalValue: sliceValue,
        referenceType: 'DebitNote Cancellation',
        referenceId: debitNoteNumber,
        sourceMovementId: slice.stockMovementId,
        debitNoteId,
        createdBy: actionBy
      },
      session
    );

    restorations.push({
      representationAtRestoration: 'BATCH',
      restoredBatchId: restoredBatch._id as mongoose.Types.ObjectId,
      restoredBatchNo: restoredBatch.batchNo ?? null,
      quantity: slice.quantity,
      restoredAt: now,
      restorationStrategy: strategy,
      sourceMovementId: slice.stockMovementId,
      reversalStockMovementId: reversalMovement._id as mongoose.Types.ObjectId
    });
  }

  // BATCH mode authoritative contract: bump stockVersion & push capped stockHistory ONLY
  await Product.updateOne(
    { _id: productId, tenantId },
    {
      $inc: { stockVersion: 1 },
      $push: {
        stockHistory: {
          $each: [{
            type: 'purchase_return_reversal',
            changeQty: totalRestoredUnits,
            reference: `Debit Note Cancelled: ${debitNoteNumber}`,
            timestamp: now,
            adjustedBy: actionBy
          }],
          $slice: -200
        }
      }
    },
    { session }
  );

  return restorations;
};

// ============================================================================
// SALES RETURN (CREDIT NOTE) 4-QUADRANT RESTORATION & ATOMIC CANCEL RE-DEDUCTION
// ============================================================================

export interface SalesReturnBatchSliceInput {
  batchId?: mongoose.Types.ObjectId | string | null;
  batchNo?: string | null;
  expiryDate?: Date | string | null;
  rate?: number;
  mrp?: number;
  gstPercent?: number;
  quantity: number;
}

export interface SalesReturnRestorationSliceResult {
  representationAtRestoration: 'BATCH' | 'FREE';
  restoredBatchId: mongoose.Types.ObjectId | null;
  restoredBatchNo: string | null;
  expiryDate: Date | null;
  rate: number;
  mrp: number;
  gstPercent: number;
  quantity: number;
  restorationStrategy: 'ORIGINAL_BATCH' | 'MATCHING_ACTIVE_BATCH' | 'NEW_RESTORATION_BATCH' | 'FREE_STOCK';
  stockMovementId: mongoose.Types.ObjectId;
}

export interface RestoreSalesReturnAllocationsParams {
  tenantId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  productName: string;
  physicalQuantity: number;
  paidQuantity: number;
  unitRate: number;
  defaultMrp?: number;
  defaultGstPercent?: number;
  defaultBatchNo?: string | null;
  defaultExpiryDate?: Date | string | null;
  batchSlices: SalesReturnBatchSliceInput[];
  creditNoteId: mongoose.Types.ObjectId;
  creditNoteNumber: string;
  enableBatchTracking: boolean;
  actionBy: { user: mongoose.Types.ObjectId; userModel: 'Admin' | 'Employee' };
  session: ClientSession;
}

/**
 * 4-Quadrant migration-safe stock restoration for Sales Return Credit Notes.
 * - Resolves live inventory representation (FREE vs BATCH) strictly inside the transaction;
 *   rejects with 409 Conflict if product is currently MIGRATING.
 * - FREE mode: restores strictly to Product.currentStockQty (+ capped stockHistory $slice: -200);
 *   NEVER resurrects deactivated batches.
 * - BATCH mode: restores each slice via strict 3-tier priority (ORIGINAL_BATCH with isActive: true ->
 *   MATCHING_ACTIVE_BATCH with exact batchNo & exact expiryDate -> NEW_RESTORATION_BATCH retaining snapshots),
 *   bumps Product.stockVersion + capped stockHistory ONLY (never touches Product.currentStockQty).
 * - Writes 1 SALE_RETURN StockMovement per slice linked via creditNoteId.
 */
export const restoreSalesReturnAllocations = async (
  params: RestoreSalesReturnAllocationsParams
): Promise<SalesReturnRestorationSliceResult[]> => {
  const {
    tenantId,
    productId,
    productName,
    physicalQuantity,
    paidQuantity,
    unitRate,
    defaultMrp = 0,
    defaultGstPercent = 0,
    defaultBatchNo = null,
    defaultExpiryDate = null,
    batchSlices,
    creditNoteId,
    creditNoteNumber,
    enableBatchTracking,
    actionBy,
    session
  } = params;

  if (!Number.isInteger(physicalQuantity) || physicalQuantity < 1) {
    throw createInventoryHttpError(400, `Invalid physical return quantity for ${productName}`);
  }

  const liveRep = await resolveLiveInventoryRepresentationInSession(
    tenantId,
    productId,
    enableBatchTracking,
    session
  );

  const now = new Date();
  const ratePaise = toPaiseBigInt(unitRate);
  const results: SalesReturnRestorationSliceResult[] = [];

  if (liveRep === 'FREE') {
    const movId = new mongoose.Types.ObjectId();
    const totalVal = fromPaiseBigInt(ratePaise * BigInt(Math.max(0, paidQuantity)));

    await StockMovement.create(
      [{
        _id: movId,
        tenantId,
        productId,
        batchId: null,
        type: 'SALE_RETURN',
        quantity: physicalQuantity,
        rate: unitRate,
        totalValue: totalVal,
        referenceType: 'CreditNote',
        referenceId: creditNoteNumber,
        creditNoteId,
        createdBy: actionBy
      }],
      { session }
    );

    const updatedProduct = await Product.findOneAndUpdate(
      { _id: productId, tenantId },
      {
        $inc: { currentStockQty: physicalQuantity, stockVersion: 1 },
        $push: {
          stockHistory: {
            $each: [{
              type: 'sales_return',
              changeQty: physicalQuantity,
              reference: `Sales Return: ${creditNoteNumber}`,
              timestamp: now,
              adjustedBy: actionBy
            }],
            $slice: -200
          }
        }
      },
      { new: true, session }
    );

    if (!updatedProduct) {
      throw createInventoryHttpError(404, `Product ${productName} not found during sales return restoration`);
    }

    results.push({
      representationAtRestoration: 'FREE',
      restoredBatchId: null,
      restoredBatchNo: null,
      expiryDate: defaultExpiryDate ? new Date(defaultExpiryDate) : null,
      rate: unitRate,
      mrp: defaultMrp,
      gstPercent: defaultGstPercent,
      quantity: physicalQuantity,
      restorationStrategy: 'FREE_STOCK',
      stockMovementId: movId
    });
    return results;
  }

  // BATCH mode: ensure slices sum to exact physicalQuantity
  const effectiveSlices: SalesReturnBatchSliceInput[] =
    Array.isArray(batchSlices) && batchSlices.length > 0
      ? batchSlices
      : [{
          batchId: null,
          batchNo: defaultBatchNo,
          expiryDate: defaultExpiryDate,
          rate: unitRate,
          mrp: defaultMrp,
          gstPercent: defaultGstPercent,
          quantity: physicalQuantity
        }];

  let remainingPaidForValuation = Math.max(0, paidQuantity);
  const validGstSlabs = [0, 5, 12, 18, 28];

  for (const slice of effectiveSlices) {
    const qty = Number(slice.quantity) || 0;
    if (qty <= 0) continue;

    let restoredBatch: any = null;
    let strategy: 'ORIGINAL_BATCH' | 'MATCHING_ACTIVE_BATCH' | 'NEW_RESTORATION_BATCH' = 'ORIGINAL_BATCH';
    const sliceBatchObjectId =
      slice.batchId && mongoose.Types.ObjectId.isValid(String(slice.batchId))
        ? new mongoose.Types.ObjectId(String(slice.batchId))
        : null;
    const normalizedNo = normalizeBatchNo(slice.batchNo ?? defaultBatchNo);
    const rawExpiry = slice.expiryDate ?? defaultExpiryDate ?? null;
    const exactExpiryFilter = rawExpiry && !Number.isNaN(new Date(rawExpiry).getTime())
      ? new Date(rawExpiry)
      : null;

    // Priority 1: Exact ORIGINAL_BATCH (strictly isActive: true so deactivated batches are NEVER resurrected)
    if (sliceBatchObjectId) {
      restoredBatch = await Batch.findOneAndUpdate(
        { _id: sliceBatchObjectId, tenantId, productId, isActive: true },
        { $inc: { remainingQty: qty } },
        { new: true, session }
      );
      if (restoredBatch) {
        strategy = 'ORIGINAL_BATCH';
      }
    }

    // Priority 2: MATCHING_ACTIVE_BATCH (exact normalized batchNo AND exact expiryDate, active)
    if (!restoredBatch) {
      restoredBatch = await Batch.findOneAndUpdate(
        {
          tenantId,
          productId,
          batchNo: normalizedNo,
          expiryDate: exactExpiryFilter,
          isActive: true
        },
        { $inc: { remainingQty: qty } },
        { sort: { createdAt: 1, _id: 1 }, new: true, session }
      );
      if (restoredBatch) {
        strategy = 'MATCHING_ACTIVE_BATCH';
      }
    }

    // Priority 3: NEW_RESTORATION_BATCH preserving original snapshots
    if (!restoredBatch) {
      const rawGst = Number(slice.gstPercent ?? defaultGstPercent) || 0;
      const safeGst = validGstSlabs.includes(rawGst)
        ? rawGst
        : validGstSlabs.reduce((prev, curr) =>
            Math.abs(curr - rawGst) < Math.abs(prev - rawGst) ? curr : prev
          );
      const newBatch = new Batch({
        tenantId,
        productId,
        batchNo: normalizedNo,
        expiryDate: exactExpiryFilter,
        rate: Number(slice.rate ?? unitRate) || 0,
        mrp: Number(slice.mrp ?? defaultMrp) || 0,
        gstPercent: safeGst,
        initialQty: qty,
        remainingQty: qty,
        isActive: true,
        createdBy: actionBy
      });
      restoredBatch = await newBatch.save({ session });
      strategy = 'NEW_RESTORATION_BATCH';
    }

    const slicePaid = Math.min(qty, remainingPaidForValuation);
    remainingPaidForValuation -= slicePaid;
    const sliceValue = fromPaiseBigInt(ratePaise * BigInt(slicePaid));

    const mov = await recordStockMovement(
      {
        tenantId,
        productId,
        batchId: restoredBatch._id as mongoose.Types.ObjectId,
        type: 'SALE_RETURN',
        quantity: qty,
        rate: unitRate,
        totalValue: sliceValue,
        referenceType: 'CreditNote',
        referenceId: creditNoteNumber,
        creditNoteId,
        createdBy: actionBy
      },
      session
    );

    results.push({
      representationAtRestoration: 'BATCH',
      restoredBatchId: restoredBatch._id as mongoose.Types.ObjectId,
      restoredBatchNo: restoredBatch.batchNo ?? null,
      expiryDate: restoredBatch.expiryDate ?? exactExpiryFilter,
      rate: Number(restoredBatch.rate ?? slice.rate ?? unitRate) || 0,
      mrp: Number(restoredBatch.mrp ?? slice.mrp ?? defaultMrp) || 0,
      gstPercent: Number(restoredBatch.gstPercent ?? slice.gstPercent ?? defaultGstPercent) || 0,
      quantity: qty,
      restorationStrategy: strategy,
      stockMovementId: mov._id as mongoose.Types.ObjectId
    });
  }

  // BATCH mode authoritative contract: bump stockVersion & push capped stockHistory ONLY
  await Product.updateOne(
    { _id: productId, tenantId },
    {
      $inc: { stockVersion: 1 },
      $push: {
        stockHistory: {
          $each: [{
            type: 'sales_return',
            changeQty: physicalQuantity,
            reference: `Sales Return: ${creditNoteNumber}`,
            timestamp: now,
            adjustedBy: actionBy
          }],
          $slice: -200
        }
      }
    },
    { session }
  );

  return results;
};

export interface SalesReturnReDeductionResult {
  representationAtReDeduction: 'BATCH' | 'FREE';
  batchId: mongoose.Types.ObjectId | null;
  batchNo: string | null;
  quantity: number;
  reDeductedAt: Date;
  sourceMovementId: mongoose.Types.ObjectId;
  reversalStockMovementId: mongoose.Types.ObjectId;
}

export interface ReDeductSalesReturnOnCancelParams {
  tenantId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  productName: string;
  physicalQuantity: number;
  paidQuantity: number;
  unitRate: number;
  stockRestorations: Array<{
    restoredBatchId?: mongoose.Types.ObjectId | null;
    restoredBatchNo?: string | null;
    expiryDate?: Date | null;
    quantity: number;
    stockMovementId?: mongoose.Types.ObjectId | null;
  }>;
  creditNoteId: mongoose.Types.ObjectId;
  creditNoteNumber: string;
  enableBatchTracking: boolean;
  actionBy: { user: mongoose.Types.ObjectId; userModel: 'Admin' | 'Employee' };
  session: ClientSession;
}

/**
 * Re-deducts previously returned stock when a Credit Note is CANCELLED.
 * - Enforces live 4-quadrant representation inside the transaction (rejects 409 if MIGRATING).
 * - Fails atomically with 409 Conflict if returned stock has already been resold/consumed.
 * - Records 1:1 SALE_RETURN_REVERSAL StockMovement(s) with sourceMovementId & creditNoteId.
 */
export const reDeductSalesReturnOnCancel = async (
  params: ReDeductSalesReturnOnCancelParams
): Promise<SalesReturnReDeductionResult[]> => {
  const {
    tenantId,
    productId,
    productName,
    physicalQuantity,
    paidQuantity,
    unitRate,
    stockRestorations,
    creditNoteId,
    creditNoteNumber,
    enableBatchTracking,
    actionBy,
    session
  } = params;

  const liveRep = await resolveLiveInventoryRepresentationInSession(
    tenantId,
    productId,
    enableBatchTracking,
    session
  );

  const now = new Date();
  const ratePaise = toPaiseBigInt(unitRate);
  const slices = Array.isArray(stockRestorations) && stockRestorations.length > 0
    ? stockRestorations
    : [{ restoredBatchId: null, restoredBatchNo: null, expiryDate: null, quantity: physicalQuantity, stockMovementId: null }];

  let remainingPaidForValuation = Math.max(0, paidQuantity);
  const reDeductions: SalesReturnReDeductionResult[] = [];

  if (liveRep === 'FREE') {
    const updatedProduct = await Product.findOneAndUpdate(
      { _id: productId, tenantId, currentStockQty: { $gte: physicalQuantity } },
      {
        $inc: { currentStockQty: -physicalQuantity, stockVersion: 1 },
        $push: {
          stockHistory: {
            $each: [{
              type: 'sales_return_reversal',
              changeQty: -physicalQuantity,
              reference: `Credit Note Cancelled: ${creditNoteNumber}`,
              timestamp: now,
              adjustedBy: actionBy
            }],
            $slice: -200
          }
        }
      },
      { new: true, session }
    );

    if (!updatedProduct) {
      throw createInventoryHttpError(
        409,
        `Cannot cancel ${creditNoteNumber}: insufficient free stock for ${productName} (returned units may have already been resold).`
      );
    }

    for (const slice of slices) {
      const qty = Number(slice.quantity) || 0;
      if (qty <= 0) continue;
      const slicePaid = Math.min(qty, remainingPaidForValuation);
      remainingPaidForValuation -= slicePaid;
      const sliceValue = fromPaiseBigInt(ratePaise * BigInt(slicePaid));
      const revId = new mongoose.Types.ObjectId();

      await StockMovement.create(
        [{
          _id: revId,
          tenantId,
          productId,
          batchId: null,
          type: 'SALE_RETURN_REVERSAL',
          quantity: qty,
          rate: unitRate,
          totalValue: sliceValue,
          referenceType: 'CreditNote Cancellation',
          referenceId: creditNoteNumber,
          sourceMovementId: slice.stockMovementId || null,
          creditNoteId,
          createdBy: actionBy
        }],
        { session }
      );

      reDeductions.push({
        representationAtReDeduction: 'FREE',
        batchId: null,
        batchNo: null,
        quantity: qty,
        reDeductedAt: now,
        sourceMovementId: (slice.stockMovementId || revId) as mongoose.Types.ObjectId,
        reversalStockMovementId: revId
      });
    }

    return reDeductions;
  }

  // BATCH mode: conditionally re-deduct each restored slice
  for (const slice of slices) {
    const qty = Number(slice.quantity) || 0;
    if (qty <= 0) continue;

    let deductedBatch: any = null;

    // 1. Exact restored batch if active and has sufficient stock
    if (slice.restoredBatchId) {
      deductedBatch = await Batch.findOneAndUpdate(
        {
          _id: slice.restoredBatchId,
          tenantId,
          productId,
          isActive: true,
          remainingQty: { $gte: qty }
        },
        { $inc: { remainingQty: -qty } },
        { new: true, session }
      );
    }

    // 2. Same normalized batchNo + exact expiryDate active batch (covers FREE->BATCH migration round-trip)
    if (!deductedBatch && slice.restoredBatchNo) {
      const normalizedNo = normalizeBatchNo(slice.restoredBatchNo);
      const exactExpiryFilter = slice.expiryDate ? new Date(slice.expiryDate) : null;
      deductedBatch = await Batch.findOneAndUpdate(
        {
          tenantId,
          productId,
          batchNo: normalizedNo,
          expiryDate: exactExpiryFilter,
          isActive: true,
          remainingQty: { $gte: qty }
        },
        { $inc: { remainingQty: -qty } },
        { sort: { expiryDate: 1, createdAt: 1, _id: 1 }, new: true, session }
      );
    }

    // 3. Fallback for legacy/migrated FREE-origin CNs now in BATCH mode: FEFO active batches
    if (!deductedBatch && !slice.restoredBatchId) {
      const activeBatches = await Batch.find({
        tenantId,
        productId,
        isActive: true,
        remainingQty: { $gt: 0 }
      })
        .sort({ expiryDate: 1, createdAt: 1, _id: 1 })
        .session(session)
        .lean();

      let rem = qty;
      for (const b of activeBatches) {
        if (rem <= 0) break;
        const take = Math.min(rem, Number(b.remainingQty) || 0);
        if (take <= 0) continue;
        const updated = await Batch.findOneAndUpdate(
          { _id: b._id, tenantId, productId, isActive: true, remainingQty: { $gte: take } },
          { $inc: { remainingQty: -take } },
          { new: true, session }
        );
        if (!updated) continue;
        const slicePaid = Math.min(take, remainingPaidForValuation);
        remainingPaidForValuation -= slicePaid;
        const sliceValue = fromPaiseBigInt(ratePaise * BigInt(slicePaid));
        const revMov = await recordStockMovement(
          {
            tenantId,
            productId,
            batchId: updated._id as mongoose.Types.ObjectId,
            type: 'SALE_RETURN_REVERSAL',
            quantity: take,
            rate: unitRate,
            totalValue: sliceValue,
            referenceType: 'CreditNote Cancellation',
            referenceId: creditNoteNumber,
            sourceMovementId: slice.stockMovementId || null,
            creditNoteId,
            createdBy: actionBy
          },
          session
        );
        reDeductions.push({
          representationAtReDeduction: 'BATCH',
          batchId: updated._id as mongoose.Types.ObjectId,
          batchNo: updated.batchNo ?? null,
          quantity: take,
          reDeductedAt: now,
          sourceMovementId: (slice.stockMovementId || revMov._id) as mongoose.Types.ObjectId,
          reversalStockMovementId: revMov._id as mongoose.Types.ObjectId
        });
        rem -= take;
      }

      if (rem > 0) {
        throw createInventoryHttpError(
          409,
          `Cannot cancel ${creditNoteNumber}: insufficient batch stock for ${productName} (short by ${rem} unit(s)).`
        );
      }
      continue;
    }

    if (!deductedBatch) {
      throw createInventoryHttpError(
        409,
        `Cannot cancel ${creditNoteNumber}: insufficient stock in batch ${slice.restoredBatchNo || slice.restoredBatchId} for ${productName} (returned stock may have been resold).`
      );
    }

    const slicePaid = Math.min(qty, remainingPaidForValuation);
    remainingPaidForValuation -= slicePaid;
    const sliceValue = fromPaiseBigInt(ratePaise * BigInt(slicePaid));

    const revMov = await recordStockMovement(
      {
        tenantId,
        productId,
        batchId: deductedBatch._id as mongoose.Types.ObjectId,
        type: 'SALE_RETURN_REVERSAL',
        quantity: qty,
        rate: unitRate,
        totalValue: sliceValue,
        referenceType: 'CreditNote Cancellation',
        referenceId: creditNoteNumber,
        sourceMovementId: slice.stockMovementId || null,
        creditNoteId,
        createdBy: actionBy
      },
      session
    );

    reDeductions.push({
      representationAtReDeduction: 'BATCH',
      batchId: deductedBatch._id as mongoose.Types.ObjectId,
      batchNo: deductedBatch.batchNo ?? null,
      quantity: qty,
      reDeductedAt: now,
      sourceMovementId: (slice.stockMovementId || revMov._id) as mongoose.Types.ObjectId,
      reversalStockMovementId: revMov._id as mongoose.Types.ObjectId
    });
  }

  // BATCH mode authoritative contract: bump stockVersion & push capped stockHistory ONLY
  await Product.updateOne(
    { _id: productId, tenantId },
    {
      $inc: { stockVersion: 1 },
      $push: {
        stockHistory: {
          $each: [{
            type: 'sales_return_reversal',
            changeQty: -physicalQuantity,
            reference: `Credit Note Cancelled: ${creditNoteNumber}`,
            timestamp: now,
            adjustedBy: actionBy
          }],
          $slice: -200
        }
      }
    },
    { session }
  );

  return reDeductions;
};
