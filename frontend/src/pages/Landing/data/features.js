/**
 * Authoritative capability and pricing fallback data for Bharat Enterprise.
 * Grounded in backend/saas/shared/features.ts, Invoice.js, inventoryService.ts,
 * customerController.js, documentPrintFormats.js, and activityTracker.js.
 */

export const WORKFLOW_STAGES = [
  {
    id: 'inward',
    stepNo: '01',
    title: 'Purchase & Batch Entry',
    trigger: 'Stock Arrives',
    dbEffect: 'Logs batch number, expiry date, purchase cost, and selling MRP ready for billing.',
    detail:
      'Enter supplier purchase bills with batch codes, expiry dates, purchase rates, and MRPs so your godown and billing counter always stay in sync.',
    specTag: 'Batch B24-1003 · Expiry 02/28 · MRP ₹112',
    exampleLabel: 'Supplier inward · Sharma Distributors',
    exampleRows: [
      ['Batch Entered', 'B24-1003 (120 packs)'],
      ['Expiry & MRP', '02/2028 · ₹112.00'],
      ['Counter Status', 'Ready for sale'],
    ],
  },
  {
    id: 'billing',
    stepNo: '02',
    title: 'GST & IGST Billing at MRP or Rate',
    trigger: 'Counter & Inter-State Sale',
    dbEffect: 'Separates taxable base, CGST + SGST or Out-of-State IGST, and whole-rupee round-off.',
    detail:
      'Pick products at tax-inclusive selling rates with HSN codes and discounts, and toggle between intra-state CGST + SGST or Out-of-State Bill (IGST). Return credit notes automatically inherit the parent tax regime.',
    specTag: 'CGST + SGST (6%+6%) or IGST (12%) · Public PDF Share',
    exampleLabel: 'Tax break-up · ₹952.00 bill',
    exampleRows: [
      ['Taxable Value', '₹850.00 (Ex-Tax @ ₹85.00)'],
      ['Intra CGST+SGST / Out-of-State IGST', '₹51+₹51 / ₹102 IGST'],
      ['Rounded Payable', '₹952.00 only'],
    ],
  },
  {
    id: 'fifo',
    stepNo: '03',
    title: 'Oldest Expiry Goes First',
    trigger: 'Auto Batch Pick',
    dbEffect: 'Sells earlier-expiry stock first and puts differing MRPs onto separate invoice lines.',
    detail:
      'When two shipments have different expiry dates or MRPs, Bharat Enterprise automatically clears the earlier-expiry batch first and prints differing MRPs on separate bill lines.',
    specTag: 'Oldest batch picked first · Zero MRP mix-up',
    exampleLabel: 'Selling 55 units across two shipments',
    exampleRows: [
      ['Line 1 · Batch B24-0918', '40 units · Exp 09/26 · MRP ₹110'],
      ['Line 2 · Batch B25-0114', '15 units · Exp 01/27 · MRP ₹124'],
      ['Stock Remaining', 'B25-0114: 50 left'],
    ],
  },
  {
    id: 'khata',
    stepNo: '04',
    title: 'Party Khata & Collections',
    trigger: 'Payments & Returns',
    dbEffect: 'Updates customer balance after every credit bill, Cash/UPI collection, or return note.',
    detail:
      'Credit invoices add to party dues while Cash, UPI, bank transfers, and return credit notes reduce balances in date order — always tallying down to the exact paisa.',
    specTag: '₹18,240 billed - ₹4,371.50 UPI = ₹13,868.50 due',
    exampleLabel: 'Party passbook · Verma Chemists',
    exampleRows: [
      ['03 Oct · Credit Bill', '+ ₹18,240.00 Dr'],
      ['08 Oct · UPI Received', '- ₹4,371.50 Cr'],
      ['Net Balance Due', '₹13,868.50 Dr'],
    ],
  },
  {
    id: 'registers',
    stepNo: '05',
    title: 'GST Filing & Staff Control',
    trigger: 'Reports & Team',
    dbEffect: 'Exports exact 0%–28% CGST, SGST, and IGST totals for your CA and locks sensitive margins per staff role.',
    detail:
      'Download exact tax registers split cleanly across 0%, 5%, 12%, 18%, and 28% slabs (with CGST, SGST, IGST, and inter-state counts) alongside Cash/UPI closeouts, while controlling what each staff role can use.',
    specTag: 'Slabs 0/5/12/18/28% · CGST/SGST/IGST · Custom Staff Roles',
    exampleLabel: 'Month-end closeout & team lock',
    exampleRows: [
      ['GST Register Export', 'Excel, CSV & PDF ready for CA'],
      ['Counter Billing Staff', 'Bills only (margins hidden)'],
      ['Payment Collector', 'Receipts & party due views'],
    ],
  },
];

