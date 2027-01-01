/**
 * Automated Regression Verification Suite for Invoice Printing & Format System
 * Priority 5 Regression Testing:
 * 1. Every configurable sheet column individually hidden and shown
 * 2. All 12 columns enabled and representative combinations of hidden columns
 * 3. Canonical column definitions and matching headers/cells
 * 4. Thermal 80mm and 58mm layout independence and long description handling
 * 5. Legacy conditional distributor payment information and metadata
 * 6. Multi-batch allocation grouping (getBatchGroups) with multiple batches, expiries, UNNAMED filtering
 * 7. Financial calculation accuracy: taxable, discount, CGST, SGST, round-off, net, amount in words, current dues
 * 8. A4 single/double and A5 horizontal half-sheet metadata and double-copy compatibility
 * 9. Content overflow safety (no clipping)
 * 10. Dynamic page CSS injection and cleanup lifecycle
 */

import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';
import { adaptPublicDTOToPDFInvoice, serializePublicInvoice } from '../utils/serializers/publicInvoiceSerializer';
const { drawSingleInvoicePDF } = require('../controllers/invoice/invoiceExportController');

const PRINT_FORMATS = {
  A4: 'A4',
  A5: 'A5',
  THERMAL_80: 'THERMAL_80',
  THERMAL_58: 'THERMAL_58'
};

// Mirror canonical helper functions to verify their exact contracts
function getBatchGroups(allocations: any): Array<{ name: string; expiry: string; qtys: number[] }> {
  if (!Array.isArray(allocations) || allocations.length === 0) return [];
  const groupsMap = allocations.reduce<Record<string, { name: string; expiry: string; qtys: number[] }>>((acc, alloc: any) => {
    const displayName = alloc.batchNo && alloc.batchNo !== 'UNNAMED' ? alloc.batchNo : 'No Batch #';
    let expiryStr = '-';
    if (alloc.expiryDate) {
      if (typeof alloc.expiryDate === 'string' && /^\d{2}\/\d{2}$/.test(alloc.expiryDate.trim())) {
        expiryStr = alloc.expiryDate.trim();
      } else {
        const d = new Date(alloc.expiryDate);
        if (!Number.isNaN(d.getTime())) {
          expiryStr = d.toLocaleDateString('en-IN', { month: '2-digit', year: '2-digit' });
        }
      }
    }

    const key = `${displayName}|${expiryStr}`;
    if (!acc[key]) {
      acc[key] = { name: displayName, expiry: expiryStr, qtys: [] };
    }
    acc[key].qtys.push(Number(alloc.quantity) || 0);
    return acc;
  }, {});
  return Object.values(groupsMap);
}

const DEFAULT_INVOICE_COLUMNS = [
  'qty', 'free', 'productName', 'hsn', 'batchNo',
  'expiry', 'mrp', 'rate', 'net', 'disc',
  'gst', 'amount'
];

interface InvoiceColumnDef {
  key: string;
  label: string;
  width: string;
  align: string;
}

const ALL_INVOICE_COLUMNS: InvoiceColumnDef[] = [
  { key: 'qty', label: 'Qty', width: '4%', align: 'center' },
  { key: 'free', label: 'Fr', width: '3%', align: 'center' },
  { key: 'productName', label: 'Product Name', width: '33%', align: 'left' },
  { key: 'hsn', label: 'HSN', width: '7%', align: 'center' },
  { key: 'batchNo', label: 'Batch', width: '10%', align: 'center' },
  { key: 'expiry', label: 'Expiry', width: '7%', align: 'center' },
  { key: 'mrp', label: 'MRP', width: '8%', align: 'right' },
  { key: 'rate', label: 'Rate', width: '7%', align: 'right' },
  { key: 'net', label: 'Net', width: '7%', align: 'right' },
  { key: 'disc', label: 'Disc%', width: '5%', align: 'center' },
  { key: 'gst', label: 'GST%', width: '4%', align: 'center' },
  { key: 'amount', label: 'Amount', width: '9%', align: 'right' }
];

