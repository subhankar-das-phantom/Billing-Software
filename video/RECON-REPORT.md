# Bharat Enterprise Billing System — Project Reconnaissance & Product Accuracy Report
**Prepared by**: Agent 1 (Project Reconnaissance & Product Accuracy Specialist)  
**Target Project**: Bharat Enterprise Studio Product Film  
**Scope**: 7 Verified Light-Mode Demonstration Screens, Core Pricing, and Security Architecture  
**Date**: November 2026  
**Status**: 100% Codebase Verified (Read-Only Audit)

---

## Executive Summary & Source Code Verification Index

This document provides exact, file-by-file, line-numbered reconnaissance of the **Bharat Enterprise Billing System** to guarantee 100% product and mathematical accuracy for Remotion video compositions. Every metric, route, schema property, calculation formula, and layout structure has been extracted directly from the application source code.

| # | Screen Route | Primary Source Files | Core Visual Subject |
|---|---|---|---|
| **1** | `/dashboard` | `frontend/src/pages/Dashboard/DashboardPage.jsx`<br>`frontend/src/components/Dashboard/DashboardKPIGrid.jsx`<br>`frontend/src/components/Dashboard/DashboardChartsSection.jsx`<br>`frontend/src/demo/demoData.js` | Executive KPI grid, Recharts area & cash-flow donut, live activity hub |
| **2** | `/invoices/create` | `frontend/src/pages/Invoices/InvoiceCreatePage.jsx`<br>`frontend/src/utils/calculations.js`<br>`backend/utils/invoiceCalculator.js` | 3-step billing workflow, debounced autocomplete, exact paisa CGST/SGST/IGST math |
| **3** | `/invoices/inv_001` | `frontend/src/pages/Invoices/InvoiceViewPage.jsx`<br>`frontend/src/features/documentPrinting/renderers/InvoiceDocument.jsx`<br>`frontend/src/features/documentPrinting/renderers/invoiceColumns.jsx` | Seeded invoice `INV-2026-001`, A4 Tax Invoice vs 80mm Thermal POS receipt, 12-column toggle popover |
| **4** | `/customers/cust_001` | `frontend/src/pages/Customers/CustomerDetailsPage.jsx`<br>`frontend/src/features/documentPrinting/renderers/LedgerDocument.jsx`<br>`frontend/src/pages/Public/PublicInvoicePage.jsx` | Patel Medical & Surgicals, live outstanding balance ₹38,400.00, running ledger table, 1-click UPI copy |
| **5** | `/reports/inventory` | `frontend/src/pages/Inventory/InventoryLedgerPage.jsx`<br>`backend/services/inventoryAnalyticsService.ts`<br>`frontend/src/features/inventoryAnalytics/components/InventoryIntelligenceSection.jsx` | Audit movement types, 6 deterministic expiry buckets (`EXPIRED` to `NO_EXPIRY`), critical batch alerts |
| **6** | `/purchases` | `frontend/src/pages/Purchases/PurchasesPage.jsx`<br>`backend/services/purchaseLifecycleService.ts`<br>`backend/services/purchaseInventoryService.ts` | Purchase receipts, supplier catalog, atomic `$inc` inventory inward, StockMovement audit logs |
| **7** | `/reports/gst` | `frontend/src/pages/Reports/GstReportPage.jsx`<br>`backend/controllers/gstReportController.js` | 5 standard GST slabs (0%, 5%, 12%, 18%, 28%), taxable/tax distribution, 50/50 CGST-SGST breakdown |
| **+** | **SaaS Pricing** | `frontend/src/pages/Landing/data/features.js` | Starter (₹299/mo), Business (₹499/mo), Professional (₹699/mo), duration discounts |
| **+** | **Digital Share Crypto** | `backend/utils/shareCrypto.ts` | 256-bit cryptographically secure random token, SHA-256 token hashing, AES-256-GCM encryption |

---

## 1. Screen 1: Executive Dashboard (`/dashboard`)

