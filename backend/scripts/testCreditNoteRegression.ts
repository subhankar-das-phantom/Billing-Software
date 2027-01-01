/**
 * Credit Notes v2.3 Live Non-Production MongoDB Replica-Set Regression & Concurrency Suite
 *
 * SAFETY GATE:
 * - Refuses to run unless BOTH:
 *     1. CLI flag `--confirm-non-prod` is explicitly passed.
 *     2. NODE_ENV !== 'production'.
 *     3. MONGODB_URI does not match known production cluster hostnames.
 * - Creates an ephemeral isolated tenant and removes EVERY created document in `finally`.
 *
 * Usage:
 *   npx tsx scripts/testCreditNoteRegression.ts --confirm-non-prod
 */

import assert from 'assert';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import mongoose from 'mongoose';
import { PassThrough } from 'stream';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

import DocumentSequence from '../models/DocumentSequence';
import Batch from '../models/Batch';
import StockMovement from '../models/StockMovement';
import ProductInventoryMigration from '../models/ProductInventoryMigration';
import { creditNoteService } from '../services/creditNoteService';
import { ensureProductMigratedToBatch, toggleBatchTracking } from '../services/inventoryService';
import { exportCreditNotes, generateSingleCreditNotePDF } from '../controllers/creditNoteExportController';

const Admin = require('../models/Admin');
const Customer = require('../models/Customer');
const Product = require('../models/Product');
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const { updateInvoice, updateInvoiceStatus, updateInvoiceTaxType } = require('../controllers/invoice/invoiceController');
const { getGstReport } = require('../controllers/gstReportController');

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
      console.error(`❌ ABORTED: MONGODB_URI matches protected production pattern (${pat}).`);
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

