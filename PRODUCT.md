# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary Users:** Indian wholesale distributors, pharmaceutical stockists, FMCG suppliers, and multi-batch retail traders operating under Indian GST, Drug License (Forms 20B/21B), and customer *Khata* credit cycles.
- **Secondary Users:** Business owners and accounting managers overseeing staff-issued bills, daily UPI/cash/bank collections, supplier procurement, and GST tax registers.
- **Visitor Context on Public Site:** Evaluating whether Bharat Enterprise matches real commercial distribution operations (rate-inclusive GST stripping, expiry-first batch consumption, A4/A5 dual-copy & thermal printing, customer ledgers) cleanly on mobile or desktop before registering for an initial trial.

## Product Purpose

Run commercial billing, multi-batch inventory, supplier purchasing, and running customer *Khata* receivables in one coherent operational system tailored for Indian distribution trades. Success on the public landing page means an Indian distributor recognizes authentic GST/batch/Khata mechanics within seconds, trusts the software's operational rigor, switches seamlessly between dark/light environments, and registers or signs in smoothly.

## Positioning

Unlike generic global invoicing apps or superficial marketing templates, Bharat Enterprise models the real operational chain of Indian wholesale distribution:
- Stripping GST accurately from GST-inclusive catalog selling prices (`removeGST`) and computing intra-state sales tax (**CGST + SGST**) with rounded canonical public totals (`finalTotal`, `roundOff`, Indian rupees/paise in words).
- Consuming multi-batch stock automatically by earliest expiry first (`expiryDate: 1, createdAt: 1` FIFO) or validated manual allocation, splitting invoice rows automatically whenever effective rate, MRP, GST%, or scheme discount diverges (`splitInvoiceItemByBatchAllocations`).
- Printing across A4 Full Sheet, A4/A5 2x Double-Copy Half-Sheet (`148.5 mm` cut-line midpoint with verified 12-row capacity threshold check), Thermal `80mm`, and Thermal `58mm` formats, plus sharing public token-gated invoice links (`/share/:token`) with token-authorized PDF download.
- Reconciling chronological Customer *Khata* balances step-by-step across Invoices (`Dr`), Payments across Cash/UPI/Bank/Cheque (`Cr`), Credit Notes (`Cr`), and Manual Adjustments (`Dr`/`Cr`).

## Operating Context

- Daily high-volume distributor billing counters, godowns/warehouses checking batch expiry windows, field payment collection reconciliation, and chartered accountant GST tax period preparation (`0%`, `5%`, `12%`, `18%`, `28%` slabs).
- Physical reference world: uncoated cotton ledger stock, tax-invoice carbon/half-sheet cut forms, embossed metal index hardware, vermilion/copper accounting stamps, matte graphite office worktables, printed HSN/Batch registers.

## Capabilities and Constraints

- **Verified Billing Behavior (Non-Negotiable Truth):**
  - Sales invoices (`Invoice.js`, `invoiceCalculator.js`, `InvoiceCreatePage.jsx`) compute **CGST + SGST only** — do **not** claim inter-state IGST billing on sales invoices (`totalIGST` exists on `Purchase.ts`, not sales `Invoice.js`).
  - Frontend `calculateItemAmounts()` matches backend `invoiceCalculator.js` item-by-line; `publicInvoiceSerializer.ts` derives canonical `finalTotal = Math.round(rawNetTotal)`, `roundOff`, `dueAmount`, and whole-rupee `numberToWords(finalTotal)`.
  - Batch allocation sorts active stock by `expiryDate: 1, createdAt: 1` (FIFO) or enforces strict positive-integer manual allocation matching total quantity.
  - Print subsystems support A4 full, A4/A5 2x half-sheet double-copy (`12`-row soft warning in `invoiceRowCapacity.js`), Thermal `80mm`, and Thermal `58mm`.
  - Governance supports 6 RBAC role presets (`Full Access`, `Billing Operator`, `Payment Collector`, `Inventory Manager`, `Viewer`, `Custom`) across 12 modules, `Ctrl+K` / `⌘K` universal command navigation, cookie-only `httpOnly` sessions, and **Employee Session & Work Attribution Tracking** (`activityTracker.js`) — do **not** claim `"Immutable Audit Trail"` or `"immutable inventory history"`.
