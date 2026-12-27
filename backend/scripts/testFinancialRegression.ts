/**
 * Offline Financial, Rounding, Credit Note, Payment Status, Serializer & Export Regression Suite
 * ZERO MongoDB connection required — 100% deterministic pure unit tests.
 */

import { Writable } from 'stream';
import { serializePublicInvoice, adaptPublicDTOToPDFInvoice } from '../utils/serializers/publicInvoiceSerializer';
import { buildCSV, buildPDF, ExportDefinition } from '../utils/export';

const calculator = require('../utils/invoiceCalculator');
const { calculateItemAmounts, calculateInvoiceTotals, round } = calculator;
const { numberToWords } = require('../utils/numberToWords');
const { generateInvoiceCSV } = require('../utils/excelExport');

// Mirror of paymentController / invoiceController derivePaymentStatus contract
const round2 = (n: number) => {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.sign(num) * Math.round((Math.abs(num) + 1e-10) * 100) / 100;
};

const derivePaymentStatus = (totalAmount: number, paidAmount: number, creditNoteTotal = 0) => {
  const roundedTotal = round2(Number(totalAmount) || 0);
  const roundedPaid = round2(Number(paidAmount) || 0);
  const roundedCN = round2(Number(creditNoteTotal) || 0);
  const remaining = round2(roundedTotal - roundedPaid - roundedCN);
  if (remaining <= 0 && (roundedPaid > 0 || roundedCN > 0 || roundedTotal === 0)) return 'Paid';
  if (roundedPaid > 0 || roundedCN > 0) return 'Partial';
  return 'Unpaid';
};