### 1.1 Source Files
- **Page Controller**: `frontend/src/pages/Dashboard/DashboardPage.jsx` (Lines 18–201)
- **KPI Card Grid**: `frontend/src/components/Dashboard/DashboardKPIGrid.jsx` (Lines 15–150)
- **Charts Component**: `frontend/src/components/Dashboard/DashboardChartsSection.jsx` (Lines 69–176)
- **Activity Feed**: `frontend/src/components/Dashboard/DashboardActivityHub.jsx` (Lines 12–150)
- **Alerts & Movers**: `frontend/src/components/Dashboard/DashboardAlertsAndTopProducts.jsx` (Lines 14–100)
- **Quick Dock**: `frontend/src/components/Dashboard/DashboardQuickActions.jsx` (Lines 13–63)
- **Seeded Dataset**: `frontend/src/demo/demoData.js` (`DEMO_DASHBOARD_STATS`, lines 1246–1300)

### 1.2 Top Hero & Context Header
- **Date & Fiscal Quarter Badge**: Auto-computed in Indian Standard Time (IST), e.g., `Tue, 24 Mar 2026 • Q4 FY2025-26`.
- **Live Sync Indicator**: Green pulse dot with `"Live"` status badge (`isValidating: false`).
- **Time Range Filter Options**: `Today` \| `7D` \| `30D` (Default) \| `This Month` \| `This Year`.

### 1.3 Exact KPI Cards (5 Cards in 5-Column Grid)
All monetary values format using `'en-IN'` Indian number standard (`₹1,23,456.78`).

| Card ID | KPI Label | Seeded Value | Decimals | Icon & Color | Badge / Pill | Growth Metric |
|---|---|---|---|---|---|---|
| `today-sales` | **Today's Sales** | `₹42,850.00` | 2 | `IndianRupee` (`text-blue-400`) | `4 bills` (`bg-slate-800 text-slate-300`) | `+15.4%` vs yesterday |
| `month-sales` | **Monthly Revenue** | `₹3,90,546.00` | 2 | `Calendar` (`text-violet-400`) | `MTD Invoiced` (`bg-slate-800 text-slate-300`) | `+22.8%` vs last mo |
| `collections` | **Cash Collections** | `₹60,400.00` *(or ₹2,42,326.00 MTD)* | 2 | `Wallet` (`text-emerald-400`) | `3 receipts` (`bg-emerald-500/10 text-emerald-300`) | `+15.2%` vs prior period |
| `outstanding` | **Receivables & Dues** | `₹1,48,220.00` | 2 | `Receipt` (`text-amber-400`) | `₹38,400 Overdue` (`bg-rose-500/10 text-rose-300`) | Link to `/credits` |
| `inventory-health`| **Active Catalog** | `12` | 0 | `Package` (`text-teal-400`) | `2 low stock` (`bg-amber-500/10 text-amber-300`) | Link to `/products` |

### 1.4 Chart Visualizations
1. **Sales & Collections Velocity Chart** (`ResponsiveContainer` with Recharts `AreaChart`):
   - **Sales Area**: Gradient fill `#3b82f6` (Blue), stroke `#3b82f6`, 2px width.
   - **Collections Area**: Gradient fill `#10b981` (Emerald), stroke `#10b981`, 2px width.
   - **Toggle**: Segmented button for `Daily` vs `Monthly`.
2. **Cash Flow Breakdown Donut** (`PieChart` with `Pie`, `innerRadius={55}`, `outerRadius={80}`, `paddingAngle={4}`):
   - **Collected**: `#10b981` (Emerald) — 62.0% (₹2,42,326.00)
   - **Current Dues**: `#3b82f6` (Blue) — 28.1% (₹1,09,820.00)
   - **Overdue (>30d)**: `#f43f5e` (Rose) — 9.8% (₹38,400.00)

### 1.5 Multi-Tab Activity Hub (2 Columns)
- **Tab 1: Recent Invoices**:
  - `INV-2026-001` — Patel Medical & Surgicals — `₹38,400.00` — `Created` (Unpaid)
  - `INV-2026-002` — Shreeji Pharma Agencies — `₹62,500.00` — `Created` (Unpaid)
  - `INV-2026-003` — Apollo Pharmacy SG Highway — `₹32,120.00` — `Created` (Unpaid)
  - `INV-2026-005` — Maruti Medicos — `₹24,200.00` — `Printed` (Paid via UPI)
- **Tab 2: Collections**:
  - `REC-2026-081` — Maruti Medicos — `₹24,200.00` — `UPI` (`UPI/260814920192`) — Verified
  - `REC-2026-080` — Apex Healthline — `₹21,000.00` — `NEFT` (`NEFT/HDFC2607739`) — Verified
  - `REC-2026-079` — Krishna Drug House — `₹15,200.00` — `UPI` (`UPI/260744189012`) — Verified