export const CANONICAL_PLANS = [
  {
    id: 'starter',
    code: 'STARTER',
    name: 'Starter',
    baseMonthlyPrice: 299,
    description: 'Essential GST billing and customer accounts for single-counter shops.',
    features: [
      'Dashboard & Daily Summary',
      'Customer Directory',
      'Product Catalog',
      'Create & Print Invoices',
      'Invoice History & Downloads',
      'Core Sales Reports',
    ],
    popular: false,
    ctaText: 'Start with Starter',
  },
  {
    id: 'business',
    code: 'BUSINESS',
    name: 'Business',
    baseMonthlyPrice: 499,
    description: 'Complete wholesale flow with suppliers, expiry batches, payments, and Khata.',
    features: [
      'Everything in Starter, plus:',
      'Supplier Directory',
      'Purchase Bills & Cost Tracking',
      'Stock In/Out History Ledger',
      'Cash & UPI Collections',
      'Credit Notes & Expiry Returns',
      'Customer Khata Passbooks',
      'Manual Balance Adjustments',
      'Party Outstanding Follow-ups',
    ],
    popular: true,
    ctaText: 'Choose Business',
  },
  {
    id: 'professional',
    code: 'PROFESSIONAL',
    name: 'Professional',
    baseMonthlyPrice: 699,
    description: 'Multi-staff permissions, CA-ready GST tax reports, and expiry/stock insights.',
    features: [
      'Everything in Business, plus:',
      'Staff Logins & Permission Roles',
      'Staff Activity & Work Logs',
      'Bill & Receipt Audit History',
      'Slab-Wise GST Tax Reports',
      'Detailed Profit & Margin Reports',
      'Near-Expiry & Fast-Mover Insights',
    ],
    popular: false,
    ctaText: 'Choose Professional',
  },
];

export const DURATION_DISCOUNTS = [
  { durationMonths: 1, label: 'Monthly', discountPercent: 0 },
  { durationMonths: 3, label: '3 Months', discountPercent: 5 },
  { durationMonths: 6, label: '6 Months', discountPercent: 10 },
  { durationMonths: 12, label: 'Annual', discountPercent: 20 },
];

export const RBAC_SPECS = [
  {
    title: 'Separate Staff Roles for Every Counter',
    meta: '6 Ready Presets + Custom',
    detail:
      'Give counter staff fast billing access or limit collectors to receipts, while keeping purchase prices, profit reports, and bill deletions strictly for owners.',
  },
  {
    title: 'Private Shop Data & Protected Logins',
    meta: 'Isolated Shop Workspace',
    detail:
      'Each store stays cleanly separated on encrypted login sessions so shared billing PCs never expose raw account credentials.',
  },
  {
    title: 'Daily Staff Activity & Cash Accountability',
    meta: 'Full Audit Trail',
    detail:
      'Track how many bills each employee generated, payments collected via Cash vs UPI, and stock adjustments made across every shift.',
  },
  {
    title: 'Quick Search (Ctrl+K) & Accountant Exports',
    meta: 'One-Click PDF & CSV',
    detail:
      'Jump straight to any party, bill, or batch with a keystroke, and download formatted GST summaries or customer statements whenever your CA asks.',
  },
];
