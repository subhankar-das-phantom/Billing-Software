# 📘 Bharat Enterprise - User Guide (Version 2.13.0)

> 💡 **Tip:** The system is fully optimized for mobile devices with edge swipe gestures. Swipe right from the left screen edge to open the navigation drawer, and swipe left anywhere to close it.

---

## 1. Introduction

Bharat Enterprise Billing System is an all-in-one cloud business operations platform. It combines high-speed sales invoicing with **inward purchase recording, dual-mode inventory with automated FIFO & manual batch tracking, customer/supplier ledgers, operational reports, and granular employee permissions**.

Designed to eliminate stock mismatches, manual calculation errors, and lost bills, it operates smoothly across phones, tablets, and desktop workstations.

---

## 2. Core Navigation & Layout

- **Header Bar**: Displays current tenant firm details, quick action shortcuts, global search, and profile settings.
- **Sidebar Drawer**:
  - **Billing & Invoices**: Create sales bills, view invoice history, issue credit notes.
  - **Purchases & Suppliers**: Record vendor bills, manage supplier profiles, track vendor payables.
  - **Inventory & Batches**: Inspect products, view batch lots, track stock movements.
  - **Ledger & Collections**: Unified customer ledgers, daily collections by payment mode (Cash, UPI, Bank).
  - **Reports & Intelligence**: Procurement summaries, inward flow, expiry risk horizons, and GST reports.
  - **Team Management**: Staff provisioning and role-based permissions (Admin only).
  - **Subscription & Billing**: Plan overview, upgrade options, and referral dashboard.
- **Mobile Gestures**:
  - **Swipe Right** from the left edge of the screen to open the sidebar.
  - **Swipe Left** or tap outside to close it.

---

## 3. Inventory Tracking Modes (Batch ON vs. Batch OFF)

The system supports two flexible inventory models configurable per business preference under **Settings → Preferences**:

### Mode A: Standard Stock Tracking (Batch OFF)
- Inventory is tracked as a single pooled quantity (`currentStockQty`).
- Adding stock increases product quantity directly; selling decreases it.
- Best for businesses that do not require tracking distinct manufacturing dates or lot numbers.

### Mode B: Batch & FIFO Tracking (Batch ON)
- Inventory is tracked across distinct batch lot numbers with individual expiry dates and purchase rates.
- **Automated FIFO Allocation**: During invoice creation, the system automatically allocates the oldest received/unexpired batch lots first to minimize product expiration waste.
- **Manual Batch Allocation**: In the invoice creation screen, tap any item's batch badge to open the Batch Selection Modal. You can pick specific lot numbers or split a single item's quantity across multiple distinct batches.
- **Lazy Migration**: If you transition a product from Batch OFF to Batch ON, existing quantities transition seamlessly without requiring database migrations.

---

## 4. Inward Purchases (`DRAFT → COMPLETED → CANCELLED`)

To record new incoming stock from distributors or manufacturers:

1. Navigate to **Purchases → New Purchase**.
2. Select or create a **Supplier**. Enter their invoice reference number and billing date.
3. Add products:
   - Enter **Quantity** and **Free Quantity** (if applicable).
   - Enter **Purchase Rate**, **Selling Rate**, and **MRP**.
   - Enter **Batch Lot Number** and **Expiry Date** (for batch-tracked products).
4. Save the Purchase:
   - **Save as Draft**: Allows editing or reviewing later without changing warehouse inventory.
   - **Complete Purchase**: Immediately marks the bill as **COMPLETED**, atomically increases product stock, generates batch records, and creates an immutable `PURCHASE` movement entry in the inventory ledger.
5. **Cancelling a Purchase**:
   - If a completed purchase had an error, authorized personnel can cancel it.
   - The system creates a compensating `PURCHASE_RETURN` movement and atomically decrements inventory.
   - *Safety Guard:* If warehouse stock has already been sold and insufficient stock remains to reverse the purchase, cancellation is rejected to prevent negative inventory corruption.

---

## 5. Sales Invoicing & Billing

Creating an invoice is instantaneous:

1. Click **New Invoice** (or press keyboard shortcut `Alt + N` on desktop).
2. Select your **Customer** (auto-populates address, phone, GSTIN, and current balance).
3. Search and select **Products** (with optimistic instant insertion).
4. Review batch allocation:
   - The system automatically assigns lots using FEFO/FIFO.
   - Tap the batch pill to manually select lots or adjust batch splits if needed.
