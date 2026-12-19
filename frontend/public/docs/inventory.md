# Bharat Enterprise — Dual-Mode Inventory, FEFO Batches & Purchases (v2.13.0)

> Pooled stock and batch/expiry tracking, automated FEFO lot selection, manual batch splits, inward supplier purchases, and immutable `StockMovement` auditing.

Bharat Enterprise supports both streamlined pooled inventory and lot-tracked pharmaceutical/FMCG batch management within one atomic stock engine.

---

## 1. Dual-Mode Stock Architecture (`Batch OFF` vs. `Batch ON`)

Tenants configure their preferred tracking mode under **Settings → Preferences**:

### Mode A: Standard Pooled Tracking (`Batch OFF`)
* Authoritative on-hand quantity lives directly on `Product.currentStockQty`.
* Ideal for general wholesale, hardware, or non-expiring goods.
* Invoices decrement and purchases increment `currentStockQty` directly via atomic `$inc` database mutations.

### Mode B: Multi-Batch & Expiry Tracking (`Batch ON`)
* Tracks individual stock lots (`ProductBatch`) carrying batch lot numbers, manufacturing dates, expiry dates (`MM/YY`), per-batch MRP, purchase rate, and remaining quantity.
* **Automated FEFO/FIFO Allocation**: During invoice creation, the system automatically selects the earliest-expiring / oldest available batches first and separates differing MRPs cleanly onto distinct invoice line items.
* **Manual Batch Selection & Split Modal**: Operators can override automatic selection in the billing flow to pick specific batch lots or split one billed item across multiple batches.
* **Zero-Downtime Lazy Migration**: Switching existing SKUs into Batch mode transitions balances seamlessly without offline migrations.

---

## 2. Inward Purchases & Supplier Management (`DRAFT → COMPLETED → CANCELLED`)

* **Supplier Registry**: Store supplier names, GSTIN, state codes, Drug License metadata, phone numbers, and payables balances.
* **Purchase Entry Lifecycle**:
  * **`DRAFT`**: Stage supplier invoices and verify quantities/rates without affecting warehouse stock.
  * **`COMPLETED`**: Atomically increments inventory, creates/updates batch lots, posts vendor payables, and appends `PURCHASE` movement records.
  * **`CANCELLED`**: Reverses completed inward bills via compensating `PURCHASE_RETURN` entries, guarded strictly against negative-stock corruption if batches were already sold.

---

## 3. Immutable Movement Ledger (`StockMovement`)

Every stock change creates an immutable audit record containing `tenantId`, `productId`, movement `type`, quantity delta, rate/valuation, batch context, `referenceType`/`referenceId`, acting user (`Admin` or `Employee`), and timestamp:

* **`SALE`**: Deducted upon invoice creation (and delta-adjusted safely on invoice edits).
* **`PURCHASE`**: Added on completed supplier purchase receipts.
* **`SALES_RETURN` / `INVOICE_CANCELLED`**: Restored on Credit Note issuance or invoice cancellation.
* **`PURCHASE_CANCELLED` / `PURCHASE_RETURN`**: Reversed on supplier returns or purchase cancellations.
* **`ADJUSTMENT`**: Physical warehouse audit corrections with mandatory attribution notes.

---

## 4. Inventory Health & Intelligence (`Professional` Tier)

* **Expiry Horizon Warnings**: Flags stocked batches approaching expiry within **30**, **60**, or **90** days to minimize dead-stock write-offs.
* **Low-Stock & Out-of-Stock Guards**: Surfaces threshold alerts and blocks unbacked negative stock deductions.
* **Slow-Mover / Dormant SKU Detection**: Identifies items with low sales velocity across multi-week windows for working-capital optimization.