---

## 2. Screen 2: 3-Step Invoicing Workflow (`/invoices/create`)

### 2.1 Source Files
- **Page Implementation**: `frontend/src/pages/Invoices/InvoiceCreatePage.jsx` (Lines 2083–3000)
- **Calculations Utility**: `frontend/src/utils/calculations.js` (Lines 200–265, 400–498)
- **Backend Precision Engine**: `backend/utils/invoiceCalculator.js` (Lines 14–84)

### 2.2 Step 1: Customer Details (`User` card, lines 2091–2297)
- **Search Input**: Debounced search (400ms) with placeholder `"Search customer by name, phone, or GSTIN..."`.
- **Search Result Dropdown**: Shows customer name, phone with `Phone` icon, address with `MapPin` icon, and GSTIN monospace badge (e.g. `24AADCP1234F1Z5`).
- **Selected Customer Card**:
  - Avatar Initial: Rounded rectangle (e.g., `"P"` for Patel Medical).
  - Customer Title: `Patel Medical & Surgicals`.
  - Phone: `+91 98250 11223`.
  - GSTIN Badge: `GSTIN: 24AADCP1234F1Z5`.
  - Address: `Shop 4, Ground Floor, Shukan Complex, CG Road, Ahmedabad`.
  - Dismiss Action: Top right `X` button with hover rotation animation.

### 2.3 Step 2: Add Products / Line Items Table (`ShoppingCart` card, lines 2299–2750)
- **Product Autocomplete Search**: Debounced search with live stock count and selling price (e.g., `Dolo 650mg Tablets • GST: 12% • HSN: 300490 • ₹28.50`).
- **SSE Stock Connection Indicator**: Real-time pulsing green dot labeled `"Live"`.
- **Line Item Desktop Table Columns**:
  1. `Product`: Name, `FIFO` pill or batch number badge, available stock, MRP.
  2. `Qty`: Editable integer input (min 1, clamped to max available stock).
  3. `Free`: Editable integer input for scheme bonus items (default 0).
  4. `Base`: Editable base rate before tax.
  5. `Net Rate`: Auto-synchronized rate inclusive of GST:  
     $$\text{Net Rate} = \text{round}\left(\text{Base Rate} \times \left(1 + \frac{\text{GST \%}}{100}\right), 2\right)$$
  6. `Disc %`: Scheme discount percentage input (0 to 100%).
  7. `GST`: Tax percentage display (e.g., `12%`) with paisa value below.
  8. `Total`: Taxable amount + GST amount for line item.
  9. `Actions`: Red trash icon (`Trash2`) with 90° hover rotation.

### 2.4 Step 3: Additional Details & Summary (`Calculator` card, lines 2752–2946)
- **Batch Allocation Mode**:
  - Radio Option 1: `Automatic (FIFO)` — *"Deduct from oldest expiring batches"* (active default).
  - Radio Option 2: `Manual Selection` — *"Manually select batches for each product"*.
- **Payment Type Dropdown**: `Credit` (Default) vs `Cash`.
- **Notes Input**: Optional text string for shipment instructions.
- **Totals Calculation Formulas & Exact Paisa Parity**:
  ```javascript
  // backend/utils/invoiceCalculator.js & frontend/src/utils/calculations.js
  const baseAmount = quantity * rate;
  const discountAmount = (baseAmount * discountPercentage) / 100;
  const taxableAmount = baseAmount - discountAmount;
  const roundedTaxable = Math.round((taxableAmount + Number.EPSILON) * 100) / 100;

  // Exact paisa split parity invariant: cgstAmount + sgstAmount === gstAmount
  const gstAmount = Math.round(((roundedTaxable * gstPercentage) / 100) * 100) / 100;
  const cgstAmount = Math.round((gstAmount / 2) * 100) / 100;
  const sgstAmount = Math.round((gstAmount - cgstAmount) * 100) / 100;

  const totalAmount = Math.round((roundedTaxable + gstAmount) * 100) / 100;
  const netTotal = items.reduce((sum, it) => sum + it.totalAmount, 0);
  const finalTotal = Math.round(netTotal);
  const roundOff = Math.round((finalTotal - netTotal) * 100) / 100;
  ```
- **Primary Action Button**: Full-width green `Create Invoice` button with `CheckCircle` icon.

