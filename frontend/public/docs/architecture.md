# Bharat Enterprise — System Architecture & Data Flow (v2.13.0)

> High-level topology, multi-tenancy isolation, ACID transaction boundaries, public DTO minimization, and frontend caching guarantees.

Bharat Enterprise is architected as a stateless SaaS web platform combining a fast Single-Page Application (SPA), a REST API layer, and a transactional MongoDB datastore.

---

## 1. High-Level Topology

```
┌─────────────────────────────────────────────────────────────────┐
│                       Client Browser (SPA)                      │
│     React 19 • Vite • TanStack Query & SWR • Tailwind CSS       │
│        Prerendered Public Marketing / Legal / AI Markdown       │
└────────────────────────────────┬────────────────────────────────┘
                                 │ HTTPS / REST + HTTP-Only Cookies
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│                     Node.js / Express Backend                   │
│    Cookie JWT • Origin/CSRF Guard • SaaS Middleware • Services  │
└────────────────────────────────┬────────────────────────────────┘
                                 │ MongoDB Wire Protocol (TLS)
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│                    MongoDB Enterprise Database                  │
│   Multi-Document ACID Sessions • ESR Compound B-Tree Indexes    │
└─────────────────────────────────────────────────────────────────┘
```

---

## 2. Multi-Tenancy & Compound B-Tree Indexing

* **Tenant Resolution**: Every Admin account owns an isolated workspace (`tenantId: ObjectId`). All domain entities—employees, customers, suppliers, products, product batches, invoices, purchases, credit notes, payments, stock movements, and shares—carry a required, indexed `tenantId`.
* **Query-Level Boundary**: Controllers and domain services always read `tenantId` from the authenticated user context (`req.user.tenantId` / `req.admin._id`), never from request parameters or payloads.
* **ESR Compound Indexes**: High-traffic collections apply **Equality → Sort → Range** indexes:
  * Invoices: `{ tenantId: 1, invoiceDate: -1 }`, `{ tenantId: 1, invoiceNumber: 1 }`
  * Products & Batches: `{ tenantId: 1, isActive: 1, createdAt: -1 }`, `{ tenantId: 1, productId: 1, expiryDate: 1 }`
  * Stock Movements: `{ tenantId: 1, productId: 1, createdAt: -1 }`
  * Shares: Unique `{ tokenHash: 1 }` plus partial unique `{ tenantId: 1, resourceType: 1, resourceId: 1 }` (`revokedAt: null`)

---

## 3. ACID Concurrency, Deltas & Self-Healing Reads

* **Zero Read-Modify-Write Financial Overwrites**: Stock levels and customer/supplier balances mutate strictly through atomic database `$inc` operators inside MongoDB ACID transactions (`session.withTransaction`), with automatic retries on transient conflicts.
* **Delta-Based Edits**: Editing existing invoices computes strict item quantity differences (`newQty - oldQty`), adjusting stock lots and customer ledgers incrementally without double deductions.
* **Dynamic Query Parity & Self-Healing**: Single-entity profile lookups compute live outstanding receivables from active invoices, credit notes, and manual entries; if cached summary counters diverge (`|stored - live| > 0.01`), a non-blocking background self-healing update reconciles the stored total.
* **Optimistic Concurrency & Idempotency**: Invoice `isIGST` toggles verify `updatedAt` timestamps (`409 Conflict` on concurrent stale updates), while invoice creation accepts `createRequestId` idempotency keys.

---

## 4. Document Rendering, Public DTO Sanitization & AI Discovery

* **Public DTO Adapter (`publicInvoiceSerializer.ts`)**: Shared invoice views and public PDF downloads (`publicShareController.ts`) strip all internal IDs, purchase costs, profit margins, and employee attributions, computing canonical whole-rupee `finalTotal`, exact `roundOff`, and balance `dueAmount`.
* **Dynamic Server-Side PDF Layout (`drawSingleInvoicePDF`)**: Uses pre-measured PDFKit text metrics (`heightOfString`) before rendering card backgrounds so multi-line addresses and payment metadata wrap cleanly on A4 Portrait pages without overlapping or trailing blank pages.
* **Build-Time SEO & AI Markdown Pipeline**: `vite.config.js` injects canonical deployment domains (`%DOMAIN%`) into `llms.txt`, `llms-full.txt`, `landing.md`, `/docs/*.md`, `robots.txt`, and `sitemap.xml`, while Puppeteer (`prerender.mjs`) snapshots public marketing/legal routes (`/landing`, `/privacy-policy`, `/terms`).

---

## 5. Frontend Performance, Zero-CLS & Caching

* **Dual-Tier Caching**:
  * **Operational Tables (`useSWR`)**: Frame-0 `localStorage` pre-seeding (`30s` TTL) eliminates blank skeleton flashes on repeat visits, paired with cross-tab `BroadcastChannel` cache invalidation on mutations.
  * **Multi-Tab Analytics (TanStack Query)**: Configured with `staleTime: 60000` to keep analytics tabs responsive across tab switches.
* **Anti-Flicker GPU Transitions**: Sticky banners, dropdowns, and dialogs use compositor-only `opacity`/`transform` transitions instead of height/spring animations to prevent CLS thrashing.
* **Universal Debouncing & Virtualization**: All search inputs debounce (`250–300ms`) with 1-click clear controls, and long collections render via `@tanstack/react-virtual`.
