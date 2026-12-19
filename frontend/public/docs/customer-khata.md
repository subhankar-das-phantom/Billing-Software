# Bharat Enterprise — B2B Customer Khata & Accounts Receivable (v2.13.0)

> Digital running customer ledger accounting, multi-mode credit settlement, exact paise balance parity, and receivable aging audits.

In Indian B2B distribution and wholesale trade, credit ("Khata") drives ongoing trade relationships. Bharat Enterprise maintains an automated, double-entry-style customer ledger reconciling bills, collections, returns, and adjustments down to the exact paisa.

---

## 1. Customer Account Profile

Each customer record stores:
* **Identity & Contact**: Customer Name, Trade Name, Phone, Email, multi-line Billing/Delivery Address, State Code.
* **Statutory Identifiers**: 15-character GSTIN and Drug License (`DL No.`) numbers.
* **Summary Telemetry**: `totalPurchases`, `outstandingBalance`, `invoiceCount`, `lastInvoiceDate`, and `lastPaymentDate`.

---

## 2. Dynamic Ledger Parity & Async Self-Healing

* **Single Source of Truth Parity**: Individual customer detail views (`getCustomer`) and ledger statements (`getCustomerLedger`) compute live balances dynamically from active invoices (`CGST+SGST` and `IGST`), payments, credit notes, and manual adjustments—eliminating mismatches between list rows and header KPIs.
* **Background Self-Healing**: If a stored counter drifts from live active totals, an asynchronous reconciliation updates the customer record with zero added HTTP latency.
* **Exact Paise Formatting**: All KPI counters and statement rows preserve 2 decimal places (`decimals={2}`) in `'en-IN'` formatting (e.g., `₹1,23,456.78`).

---

## 3. Khata Event Flow

```
┌─────────────────────────────────────────────────────────────┐
│                      Customer Khata                         │
└──────────────────────────────┬──────────────────────────────┘
                               │
            ┌──────────────────┴──────────────────┐
            ▼                                     ▼
     DEBIT (+)                             CREDIT (-)
┌─────────────────────────┐           ┌─────────────────────────┐
│ • Credit Invoice Issued │           │ • Cash / UPI / Bank Pay │
│ • Manual Debit Entry    │           │ • Return Credit Note    │
│ • Penalty / Fee Entry   │           │ • Manual Discount/Credit│
└─────────────────────────┘           └─────────────────────────┘
```

---

## 4. Printable Ledger Statements & Aging

* **Multi-Format Ledger Printing (`LedgerDocument`)**: Print multi-page Customer & Supplier khata statements on A4/A5 paper with isolated closing summaries that render strictly once at the end of the statement (no duplicate table footers per page).
* **Receivables Aging**: Segment accounts across **Current (0–30 Days)**, **Overdue (31–60 Days)**, and **Critical (60+ Days)** windows for structured collection follow-ups.