- **Technical & Scope Boundaries:**
  - Rebuild scope covers the public landing routes (`/` and `/landing`) completely — removing all legacy card/screenshot showcase components and rebuilding cleanly.
  - **Untouched:** Backend APIs, MongoDB schemas, financial calculations (`calculations.js`), pricing data hooks (`useSubscriptionPlansQuery`), `/login`, `/register`, `/register?plan=...`, `/privacy-policy`, `/terms`, `ThemeContext.jsx`, `index.css` internal ERP app styles, and `prerender.mjs` `<title>` metadata parity.
  - Keep existing browser automation prohibition (`AGENTS.md`): never launch Chrome/Playwright autonomously unless explicitly requested.

## Brand Commitments

- **Brand Name:** **Bharat Enterprise**
- **Theme Support:** Must support both Light and Dark themes cleanly via existing `ThemeContext` toggle (`bharat-enterprise-landing-theme`).
- **Priority Visual Craft Stack (Confirmed):** Prioritize `/editorial-tactile-ui-craft` (tactile materials, calibrated directional lighting & natural shadows, baked physical textures, pointer CSS-variable physics, mid-viewport GPU motion, mobile fold ergonomics), `/imagegen-frontend-web` (section-by-section visual variety, bold asymmetric compositions, art-directed hero & editorial media instead of generic screenshots), and `/impeccable` (comp-first build workflow locking visual comps before final code).

## Evidence on Hand

- Authoritative calculations & print specs: `frontend/src/utils/calculations.js`, `frontend/src/utils/invoiceRowCapacity.js`, `frontend/src/features/documentPrinting/formats/documentPrintFormats.js`, `backend/utils/invoiceCalculator.js`, `backend/utils/serializers/publicInvoiceSerializer.ts`, `backend/services/inventoryService.ts`, `backend/controllers/customerController.js`, `backend/utils/activityTracker.js`.
- Live commercial subscription plans & trial metadata: `frontend/src/features/saas/queries/useSubscriptionPlansQuery.js` (`CANONICAL_PLANS` & `DURATION_DISCOUNTS` fallback in `frontend/src/pages/Landing/data/features.js`).
- Legacy marketing assets on disk: 28 screenshots in `frontend/public/landing/product/` (legacy showcase captures; will be audited and unreferenced ones retired in favor of bespoke art-directed visuals and interactive product specimens).
- **Explicit Absences (Never Fabricate):** Zero third-party customer logos, testimonials, revenue growth percentages (remove fake `+93.4%`), customer counts, or SLA uptime statistics exist on hand. All demonstration numbers must be labeled `"Illustrative sample"`.

## Product Principles

1. Show operational mechanics directly (GST calculation, expiry FIFO, A4/thermal format geometry, chronological Dr/Cr Khata) rather than generic marketing card descriptions.
2. Respect Indian commercial precision: tabular Indian numbering (`en-IN` ₹ formatting, paise clarity where shown), accurate CGST+SGST math, zero fabricated compliance claims.
3. Deliver effortless mobile legibility and low-end device speed without sacrificing tactile craft on desktop.
4. Preserve every working SaaS conversion path, authentication route, and legal/pricing contract cleanly.

## Accessibility & Inclusion

- WCAG AA contrast (`>= 4.5:1` body/control text, `>= 3.0:1` UI borders & large display text) verified across both Light and Dark modes and on textured surfaces.
- Full `prefers-reduced-motion: reduce` support (immediate static visibility and instant state switches).
- Keyboard navigation & focus management (`>= 44px` mobile touch targets, focus-trapped mobile drawer with `Escape` restoration, WAI-ARIA tabs/accordions, visible focus outlines).
- Zero horizontal overflow (`0px`) from `320px` mobile to desktop viewports.
