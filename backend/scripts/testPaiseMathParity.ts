/**
 * Phase 5 Zero-DB Parity, RBAC Middleware & Compliance Verification Suite
 *
 * Runs deterministically with ZERO database connection via:
 *   npx tsx scripts/testPaiseMathParity.ts
 *
 * Verifies:
 * 1. Bit-for-bit BigInt parity between backend/utils/paiseMath.ts and frontend/src/utils/paiseMath.js
 *    across boundary numbers, decimal strings, ₹100/3 splits, free-only, mixed paid+free,
 *    MAX_RUPEE_AMOUNT (₹99,999,999,999.99), and 250 randomized multi-step partial returns.
 * 2. Real Express requirePermission middleware enforcement for debitNotes RBAC:
 *    - inventory_manager: view/create ALLOWED, cancel & reconcile REJECTED (403)
 *    - legacy employee with purchases.view/create/cancel but NO debitNotes key:
 *      view/create/cancel allowed via fallback, reconcile REJECTED (403 — zero fallback!)
 *    - full_access & Admin: all 4 actions allowed.
 * 3. Static compliance scan: ZERO references to "Section 34(3)" or "34(3)" across all
 *    Debit Note backend/frontend files (commercial Purchase Return Debit Note only).
 * 4. Demo-mode session isolation check on frontend/src/demo/demoState.js.
 */

import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import {
  MAX_PAISE_BIGINT,
  MAX_RUPEE_AMOUNT,
  allocateLineReturnPaise,
  fromPaiseBigInt,
  proratePaiseBigInt,
  roundHalfAwayFromZeroDiv,
  toPaiseBigInt,
  zeroCumulativeReturnedPaise
} from '../utils/paiseMath';
import { computePurchaseItemsAndTotals } from '../services/purchaseInventoryService';

const { requirePermission } = require('../middleware/auth');
const { ROLE_PRESETS, PERMISSIONS_REGISTRY } = require('../utils/permissions');

let passed = 0;

async function runTest(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`  ✅ ${name}`);
}

function invokeMiddleware(mw: any, req: any): Promise<{ nextCalled: boolean; statusCode: number | null; body: any }> {
  return new Promise((resolve) => {
    let statusCode: number | null = null;
    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(body: any) {
        resolve({ nextCalled: false, statusCode, body });
      }
    };
    mw(req, res, () => {
      resolve({ nextCalled: true, statusCode: null, body: null });
    });
  });
}

