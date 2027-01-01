/**
 * Phase 1 Pure Unit & Property-Based Verification Suite: paiseMath.ts
 * Zero database access — runs deterministically anywhere via `npx tsx scripts/testPaiseMath.ts`.
 *
 * Verifies:
 * 1. Decimal-string parsing, 32-char DoS guard, scientific/exponent rejection, NaN/Infinity/overflow rejection.
 * 2. Numeric DB compatibility via toFixed(6) at MAX_RUPEE_AMOUNT, negative bounds, and rounding boundaries.
 * 3. Exact signed HALF_AWAY_FROM_ZERO BigInt division across even & odd denominators.
 * 4. Exact ₹100 / 3 partial return reconciliation (₹33.33 + ₹33.34 + ₹33.33 === ₹100.00).
 * 5. 1,000 randomized multi-step partial return partitions proving 0n paise cumulative drift across all 8 fields
 *    AND per-voucher accounting identity (total === taxable + gst, subtotal - discount === taxable, cgst + sgst + igst === gst).
 * 6. Free-only (0n monetary) and mixed paid+free return allocation rules.
 * 7. All 3 purchase-line reconciliation invariant failures (fail-closed 409).
 * 8. IST Financial Year & UTC midnight boundary accuracy (Mar 31 vs Apr 1 IST).
 */

