# Bharat Enterprise — Product Overview (v2.13.0)

> The Operating System for Modern Indian Distribution, Wholesale Commerce, and Pharmaceutical/FMCG Trade.

Bharat Enterprise is a multi-tenant cloud business operations platform engineered for Indian wholesale distributors, pharmaceutical stockists, FMCG traders, and retail enterprises. It unifies GST/IGST billing, dual-mode batch and expiry inventory, B2B customer khata ledgers, inward purchasing, multi-format printing, and operational telemetry in a single browser-accessible system.

---

## Target Audience & Industry Verticals

* **Pharmaceutical & Medical Stockists**: Regulated distributors managing batch lot numbers, expiration dates (`MM/YY`), multiple MRPs per SKU, FEFO dispatch, Drug License numbers (DL Forms 20B/21B), and HSN/GST compliance.
* **FMCG & Consumer Goods Distributors**: High-volume trading workflows with free scheme quantities (`Qty + Fr`), line discounts, UPI/Cash/bank collections, and running customer passbooks.
* **Inter-State & Wholesale B2B Traders**: Businesses billing both intra-state (**CGST + SGST**) and out-of-state (**IGST**) buyers with multi-tier credit and receivable aging audits.

---

## Core Operational Modules

1. **Statutory GST & Inter-State IGST Billing**:
   * Itemized invoices (`INV-YYYY-XXXX`) with intra-state `CGST + SGST` (50/50 split) and 1-click **"Out-of-State Bill (IGST)"** support across Create, Edit, and View (`PUT /api/invoices/:id/tax-type`).
   * Return Credit Notes with automatic `isIGST` inheritance and Section 34 toggle protection.
   * Encrypted public invoice share links (`PublicInvoicePage`) and single-page A4 PDF / Excel (`.xlsx`) / CSV exports.
   * Idempotent creation with client-side deduplication keys (`createRequestId`).

2. **Format-Aware Document Printing**:
   * Built-in sheet and POS roll renderers for `A4 1x Full Page`, `A4 2x Half Sheet` (with cut divider), `A4 1x Half Sheet`, `Thermal 80mm`, and `Thermal 58mm`.
   * Canonical 12-column toggle customization (`Qty`, `Fr`, `Product Name`, `HSN`, `Batch`, `Expiry`, `MRP`, `Rate`, `Net`, `Disc%`, `GST%`, `Amount`) and account-wide default preferences (**Settings → Printing**).

3. **Dual-Mode Multi-Batch / FEFO Inventory & Purchasing**:
   * Supports both standard pooled stock (`Batch OFF`) and lot-tracked expiry inventory (`Batch ON`) with automated **FEFO/FIFO** picking and manual multi-batch split modals.
   * Full inward Supplier & Purchase Bill lifecycle (`DRAFT → COMPLETED → CANCELLED`).
   * Complete, immutable `StockMovement` ledger tracking sales, purchases, returns, cancellations, and manual reconciliations.
   * Proactive Inventory Intelligence flagging 30/60/90-day expiring batches, low stock, and dormant items.

4. **B2B Customer Khata & Collections**:
   * Real-time customer ledger tracking credit invoices, Cash/UPI/NEFT/RTGS/Cheque settlements, credit notes, and manual adjustments with 2-decimal precision (`'en-IN'`).
   * Daily collection breakdowns and receivables aging analysis.

5. **Role-Based Access Control (RBAC) & Exact GST Telemetry**:
   * Admin vs Staff role isolation, granular module permissions, activity audit trails, and exact slab-wise GST aggregation (`0%`, `5%`, `12%`, `18%`, `28%`) splitting CGST, SGST, and IGST accurately for CA exports.

---

## Key Technical Characteristics

* **Multi-Tenant Isolation**: Every domain collection enforces scoped `tenantId` checks derived from verified sessions.
* **Cookie-Only Client Authentication**: `httpOnly` secure cookies (`withCredentials: true`), zero `localStorage` tokens, and `verifyRequestOrigin` CSRF guards.
* **Stateless API & ACID Guarantees**: Express REST services backed by MongoDB multi-document transactions (`session.withTransaction`) and atomic `$inc` operators.
* **Fast React 19 SPA**: Instant UI responsiveness via Vite, Tailwind CSS, TanStack React Query, `useSWR` pre-seeding, debounced search, and list virtualization (`@tanstack/react-virtual`).