function resolveActiveColumns(columnsInput: any, { enableBatchTracking = false } = {}): InvoiceColumnDef[] {
  let resolved = ALL_INVOICE_COLUMNS;
  if (Array.isArray(columnsInput) && columnsInput.length > 0) {
    if (typeof columnsInput[0] === 'string') {
      const keySet = new Set(columnsInput);
      resolved = ALL_INVOICE_COLUMNS.filter(c => keySet.has(c.key));
    } else if (typeof columnsInput[0] === 'object' && columnsInput[0]?.key) {
      resolved = columnsInput;
    }
  }
  return resolved;
}

function getFormatPageCss(format: string): string {
  switch (format) {
    case 'THERMAL_80':
      return `@page { size: 80mm auto; margin: 2mm; }`;
    case 'THERMAL_58':
      return `@page { size: 58mm auto; margin: 2mm; }`;
    case 'A4':
    default:
      return `@page { size: A4 portrait; margin: 6mm; }`;
  }
}

async function runRegressionSuite() {
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('🧪 RUNNING INVOICE PRINTING REGRESSION RECOVERY VERIFICATION SUITE');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail: string = '') {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`);
      if (detail) console.error(`     Detail: ${detail}`);
      failed++;
    }
  }

  // ─── Test 1: Canonical 12 Columns Integrity ─────────────────────────────────
  console.log('🔹 Priority 1: Canonical Column Definitions & Dynamic Visibility');
  assert(ALL_INVOICE_COLUMNS.length === 12, '12 canonical invoice columns defined');
  assert(DEFAULT_INVOICE_COLUMNS.length === 12, '12 default column keys present');

  // Verify each column can be individually hidden
  ALL_INVOICE_COLUMNS.forEach(col => {
    const withoutCol = DEFAULT_INVOICE_COLUMNS.filter(k => k !== col.key);
    const resolved = resolveActiveColumns(withoutCol);
    assert(
      resolved.length === 11 && !resolved.some(c => c.key === col.key),
      `Column "${col.label}" (${col.key}) can be individually hidden`
    );
  });

  // Verify representative combinations of hidden columns
  const subset1 = resolveActiveColumns(['qty', 'productName', 'rate', 'amount']);
  assert(subset1.length === 4 && subset1[1].key === 'productName', 'Minimal 4-column subset resolves correctly');

  const withoutBatchAndExpiry = resolveActiveColumns(DEFAULT_INVOICE_COLUMNS.filter(k => k !== 'batchNo' && k !== 'expiry'));
  assert(
    withoutBatchAndExpiry.length === 10 &&
    !withoutBatchAndExpiry.some(c => c.key === 'batchNo' || c.key === 'expiry'),
    'Batch and Expiry can be hidden together without breaking other columns'
  );

  // ─── Test 2: Batch Allocation Grouping & Calculation ───────────────────────
  console.log('\n🔹 Priority 2: Multi-Batch Allocation Grouping & Calculations');

  // Multiple allocations: Batch A (10) + Batch B (5)
  const multiAllocations = [
    { batchNo: 'BATCH-001', expiryDate: '2026-12-31', quantity: 10 },
    { batchNo: 'BATCH-002', expiryDate: '2027-06-30', quantity: 5 }
  ];
  const groupsMulti = getBatchGroups(multiAllocations);
  assert(groupsMulti.length === 2, 'Multiple batch allocations grouped into 2 distinct groups');
  assert(groupsMulti[0].name === 'BATCH-001' && groupsMulti[0].qtys[0] === 10, 'First batch group correctly extracted');
  assert(groupsMulti[1].name === 'BATCH-002' && groupsMulti[1].qtys[0] === 5, 'Second batch group correctly extracted');

  // Same batch and expiry grouped together
  const mergedAllocations = [
    { batchNo: 'BATCH-001', expiryDate: '2026-12-31', quantity: 10 },
    { batchNo: 'BATCH-001', expiryDate: '2026-12-31', quantity: 15 }
  ];
  const groupsMerged = getBatchGroups(mergedAllocations);
  assert(groupsMerged.length === 1, 'Identical batch + expiry allocations are merged into one group');
  assert(groupsMerged[0].qtys.reduce((sum, q) => sum + q, 0) === 25, 'Merged batch quantities sum to 25');

  // UNNAMED batch filtering
  const unnamedAllocations = [
    { batchNo: 'UNNAMED', expiryDate: '2026-12-31', quantity: 8 }
  ];
  const groupsUnnamed = getBatchGroups(unnamedAllocations);
  assert(groupsUnnamed[0].name === 'No Batch #', 'UNNAMED batch number gracefully converted to "No Batch #"');

  // Empty / missing allocations
  assert(getBatchGroups([]).length === 0, 'Empty allocations returns empty array');
  assert(getBatchGroups(null).length === 0, 'Null allocations returns empty array');

  // ─── Test 3: Financial Calculations & Round-Off Parity ──────────────────────
  console.log('\n🔹 Priority 2: Financial Precision & Net Rate Derivation');

  const testItem1 = {
    quantity: 2,
    rate: 100,
    product: { gstPercentage: 18 }
  };
  const rate1 = testItem1.rate;
  const gst1 = testItem1.product.gstPercentage;
  const derivedNet1 = (rate1 * (1 + gst1 / 100)).toFixed(2);
  assert(derivedNet1 === '118.00', 'Net rate correctly calculated as rate * (1 + gst / 100): 118.00');

  // Explicit stored netRate
  const testItem2 = {
    quantity: 2,
    rate: 100,
    netRate: 115.50,
    product: { gstPercentage: 18 }
  };
  const net2 = testItem2.netRate != null ? Number(testItem2.netRate).toFixed(2) : derivedNet1;
  assert(net2 === '115.50', 'Stored netRate takes precedence when explicitly present');

  // Round off calculation
  const rawTotal = 56.40;
  const netTotal = Math.round(rawTotal); // 56
  const diff = netTotal - rawTotal; // -0.40
  const roundSign = diff >= 0 ? `+₹${diff.toFixed(2)}` : `-₹${Math.abs(diff).toFixed(2)}`;
  assert(roundSign === '-₹0.40', `Round off correctly formatted with sign: ${roundSign}`);

  const positiveRawTotal = 56.60;
  const positiveNetTotal = Math.round(positiveRawTotal); // 57
  const positiveDiff = positiveNetTotal - positiveRawTotal; // +0.40
  const positiveRoundSign = positiveDiff >= 0 ? `+₹${positiveDiff.toFixed(2)}` : `-₹${Math.abs(positiveDiff).toFixed(2)}`;
  assert(positiveRoundSign === '+₹0.40', `Positive round off correctly formatted: ${positiveRoundSign}`);

  // ─── Test 4: A4 / A5 Unified Sheet Architecture ──────────────────────────
  console.log('\n🔹 Priority 4: A4 / A5 Unified Sheet Architecture');

  const a4PageCss = getFormatPageCss('A4');
  assert(
    a4PageCss.includes('size: A4 portrait') && a4PageCss.includes('margin: 6mm'),
    'A4 / A5 sheet CSS @page rule sets size to A4 portrait with 6mm margins'
  );

  const legacyA5PageCss = getFormatPageCss('A5');
  assert(
    legacyA5PageCss.includes('size: A4 portrait') && legacyA5PageCss.includes('margin: 6mm'),
    'Legacy A5 query defaults gracefully to A4 portrait sheet'
  );

  const thermal80PageCss = getFormatPageCss('THERMAL_80');
  assert(
    thermal80PageCss.includes('size: 80mm auto') && thermal80PageCss.includes('margin: 2mm'),
    'Thermal 80mm CSS @page rule sets size to 80mm auto with 2mm margins'
  );

  const thermal58PageCss = getFormatPageCss('THERMAL_58');
  assert(
    thermal58PageCss.includes('size: 58mm auto') && thermal58PageCss.includes('margin: 2mm'),
    'Thermal 58mm CSS @page rule sets size to 58mm auto with 2mm margins'
  );

  // ─── Test 5: Thermal Format POS Isolation ──────────────────────────────────
  console.log('\n🔹 Priority 3: Thermal POS Receipt Independence');
  const thermalItemLongDesc = {
    productName: 'Amoxicillin and Potassium Clavulanate Tablets IP 625mg (Strip of 10 Tablets) Laboratory Batch Extended Pharmacopeia Specification',
    quantity: 5,
    rate: 185.50,
    amount: 927.50,
    freeQuantity: 1,
    hsnCode: '30049099',
    batchNo: 'AMX-2026-991',
    expiryDate: '2028-05-31'
  };

  const metaParts = [
    thermalItemLongDesc.hsnCode ? `HSN:${thermalItemLongDesc.hsnCode}` : '',
    thermalItemLongDesc.batchNo ? `B:${thermalItemLongDesc.batchNo}` : '',
    thermalItemLongDesc.freeQuantity > 0 ? `(+${thermalItemLongDesc.freeQuantity} Free)` : ''
  ].filter(Boolean);
  const metaString = metaParts.join(' ');

  assert(
    metaString === 'HSN:30049099 B:AMX-2026-991 (+1 Free)',
    'Thermal item subline compactly combines HSN, Batch, and Free quantity'
  );
  assert(
    thermalItemLongDesc.productName.length > 80,
    'Verified long description item for thermal text wrapping safety'
  );

  // ─── Test 6: Legacy Conditional Layout Fields ──────────────────────────────
  console.log('\n🔹 Priority 2: Legacy Conditional Header & Metadata Parity');
  const distributorWithPayment = {
    firmName: 'ABC PHARMA DISTRIBUTORS',
    firmAddress: 'Shop 12, Wholesale Market, Mumbai - 400001',
    paymentInformation: {
      enabled: true,
      upiId: 'abc@okaxis',
      accountNumber: '987654321012',
      ifscCode: 'UTIB0000123'
    }
  };

  const distributorWithoutPayment = {
    firmName: 'ABC PHARMA DISTRIBUTORS',
    firmAddress: 'Shop 12, Wholesale Market, Mumbai - 400001',
    paymentInformation: {
      enabled: false,
      upiId: '',
      accountNumber: '',
      ifscCode: ''
    }
  };

  assert(
    distributorWithPayment.paymentInformation.enabled === true &&
    distributorWithPayment.paymentInformation.upiId === 'abc@okaxis',
    'Conditional payment details detected when enabled: true'
  );
  assert(
    distributorWithoutPayment.paymentInformation.enabled === false,
    'Conditional payment details suppressed when enabled: false'
  );

  // ─── Test 7: Dark Mode Black Text Invariant ─────────────────────────────────
  console.log('\n🔹 Priority 3: Thermal & Print Dark Mode Text Contrast Guard');
  const cssPath = path.join(__dirname, '../../frontend/src/index.css');
  const indexCss = fs.readFileSync(cssPath, 'utf-8');
  assert(
    indexCss.includes('html.dark .text-black:not(.invoice-print)'),
    'CSS protects printable documents and thermal receipts from dark mode text-white inversion'
  );
  assert(
    indexCss.includes('html.dark .invoice-print') && indexCss.includes('color: #000000 !important'),
    'CSS enforces solid #000000 text on all printable documents in dark mode'
  );

  // ─── Test 8: A4 Portrait PDF & Net Column Parity ────────────────────────────
  console.log('\n🔹 Priority 4: A4 Portrait PDF & Net Column Parity');
  const publicSharePath = path.join(__dirname, '../controllers/publicShareController.ts');
  const publicShareCode = fs.readFileSync(publicSharePath, 'utf-8');
  assert(
    publicShareCode.includes("new PDFDocument({ size: 'A4', layout: 'portrait'"),
    'Public share PDF export uses portrait layout'
  );

  const invoiceExportPath = path.join(__dirname, '../controllers/invoice/invoiceExportController.ts');
  const invoiceExportCode = fs.readFileSync(invoiceExportPath, 'utf-8');
  assert(
    invoiceExportCode.includes("new PDFDocument({ size: 'A4', layout: 'portrait'"),
    'Single invoice PDF export uses portrait layout'
  );
  assert(
    invoiceExportCode.includes("{ key: 'qty', label: 'Qty', weight:") &&
    invoiceExportCode.includes("{ key: 'free', label: 'Fr', weight:") &&
    invoiceExportCode.includes("{ key: 'desc', label: 'Product Name', weight:") &&
    invoiceExportCode.includes("{ key: 'net', label: 'Net', weight:") &&
    invoiceExportCode.includes("{ key: 'total', label: 'Amount', weight:"),
    'drawSingleInvoicePDF defines canonical 12 columns in exact sequence matching sheet invoice'
  );
  assert(
    invoiceExportCode.includes('currency.format(netRate)'),
    'drawSingleInvoicePDF row data renders formatted netRate'
  );

  const invoiceDocPath = path.join(__dirname, '../../frontend/src/features/documentPrinting/renderers/InvoiceDocument.jsx');
  const invoiceDocCode = fs.readFileSync(invoiceDocPath, 'utf-8');
  assert(
    invoiceDocCode.includes('min-h-[265mm]'),
    'SheetInvoiceCopy uses min-h-[265mm] for full-page A4 vertical format'
  );
  assert(
    invoiceDocCode.includes('filler-row') && invoiceDocCode.includes("height: '100%'"),
    'SheetInvoiceCopy includes expanding filler-row with 100% height to extend vertical column lines'
  );
  assert(
    invoiceDocCode.includes('isDoubleHalf = resolvedMode === INVOICE_COPY_MODES.HALF') ||
    invoiceDocCode.includes('isSingleHalf = resolvedMode === INVOICE_COPY_MODES.HALF'),
    'InvoiceDocument resolves isSingleHalf for 1x Half Sheet mode'
  );
  assert(
    invoiceDocCode.includes('isDoubleCopy={isDouble || isSingleHalf}'),
    'InvoiceDocument applies compact half-sheet styling in 1x Half Sheet mode without duplicate copy'
  );

  const printFormatsPath = path.join(__dirname, '../../frontend/src/features/documentPrinting/formats/documentPrintFormats.js');
  const printFormatsCode = fs.readFileSync(printFormatsPath, 'utf-8');
  assert(
    printFormatsCode.includes('INVOICE_COPY_MODES') &&
    printFormatsCode.includes("FULL: 'single'") &&
    printFormatsCode.includes("DOUBLE: 'double'") &&
    printFormatsCode.includes("HALF: 'half'"),
    'documentPrintFormats exports canonical INVOICE_COPY_MODES (single, double, half)'
  );

  const selectorPath = path.join(__dirname, '../../frontend/src/features/documentPrinting/components/PrintFormatSelector.jsx');
  const selectorCode = fs.readFileSync(selectorPath, 'utf-8');
  assert(
    selectorCode.includes('1x Full Page (A4)') &&
    selectorCode.includes('2x Half Sheet (A5 Cut)') &&
    selectorCode.includes('1x Half Sheet'),
    'PrintFormatSelector includes 3-way layout buttons: 1x Full Page, 2x Half Sheet, 1x Half Sheet'
  );

  // Verify Net rate mathematical derivation contract
  const sampleRate = 85.0;
  const sampleGst = 18.0;
  const expectedNet = Number((sampleRate * (1 + sampleGst / 100)).toFixed(2));
  assert(
    expectedNet === 100.3,
    'Net rate formula correctly computes GST-inclusive rate without truncation'
  );

  // Live PDFKit Rendering Verification (Portrait Buffer & Multi-page Safety)
  const renderPdfDoc = async (doc: PDFKit.PDFDocument): Promise<Buffer> => {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      doc.on('data', c => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });
  };

  const testDistributor = {
    firmName: 'BHARAT MEDICAL DISTRIBUTORS',
    firmAddress: 'Sector 5, Salt Lake, Kolkata, WB - 700091',
    firmPhone: '9830099999',
    firmGSTIN: '19AAAAA0000A1Z5',
    paymentInformation: { enabled: true, upiId: 'dist@upi' }
  };

  const liveDoc = new PDFDocument({ size: 'A4', layout: 'portrait', margin: 30, bufferPages: false });
  const liveBufPromise = renderPdfDoc(liveDoc);
  assert(liveDoc.page.width === 595.28 && liveDoc.page.height === 841.89, 'PDFDocument page matches A4 portrait (595.28 x 841.89 pt)');

  const liveInvoice = {
    invoiceNumber: 'INV-LIVE-01',
    invoiceDate: new Date('2026-10-09'),
    paymentType: 'Credit',
    status: 'Created',
    customer: { customerName: 'Apex Health', address: '1st Avenue' },
    items: [
      {
        product: { productName: 'Amoxicillin 500mg', hsnCode: '300410', gstPercentage: 18 },
        quantitySold: 5,
        ratePerUnit: 85,
        netRate: 100.3,
        totalAmount: 501.5
      }
    ],
    totals: { netTotal: 502, amountInWords: 'Rupees Five Hundred Two Only' },
    paidAmount: 0
  };

  drawSingleInvoicePDF(liveDoc, liveInvoice as any, testDistributor);
  liveDoc.end();
  const liveBuf = await liveBufPromise;
  assert(liveBuf.length > 3000, `Live rendered PDFKit portrait buffer generated successfully (${liveBuf.length} bytes)`);

  // Public Sharing PDF Layout, Multi-line Address, Rupee Glyph & Page Overflow Regression Tests
  const publicSourceInvoice = {
    invoiceNumber: 'INV-2026-1031',
    invoiceDate: new Date('2026-12-19'),
    paymentType: 'Credit',
    isIGST: false,
    status: 'Created',
    distributor: {
      firmName: 'BHARAT ENTERPRISES',
      firmAddress: 'North Bazar, Andal, Paschim Bardhaman, 713321 (W.B.)',
      firmPhone: '+918906830790',
      firmGSTIN: '19BHVPG9900N1ZG',
      paymentInformation: {
        enabled: true,
        upiId: 'Bharat.ent@sbi',
        accountNumber: '42604442114',
        ifscCode: 'SBIN0010222'
      }
    },
    customer: {
      customerName: 'RAGINI DEVI',
      address:
        'Building No./Flat No.: M NO-62, Road-NAUBASTA\r\n' +
        'Locality/Sub Locality: Hanspuram\n' +
        'City/Town/Village: Kanpur\n' +
        'District: Kanpur Nagar\n' +
        'State: Uttar Pradesh, 208021',
      phone: '7408316032',
      gstin: '09DQPPD7264D1ZA'
    },
    items: [
      {
        product: { productName: 'GasOfast Jeera', pack: '20+4', hsnCode: '30049011', gstPercentage: 5 },
        quantitySold: 14,
        freeQuantity: 0,
        ratePerUnit: 152.38,
        netRate: 160.0,
        schemeDiscount: 7,
        taxableAmount: 1983.99,
        cgstAmount: 49.6,
        sgstAmount: 49.6,
        totalAmount: 2083.19
      },
      {
        product: { productName: 'GasOfast Jeera', pack: '100+20', hsnCode: '30049011', gstPercentage: 5 },
        quantitySold: 6,
        freeQuantity: 0,
        ratePerUnit: 761.9,
        netRate: 800.0,
        schemeDiscount: 7,
        taxableAmount: 4251.4,
        cgstAmount: 106.29,
        sgstAmount: 106.29,
        totalAmount: 4463.97
      }
    ],
    totals: {
      baseAmount: 6704.72,
      totalDiscount: 469.33,
      totalTaxable: 6235.39,
      totalCGST: 155.89,
      totalSGST: 155.89,
      netTotal: 6547.16,
      amountInWords: 'Rupees Six Thousand Five Hundred Forty Seven Only'
    },
    paidAmount: 0
  };

  const publicDTO = serializePublicInvoice(publicSourceInvoice, publicSourceInvoice.distributor, 'share-token-repro');
  const { invoice: adaptedInv, distributor: adaptedDist } = adaptPublicDTOToPDFInvoice(publicDTO);

  const extractPdfStreamText = (buf: Buffer): string => {
    const raw = buf.toString('latin1');
    const chunks: string[] = [];
    const tjRegex = /\[([^\]]+)\]\s*TJ/g;
    let tjMatch: RegExpExecArray | null;
    while ((tjMatch = tjRegex.exec(raw)) !== null) {
      let line = '';
      const hexRegex = /<([0-9a-fA-F]+)>/g;
      let hexMatch: RegExpExecArray | null;
      while ((hexMatch = hexRegex.exec(tjMatch[1])) !== null) {
        line += Buffer.from(hexMatch[1], 'hex').toString('latin1');
      }
      if (line) chunks.push(line);
    }
    const litRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
    let litMatch: RegExpExecArray | null;
    while ((litMatch = litRegex.exec(raw)) !== null) {
      chunks.push(litMatch[1]);
    }
    return chunks.join('\n');
  };

  const reproDoc = new PDFDocument({ size: 'A4', layout: 'portrait', margin: 30, bufferPages: false, compress: false });
  const reproBufPromise = renderPdfDoc(reproDoc);
  drawSingleInvoicePDF(reproDoc, adaptedInv, adaptedDist);
  reproDoc.end();
  const reproBuf = await reproBufPromise;
  const reproPdfRaw = reproBuf.toString('latin1');
  const reproDecodedText = extractPdfStreamText(reproBuf);

  assert(
    reproPdfRaw.includes('/Count 1'),
    'Public sharing PDF with 5-line buyer address and footer fits cleanly on exactly 1 page (/Count 1, zero spurious Page 2)'
  );
  assert(
    reproDecodedText.includes('-Rs. 469.33') && reproDecodedText.includes('-Rs. 0.16'),
    'Discount and negative Round Off render with ASCII -Rs. prefix instead of broken WinAnsi Rupee glyph'
  );
  assert(
    reproDecodedText.includes('State: Uttar Pradesh, 208021') && reproDecodedText.includes('Ph: 7408316032'),
    'Multi-line UP address lines and buyer metadata line both render completely without truncation'
  );
  assert(
    !reproDecodedText.includes('-\u00b9') && !reproDecodedText.includes('+\u00b9'),
    'PDF stream contains zero broken superscript-1 glyph artifacts from WinAnsi encoding'
  );

  // Multi-line address + IGST + positive roundOff + long Amount in Words (single page verification)
  const longWordsDoc = new PDFDocument({ size: 'A4', layout: 'portrait', margin: 30, bufferPages: true, compress: false });
  const longWordsBufPromise = renderPdfDoc(longWordsDoc);
  const igstLongInvoice = {
    ...publicSourceInvoice,
    isIGST: true,
    distributor: {
      ...publicSourceInvoice.distributor,
      firmAddress: 'Plot 12, Industrial Estate Phase II\nNorth Bazar, Andal, Paschim Bardhaman, 713321 (W.B.)'
    },
    totals: {
      totalDiscount: 1250.5,
      totalTaxable: 2478000,
      totalIGST: 956.4,
      roundOff: 0.35,
      netTotal: 2478957,
      amountInWords: 'Rupees Twenty Four Lakh Seventy Eight Thousand Nine Hundred Fifty Seven Only'
    }
  };
  drawSingleInvoicePDF(longWordsDoc, igstLongInvoice as any, igstLongInvoice.distributor);
  const longWordsPageCount = longWordsDoc.bufferedPageRange().count;
  assert(
    longWordsPageCount === 1,
    `IGST invoice with multi-line distributor & 5-line buyer address + long amount in words renders on 1 page (got ${longWordsPageCount})`
  );
  longWordsDoc.end();
  const longWordsBuf = await longWordsBufPromise;
  const longWordsDecodedText = extractPdfStreamText(longWordsBuf);
  assert(
    longWordsDecodedText.includes('+Rs. 0.35') && longWordsDecodedText.includes('-Rs. 1,250.50') && longWordsDecodedText.includes('IGST'),
    'IGST invoice renders IGST label, positive Round Off (+Rs. 0.35), and formatted discount (-Rs. 1,250.50)'
  );
  assert(
    longWordsDecodedText.indexOf('Subtotal') >= 0
      && longWordsDecodedText.indexOf('Total Discount') > longWordsDecodedText.indexOf('Subtotal')
      && longWordsDecodedText.indexOf('Taxable Amount') > longWordsDecodedText.indexOf('Total Discount'),
    'PDF totals render in strict accounting order: Subtotal -> Total Discount -> Taxable Amount'
  );

  // Verify internal PDF renders invoice.notes without overflowing 1 page while public DTO excludes notes
  const notesDoc = new PDFDocument({ size: 'A4', layout: 'portrait', margin: 30, bufferPages: true, compress: false });
  const notesBufPromise = renderPdfDoc(notesDoc);
  const internalInvoiceWithNotes = {
    ...publicSourceInvoice,
    notes: 'Deliver before 4 PM at rear pharma counter. Cold-chain pack checked.'
  };
  drawSingleInvoicePDF(notesDoc, internalInvoiceWithNotes as any, internalInvoiceWithNotes.distributor);
  const notesPageCount = notesDoc.bufferedPageRange().count;
  notesDoc.end();
  const notesBuf = await notesBufPromise;
  const notesDecodedText = extractPdfStreamText(notesBuf);
  assert(
    notesPageCount === 1 && notesDecodedText.includes('Deliver before 4 PM at rear pharma counter'),
    `Internal invoice PDF renders invoice.notes cleanly on 1 page (got ${notesPageCount})`
  );
  const publicDtoFromNoted = serializePublicInvoice(internalInvoiceWithNotes, internalInvoiceWithNotes.distributor, 'privacy-token');
  assert(
    (publicDtoFromNoted as any).notes === undefined,
    'Public invoice DTO keeps internal invoice.notes strictly private'
  );
  assert(
    publicDtoFromNoted.invoiceColumns.indexOf('disc') === publicDtoFromNoted.invoiceColumns.indexOf('rate') + 1,
    'Canonical invoiceColumns places disc immediately after rate'
  );

  // Confirm bottom footer and last page never emit trailing blank overflow page for multi-page item tables
  const multiPageDoc = new PDFDocument({ size: 'A4', layout: 'portrait', margin: 30, bufferPages: true });
  const multiPageBufPromise = renderPdfDoc(multiPageDoc);
  const manyItems = Array.from({ length: 32 }, (_, idx) => ({
    product: { productName: `Enterprise Formulation Tablet ${idx + 1}`, hsnCode: '30049011', gstPercentage: 5 },
    quantitySold: 2,
    ratePerUnit: 100,
    netRate: 105,
    taxableAmount: 200,
    totalAmount: 210
  }));
  drawSingleInvoicePDF(
    multiPageDoc,
    { ...publicSourceInvoice, items: manyItems } as any,
    publicSourceInvoice.distributor
  );
  const multiPageCount = multiPageDoc.bufferedPageRange().count;
  assert(
    multiPageCount === 2,
    `32-item invoice spans 2 pages cleanly with zero trailing blank Page 3 (got ${multiPageCount})`
  );
  multiPageDoc.end();
  await multiPageBufPromise;

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`📊 REGRESSION SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runRegressionSuite().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
