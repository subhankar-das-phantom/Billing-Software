# Bharat Enterprise — Statutory GST & Inter-State IGST Billing (v2.13.0)

> Itemized GST tax computation, intra-state CGST+SGST & Out-of-State IGST switching, Credit Note inheritance, format-aware printing, public invoice sharing, and exact slab reporting.

Bharat Enterprise implements an itemized, audit-grade GST invoicing engine designed for Indian distributors, wholesalers, and medical traders.

---

## 1. Invoice Numbering & Header Metadata

* **Continuous Sequence**: `INV-YYYY-XXXX` generated atomically per tenant per fiscal year.
* **Distributor (Supplier) Details**: Firm Name, Address, Phone, GSTIN, Drug License (DL Forms 20B/21B), and opt-in UPI/Bank Payment Information.
* **Customer (Buyer) Details**: Name, multi-line billing/delivery address, Phone, GSTIN, and DL number.
* **Line Item Fields**: Product Name, HSN/SAC Code, Pack format, Quantity Sold, Free Scheme Quantity (`Fr`), Batch Lot & Expiry (`MM/YY`), MRP, Rate, Tax-Inclusive Net Rate, Scheme Discount (`%`), GST Slab (`0%`, `5%`, `12%`, `18%`, `28%`), Taxable Amount, CGST, SGST, IGST, and Line Total.

---

## 2. Tax Regime Calculation (Intra-State CGST/SGST vs. Inter-State IGST)

Taxes compute strictly line-by-line without intermediate paise truncation:

$$\text{Base Amount} = \text{Quantity Sold} \times \text{Rate Per Unit}$$

$$\text{Discount Amount} = \text{Base Amount} \times \left(\frac{\text{Scheme Discount \%}}{100}\right)$$

$$\text{Taxable Amount} = \text{Base Amount} - \text{Discount Amount}$$

$$\text{Total GST} = \text{Taxable Amount} \times \left(\frac{\text{GST \%}}{100}\right)$$

* **Intra-State Default (`isIGST = false`)**:
  $$\text{CGST} = \frac{\text{Total GST}}{2}, \quad \text{SGST} = \frac{\text{Total GST}}{2}, \quad \text{IGST} = 0$$
* **Inter-State / Out-of-State (`isIGST = true`)**:
  $$\text{IGST} = \text{Total GST}, \quad \text{CGST} = 0, \quad \text{SGST} = 0$$

Switching tax regime preserves `taxableAmount`, `gstAmount`, `netTotal`, `roundOff`, `finalTotal`, and customer receivables unchanged—only reallocating tax components cleanly.

### Out-of-State Bill (IGST) Toggle & Concurrency Controls
* Operators can enable **"Out-of-State Bill (IGST)"** directly during **Invoice Creation / Editing** (`InvoiceCreatePage`) or toggle an active invoice from **Invoice View** (`PUT /api/invoices/:id/tax-type`).
* Toggling tax regime on View enforces `invoices.edit` permission, optimistic `updatedAt` concurrency verification (`409` on concurrent edits), cancelled-invoice guards, and Credit Note lock checks.

---

## 3. Credit Notes, IGST Inheritance & Section 34 Guardrail

* **Automatic Inheritance**: Creating a sales return Credit Note against an invoice automatically inherits `isIGST` from the parent invoice, persisting item `igstAmount` and `totals.totalIGST` alongside stock restoral and ledger credit.
* **Post-Credit-Note Regime Lock**: Once any Credit Note has been issued against an invoice, switching `isIGST` on that parent invoice is locked to maintain GST Section 34 return consistency.

---

## 4. Invoice Lifecycle

1. **Created**: Inventory (or FEFO/selected batch lots) atomically decremented; Credit bills debit customer khata balance.
2. **Printed**: Format-aware output generated across sheet or POS printers.
3. **Cancelled**: Transaction reversed atomically—stock/batches restored, customer balance credited, and immutable audit trail preserved (`dueAmount = 0`).

---

## 5. Format-Aware Printing, Public Share Links & PDF / Excel Exports

* **Supported Print Layouts**:
  * **A4 / A5 (1x Full Page)**: Full-height invoice (`min-h-[265mm]`) with extending vertical column lines.
  * **A4 / A5 (2x Half Sheet)**: Original for Recipient + Duplicate/Transporter copy with dashed divider line.
  * **A4 / A5 (1x Half Sheet)**: Single compact half-sheet format without duplicate copy.
  * **Thermal 80mm & Thermal 58mm**: High-contrast POS receipt roll layouts.
* **Configurable 12 Columns**: Customize visibility for `Qty`, `Fr`, `Product Name`, `HSN`, `Batch`, `Expiry`, `MRP`, `Rate`, `Net`, `Disc%`, `GST%`, and `Amount`.
* **Public Shared Invoices & A4 PDFs**:
  * Encrypted capability share URLs (`/share/:token`, `noindex, nofollow, noarchive`) display a customer-safe invoice view (`PublicInvoicePage`) and serve A4 Portrait PDFs (`GET /api/public/invoice/:token/pdf`).
  * Both public and authenticated PDF exports use `drawSingleInvoicePDF`, dynamically pre-measuring multi-line buyer addresses and header blocks so text never overlaps, using WinAnsi-compatible `Rs.` prefixes, and suppressing empty trailing footer pages.
* **Excel & CSV Exports**: Export invoices and slab-wise GST summaries (exact `Taxable`, `CGST`, `SGST`, `IGST`, `Total GST`, and inter-state counts across `0%`–`28%`) directly for CA reconciliation.