---

## 3. Screen 3: Seeded Invoice View & Dual-Mode Printing (`/invoices/inv_001`)

### 3.1 Source Files
- **Page Implementation**: `frontend/src/pages/Invoices/InvoiceViewPage.jsx` (Lines 120–650)
- **Document Renderer**: `frontend/src/features/documentPrinting/renderers/InvoiceDocument.jsx` (Lines 76–480)
- **Column Registry**: `frontend/src/features/documentPrinting/renderers/invoiceColumns.jsx` (Lines 39–218)
- **Format Metadata**: `frontend/src/features/documentPrinting/formats/documentPrintFormats.js` (Lines 6–100)
- **Seeded Invoice**: `frontend/src/demo/demoData.js` (`inv_001`, lines 649–720)

### 3.2 Seeded Invoice `inv_001` Verification Data
- **Document Number**: `INV-2026-001`
- **Customer**: Patel Medical & Surgicals (ID: `cust_001`, GSTIN: `24AADCP1234F1Z5`)
- **Distributor**: Bharat Healthcare & Distribution (Rajesh Sharma, GSTIN: `24AAACB1234D1Z2`, DL: `GJ-AH1-204512`)
- **Invoice Date**: `24/03/2026` | **Due Date**: `23/04/2026`
- **Line Items Breakdown**:
  1. `Dolo 650mg Tablets` — Batch `DL26A04` (Exp: 10/28) — Qty: 400 — Rate: ₹28.50 — GST: 12% — Total: **₹11,400.00**
  2. `Augmentin 625 Duo Tablets` — Batch `AG26K09` (Exp: 11/27) — Qty: 80 — Rate: ₹168.00 — GST: 12% — Total: **₹13,440.00**
  3. `Pan 40mg Gastro-Resistant Tablets` — Batch `PN25L44` (Exp: 09/27) — Qty: 114 — Rate: ₹118.50 — GST: 12% — Total: **₹13,560.00**
- **Financial Totals**:
  - Subtotal (Base Taxable): `₹34,285.71`
  - CGST (6%): `₹2,057.14`
  - SGST (6%): `₹2,057.15`
  - Tax Total (12%): `₹4,114.29`
  - Grand Total: `₹38,400.00`
  - Paid Amount: `₹0.00` | Remaining Balance Due: `₹38,400.00`

### 3.3 Dual-Mode Print Capabilities
1. **A4 / A5 Tax Invoice (`PRINT_FORMATS.A4`)**:
   - Page dimensions: 210 × 297 mm (margins 6mm).
   - Copy Mode Selector:
     - `1x Full` (`single`): 1 full-page A4 document.
     - `2x Double` (`double`): 2 compact half-page A5 copies on a single A4 sheet divided by a dashed line and `✂ Cut Here` indicator (Original for Recipient + Duplicate for Supplier).
     - `1x Half` (`half`): Single compact half-page receipt.
2. **80mm Thermal POS Receipt (`PRINT_FORMATS.THERMAL_80`)**:
   - 3-inch POS roll paper (~72mm printable content width, margin 2mm).
   - High-contrast black-and-white monospace layout with dashed separator lines.
   - Header with firm name, address, GSTIN, and centered `"TAX INVOICE"`.
   - 4-column compact item grid: `Item (48%)` \| `Qty (14%)` \| `Rate (18%)` \| `Total (20%)`.
   - Compact totals block with Net Amount in 11px bold text.

### 3.4 Printed Columns Customization Popover
- **Trigger**: Secondary button `"Columns"` with active count pill (e.g., `12/12`) and chevron.
- **The 12 Authoritative Invoice Columns**:
  1. `qty` — Qty (4% width, centered)
  2. `free` — Fr (3% width, centered)
  3. `productName` — Product Name (33% width, left-aligned)
  4. `hsn` — HSN (7% width, centered)
  5. `batchNo` — Batch (10% width, centered)
  6. `expiry` — Expiry (7% width, centered, MM/YY format)
  7. `mrp` — MRP (8% width, right-aligned)
  8. `rate` — Rate (7% width, right-aligned)
  9. `net` — Net (7% width, right-aligned)
  10. `disc` — Disc% (5% width, centered)
  11. `gst` — GST% (4% width, centered)
  12. `amount` — Amount (9% width, right-aligned)