async function run() {
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('🧪 OFFLINE FINANCIAL & EXPORT REGRESSION SUITE');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  let passed = 0;
  let failed = 0;
  const failures: string[] = [];

  const assert = (cond: boolean, name: string, detail?: string) => {
    if (cond) {
      console.log(`  ✅ PASS: ${name}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${name}${detail ? ` — ${detail}` : ''}`);
      failures.push(name);
      failed++;
    }
  };

  // ── 1. User's Exact Rounded Invoice Accounting Example ──────────────────
  console.log('🔹 1. Canonical Rounded Invoice Totals (User Example & Boundaries)');
  const userExampleItems = [
    {
      baseAmount: 6016.50,
      discountAmount: 0,
      taxableAmount: 6016.50,
      gstAmount: 38.10,
      cgstAmount: 19.05,
      sgstAmount: 19.05,
      igstAmount: 0,
      totalAmount: 6054.60
    }
  ];
  const userTotals = calculateInvoiceTotals(userExampleItems);
  assert(
    userTotals.totalTaxable === 6016.50 &&
      userTotals.totalCGST === 19.05 &&
      userTotals.totalSGST === 19.05 &&
      userTotals.rawNetTotal === 6054.60 &&
      userTotals.roundOff === 0.40 &&
      userTotals.netTotal === 6055,
    'User example: 6016.50 + 19.05 + 19.05 = 6054.60 -> Round Off +0.40 -> NET 6055',
    JSON.stringify(userTotals)
  );
  assert(
    numberToWords(userTotals.netTotal) === 'Six Thousand Fifty Five Rupees Only',
    'numberToWords(6055) === "Six Thousand Fifty Five Rupees Only"',
    JSON.stringify(numberToWords(userTotals.netTotal))
  );

  // Negative round-off
  const negTotals = calculateInvoiceTotals([{
    baseAmount: 6054.40, discountAmount: 0, taxableAmount: 6054.40,
    gstAmount: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, totalAmount: 6054.40
  }]);
  assert(
    negTotals.rawNetTotal === 6054.40 && negTotals.roundOff === -0.40 && negTotals.netTotal === 6054,
    'Negative round-off: 6054.40 -> Round Off -0.40 -> NET 6054',
    JSON.stringify(negTotals)
  );

  // .50 tie rounds up
  const tieTotals = calculateInvoiceTotals([{
    baseAmount: 6054.50, discountAmount: 0, taxableAmount: 6054.50,
    gstAmount: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, totalAmount: 6054.50
  }]);
  assert(
    tieTotals.rawNetTotal === 6054.50 && tieTotals.roundOff === 0.50 && tieTotals.netTotal === 6055,
    '.50 tie rounds up: 6054.50 -> Round Off +0.50 -> NET 6055',
    JSON.stringify(tieTotals)
  );

  // Exact integer
  const intTotals = calculateInvoiceTotals([{
    baseAmount: 1000, discountAmount: 0, taxableAmount: 1000,
    gstAmount: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, totalAmount: 1000
  }]);
  assert(
    intTotals.rawNetTotal === 1000 && intTotals.roundOff === 0 && intTotals.netTotal === 1000,
    'Exact integer: 1000.00 -> Round Off 0 -> NET 1000',
    JSON.stringify(intTotals)
  );

  // ── 2. Odd-Paisa GST Residual Split & Precision Rounding ─────────────────
  console.log('\n🔹 2. Odd-Paisa GST Residual Split & Decimal Rounding');
  const oddIntra = calculateItemAmounts(1, 100.20, 5, 0, false);
  assert(
    oddIntra.taxableAmount === 100.20 &&
      oddIntra.gstAmount === 5.01 &&
      oddIntra.cgstAmount === 2.51 &&
      oddIntra.sgstAmount === 2.50 &&
      round2(oddIntra.cgstAmount + oddIntra.sgstAmount) === oddIntra.gstAmount &&
      oddIntra.totalAmount === 105.21,
    'Odd-paisa intra-state: 100.20 @ 5% -> gst=5.01, cgst=2.51, sgst=2.50 (sum === gst)',
    JSON.stringify(oddIntra)
  );

  const oddInter = calculateItemAmounts(1, 100.20, 5, 0, true);
  assert(
    oddInter.igstAmount === 5.01 &&
      oddInter.cgstAmount === 0 &&
      oddInter.sgstAmount === 0 &&
      oddInter.totalAmount === 105.21,
    'Odd-paisa inter-state: 100.20 @ 5% -> igst=5.01, cgst=0, sgst=0, total=105.21',
    JSON.stringify(oddInter)
  );

  assert(round(35.855) === 35.86, `round(35.855) === 35.86 (got ${round(35.855)})`);
  assert(round(1000.005) === 1000.01, `round(1000.005) === 1000.01 (got ${round(1000.005)})`);
  assert(round(-10.005) === -10.01, `round(-10.005) === -10.01 (got ${round(-10.005)})`);

  // ── 3. numberToWords Edge Cases ──────────────────────────────────────────
  console.log('\n🔹 3. numberToWords Edge Cases');
  const safeWords = (v: any) => {
    try {
      return numberToWords(v);
    } catch (e: any) {
      return `THREW: ${e?.message || e}`;
    }
  };
  assert(safeWords(NaN) === 'Zero Rupees Only', 'numberToWords(NaN) returns "Zero Rupees Only" without crashing', safeWords(NaN));
  assert(safeWords(undefined) === 'Zero Rupees Only', 'numberToWords(undefined) returns "Zero Rupees Only"', safeWords(undefined));
  assert(safeWords(Infinity) === 'Zero Rupees Only', 'numberToWords(Infinity) returns "Zero Rupees Only"', safeWords(Infinity));
  assert(safeWords(0) === 'Zero Rupees Only', 'numberToWords(0) returns "Zero Rupees Only"', safeWords(0));
  assert(safeWords(0.001) === 'Zero Rupees Only', 'numberToWords(0.001) returns "Zero Rupees Only"', safeWords(0.001));
  assert(safeWords(-100) === 'Minus One Hundred Rupees Only', 'numberToWords(-100) handles negative sign', safeWords(-100));
  const sciWord = safeWords(1e21);
  assert(!sciWord.startsWith('THREW:') && sciWord !== 'One Rupees Only' && sciWord.length > 0, 'numberToWords(1e21) does not yield "One Rupees Only"', sciWord);

  // ── 4. Public Invoice Serializer (New Rounded vs Legacy + Credit Note) ───
  console.log('\n🔹 4. Public Invoice Serializer & PDF Adapter Parity');
  const dist = { firmName: 'BHARAT ENTERPRISES', firmAddress: 'Andal, WB' };

  const newRoundedInv = {
    invoiceNumber: 'INV-2026-6055',
    status: 'Created',
    paidAmount: 2000,
    totals: {
      baseAmount: 6016.50,
      totalDiscount: 0,
      totalTaxable: 6016.50,
      totalGST: 38.10,
      totalCGST: 19.05,
      totalSGST: 19.05,
      totalIGST: 0,
      rawNetTotal: 6054.60,
      roundOff: 0.40,
      netTotal: 6055,
      amountInWords: 'Six Thousand Fifty Five Rupees Only'
    }
  };
  const pubNew = (serializePublicInvoice as any)(newRoundedInv, dist, 'tok_1', undefined, false, 1055);
  assert(
    pubNew.totals.roundOff === 0.40 &&
      pubNew.totals.finalTotal === 6055 &&
      pubNew.totals.netTotal === 6054.60 &&
      pubNew.dueAmount === 3000,
    'New rounded invoice preserves roundOff=+0.40, finalTotal=6055, rawNet=6054.60, due=3000 (after paid 2000 + CN 1055)',
    JSON.stringify({ totals: pubNew.totals, dueAmount: pubNew.dueAmount })
  );
  const adaptedNew = adaptPublicDTOToPDFInvoice(pubNew);
  assert(
    adaptedNew.invoice.totals.netTotal === 6055 && adaptedNew.invoice.totals.roundOff === 0.40,
    'PDF adapter for new rounded invoice preserves netTotal=6055 and roundOff=+0.40'
  );

  // Legacy invoice without stored roundOff
  const legacyInv = {
    invoiceNumber: 'INV-2025-0001',
    status: 'Created',
    paidAmount: 0,
    totals: { netTotal: 999.52 }
  };
  const pubLegacy = serializePublicInvoice(legacyInv, dist, 'tok_legacy');
  assert(
    pubLegacy.totals.finalTotal === 1000 && pubLegacy.totals.roundOff === 0.48 && pubLegacy.dueAmount === 1000,
    'Legacy invoice without stored roundOff preserves existing finalTotal=1000, roundOff=+0.48',
    JSON.stringify({ totals: pubLegacy.totals, dueAmount: pubLegacy.dueAmount })
  );

  // ── 5. Credit Note Scheme Discount & Rounded Totals ──────────────────────
  console.log('\n🔹 5. Credit Note schemeDiscount & Integer Rounding');
  const cnDiscountedItem = calculateItemAmounts(10, 100, 12, 20, false);
  assert(
    cnDiscountedItem.taxableAmount === 800 && cnDiscountedItem.gstAmount === 96 && cnDiscountedItem.totalAmount === 896,
    'Credit note with 20% schemeDiscount credits discounted 800 + 96 = 896 (not 1120)',
    JSON.stringify(cnDiscountedItem)
  );
  if (typeof calculator.calculateCreditNoteTotals === 'function') {
    const cnTotals = calculator.calculateCreditNoteTotals([
      { taxableAmount: 100.20, gstAmount: 5.01, cgstAmount: 2.51, sgstAmount: 2.50, igstAmount: 0, totalAmount: 105.21 }
    ]);
    assert(
      cnTotals.rawNetTotal === 105.21 && cnTotals.roundOff === -0.21 && cnTotals.netTotal === 105,
      'calculateCreditNoteTotals rounds 105.21 -> roundOff=-0.21, netTotal=105',
      JSON.stringify(cnTotals)
    );
  } else {
    assert(false, 'calculateCreditNoteTotals helper is exported from invoiceCalculator');
  }

  // ── 6. Payment Status Derivation with Credit Notes ───────────────────────
  console.log('\n🔹 6. Payment Status Derivation with Credit Notes');
  assert(derivePaymentStatus(1000, 700, 300) === 'Paid', 'Invoice 1000, Paid 700, CN 300 -> Paid');
  assert(derivePaymentStatus(1000, 0, 1000) === 'Paid', 'Invoice 1000, Paid 0, CN 1000 -> Paid');
  assert(derivePaymentStatus(1000, 0, 300) === 'Partial', 'Invoice 1000, Paid 0, CN 300 -> Partial');
  assert(derivePaymentStatus(1000, 0, 0) === 'Unpaid', 'Invoice 1000, Paid 0, CN 0 -> Unpaid');

  // ── 7. IST Year Boundary Check ───────────────────────────────────────────
  console.log('\n🔹 7. IST Year Boundary Logic');
  const jan1EarlyIST = new Date('2026-01-01T02:00:00+05:30'); // 2025-12-31T20:30:00Z
  const ist2025Start = new Date('2025-01-01T00:00:00.000+05:30');
  const ist2025End = new Date('2025-12-31T23:59:59.999+05:30');
  const ist2026Start = new Date('2026-01-01T00:00:00.000+05:30');
  const ist2026End = new Date('2026-12-31T23:59:59.999+05:30');
  assert(
    !(jan1EarlyIST >= ist2025Start && jan1EarlyIST <= ist2025End) &&
      jan1EarlyIST >= ist2026Start && jan1EarlyIST <= ist2026End,
    '2026-01-01 02:00 IST falls strictly in IST 2026, NOT IST 2025'
  );

  // ── 8. CSV Formula Injection, Quote Escaping & UTF-8 BOM ─────────────────
  console.log('\n🔹 8. CSV Formula Injection, Quote Escaping & UTF-8 BOM');
  const csvDef: ExportDefinition<any> = {
    title: 'Test Export',
    filename: 'test-export',
    metadata: { firmName: 'Test Firm', generatedAt: new Date(), generatedBy: 'Tester', filters: {} },
    columns: [
      { key: 'name', header: 'Name', format: 'text' },
      { key: 'amount', header: 'Amount', format: 'number' },
      { key: 'diff', header: 'Diff', format: 'number' }
    ],
    dataRows: [
      { name: '=SUM(A1:A2)', amount: 1050, diff: -0.40 },
      { name: '+CMD|"calc"!A0', amount: 200, diff: 0 },
      { name: '@SUM(1+1)', amount: 300, diff: 5 }
    ],
    summary: []
  };
  const builtCsv = buildCSV(csvDef);
  assert(builtCsv.startsWith('\uFEFF'), 'buildCSV prepends UTF-8 BOM');
  assert(builtCsv.includes('"\'=SUM(A1:A2)"'), 'buildCSV prefixes formula = with single quote', builtCsv);
  assert(builtCsv.includes('"\'+CMD|""calc""!A0"'), 'buildCSV prefixes + and escapes embedded quotes', builtCsv);
  assert(builtCsv.includes('"\'@SUM(1+1)"'), 'buildCSV prefixes @ with single quote', builtCsv);
  assert(builtCsv.includes('"-0.40"') && !builtCsv.includes('"\'-0.40"'), 'buildCSV keeps negative numeric cells unprefixed');

  const invCsv = generateInvoiceCSV([{
    invoiceNumber: 'INV-CSV-1',
    invoiceDate: new Date('2026-12-19T10:00:00Z'),
    customer: { customerName: '=EVIL"Quote', phone: '+919999999999', gstin: '' },
    items: [],
    totals: { totalTaxable: 1000, totalCGST: 25, totalSGST: 25, totalIGST: 0, totalDiscount: 0, netTotal: 1050 },
    paymentType: 'Credit',
    status: 'Created'
  }]);
  assert(invCsv.startsWith('\uFEFF'), 'generateInvoiceCSV prepends UTF-8 BOM');
  assert(invCsv.includes('"\'=EVIL""Quote"'), 'generateInvoiceCSV escapes = formula and embedded quotes', invCsv);
  assert(invCsv.includes('"1000","50","0","1050"'), 'generateInvoiceCSV keeps numeric columns clean', invCsv);

  // ── 9. Shared PDF Engine WinAnsi Currency & Page Count Check ─────────────
  console.log('\n🔹 9. Shared PDF Engine Currency & Page Boundary Check');
  const pdfChunks: Buffer[] = [];
  const memStream = new Writable({
    write(chunk, _enc, cb) {
      pdfChunks.push(Buffer.from(chunk));
      cb();
    }
  });
  const pdfDone = new Promise<Buffer>((resolve, reject) => {
    memStream.on('finish', () => resolve(Buffer.concat(pdfChunks)));
    memStream.on('error', reject);
  });
  const pdfDef: ExportDefinition<any> = {
    title: 'Collections Test Report',
    filename: 'collections-test',
    metadata: { firmName: 'Test Firm', generatedAt: new Date(), generatedBy: 'Tester', filters: {} },
    columns: [
      { key: 'name', header: 'Customer', width: 40 },
      { key: 'amount', header: 'Amount', width: 20, format: 'currency', align: 'right' }
    ],
    dataRows: Array.from({ length: 10 }, (_, i) => ({ name: `Party ${i + 1}`, amount: 1234.50 })),
    summary: Array.from({ length: 8 }, (_, i) => ({ label: `Metric ${i + 1}`, value: 5000, format: 'currency' }))
  };
  buildPDF(pdfDef, memStream);
  const pdfBuf = await pdfDone;
  const pdfLatin = pdfBuf.toString('latin1');
  const pageCountMatch = pdfLatin.match(/\/Type\s*\/Pages[\s\S]*?\/Count\s+(\d+)/);
  const pageCount = pageCountMatch ? Number(pageCountMatch[1]) : 0;
  assert(pdfBuf.length > 1500, `buildPDF generates valid PDF (${pdfBuf.length} bytes)`);
  assert(!pdfBuf.toString('utf8').includes('₹'), 'buildPDF contains zero raw UTF-8 ₹ glyphs in WinAnsi stream');
  assert(pageCount === 1, `buildPDF fits 10 rows + 8 KPIs cleanly on 1 page (got ${pageCount})`);

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`📊 RESULTS: ${passed} PASSED, ${failed} FAILED`);
  if (failures.length > 0) {
    console.log(`   Failing checks: ${failures.length}`);
  }
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Regression test suite crashed:', err);
  process.exit(1);
});
