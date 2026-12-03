/**
 * Factual, source-verified operational FAQs for Bharat Enterprise.
 * Audited directly against Invoice.js, invoiceCalculator.js, inventoryService.ts,
 * customerController.js, documentPrintFormats.js, and EmployeePermissionsEditor.jsx.
 */

export const FAQS = [
  {
    question: 'How does Bharat Enterprise work out CGST and SGST from MRP or selling rates?',
    answer:
      'Your catalog rates include GST. When billing a customer, Bharat Enterprise separates the base taxable value and splits Central GST (CGST) and State GST (SGST) line-by-line with HSN codes, item discounts, whole-rupee round-off, and rupee wording.',
  },
  {
    question: 'How does expiry-first batch selling work when new stock arrives with a different MRP?',
    answer:
      'Every purchase lot keeps its own batch number, expiry date, purchase price, and MRP. Auto mode picks the earliest-expiring stock first so nothing spoils on the shelf. You can also choose batches manually; batches with different MRPs, selling rates, or tax rates automatically print on separate invoice lines.',
  },
  {
    question: 'How does Customer Khata keep bills, payments, and returns accurate?',
    answer:
      'Credit invoices add to what a customer owes, while Cash, UPI, Bank Transfer, Cheque payments, expiry return credit notes, and adjustments reduce the balance in exact date order — ready for WhatsApp sharing or A4 ledger printing.',
  },
  {
    question: 'Which printers and receipt sizes does Bharat Enterprise support?',
    answer:
      'Print directly to standard A4 sheets, A4 2-copy half-sheets (Customer Copy & Office/Transport Copy separated along a 148.5 mm cut line with an automatic alert when a bill exceeds 12 rows), 80mm counter rolls, and compact 58mm thermal slips. You can also send customers a private invoice link with a PDF download.',
  },
  {
    question: 'Can I restrict what staff members can see or edit?',
    answer:
      'Yes. Store owners choose from ready staff presets — Full Access, Billing Counter, Payment Collector, Storekeeper, Read-Only, or Custom permissions across 12 areas — while keeping purchase costs, profit margins, and staff activity logs protected.',
  },
  {
    question: 'Can I try the software before paying for a plan?',
    answer:
      'Yes. Every new shop starts with full access during the initial trial period so you can enter stock batches, test A4 or thermal bills, and try customer Khata passbooks before choosing a monthly or yearly plan.',
  },
  {
    question: 'Can I download GST and accounting reports for my CA?',
    answer:
      'Yes. Daily bill registers, 5-slab GST tax reports (0%, 5%, 12%, 18%, 28%), stock ledgers, purchase records, and customer Khata statements all export directly to CSV and PDF.',
  },
];