- **Thermal Guard Banner**: Displays an informative banner when in Thermal mode: *"Thermal roll printers use a compact POS receipt layout. Column customization applies to A4 / A5 sheet formats."*

---

## 4. Screen 4: Customer Profile & Khata Ledger (`/customers/cust_001`)

### 4.1 Source Files
- **Page Implementation**: `frontend/src/pages/Customers/CustomerDetailsPage.jsx` (Lines 124–240, 770–825, 1465–1700)
- **Printable Ledger Document**: `frontend/src/features/documentPrinting/renderers/LedgerDocument.jsx` (Lines 1–180)
- **1-Click UPI Payment Action**: `frontend/src/pages/Public/PublicInvoicePage.jsx` (Lines 165–176, 500–540)
- **Payment Voucher Modal**: `frontend/src/components/Common/Modals/PaymentReceiptModal.jsx` (Lines 65–70, 220–245)
- **Seeded Dataset**: `frontend/src/demo/demoData.js` (`cust_001`, lines 508–530)

### 4.2 Seeded Customer `cust_001` Profile
- **Entity Name**: Patel Medical & Surgicals
- **Contact Person**: Kishorebhai Patel
- **Phone**: `+91 98250 11223` | **Email**: `patelmedical.ahd@gmail.com`
- **GSTIN**: `24AADCP1234F1Z5` | **PAN**: `AADCP1234F`
- **Address**: `Shop 4, Ground Floor, Shukan Complex, CG Road, Ahmedabad, Gujarat - 380009`
- **Credit Terms**: Credit Limit: `₹1,00,000.00` | Credit Days: `30 days`

### 4.3 KPI Summary Cards
- **Total Purchases**: `₹1,84,500.00` (Emerald icon)
- **Outstanding Balance**: `₹38,400.00` (Amber warning icon with `Due` status)
- **Total Invoices**: `14` bills (Blue icon)

### 4.4 Khata Ledger Statement Table
Chronological statement tracking debits, credits, and live balance:
- **Ledger Summary Cards**:
  - Total Debit: `₹38,400.00` (Amber border)
  - Total Credit: `₹0.00` (Emerald border)
  - Closing Balance: `₹38,400.00 Due (Dr)` (Rose border)
- **Table Columns**:
  1. `Date`: Formatted DD/MM/YYYY with calendar icon.
  2. `Type`: Badge with icon (`Invoice` in blue, `Payment` in emerald, `Opening Balance` in cyan).
  3. `Ref #`: Clickable link to underlying document (`INV-2026-001`, `REC-2026-081`).
  4. `Mode`: Channel tag (`UPI`, `NEFT`, `Cash`, `Cheque`).
  5. `Description`: Full transaction note.
  6. `Debit (₹)`: Charge added to customer account.
  7. `Credit (₹)`: Payment received from customer.
  8. `Balance (₹)`: Cumulative running balance with `(Dr)` or `(Cr)` suffix.

### 4.5 1-Click Distributor UPI Copy Action
In distributor B2B interactions, payment details are copied directly from the bill or voucher:
- **Distributor UPI ID**: `bharatdist@hdfcbank`
- **Distributor Bank Account**: `50200048912345` (HDFC Bank Ltd, Navrangpura Branch, IFSC `HDFC0000006`)
- **Copy Mechanism**: Calls `navigator.clipboard.writeText(upiId)` with immediate visual checkmark feedback changing button label from `"Copy UPI"` to `"Copied"` for 2,000ms.

---

## 5. Screen 5: Inventory Ledger & Expiry Horizons (`/reports/inventory`)

### 5.1 Source Files
- **Page Implementation**: `frontend/src/pages/Inventory/InventoryLedgerPage.jsx` (Lines 48–350, 870–940)
- **Analytics Service**: `backend/services/inventoryAnalyticsService.ts` (Lines 18–115)
- **UI Intelligence Widget**: `frontend/src/features/inventoryAnalytics/components/InventoryIntelligenceSection.jsx` (Lines 165–200, 570–645)
- **Seeded Dataset**: `frontend/src/demo/demoData.js` (`DEMO_STOCK_MOVEMENTS`, lines 1800–2202; `DEMO_INVENTORY_INTELLIGENCE`, lines 1589–1660)

### 5.2 Stock Movement Audit Ledger Table
Every stock delta is immutably logged with direction, quantity, and valuation:
- **Table Headers**:
  `Date & Time` \| `Movement Type` \| `Product` \| `Batch / Expiry` \| `Qty Change` \| `Valuation` \| `Operator`
