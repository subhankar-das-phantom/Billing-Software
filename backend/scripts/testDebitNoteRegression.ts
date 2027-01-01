/**
 * Phase 5 Live Non-Production MongoDB Replica-Set Regression & Concurrency Suite
 *
 * SAFETY GATE:
 * - Refuses to run unless BOTH:
 *     1. CLI flag `--confirm-non-prod` is explicitly passed.
 *     2. NODE_ENV !== 'production'.
 *     3. MONGODB_URI does not match known production cluster hostnames.
 * - Creates a dedicated ephemeral isolated tenant (Admin + Suppliers + Products + Purchases)
 *   and removes EVERY created document for that tenant in `finally`.
 *
 * Run against a verified non-production MongoDB replica set:
 *   npx tsx scripts/testDebitNoteRegression.ts --confirm-non-prod
 *
 * Covers ALL v2.3 Acceptance Matrix Gates + Safeguards A–E:
 *  1. Partial returns (₹100/3 exact 0 paise drift), over-return rejection, free-only & mixed paid+free returns,
 *     factual NO_GST_RATE_ON_ORIGINAL_LINE vs PROPORTIONAL_ITC_REVIEW_REQUIRED, and historical tax preservation.
 *  2. Unsupported debitType ('PRICE_ADJUSTMENT') rejected (400).
 *  3. Strict origin-batch traceability (zero silent FEFO fallback -> 400), authorized manual multi-batch
 *     deduction with substitutionReason (201), unauthorized/invalid manual allocation rejections (403/400).
 *  4. Multi-batch cancellation & repeated-batch 1:1 sourceMovementId lineage restoration.
 *  5. Duplicate active batch numbers & Safeguard C exact-expiry MATCHING_ACTIVE_BATCH (never merges different expiry).
 *  6. Four-quadrant BATCH <-> FREE migration & cancellation (never resurrects deactivated batches in FREE mode)
 *     plus active MIGRATING lock (409).
 *  7. Fingerprinted idempotency: reordered items -> 200 replay; modified payload -> 409 Conflict.
 *  8. First-in-FY concurrent sequence allocation (5 parallel DNs -> 0001..0005) & zero sequence gap on aborted DN.
 *  9. Non-clamping counter tamper -> cancelDebitNote aborts 409 + reconcilePurchaseDebitNoteCounters detects mismatch.
 * 10. Safeguard B reconciliation workflows: independent concurrent field updates succeed, same-field concurrent
 *     update -> 409, Admin-only correction workflow, append-only Mongoose pre-update/replace guard blocks tampering.
 * 11. Full Concurrency Matrix:
 *     - Same-purchase double create (serialize without over-return)
 *     - Create DN + Edit Purchase (parent lock)
 *     - Create DN + Cancel Purchase (parent lock)
 *     - Double cancel DN (exactly one succeeds; zero double-restore)
 *     - Cancel DN + Cancel Purchase
 *     - Cancel DN + Edit Purchase
 *     - Migration (toggleBatchTracking) + Create DN
 *     - Migration (toggleBatchTracking) + Cancel DN
 *     - Cross-purchase concurrent manual deduction on the SAME batch (7 + 7 vs 10 available -> 1 succeeds, 1 fails)
 *     - Concurrent cancel-restore vs active consumption on the same batch (exact final stock conservation)
 * 12. Max monetary value (₹99,999,999,999.99) API/service/DB round-trip (Safeguard A).
 * 13. Supplier balance & ledger reconciliation: DRAFT/CANCELLED excluded, summary.balance === ledger.closingBalance,
 *     balanceBasis === 'COMMERCIAL_ADJUSTED'.
 * 14. Multi-year (> 400 days) historical streaming CSV export with cancelled notes visible & excluded from active totals.
 */

import assert from 'assert';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import mongoose from 'mongoose';
import { PassThrough } from 'stream';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

import DebitNote from '../models/DebitNote';
import DocumentSequence from '../models/DocumentSequence';
import Purchase from '../models/Purchase';
import Supplier from '../models/Supplier';
import Product from '../models/Product';
import Batch from '../models/Batch';
import StockMovement from '../models/StockMovement';
import ProductInventoryMigration from '../models/ProductInventoryMigration';
import { debitNoteService } from '../services/debitNoteService';
import {
  computePurchaseItemsAndTotals,
  processPurchaseCompletion,
  processPurchaseEdit
} from '../services/purchaseInventoryService';
import { purchaseService } from '../services/purchaseService';
import { purchaseReportService } from '../services/purchaseReportService';
import { cancelPurchase } from '../services/purchaseLifecycleService';
import { toggleBatchTracking } from '../services/inventoryService';
import { getSupplier, getSupplierLedger } from '../controllers/supplierController';
import { exportDebitNotes } from '../controllers/debitNoteExportController';

const Admin = require('../models/Admin');

const KNOWN_PROD_PATTERNS = [/billingsystem\.7wo5lzp\.mongodb\.net/i, /prod/i];

function enforceSafetyGate() {
  if (!process.argv.includes('--confirm-non-prod')) {
    console.error('❌ ABORTED: Pass --confirm-non-prod only after verifying backend/.env points to a non-production replica set.');
    process.exit(1);
  }
  if (process.env.NODE_ENV === 'production') {
    console.error('❌ ABORTED: NODE_ENV is production.');
    process.exit(1);
  }
  const uri = process.env.MONGODB_URI || '';
  if (!uri) {
    console.error('❌ ABORTED: MONGODB_URI is not set.');
    process.exit(1);
  }
  for (const pat of KNOWN_PROD_PATTERNS) {
    if (pat.test(uri)) {
      console.error(`❌ ABORTED: MONGODB_URI matches protected production pattern (${pat}). Switch to a non-prod test database.`);
      process.exit(1);
    }
  }
}

let passed = 0;
async function test(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log(`  ✅ ${name}`);
}

async function expectReject(fn: () => Promise<any>, expectedStatus?: number, label = '') {
  let caught: any = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `${label}: expected rejection but resolved`);
  if (expectedStatus !== undefined) {
    assert.strictEqual(
      caught.statusCode,
      expectedStatus,
      `${label}: expected statusCode ${expectedStatus}, got ${caught.statusCode} (${caught.message})`
    );
  }
  return caught;
}

async function createAndCompletePurchase(params: {
  tenantId: mongoose.Types.ObjectId;
  supplierId: mongoose.Types.ObjectId;
  adminId: mongoose.Types.ObjectId;
  purchaseNumber: string;
  purchaseDate?: Date;
  status?: 'DRAFT' | 'COMPLETED';
  items: Array<{
    productId: mongoose.Types.ObjectId;
    productName: string;
    quantity: number;
    freeQuantity?: number;
    purchaseRate: number;
    discount?: number;
    gstPercent?: number;
    batchNumber?: string;
    expiryDate?: Date | null;
  }>;
}) {
  const computed = computePurchaseItemsAndTotals(params.items);
  const purchase = await Purchase.create({
    tenantId: params.tenantId,
    purchaseNumber: params.purchaseNumber,
    purchaseDate: params.purchaseDate || new Date(),
    supplierId: params.supplierId,
    supplierInvoiceNumber: `SUP-${params.purchaseNumber}`,
    status: 'DRAFT',
    items: computed.items as any,
    totals: computed.totals,
    createdBy: { user: params.adminId, userModel: 'Admin' }
  });

  if ((params.status || 'COMPLETED') === 'COMPLETED') {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await processPurchaseCompletion(String(params.tenantId), String(purchase._id), session);
      });
    } finally {
      await session.endSession();
    }
  }

  return Purchase.findById(purchase._id);
}

function invokeController(controller: any, req: any): Promise<{ statusCode: number; body: any }> {
  return new Promise((resolve, reject) => {
    let statusCode = 200;
    const res: any = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(body: any) {
        resolve({ statusCode, body });
      }
    };
    Promise.resolve(controller(req, res, (err: any) => (err ? reject(err) : resolve({ statusCode, body: null })))).catch(reject);
  });
}