function invokeStreamController(controller: any, req: any): Promise<{ statusCode: number; headers: Record<string, string>; buffer: Buffer }> {
  return new Promise((resolve, reject) => {
    const stream = new PassThrough();
    const chunks: Buffer[] = [];
    let statusCode = 200;
    const headers: Record<string, string> = {};

    stream.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    stream.on('end', () => resolve({ statusCode, headers, buffer: Buffer.concat(chunks) }));
    stream.on('error', reject);

    const res: any = Object.assign(stream, {
      headersSent: false,
      status(code: number) {
        statusCode = code;
        return this;
      },
      setHeader(name: string, val: any) {
        headers[String(name).toLowerCase()] = String(val);
      },
      send(body: any) {
        this.headersSent = true;
        const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
        resolve({ statusCode, headers, buffer: buf });
      },
      json(body: any) {
        this.headersSent = true;
        resolve({ statusCode, headers, buffer: Buffer.from(JSON.stringify(body)) });
      }
    });

    Promise.resolve(controller(req, res, (err: any) => (err ? reject(err) : undefined))).catch(reject);
  });
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

async function createTestInvoice(params: {
  tenantId: mongoose.Types.ObjectId;
  adminDoc: any;
  customerDoc: any;
  invoiceNumber: string;
  invoiceDate?: Date;
  isIGST?: boolean;
  items: Array<{
    productDoc: any;
    quantitySold: number;
    freeQuantity?: number;
    ratePerUnit: number;
    schemeDiscount?: number;
    gstPercentage?: number;
    batchAllocations?: Array<{ batchId: mongoose.Types.ObjectId; batchNo: string; quantity: number; expiryDate?: Date | null }>;
  }>;
}) {
  const isIGST = Boolean(params.isIGST);
  let baseAmount = 0;
  let totalDiscount = 0;
  let totalTaxable = 0;
  let totalCGST = 0;
  let totalSGST = 0;
  let totalIGST = 0;
  let rawNet = 0;

  const builtItems = params.items.map((it) => {
    const qty = it.quantitySold;
    const free = it.freeQuantity || 0;
    const discPct = it.schemeDiscount || 0;
    const gstPct = it.gstPercentage ?? it.productDoc.gstPercentage ?? 12;
    const lineBase = r2(qty * it.ratePerUnit);
    const lineDisc = r2(lineBase * (discPct / 100));
    const lineTaxable = r2(lineBase - lineDisc);
    const lineGst = r2(lineTaxable * (gstPct / 100));
    const lineIgst = isIGST ? lineGst : 0;
    const lineCgst = isIGST ? 0 : r2(lineGst / 2);
    const lineSgst = isIGST ? 0 : r2(lineGst - lineCgst);
    const lineTotal = r2(lineTaxable + lineGst);

    baseAmount = r2(baseAmount + lineBase);
    totalDiscount = r2(totalDiscount + lineDisc);
    totalTaxable = r2(totalTaxable + lineTaxable);
    totalCGST = r2(totalCGST + lineCgst);
    totalSGST = r2(totalSGST + lineSgst);
    totalIGST = r2(totalIGST + lineIgst);
    rawNet = r2(rawNet + lineTotal);

    return {
      product: {
        _id: it.productDoc._id,
        productName: it.productDoc.productName,
        hsnCode: it.productDoc.hsnCode || '3004',
        pack: it.productDoc.pack || '1x10',
        gstPercentage: gstPct,
        newMRP: it.productDoc.newMRP || it.ratePerUnit * 1.3
      },
      quantitySold: qty,
      freeQuantity: free,
      ratePerUnit: it.ratePerUnit,
      schemeDiscount: discPct,
      baseAmount: lineBase,
      discountAmount: lineDisc,
      taxableAmount: lineTaxable,
      gstAmount: lineGst,
      cgstAmount: lineCgst,
      sgstAmount: lineSgst,
      igstAmount: lineIgst,
      totalAmount: lineTotal,
      batchAllocations: it.batchAllocations || []
    };
  });

  const netTotal = Math.round(rawNet);
  const roundOff = r2(netTotal - rawNet);

  const invoice = await Invoice.create({
    tenantId: params.tenantId,
    invoiceNumber: params.invoiceNumber,
    invoiceDate: params.invoiceDate || new Date(),
    customer: {
      _id: params.customerDoc._id,
      customerName: params.customerDoc.customerName,
      address: params.customerDoc.address || '',
      phone: params.customerDoc.phone || '',
      gstin: params.customerDoc.gstin || '',
      dlNo: params.customerDoc.dlNo || ''
    },
    distributor: {
      firmName: params.adminDoc.firmName,
      firmAddress: params.adminDoc.firmAddress,
      firmGSTIN: params.adminDoc.firmGSTIN,
      firmDL: params.adminDoc.firmDL || ''
    },
    paymentType: 'Credit',
    isIGST,
    status: 'Created',
    paymentStatus: 'Unpaid',
    paidAmount: 0,
    items: builtItems,
    totals: {
      baseAmount,
      totalDiscount,
      totalTaxable,
      totalGST: r2(totalCGST + totalSGST + totalIGST),
      totalCGST,
      totalSGST,
      totalIGST,
      rawNetTotal: rawNet,
      roundOff,
      netTotal
    },
    createdBy: { user: params.tenantId, userModel: 'Admin' }
  });

  await Customer.updateOne(
    { _id: params.customerDoc._id, tenantId: params.tenantId },
    { $inc: { outstandingBalance: netTotal, totalPurchases: netTotal, invoiceCount: 1 } }
  );

  return invoice;
}

async function main() {
  enforceSafetyGate();

  const uri = process.env.MONGODB_URI!;
  await mongoose.connect(uri);

  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  if (!hello.setName) {
    throw new Error('MongoDB deployment is not a replica set — transactions require a replica set.');
  }

  await Promise.all([
    CreditNote.createIndexes(),
    DocumentSequence.createIndexes(),
    Invoice.createIndexes(),
    StockMovement.createIndexes()
  ]);

  const runSuffix = crypto.randomBytes(4).toString('hex');
  const adminDoc = await Admin.create({
    email: `cn_reg_${runSuffix}@test.com`,
    password: 'TestPassword@2026',
    firmName: `CN Test Firm ${runSuffix}`,
    firmAddress: '101 Pharma Complex, Ahmedabad',
    firmPhone: '9999999999',
    firmGSTIN: '24ABCDE1234F1Z5',
    preferences: { enableBatchTracking: false }
  });
  const tenantId = adminDoc._id as mongoose.Types.ObjectId;
  const actor = { user: tenantId, userModel: 'Admin' as const };

  console.log(`\n🧪 Running Credit Notes v2.3 Live Non-Prod MongoDB Regression Suite (tenant=${tenantId})...\n`);

  try {
    const customer = await Customer.create({
      tenantId,
      customerName: `CN Test Pharmacy ${runSuffix}`,
      phone: '9876543210',
      address: 'CG Road, Ahmedabad',
      gstin: '24ZZZZZ9999Z1Z5',
      outstandingBalance: 0,
      totalPurchases: 0,
      invoiceCount: 0
    });

    const prodA = await Product.create({
      tenantId,
      productName: 'Dolo 650mg Test',
      hsnCode: '30049099',
      pack: '1x15 Tabs',
      newMRP: 35,
      rate: 10.4,
      gstPercentage: 12,
      currentStockQty: 100
    });

    const prodB = await Product.create({
      tenantId,
      productName: 'Scheme Augmentin Test',
      hsnCode: '30041030',
      pack: '1x10 Tabs',
      newMRP: 220,
      rate: 100,
      gstPercentage: 18,
      currentStockQty: 50
    });

    // ------------------------------------------------------------------
    // TEST 1: Anti-over-credit cumulative round-off cap (10 x 1-unit returns)
    // + schemeDiscount exact BigInt paise reconciliation
    // ------------------------------------------------------------------
    await test('1. 10x1-unit partial returns cap cumulative round-off at exact Invoice.totals.netTotal (zero ₹4 over-credit)', async () => {
      // 10 units * 10.40 = 104.00 taxable + 12% GST (12.48) = 116.48 raw -> rounded Invoice.totals.netTotal = 116.00
      // Naive 1-unit rounding: 10.40 * 1.12 = 11.648 -> ₹12 x 10 = ₹120 (₹4 over-credit exploit!)
      const inv = await createTestInvoice({
        tenantId,
        adminDoc,
        customerDoc: customer,
        invoiceNumber: `INV-${runSuffix}-01`,
        items: [{ productDoc: prodA, quantitySold: 10, ratePerUnit: 10.4, gstPercentage: 12 }]
      });
      assert.strictEqual(inv.totals.netTotal, 116);

      let sumNetTotal = 0;
      let sumTaxable = 0;
      let sumGst = 0;

      for (let i = 0; i < 10; i++) {
        const res = await creditNoteService.createCreditNote(
          tenantId,
          {
            invoiceId: String(inv._id),
            reasonCategory: 'DAMAGED',
            reason: `Partial return #${i + 1}`,
            items: [{ invoiceItemId: String(inv.items[0]._id), productId: String(prodA._id), quantityReturned: 1 }]
          },
          actor
        );
        assert.strictEqual(Number.isInteger(res.creditNote.totals.netTotal), true, 'Each CN netTotal must be whole rupees');
        sumNetTotal += res.creditNote.totals.netTotal;
        sumTaxable = r2(sumTaxable + res.creditNote.totals.totalTaxable);
        sumGst = r2(sumGst + res.creditNote.totals.totalGST);
      }

      assert.strictEqual(sumNetTotal, 116, `Cumulative 10x1 CN netTotal must equal exact Invoice ₹116, got ₹${sumNetTotal}`);
      assert.strictEqual(sumTaxable, 104, `Cumulative taxable must equal ₹104.00, got ₹${sumTaxable}`);
      assert.strictEqual(sumGst, 12.48, `Cumulative GST must equal ₹12.48, got ₹${sumGst}`);

      // 11th unit must be rejected 400
      await expectReject(
        () =>
          creditNoteService.createCreditNote(
            tenantId,
            {
              invoiceId: String(inv._id),
              items: [{ invoiceItemId: String(inv.items[0]._id), productId: String(prodA._id), quantityReturned: 1 }]
            },
            actor
          ),
        400,
        'Over-return 11th unit rejection'
      );

      // Verify Invoice paymentStatus auto-updated to Paid and activeCreditNoteCount === 10
      const updatedInv = await Invoice.findById(inv._id).lean();
      assert.strictEqual(updatedInv.activeCreditNoteCount, 10);
      assert.strictEqual(updatedInv.paymentStatus, 'Paid');

      // Verify schemeDiscount exact reconciliation (3 units @ ₹100, 10% disc -> 270 taxable, 48.60 GST, 319 net)
      const invDisc = await createTestInvoice({
        tenantId,
        adminDoc,
        customerDoc: customer,
        invoiceNumber: `INV-${runSuffix}-DISC`,
        items: [{ productDoc: prodB, quantitySold: 3, ratePerUnit: 100, schemeDiscount: 10, gstPercentage: 18 }]
      });
      assert.strictEqual(invDisc.totals.netTotal, 319);
      let discNet = 0;
      let discDiscount = 0;
      for (let i = 0; i < 3; i++) {
        const res = await creditNoteService.createCreditNote(
          tenantId,
          {
            invoiceId: String(invDisc._id),
            items: [{ invoiceItemId: String(invDisc.items[0]._id), productId: String(prodB._id), quantityReturned: 1 }]
          },
          actor
        );
        discNet += res.creditNote.totals.netTotal;
        discDiscount = r2(discDiscount + res.creditNote.totals.totalDiscount);
      }
      assert.strictEqual(discNet, 319, 'Scheme-discounted invoice full partial return must reconcile exact ₹319');
      assert.strictEqual(discDiscount, 30, 'Scheme discount must reconcile exact ₹30.00');
    });

    // ------------------------------------------------------------------
    // TEST 2: Free-only & mixed paid+free sales returns
    // ------------------------------------------------------------------
    await test('2. Free-only & mixed paid+free returns restore physical stock without valuing free units commercially', async () => {
      const inv = await createTestInvoice({
        tenantId,
        adminDoc,
        customerDoc: customer,
        invoiceNumber: `INV-${runSuffix}-FREE`,
        items: [{ productDoc: prodB, quantitySold: 5, freeQuantity: 2, ratePerUnit: 100, gstPercentage: 18 }]
      });
      const stockBefore = (await Product.findById(prodB._id).lean()).currentStockQty;
      const custBalBefore = (await Customer.findById(customer._id).lean()).outstandingBalance;

      // Free-only return: 0 paid + 1 free
      const freeOnly = await creditNoteService.createCreditNote(
        tenantId,
        {
          invoiceId: String(inv._id),
          reasonCategory: 'EXCESS_STOCK',
          items: [{ invoiceItemId: String(inv.items[0]._id), productId: String(prodB._id), quantityReturned: 0, freeQuantityReturned: 1 }]
        },
        actor
      );
      assert.strictEqual(freeOnly.creditNote.totals.netTotal, 0);
      assert.strictEqual(freeOnly.creditNote.hasFreeUnitGstReview, true);
      assert.strictEqual(freeOnly.creditNote.items[0].freeUnitTaxTreatment, 'PROPORTIONAL_GST_REVIEW_REQUIRED');
      assert.strictEqual(freeOnly.creditNote.items[0].physicalQuantityReturned, 1);

      const stockAfterFree = (await Product.findById(prodB._id).lean()).currentStockQty;
      const custBalAfterFree = (await Customer.findById(customer._id).lean()).outstandingBalance;
      assert.strictEqual(stockAfterFree, stockBefore + 1, 'Free-only return must restore +1 physical stock');
      assert.strictEqual(custBalAfterFree, custBalBefore, 'Free-only return must not change customer balance');

      // Mixed paid + free return: 2 paid + 1 free -> +3 stock, financial credit only on 2 paid units (2 * 118 = 236)
      const mixed = await creditNoteService.createCreditNote(
        tenantId,
        {
          invoiceId: String(inv._id),
          items: [{ invoiceItemId: String(inv.items[0]._id), productId: String(prodB._id), quantityReturned: 2, freeQuantityReturned: 1 }]
        },
        actor
      );
      assert.strictEqual(mixed.creditNote.items[0].physicalQuantityReturned, 3);
      assert.strictEqual(mixed.creditNote.totals.netTotal, 236, 'Mixed return must value strictly 2 paid units (₹236)');
      assert.strictEqual((await Product.findById(prodB._id).lean()).currentStockQty, stockAfterFree + 3);

      // Exceeding free quantity rejected 400
      await expectReject(
        () =>
          creditNoteService.createCreditNote(
            tenantId,
            {
              invoiceId: String(inv._id),
              items: [{ invoiceItemId: String(inv.items[0]._id), productId: String(prodB._id), quantityReturned: 0, freeQuantityReturned: 1 }]
            },
            actor
          ),
        400,
        'Over-return free quantity rejection'
      );
    });

    // ------------------------------------------------------------------
    // TEST 3: Fingerprinted idempotency (reordered items -> replay; mutated -> 409)
    // ------------------------------------------------------------------
    await test('3. Fingerprinted createRequestId idempotency (same payload -> replay; mutated -> 409 Conflict)', async () => {
      const inv = await createTestInvoice({
        tenantId,
        adminDoc,
        customerDoc: customer,
        invoiceNumber: `INV-${runSuffix}-IDEMP`,
        items: [
          { productDoc: prodA, quantitySold: 5, ratePerUnit: 20, gstPercentage: 12 },
          { productDoc: prodB, quantitySold: 5, ratePerUnit: 100, gstPercentage: 18 }
        ]
      });
      const reqId = `cn-idem-${runSuffix}`;
      const stockABefore = (await Product.findById(prodA._id).lean()).currentStockQty;

      const first = await creditNoteService.createCreditNote(
        tenantId,
        {
          invoiceId: String(inv._id),
          createRequestId: reqId,
          reasonCategory: 'DAMAGED',
          items: [
            { invoiceItemId: String(inv.items[0]._id), productId: String(prodA._id), quantityReturned: 2 },
            { invoiceItemId: String(inv.items[1]._id), productId: String(prodB._id), quantityReturned: 1 }
          ]
        },
        actor
      );
      assert.strictEqual(first.replayed, false);

      // Replay with reversed item ordering -> exact same SHA-256 fingerprint -> idempotent replay
      const replay = await creditNoteService.createCreditNote(
        tenantId,
        {
          invoiceId: String(inv._id),
          createRequestId: reqId,
          reasonCategory: 'DAMAGED',
          items: [
            { invoiceItemId: String(inv.items[1]._id), productId: String(prodB._id), quantityReturned: 1 },
            { invoiceItemId: String(inv.items[0]._id), productId: String(prodA._id), quantityReturned: 2 }
          ]
        },
        actor
      );
      assert.strictEqual(replay.replayed, true);
      assert.strictEqual(String(replay.creditNote._id), String(first.creditNote._id));
      assert.strictEqual((await Product.findById(prodA._id).lean()).currentStockQty, stockABefore + 2, 'Replay must not double-restore stock');

      // Mutated payload with same createRequestId -> 409 Conflict
      await expectReject(
        () =>
          creditNoteService.createCreditNote(
            tenantId,
            {
              invoiceId: String(inv._id),
              createRequestId: reqId,
              reasonCategory: 'DAMAGED',
              items: [{ invoiceItemId: String(inv.items[0]._id), productId: String(prodA._id), quantityReturned: 3 }]
            },
            actor
          ),
        409,
        'Mutated idempotency payload conflict'
      );
    });

    // ------------------------------------------------------------------
    // TEST 4: First-in-FY concurrent sequence allocation + zero gap on abort
    // ------------------------------------------------------------------
    await test('4. First-in-FY concurrent sequence allocation (5 parallel CNs) & zero gap on aborted CN', async () => {
      // Use a distinct FY date (e.g. 2024-06-15 -> FY 2024-25) so sequence doc is brand new
      const fyDate = '2024-06-15';
      const parallelInvoices = await Promise.all(
        Array.from({ length: 5 }, (_, idx) =>
          createTestInvoice({
            tenantId,
            adminDoc,
            customerDoc: customer,
            invoiceNumber: `INV-${runSuffix}-SEQ-${idx}`,
            invoiceDate: new Date('2024-06-10T10:00:00.000Z'),
            items: [{ productDoc: prodA, quantitySold: 2, ratePerUnit: 50, gstPercentage: 12 }]
          })
        )
      );

      const results = await Promise.all(
        parallelInvoices.map((inv) =>
          creditNoteService.createCreditNote(
            tenantId,
            {
              invoiceId: String(inv._id),
              creditNoteDate: fyDate,
              items: [{ invoiceItemId: String(inv.items[0]._id), productId: String(prodA._id), quantityReturned: 1 }]
            },
            actor
          )
        )
      );
      const numbers = results.map((r) => r.creditNote.creditNoteNumber).sort();
      assert.deepStrictEqual(numbers, [
        'CN-2024-25-0001',
        'CN-2024-25-0002',
        'CN-2024-25-0003',
        'CN-2024-25-0004',
        'CN-2024-25-0005'
      ]);

      // Failed attempt (over-return) must NOT consume sequence 0006
      await expectReject(
        () =>
          creditNoteService.createCreditNote(
            tenantId,
            {
              invoiceId: String(parallelInvoices[0]._id),
              creditNoteDate: fyDate,
              items: [{ invoiceItemId: String(parallelInvoices[0].items[0]._id), productId: String(prodA._id), quantityReturned: 99 }]
            },
            actor
          ),
        400,
        'Aborted CN should not advance sequence'
      );

      const nextValid = await creditNoteService.createCreditNote(
        tenantId,
        {
          invoiceId: String(parallelInvoices[0]._id),
          creditNoteDate: fyDate,
          items: [{ invoiceItemId: String(parallelInvoices[0].items[0]._id), productId: String(prodA._id), quantityReturned: 1 }]
        },
        actor
      );
      assert.strictEqual(nextValid.creditNote.creditNoteNumber, 'CN-2024-25-0006', 'Sequence must have zero gaps after aborted CN');
    });

    // ------------------------------------------------------------------
    // TEST 5: Parent Invoice concurrency matrix (double CN, cancel guard, IGST lock, race)
    // ------------------------------------------------------------------
    await test('5. Parent Invoice concurrency matrix (double CN over-return blocked, cancel & IGST locked, CN vs Cancel race serialized)', async () => {
      const inv = await createTestInvoice({
        tenantId,
        adminDoc,
        customerDoc: customer,
        invoiceNumber: `INV-${runSuffix}-CONC`,
        items: [{ productDoc: prodA, quantitySold: 10, ratePerUnit: 50, gstPercentage: 12 }]
      });

      // Concurrent 6 + 6 against 10 sold -> exactly 1 succeeds, 1 fails 400
      const settled = await Promise.allSettled([
        creditNoteService.createCreditNote(
          tenantId,
          {
            invoiceId: String(inv._id),
            items: [{ invoiceItemId: String(inv.items[0]._id), productId: String(prodA._id), quantityReturned: 6 }]
          },
          actor
        ),
        creditNoteService.createCreditNote(
          tenantId,
          {
            invoiceId: String(inv._id),
            items: [{ invoiceItemId: String(inv.items[0]._id), productId: String(prodA._id), quantityReturned: 6 }]
          },
          actor
        )
      ]);
      const okCount = settled.filter((s) => s.status === 'fulfilled').length;
      const failCount = settled.filter((s) => s.status === 'rejected').length;
      assert.strictEqual(okCount, 1, 'Exactly one concurrent 6-unit return may succeed');
      assert.strictEqual(failCount, 1, 'Second concurrent 6-unit return must fail');

      // Cancelling invoice with active CN must fail 409
      const cancelRes = await invokeController(updateInvoiceStatus, {
        params: { id: String(inv._id) },
        body: { status: 'Cancelled' },
        admin: adminDoc,
        user: adminDoc,
        userRole: 'admin',
        userModel: 'Admin'
      });
      assert.strictEqual(cancelRes.statusCode, 409, 'Cancelling invoice with active CN must reject 409');

      // Toggling IGST on invoice with active CN must fail 400
      const igstRes = await invokeController(updateInvoiceTaxType, {
        params: { id: String(inv._id) },
        body: { isIGST: true },
        admin: adminDoc,
        user: adminDoc,
        userRole: 'admin',
        userModel: 'Admin'
      });
      assert.strictEqual(igstRes.statusCode, 400, 'Toggling IGST on invoice with active CN must reject 400');

      // Editing invoice line items with active CN must fail 409 (prevents invoiceItemId orphaning)
      const editRes = await invokeController(updateInvoice, {
        params: { id: String(inv._id) },
        body: {
          items: [{ productId: String(prodA._id), quantitySold: 10, ratePerUnit: 50 }]
        },
        admin: adminDoc,
        user: adminDoc,
        userRole: 'admin',
        userModel: 'Admin'
      });
      assert.strictEqual(editRes.statusCode, 409, 'Editing invoice with active CN must reject 409');

      // Concurrent CN create vs Invoice Cancel race on fresh invoice -> strictly serialized, NEVER both succeed
      const invRace = await createTestInvoice({
        tenantId,
        adminDoc,
        customerDoc: customer,
        invoiceNumber: `INV-${runSuffix}-RACE`,
        items: [{ productDoc: prodA, quantitySold: 4, ratePerUnit: 50, gstPercentage: 12 }]
      });
      const [cnRace, cancelRace] = await Promise.allSettled([
        creditNoteService.createCreditNote(
          tenantId,
          {
            invoiceId: String(invRace._id),
            items: [{ invoiceItemId: String(invRace.items[0]._id), productId: String(prodA._id), quantityReturned: 2 }]
          },
          actor
        ),
        invokeController(updateInvoiceStatus, {
          params: { id: String(invRace._id) },
          body: { status: 'Cancelled' },
          admin: adminDoc,
          user: adminDoc,
          userRole: 'admin',
          userModel: 'Admin'
        })
      ]);
      const cnSucceeded = cnRace.status === 'fulfilled';
      const cancelSucceeded = cancelRace.status === 'fulfilled' && cancelRace.value.statusCode === 200;
      assert.strictEqual(
        cnSucceeded && cancelSucceeded,
        false,
        'CN creation and Invoice cancellation MUST NEVER both succeed simultaneously'
      );
      assert.strictEqual(
        cnSucceeded || cancelSucceeded,
        true,
        'Exactly one of CN create or Invoice cancel must succeed'
      );
    });

    // ------------------------------------------------------------------
    // TEST 6: Atomic Cancellation, Double-Cancel Guard, Resale Stock Guard,
    // and 4-Quadrant BATCH -> FREE -> Cancel Migration Safety
    // ------------------------------------------------------------------
    await test('6. Atomic cancellation, double-cancel guard, resale stock guard, & 4-quadrant BATCH->FREE->Cancel safety', async () => {
      const inv = await createTestInvoice({
        tenantId,
        adminDoc,
        customerDoc: customer,
        invoiceNumber: `INV-${runSuffix}-CANCEL`,
        items: [{ productDoc: prodB, quantitySold: 4, ratePerUnit: 100, gstPercentage: 18 }]
      });

      const stockBefore = (await Product.findById(prodB._id).lean()).currentStockQty;
      const balBefore = (await Customer.findById(customer._id).lean()).outstandingBalance;

      const created = await creditNoteService.createCreditNote(
        tenantId,
        {
          invoiceId: String(inv._id),
          reason: 'Testing atomic cancellation',
          items: [{ invoiceItemId: String(inv.items[0]._id), productId: String(prodB._id), quantityReturned: 2 }]
        },
        actor
      );
      const cnId = String(created.creditNote._id);
      assert.strictEqual((await Product.findById(prodB._id).lean()).currentStockQty, stockBefore + 2);
      assert.strictEqual(r2((await Customer.findById(customer._id).lean()).outstandingBalance), r2(balBefore - created.creditNote.totals.netTotal));

      // Double concurrent cancel -> exactly 1 succeeds, 1 fails
      const doubleCancel = await Promise.allSettled([
        creditNoteService.cancelCreditNote(tenantId, cnId, 'Accidental entry', actor),
        creditNoteService.cancelCreditNote(tenantId, cnId, 'Accidental entry', actor)
      ]);
      assert.strictEqual(doubleCancel.filter((r) => r.status === 'fulfilled').length, 1, 'Exactly one cancel succeeds');
      assert.strictEqual(doubleCancel.filter((r) => r.status === 'rejected').length, 1, 'Second concurrent cancel fails');

      assert.strictEqual((await Product.findById(prodB._id).lean()).currentStockQty, stockBefore, 'Stock must return to exact pre-CN level');
      assert.strictEqual(r2((await Customer.findById(customer._id).lean()).outstandingBalance), r2(balBefore), 'Customer balance restored exactly');

      // Reversal movement recorded with creditNoteId + sourceMovementId
      const revMov = await StockMovement.findOne({
        tenantId,
        creditNoteId: created.creditNote._id,
        type: 'SALE_RETURN_REVERSAL'
      }).lean();
      assert.ok(revMov, 'SALE_RETURN_REVERSAL movement must exist');
      assert.ok(revMov!.sourceMovementId, 'Reversal movement must link sourceMovementId');

      // Regression guard (Product.stockHistory enum): subsequent Product.save() must succeed without ValidationError
      const prodBDoc = await Product.findById(prodB._id);
      assert.ok(prodBDoc, 'Product document must exist');
      assert.ok(
        Array.isArray(prodBDoc.stockHistory) && prodBDoc.stockHistory.some((h: any) => h.type === 'sales_return_reversal'),
        'Product.stockHistory must contain sales_return_reversal entry'
      );
      prodBDoc.hsnCode = '3004';
      await prodBDoc.save();

      // IGST toggle is now unlocked again after cancellation!
      const igstUnlocked = await invokeController(updateInvoiceTaxType, {
        params: { id: String(inv._id) },
        body: { isIGST: true },
        admin: adminDoc,
        user: adminDoc,
        userRole: 'admin',
        userModel: 'Admin'
      });
      assert.strictEqual(igstUnlocked.statusCode, 200, 'IGST toggle must unlock once active CNs drop to 0');

      // Resale guard: create CN restoring 3 units, then consume stock below 3 -> cancel must fail 409
      const prodLow = await Product.create({
        tenantId,
        productName: 'Low Stock Resale Test',
        hsnCode: '3004',
        newMRP: 50,
        rate: 40,
        gstPercentage: 12,
        currentStockQty: 0
      });
      const invLow = await createTestInvoice({
        tenantId,
        adminDoc,
        customerDoc: customer,
        invoiceNumber: `INV-${runSuffix}-RESALE`,
        items: [{ productDoc: prodLow, quantitySold: 3, ratePerUnit: 40, gstPercentage: 12 }]
      });
      const cnLow = await creditNoteService.createCreditNote(
        tenantId,
        {
          invoiceId: String(invLow._id),
          items: [{ invoiceItemId: String(invLow.items[0]._id), productId: String(prodLow._id), quantityReturned: 3 }]
        },
        actor
      );
      // Simulate reselling 2 of the 3 returned units (leaving only 1 in stock)
      await Product.updateOne({ _id: prodLow._id }, { $set: { currentStockQty: 1 } });
      await expectReject(
        () => creditNoteService.cancelCreditNote(tenantId, String(cnLow.creditNote._id), 'Try cancel after resale', actor),
        409,
        'Cancel CN when returned stock was resold must reject 409'
      );
      assert.strictEqual((await CreditNote.findById(cnLow.creditNote._id).lean()).status, 'ISSUED', 'Failed cancel must leave CN ISSUED');

      // 4-Quadrant BATCH -> FREE -> Cancel Migration Safety
      await toggleBatchTracking(String(tenantId), true);
      const prodBatch = await Product.create({
        tenantId,
        productName: 'Batch Migration Test Syrup',
        hsnCode: '3004',
        newMRP: 120,
        rate: 80,
        gstPercentage: 12,
        batchNo: 'MIG-B01',
        expiryDate: new Date('2028-09-30T00:00:00.000Z'),
        currentStockQty: 10
      });
      // Properly migrate product into BATCH mode via the authoritative migration service
      await ensureProductMigratedToBatch(tenantId, prodBatch._id);
      const originBatch = await Batch.findOne({ tenantId, productId: prodBatch._id, isActive: true });
      assert.ok(originBatch, 'ensureProductMigratedToBatch must create an active batch');
      assert.strictEqual(originBatch!.remainingQty, 10);
      const invBatch = await createTestInvoice({
        tenantId,
        adminDoc,
        customerDoc: customer,
        invoiceNumber: `INV-${runSuffix}-BATCH`,
        items: [
          {
            productDoc: prodBatch,
            quantitySold: 4,
            ratePerUnit: 80,
            gstPercentage: 12,
            batchAllocations: [
              {
                batchId: originBatch._id,
                batchNo: 'MIG-B01',
                quantity: 4,
                expiryDate: originBatch.expiryDate
              }
            ]
          }
        ]
      });
      // Issue CN in BATCH mode -> restores +4 into originBatch (remainingQty 10 -> 14)
      const cnBatch = await creditNoteService.createCreditNote(
        tenantId,
        {
          invoiceId: String(invBatch._id),
          items: [{ invoiceItemId: String(invBatch.items[0]._id), productId: String(prodBatch._id), quantityReturned: 4 }]
        },
        actor
      );
      assert.strictEqual((await Batch.findById(originBatch._id).lean())!.remainingQty, 14);
      assert.strictEqual(cnBatch.creditNote.items[0].stockRestorations[0].restorationStrategy, 'ORIGINAL_BATCH');

      // Now disable batch tracking (BATCH -> FREE migration)
      await toggleBatchTracking(String(tenantId), false);
      const migratedProd = await Product.findById(prodBatch._id).lean();
      assert.strictEqual(migratedProd.currentStockQty, 14, 'Migration BATCH->FREE should carry 14 units to Product.currentStockQty');
      assert.strictEqual((await Batch.findById(originBatch._id).lean())!.isActive, false, 'Migration must deactivate origin batch');

      // Cancel CN while in FREE mode -> must deduct 4 from FREE stock (14 -> 10) and NEVER resurrect originBatch!
      await creditNoteService.cancelCreditNote(tenantId, String(cnBatch.creditNote._id), 'Cancel after BATCH->FREE migration', actor);
      assert.strictEqual((await Product.findById(prodBatch._id).lean()).currentStockQty, 10, 'Cancel in FREE mode must deduct 4 from FREE stock');
      assert.strictEqual((await Batch.findById(originBatch._id).lean())!.isActive, false, 'Deactivated batch MUST NEVER be resurrected');
    });

    // ------------------------------------------------------------------
    // TEST 7: Statutory CGST Section 34(1) GST Report Deduction + Register Stats & Exports
    // ------------------------------------------------------------------
    await test('7. Statutory GST Report (Sec. 34(1)) deducts ISSUED CNs per slab, restores on CANCEL, & CSV/PDF exports succeed', async () => {
      // Pick an isolated date range (2025-07-01 .. 2025-07-31) with zero other test invoices
      const invDate = new Date('2025-07-10T06:00:00.000Z');
      const cnDate = '2025-07-15';
      const invGst = await createTestInvoice({
        tenantId,
        adminDoc,
        customerDoc: customer,
        invoiceNumber: `INV-${runSuffix}-GST`,
        invoiceDate: invDate,
        items: [{ productDoc: prodB, quantitySold: 10, ratePerUnit: 100, gstPercentage: 18 }]
      }); // Taxable 1000, GST 180, Total 1180

      const fetchGst = () =>
        invokeController(getGstReport, {
          query: { startDate: '2025-07-01', endDate: '2025-07-31' },
          admin: adminDoc,
          user: adminDoc,
          userRole: 'admin',
          userModel: 'Admin'
        });

      const beforeRes = await fetchGst();
      assert.strictEqual(beforeRes.statusCode, 200);
      assert.strictEqual(beforeRes.body.slabs[18].taxable, 1000);
      assert.strictEqual(beforeRes.body.slabs[18].totalGst, 180);
      assert.strictEqual(beforeRes.body.slabs[18].sales, 1180);

      // Issue Credit Note for 4 units (Taxable 400, GST 72, Net 472)
      const cnGst = await creditNoteService.createCreditNote(
        tenantId,
        {
          invoiceId: String(invGst._id),
          creditNoteDate: cnDate,
          reasonCategory: 'QUALITY_ISSUE',
          reason: 'GST slab deduction check',
          items: [{ invoiceItemId: String(invGst.items[0]._id), productId: String(prodB._id), quantityReturned: 4 }]
        },
        actor
      );

      const afterIssueRes = await fetchGst();
      assert.strictEqual(afterIssueRes.statusCode, 200);
      assert.strictEqual(afterIssueRes.body.slabs[18].taxable, 600, 'GST slab taxable must deduct ISSUED CN (1000 - 400)');
      assert.strictEqual(afterIssueRes.body.slabs[18].totalGst, 108, 'GST slab totalGst must deduct ISSUED CN (180 - 72)');
      assert.strictEqual(afterIssueRes.body.slabs[18].sales, 708, 'GST slab net sales must deduct ISSUED CN (1180 - 472)');
      assert.strictEqual(afterIssueRes.body.creditNoteStats.count, 1);
      assert.strictEqual(afterIssueRes.body.creditNoteStats.totalAmount, 472);

      // Verify Single CN PDF download starts with %PDF-
      const pdfRes = await invokeStreamController(generateSingleCreditNotePDF, {
        params: { id: String(cnGst.creditNote._id) },
        admin: adminDoc,
        user: adminDoc,
        userRole: 'admin',
        userModel: 'Admin'
      });
      assert.strictEqual(pdfRes.statusCode, 200);
      assert.ok(pdfRes.buffer.subarray(0, 5).toString('utf8') === '%PDF-', 'Single CN PDF must output valid %PDF- binary');

      // Cancel the Credit Note -> GST Report must immediately restore back to 1000 / 180 / 1180
      await creditNoteService.cancelCreditNote(tenantId, String(cnGst.creditNote._id), 'Restore GST slab verification', actor);

      const afterCancelRes = await fetchGst();
      assert.strictEqual(afterCancelRes.statusCode, 200);
      assert.strictEqual(afterCancelRes.body.slabs[18].taxable, 1000, 'GST slab must restore after CN cancellation');
      assert.strictEqual(afterCancelRes.body.slabs[18].totalGst, 180);
      assert.strictEqual(afterCancelRes.body.creditNoteStats.count, 0);

      // Streaming CSV export includes CANCELLED row for audit history while summary excludes cancelled total
      const csvRes = await invokeStreamController(exportCreditNotes, {
        query: { format: 'csv', startDate: '2025-07-01', endDate: '2025-07-31', status: 'all' },
        admin: adminDoc,
        user: adminDoc,
        userRole: 'admin',
        userModel: 'Admin'
      });
      assert.strictEqual(csvRes.statusCode, 200);
      const csvText = csvRes.buffer.toString('utf8');
      assert.ok(csvText.includes(cnGst.creditNote.creditNoteNumber), 'CSV export must retain cancelled CN in audit register');
      assert.ok(csvText.includes('CANCELLED'), 'CSV export must show CANCELLED status');

      // Register stats Decimal128 aggregation sanity check
      const stats = await creditNoteService.getCreditNoteStats(tenantId);
      assert.ok(stats.issuedCount >= 1, 'Stats must report issued Credit Notes');
      assert.ok(stats.cancelledCount >= 2, 'Stats must report cancelled Credit Notes');
      assert.ok(stats.totalCreditedValue > 0, 'Stats totalCreditedValue must be positive');
    });

    console.log(`\n🎉 ALL ${passed}/7 Credit Notes v2.3 live regression & concurrency suites PASSED!\n`);
  } finally {
    // Clean up every ephemeral document created for this isolated test tenant
    await Promise.all([
      CreditNote.deleteMany({ tenantId }),
      Invoice.deleteMany({ tenantId }),
      StockMovement.deleteMany({ tenantId }),
      Batch.deleteMany({ tenantId }),
      ProductInventoryMigration.deleteMany({ tenantId }),
      DocumentSequence.deleteMany({ tenantId }),
      Product.deleteMany({ tenantId }),
      Customer.deleteMany({ tenantId }),
      Admin.deleteOne({ _id: tenantId })
    ]);
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('❌ Credit Notes v2.3 regression suite FAILED:', err);
  process.exit(1);
});