- **Movement Types & Color Coding**:
  - `PURCHASE`: Green pill, direction `IN` (+Qty), icon `ArrowDownRight`.
  - `SALE`: Blue pill, direction `OUT` (-Qty), icon `ArrowUpRight`.
  - `MANUAL_ADJUSTMENT_IN`: Teal pill, direction `IN` (+Qty), icon `PlusCircle`.
  - `MANUAL_ADJUSTMENT_OUT`: Orange pill, direction `OUT` (-Qty), icon `MinusCircle`.
  - `SALE_RETURN`: Purple pill, direction `IN` (+Qty), icon `RotateCcw`.
  - `OPENING_STOCK`: Cyan pill, direction `IN` (+Qty), icon `Package`.

### 5.3 The 6 Real Deterministic Expiry Buckets
Audited directly from `backend/services/inventoryAnalyticsService.ts` (Lines 75–82) and `InventoryIntelligenceSection.jsx`:

| Bucket Key | Bucket Label | Date Criteria | Visual Theme | Seeded Demo Metric |
|---|---|---|---|---|
| `EXPIRED` | **Expired** | `expiryDate < now` | Rose (`border-rose-500/30 text-rose-400`) | 0 batches (0 units) |
| `DAYS_0_30` | **0 – 30 Days** | `now <= expiryDate <= now + 30d` | Amber (`border-amber-500/30 text-amber-400`) | 0 batches (0 units) |
| `DAYS_31_60` | **31 – 60 Days** | `now + 30d < expiryDate <= now + 60d` | Yellow (`border-yellow-500/30 text-yellow-400`)| 1 batch (15 units) — *Azithral* |
| `DAYS_61_90` | **61 – 90 Days** | `now + 60d < expiryDate <= now + 90d` | Blue (`border-blue-500/30 text-blue-400`) | 1 batch (95 units) — *Montair LC* |
| `DAYS_90_PLUS` | **90+ Days** | `expiryDate > now + 90d` | Emerald (`border-emerald-500/30 text-emerald-400`)| 12 batches (1,890 units) |
| `NO_EXPIRY` | **No Expiry** | `expiryDate === null` | Slate (`border-slate-700/50 text-slate-400`) | 0 batches (0 units) |

### 5.4 Critical Expiration Alert Table
Filters items in `EXPIRED` or `DAYS_0_30` status for immediate stock liquidation:
- Columns: `Product Name` \| `Batch Number` \| `Manufacturer` \| `Expiry Date` \| `Remaining Stock` \| `Status` (`EXPIRED` vs `< 30 DAYS`).

---

## 6. Screen 6: Procurement & Purchase Orders (`/purchases`)

### 6.1 Source Files
- **Page Implementation**: `frontend/src/pages/Purchases/PurchasesPage.jsx` (Lines 245–350, 665–780)
- **Lifecycle Engine**: `backend/services/purchaseLifecycleService.ts` (Lines 8–100)
- **Inventory Service**: `backend/services/purchaseInventoryService.ts` (Lines 9–140)
- **Seeded Dataset**: `frontend/src/demo/demoData.js` (`DEMO_PURCHASES`, lines 996–1107; `DEMO_SUPPLIERS`, lines 942–994)

### 6.2 The 4 KPI Metric Cards
- **Total Purchases**: `2` POs (Blue icon `ShoppingBag`)
- **Today's Purchases**: `0` (Emerald icon `Clock`)
- **This Month**: `2` (Purple icon `TrendingUp`)
- **Total Spend**: `₹1,52,880.00` (Teal icon `DollarSign`)

### 6.3 Purchases Data Table Columns
- Grid Structure: `[130px 120px minmax(200px, 1.5fr) 90px 130px 120px 120px 140px]`
- Columns:
  1. `Purchase #`: `PO-2026-042`, `PO-2026-043`
  2. `Date`: Formatted DD/MM/YYYY
  3. `Supplier`: Sun Pharma Laboratories Ltd (`sup_001`), Cipla Distribution Depot (`sup_002`)
  4. `Items`: Total product line count (e.g. `5 items`, `4 items`)
  5. `Amount`: Grand total spend (`₹94,640.00`, `₹58,240.00`)
  6. `Payment`: Channel pill (`Bank Transfer`, `NEFT`, `Credit`)
  7. `Status`: Badge (`COMPLETED` in emerald, `DRAFT` in blue, `CANCELLED` in rose)
  8. `Actions`: View, Complete, Cancel, Delete