5. **Out-of-State Billing (IGST)**:
   - Invoices default to intra-state **CGST + SGST** (50/50 split of each item's GST rate).
   - Check **"Out-of-State Bill (IGST)"** during Invoice Creation/Editing (or toggle it directly on the **Invoice View** page) to apply 100% of GST to **IGST** with zero CGST/SGST.
6. Enter payment details (Full Payment, Partial Payment, or Credit).
7. Click **Save & Print** (supports `1x Full Page A4`, `2x Half Sheet`, `1x Half Sheet`, `Thermal 80mm`, or `Thermal 58mm`).

### Sharing Invoices Online & Downloading A4 PDFs
- Click **Share** on any saved invoice to copy an encrypted public invoice link (`/share/:token`).
- Customers can open the link in any browser without logging in and download a crisp, single-page A4 Portrait Tax Invoice PDF (showing either `CGST + SGST` or `IGST`, buyer GSTIN/DL, and multi-line addresses cleanly).
- For accounting reconciliation, export itemized records to **Excel (`.xlsx`)** or **CSV** with `IGST` columns intact.

### Smart & Safe Invoice Editing
If an invoice needs modification after creation:
- Changing quantities automatically calculates the **delta difference** (`newQty - oldQty`).
- Increasing a quantity deducts only the difference from stock.
- Decreasing a quantity restores only the excess back to stock.
- Eliminates common double-deduction and concurrency bugs.

---

## 6. Returns & Credit Notes

To process returned goods:
1. Open the original invoice from **Invoice History**.
2. Click **Create Return (Credit Note)**.
3. Select the returned items and quantities.
4. Saving generates an official GST credit note:
   - Automatically inherits **IGST** vs. **CGST + SGST** from the parent invoice.
   - Restores stock back to inventory atomically.
   - Credits the customer's balance for future bill offsets.
   - *Statutory Safeguard:* Once a Credit Note exists for an invoice, toggling **IGST** on the parent invoice is locked to keep GST Section 34 filings aligned.

---

## 7. Customer & Supplier Ledgers

### Customer Ledger
- View complete transactional history (Invoices, Receipts, Credit Notes, Opening Balances).
- Shows real-time running debit/credit balances.
- Export or print PDF ledger statements for customer account reconciliation.

### Daily Collections
- Real-time dashboard showing all payments collected today.
- Breaks down totals by payment channel: Cash, UPI, and Bank Transfer.

---

## 8. Reports & Inventory Intelligence

- **Supplier Procurement Reports**: Track total procurement spend, volume, and tax paid per supplier over any date range.
- **Product Inward Reports**: Audit incoming product volumes, average purchase rates, and suppliers.
- **Stock Movement Ledger**: Immutable chronological audit trail of all warehouse movements (`PURCHASE`, `SALE`, `SALE_RETURN`, `PURCHASE_RETURN`, `ADJUSTMENT`).
- **Exact Slab-Wise GST Reports (Professional Tier)**: View exact database-aggregated `Taxable`, `CGST`, `SGST`, `IGST`, `Total GST`, and inter-state bill counts across `0%`, `5%`, `12%`, `18%`, and `28%` slabs with 1-click CSV/PDF export.
- **Inventory Intelligence (Professional Tier)**:
  - **Expiry Horizon**: Early warnings for batches expiring within 30, 60, or 90 days.
  - **Stock Risk & Velocity**: Identifies fast-moving lines vs. stagnant lines at risk of spoilage.

> ℹ️ *Note: Operational reports provide inventory flow visibility and do not replace statutory chartered accounting, COGS certification, or tax filing advice.*

---

## 9. Team Management & Granular RBAC (Professional Tier)

Admins can create employee logins with granular permission toggles:
- Restrict access to discrete modules (Purchases, Invoices, Customers, Products, Reports).
- Separate read vs. create/edit/delete write access.
- Complete action audit logs attribute every transaction to the logged-in staff member.

---

## 10. Format-Aware Document Printing & Layouts

Bharat Enterprise provides an enterprise-grade, format-aware printing and PDF export subsystem tailored for standard laser/inkjet printers and point-of-sale (POS) thermal receipt printers.

### 10.1 Supported Document Formats
Every commercial document supports specialized layouts:
- **Invoices**:
  - **A4 / A5 (1x Full Page)**: Single full-page vertical tax invoice (`min-h-[265mm]`) with firm header, dual buyer/seller boxes, dynamic 12-column line items table, and bottom-pinned totals, tax breakdown, and signature block.
  - **A4 / A5 (2x Half Sheet)**: Two identical compact invoices printed on a single A4 sheet with a dashed `"Cut Here"` divider line.
  - **A4 / A5 (1x Half Sheet)**: Single compact half-sheet invoice (`min-h-[120mm]`) without duplicate copy or cut divider line, ideal for pre-cut A5 sheets or compact single-sheet billing.
  - **Thermal 80mm**: Standard 3-inch roll format for retail counters with high-contrast black text and condensed summary metrics.
  - **Thermal 58mm**: Compact 2-inch roll format for ultra-compact POS receipt printers.
- **Credit Notes**: A4, A5, Thermal 80mm, Thermal 58mm.
- **Payment Receipts**: A4 (half-fold voucher), A5, Thermal 80mm, Thermal 58mm.
- **Customer & Supplier Ledgers**: A4 & A5 high-density statements with running balances.
- **Daily Closeout Summaries**: A4 & A5 register audit summaries.

### 10.2 Printer Margin Settings (Default vs. None)
When clicking **Print** or pressing `Ctrl + P`, the browser's system print dialog will open:
- **Margins: Default (Recommended)**: Applies standard 6mm outer padding around the page. Ensures clean breathing room around all four edges with zero header clipping or bottom overflow.
- **Margins: None**: Applies 0mm margins edge-to-edge. The system automatically expands table borders and extends column grid lines to the bottom edge without creating blank page overflows.
- **Headers & Footers**: Always uncheck "Headers and Footers" in your browser print dialog to prevent the browser from printing unwanted URLs, dates, or page numbers at the top and bottom.

### 10.3 Column Customization (Sheet Formats)
On A4/A5 sheet formats, you can customize which table columns appear on your printed invoice:
1. In the invoice view or print dialog, click **Columns**.
2. Toggle individual columns on or off:
   - `Qty` (Quantity)
   - `Fr` (Free Quantity)
   - `Product Name`
   - `HSN` (Harmonized System of Nomenclature code)
   - `Batch` (Batch Lot Number)
   - `Expiry` (Expiration Date `MM/YY`)
   - `MRP` (Maximum Retail Price)
   - `Rate` (Selling Rate per unit)
   - `Net` (Tax-inclusive Net Rate)
   - `Disc%` (Discount percentage)
   - `GST%` (Applicable GST rate)
   - `Amount` (Line Item Total)
3. Columns automatically adjust their widths while maintaining the canonical column sequence. Continuous vertical grid lines extend from the line items down to the totals bar.
> 💡 *Note: Column toggles apply to Sheet formats (A4/A5). Thermal POS rolls use a fixed, high-density 3-line layout to guarantee legibility on narrow 58mm/80mm thermal paper.*

### 10.4 Customer & Supplier Ledger Printing
Ledger statements support multi-page printing with running balances:
- Running debit/credit rows flow cleanly across multiple pages.
- The summary closing balance, net transaction totals, and authorized signature blocks are placed in an isolated final block that prints strictly once at the end of the statement (no duplicate footers on intermediate pages).

### 10.5 Default Print Preferences
Administrators can set default paper formats for each document type:
1. Navigate to **Settings → Printing**.
2. Select your business's preferred format for each document type (e.g. Invoices → Thermal 80mm, Ledgers → A4).
3. Changes save instantly and automatically pre-select your preferred layout whenever opening the print dialog.

---

## 11. Frequently Asked Questions

**Q: Can I use the system without batch numbers or expiry dates?**  
*A:* Yes. Products work seamlessly without batch numbers or expiry dates. The system automatically assigns safe fallbacks ("No Batch") and standard pooled stock logic.

**Q: What happens if our subscription expires?**  
*A:* All business data remains 100% intact. An automatic 7-day grace period is granted. After grace, account capabilities transition to read-only mode until renewed. No records or purchases are ever deleted upon expiration or plan downgrade.

**Q: How do referral bonus days work?**  
*A:* Share your referral code from **Subscription → Referrals**. When a new business registers with your code and activates, bonus subscription days are automatically credited to your account.

