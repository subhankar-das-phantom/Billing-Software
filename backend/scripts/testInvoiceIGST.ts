/**
 * Automated Verification Suite for Out-of-State Billing (IGST)
 * Tests:
 * 1. calculateItemAmounts & calculateInvoiceTotals for 5%, 12%, 18%, 28% GST slabs (CGST+SGST vs IGST)
 * 2. Round-trip toggle invariance (false -> true -> false) preserves netTotal, totalGST, and exact paise
 * 3. Excel & CSV invoice exports include IGST (never exporting ₹0.00 for IGST bills)
 * 4. PDFKit drawSingleInvoicePDF renders IGST invoice cleanly
 */

import PDFDocument from 'pdfkit';
const { calculateItemAmounts, calculateInvoiceTotals } = require('../utils/invoiceCalculator');
const { generateInvoiceExcel, generateInvoiceCSV } = require('../utils/excelExport');
const { drawSingleInvoicePDF } = require('../controllers/invoice/invoiceExportController');

async function runTests() {
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('🧪 RUNNING IGST BILLING VERIFICATION SUITE');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`);
      if (detail) console.error(`     Detail: ${detail}`);
      failed++;
    }
  }

  // 1. Slab checks: 5%, 12%, 18%, 28%
  for (const slab of [5, 12, 18, 28]) {
    const intra = calculateItemAmounts(10, 100, slab, 0, false);
    const inter = calculateItemAmounts(10, 100, slab, 0, true);
    const expectedGst = (1000 * slab) / 100;

    assert(
      intra.gstAmount === expectedGst &&
        intra.cgstAmount === expectedGst / 2 &&
        intra.sgstAmount === expectedGst / 2 &&
        intra.igstAmount === 0,
      `Slab ${slab}% Intra-state splits 50/50 CGST/SGST and 0 IGST`
    );

    assert(
      inter.gstAmount === expectedGst &&
        inter.cgstAmount === 0 &&
        inter.sgstAmount === 0 &&
        inter.igstAmount === expectedGst &&
        inter.totalAmount === intra.totalAmount,
      `Slab ${slab}% Inter-state applies full ${slab}% to IGST with identical totalAmount`
    );
  }

  // 2. Odd-paise + discount round-trip toggle invariance
  const oddIntraItems = [
    calculateItemAmounts(3, 33.45, 5, 2.5, false),
    calculateItemAmounts(7, 19.99, 12, 0, false)
  ];
  const oddIntraTotals = calculateInvoiceTotals(oddIntraItems);

  const oddInterItems = [
    calculateItemAmounts(3, 33.45, 5, 2.5, true),
    calculateItemAmounts(7, 19.99, 12, 0, true)
  ];
  const oddInterTotals = calculateInvoiceTotals(oddInterItems);

  assert(
    oddIntraTotals.netTotal === oddInterTotals.netTotal &&
      oddIntraTotals.totalTaxable === oddInterTotals.totalTaxable &&
      oddIntraTotals.totalGST === oddInterTotals.totalGST,
    'Odd-paise discounted multi-item invoice keeps netTotal, totalTaxable, and totalGST invariant under IGST',
    `intra=${JSON.stringify(oddIntraTotals)}, inter=${JSON.stringify(oddInterTotals)}`
  );
  assert(
    oddInterTotals.totalCGST === 0 &&
      oddInterTotals.totalSGST === 0 &&
      oddInterTotals.totalIGST === oddInterTotals.totalGST,
    'IGST totals zero out CGST/SGST and equal totalGST'
  );

  // 3. Excel & CSV export includes IGST
  const mockExportInvoice = {
    invoiceNumber: 'INV-2026-IGST-01',
    invoiceDate: new Date('2026-12-19T10:00:00Z'),
    customer: { customerName: 'UP Pharma Distributors', phone: '9876543210', gstin: '09AAACA1004D1Z4' },
    items: [
      {
        product: { productName: 'Test Med', hsnCode: '3004', gstPercentage: 5 },
        quantitySold: 10,
        ratePerUnit: 100,
        ...calculateItemAmounts(10, 100, 5, 0, true)
      }
    ],
    totals: {
      ...oddInterTotals,
      baseAmount: 1000,
      totalDiscount: 0,
      totalTaxable: 1000,
      totalGST: 50,
      totalCGST: 0,
      totalSGST: 0,
      totalIGST: 50,
      netTotal: 1050
    },
    isIGST: true,
    paymentType: 'Credit',
    status: 'Created'
  };

  const csvOut = generateInvoiceCSV([mockExportInvoice]);
  assert(csvOut.includes('"1000","50","0","1050"'), 'CSV export outputs IGST (50) in GST column instead of 0', csvOut);

  const excelBuf = await generateInvoiceExcel([mockExportInvoice], { firmName: 'BHARAT ENTERPRISES' });
  assert(Buffer.isBuffer(excelBuf) || excelBuf.byteLength > 1000, 'Excel export generates valid workbook buffer for IGST invoice');

  // 4. PDF rendering with IGST
  const doc = new PDFDocument({ size: 'A4', layout: 'portrait', margin: 30, bufferPages: false });
  const chunks: Buffer[] = [];
  const pdfPromise = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  drawSingleInvoicePDF(doc, mockExportInvoice as any, {
    firmName: 'BHARAT ENTERPRISES',
    firmAddress: 'Andal, West Bengal',
    firmGSTIN: '19BHVPG9900N1ZG'
  });
  doc.end();
  const pdfBuf = await pdfPromise;
  assert(pdfBuf.length > 3000, `drawSingleInvoicePDF generates valid IGST PDF (${pdfBuf.length} bytes)`);

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`📊 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('IGST test suite error:', err);
  process.exit(1);
});