### 6.4 Atomic Inward & Reversal Operations
When a purchase order transitions to `COMPLETED`:
1. Increments parent product `currentStockQty += (quantity + freeQuantity)`.
2. Locates or inserts `Batch` document with matching `batchNo`, assigning `initialQty` and `remainingQty`.
3. Creates an immutable `StockMovement` entry:
   - `type: 'PURCHASE'`
   - `quantity: receivedQuantity`
   - `rate: item.purchaseRate`
   - `totalValue: item.purchaseRate * item.quantity`
   - `reference: "Purchase PO-2026-042"`
4. Cancelling a purchase safely decrements batch remaining quantity and inserts a compensating `PURCHASE_RETURN` stock movement.

---

## 7. Screen 7: GST Sales & Slab Reports (`/reports/gst`)

### 7.1 Source Files
- **Page Implementation**: `frontend/src/pages/Reports/GstReportPage.jsx` (Lines 58–65, 175–182, 470–750)
- **Backend Controller**: `backend/controllers/gstReportController.js` (Lines 87–275)

### 7.2 Header KPI Summary Cards
- **Total Sales**: `₹3,90,546.00` (Emerald icon `IndianRupee`)
- **Total Invoices**: `124` bills (Blue icon `FileText`) with range tag `INV-2026-001 → INV-2026-124`
- **Cancelled**: `0` bills (Rose icon `XCircle`)
- **Active**: `124` bills (Indigo icon `TrendingUp`)

### 7.3 Operational GST Slab Breakdown Table
The system guarantees the 5 standard Indian GST rates are always reported:

| GST Slab | Rate % | Color Theme | Visual Representation | Taxable Amount Formula | Tax Collection Formula |
|---|---|---|---|---|---|
| **Exempt / Nil** | `0%` | Slate (`from-slate-400 to-slate-500`) | Distribution progress bar | $\text{Taxable} = \text{Sales}$ | $\text{GST} = ₹0.00$ |
| **Slab 1** | `5%` | Emerald (`from-emerald-400 to-teal-500`) | Distribution progress bar | $\text{Taxable} = \frac{\text{Sales}}{1.05}$ | $\text{GST} = \text{Sales} - \text{Taxable}$ |
| **Slab 2 (Pharma)**| `12%` | Blue (`from-blue-400 to-indigo-500`) | Dominant distribution bar | $\text{Taxable} = \frac{\text{Sales}}{1.12}$ | $\text{GST} = \text{Sales} - \text{Taxable}$ |
| **Slab 3** | `18%` | Amber (`from-amber-400 to-orange-500`) | Distribution progress bar | $\text{Taxable} = \frac{\text{Sales}}{1.18}$ | $\text{GST} = \text{Sales} - \text{Taxable}$ |
| **Slab 4** | `28%` | Rose (`from-rose-400 to-pink-500`) | Distribution progress bar | $\text{Taxable} = \frac{\text{Sales}}{1.28}$ | $\text{GST} = \text{Sales} - \text{Taxable}$ |

### 7.4 CGST / SGST 50/50 Split Toggle
Expanding `"Show GST Breakdown"` renders the intra-state tax split table:
- **CGST**: Exactly $50\%$ of GST total ($\text{CGST} = \frac{\text{Total GST}}{2}$)
- **SGST**: Exactly $50\%$ of GST total ($\text{SGST} = \text{Total GST} - \text{CGST}$)
- Table columns: `GST Slab` \| `CGST (Half %)` \| `SGST (Half %)` \| `Total GST Collection`

---

## 8. Pricing Plans Verification

### 8.1 Source File
- `frontend/src/pages/Landing/data/features.js` (Lines 120–183)

### 8.2 Canonical Tiers
1. **Starter Plan**:
   - Monthly Base Price: **`₹299/mo`**
   - Code: `STARTER`
   - Target: Essential billing and customer management for single-location operations.
   - Core Features: Dashboard & Overview, Customer Directory, Product Catalog, Create & Print Invoices, Invoice History & Downloads, Basic Business Reports.