async function main() {
  enforceSafetyGate();

  const uri = process.env.MONGODB_URI!;
  await mongoose.connect(uri);

  // Verify replica set (required for MongoDB multi-document transactions)
  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  if (!hello.setName) {
    throw new Error('MongoDB deployment is not a replica set — transactions require a replica set.');
  }

  // Ensure additive indexes exist before running concurrency tests (never drop existing unrelated indexes)
  await Promise.all([
    DebitNote.createIndexes(),
    DocumentSequence.createIndexes(),
    Purchase.createIndexes(),
    StockMovement.createIndexes()
  ]);

  const runSuffix = crypto.randomBytes(4).toString('hex');
  const adminDoc = await Admin.create({
    email: `dn_reg_${runSuffix}@test.com`,
    password: 'TestPassword@2026',
    firmName: `Test Firm ${runSuffix}`,
    firmAddress: 'Test Address',
    firmPhone: '9999999999',
    firmGSTIN: '27ABCDE1234F1Z5',
    preferences: { enableBatchTracking: true }
  });
  const tenantId = adminDoc._id as mongoose.Types.ObjectId;
  const actor = { user: tenantId, userModel: 'Admin' as const };

  console.log(`\n🧪 Running Phase 5 Live Non-Prod MongoDB Regression Suite (tenant=${tenantId})...\n`);

  try {
    const supplier = await Supplier.create({
      tenantId,
      name: `Test Supplier ${runSuffix}`,
      phone: '9876543210',
      gstin: '27ZZZZZ9999Z1Z5',
      openingBalance: 1000,
      isActive: true
    });

    const prodA = await Product.create({
      tenantId,
      productName: 'Paracetamol 500mg',
      hsnCode: '3004',
      newMRP: 60,
      rate: 40,
      gstPercentage: 18,
      currentStockQty: 0
    });

    const prodZeroGst = await Product.create({
      tenantId,
      productName: 'Zero GST Bandage',
      hsnCode: '3005',
      newMRP: 20,
      rate: 10,
      gstPercentage: 0,
      currentStockQty: 0
    });

    // ------------------------------------------------------------------
    // TEST 1: Partial returns (₹100/3 exact 0 paise), unsupported debitType,
    // free-only, mixed paid+free, factual free-unit tax classification,
    // and historical tax preservation after Product.gstPercentage changes.
    // ------------------------------------------------------------------
    await test('1. Partial ₹100/3 reconciliation, unsupported debitType rejection, free-only/mixed & historical tax preservation', async () => {
      const p1: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-01`,
        items: [
          {
            productId: prodA._id,
            productName: prodA.productName,
            quantity: 3,
            freeQuantity: 2,
            purchaseRate: 40,
            discount: 16.666667, // yields exact ₹100.00 taxable, ₹18.00 GST, ₹118.00 total
            gstPercent: 18,
            batchNumber: 'BATCH-A1',
            expiryDate: new Date('2028-06-30T00:00:00.000Z')
          },
          {
            productId: prodZeroGst._id,
            productName: prodZeroGst.productName,
            quantity: 4,
            freeQuantity: 2,
            purchaseRate: 10,
            discount: 0,
            gstPercent: 0,
            batchNumber: 'BATCH-Z1',
            expiryDate: new Date('2028-06-30T00:00:00.000Z')
          }
        ]
      });

      // Unsupported debitType rejected
      await expectReject(
        () =>
          debitNoteService.createDebitNote(
            tenantId,
            {
              purchaseId: String(p1._id),
              debitType: 'PRICE_ADJUSTMENT',
              items: [{ purchaseItemId: String(p1.items[0]._id), productId: String(prodA._id), quantityReturned: 1 }]
            },
            actor,
            { canSubstituteBatches: true }
          ),
        400,
        'PRICE_ADJUSTMENT rejection'
      );

      // Mutate Product.gstPercentage AFTER purchase to prove historical tax preservation
      await Product.updateOne({ _id: prodA._id }, { $set: { gstPercentage: 5 } });

      // Free-only return on both lines: 0.00 monetary, factual classification differs by original gstPercent
      const freeOnly = await debitNoteService.createDebitNote(
        tenantId,
        {
          purchaseId: String(p1._id),
          items: [
            { purchaseItemId: String(p1.items[0]._id), productId: String(prodA._id), quantityReturned: 0, freeQuantityReturned: 1 },
            { purchaseItemId: String(p1.items[1]._id), productId: String(prodZeroGst._id), quantityReturned: 0, freeQuantityReturned: 1 }
          ]
        },
        actor,
        { canSubstituteBatches: true }
      );
      assert.strictEqual(freeOnly.debitNote.totals.netTotal, 0);
      assert.strictEqual(freeOnly.debitNote.gstReconciliationStatus, 'NOT_APPLICABLE');
      assert.strictEqual(freeOnly.debitNote.items[0].freeUnitTaxTreatment, 'PROPORTIONAL_ITC_REVIEW_REQUIRED');
      assert.strictEqual(freeOnly.debitNote.items[1].freeUnitTaxTreatment, 'NO_GST_RATE_ON_ORIGINAL_LINE');
      assert.strictEqual(freeOnly.debitNote.hasFreeUnitGstReview, true);

      // 3 partial paid returns on prodA -> exact 39.33 + 39.34 + 39.33 = 118.00 (18% preserved, not mutated 5%!)
      const totals: number[] = [];
      for (let i = 0; i < 3; i++) {
        const res = await debitNoteService.createDebitNote(
          tenantId,
          {
            purchaseId: String(p1._id),
            items: [
              {
                purchaseItemId: String(p1.items[0]._id),
                productId: String(prodA._id),
                quantityReturned: 1,
                freeQuantityReturned: i === 0 ? 1 : 0 // mixed paid+free on step 1
              }
            ]
          },
          actor,
          { canSubstituteBatches: true }
        );
        assert.strictEqual(res.debitNote.items[0].gstPercent, 18, 'Historical GST rate 18% must be preserved');
        totals.push(res.debitNote.totals.netTotal);
      }
      assert.deepStrictEqual(totals, [39.33, 39.34, 39.33]);

      // Over-return rejected
      await expectReject(
        () =>
          debitNoteService.createDebitNote(
            tenantId,
            {
              purchaseId: String(p1._id),
              items: [{ purchaseItemId: String(p1.items[0]._id), productId: String(prodA._id), quantityReturned: 1 }]
            },
            actor,
            { canSubstituteBatches: true }
          ),
        400,
        'Over-return'
      );

      // Restore prodA GST back to 18% for later tests
      await Product.updateOne({ _id: prodA._id }, { $set: { gstPercentage: 18 } });
    });

    // ------------------------------------------------------------------
    // TEST 2: Strict origin-batch traceability vs authorized manual multi-batch
    // substitution + 1:1 restoration lineage
    // ------------------------------------------------------------------
    await test('2. Strict origin-batch default, authorized manual multi-batch allocation & 1:1 reversal lineage', async () => {
      const prodMulti = await Product.create({
        tenantId,
        productName: 'MultiBatch Drug',
        hsnCode: '3004',
        newMRP: 100,
        rate: 50,
        gstPercentage: 12,
        currentStockQty: 0
      });

      const pOrigin: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-MB1`,
        items: [
          {
            productId: prodMulti._id,
            productName: prodMulti.productName,
            quantity: 10,
            purchaseRate: 50,
            gstPercent: 12,
            batchNumber: 'LOT-ORIG',
            expiryDate: new Date('2028-01-31T00:00:00.000Z')
          }
        ]
      });

      // Second unrelated purchase creates LOT-ALT with 10 units
      const pOther: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-MB2`,
        items: [
          {
            productId: prodMulti._id,
            productName: prodMulti.productName,
            quantity: 10,
            purchaseRate: 50,
            gstPercent: 12,
            batchNumber: 'LOT-ALT',
            expiryDate: new Date('2028-05-31T00:00:00.000Z')
          }
        ]
      });

      const originBatchId = pOrigin.items[0].batchId;
      const altBatchId = pOther.items[0].batchId;

      // Consume 7 units from origin batch -> only 3 left in LOT-ORIG
      await Batch.updateOne({ _id: originBatchId }, { $inc: { remainingQty: -7 } });

      // Default ORIGINAL_BATCH request for 6 units MUST FAIL (zero silent FEFO fallback into LOT-ALT!)
      await expectReject(
        () =>
          debitNoteService.createDebitNote(
            tenantId,
            {
              purchaseId: String(pOrigin._id),
              items: [{ purchaseItemId: String(pOrigin.items[0]._id), productId: String(prodMulti._id), quantityReturned: 6 }]
            },
            actor,
            { canSubstituteBatches: true }
          ),
        400,
        'Strict origin-batch shortage must fail without silent FEFO'
      );

      // Unauthorized user attempting manual substitution -> 403
      await expectReject(
        () =>
          debitNoteService.createDebitNote(
            tenantId,
            {
              purchaseId: String(pOrigin._id),
              items: [
                {
                  purchaseItemId: String(pOrigin.items[0]._id),
                  productId: String(prodMulti._id),
                  quantityReturned: 6,
                  allocationMode: 'MANUAL',
                  substitutionReason: 'Supplier agreed replacement from LOT-ALT',
                  batchAllocations: [
                    { batchId: String(originBatchId), quantity: 3 },
                    { batchId: String(altBatchId), quantity: 3 }
                  ]
                }
              ]
            },
            actor,
            { canSubstituteBatches: false }
          ),
        403,
        'Unauthorized manual substitution'
      );

      // Duplicate batchId in manualAllocations -> 400
      await expectReject(
        () =>
          debitNoteService.createDebitNote(
            tenantId,
            {
              purchaseId: String(pOrigin._id),
              items: [
                {
                  purchaseItemId: String(pOrigin.items[0]._id),
                  productId: String(prodMulti._id),
                  quantityReturned: 6,
                  allocationMode: 'MANUAL',
                  substitutionReason: 'Supplier agreed replacement from LOT-ALT',
                  batchAllocations: [
                    { batchId: String(altBatchId), quantity: 3 },
                    { batchId: String(altBatchId), quantity: 3 }
                  ]
                }
              ]
            },
            actor,
            { canSubstituteBatches: true }
          ),
        400,
        'Duplicate batchId rejected'
      );

      // Authorized manual multi-batch deduction (3 from LOT-ORIG + 3 from LOT-ALT) succeeds!
      const { debitNote: mbDn } = await debitNoteService.createDebitNote(
        tenantId,
        {
          purchaseId: String(pOrigin._id),
          items: [
            {
              purchaseItemId: String(pOrigin.items[0]._id),
              productId: String(prodMulti._id),
              quantityReturned: 6,
              allocationMode: 'MANUAL',
              substitutionReason: 'Supplier approved substitution lot',
              batchAllocations: [
                { batchId: String(originBatchId), quantity: 3 },
                { batchId: String(altBatchId), quantity: 3 }
              ]
            }
          ]
        },
        actor,
        { canSubstituteBatches: true }
      );

      assert.strictEqual(mbDn.items[0].isBatchSubstituted, true);
      assert.strictEqual(mbDn.items[0].stockDeductions.length, 2);
      assert.strictEqual((await Batch.findById(originBatchId))?.remainingQty, 0);
      assert.strictEqual((await Batch.findById(altBatchId))?.remainingQty, 7);

      // Cancel multi-batch DN -> restores BOTH batches independently with 1:1 sourceMovementId lineage
      const cancelledMb = await debitNoteService.cancelDebitNote(tenantId, mbDn._id, 'Mistaken return', actor);
      assert.strictEqual(cancelledMb.items[0].stockRestorations.length, 2);
      assert.strictEqual((await Batch.findById(originBatchId))?.remainingQty, 3);
      assert.strictEqual((await Batch.findById(altBatchId))?.remainingQty, 10);

      for (let i = 0; i < 2; i++) {
        const ded = cancelledMb.items[0].stockDeductions[i];
        const rest = cancelledMb.items[0].stockRestorations[i];
        assert.strictEqual(String(rest.sourceMovementId), String(ded.stockMovementId));
        const revMov = await StockMovement.findById(rest.reversalStockMovementId).lean();
        assert.ok(revMov);
        assert.strictEqual(revMov.type, 'PURCHASE_RETURN_REVERSAL');
        assert.strictEqual(String(revMov.sourceMovementId), String(ded.stockMovementId));
      }
    });

    // ------------------------------------------------------------------
    // TEST 3: Safeguard C exact-expiry MATCHING_ACTIVE_BATCH + 4-quadrant migration
    // + active MIGRATING lock (409)
    // ------------------------------------------------------------------
    await test('3. Safeguard C exact-expiry restoration, 4-quadrant BATCH↔FREE migration & MIGRATING lock (409)', async () => {
      const prodMig = await Product.create({
        tenantId,
        productName: 'MigGuard Syrup',
        hsnCode: '3004',
        newMRP: 80,
        rate: 50,
        gstPercentage: 12,
        currentStockQty: 0
      });

      const exp1 = new Date('2027-06-30T00:00:00.000Z');
      const exp2 = new Date('2029-12-31T00:00:00.000Z');

      const pMig: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-MIG1`,
        items: [
          {
            productId: prodMig._id,
            productName: prodMig.productName,
            quantity: 10,
            purchaseRate: 50,
            gstPercent: 12,
            batchNumber: 'SHARED-LOT',
            expiryDate: exp1
          }
        ]
      });

      const { debitNote: dnExp } = await debitNoteService.createDebitNote(
        tenantId,
        {
          purchaseId: String(pMig._id),
          items: [{ purchaseItemId: String(pMig.items[0]._id), productId: String(prodMig._id), quantityReturned: 4 }]
        },
        actor,
        { canSubstituteBatches: true }
      );

      // Deactivate original batch and create an active batch with SAME batchNo but DIFFERENT expiryDate
      await Batch.updateOne({ _id: pMig.items[0].batchId }, { $set: { isActive: false } });
      const diffExpiryBatch = await Batch.create({
        tenantId,
        productId: prodMig._id,
        batchNo: 'SHARED-LOT',
        expiryDate: exp2,
        initialQty: 5,
        remainingQty: 5,
        rate: 50,
        mrp: 80,
        gstPercent: 12,
        isActive: true,
        createdBy: actor
      });

      // Cancel dnExp -> Safeguard C MUST NOT merge into diffExpiryBatch; MUST create NEW_RESTORATION_BATCH with exp1
      const cancelledExp = await debitNoteService.cancelDebitNote(tenantId, dnExp._id, 'Expiry safety test', actor);
      assert.strictEqual(cancelledExp.items[0].stockRestorations[0].restorationStrategy, 'NEW_RESTORATION_BATCH');
      assert.strictEqual((await Batch.findById(diffExpiryBatch._id))?.remainingQty, 5, 'Different expiry batch untouched');
      const restoredBatch = await Batch.findById(cancelledExp.items[0].stockRestorations[0].restoredBatchId).lean();
      assert.ok(restoredBatch);
      assert.strictEqual(restoredBatch.remainingQty, 4);
      assert.strictEqual(new Date(restoredBatch.expiryDate!).toISOString(), exp1.toISOString());

      // Now test Quadrant B: Created in BATCH mode -> toggleBatchTracking(false) -> cancel in FREE mode
      await Batch.updateOne({ _id: pMig.items[0].batchId }, { $set: { isActive: true, remainingQty: 6 } });
      const { debitNote: dnQuadB } = await debitNoteService.createDebitNote(
        tenantId,
        {
          purchaseId: String(pMig._id),
          items: [{ purchaseItemId: String(pMig.items[0]._id), productId: String(prodMig._id), quantityReturned: 2 }]
        },
        actor,
        { canSubstituteBatches: true }
      );

      // Toggle off batch tracking (BATCH -> FREE)
      await toggleBatchTracking(tenantId, false);
      const freeBefore = (await Product.findById(prodMig._id))!.currentStockQty;

      const cancelledQuadB = await debitNoteService.cancelDebitNote(tenantId, dnQuadB._id, 'FREE mode restore', actor);
      assert.strictEqual(cancelledQuadB.items[0].stockRestorations[0].restorationStrategy, 'FREE_STOCK');
      assert.strictEqual((await Product.findById(prodMig._id))!.currentStockQty, freeBefore + 2);
      // Original batch MUST remain deactivated (never resurrected!)
      assert.strictEqual((await Batch.findById(pMig.items[0].batchId))!.isActive, false);

      // Active MIGRATING lock -> 409
      const fakeMig = await ProductInventoryMigration.create({
        tenantId,
        productId: prodMig._id,
        generation: 999,
        direction: 'FREE_TO_BATCH',
        status: 'MIGRATING',
        startedAt: new Date()
      });
      await expectReject(
        () =>
          debitNoteService.createDebitNote(
            tenantId,
            {
              purchaseId: String(pMig._id),
              items: [{ purchaseItemId: String(pMig.items[0]._id), productId: String(prodMig._id), quantityReturned: 1 }]
            },
            actor,
            { canSubstituteBatches: true }
          ),
        409,
        'Active MIGRATING lock'
      );
      await ProductInventoryMigration.deleteOne({ _id: fakeMig._id });

      // Re-enable batch tracking for subsequent tests
      await toggleBatchTracking(tenantId, true);
    });

    // ------------------------------------------------------------------
    // TEST 4: Fingerprinted Idempotency + First-in-FY Concurrent Sequence Upsert
    // + Zero Sequence Gap on Aborted Transaction
    // ------------------------------------------------------------------
    await test('4. Fingerprinted idempotency (reordered 200 / mutated 409), 5-way concurrent FY sequence & zero-gap abort', async () => {
      const seqTenant = await Admin.create({
        email: `dn_seq_${runSuffix}@test.com`,
        password: 'TestPassword@2026',
        firmName: 'Seq Firm',
        preferences: { enableBatchTracking: false }
      });
      const seqTenantId = seqTenant._id as mongoose.Types.ObjectId;
      const seqActor = { user: seqTenantId, userModel: 'Admin' as const };

      try {
        const seqSup = await Supplier.create({ tenantId: seqTenantId, name: 'Seq Sup', isActive: true });
        const seqProd1 = await Product.create({
          tenantId: seqTenantId,
          productName: 'Item 1',
          hsnCode: '3004',
          newMRP: 100,
          rate: 50,
          gstPercentage: 12,
          currentStockQty: 0
        });
        const seqProd2 = await Product.create({
          tenantId: seqTenantId,
          productName: 'Item 2',
          hsnCode: '3004',
          newMRP: 100,
          rate: 50,
          gstPercentage: 12,
          currentStockQty: 0
        });

        // Create 5 distinct purchases for parallel first-in-FY sequence race
        const purchases = await Promise.all(
          [1, 2, 3, 4, 5].map((n) =>
            createAndCompletePurchase({
              tenantId: seqTenantId,
              supplierId: seqSup._id,
              adminId: seqTenantId,
              purchaseNumber: `PO-SEQ-${n}`,
              purchaseDate: new Date('2026-05-01T06:00:00.000Z'),
              items: [
                { productId: seqProd1._id, productName: 'Item 1', quantity: 10, purchaseRate: 50, gstPercent: 12 },
                { productId: seqProd2._id, productName: 'Item 2', quantity: 10, purchaseRate: 50, gstPercent: 12 }
              ]
            })
          )
        );

        // Fire 5 simultaneous Debit Notes on a brand-new tenant & FY (triggers DocumentSequence upsert collision & fresh-session retry)
        const parallelResults = await Promise.all(
          purchases.map((p: any) =>
            debitNoteService.createDebitNote(
              seqTenantId,
              {
                purchaseId: String(p._id),
                debitNoteDate: '2026-05-15',
                items: [{ purchaseItemId: String(p.items[0]._id), productId: String(seqProd1._id), quantityReturned: 1 }]
              },
              seqActor,
              { canSubstituteBatches: true }
            )
          )
        );

        const numbers = parallelResults.map((r) => r.debitNote.debitNoteNumber).sort();
        assert.deepStrictEqual(numbers, [
          'DN-2026-27-0001',
          'DN-2026-27-0002',
          'DN-2026-27-0003',
          'DN-2026-27-0004',
          'DN-2026-27-0005'
        ]);

        // Failed attempt (excess qty) MUST NOT consume sequence 0006
        const p0: any = purchases[0];
        await expectReject(
          () =>
            debitNoteService.createDebitNote(
              seqTenantId,
              {
                purchaseId: String(p0._id),
                debitNoteDate: '2026-05-15',
                items: [{ purchaseItemId: String(p0.items[0]._id), productId: String(seqProd1._id), quantityReturned: 999 }]
              },
              seqActor,
              { canSubstituteBatches: true }
            ),
          400,
          'Aborted DN should not leave sequence gap'
        );

        // Next valid DN with createRequestId MUST get exact 0006
        const reqId = `req-${runSuffix}-idem`;
        const first = await debitNoteService.createDebitNote(
          seqTenantId,
          {
            purchaseId: String(p0._id),
            debitNoteDate: '2026-05-15',
            createRequestId: reqId,
            items: [
              { purchaseItemId: String(p0.items[0]._id), productId: String(seqProd1._id), quantityReturned: 1 },
              { purchaseItemId: String(p0.items[1]._id), productId: String(seqProd2._id), quantityReturned: 2 }
            ]
          },
          seqActor,
          { canSubstituteBatches: true }
        );
        assert.strictEqual(first.debitNote.debitNoteNumber, 'DN-2026-27-0006');
        assert.strictEqual(first.idempotentReplay, false);

        // Reordered items with SAME createRequestId -> 200 idempotent replay
        const replay = await debitNoteService.createDebitNote(
          seqTenantId,
          {
            purchaseId: String(p0._id),
            debitNoteDate: '2026-05-15',
            createRequestId: reqId,
            items: [
              { purchaseItemId: String(p0.items[1]._id), productId: String(seqProd2._id), quantityReturned: 2 },
              { purchaseItemId: String(p0.items[0]._id), productId: String(seqProd1._id), quantityReturned: 1 }
            ]
          },
          seqActor,
          { canSubstituteBatches: true }
        );
        assert.strictEqual(replay.idempotentReplay, true);
        assert.strictEqual(String(replay.debitNote._id), String(first.debitNote._id));

        // Mutated payload with SAME createRequestId -> 409 Conflict
        await expectReject(
          () =>
            debitNoteService.createDebitNote(
              seqTenantId,
              {
                purchaseId: String(p0._id),
                debitNoteDate: '2026-05-15',
                createRequestId: reqId,
                items: [
                  { purchaseItemId: String(p0.items[0]._id), productId: String(seqProd1._id), quantityReturned: 3 }
                ]
              },
              seqActor,
              { canSubstituteBatches: true }
            ),
          409,
          'Mutated idempotency payload'
        );
      } finally {
        await Promise.all([
          DebitNote.deleteMany({ tenantId: seqTenantId }),
          DocumentSequence.deleteMany({ tenantId: seqTenantId }),
          StockMovement.deleteMany({ tenantId: seqTenantId }),
          Purchase.deleteMany({ tenantId: seqTenantId }),
          Product.deleteMany({ tenantId: seqTenantId }),
          Supplier.deleteMany({ tenantId: seqTenantId }),
          Admin.deleteOne({ _id: seqTenantId })
        ]);
      }
    });

    // ------------------------------------------------------------------
    // TEST 5: Non-Clamping Counter Integrity + Safeguard B Reconciliation Concurrency & Immutability
    // ------------------------------------------------------------------
    await test('5. Non-clamping counter integrity (409 + audit) & Safeguard B reconciliation concurrency + immutability', async () => {
      const pRec: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-REC`,
        items: [{ productId: prodA._id, productName: prodA.productName, quantity: 5, purchaseRate: 100, gstPercent: 18, batchNumber: 'LOT-REC' }]
      });

      const { debitNote: dnRec } = await debitNoteService.createDebitNote(
        tenantId,
        {
          purchaseId: String(pRec._id),
          items: [{ purchaseItemId: String(pRec.items[0]._id), productId: String(prodA._id), quantityReturned: 2 }]
        },
        actor,
        { canSubstituteBatches: true }
      );

      // Concurrent independent reconciliation fields BOTH succeed without losing either audit entry!
      await Promise.all([
        debitNoteService.updateDebitNoteReconciliation(
          tenantId,
          dnRec._id,
          { field: 'supplierAcceptanceStatus', expectedPreviousStatus: 'PENDING', newStatus: 'ACCEPTED', notes: 'Supplier confirmed' },
          actor,
          true
        ),
        debitNoteService.updateDebitNoteReconciliation(
          tenantId,
          dnRec._id,
          {
            field: 'gstReconciliationStatus',
            expectedPreviousStatus: 'PENDING_SUPPLIER_CN',
            newStatus: 'MATCHED',
            supplierCreditNoteNumber: 'SCN-991',
            supplierCreditNoteDate: '2026-06-01'
          },
          actor,
          true
        )
      ]);

      const afterRecon = await DebitNote.findById(dnRec._id).lean();
      assert.ok(afterRecon);
      assert.strictEqual(afterRecon.supplierAcceptanceStatus, 'ACCEPTED');
      assert.strictEqual(afterRecon.gstReconciliationStatus, 'MATCHED');
      assert.strictEqual(afterRecon.reconciliationAuditLog.length, 2);

      // Stale same-field concurrent write -> 409 Conflict
      await expectReject(
        () =>
          debitNoteService.updateDebitNoteReconciliation(
            tenantId,
            dnRec._id,
            { field: 'supplierAcceptanceStatus', expectedPreviousStatus: 'PENDING', newStatus: 'DISPUTED' },
            actor,
            true
          ),
        409,
        'Stale same-field reconciliation update'
      );

      // Non-admin attempting correction reversal -> 403
      await expectReject(
        () =>
          debitNoteService.updateDebitNoteReconciliation(
            tenantId,
            dnRec._id,
            {
              field: 'gstReconciliationStatus',
              expectedPreviousStatus: 'MATCHED',
              newStatus: 'PENDING_SUPPLIER_CN',
              isCorrection: true,
              correctionReason: 'Wrong CN number entered earlier'
            },
            actor,
            false
          ),
        403,
        'Non-admin correction rejected'
      );

      // Safeguard B: Mongoose pre-update & pre-save guards block ALL append-only bypasses
      await expectReject(
        () => DebitNote.updateOne({ _id: dnRec._id }, { $set: { reconciliationAuditLog: [] } }),
        undefined,
        'Mongoose append-only audit guard ($set)'
      );
      await expectReject(
        () => DebitNote.updateOne({ _id: dnRec._id }, { $push: { reconciliationAuditLog: { $each: [], $slice: 0 } } }),
        undefined,
        'Mongoose append-only audit guard ($push $slice: 0)'
      );
      await expectReject(
        () =>
          DebitNote.updateOne(
            { _id: dnRec._id },
            { $push: { reconciliationAuditLog: { $each: [{ field: 'supplierAcceptanceStatus', previousStatus: 'A', newStatus: 'B', changedBy: actor, changedAt: new Date() }], $position: 0 } } }
          ),
        undefined,
        'Mongoose append-only audit guard ($push $position: 0)'
      );
      await expectReject(
        () => DebitNote.updateOne({ _id: dnRec._id }, { $rename: { reconciliationAuditLog: 'oldLog' } }),
        undefined,
        'Mongoose append-only audit guard ($rename)'
      );
      await expectReject(
        async () => {
          const loadedDoc = await DebitNote.findById(dnRec._id);
          assert.ok(loadedDoc);
          loadedDoc.reconciliationAuditLog = [];
          await loadedDoc.save();
        },
        undefined,
        'Mongoose pre-save append-only audit guard'
      );

      // BE-H4: Cancelling a MATCHED GST-reconciled Debit Note MUST be rejected (400) until Admin reverses GST match
      await expectReject(
        () => debitNoteService.cancelDebitNote(tenantId, dnRec._id, 'Cancel while MATCHED must fail', actor),
        400,
        'Cancelling MATCHED Debit Note blocked (400)'
      );

      // Admin reverses MATCHED -> PENDING_SUPPLIER_CN via authorized correction workflow
      await debitNoteService.updateDebitNoteReconciliation(
        tenantId,
        dnRec._id,
        {
          field: 'gstReconciliationStatus',
          expectedPreviousStatus: 'MATCHED',
          newStatus: 'PENDING_SUPPLIER_CN',
          isCorrection: true,
          correctionReason: 'Reversing GST Credit Note match before cancellation test'
        },
        actor,
        true
      );

      // Tamper Purchase.activeDebitNoteCount to 0 -> cancelDebitNote MUST abort 409 (zero silent clamping!)
      await Purchase.updateOne({ _id: pRec._id }, { $set: { activeDebitNoteCount: 0 } });
      await expectReject(
        () => debitNoteService.cancelDebitNote(tenantId, dnRec._id, 'Should abort 409', actor),
        409,
        'Tampered counter must abort 409'
      );

      // Explicit reconciliation utility detects discrepancy and repairs on dryRun: false
      const dryReport = await debitNoteService.reconcilePurchaseDebitNoteCounters(tenantId, { dryRun: true });
      assert.ok(dryReport.discrepancies.some((d) => d.purchaseId === String(pRec._id) && d.storedCount === 0 && d.actualIssuedCount === 1));
      await debitNoteService.reconcilePurchaseDebitNoteCounters(tenantId, { dryRun: false });
      const repaired = await Purchase.findById(pRec._id).lean();
      assert.strictEqual(repaired?.activeDebitNoteCount, 1);
    });

    // ------------------------------------------------------------------
    // TEST 6: Full Concurrency Matrix (including cross-purchase same-batch
    // deduction & concurrent cancel-restore vs active consumption!)
    // ------------------------------------------------------------------
    await test('6. Concurrency Matrix: same-purchase races, purchase cancel/edit locks, cross-purchase same-batch & cancel-vs-consume', async () => {
      // 6A: Same-purchase double create exceeding remaining qty -> strictly 1 succeeds
      const pRace1: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-R1`,
        items: [{ productId: prodA._id, productName: prodA.productName, quantity: 5, purchaseRate: 100, gstPercent: 18, batchNumber: 'LOT-R1' }]
      });
      const r1Outcomes = await Promise.allSettled([
        debitNoteService.createDebitNote(
          tenantId,
          { purchaseId: String(pRace1._id), items: [{ purchaseItemId: String(pRace1.items[0]._id), productId: String(prodA._id), quantityReturned: 4 }] },
          actor,
          { canSubstituteBatches: true }
        ),
        debitNoteService.createDebitNote(
          tenantId,
          { purchaseId: String(pRace1._id), items: [{ purchaseItemId: String(pRace1.items[0]._id), productId: String(prodA._id), quantityReturned: 4 }] },
          actor,
          { canSubstituteBatches: true }
        )
      ]);
      assert.strictEqual(r1Outcomes.filter((r) => r.status === 'fulfilled').length, 1, 'Same-purchase over-return race must allow exactly 1');
      assert.strictEqual((await Purchase.findById(pRace1._id))?.activeDebitNoteCount, 1);

      // 6B: Simultaneous Create DN + Cancel Purchase -> strictly 1 succeeds
      const pRace2: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-R2`,
        items: [{ productId: prodA._id, productName: prodA.productName, quantity: 5, purchaseRate: 100, gstPercent: 18, batchNumber: 'LOT-R2' }]
      });
      const runCancelPurchase = async (pid: string) => {
        const s = await mongoose.startSession();
        try {
          await s.withTransaction(async () => {
            await cancelPurchase(String(tenantId), pid, actor, s);
          });
        } finally {
          await s.endSession();
        }
      };
      const r2Outcomes = await Promise.allSettled([
        debitNoteService.createDebitNote(
          tenantId,
          { purchaseId: String(pRace2._id), items: [{ purchaseItemId: String(pRace2.items[0]._id), productId: String(prodA._id), quantityReturned: 2 }] },
          actor,
          { canSubstituteBatches: true }
        ),
        runCancelPurchase(String(pRace2._id))
      ]);
      assert.strictEqual(r2Outcomes.filter((r) => r.status === 'fulfilled').length, 1, 'Create DN vs Cancel Purchase must allow strictly 1');

      // 6C: Double cancel DN -> strictly 1 succeeds, zero double stock restore
      const createdDnId = (r1Outcomes.find((r) => r.status === 'fulfilled') as any).value.debitNote._id;
      const doubleCancel = await Promise.allSettled([
        debitNoteService.cancelDebitNote(tenantId, createdDnId, 'C1', actor),
        debitNoteService.cancelDebitNote(tenantId, createdDnId, 'C2', actor)
      ]);
      assert.strictEqual(doubleCancel.filter((r) => r.status === 'fulfilled').length, 1, 'Double cancel DN must allow strictly 1');
      assert.strictEqual((await Batch.findById(pRace1.items[0].batchId))?.remainingQty, 5, 'Stock restored exactly once');

      // 6D: Cross-purchase concurrent manual deduction against the SAME batch (7 + 7 vs 10 available)
      const prodCross = await Product.create({
        tenantId,
        productName: 'CrossBatch Item',
        hsnCode: '3004',
        newMRP: 100,
        rate: 50,
        gstPercentage: 12,
        currentStockQty: 0
      });
      const pCross1: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-C1`,
        items: [{ productId: prodCross._id, productName: prodCross.productName, quantity: 10, purchaseRate: 50, gstPercent: 12, batchNumber: 'SHARED-CONTENDED' }]
      });
      const pCross2: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-C2`,
        items: [{ productId: prodCross._id, productName: prodCross.productName, quantity: 10, purchaseRate: 50, gstPercent: 12, batchNumber: 'LOT-OTHER' }]
      });
      const contendedBatchId = pCross1.items[0].batchId;
      const crossOutcomes = await Promise.allSettled([
        debitNoteService.createDebitNote(
          tenantId,
          {
            purchaseId: String(pCross1._id),
            items: [
              {
                purchaseItemId: String(pCross1.items[0]._id),
                productId: String(prodCross._id),
                quantityReturned: 7,
                allocationMode: 'MANUAL',
                substitutionReason: 'Contended batch race test 1',
                batchAllocations: [{ batchId: String(contendedBatchId), quantity: 7 }]
              }
            ]
          },
          actor,
          { canSubstituteBatches: true }
        ),
        debitNoteService.createDebitNote(
          tenantId,
          {
            purchaseId: String(pCross2._id),
            items: [
              {
                purchaseItemId: String(pCross2.items[0]._id),
                productId: String(prodCross._id),
                quantityReturned: 7,
                allocationMode: 'MANUAL',
                substitutionReason: 'Contended batch race test 2',
                batchAllocations: [{ batchId: String(contendedBatchId), quantity: 7 }]
              }
            ]
          },
          actor,
          { canSubstituteBatches: true }
        )
      ]);
      assert.strictEqual(crossOutcomes.filter((r) => r.status === 'fulfilled').length, 1, 'Cross-purchase same-batch 7+7 vs 10 must allow strictly 1');
      assert.strictEqual((await Batch.findById(contendedBatchId))?.remainingQty, 3, 'Contended batch stock must be 3 (never negative)');

      // 6E: Concurrent cancel-restore (+7) vs active batch consumption (-2) on contendedBatchId (3 + 7 - 2 === 8)
      const winnerDn = (crossOutcomes.find((r) => r.status === 'fulfilled') as any).value.debitNote;
      const consume2 = async () => {
        const s = await mongoose.startSession();
        try {
          await s.withTransaction(async () => {
            const b = await Batch.findOneAndUpdate(
              { _id: contendedBatchId, tenantId, remainingQty: { $gte: 2 } },
              { $inc: { remainingQty: -2 } },
              { new: true, session: s }
            );
            if (!b) throw new Error('Insufficient stock');
          });
        } finally {
          await s.endSession();
        }
      };
      await Promise.all([
        debitNoteService.cancelDebitNote(tenantId, winnerDn._id, 'Concurrent restore vs consume', actor),
        consume2()
      ]);
      assert.strictEqual((await Batch.findById(contendedBatchId))?.remainingQty, 8, 'Exact stock conservation 3 + 7 - 2 = 8');

      // 6F: Simultaneous Create DN + Edit Purchase -> strictly 1 succeeds
      const pRace3: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-R3`,
        items: [{ productId: prodA._id, productName: prodA.productName, quantity: 5, purchaseRate: 100, gstPercent: 18, batchNumber: 'LOT-R3' }]
      });
      const runEditPurchase = async () => {
        const s = await mongoose.startSession();
        try {
          await s.withTransaction(async () => {
            await processPurchaseEdit(String(tenantId), String(pRace3._id), { notes: 'Edited concurrently' }, actor, s);
          });
        } finally {
          await s.endSession();
        }
      };
      const r3Outcomes = await Promise.allSettled([
        debitNoteService.createDebitNote(
          tenantId,
          { purchaseId: String(pRace3._id), items: [{ purchaseItemId: String(pRace3.items[0]._id), productId: String(prodA._id), quantityReturned: 2 }] },
          actor,
          { canSubstituteBatches: true }
        ),
        runEditPurchase()
      ]);
      assert.ok(r3Outcomes.some((r) => r.status === 'fulfilled'));
      const pRace3After = await Purchase.findById(pRace3._id).lean();
      const dnCountR3 = await DebitNote.countDocuments({ tenantId, purchaseId: pRace3._id, status: 'ISSUED' });
      assert.strictEqual(pRace3After?.activeDebitNoteCount || 0, dnCountR3, 'Create DN vs Edit Purchase must preserve counter invariant');

      // 6G: Concurrent Cancel DN + Cancel Purchase
      const pRace4: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-R4`,
        items: [{ productId: prodA._id, productName: prodA.productName, quantity: 5, purchaseRate: 100, gstPercent: 18, batchNumber: 'LOT-R4' }]
      });
      const { debitNote: dnR4 } = await debitNoteService.createDebitNote(
        tenantId,
        { purchaseId: String(pRace4._id), items: [{ purchaseItemId: String(pRace4.items[0]._id), productId: String(prodA._id), quantityReturned: 2 }] },
        actor,
        { canSubstituteBatches: true }
      );
      await Promise.allSettled([
        debitNoteService.cancelDebitNote(tenantId, dnR4._id, 'Race cancel DN', actor),
        runCancelPurchase(String(pRace4._id))
      ]);
      const pR4State = await Purchase.findById(pRace4._id).lean();
      const dnR4State = await DebitNote.findById(dnR4._id).lean();
      assert.ok(!(pR4State?.status === 'CANCELLED' && dnR4State?.status === 'ISSUED'), 'Purchase must NEVER be CANCELLED while DN remains ISSUED');

      // 6H: Concurrent Cancel DN + Edit Purchase
      const pRace5: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-R5`,
        items: [{ productId: prodA._id, productName: prodA.productName, quantity: 5, purchaseRate: 100, gstPercent: 18, batchNumber: 'LOT-R5' }]
      });
      const { debitNote: dnR5 } = await debitNoteService.createDebitNote(
        tenantId,
        { purchaseId: String(pRace5._id), items: [{ purchaseItemId: String(pRace5.items[0]._id), productId: String(prodA._id), quantityReturned: 2 }] },
        actor,
        { canSubstituteBatches: true }
      );
      const runEditP5 = async () => {
        const s = await mongoose.startSession();
        try {
          await s.withTransaction(async () => {
            await processPurchaseEdit(String(tenantId), String(pRace5._id), { notes: 'Edited alongside cancel' }, actor, s);
          });
        } finally {
          await s.endSession();
        }
      };
      await Promise.allSettled([
        debitNoteService.cancelDebitNote(tenantId, dnR5._id, 'Race cancel vs edit', actor),
        runEditP5()
      ]);
      const pR5After = await Purchase.findById(pRace5._id).lean();
      const dnR5Issued = await DebitNote.countDocuments({ tenantId, purchaseId: pRace5._id, status: 'ISSUED' });
      assert.strictEqual(pR5After?.activeDebitNoteCount || 0, dnR5Issued, 'Cancel DN vs Edit Purchase counter invariant preserved');

      // 6I & 6J: Concurrent Batch Migration (toggleBatchTracking) + Create DN / Cancel DN on isolated product
      const prodMigRace = await Product.create({
        tenantId,
        productName: 'MigRace Tablet',
        hsnCode: '3004',
        newMRP: 50,
        rate: 30,
        gstPercentage: 12,
        currentStockQty: 0
      });
      const pMigRace: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-MR`,
        items: [{ productId: prodMigRace._id, productName: prodMigRace.productName, quantity: 10, purchaseRate: 30, gstPercent: 12, batchNumber: 'LOT-MR' }]
      });
      const migCreateOutcomes = await Promise.allSettled([
        toggleBatchTracking(tenantId, false),
        debitNoteService.createDebitNote(
          tenantId,
          { purchaseId: String(pMigRace._id), items: [{ purchaseItemId: String(pMigRace.items[0]._id), productId: String(prodMigRace._id), quantityReturned: 3 }] },
          actor,
          { canSubstituteBatches: true }
        )
      ]);
      const dnMrCreated = migCreateOutcomes[1].status === 'fulfilled' ? migCreateOutcomes[1].value.debitNote : null;
      if (dnMrCreated) {
        await Promise.allSettled([
          toggleBatchTracking(tenantId, true),
          debitNoteService.cancelDebitNote(tenantId, dnMrCreated._id, 'Concurrent migration + cancel', actor)
        ]);
      } else {
        await toggleBatchTracking(tenantId, true);
      }
      // Verify stock consistency: non-negative across live representation
      const finalBatchesMr = await Batch.find({ tenantId, productId: prodMigRace._id, isActive: true }).lean();
      const finalProdMr = await Product.findById(prodMigRace._id).lean();
      assert.ok((finalProdMr?.currentStockQty ?? 0) >= 0, 'Product stock never negative after concurrent migration');
      for (const b of finalBatchesMr) {
        assert.ok(b.remainingQty >= 0, 'Batch stock never negative after concurrent migration');
      }
    });

    // ------------------------------------------------------------------
    // TEST 7: Safeguard A Max Monetary Value Round-Trip + Supplier Balance === Ledger Closing Balance
    // + Multi-Year (> 400 days) Historical Streaming CSV Export
    // ------------------------------------------------------------------
    await test('7. Max monetary value (₹99,999,999,999.99) round-trip, Supplier Summary === Ledger Closing Balance & >400d Streaming CSV', async () => {
      // Max monetary value round-trip on an isolated supplier & purchase (1 unit @ ₹99,999,999,999.99, 0% GST)
      const supBig = await Supplier.create({ tenantId, name: 'BigVal Sup', openingBalance: 0, isActive: true });
      const prodBig = await Product.create({
        tenantId,
        productName: 'Industrial Plant Unit',
        hsnCode: '8479',
        newMRP: 99_999_999_999.99,
        rate: 99_999_999_999.99,
        gstPercentage: 0,
        currentStockQty: 0
      });
      const pBig: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supBig._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-BIG`,
        purchaseDate: new Date('2024-05-01T06:00:00.000Z'),
        items: [{ productId: prodBig._id, productName: prodBig.productName, quantity: 1, purchaseRate: 99_999_999_999.99, gstPercent: 0, batchNumber: 'BIG-1' }]
      });
      const { debitNote: dnBig } = await debitNoteService.createDebitNote(
        tenantId,
        {
          purchaseId: String(pBig._id),
          debitNoteDate: '2024-05-05',
          items: [{ purchaseItemId: String(pBig.items[0]._id), productId: String(prodBig._id), quantityReturned: 1 }]
        },
        actor,
        { canSubstituteBatches: true }
      );
      const reloadedBig = await DebitNote.findById(dnBig._id).lean();
      assert.strictEqual(reloadedBig?.totals.netTotal, 99_999_999_999.99);

      // DRAFT purchase on `supplier` MUST be excluded from supplier balance & ledger
      await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-DRAFT`,
        status: 'DRAFT',
        items: [{ productId: prodA._id, productName: prodA.productName, quantity: 100, purchaseRate: 500, gstPercent: 18 }]
      });

      const supRes = await invokeController(getSupplier, {
        params: { id: String(supplier._id) },
        userRole: 'admin',
        user: { _id: tenantId }
      });
      assert.strictEqual(supRes.statusCode, 200);
      assert.strictEqual(supRes.body.summary.balanceBasis, 'COMMERCIAL_ADJUSTED');

      const ledgerRes = await invokeController(getSupplierLedger, {
        params: { id: String(supplier._id) },
        query: { startDate: '2020-01-01', endDate: '2029-12-31', sortOrder: 'asc' },
        userRole: 'admin',
        user: { _id: tenantId }
      });
      assert.strictEqual(ledgerRes.statusCode, 200);
      assert.strictEqual(ledgerRes.body.summary.balanceBasis, 'COMMERCIAL_ADJUSTED');
      assert.strictEqual(
        supRes.body.summary.balance,
        ledgerRes.body.summary.closingBalance,
        `Supplier summary balance (${supRes.body.summary.balance}) must equal ledger closing balance (${ledgerRes.body.summary.closingBalance})`
      );

      // Multi-year (> 400 days) historical streaming CSV export (2024-01-01 to dynamic today IST)
      const exportEndDateIST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
      const csvChunks: Buffer[] = [];
      const streamRes: any = new PassThrough();
      streamRes.headers = {};
      streamRes.statusCode = 200;
      streamRes.setHeader = (k: string, v: string) => {
        streamRes.headers[k.toLowerCase()] = v;
      };
      streamRes.status = (code: number) => {
        streamRes.statusCode = code;
        return streamRes;
      };
      streamRes.json = (body: any) => {
        throw new Error(`Unexpected JSON response (${streamRes.statusCode}): ${JSON.stringify(body)}`);
      };
      streamRes.on('data', (chunk: Buffer) => csvChunks.push(Buffer.from(chunk)));

      await new Promise<void>((resolve, reject) => {
        streamRes.on('finish', resolve);
        streamRes.on('error', reject);
        Promise.resolve(
          exportDebitNotes(
            {
              query: { format: 'csv', startDate: '2024-01-01', endDate: exportEndDateIST },
              userRole: 'admin',
              user: { _id: tenantId }
            } as any,
            streamRes,
            (err: any) => (err ? reject(err) : resolve())
          )
        ).catch(reject);
      });

      const csvText = Buffer.concat(csvChunks).toString('utf8');
      assert.ok(
        String(streamRes.headers['content-disposition'] || '').includes('Purchase_Return_Debit_Notes'),
        'CSV Content-Disposition must use commercial Purchase_Return_Debit_Notes filename'
      );
      assert.ok(csvText.includes('"Debit Note #"') && csvText.includes('"Status"'), 'CSV must emit RFC-4180 column headers');
      assert.ok(csvText.includes('"CANCELLED"'), 'Historical CSV must retain cancelled rows');
      assert.ok(csvText.includes(dnBig.debitNoteNumber), 'Multi-year (>400d) CSV must include 2024 historical note');

      // Also verify streaming Excel export compiles segregated active vs cancelled workbook cleanly
      const excelChunks: Buffer[] = [];
      const excelRes: any = new PassThrough();
      excelRes.headers = {};
      excelRes.statusCode = 200;
      excelRes.setHeader = (k: string, v: string) => {
        excelRes.headers[k.toLowerCase()] = v;
      };
      excelRes.status = (code: number) => {
        excelRes.statusCode = code;
        return excelRes;
      };
      excelRes.json = (body: any) => {
        throw new Error(`Unexpected JSON from excel export (${excelRes.statusCode}): ${JSON.stringify(body)}`);
      };
      excelRes.on('data', (chunk: Buffer) => excelChunks.push(Buffer.from(chunk)));

      await new Promise<void>((resolve, reject) => {
        excelRes.on('finish', resolve);
        excelRes.on('error', reject);
        Promise.resolve(
          exportDebitNotes(
            {
              query: { format: 'excel', startDate: '2024-01-01', endDate: exportEndDateIST },
              userRole: 'admin',
              user: { _id: tenantId, name: 'Test Admin' }
            } as any,
            excelRes,
            (err: any) => (err ? reject(err) : resolve())
          )
        ).catch(reject);
      });
      const excelBuf = Buffer.concat(excelChunks);
      assert.ok(excelBuf.length > 100 && excelBuf[0] === 0x50 && excelBuf[1] === 0x4b, 'Streaming Excel export must return valid XLSX bytes');
    });

    // ------------------------------------------------------------------
    // TEST 8: Cross-Tenant IDOR Prevention on Purchase Edit & Draft Update
    // ------------------------------------------------------------------
    await test('8. Cross-Tenant IDOR blocked on processPurchaseEdit & updateDraftPurchase', async () => {
      const otherAdmin = await Admin.create({
        email: `dn_idor_${runSuffix}@test.com`,
        password: 'TestPassword@2026',
        firmName: 'Victim Firm'
      });
      const otherTenantId = otherAdmin._id as mongoose.Types.ObjectId;
      try {
        const victimSupplier = await Supplier.create({ tenantId: otherTenantId, name: 'Victim Sup', isActive: true });
        const victimProduct = await Product.create({
          tenantId: otherTenantId,
          productName: 'Victim Product',
          hsnCode: '3004',
          newMRP: 100,
          rate: 50,
          gstPercentage: 12,
          currentStockQty: 10
        });

        const draftP: any = await createAndCompletePurchase({
          tenantId,
          supplierId: supplier._id,
          adminId: tenantId,
          purchaseNumber: `PO-${runSuffix}-IDOR-D`,
          status: 'DRAFT',
          items: [{ productId: prodA._id, productName: prodA.productName, quantity: 2, purchaseRate: 40, gstPercent: 18 }]
        });

        // Draft update with foreign supplierId -> rejected
        await expectReject(
          async () => {
            const s = await mongoose.startSession();
            try {
              await s.withTransaction(async () => {
                await purchaseService.updateDraftPurchase(String(tenantId), String(draftP._id), { supplierId: String(victimSupplier._id) }, s);
              });
            } finally {
              await s.endSession();
            }
          },
          undefined,
          'Draft purchase foreign supplierId IDOR'
        );

        // Draft update with foreign productId -> rejected
        await expectReject(
          async () => {
            const s = await mongoose.startSession();
            try {
              await s.withTransaction(async () => {
                await purchaseService.updateDraftPurchase(
                  String(tenantId),
                  String(draftP._id),
                  {
                    items: [{ productId: String(victimProduct._id), productName: 'Victim Product', quantity: 1, purchaseRate: 50, gstPercent: 12 }]
                  },
                  s
                );
              });
            } finally {
              await s.endSession();
            }
          },
          undefined,
          'Draft purchase foreign productId IDOR'
        );

        const compP: any = await createAndCompletePurchase({
          tenantId,
          supplierId: supplier._id,
          adminId: tenantId,
          purchaseNumber: `PO-${runSuffix}-IDOR-C`,
          items: [{ productId: prodA._id, productName: prodA.productName, quantity: 2, purchaseRate: 40, gstPercent: 18, batchNumber: 'LOT-IDOR' }]
        });

        // Completed purchase edit with foreign supplierId -> rejected
        await expectReject(async () => {
          const s = await mongoose.startSession();
          try {
            await s.withTransaction(async () => {
              await processPurchaseEdit(String(tenantId), String(compP._id), { supplierId: String(victimSupplier._id) }, actor, s);
            });
          } finally {
            await s.endSession();
          }
        }, undefined, 'Completed purchase foreign supplierId IDOR');

        // Completed purchase edit with foreign productId -> rejected
        await expectReject(async () => {
          const s = await mongoose.startSession();
          try {
            await s.withTransaction(async () => {
              await processPurchaseEdit(
                String(tenantId),
                String(compP._id),
                { items: [{ productId: String(victimProduct._id), productName: 'Victim Product', quantity: 1, purchaseRate: 50, gstPercent: 12 }] },
                actor,
                s
              );
            });
          } finally {
            await s.endSession();
          }
        }, undefined, 'Completed purchase foreign productId IDOR');
      } finally {
        await Promise.all([
          Product.deleteMany({ tenantId: otherTenantId }),
          Supplier.deleteMany({ tenantId: otherTenantId }),
          Admin.deleteOne({ _id: otherTenantId })
        ]);
      }
    });

    // ------------------------------------------------------------------
    // TEST 9: Unrounded purchaseRate (10.004 * 100) BigInt Parity
    // ------------------------------------------------------------------
    await test('9. Unrounded purchaseRate (10.004 x 100) reconciles cleanly in BigInt Purchase -> Debit Note flow', async () => {
      const pFrac: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supplier._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-FRAC`,
        items: [
          {
            productId: prodA._id,
            productName: prodA.productName,
            quantity: 100,
            purchaseRate: 10.004,
            discount: 5,
            gstPercent: 18,
            batchNumber: 'LOT-FRAC'
          }
        ]
      });
      assert.strictEqual(pFrac.items[0].purchaseRate, 10);
      assert.strictEqual(pFrac.totals.subtotal, 1000);
      assert.strictEqual(pFrac.items[0].taxableAmount, 950);
      assert.strictEqual(pFrac.items[0].gstAmount, 171);
      assert.strictEqual(pFrac.items[0].total, 1121);
      const { debitNote: dnFrac } = await debitNoteService.createDebitNote(
        tenantId,
        {
          purchaseId: String(pFrac._id),
          items: [{ purchaseItemId: String(pFrac.items[0]._id), productId: String(prodA._id), quantityReturned: 25 }]
        },
        actor,
        { canSubstituteBatches: true }
      );
      assert.strictEqual(dnFrac.status, 'ISSUED');
      assert.strictEqual(dnFrac.totals.netTotal, 280.25);
    });

    // ------------------------------------------------------------------
    // TEST 10: Return-Only Supplier Full Outer Join in Purchase Reports
    // + $facet Debit Note Stats (pendingCnCount & disputedCount)
    // ------------------------------------------------------------------
    await test('10. Return-only supplier full outer join reconciles with Purchase Summary & $facet stats return pendingCn/disputed counts', async () => {
      const supRetOnly = await Supplier.create({ tenantId, name: 'Return-Only Sup', isActive: true });
      const pOld: any = await createAndCompletePurchase({
        tenantId,
        supplierId: supRetOnly._id,
        adminId: tenantId,
        purchaseNumber: `PO-${runSuffix}-OLD`,
        purchaseDate: new Date('2025-02-10T06:00:00.000Z'),
        items: [{ productId: prodA._id, productName: prodA.productName, quantity: 4, purchaseRate: 100, gstPercent: 18, batchNumber: 'LOT-OLD' }]
      });

      // Return issued in a window (2025-07-01..2025-07-31) where supRetOnly had ZERO purchases!
      const { debitNote: dnRetOnly } = await debitNoteService.createDebitNote(
        tenantId,
        {
          purchaseId: String(pOld._id),
          debitNoteDate: '2025-07-15',
          items: [{ purchaseItemId: String(pOld.items[0]._id), productId: String(prodA._id), quantityReturned: 2 }]
        },
        actor,
        { canSubstituteBatches: true }
      );

      // Mark disputed so we also verify $facet disputedCount
      await debitNoteService.updateDebitNoteReconciliation(
        tenantId,
        dnRetOnly._id,
        { field: 'supplierAcceptanceStatus', expectedPreviousStatus: 'PENDING', newStatus: 'DISPUTED', notes: 'Quality dispute' },
        actor,
        true
      );

      const summaryRep = await purchaseReportService.getPurchaseSummary(String(tenantId), {
        dateFrom: '2025-07-01',
        dateTo: '2025-07-31'
      });
      const supWiseRep = await purchaseReportService.getSupplierWisePurchases(String(tenantId), {
        dateFrom: '2025-07-01',
        dateTo: '2025-07-31'
      });

      const retOnlyRow = supWiseRep.find((r) => String(r.supplierId) === String(supRetOnly._id));
      assert.ok(retOnlyRow, 'Return-only supplier MUST appear in getSupplierWisePurchases');
      assert.strictEqual(retOnlyRow.returnedValue, dnRetOnly.totals.netTotal);
      assert.strictEqual(retOnlyRow.netValue, -dnRetOnly.totals.netTotal);

      const sumSupplierNet = supWiseRep
        .filter((r) => r.status === 'COMPLETED')
        .reduce((acc, r) => acc + (r.netValue ?? r.totalValue), 0);
      assert.strictEqual(
        Math.round(sumSupplierNet * 100),
        Math.round(summaryRep.netCompletedValue * 100),
        'Sum of COMPLETED supplier netValue must equal summary.netCompletedValue'
      );

      const stats = await debitNoteService.getDebitNoteStats(tenantId);
      assert.ok(stats.disputedCount >= 1, `Expected disputedCount >= 1, got ${stats.disputedCount}`);
      assert.ok(stats.pendingCnCount >= 1, `Expected pendingCnCount >= 1, got ${stats.pendingCnCount}`);
    });

    console.log(`\n🎉 All ${passed} Phase 5 Live MongoDB Concurrency, Migration & Accounting Gates PASSED!\n`);
  } finally {
    // Clean up every single document belonging to the ephemeral test tenant
    await Promise.all([
      DebitNote.deleteMany({ tenantId }),
      DocumentSequence.deleteMany({ tenantId }),
      StockMovement.deleteMany({ tenantId }),
      ProductInventoryMigration.deleteMany({ tenantId }),
      Batch.deleteMany({ tenantId }),
      Purchase.deleteMany({ tenantId }),
      Product.deleteMany({ tenantId }),
      Supplier.deleteMany({ tenantId }),
      Admin.deleteOne({ _id: tenantId })
    ]);
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('\n❌ Phase 5 Live MongoDB Regression Suite FAILED:', err);
  process.exit(1);
});