import assert from 'assert';
import {
  FinancialValidationError,
  MAX_DECIMAL_STRING_LENGTH,
  MAX_PAISE_BIGINT,
  MAX_RUPEE_AMOUNT,
  allocateLineReturnPaise,
  assertOriginalPurchaseLineReconciles,
  decimal128ToPaiseBigInt,
  fromPaiseBigInt,
  getISTDateKey,
  getIndianFinancialYear,
  paiseToDecimalString,
  parseDecimalStringToPaiseBigInt,
  parseISTDateBoundary,
  proratePaiseBigInt,
  roundHalfAwayFromZeroDiv,
  toPaiseBigInt,
  zeroCumulativeReturnedPaise
} from '../utils/paiseMath';
import { computePurchaseItemsAndTotals } from '../services/purchaseInventoryService';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✅ ${name}`);
}

function assertThrowsStatus(fn: () => void, expectedStatus?: number, label = '') {
  let threw = false;
  try {
    fn();
  } catch (err: any) {
    threw = true;
    if (expectedStatus !== undefined) {
      assert.strictEqual(
        err.statusCode,
        expectedStatus,
        `${label}: expected statusCode ${expectedStatus}, got ${err.statusCode} (${err.message})`
      );
    }
  }
  assert.strictEqual(threw, true, `${label}: expected function to throw`);
}

console.log('\n🔬 Running Phase 1 paiseMath.ts Unit & Property-Based Suite...\n');

test('1. DoS length guard (> 32 chars) rejects before regex/BigInt construction', () => {
  const longStr = '1'.repeat(MAX_DECIMAL_STRING_LENGTH + 1);
  assertThrowsStatus(() => parseDecimalStringToPaiseBigInt(longStr), 400, '33-char string');
  assertThrowsStatus(() => parseDecimalStringToPaiseBigInt('0.' + '9'.repeat(40)), 400, '42-char decimal');
  // 32 chars with leading zeros still works if within value bound
  assert.strictEqual(parseDecimalStringToPaiseBigInt('0'.repeat(27) + '12.34'), 1234n);
});

test('2. Rejects exponent notation, empty, malformed, NaN, Infinity, and out-of-bound values', () => {
  for (const bad of ['1e5', '1E5', '1.5e-2', '12.34.56', 'abc', '', '   ', 'NaN', 'Infinity']) {
    assertThrowsStatus(() => parseDecimalStringToPaiseBigInt(bad), 400, `bad string "${bad}"`);
  }
  assertThrowsStatus(() => toPaiseBigInt(NaN), 400, 'NaN');
  assertThrowsStatus(() => toPaiseBigInt(Infinity), 400, 'Infinity');
  assertThrowsStatus(() => toPaiseBigInt(-Infinity), 400, '-Infinity');
  assertThrowsStatus(() => toPaiseBigInt(MAX_RUPEE_AMOUNT + 0.01), 400, 'overflow number');
  assertThrowsStatus(() => parseDecimalStringToPaiseBigInt('100000000000.00'), 400, 'overflow string');
  assertThrowsStatus(() => parseDecimalStringToPaiseBigInt('-100000000000.00'), 400, 'negative overflow string');
});

test('3. Exact signed HALF_AWAY_FROM_ZERO division on even and odd denominators', () => {
  assert.strictEqual(roundHalfAwayFromZeroDiv(1n, 2n), 1n);
  assert.strictEqual(roundHalfAwayFromZeroDiv(-1n, 2n), -1n);
  assert.strictEqual(roundHalfAwayFromZeroDiv(1n, 3n), 0n);
  assert.strictEqual(roundHalfAwayFromZeroDiv(2n, 3n), 1n);
  assert.strictEqual(roundHalfAwayFromZeroDiv(-2n, 3n), -1n);
  assert.strictEqual(roundHalfAwayFromZeroDiv(3n, 7n), 0n);
  assert.strictEqual(roundHalfAwayFromZeroDiv(4n, 7n), 1n);
  assert.strictEqual(roundHalfAwayFromZeroDiv(-4n, 7n), -1n);
  assert.strictEqual(roundHalfAwayFromZeroDiv(5n, 10n), 1n);
  assert.strictEqual(roundHalfAwayFromZeroDiv(4999n, 10000n), 0n);
  assert.strictEqual(roundHalfAwayFromZeroDiv(5000n, 10000n), 1n);
  assertThrowsStatus(() => roundHalfAwayFromZeroDiv(10n, 0n), 400, 'zero denominator');
  assertThrowsStatus(() => roundHalfAwayFromZeroDiv(10n, -2n), 400, 'negative denominator');
});

test('4. Numeric DB compatibility via toFixed(6) at max boundary, negatives, and rounding edges', () => {
  const exactCases: Array<[number, bigint, string]> = [
    [0, 0n, '0.00'],
    [-0, 0n, '0.00'],
    [0.01, 1n, '0.01'],
    [-0.01, -1n, '-0.01'],
    [0.005, 1n, '0.01'],
    [-0.005, -1n, '-0.01'],
    [1.005, 101n, '1.01'],
    [-1.005, -101n, '-1.01'],
    [35.855, 3586n, '35.86'],
    [0.1 + 0.2, 30n, '0.30'],
    [99_999_999_999.99, MAX_PAISE_BIGINT, '99999999999.99'],
    [-99_999_999_999.99, -MAX_PAISE_BIGINT, '-99999999999.99'],
    [99_999_999_999.98, 9_999_999_999_998n, '99999999999.98'],
    [99_999_999_999.01, 9_999_999_999_901n, '99999999999.01']
  ];

  for (const [num, expectedPaise, expectedStr] of exactCases) {
    const p = toPaiseBigInt(num);
    assert.strictEqual(p, expectedPaise, `toPaiseBigInt(${num})`);
    assert.strictEqual(paiseToDecimalString(p), expectedStr, `paiseToDecimalString(${p})`);
    const back = fromPaiseBigInt(p);
    assert.strictEqual(toPaiseBigInt(back), expectedPaise, `round-trip ${num} -> ${back}`);
    assert.ok(!Object.is(back, -0), 'never returns -0');
  }

  // Exact decimal-string precision at 3+ decimal places
  assert.strictEqual(parseDecimalStringToPaiseBigInt('12.345'), 1235n);
  assert.strictEqual(parseDecimalStringToPaiseBigInt('-12.345'), -1235n);
  assert.strictEqual(parseDecimalStringToPaiseBigInt('12.34499999'), 1234n);
  assert.strictEqual(parseDecimalStringToPaiseBigInt('99999999999.99'), MAX_PAISE_BIGINT);
});

test('5. Canonical ₹100 / 3 partial return produces exact ₹33.33 + ₹33.34 + ₹33.33 === ₹100.00', () => {
  // Original line: 3 units, total taxable ₹100.00 via 3 * 33.33? Even cleaner: 3 units at ₹50 with 33.333333% discount?
  // Better: test proratePaiseBigInt directly on 10000n / 3 AND full allocateLineReturnPaise on 3 units @ ₹33.34 (₹100.02) & 3 units @ ₹100/3 via discount
  const t1 = proratePaiseBigInt(10000n, 1n, 3n);
  const t2 = proratePaiseBigInt(10000n, 2n, 3n) - t1;
  const t3 = proratePaiseBigInt(10000n, 3n, 3n) - (t1 + t2);
  assert.strictEqual(t1, 3333n);
  assert.strictEqual(t2, 3334n);
  assert.strictEqual(t3, 3333n);
  assert.strictEqual(t1 + t2 + t3, 10000n);

  // Full line through computePurchaseItemsAndTotals: 3 units @ ₹40.00, 16.666667% discount -> ₹100.00 taxable, 18% GST -> ₹18.00
  const computed = computePurchaseItemsAndTotals([
    {
      productId: '507f1f77bcf86cd799439011',
      quantity: 3,
      purchaseRate: 40,
      discount: 16.666667,
      gstPercent: 18
    }
  ]);
  const line = computed.items[0];
  assert.strictEqual(line.taxableAmount, 100);
  assert.strictEqual(line.gstAmount, 18);
  assert.strictEqual(line.cgstAmount, 9);
  assert.strictEqual(line.sgstAmount, 9);
  assert.strictEqual(line.total, 118);

  let prev = zeroCumulativeReturnedPaise();
  const taxables: number[] = [];
  const totals: number[] = [];

  for (let i = 0; i < 3; i++) {
    const res = allocateLineReturnPaise({
      originalLine: line,
      prevReturned: prev,
      returnPaidQty: 1,
      isIGST: false
    });
    taxables.push(res.rupees.taxableAmount);
    totals.push(res.rupees.totalAmount);
    prev = {
      paidQty: prev.paidQty + 1n,
      subtotalPaise: prev.subtotalPaise + res.paise.subtotalPaise,
      discountPaise: prev.discountPaise + res.paise.discountPaise,
      taxablePaise: prev.taxablePaise + res.paise.taxablePaise,
      gstPaise: prev.gstPaise + res.paise.gstPaise,
      cgstPaise: prev.cgstPaise + res.paise.cgstPaise,
      sgstPaise: prev.sgstPaise + res.paise.sgstPaise,
      igstPaise: prev.igstPaise + res.paise.igstPaise,
      totalPaise: prev.totalPaise + res.paise.totalPaise
    };
  }

  assert.deepStrictEqual(taxables, [33.33, 33.34, 33.33]);
  assert.deepStrictEqual(totals, [39.33, 39.34, 39.33]);
  assert.strictEqual(prev.taxablePaise, 10000n);
  assert.strictEqual(prev.gstPaise, 1800n);
  assert.strictEqual(prev.cgstPaise, 900n);
  assert.strictEqual(prev.sgstPaise, 900n);
  assert.strictEqual(prev.totalPaise, 11800n);
});

test('6. Free-only return yields exact 0n monetary values; mixed paid+free allocates strictly on paid qty', () => {
  const computed = computePurchaseItemsAndTotals([
    {
      productId: '507f1f77bcf86cd799439011',
      quantity: 10,
      freeQuantity: 2,
      purchaseRate: 125.75,
      discount: 7.5,
      gstPercent: 12
    }
  ]);
  const line = computed.items[0];

  // Free-only return (returnPaidQty = 0)
  const freeOnly = allocateLineReturnPaise({
    originalLine: line,
    prevReturned: zeroCumulativeReturnedPaise(),
    returnPaidQty: 0,
    isIGST: false
  });
  assert.strictEqual(freeOnly.paise.subtotalPaise, 0n);
  assert.strictEqual(freeOnly.paise.discountPaise, 0n);
  assert.strictEqual(freeOnly.paise.taxablePaise, 0n);
  assert.strictEqual(freeOnly.paise.gstPaise, 0n);
  assert.strictEqual(freeOnly.paise.totalPaise, 0n);
  assert.strictEqual(freeOnly.rupees.totalAmount, 0);

  // Mixed return: 2 paid (+ 1 free handled outside monetary allocator) allocates strictly 2/10 of paid line
  const mixedPaid = allocateLineReturnPaise({
    originalLine: line,
    prevReturned: zeroCumulativeReturnedPaise(),
    returnPaidQty: 2,
    isIGST: false
  });
  const expectedTaxable = proratePaiseBigInt(toPaiseBigInt(line.taxableAmount), 2n, 10n);
  const expectedGst = proratePaiseBigInt(toPaiseBigInt(line.gstAmount), 2n, 10n);
  assert.strictEqual(mixedPaid.paise.taxablePaise, expectedTaxable);
  assert.strictEqual(mixedPaid.paise.gstPaise, expectedGst);
  assert.strictEqual(mixedPaid.paise.totalPaise, expectedTaxable + expectedGst);
});

test('7. All 3 purchase-line reconciliation invariants fail closed with 409', () => {
  const baseLine = computePurchaseItemsAndTotals([
    {
      productId: '507f1f77bcf86cd799439011',
      quantity: 5,
      purchaseRate: 100,
      discount: 10,
      gstPercent: 18
    }
  ]).items[0];

  // Valid passes
  assertOriginalPurchaseLineReconciles(baseLine);

  // 1. Tamper taxableAmount (subtotal - discount !== taxable)
  assertThrowsStatus(
    () => assertOriginalPurchaseLineReconciles({ ...baseLine, taxableAmount: baseLine.taxableAmount + 0.01 }),
    409,
    'subtotal - discount !== taxable'
  );

  // 2. Tamper cgstAmount (cgst + sgst + igst !== gst)
  assertThrowsStatus(
    () => assertOriginalPurchaseLineReconciles({ ...baseLine, cgstAmount: baseLine.cgstAmount + 0.01 }),
    409,
    'cgst + sgst + igst !== gst'
  );

  // 3. Tamper total (taxable + gst !== total)
  assertThrowsStatus(
    () => assertOriginalPurchaseLineReconciles({ ...baseLine, total: baseLine.total + 0.01 }),
    409,
    'taxable + gst !== total'
  );
});

test('8. 1,000-trial property-based randomized multi-step partial return reconciliation (0n drift)', () => {
  // Deterministic PRNG (Mulberry32) so test runs are 100% reproducible
  let seed = 0x20260401;
  const rand = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const gstSlabs = [0, 5, 12, 18, 28];

  for (let trial = 0; trial < 1000; trial++) {
    const qty = 1 + Math.floor(rand() * 97); // includes prime numbers 3, 7, 13, 19, 97
    const ratePaise = 1 + Math.floor(rand() * 2_500_000); // ₹0.01 to ₹25,000.00
    const purchaseRate = ratePaise / 100;
    const discount = Math.floor(rand() * 5000) / 100; // 0.00% to 49.99%
    const gstPercent = gstSlabs[Math.floor(rand() * gstSlabs.length)];
    const isIGST = trial % 3 === 0;

    const computed = computePurchaseItemsAndTotals([
      {
        productId: '507f1f77bcf86cd799439011',
        quantity: qty,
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

    const orig = assertOriginalPurchaseLineReconciles(line);
    let prev = zeroCumulativeReturnedPaise();
    let remaining = qty;

    while (remaining > 0) {
      const step = remaining === 1 ? 1 : 1 + Math.floor(rand() * Math.min(remaining, Math.max(1, Math.ceil(qty / 3))));
      const alloc = allocateLineReturnPaise({
        originalLine: line,
        prevReturned: prev,
        returnPaidQty: step,
        isIGST
      });

      // Per-voucher internal identities MUST hold on every partial note
      assert.strictEqual(
        alloc.paise.subtotalPaise - alloc.paise.discountPaise,
        alloc.paise.taxablePaise,
        `trial ${trial}: subtotal - discount === taxable`
      );
      assert.strictEqual(
        alloc.paise.cgstPaise + alloc.paise.sgstPaise + alloc.paise.igstPaise,
        alloc.paise.gstPaise,
        `trial ${trial}: cgst + sgst + igst === gst`
      );
      assert.strictEqual(
        alloc.paise.taxablePaise + alloc.paise.gstPaise,
        alloc.paise.totalPaise,
        `trial ${trial}: taxable + gst === total`
      );

      prev = {
        paidQty: prev.paidQty + BigInt(step),
        subtotalPaise: prev.subtotalPaise + alloc.paise.subtotalPaise,
        discountPaise: prev.discountPaise + alloc.paise.discountPaise,
        taxablePaise: prev.taxablePaise + alloc.paise.taxablePaise,
        gstPaise: prev.gstPaise + alloc.paise.gstPaise,
        cgstPaise: prev.cgstPaise + alloc.paise.cgstPaise,
        sgstPaise: prev.sgstPaise + alloc.paise.sgstPaise,
        igstPaise: prev.igstPaise + alloc.paise.igstPaise,
        totalPaise: prev.totalPaise + alloc.paise.totalPaise
      };
      remaining -= step;
    }

    // Full cumulative reconciliation MUST match original line to exact 0n paise on ALL 8 components
    assert.strictEqual(prev.subtotalPaise, orig.subtotalPaise, `trial ${trial}: subtotal drift`);
    assert.strictEqual(prev.discountPaise, orig.discountPaise, `trial ${trial}: discount drift`);
    assert.strictEqual(prev.taxablePaise, orig.taxablePaise, `trial ${trial}: taxable drift`);
    assert.strictEqual(prev.gstPaise, orig.gstPaise, `trial ${trial}: gst drift`);
    assert.strictEqual(prev.cgstPaise, orig.cgstPaise, `trial ${trial}: cgst drift`);
    assert.strictEqual(prev.sgstPaise, orig.sgstPaise, `trial ${trial}: sgst drift`);
    assert.strictEqual(prev.igstPaise, orig.igstPaise, `trial ${trial}: igst drift`);
    assert.strictEqual(prev.totalPaise, orig.totalPaise, `trial ${trial}: total drift`);
  }
});

test('9. IST Financial Year & UTC midnight boundary accuracy', () => {
  // 2026-03-31 23:59:59 IST === 2026-03-31T18:29:59.000Z -> FY 2025-26
  const beforeRollover = new Date('2026-03-31T18:29:59.000Z');
  assert.strictEqual(getISTDateKey(beforeRollover), '2026-03-31');
  assert.strictEqual(getIndianFinancialYear(beforeRollover), '2025-26');

  // 2026-04-01 00:00:01 IST === 2026-03-31T18:30:01.000Z (still March 31 in UTC!) -> FY 2026-27
  const afterRollover = new Date('2026-03-31T18:30:01.000Z');
  assert.strictEqual(getISTDateKey(afterRollover), '2026-04-01');
  assert.strictEqual(getIndianFinancialYear(afterRollover), '2026-27');

  // Date-only inputs anchored strictly in IST
  const mar31 = parseISTDateBoundary('2026-03-31', false);
  const apr01 = parseISTDateBoundary('2026-04-01', false);
  assert.ok(mar31 && apr01);
  assert.strictEqual(getIndianFinancialYear(mar31!), '2025-26');
  assert.strictEqual(getIndianFinancialYear(apr01!), '2026-27');

  // Reject impossible calendar dates like Feb 30
  assert.strictEqual(parseISTDateBoundary('2026-02-30', false), null);
});

test('10. decimal128ToPaiseBigInt safely parses BSON Decimal128 scientific notation & rejects extreme/malformed strings', () => {
  assert.strictEqual(decimal128ToPaiseBigInt('0E-7'), 0n);
  assert.strictEqual(decimal128ToPaiseBigInt('-0.0E+3'), 0n);
  assert.strictEqual(decimal128ToPaiseBigInt('5.551115123125783E-17'), 0n);
  assert.strictEqual(decimal128ToPaiseBigInt('1.2345E+5'), 12345000n);
  assert.strictEqual(decimal128ToPaiseBigInt('-2.5E+1'), -2500n);
  assert.strictEqual(decimal128ToPaiseBigInt('1E+12'), 100_000_000_000_000n);
  assert.strictEqual(decimal128ToPaiseBigInt({ toString: () => '9.999999999999E+10' }), 9_999_999_999_999n);
  assert.strictEqual(decimal128ToPaiseBigInt('1.235E+0'), 124n);
  assert.strictEqual(decimal128ToPaiseBigInt('-1.235E+0'), -124n);
  assert.strictEqual(decimal128ToPaiseBigInt('5E-3'), 1n);
  assert.throws(() => decimal128ToPaiseBigInt('1E+99'), FinancialValidationError);
  assert.throws(() => decimal128ToPaiseBigInt('not-a-number'), FinancialValidationError);
});

console.log(`\n🎉 All ${passed} Phase 1 paiseMath.ts tests passed (0 drift, 0 errors).\n`);