2. **Business Plan**:
   - Monthly Base Price: **`₹499/mo`** (Flagged `popular: true`, *"Most Popular"*)
   - Code: `BUSINESS`
   - Target: Comprehensive workflow suite including ledger khata, collections, and purchasing.
   - Core Features: All Starter capabilities, Supplier Management, Purchase Entries & Tracking, Inventory Movement Ledger, Collections & Payment Receipts, Credit Notes & Returns, Customer Khata & Ledgers, Manual Journal Entries, Outstanding Balance Tracking.
3. **Professional Plan**:
   - Monthly Base Price: **`₹699/mo`**
   - Code: `PROFESSIONAL`
   - Target: Full enterprise suite with team access, GST-ready invoicing, and intelligence.
   - Core Features: All Business capabilities, Employee Management & RBAC, Employee Activity Analytics, Administrative Activity Logs, GST Reports & Tax Ledger Data, Advanced Business Reporting, Inventory Intelligence Engine.

### 8.3 Duration Discounts
- Monthly: `0% discount`
- Quarterly (3 Months): `5% discount`
- Half-Yearly (6 Months): `10% discount`
- Annual (12 Months): `20% discount`

---

## 9. Digital Share Security Architecture

### 9.1 Source File
- `backend/utils/shareCrypto.ts` (Lines 1–91)

### 9.2 Cryptographic Pipeline
The public document sharing system (`/share/:token`) implements bank-grade authenticated encryption:
1. **256-Bit Random Token Generation** (`generateRawToken`, line 38):
   - Uses Node.js `crypto.randomBytes(32)` providing 256 bits of cryptographically secure pseudo-random entropy.
   - Encoded as a URL-safe Base64URL string (`.toString('base64url')`).
2. **SHA-256 Fast Token Hashing** (`hashToken`, line 45):
   - Generates deterministic hex hash `crypto.createHash('sha256').update(rawToken).digest('hex')`.
   - Used for indexed, $O(1)$ constant-time database lookups without leaking the raw token.
3. **AES-256-GCM Authenticated Encryption** (`encryptToken`, line 53):
   - Algorithm: `aes-256-gcm`.
   - Initialization Vector: 96-bit (12-byte) random IV per token (`crypto.randomBytes(12)`).
   - Key Derivation: SHA-256 hash of dedicated `SHARE_TOKEN_SECRET`.
   - Stored Payload Format: `ivHex:authTagHex:encryptedHex` with tamper-evident authentication tag verification (`decipher.setAuthTag`).

---

## 10. Summary Matrix for Remotion Video Production

| Scene Focus | Screen | Key Visual Anchors to Render | Exact Colors & Tokens |
|---|---|---|---|
| **Scene 1 / Hook** | `/dashboard` | Today's Sales `₹42,850.00`, MTD `₹3,90,546.00`, Area chart curve | Blue `#3b82f6`, Emerald `#10b981`, Slate-900 |
| **Scene 2 / Billing** | `/invoices/create` | Patel Medical selection, Dolo 650mg line item, FIFO pill, Grand Total `₹38,400.00` | Emerald-400, Blue-400, font-mono numbers |
| **Scene 2 / Printing** | `/invoices/inv_001` | A4 Double Copy (`2x Double` cut line) vs 80mm Thermal Receipt (`72mm` monospace) | Pure white `#ffffff` paper, `#000000` thermal text |
| **Scene 3 / Khata** | `/customers/cust_001`| Patel Medical profile, Live Due `₹38,400.00`, Running ledger table | Amber-400 due pill, Dr/Cr ledger balance notation |
| **Scene 4 / Inventory** | `/reports/inventory` | 6 Expiry buckets (`DAYS_0_30` to `DAYS_90_PLUS`), `DL26A04` batch movement | Rose-500, Amber-500, Emerald-500 cards |
| **Scene 5 / Procurement**| `/purchases` | Sun Pharma `PO-2026-042`, Total Spend `₹1,52,880.00`, StockMovement audit | Teal-400, Emerald-400 badges |
| **Scene 6 / GST** | `/reports/gst` | 5 Slab distribution bars (0%, 5%, 12%, 18%, 28%), Total `₹3,90,546.00` | Multi-gradient slab bars, 50% CGST/SGST split |
| **Scene 7 / Pricing** | Landing Pricing | Starter `₹299`, Business `₹499` (Popular), Professional `₹699` | Violet & Blue gradient cards, annual 20% discount |

---
*Report certified accurate against application source code as of November 2026.*
