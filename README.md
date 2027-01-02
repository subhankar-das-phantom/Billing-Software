# Bharat Enterprise - Billing & Business Operations Platform

[![GitHub Tag](https://img.shields.io/badge/version-v3.0.0-emerald.svg)](https://github.com/subhankar-das-phantom/Billing-Software/releases)
[![CI](https://github.com/subhankar-das-phantom/Billing-Software/actions/workflows/ci.yml/badge.svg)](https://github.com/subhankar-das-phantom/Billing-Software/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-ISC-blue.svg)](LICENSE)

A comprehensive, multi-tenant cloud business operations platform optimized for both high-speed desktop workflows and mobile accessibility. Evolved from an invoicing utility into an end-to-end enterprise solution featuring **inward purchasing, commercial Purchase Return Debit Notes, statutory CGST Sec. 34(1) Credit Notes, dual-mode inventory with automated FIFO & manual batch selection, an immutable voucher-grouped stock movement ledger, format-aware multi-document printing, operational intelligence, granular RBAC, and tiered SaaS subscriptions**.

---

## 🚨 Release v2.15.1 — Critical Hotfix: Vendor Chunk Deadlock Resolution, Landing Hydration & Prerender Guard

Version 2.15.1 resolves a production-breaking ES module circular chunk dependency (`vendor-react ↔ vendor-charts`) introduced by `manualChunks` in `v2.15.0` that prevented React from booting on `/` and `/login`, restores true lazy isolation of `vendor-charts` (`−428.62 kB` raw / `−122.22 kB` gzip off initial entry loads), and hardens the Vite bundler and prerender pipeline with build-time DAG cycle guards and live hydration checks.

### 🛠️ Key Highlights (v2.15.1)

- **Zero-Cycle Vendor Chunking & Build-Time DAG Guard (`frontend/vite.config.js`)**  
  Anchored Rollup's `\0commonjsHelpers.js` virtual module and React/Router core packages inside `vendor-react` (strict Level-0 leaf chunk with `0` imports) and added `chunkGraphGuardPlugin()` to abort `vite build` if any circular static chunk import or eager entry dependency on `vendor-charts` is ever introduced.
- **Prerender Crash Detection, Interactive Hydration Checks & Snapshot Parity (`frontend/scripts/prerender.mjs`, `frontend/snapshots/*`)**  
  Eliminated silent fallback masking of Chromium runtime crashes, added live `/landing` theme-toggle and mobile-drawer hydration assertions plus `/login` SPA boot verification during `npm run build`, reconciled `<link rel="modulepreload">` tags with exhaustive asset-existence checks, and regenerated clean static snapshots.

---

## 🚀 Release v2.15.0 — Purchase Return Debit Notes v2.3, Credit Notes v2.3, Cellular Instant Navigation & Grouped Inventory Ledger

Version 2.15.0 ships the full Purchase Return Debit Notes v2.3 financial & inventory subsystem, upgrades Credit Notes to v2.3 parity under CGST Act Section 34(1), eliminates slow-network route navigation stalls on cellular connections, refines invoice discount placement & private notes visibility, and introduces universal voucher traceability with grouped voucher views in the Inventory Ledger.

### 💎 Key Highlights (v2.15.0)

- **Purchase Return Debit Notes v2.3 (`DN-YYYY-YY-NNNN`)**  
  Purchase-linked commercial return engine with bounded BigInt paise cumulative residual allocation, strict origin-batch deduction & authorized manual multi-batch substitution, 4-quadrant `BATCH ↔ FREE` migration-safe stock restoration, parent `Purchase` concurrency serialization, SHA-256 fingerprinted idempotency, dedicated `debitNotes` RBAC (`view`, `create`, `cancel`, `reconcile`), append-only supplier acceptance & statutory GST Credit Note reconciliation audit trail, `COMPLETED − ISSUED` supplier balance parity, streaming exports, and print templates.
- **Credit Notes v2.3 Overhaul (CGST Section 34(1))**  
  Rebuilt on the same transactional v2.3 architecture with anti-over-credit integer round-off capping, parent `Invoice` concurrency & edit/cancel locks, atomic `SALE_RETURN_REVERSAL` cancellation with resale stock guard, `creditNotes.cancel` RBAC, statutory GST Report slab deduction, streaming CSV/Excel/PDF exports & single-voucher PDF, new `/credit-notes` register, Customer Credit Notes tab, and Demo Mode parity.
- **Invoice Layout, Private Notes & Print Precision**  
  Canonical `Rate | Disc% | Net | GST% | Amount` column order with Indian `'en-IN'` 2-decimal grouping, strict accounting totals order, internal `invoice.notes` displayed on `InvoiceViewPage` and internal Print/PDF (strictly private / omitted from public shared links), and fixed translucent `CANCELLED` print watermarks.
- **Cellular Instant Navigation & Network Latency**  
  Eliminated 2-second zero-feedback route stalls on mobile cellular networks via synchronous `NavigationPendingContext` feedback across Sidebar, Header, Command Palette, `Alt+N`, and in-page links, contextual `RouteContentSkeleton`, safe chunk retry (`RouteErrorBoundary`), Express `compression`, CORS preflight caching, clean Vite vendor chunk splitting, and portaled `document.body` modals.
- **Inventory Ledger Voucher Grouping & Receivables Parity**  
  Added clickable voucher links for Credit Notes, Debit Notes, Invoices, Purchases, and reversals, backend-paginated `groupBy=voucher` accordion view with progressive child loading, streaming exports, URL filter sync, mobile-first flat cards, and fixed `ManualEntry.paymentType: 'Credit'` parity across Receivables and Sales Analytics.

---

## 🚀 Release v3.0.0 — Super Admin & Platform Control Plane Architecture

Version 3.0.0 delivers a ground-up dual-plane architectural transformation, establishing a dedicated, zero-trust Platform Control Plane and Super Admin Console physically and logically isolated from tenant billing operations.

### 💎 Key Highlights (v3.0.0)

- **🏛️ Dual-Plane Platform Architecture & Isolated Identity**  
  Segregated platform operations into a dedicated control plane (`/api/platform`) powered by isolated database entities (`PlatformUser`, `PlatformSession`), path-scoped HTTP-only cookies (`platform_token` with `Path=/api/platform; HttpOnly; Secure; SameSite=Strict`), mandatory RFC 6238 TOTP Multi-Factor Authentication (MFA), and AES-256-GCM encryption for all secrets at rest.
- **🛡️ Centralized Platform RBAC & 17 Granular Privileges**  
  Enterprise 6-role hierarchy (`PLATFORM_OWNER`, `PLATFORM_ADMIN`, `SUPPORT_ADMIN`, `SUPPORT_AGENT`, `TELESUPPORT`, `READ_ONLY`) governed by 17 granular permission primitives. Enforces privilege ceiling validation, last-owner demotion/deactivation defense, anti-self-demotion guards, and mandatory operational justification logging.
- **⛓️ Cryptographic Append-Only Audit Ledger**  
  Tamper-evident, partitioned SHA-256 hash chaining linking each event to the previous log hash via monotonic sequence counters in `PlatformAuditHead`. Backed by Optimistic Concurrency Control (OCC) and pre-hooks blocking all updates and deletions (`updateOne`, `deleteOne`, `save`). Sensitive fields (passwords, TOTP secrets) are automatically redacted.
- **🔒 Fenced Distributed Locking & Subscription Concurrency**  
  MongoDB-backed atomic distributed locking (`DistributedLock`) with strictly increasing monotonic fencing tokens and a 5-minute lease duration. Automatically reclaims abandoned or crashed worker leases. Integrates with auto-retrying ACID transactions (`runInTransaction`) to eliminate double-activation races and concurrent renewal anomalies.
- **⚡ Keyset Pagination & Cryptographic Cursor Security**  
  High-throughput, memory-bounded keyset pagination with HMAC-SHA256 cursor signatures and filter context fingerprints (`filterSig`). Strictly prevents cursor tampering, parameter injection, and cross-tenant boundary traversals. Pipeline executes Stage 3 `$limit` prior to `$lookup` to eliminate full-collection memory bloat.
- **🎛️ 5-Level Feature Precedence Engine & Partial Unique Index**  
  Granular capability resolution resolving effective tenant features across 5 levels: Level 1 (IAM Lockout Supremacy), Level 2 (Commercial Subscription Status & 72-hour Emergency Bypass ceiling), Level 3 (Base Plan features), Level 4 (Subtractive `DENY` overrides), and Level 5 (Additive `ALLOW` overrides). Backed by a partial unique index (`{ tenantId: 1, feature: 1 }` with `{ isActive: true }`) guaranteeing at most one active override per feature while retaining full historical audit records.
- **🛠️ Support Session Diagnostic Bounds & Anti-Impersonation**  
  Zero tenant JWT issuance. Support operators never assume tenant identity and request contexts are scrubbed of tenant admin identifiers. Real-time middleware strictly blocks mutating business routes (invoices, bills, stock, payments, ledgers, credentials) with HTTP 403 `SUPPORT_SESSION_READ_ONLY`, restricting sessions to time-bounded diagnostics (max 2 hours) with action counting.
- **📊 High-Performance Platform Dashboard & Compound ESR Indexing**  
  Parallel indexed aggregations via `Promise.all` with a 30-second TTL in-memory cache and automatic mutation invalidation. Aligned with Indian Standard Time (`UTC+05:30`) calendar boundaries for accurate revenue aggregation and formatted to 2-decimal paise precision (`₹1,23,456.78`).
- **🚫 Legacy Endpoint Retirement & Employee Fail-Closed Defense**  
  Permanently retired legacy `/api/saas/admin/*` and mutating plan administration routes with HTTP 410 Gone. Closed employee authentication bypass on suspended or deactivated tenants via fail-closed checks in authentication middleware (`backend/middleware/auth.js`).
- **🖥️ Standalone Super Admin Console**  
  A modern, high-density React 19 + TypeScript + Tailwind CSS v4 + Vite console running independently on port 5174. Features zero-CLS GPU-accelerated layout banners with isolated timer subscriptions, universal 300ms search debouncing with instant clear affordance, and responsive touch-first management views.
- **💳 Sovereign Manual Billing & Statutory B2B GST Tax Invoicing**  
  Full offline revenue control plane (accommodating offline payment gateways): Super Admin direct plan allocation, manual offline payment recording (NEFT/RTGS/IMPS/UPI/Cash/Cheque), and statutory B2B GST tax invoices (`PlatformInvoice`) under SAC Code `998313` conforming to Section 31 CGST Act 2017 & Rule 46 with integer paise precision and intra/inter-state tax splitting. Supported on the tenant portal with verified platform banking credentials, instant UPI QR transfers, UTR payment proof submission, and self-service tax invoice downloads for Input Tax Credit (ITC).

---

## 🚀 Release v2.14.2 — Sales Analytics Parity, Fail-Closed SaaS Guards & Tenant-Scoped Subscription Isolation

Version 2.14.2 is a targeted stabilization patch achieving exact outstanding-balance parity between Sales Analytics and Reports, converting all SaaS subscription/feature/write guards to fail closed, isolating client subscription caches per account across tabs and switches, restoring Indian decimal grouping in `AnimatedCounter`, and clearing all ESLint errors in `DashboardLayout`.

### 🔧 Key Highlights (v2.14.2)

- **Sales Analytics Outstanding Parity (`SalesAnalyticsService.getOverview`)**  
  Aligned `totalOutstanding` identically with `reportsController.js` by combining unpaid/partial `Invoice`s and unpaid Credit `ManualEntry` rows (`opening_balance`, `manual_bill`) minus `CreditNote` totals pooled per customer (clamped `>= 0` per customer, rounded to 2 decimals), plus compound ESR index `{ tenantId: 1, invoiceId: 1 }` on `CreditNote`.
- **Fail-Closed SaaS Guards & Accurate No-Plan Status**  
  Converted `checkSubscription` (`401`/`503`), `checkFeatureAccess` (`503`), and `checkWriteAccess` (`503`) to fail closed when tenant or subscription context is missing or lookup fails. Included `SUSPENDED` in `featureService.ts` lookup and returned `plan.code: null` instead of `'starter'` when no subscription exists.
- **Tenant-Scoped Subscription Cache & Cross-Tab Isolation**  
  Wrapped `localStorage['cached_subscription']` with `{ ownerKey, info }` (`${role}:${userId}` or `'demo:admin'`), added synchronous render-phase resets on account switches, monotonic request-ID guards on `fetchSubscription()` / `refreshSubscription()`, cache cleanup on errors and `401`s, cross-tab `storage` eviction re-fetching, account-switch flushing in `updateAdmin()`, and clearing of `sessionStorage` banner/promo dismissals.
- **UI Precision, Layout Hygiene & Regression Coverage**  
  Updated `AnimatedCounter.jsx` to format decimals using `'en-IN'` grouping with exact paise precision, resolved all 3 ESLint errors in `DashboardLayout.jsx` (`no-empty` + `react-hooks/set-state-in-effect`), and expanded `backend/scripts/testSecurityHardening.ts` (`43 PASSED, 0 FAILED`).

---

## 🚀 Release v2.14.1 — Critical Security Hardening

Version 2.14.1 is a critical security patch closing cross-tenant SaaS admin exposure, enforcing strict JWT revocation and algorithm pinning, fixing CSRF origin validation, hardening registration secret checks, and blocking supplier mass-assignment writes.

### 🔒 Key Highlights (v2.14.1)

- **Super-Admin RBAC Gate (`requireSuperAdmin`)**  
  Locked `/api/saas/admin/*` and `POST`/`PUT /api/saas/plans` behind `Admin.isSuperAdmin === true` (default `false`), preventing regular tenant admins from listing other tenants, modifying plans, or granting subscription adjustments.
- **JWT `HS256` Pinning & Instant `tokenVersion` Revocation**  
  Pinned JWT sign/verify strictly to `HS256` and added `tokenVersion` on `Admin` and `Employee` so password changes (rotating the caller's cookie) and employee password resets immediately invalidate all previously issued tokens.
- **CSRF Explicit Origin Enforcement & Timing-Safe Invite Check**  
  Validated explicit `Origin`/`Referer` headers (supporting comma-separated `FRONTEND_URL`/`CORS_ORIGIN`) before custom headers so `X-Requested-With` cannot bypass untrusted origins; upgraded `REGISTRATION_SECRET` checks to `crypto.timingSafeEqual`.
- **Supplier Mass-Assignment Allowlist & Security Regression Suite**  
  Restricted supplier create/update writes via `pickSupplierFields` (11 schema fields only) and added the offline `backend/scripts/testSecurityHardening.ts` suite (`31 PASSED, 0 FAILED`) into `npm run test:regression`.

---

## 🚀 Release v2.14.0 — Financial Precision, Auto-Settled Cash Bills, Atomic Parallel FIFO & PWA

Version 2.14.0 is a comprehensive stabilization release enforcing canonical rupee rounding, auto-settled Cash bills, atomic parallel FIFO payment allocation, transactional purchase/inventory safety, mobile buffering recovery, hardened exports/CI, and an installable PWA with the engraved **BharatBrandMark** seal icons.

### 💎 Key Highlights (v2.14.0)

- **Canonical Integer Rupee Rounding & Residual GST Split**  
  Stores `totals.rawNetTotal`, `totals.roundOff`, and rounded integer `totals.netTotal` across invoices and credit notes with visible **Round Off** rows across create, view, print, thermal, and PDF views.
- **Auto-Settled Cash Invoices & Atomic Parallel FIFO Payments**  
  Cash bills automatically create a matching `Payment` record (`isCashBillPayment: true`) visible in Payments/Collections. Added `POST /api/payments/fifo` to allocate multi-bill FIFO payments atomically in parallel while preserving **separate individual records** per invoice and manual entry.
- **Purchases, Inventory, Reports & Analytics Accuracy**  
  Enforced `session.withTransaction` across purchases and stock adjustments, preserved `0%` exempt GST, scoped supplier spend/ledger to `COMPLETED`, fixed per-customer Credit Note capping and IST boundaries across reports/dashboard/analytics, and eliminated `3N` N+1 loops in employee analytics.
- **Frontend Reliability, Mobile Buffering Recovery & PWA Installability**  
  Fixed `ReferenceError` crashes, normalized `EditPaymentModal`, added `ErrorBoundary` + `vite:preloadError` recovery, eliminated infinite skeleton/timeout retry traps, isolated multi-tenant caches, and shipped `manifest.webmanifest`, safe Network-First `sw.js`, and **BharatBrandMark** statutory seal PNG icons (`192`, `512`, `512-maskable`, `apple-touch-icon`).
- **Export, Tooling & CI Hardening**  
  Added UTF-8 BOM + CSV formula neutralization, WinAnsi-safe `Rs.` PDF summaries, pre-fetch count/date-span guards, expanded `backend/tsconfig.json`, added `check:js` (`node --check`), tightened GitHub CI on `dev` and `master`, and guarded destructive seed/maintenance scripts.

---

## 🚀 Release v2.13.0 — Inter-State IGST Billing, Credit Note Inheritance & Exact GST Reporting

Version 2.13.0 introduces first-class inter-state **IGST** billing across invoice creation, editing, viewing, printing, PDF/Excel/CSV exports, shared public links, credit notes, and GST slab reporting.

### 💎 Key Highlights (v2.13.0)

- **Out-of-State Bill (IGST) Toggle on Invoice View & Create/Edit**  
  Added **"Out-of-State Bill (IGST)"** controls on `InvoiceViewPage` and `InvoiceCreatePage`, persisting `isIGST`, `items[].igstAmount`, and `totals.totalIGST` in MongoDB while routing 100% of GST to IGST with zero `netTotal` or ledger drift.
- **Full Print, PDF, Public Share & Export Parity**  
  Updated A4/A5 sheet (`1x Full`, `2x Half`, `1x Half`) and `80mm`/`58mm` thermal invoice/credit-note renderers, dynamic multi-line A4 Portrait PDFKit exports (`drawSingleInvoicePDF` with WinAnsi `-Rs.` parity & zero blank page overflow), sanitized public share DTOs (`PublicInvoicePage`), and Excel/CSV exports.
- **Credit Note IGST Inheritance & Guardrail**  
  Credit Notes inherit `isIGST` from the parent invoice, and tax-regime toggling on an invoice is locked once a Credit Note has been issued to prevent Section 34 GST mismatches.
- **Exact DB-Aggregated GST Breakdown**  
  Upgraded `gstReportController` and `GstReportPage` from an estimated 50/50 split to exact item-level `Taxable`, `CGST`, `SGST`, `IGST`, and `Total GST` aggregations.

---

## 🚀 Release v2.12.0 — Editorial Landing Redesign, Auth Sheet UI & Print Format Parity

Version 2.12.0 introduces a tactile archival stationery visual identity across the public landing experience and authentication pages while replacing static mockup screenshots with interactive domain demonstrations.

### 💎 Key Highlights (v2.12.0)

- **Intaglio Editorial Surface & Typography System**  
  Migrated the landing experience to calibrated archival paper, linen cotton twill, and matte graphite textures accented by oxidized copper and steel blueprint rules, pairing `Bricolage Grotesque`, `Archivo`, and `JetBrains Mono` typography (`DESIGN.md`, `PRODUCT.md`).
- **Interactive Real-Format Billing & Print Atelier**  
  Replaced static illustrations and 28 mockup PNG/WebP screenshots with live interactive previews across `A4 Dual Copy`, `A4 Full`, `80mm POS`, and `58mm POS` presets, GST slab unpacking (`0%`–`28%`), line discounts, 1–18 item scaling, and the A5 half-sheet 12-row capacity notice.
- **Interactive FEFO Batch, Customer Khata & Telemetry Modules**  
  Added live interactive demonstrations for keyboard-accessible workflow stages (`01`–`05`), Auto-FEFO vs manual multi-batch splits, party Khata statement reconciliation (`Debit`, `Credit`, `Balance`), SVG GST/sales visualizations, and billing-cycle plan pricing.
- **Centered Split Stationery Authentication Pages**  
  Redesigned `LoginPage` and `RegisterPage` on physical ivory ledger sheets with vertically and horizontally centered responsive split framing, referral banner support, invite key toggle, Light/Dark switching, and instant Demo Mode navigation.

---

## 🚀 Release v2.11.0 — Enterprise Security Hardening & Session Protection

Version 2.11.0 delivers a defense-in-depth security hardening suite protecting authentication, multi-tenant access, database resources, and financial transactions.

### 💎 Key Highlights (v2.11.0)

- **Cookie-Only JWT Session Architecture & Double-Exposure Elimination**  
  Removed JWT tokens from API response JSON bodies and eliminated client-side token persistence in `localStorage`. All state-changing and read requests authenticate strictly via sandboxed `httpOnly: true`, `secure: true`, `sameSite: 'strict'`/`'none'` HTTP cookies with `withCredentials: true`.
- **Multi-Tenant Registration Access Control & Anti-Abuse Traps**  
  Dedicated registration rate limiting (5 req/hr), invisible honeypot bot trap, $O(1)$ disposable email domain blocking, and an emergency invitation secret bypass (`REGISTRATION_SECRET`).
- **Universal Pagination Clamping & DoS Ceiling Enforcement**  
  Uniform `Math.min(100, Math.max(1, limit))` bounds across all 11 collection controller endpoints and `paginationQuery` validation, preventing unbounded heap exhaustion attacks (`?limit=1000000`).
- **Production Error Sanitization & Structured Telemetry**  
  Redacted unhandled 500 status responses to generic `'Internal Server Error'` in production mode, suppressing technical exception leaks. Replaced full multiline stack trace dumps with structured single-line JSON logging.
- **Irreversible Destructive Action Hardening (`adminOnly`)**  
  Locked permanent hard-deletions (`DELETE /api/payments/:id`, `DELETE /api/customers/:id`, `DELETE /api/products/:id`) strictly to administrators while keeping standard billing, payment recording, and credit note issuance under granular RBAC permissions.
- **CSRF & Custom Header Request Origin Protection**  
  Global `verifyRequestOrigin` middleware guarding state-changing operations (`POST`, `PUT`, `PATCH`, `DELETE`) with browser Same-Origin Policy and `X-Requested-With: XMLHttpRequest` verification.
- **Balanced Enterprise Password Policy**  
  Enforced 8-character minimum alphanumeric standard requiring at least one letter and at least one digit across new admin registrations, password changes, and employee management.

---

## 🚀 Release v2.10.0 — Multi-Document Format-Aware Printing System

Version 2.10.0 introduces a comprehensive format-aware printing and export subsystem supporting laser/inkjet sheets, half-sheet cut vouchers, and continuous POS thermal rolls across all commercial documents.

### 💎 Key Highlights (v2.10.0)

- **Universal Format-Aware Printing Architecture**  
  Modular document renderers for Invoices, Credit Notes, Payment Receipts, Customer/Supplier Ledgers, and Daily Closeouts supporting A4 (1x full page with `min-h-[265mm]` and 2x half-sheet cut with dashed divider), Thermal 80mm (3-inch roll POS), and Thermal 58mm (2-inch roll POS).
- **Default & None Print Margin Engine**  
  Pixel-perfect browser print positioning via balanced `@page { size: A4 portrait; margin: 6mm; }`. Supports both balanced 6mm borders under "Margins: Default" and true 0mm edge-to-edge printing with continuous column extension (`filler-row`) under "Margins: None".
- **Canonical 12-Column Alignment Parity**  
  Unified 12-column sequence (`Qty | Fr | Product Name | HSN | Batch | Expiry | MRP | Rate | Net | Disc% | GST% | Amount`) across on-screen previews, browser print sheets, and server-side PDFKit exports (`layout: 'portrait'`).
- **Account-Level Default Print Preferences**  
  Admins can configure default print formats per document type under **Settings → Printing**, backed by a strict server-side capability matrix.
- **Ledger Summary Pagination Defect Resolution**  
  Eliminated repeating `tfoot` summaries on multi-page ledger statements using isolated `.print-final-summary` containers.

---

## 🚀 Release v2.0.0 — Complete Inventory & Purchasing Evolution

Version 2.0.0 marks a major product milestone. The system transitions into a broader operations platform while preserving its core speed, simplicity, and transactional data integrity.

### 💎 Key Highlights

- **Dual-Mode Inventory Tracking & FIFO**  
  Seamlessly operates in either standard quantity-based inventory or lot-tracked batch inventory. Features automated First-In-First-Out (FIFO) stock allocation, zero-downtime lazy batch migration, and manual lot selection modals with 0ms cached loading. Available on **all** plan tiers.
- **Inward Purchase & Supplier Management**  
  Full vendor master directory coupled with a structured purchase lifecycle (`DRAFT → COMPLETED → CANCELLED`). Receiving a bill atomically increments inventory and assigns batch lots; cancellations create compensating returns with strict negative-stock prevention.
- **Immutable Inventory Ledger (`StockMovement`)**  
  Centralized historical audit trail recording every inventory change (`PURCHASE`, `SALE`, `SALE_RETURN`, `PURCHASE_RETURN`, `MANUAL_ADJUSTMENT`) with pre/post balance snapshots, batch lot numbers, and document references.
- **Operational Reports & Inventory Intelligence**  
  Supplier procurement analysis, product inward volume tracking, batch expiry horizons (30/60/90 days), and stock velocity indicators.
- **Multi-Tenant SaaS Subscription Engine**  
  Tiered feature gating (Starter, Business, Professional), automated 14-day trials, 7-day grace periods, Razorpay subscription checkout, and a built-in referral viral loop.
- **Mobile-First UX & Performance Mode**  
  Edge swipe gestures (swipe-to-open and swipe-to-close drawer), optimistic invoice row insertion, hardware-aware motion scaling, and hardened top-level toast notifications.

---

## 📦 SaaS Subscription Matrix

Access is gated at the API middleware and frontend UI navigation layers:

| Capability | Starter (₹299/mo) | Business (₹499/mo) | Professional (₹699/mo) |
| :--- | :---: | :---: | :---: |
| **Invoice Billing & History** | ✅ | ✅ | ✅ |
| **Thermal & A4 Print / PDF** | ✅ | ✅ | ✅ |
| **Customer & Product Catalog** | ✅ | ✅ | ✅ |
| **Dual Inventory Modes (Batch ON/OFF)** | ✅ | ✅ | ✅ |
| **Automated FIFO & Batch Modals** | ✅ | ✅ | ✅ |
| **Payments & Collections** | ❌ | ✅ | ✅ |
| **Customer Ledger & Credit Notes** | ❌ | ✅ | ✅ |
| **Supplier Master Management** | ❌ | ✅ | ✅ |
| **Inward Purchase Entry & Lifecycle** | ❌ | ✅ | ✅ |
| **Inventory Movement Ledger** | ❌ | ✅ | ✅ |
| **Purchase Operational Reports** | ❌ | ✅ | ✅ |
| **Employee Management & RBAC** | ❌ | ❌ | ✅ |
| **Employee Performance Analytics** | ❌ | ❌ | ✅ |
| **Activity & Audit Logs** | ❌ | ❌ | ✅ |
| **GST Tax Reports** | ❌ | ❌ | ✅ |
| **Inventory Intelligence (Expiry/Risk)** | ❌ | ❌ | ✅ |

> ℹ️ **Operational Disclaimer:** All operational reports, stock movements, and analytics provided by the platform are designed for internal workflow visibility and decision support. They do **not** constitute certified statutory accounting, cost-of-goods-sold (COGS) certification, or tax filing advice.

---

## 🛠️ Architecture & Tech Stack

```
                               ┌────────────────────────────────┐
                               │       React 18 + Vite SPA      │
                               │ (Tailwind, Motion, TanStack)   │
                               └───────────────┬────────────────┘
                                               │ HTTPS / REST / SSE
                               ┌───────────────▼────────────────┐
                               │       Express 5 Middleware     │
                               │  Auth ➔ Tenant ➔ SaaS ➔ RBAC  │
                               └───────────────┬────────────────┘
                                               │
                   ┌───────────────────────────┴───────────────────────────┐
                   ▼                                                       ▼
    ┌──────────────────────────────┐                       ┌──────────────────────────────┐
    │     Billing & Operations     │                       │     Inventory & Purchases    │
    │  Invoices, Payments, Ledger  │                       │  FIFO, Batches, StockLedger  │
    └──────────────┬───────────────┘                       └──────────────┬───────────────┘
                   │                                                       │
                   └───────────────────────────┬───────────────────────────┘
                                               ▼
                               ┌────────────────────────────────┐
                               │   MongoDB Atlas Multi-Tenant   │
                               └────────────────────────────────┘
```

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite, TanStack Query, TanStack Virtual, SWR, Tailwind CSS, Lucide Icons |
| **Animation & Gestures** | GSAP + Framer Motion with `usePerformanceMode` hardware throttle, Touch swipe listeners |
| **Backend API** | Node.js, Express.js (v5), TypeScript (SaaS, Purchases, Inventory, Analytics, Exports) |
| **Database** | MongoDB with Mongoose schemas, ACID transactions (`session.withTransaction`), Change Streams |
| **Authentication** | Cookie-only `httpOnly` JWT sessions (`withCredentials: true`), Bcrypt password hashing, `tenantId` isolation |
| **Payments & SaaS** | Razorpay Node.js SDK, Webhook HMAC verification, Direct support renewal workflow |
| **Document Export** | Modular Export Engine (ExcelJS, PDFKit dynamic A4 Portrait layout, CSV streaming) with 50,000-row safety limits |

---

## ⚡ Core Workflows

### 1. Inward Purchases (`DRAFT → COMPLETED → CANCELLED`)
1. Create inward bill under **Purchases → New Purchase** with supplier, bill number, items, purchase rate, selling rate, MRP, lot number, and expiry date.
2. Saving as **COMPLETED** atomically updates warehouse stock (incrementing `Product.currentStockQty` or creating/updating `Batch` lots) and records an immutable `PURCHASE` movement.
3. If an error occurred, authorized personnel can **CANCEL** the purchase, creating a compensating `PURCHASE_RETURN` movement and atomically decrementing inventory (guarded against negative inventory).

### 2. Dual-Mode Inventory & FIFO Billing
- **Batch Tracking Disabled (Default)**: Authoritative stock is `Product.currentStockQty`. Invoice deductions and returns operate directly on the product document.
- **Batch Tracking Enabled**: Authoritative stock lives in `Batch` lots. When creating an invoice, the system automatically allocates the oldest unexpired stock via FIFO. Operators can click the batch pill to manually split quantities across lots or select custom batches with zero loading lag.
- **Lazy Migration**: Existing unbatched products automatically transition into batch tracking when batches are added, requiring zero manual database scripts.

### 3. Sales Invoicing & Credit Notes
- Delta-based invoice editing prevents double-deduction race conditions.
- Credit Notes atomically restore stock and adjust customer balances.
- Real-time stock updates broadcast over Server-Sent Events (SSE).

---

## 🌐 API Reference Overview

### SaaS & Subscriptions
- `GET /api/saas/plans` — List public plan tiers and pricing rules
- `GET /api/saas/subscription` — Current tenant subscription status and features
- `POST /api/saas/subscription/checkout` — Create Razorpay subscription order
- `POST /api/saas/subscription/verify` — Verify signature and activate subscription
- `POST /api/saas/subscription/webhook` — Razorpay webhook listener

### Suppliers & Purchases
- `GET /api/suppliers` — List vendors with balance summaries
- `POST /api/suppliers` — Create vendor profile
- `GET /api/purchases` — Filter purchases by date, status, or vendor
- `POST /api/purchases` — Create purchase bill (`DRAFT` or `COMPLETED`)
- `PUT /api/purchases/:id` — Edit purchase (`DRAFT` only)
- `POST /api/purchases/:id/complete` — Transition `DRAFT` to `COMPLETED`
- `POST /api/purchases/:id/cancel` — Cancel completed purchase with stock reversal

### Inventory, Batches & Ledger
- `GET /api/batches/product/:productId` — List available batches for a product
- `GET /api/stock-movements` — Paginated stock audit ledger with document references
- `GET /api/reports/purchases/supplier-summary` — Spend and tax breakdown per supplier
- `GET /api/reports/purchases/product-summary` — Inward product procurement volumes
- `GET /api/analytics/inventory/expiry-risk` — Upcoming batch expiry horizons (30/60/90 days)
- `GET /api/analytics/inventory/velocity` — Fast-moving vs. slow-moving inventory analysis

### Invoices, Public Sharing, Customers & Payments
- `GET /api/invoices` — Search invoices with server-side filtering
- `GET /api/customers` — Paginated customer directory with relevance-ranked search and live outstanding balances
- `POST /api/invoices` — Create invoice (Intra-State `CGST+SGST` or Out-of-State `IGST`) with automated FEFO or manual batch split
- `PUT /api/invoices/:id/tax-type` — Toggle `isIGST` tax regime with optimistic concurrency & Credit Note lock guard
- `GET /api/public/invoice/:token` & `/api/public/invoice/:token/pdf` — Tokenized public invoice DTO view & sanitized single-page A4 PDF
- `POST /api/credit-notes` — Create sales return credit note (inherits `isIGST` from parent invoice)
- `GET /api/reports/gst` — Exact item-level slab-wise GST aggregation (`Taxable`, `CGST`, `SGST`, `IGST`, `Total GST`)
- `GET /api/customers/:id/ledger` — Unified running financial ledger
- `GET /api/payments/collections` — Daily collections aggregated by payment mode

---

## 🏁 Quick Start (Local Development)

### Prerequisites
- Node.js v18+
- MongoDB v6+ (running locally or MongoDB Atlas URI)

### 1. Clone & Configure Backend
```bash
cd backend
cp .env.example .env
npm install
npx tsx scripts/seedSaasPlans.ts
npm run dev
```
Backend starts at `http://localhost:5000`.

### 2. Configure Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Frontend runs at `http://localhost:3000` (or `http://localhost:5173`).

---

## 📄 Documentation & AI Discovery

- **User Guide**: [docs/USER_GUIDE.md](docs/USER_GUIDE.md)
- **Print Positioning Architecture**: [frontend/PRINT-POSITIONING-GUIDE.md](frontend/PRINT-POSITIONING-GUIDE.md)
- **Version History & Notes**: [CHANGELOG.md](CHANGELOG.md)
- **AI / LLM Discovery Index**: [`frontend/public/llms.txt`](frontend/public/llms.txt) & [`frontend/public/llms-full.txt`](frontend/public/llms-full.txt) (served live at `/llms.txt`, `/llms-full.txt`, `/landing.md`, and `/docs/*.md`)
- **Legal Policies**: [PRIVACY_POLICY.md](PRIVACY_POLICY.md), [TERMS_AND_CONDITIONS.md](TERMS_AND_CONDITIONS.md), and in-app `/terms` & `/privacy-policy`

---

## 🧪 Verification Suites

```bash
cd backend
npx tsc --noEmit
npx tsx scripts/testInvoicePrintingRegression.ts
npx tsx scripts/testInvoiceIGST.ts
npx tsx scripts/testInvoiceSharing.ts
```

---

## 🔒 Security & Data Integrity

- Strict multi-tenant isolation enforced at database query, indexing, and middleware boundaries.
- No sensitive credentials, private keys, or `.env` files are tracked in source control.
- Non-destructive database operations with atomic transactions for all stock-altering workflows.

---

## 📜 License

This project is licensed under the terms specified in the [LICENSE](LICENSE) file.  
Copyright (c) 2026 Subhankar Das / Bharat Enterprise. All rights reserved.