async function main() {
  console.log('\n🔬 Running Phase 5 Zero-DB Parity, RBAC & Compliance Suite...\n');

  const frontendPaisePath = path.resolve(__dirname, '../../frontend/src/utils/paiseMath.js');
  const feMath: any = await import(pathToFileURL(frontendPaisePath).href);

  await runTest('1. Backend ↔ Frontend paiseMath constants & boundary conversions match bit-for-bit', () => {
    assert.strictEqual(feMath.MAX_PAISE_BIGINT, MAX_PAISE_BIGINT);
    assert.strictEqual(feMath.MAX_RUPEE_AMOUNT, MAX_RUPEE_AMOUNT);

    const values: Array<number | string> = [
      0,
      -0,
      0.01,
      -0.01,
      0.005,
      -0.005,
      1.005,
      -1.005,
      35.855,
      0.1 + 0.2,
      '12.345',
      '-12.345',
      '99999999999.99',
      '-99999999999.99',
      99_999_999_999.99,
      -99_999_999_999.99
    ];

    for (const v of values) {
      const be = toPaiseBigInt(v);
      const fe = feMath.toPaiseBigInt(v);
      assert.strictEqual(fe, be, `toPaiseBigInt mismatch for ${String(v)}`);
      assert.strictEqual(feMath.fromPaiseBigInt(fe), fromPaiseBigInt(be), `fromPaiseBigInt mismatch for ${String(v)}`);
    }

    // Signed division parity
    const divPairs: Array<[bigint, bigint]> = [
      [1n, 2n],
      [-1n, 2n],
      [1n, 3n],
      [2n, 3n],
      [-2n, 3n],
      [4n, 7n],
      [-4n, 7n],
      [MAX_PAISE_BIGINT, 3n]
    ];
    for (const [n, d] of divPairs) {
      assert.strictEqual(feMath.roundHalfAwayFromZeroDiv(n, d), roundHalfAwayFromZeroDiv(n, d));
      if (n >= 0n) {
        assert.strictEqual(feMath.proratePaiseBigInt(n, 1n, d), proratePaiseBigInt(n, 1n, d));
      }
    }
  });

  await runTest('2. Backend ↔ Frontend allocateLineReturn parity across 250 randomized partial returns (0n drift)', () => {
    let seed = 0x51a9c3d7;
    const rand = () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const gstSlabs = [0, 5, 12, 18, 28];

    for (let trial = 0; trial < 250; trial++) {
      const qty = 1 + Math.floor(rand() * 53);
      const purchaseRate = (1 + Math.floor(rand() * 1_500_000)) / 100;
      const discount = Math.floor(rand() * 4000) / 100;
      const gstPercent = gstSlabs[Math.floor(rand() * gstSlabs.length)];
      const isIGST = trial % 4 === 0;

      const computed = computePurchaseItemsAndTotals([
        {
          productId: '507f1f77bcf86cd799439011',
          quantity: qty,
          freeQuantity: trial % 5 === 0 ? 3 : 0,
          purchaseRate,
          discount,
          gstPercent
        }
      ]);
      const line: any = { ...computed.items[0] };
      if (isIGST) {
        line.igstAmount = line.gstAmount;
        line.cgstAmount = 0;
        line.sgstAmount = 0;
      }

      // Also check free-only parity (returnPaidQty = 0)
      const beFree = allocateLineReturnPaise({
        originalLine: line,
        prevReturned: zeroCumulativeReturnedPaise(),
        returnPaidQty: 0,
        isIGST
      });
      const feFree = feMath.allocateLineReturnPreview({
        originalLine: line,
        prevReturned: {},
        returnPaidQty: 0,
        isIGST
      });
      assert.deepStrictEqual(feFree.paise, beFree.paise);
      assert.deepStrictEqual(feFree.rupees, beFree.rupees);

      let bePrev = zeroCumulativeReturnedPaise();
      let fePrevSummary: Record<string, any> = {
        returnedPaid: 0,
        returnedSubtotalPaise: '0',
        returnedTaxablePaise: '0',
        returnedGstPaise: '0',
        returnedCgstPaise: '0'
      };
      let remaining = qty;

      while (remaining > 0) {
        const step = remaining === 1 ? 1 : 1 + Math.floor(rand() * Math.min(remaining, Math.max(1, Math.ceil(qty / 3))));
        const beRes = allocateLineReturnPaise({
          originalLine: line,
          prevReturned: bePrev,
          returnPaidQty: step,
          isIGST
        });
        const feRes = feMath.allocateLineReturnPreview({
          originalLine: line,
          prevReturned: fePrevSummary,
          returnPaidQty: step,
          isIGST
        });

        assert.deepStrictEqual(feRes.paise, beRes.paise, `trial ${trial}: BigInt paise mismatch`);
        assert.deepStrictEqual(feRes.rupees, beRes.rupees, `trial ${trial}: rupee preview mismatch`);

        bePrev = {
          paidQty: bePrev.paidQty + BigInt(step),
          subtotalPaise: bePrev.subtotalPaise + beRes.paise.subtotalPaise,
          discountPaise: bePrev.discountPaise + beRes.paise.discountPaise,
          taxablePaise: bePrev.taxablePaise + beRes.paise.taxablePaise,
          gstPaise: bePrev.gstPaise + beRes.paise.gstPaise,
          cgstPaise: bePrev.cgstPaise + beRes.paise.cgstPaise,
          sgstPaise: bePrev.sgstPaise + beRes.paise.sgstPaise,
          igstPaise: bePrev.igstPaise + beRes.paise.igstPaise,
          totalPaise: bePrev.totalPaise + beRes.paise.totalPaise
        };
        fePrevSummary = {
          returnedPaid: Number(bePrev.paidQty),
          returnedSubtotalPaise: bePrev.subtotalPaise.toString(),
          returnedTaxablePaise: bePrev.taxablePaise.toString(),
          returnedGstPaise: bePrev.gstPaise.toString(),
          returnedCgstPaise: bePrev.cgstPaise.toString()
        };
        remaining -= step;
      }
    }
  });

  await runTest('3. RBAC permissions & requirePermission middleware enforce dedicated debitNotes.reconcile boundary', async () => {
    assert.deepStrictEqual(PERMISSIONS_REGISTRY.debitNotes, ['view', 'create', 'cancel', 'reconcile']);
    assert.deepStrictEqual(ROLE_PRESETS.inventory_manager.debitNotes, {
      view: true,
      create: true,
      cancel: false,
      reconcile: false
    });
    assert.deepStrictEqual(ROLE_PRESETS.full_access.debitNotes, {
      view: true,
      create: true,
      cancel: true,
      reconcile: true
    });

    const toPermMap = (obj: Record<string, Record<string, boolean>>) =>
      new Map<string, Record<string, boolean>>(Object.entries(obj));

    // inventory_manager employee
    const invMgrReq = {
      userRole: 'employee',
      user: {
        rolePreset: 'inventory_manager',
        permissions: toPermMap(ROLE_PRESETS.inventory_manager)
      }
    };
    assert.strictEqual((await invokeMiddleware(requirePermission('debitNotes', 'view', 'purchases'), invMgrReq)).nextCalled, true);
    assert.strictEqual((await invokeMiddleware(requirePermission('debitNotes', 'create', 'purchases'), invMgrReq)).nextCalled, true);
    assert.strictEqual((await invokeMiddleware(requirePermission('debitNotes', 'cancel', 'purchases'), invMgrReq)).statusCode, 403);
    assert.strictEqual((await invokeMiddleware(requirePermission('debitNotes', 'reconcile'), invMgrReq)).statusCode, 403);

    // Legacy employee who had purchases.view/create/cancel before debitNotes module existed
    const legacyReq = {
      userRole: 'employee',
      user: {
        rolePreset: 'custom',
        permissions: toPermMap({
          purchases: { view: true, create: true, edit: true, cancel: true }
        })
      }
    };
    assert.strictEqual((await invokeMiddleware(requirePermission('debitNotes', 'view', 'purchases'), legacyReq)).nextCalled, true);
    assert.strictEqual((await invokeMiddleware(requirePermission('debitNotes', 'create', 'purchases'), legacyReq)).nextCalled, true);
    assert.strictEqual((await invokeMiddleware(requirePermission('debitNotes', 'cancel', 'purchases'), legacyReq)).nextCalled, true);
    // CRITICAL: Reconcile has ZERO fallback to purchases!
    assert.strictEqual((await invokeMiddleware(requirePermission('debitNotes', 'reconcile'), legacyReq)).statusCode, 403);

    // Admin always allowed
    const adminReq = { userRole: 'admin', user: { _id: 'admin1' } };
    assert.strictEqual((await invokeMiddleware(requirePermission('debitNotes', 'reconcile'), adminReq)).nextCalled, true);
  });

  await runTest('4. Static Legal/GST compliance scan: ZERO references to CGST Section 34(3) in code', () => {
    const repoRoot = path.resolve(__dirname, '../..');
    const filesToScan = [
      'backend/models/DebitNote.ts',
      'backend/services/debitNoteService.ts',
      'backend/controllers/debitNoteController.ts',
      'backend/controllers/debitNoteExportController.ts',
      'backend/routes/debitNotes.ts',
      'frontend/src/features/documentPrinting/renderers/DebitNoteDocument.jsx',
      'frontend/src/pages/DebitNotes/DebitNotesPage.jsx',
      'frontend/src/pages/DebitNotes/DebitNoteCreatePage.jsx',
      'frontend/src/pages/DebitNotes/DebitNoteViewPage.jsx',
      'frontend/src/pages/Suppliers/SupplierDetailsPage.jsx',
      'frontend/src/pages/Purchases/PurchaseDetailsPage.jsx',
      'frontend/src/demo/demoData.js',
      'frontend/src/demo/demoAdapter.js'
    ];

    const forbidden = /section\s*34\s*\(\s*3\s*\)|\b34\s*\(\s*3\s*\)/i;
    for (const rel of filesToScan) {
      const full = path.join(repoRoot, rel);
      const content = fs.readFileSync(full, 'utf8');
      assert.strictEqual(
        forbidden.test(content),
        false,
        `Forbidden CGST Section 34(3) reference detected in ${rel}`
      );
    }

    // Confirm commercial heading exists in DebitNoteDocument.jsx
    const docJsx = fs.readFileSync(
      path.join(repoRoot, 'frontend/src/features/documentPrinting/renderers/DebitNoteDocument.jsx'),
      'utf8'
    );
    assert.ok(docJsx.includes('PURCHASE RETURN DEBIT NOTE'), 'DebitNoteDocument must render PURCHASE RETURN DEBIT NOTE heading');
  });

  await runTest('5. Demo-mode tenant/session isolation check on demoState.js & demoAdapter.js', () => {
    const demoStatePath = path.resolve(__dirname, '../../frontend/src/demo/demoState.js');
    const demoAdapterPath = path.resolve(__dirname, '../../frontend/src/demo/demoAdapter.js');
    const demoStateContent = fs.readFileSync(demoStatePath, 'utf8');
    const demoAdapterContent = fs.readFileSync(demoAdapterPath, 'utf8');
    assert.ok(
      demoStateContent.includes('DEMO_SESSION_ID_KEY') && demoStateContent.includes('getDemoSessionId'),
      'demoState.js must isolate demo sessions with a unique session ID'
    );
    assert.ok(
      demoStateContent.includes('exitDemoMode') && demoStateContent.includes('localStorage.removeItem(DEMO_SESSION_ID_KEY)'),
      'demoState.js must clear DEMO_SESSION_ID_KEY on exitDemoMode'
    );
    assert.ok(
      demoAdapterContent.includes('getDemoSessionId'),
      'demoAdapter.js must scope mutable demo debit-note state per demoSessionId'
    );
  });

  console.log(`\n🎉 All ${passed} Phase 5 zero-DB parity, RBAC & compliance gates PASSED!\n`);
}

main().catch((err) => {
  console.error('\n❌ Phase 5 parity suite FAILED:', err);
  process.exit(1);
});
