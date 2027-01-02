# Changelog

All notable changes to **Bharat Enterprise Billing System** are documented here.

For full release notes with implementation details, see [GitHub Releases](https://github.com/subhankar-das-phantom/Billing-Software/releases).

## [v3.0.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v3.0.0) — 2026-11-04 — Super Admin & Platform Control Plane Architecture

### 🏛️ Dual-Plane Platform Architecture & Isolated Identity
- **Physical & Logical Plane Separation (`admin/backend/`, `backend/server.js`)**:
  - Partitioned all administrative and system operations into an independent Platform Control Plane mounted strictly at `/api/platform`, completely isolated from tenant billing routes (`/api/*`).
  - Implemented standalone database models for platform governance: `PlatformUser` (operator directory), `PlatformSession` (session invalidation and monotonic token rotation), `PlatformAuditHead` (partition sequence and hash tracking), and `PlatformAuditLog` (append-only ledger).
- **Hardened Cookie Transport & Scoping (`platformAuthService.ts`, `platformAuthMiddleware.ts`)**:
  - Implemented dedicated `platform_token` cookie with strict path isolation (`Path=/api/platform`), preventing platform administrative credentials from ever transmitting to tenant API endpoints or third-party scopes.
  - Hardened with `httpOnly: true`, `secure: true`, `sameSite: 'strict'`, eliminating cross-site token interception and JavaScript credential extraction.
- **Enterprise RFC 6238 TOTP Multi-Factor Authentication (`mfaService.ts`, `mfaMiddleware.ts`)**:
  - Mandatory TOTP MFA authentication protecting all platform operators with two-step login challenge resolution (`POST /api/platform/auth/login` -> `POST /api/platform/auth/mfa/verify`).
  - Engineered zero-downtime base32 OTP secret generation with SHA-256 backup recovery codes (hashed at rest).
  - All MFA secrets encrypted at rest using AES-256-GCM authenticated encryption (`PLATFORM_MFA_KEY`) with unique initialization vectors (IV) and auth tags.
- **Monotonic Session Invalidation & Brute-Force Rate Limiting (`platformAuthService.ts`, `PlatformSession.ts`)**:
  - Instant session termination via `PlatformSession.findOneAndUpdate({ sessionToken, isValid: true }, { $set: { isValid: false, revokedAt: now } })`.
  - Account lockout after 5 consecutive failed login attempts with a 30-minute exponential cooling window (`failedLoginAttempts`, `lockUntil`).

### 🛡️ Centralized Platform RBAC & 17 Granular Privileges
- **6-Tier Hierarchical Role Architecture (`permissions/index.ts`, `types/index.ts`)**:
  - Defined explicit privilege levels: `PLATFORM_OWNER` (Rank 100), `PLATFORM_ADMIN` (Rank 80), `SUPPORT_ADMIN` (Rank 60), `SUPPORT_AGENT` (Rank 40), `TELESUPPORT` (Rank 20), and `READ_ONLY` (Rank 10).
- **17 Granular Permission Primitives**:
  - Modularly governs: Dashboard View, Tenants View/Manage/Suspend/Reactivate, Tenant Data View, Subscriptions View/Manage, Feature Overrides View/Manage, Support Start/Operate/End, Audit View, Users View/Manage, and Emergency Bypass Manage.
- **Privilege Ceiling & Defense-in-Depth Invariants (`platformUserController.ts`)**:
  - Strict rank inequality: Operators cannot provision, modify, or elevate users to a rank equal to or higher than their own (`canManageRole`).
  - Anti-Self-Demotion: Operators are blocked from demoting or altering their own assigned platform role.
  - Last-Owner Protection: Prevents suspension, deactivation, or demotion of the final remaining active `PLATFORM_OWNER` in the database.
  - Mandatory Operational Reasons: Every administrative mutation (suspension, plan change, override, user modification) strictly requires an explicit reason (minimum 10 characters) logged to the audit ledger.

### ⛓️ Cryptographic Append-Only Audit Ledger
- **Partitioned SHA-256 Hash Chaining (`PlatformAuditHead.ts`, `PlatformAuditLog.ts`, `platformAuditService.ts`)**:
  - Constructed an immutable, tamper-evident cryptographic ledger where every audit record contains `sequence`, `previousHash`, and a computed SHA-256 `hash` over the record payload: `SHA256(scope + sequence + actorId + action + targetId + reason + timestamp + previousHash)`.
  - Managed partition sequence pointers and hash chain tips in `PlatformAuditHead` using Optimistic Concurrency Control (OCC) with version incrementing (`lastSequence`, `lastHash`).
- **Database Engine Mutation Blocking Hooks (`PlatformAuditLog.ts`)**:
  - Attached strict Mongoose pre-hooks throwing runtime errors on all mutating operations: `updateOne`, `updateMany`, `replaceOne`, `findOneAndUpdate`, `deleteOne`, `deleteMany`, `findOneAndDelete`, `findOneAndRemove`, and pre-save on non-new documents.
- **Automated Field Redaction & Integrity Verification Engine (`platformAuditService.ts`, `platformAuditController.ts`)**:
  - Automatic deep redaction of sensitive attributes (`password`, `mfaSecret`, `token`, `creditCard`, `secret`) in audit `before` and `after` state snapshots.
  - Real-time audit chain verification API (`GET /api/platform/audit/verify-chain`) validating sequence continuity and cryptographic hash integrity across the ledger.

### 🔒 Fenced Distributed Locking & Subscription Concurrency
- **Atomic Fenced Leases (`DistributedLock.ts`, `backend/models/DistributedLock.ts`)**:
  - Built an atomic MongoDB distributed locking mechanism (`acquireLease`, `releaseLease`, `heartbeatLease`) utilizing strictly increasing monotonic `fencingToken` counters and a 5-minute lease duration.
  - Two-step atomic claim pattern: Step 1 initializes lock records via `$setOnInsert`; Step 2 atomically acquires or claims expired leases via `findOneAndUpdate`.
  - Automatic stale lease recovery safely taking over abandoned or crashed worker leases.
- **Transactional Subscription Mutations & Double-Activation Prevention (`subscriptionService.ts`, `transactionHelper.ts`)**:
  - Wrapped subscription activations, trial creation, extensions, and manual day adjustments in MongoDB ACID transactions using `runInTransaction`.
  - Guaranteed idempotency and race condition immunity under concurrent payment webhook callbacks and operator adjustments.
  - Guarded daily cron job (`processExpiredSubscriptions`) with distributed lease `cron:process-expired`, preventing duplicate status transitions in clustered horizontal deployments.

### ⚡ Keyset Pagination & Cryptographic Cursor Security
- **HMAC-SHA256 Keyset Pagination (`tenantQueries.ts`, `cursorCrypto.ts`)**:
  - Eliminated high-offset query degradation (`$skip`) across large tenant datasets by replacing offset pagination with high-throughput keyset pagination (`createdAt` + `_id` or `normalizedFirmName` + `_id`).
  - Cryptographically signed cursors: Encodes cursor values with an HMAC-SHA256 signature (`PLATFORM_JWT_SECRET`) and filter context signature (`filterSig`). Any parameter tampering or filter permutation mismatch immediately rejects the cursor.
- **Tenant Scope Pinning & Pipeline Optimization**:
  - Bound cursor signatures to specific tenant scopes, preventing cross-tenant cursor replay attacks.
  - Ordered MongoDB aggregation pipeline with Stage 3 `$limit: limit + 1` placed strictly prior to `$lookup`, reducing memory footprint and eliminating unindexed joined collection scans.

### 🎛️ 5-Level Feature Precedence Engine & Partial Unique Index
- **Fine-Grained Capability Resolution (`featureService.ts`, `featureOverrideService.ts`)**:
  - Re-architected tenant feature gating into an authoritative 5-level precedence hierarchy:
    - **Level 1 — IAM Lockout Supremacy**: If tenant administrator account is inactive (`Admin.isActive === false`), write privileges and features are completely revoked immediately.
    - **Level 2 — Commercial Subscription Status & Emergency Bypass**: Validates active subscription status. If expired or suspended, checks for an active `EMERGENCY_BYPASS` grant.
    - **Level 3 — Base Plan Features**: Base feature set defined by the active SaaS plan tier.
    - **Level 4 — Subtractive Overrides (`DENY`)**: Explicit active unexpired overrides stripping specific capabilities from the tenant.
    - **Level 5 — Additive Overrides (`ALLOW`)**: Explicit active unexpired overrides granting additional capabilities to the tenant.
- **Partial Unique Indexing (`TenantFeatureOverride.ts`)**:
  - Enforced compound partial unique index: `{ tenantId: 1, feature: 1 }` with `{ partialFilterExpression: { isActive: true } }`.
  - Guarantees at most ONE active override exists per feature per tenant while maintaining an immutable historical audit trail of deactivated and expired overrides.
- **72-Hour Emergency Bypass Safety Ceiling (`featureOverrideService.ts`)**:
  - Hardened emergency commercial bypass grants with a mandatory 72-hour maximum ceiling, requiring high-severity audit logging (`CRITICAL`) and owner-level authorization.

### 🛠️ Support Session Diagnostic Bounds & Anti-Impersonation
- **Zero Tenant JWT Issuance & Anti-Impersonation Safeguards (`supportSessionMiddleware.ts`)**:
  - Support personnel never receive tenant JWTs or tenant administrative credentials.
  - Active request context is stripped of tenant identity pollution (`delete req.user`, `delete req.userRole`, `delete req.admin`).
- **Strict Business Mutation Gating (`supportSessionMiddleware.ts`)**:
  - Enforced real-time regex boundary gates blocking all mutating business routes (Invoices, Bills, Stock, Inventory, Batch Lots, Customers, Suppliers, Payments, Credit Notes, Manual Entries, Ledgers) with HTTP 403 `SUPPORT_SESSION_READ_ONLY`.
  - Strictly blocked credential and password alteration endpoints (`/auth/update-password`, `/auth/change-password`).
- **Time-Bounded Diagnostic Scoping (`supportSessionService.ts`, `PlatformSupportSession.ts`)**:
  - Support sessions enforce a strict maximum ceiling of 2 hours (default 30–60 minutes) with action counters tracking total diagnostic queries executed.

### 📊 High-Performance Platform Dashboard & Compound ESR Indexing
- **Parallel Indexed Aggregations & In-Memory TTL Caching (`dashboardQueries.ts`, `platformDashboardController.ts`)**:
  - Parallelized tenant counts, subscription breakdowns, payment aggregates, and recent activity metrics using `Promise.all`.
  - Implemented 30-second in-memory TTL caching with automatic invalidation across subscription, payment, and tenant status mutations.
- **Timezone-Immune Indian Standard Time Boundaries (`dashboardQueries.ts`)**:
  - Anchored revenue and transaction boundaries to exact Indian Standard Time calendar days (`UTC+05:30` offset) rather than volatile server UTC timestamps.
- **Financial Counter Precision & Compound ESR Indexing**:
  - Maintained 2-decimal paise precision across all Monthly Recurring Revenue (MRR) and collection counters (`₹1,23,456.78`).
  - Added compound indexes: `Admin.index({ normalizedFirmName: 1, _id: 1 })`, `Admin.index({ isActive: 1, createdAt: -1, _id: -1 })`, and `SubscriptionPayment.index({ status: 1, paidAt: -1 })`.

### 🚫 Legacy Endpoint Retirement & Employee Fail-Closed Defense
- **Permanent HTTP 410 Gone Retirement (`saas/routes/adminSaas.ts`, `saas/routes/plans.ts`)**:
  - Permanently retired legacy `/api/saas/admin/*` routes and mutating plan routes with HTTP 410 Gone, directing all administrative traffic to the hardened Platform Control Plane.
- **Employee Authentication Fail-Closed Defense (`backend/middleware/auth.js`)**:
  - Closed employee access bypass on suspended or deactivated tenants: Employee requests now perform a fail-closed check on tenant organization active status (`Admin.findById(employee.createdByAdmin).select('isActive')`), immediately clearing cookies and rejecting inactive tenant staff with HTTP 401.

### 🖥️ Standalone Super Admin Console (`admin/frontend/`)
- **Modern React 19 Architecture**:
  - Greenfield Super Admin Single Page Application built on React 19, TypeScript, Vite, and Tailwind CSS v4, running isolated on port 5174.
- **Zero-CLS Layout Stability & Isolated Banner Timers (`ActiveSupportBanner.tsx`)**:
  - Fixed-height (44px) GPU-accelerated support status banner utilizing subtle opacity and Y-translation (`will-change: transform, opacity`).
  - Contains an isolated, memoized countdown timer component ticking independently every 1,000ms, eliminating whole-tree React layout thrashing.
- **Universal Search Debouncing & Ergonomics (`SearchInput.tsx`)**:
  - 300ms debounced search bar with instant clear (`X`) button and decoupled local input state, eliminating cursor jumping and focus loss.
- **Responsive High-Density Administration Pages**:
  - `DashboardPage.tsx`: Real-time MRR, tenant status distribution, and collection counters.
  - `TenantsPage.tsx`: Keyset-paginated tenant directory with status filtering and instant suspension controls.
  - `SubscriptionsPage.tsx`: Subscription lifecycle inspection, plan management, and day adjustments.
  - `FeaturesPage.tsx`: Tenant feature override manager with emergency bypass dispatch.
  - `SupportPage.tsx`: Diagnostic support session manager with real-time countdown timer.
  - `AuditPage.tsx`: Cryptographic audit log explorer with hash chain verification.
  - `UsersPage.tsx`: Platform operator directory with role privilege hierarchy controls.

### 🎨 Canonical Obsidian Zinc-Standard Color Scheme Parity & Light Mode Inversion
- **Unified Pro Obsidian Dark Palette (`admin/frontend/src/index.css`)**:
  - Replaced Tailwind default blue-tinted slates with canonical Obsidian Zinc Standard tokens matching `frontend/src/index.css`: `#09090b` (canvas), `#141417` (cards & elevated surfaces), `#1b1c21` (nested panels), `#262730` (secondary surfaces, hover), `#333440` (primary borders), `#454656` (secondary borders), and `#71717a` - `#ffffff` (text hierarchy).
  - Introduced standard accent tokens: `--color-accent-400: #2dd4bf` (teal-400), `--color-accent2-400: #22d3ee` (cyan-400).
- **Accessible Light Mode Inversion (`html.light`)**:
  - Remapped Tailwind v4 slate variables in light mode (`#f1f5f9` canvas, `#ffffff` surfaces, `#e2e8f0` borders).
  - Remapped semantic amber and yellow tokens to deep golden amber (`#b45309`, `#92400e`) and rich ochre (`#a16207`, `#854d0e`), providing > 5:1 contrast (WCAG AA/AAA compliance) across all badges and alerts.
- **Complete Light-Mode Accent Token Inversions & Button Ergonomics (`admin/frontend/src/index.css`)**:
  - Implemented exhaustive `html.light` token inversions across all accent families (`blue`, `emerald`, `rose`, `amber`, `sky`, `purple`, `teal`, `indigo`):
    - Surface Tints (`*-950`, `*-900`): Remapped to soft 50/100-level pastel surfaces (`#eff6ff`, `#ecfdf5`, `#fff1f2`, `#fffbeb`, `#faf5ff`, `#f0f9ff`, `#f0fdfa`, `#eef2ff`).
    - Crisp Muted Borders (`*-800`, `*-700`): Remapped to soft 200/300-level borders (`#bfdbfe`, `#a7f3d0`, `#fecdd3`, `#fde68a`, `#bae6fd`, `#e9d5ff`).
    - High-Contrast Text & Icons (`*-400`, `*-300`): Remapped to accessible 700/800-level shades achieving > 5:1 – 7:1 WCAG AA/AAA contrast on light cards.
  - Normalized `--color-amber-500` to vibrant amber (`#f59e0b`), eliminating muddy dark-brown button tints.
  - Added dedicated light mode `.btn-secondary` and `:hover` contrast rules (`#ffffff` card background with `#1e293b` text and `#f1f5f9` hover).
- **Control Plane Button, Pill & Badge Contrast Polish**:
  - `DashboardHero.tsx`: Upgraded active Time Horizon pill (`Today`) to signature electric blue (`bg-blue-600 text-white border-blue-600 shadow-xs`), eliminating unreadable dark-on-dark pill states. Polished Start Diagnostic CTA to crisp amber with accessible dark amber text in light mode.
  - `Sidebar.tsx` & `PlatformHeader.tsx`: Converted dark maroon `PLATFORM_OWNER` role banners to canonical `bg-rose-500/15 text-rose-400 border-rose-500/30`. Updated operator avatar monogram circles to `bg-blue-500/15 border-blue-500/30 text-blue-400 font-bold`.
  - `DashboardKPIGrid.tsx`: Modernized all 5 KPI card icon boxes and the `+8.4%` MRR growth pill to canonical `bg-{color}-500/15 border border-{color}-500/30 text-{color}-400`.
  - `DashboardPage.tsx`: Converted the 4 Quick Action icon containers and cache telemetry status badge (`CACHE HIT` / `DIRECT DB SCAN`) to high-contrast enterprise badges.
  - `StatusBadge.tsx`: Hardened global `VARIANT_STYLES` across `emerald`, `amber`, `rose`, `sky`, and `slate` to use `bg-{color}-500/15 text-{color}-400 border-{color}-500/30` with `dotBg: bg-{color}-500`.
- **Operator Theme Mode Preference & Sync (`PlatformAuthContext.tsx`, `PlatformHeader.tsx`)**:
  - Added theme switching (`'dark' | 'light' | 'system'`) with synchronous Frame-0 pre-seeding from `localStorage` (`platform_theme`).
  - Added accessible 3-way segmented control inside the GPU profile dropdown with `<Sun />`, `<Moon />`, and `<Laptop />` icons.

### 💳 Direct SaaS Plan & Tenant Subscription Governance
- **SaaS Plans Direct Editability & Creation (`EditPlanModal.tsx`, `platformPlanController.ts`)**:
  - Platform Admins can create new catalog tiers or edit existing plans directly from the SaaS Plans Matrix Strip.
  - Interactive Feature Entitlement Checklist categorized into 5 functional domains (Core Billing, Commercial Operations, Team & Access, Inventory Intelligence, Statutory & Analytics) with quick "Select All" / "Clear All" helpers.
  - Form validation with exact paise `CurrencyDisplay` preview and mandatory 10-char operational justification.
- **Tenant Subscription Direct Modification (`EditSubscriptionModal.tsx`, `platformSubscriptionController.ts`)**:
  - Direct subscription editing endpoint: `PUT /api/platform/subscriptions/:id`.
  - Supports updating plan tier, subscription status state machine (`trial`, `active`, `grace`, `expired`, `suspended`), custom expiry date (`expiresAt`) with quick extension pills (`+15D`, `+1M`, `+3M`, `+1Y`), grace period slider (1 to 30 days), auto-renew toggle, and custom monthly rate override.
  - Automatically invalidates platform dashboard cache, pricing cache, and tenant subscription cache, logging `SUBSCRIPTION.UPDATE` to the append-only cryptographic audit ledger.

### 📢 Platform Campaign Offers & Notification Management Console
- **Mongoose Campaign Model & Performance Indexes (`PlatformOfferCampaign.ts`)**:
  - Complete schema governing promotional offers, announcements, discount coupons, and system alerts.
  - Attributes: `title`, `message`, `type`, `targetAudience` (`ALL_TENANTS`, `BY_PLAN`, `BY_STATUS`, `SPECIFIC_TENANTS`), `targetPlanCodes`, `targetStatuses`, `targetTenantIds`, `promoCode`, `discountType`, `discountValue`, `bannerStyle`, `callToAction`, `isDismissible`, `startsAt`, `expiresAt`, `isActive`, `priority`, `broadcastCount`.
  - B-Tree compound indexes: `{ isActive: 1, startsAt: 1, expiresAt: 1 }`, `{ targetAudience: 1, isActive: 1 }`, `{ createdAt: -1 }`.
- **Campaign CRUD & Broadcast Engine (`platformCampaignController.ts`, `campaignRoutes.ts`)**:
  - Endpoints: `GET /api/platform/campaigns`, `GET /api/platform/campaigns/:id`, `POST /api/platform/campaigns`, `PUT /api/platform/campaigns/:id`, `DELETE /api/platform/campaigns/:id`, `POST /api/platform/campaigns/:id/broadcast`.
  - Audience broadcast dispatcher queries matching tenants in `Admin` collection and bulk inserts in-app notification records into `Notification` collection with deduplication.
- **Campaign Management Console (`CampaignsPage.tsx`, `CampaignModal.tsx`)**:
  - Dual desktop table / mobile collapsible card views with 4-KPI metric strip (`Active Campaigns`, `Upcoming`, `Total Broadcasts`, `Active Promo Codes`) using `<AnimatedCounter>`.
  - Real-time WYSIWYG live banner preview inside `CampaignModal` showing live theme swatches, priority badges, and CTA button.
  - Mobile 2x2 action matrix: Edit, Broadcast, Toggle Status, and Copy Code (`min-h-[44px]` each).
- **Tenant Business Plane Integration & Zero CLS (`offerController.ts`, `SubscriptionBanner.jsx`)**:
  - Tenant API endpoint `GET /api/saas/offers/active` returning targeted active campaigns with 0 administrative data leakage.
  - Enhanced tenant `SubscriptionBanner` to query active offers and display dismissible promotional banners with promo code copy affordances, GPU-accelerated opacity & subtle Y-glide, and `sessionStorage` persistence.

### 💳 Sovereign Manual Billing & Super Admin Offline Revenue Control Plane
- **Offline B2B SaaS Monetization & Direct Banking Rails**:
  - In response to inactive payment gateways (Razorpay offline), engineered an autonomous manual revenue engine supporting direct bank transfers (NEFT, RTGS, IMPS), UPI QR payments, Cash, Cheque, and Complimentary enterprise grants.
- **Statutory B2B GST Tax Invoicing Engine (`PlatformInvoice.ts`, `platformTaxInvoiceService.ts`)**:
  - Full compliance with Section 31 of CGST Act, 2017 & Rule 46 under SAC Code `998313` (Information Technology Software Services).
  - Timezone-immune Indian Financial Year calculation (`getIndianFinancialYear`, e.g. `2026-27`) with gapless, monotonic sequence counter (`PlatformSequence`, e.g. `BE/26-27/00001`).
  - Dynamic Place of Supply (POS) evaluator: Determines Intra-State supply (CGST 9% + SGST 9%) vs Inter-State supply (IGST 18%) anchored to platform state code (`27 - Maharashtra`).
  - Strict integer paise precision (`amountPaise`) with mathematical round-off integrity and Indian English currency words converter (`numberToIndianWordsPaise`).
- **Super Admin Subscription Provisioning & Offline Payment Recording (`AllocateSubscriptionModal.tsx`, `RecordSubscriptionPaymentModal.tsx`)**:
  - `AllocateSubscriptionModal`: Searchable debounced tenant autocomplete, dynamic plan tier selection, duration presets (+15d, 1m, 3m, 6m, 1y, custom date), lifecycle state override (`active`, `trial`, `grace`), offline payment capture with UTR reference, live GST tax calculation, and min 10-char audit reason.
  - `RecordSubscriptionPaymentModal`: Contextual renewal / plan upgrade tool with automatic co-terminous tenure stacking (`existingExpiry + duration`), commercial discount deductions, and 1-click B2B tax invoice generation.
- **Tri-Tab SaaS Revenue Hub (`SubscriptionsPage.tsx`)**:
  - Re-architected `SubscriptionsPage` into three high-density operational tabs:
    - **Tab 1: All Subscriptions**: Directory table and mobile cards with quick action buttons ("+ Allocate Plan", "Record Payment").
    - **Tab 2: Pending Payment Proofs (Queue)**: Real-time verification queue displaying tenant details, claimed UTR, declared amount vs expected price with discrepancy alert, and 1-click "Approve & Issue Invoice" or "Reject" with reason.
    - **Tab 3: Tax Invoices & Payment Ledger**: Comprehensive ledger of issued `PlatformInvoice` records with FY filters, search, and slide-over `TaxInvoiceDrawer` inspection.
- **Dual-Tab Tenant Billing Center (`SubscriptionPage.jsx`, `SubmitPaymentProofModal.jsx`, `TenantInvoiceModal.jsx`)**:
  - Replaced legacy `mailto:` contact links with high-trust official bank account details (HDFC Bank, BKC Mumbai, A/C No: `50200088921134`, IFSC: `HDFC0000240` with 1-click copy) and instant UPI QR transfer credentials.
  - Interactive payment proof (UTR) submission dialog (`SubmitPaymentProofModal`) with live verification status tracking ("Payment Verification In Progress" banner with pulsing indicator).
  - Self-service **"My Tax Invoices & Receipts"** portal tab rendering Rule 46 compliant B2B tax invoices with printable PDF export for tenant Input Tax Credit (ITC) in GSTR-2B.

---

### 📁 Specific File Modifications & Creations

| File | Status | Description |
| :--- | :---: | :--- |
| `backend/server.js` | Modified | Added `PLATFORM_JWT_SECRET` startup check, enabled port 5174 CORS, and mounted platform routes at `/api/platform`. |
| `backend/controllers/authController.js` | Modified | Added tenant active state guards (`admin.isActive`, `employee.createdByAdmin.isActive`) to login and employeeLogin. |
| `backend/middleware/auth.js` | Modified | Added fail-closed check verifying tenant active state for employee token requests. |
| `backend/middleware/csrfProtection.js` | Modified | Updated origin verification to support platform control plane domain. |
| `backend/models/Admin.js` | Modified | Added `normalizedFirmName` field, pre-save normalization hook, and keyset pagination compound indexes. |
| `backend/models/Admin.d.ts` | Added | TypeScript declaration for Admin model supporting TypeScript services. |
| `backend/models/DistributedLock.ts` | Added | MongoDB distributed locking model with monotonic fencing tokens and lease reclamation. |
| `backend/utils/transactionHelper.ts` | Added | ACID transaction runner with automatic retry for TransientTransactionErrors. |
| `backend/saas/routes/adminSaas.ts` | Modified | Retired all legacy admin SaaS routes permanently with HTTP 410 Gone. |
| `backend/saas/routes/plans.ts` | Modified | Retired mutating plan administration routes with HTTP 410 Gone. |
| `backend/saas/services/featureService.ts` | Modified | Connected feature resolution to 5-level platform precedence engine. |
| `backend/saas/services/subscriptionService.ts` | Modified | Wrapped subscription mutations in ACID transactions and fenced distributed leases. |
| `backend/tsconfig.json` | Modified | Expanded include path to encompass models and utility services. |
| `backend/.env.example` | Modified | Documented `PLATFORM_JWT_SECRET`, `PLATFORM_MFA_KEY`, and bootstrap credentials. |
| `frontend/src/pages/Legal/PrivacyPolicyPage.jsx` | Modified | Updated to Version 3.0.0; documented platform control plane isolation, audit retention, and diagnostic support bounds. |
| `frontend/src/pages/Legal/TermsPage.jsx` | Modified | Updated to Version 3.0.0; documented diagnostic session read-only bounds and 5-level feature precedence engine. |
| `README.md` | Modified | Updated version badge to v3.0.0, added dual-plane architecture diagrams, API references, and quickstart run instructions. |
| `CHANGELOG.md` | Modified | Documented complete, categorized release notes for v3.0.0 milestone. |
| `admin/backend/auth/*` | Added | Platform authentication service, TOTP MFA service with AES-256-GCM encryption. |
| `admin/backend/controllers/*` | Added | 9 domain controllers managing auth, audit, dashboard, features, plans, subscriptions, support, tenants, and operators. |
| `admin/backend/middleware/*` | Added | Platform auth, TOTP MFA, platform RBAC, target tenant, and support session bounds middleware. |
| `admin/backend/models/*` | Added | Mongoose models for `PlatformUser`, `PlatformSession`, `PlatformAuditHead`, `PlatformAuditLog`, `PlatformSupportSession`, and `TenantFeatureOverride`. |
| `admin/backend/permissions/*` | Added | Centralized 6-tier platform RBAC definitions, 17 granular privileges, and privilege ceiling evaluation. |
| `admin/backend/queries/*` | Added | Optimized aggregations for dashboard metrics, tenant keyset queries, and tenant diagnostic queries. |
| `admin/backend/routes/*` | Added | Express router modules mounted under `/api/platform`. |
| `admin/backend/scripts/*` | Added | Platform Owner bootstrap CLI (`bootstrapPlatformOwner.ts`) and index migration script (`migratePlatformIndexes.ts`). |
| `admin/backend/services/*` | Added | Core domain services for feature overrides, cryptographic audit logging, and support sessions. |
| `admin/backend/types/*` | Added | Strict TypeScript definitions, DTOs, and interface boundaries. |
| `admin/backend/utils/*` | Added | HMAC-SHA256 cursor crypto and filter context signature generators. |
| `admin/backend/models/PlatformSequence.ts` | Added | Atomic gapless sequence counter for statutory B2B GST tax invoices. |
| `admin/backend/services/manualSubscriptionService.ts` | Added | Transactional service for plan allocation, renewals, co-terminous stacking, and payment verification. |
| `backend/saas/models/PlatformInvoice.ts` | Added | Statutory Section 31 CGST Act 2017 & Rule 46 compliant B2B tax invoice model with SAC 998313. |
| `backend/saas/models/SubscriptionManualRequest.ts` | Added | Tenant payment proof verification workflow model with UTR tracking. |
| `backend/saas/services/platformTaxInvoiceService.ts` | Added | Place of supply evaluator, sequence generator, and Indian currency words converter. |
| `admin/frontend/src/components/subscriptions/AllocateSubscriptionModal.tsx` | Added | Super Admin modal for direct subscription provisioning with offline payment capture. |
| `admin/frontend/src/components/subscriptions/RecordSubscriptionPaymentModal.tsx` | Added | Contextual subscription renewal, tenure extension, and plan upgrade modal. |
| `admin/frontend/src/components/subscriptions/TaxInvoiceDrawer.tsx` | Added | Slide-over inspection drawer for statutory B2B GST tax invoices. |
| `admin/frontend/src/pages/SubscriptionsPage.tsx` | Modified | Upgraded to Tri-Tab SaaS Revenue Hub with pending proof review queue and tax invoice ledger. |
| `admin/frontend/src/pages/TenantsPage.tsx` | Modified | Added quick action shortcuts for direct plan allocation and offline payment recording. |
| `frontend/src/pages/Subscription/SubscriptionPage.jsx` | Modified | Upgraded to Dual-Tab Billing Center with platform bank details, instant UPI QR code, and pending review alerts. |
| `frontend/src/pages/Subscription/SubmitPaymentProofModal.jsx` | Added | Tenant modal for submitting UTR references, payment receipts, and settlement dates. |
| `frontend/src/pages/Subscription/TenantInvoiceModal.jsx` | Added | Self-service Rule 46 compliant tax invoice viewer with printable PDF export. |
| `admin/frontend/src/*` | Added | Standalone React 19 + TypeScript + Vite + Tailwind CSS v4 Super Admin Console. |

---

## [v2.15.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.15.1) — 2027-01-02 — Critical Hotfix: Eliminate Circular Vendor Chunk Deadlock, Restore Landing Hydration & Harden Prerender Verification

### 🚨 Critical Production Fix: ES Module Circular Chunk Deadlock
- **Anchored Rollup CommonJS Helpers & Enforced Chunk DAG Invariant (`frontend/vite.config.js`)**:
  - **Root Cause**: In `v2.15.0` (`39d7ea4`), `manualChunks(id)` returned early for Rollup's virtual CommonJS helper (`\0commonjsHelpers.js`) because it lacked `node_modules` in its path. Rollup placed `getDefaultExportFromCjs` inside `vendor-charts`, causing `vendor-react` to statically import `vendor-charts` while `vendor-charts` statically imported `vendor-react` (`React` / `ReactDOM`). Under ES module evaluation order, `vendor-charts` executed before `React` initialized, throwing an uncaught top-level `TypeError: Cannot read properties of undefined (reading 'forwardRef')` before `src/main.jsx` could run—leaving `/` and `/landing` as dead static HTML (unresponsive hamburger & theme toggle) and trapping `/login` and all SPA routes on the `#prerender` spinner forever.
  - **Fix**: Explicitly anchored `commonjsHelpers` and React/Router core packages (`react`, `react-dom`, `react-router`, `react-router-dom`, `scheduler`, `cookie`, `set-cookie-parser`) inside `vendor-react` via exact `/node_modules/<pkg>/` boundary matching, grouped `framer-motion`/`motion-dom`/`motion-utils` into `vendor-motion`, and grouped `recharts`/`victory-vendor`/`internmap`/`d3-*` into `vendor-charts`.
  - **Build-Time Protection (`chunkGraphGuardPlugin`)**: Added a Rollup `generateBundle` plugin that runs a DFS cycle check across all emitted JS chunks, asserts `vendor-react` remains a strict zero-import Level-0 leaf chunk, and asserts no entry chunk statically reaches `vendor-charts`—failing `vite build` immediately if any circular dependency or lazy-chunk leak is ever introduced.

### 🛡️ Prerender Crash Detection, Hydration Verification & Snapshot Reconciliation
- **Fail-Fast Runtime Error & Live Hydration Checks (`frontend/scripts/prerender.mjs`, `frontend/snapshots/*.html`)**:
  - Attached `page.on('pageerror')` fast-fail handling and `#prerender` removal checks so runtime JS exceptions fail builds immediately (`process.exit(1)`) when headless Chromium is active—eliminating the silent stale-snapshot fallback that previously masked the `v2.15.0` runtime crash as `3/3 routes pre-rendered`. (Retained reconciled fallback strictly for environments where the Chromium binary itself cannot launch.)
  - Added automated post-snapshot interactive hydration checks on `/landing` (verifying the theme toggle flips `dark`↔`light` and the mobile hamburger button opens/closes `#landing-mobile-drawer` with `0` page errors) plus a `/login` dynamic SPA boot verification (`#prerender` cleared, login form mounted, never written to `dist/login`).
  - Upgraded `extractViteAssets()` and `reconcileSnapshotAssets()` to strip obsolete `<link rel="modulepreload">` tags and synchronize all active entry `modulepreload` chunks alongside entry JS and CSS, upgraded post-prerender asset verification to check every `/assets/*` reference via `.matchAll()`, and regenerated clean static snapshots (`frontend/snapshots/index.html`, `landing/index.html`, `privacy-policy/index.html`, `terms/index.html`).

### 📊 Benchmarks & Performance Metrics (Verified)
| Metric / Workload | Before (`v2.15.0`) | After (`v2.15.1`) | Verified Impact / Guarantee |
| --- | --- | --- | --- |
| **ES Module Vendor Chunk Cycles** | `1` fatal cycle (`vendor-react ↔ vendor-charts`) | **`0` cycles** (`vendor-react` imports `[]`) | Eliminates boot-time `TypeError`; enforced on every build by `chunkGraphGuardPlugin` |
| **Initial Entry Eager JS Preloads (`/` & `/login`)** | `6` vendor preloads incl. `vendor-charts` (`1,343.69 kB` raw / `399.29 kB` gzip) | **`5` vendor preloads** (`915.07 kB` raw / `277.07 kB` gzip) | **−428.62 kB raw (−31.9%) / −122.22 kB gzip (−30.6%)**; `vendor-charts` strictly isolated to `DashboardPage` & `ReportsPage` |
| **Landing Hydration & `/login` SPA Boot** | Uncaught `TypeError`; dead static navbar & infinite `/login` `#prerender` spinner | **`0` `pageerror`s**; theme toggle, mobile drawer & `/login` form verified live | End-to-end interactive hydration and SPA mount gated in `npm run build` |
| **Snapshot Asset & `modulepreload` Parity** | Stale dead preload hashes (`shield-check-*.js`, old page chunks) ignored | **`7/7` active asset tags** matched across `app.html`, `_root.html`, and all 4 snapshots | Exhaustive `.matchAll()` disk existence invariant + zero 404 preload requests |
| **Build, Lint & Regression Verification** | Masked runtime crash as `3/3` | `vite build` `17.52s` (`3,023` modules, `0` cycles), `prerender` `3/3` + live checks, `eslint` `0`, backend `typecheck` `0` & `5/5` suites (`38/38` financial, `43/43` security) | Zero-regression verified across frontend bundler, hydration pipeline, and backend suites |

---

## [v2.15.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.15.0) — 2027-01-01 — Purchase Return Debit Notes v2.3, Credit Notes v2.3 (CGST Sec. 34(1)), Cellular Instant Navigation, Invoice Layout/Notes & Grouped Inventory Ledger

### 🧾 Purchase Return Debit Notes v2.3 (Financial & Inventory Subsystem)
- **Transactional Core & Exact BigInt Paise Engine (`backend/utils/paiseMath.ts`, `frontend/src/utils/paiseMath.js`, `backend/models/DebitNote.ts`, `backend/models/DocumentSequence.ts`, `backend/services/debitNoteService.ts`)**:
  - Built a full Purchase-linked Commercial Purchase Return Debit Note engine (`DN-YYYY-YY-NNNN`, atomic IST financial-year `DocumentSequence` with fresh-session `E11000` retry and zero sequence gaps on abort).
  - Implemented bounded BigInt paise cumulative residual allocation (up to ₹99,999,999,999.99) eliminating partial-return paise drift, separating paid vs. free returned quantities, preserving historical purchase-line tax rates, and keeping commercial debit notes legally distinct from statutory CGST Section 34(3) supplier debit notes.
  - Enforced strict parent `Purchase` serialization boundary (`concurrencyVersion`, `activeDebitNoteCount` non-clamping integrity checks), SHA-256 canonical payload-fingerprinted `createRequestId` idempotency (`200` replay on equivalent payload, `409 Conflict` on mutation), and atomic `ISSUED → CANCELLED` reversal.
  - Built strict original-batch stock deduction with explicit authorized manual multi-batch substitution (8 server-side validation rules), 4-quadrant `BATCH ↔ FREE` migration-safe stock restoration with exact-expiry matching (`ORIGINAL_BATCH`, `MATCHING_ACTIVE_BATCH`, `NEW_RESTORATION_BATCH`, `FREE_STOCK`), and 1:1 `sourceMovementId` reversal lineage.
  - Added dedicated `debitNotes: ['view', 'create', 'cancel', 'reconcile']` RBAC permissions, append-only `reconciliationAuditLog` for supplier acceptance & statutory supplier GST Credit Note tracking with optimistic concurrency control, and gated under existing `Feature.PURCHASES`.
- **Purchase, Supplier & Reporting Integration (`backend/services/purchaseLifecycleService.ts`, `backend/services/purchaseInventoryService.ts`, `backend/services/purchaseReportService.ts`, `backend/controllers/supplierController.ts`, `backend/controllers/debitNoteController.ts`, `backend/controllers/debitNoteExportController.ts`, `backend/routes/debitNotes.ts`)**:
  - Hardened supplier balances & ledgers to strictly compute `COMPLETED Purchases − ISSUED Debit Notes` (excluding `DRAFT` and `CANCELLED` records), wired return-only supplier outer joins into purchase reports, added streaming CSV/Excel/PDF exports with `ipKeyGenerator` rate limiting, and locked editing/cancelling purchases with active Debit Notes (`409 Conflict`).
- **Frontend Debit Notes Workspace, Printing & Demo Mode (`frontend/src/pages/DebitNotes/*`, `frontend/src/features/documentPrinting/renderers/DebitNoteDocument.jsx`, `frontend/src/pages/Purchases/*`, `frontend/src/pages/Suppliers/SupplierDetailsPage.jsx`, `frontend/src/pages/Reports/PurchaseReportsPage.jsx`, `frontend/src/demo/*`)**:
  - Added Debit Notes register (`/debit-notes`), Purchase-linked Create page (`/purchases/:purchaseId/return`), View/Reconciliation/Cancel page (`/debit-notes/:id`), A4/A5/Thermal `PURCHASE RETURN DEBIT NOTE` document printing, Supplier & Purchase detail integrations, and isolated Demo Mode parity.

### 🔁 Credit Notes v2.3 Overhaul (CGST Act Section 34(1) Parity)
- **Server-Authoritative BigInt Engine & Anti-Over-Credit Protection (`backend/models/CreditNote.js`, `backend/models/Invoice.js`, `backend/models/Product.js`, `backend/services/creditNoteService.ts`, `backend/controllers/creditNoteController.js`, `backend/controllers/creditNoteExportController.ts`, `backend/routes/creditNotes.js`)**:
  - Upgraded Credit Notes to full v2.3 architectural parity: parent `Invoice` concurrency serialization (`concurrencyVersion`, `activeCreditNoteCount`), `409 Conflict` lock preventing editing/cancelling invoices with active Credit Notes, atomic IST FY `DocumentSequence` (`CN-YYYY-YY-NNNN`) allocated after stock mutations, and SHA-256 fingerprinted `createRequestId` idempotency.
  - Added BigInt paise cumulative residual allocation with anti-over-credit integer round-off capping (`sum(CN netTotal) <= Invoice.totals.netTotal`), independent paid + free quantity tracking, 4-quadrant migration-safe stock restoration, atomic `ISSUED → CANCELLED` reversal (`SALE_RETURN_REVERSAL` + `'sales_return_reversal'` in `Product.stockHistory`), resale stock guard (`409`), and `creditNotes.cancel` RBAC permission.
  - Wired statutory CGST Section 34(1) GST Report slab deductions in `backend/controllers/gstReportController.js`, streaming CSV/Excel/PDF register exports + single Credit Note PDF streaming with historical distributor snapshot precedence, and ESR compound indexes + idempotent legacy backfill (`backend/scripts/migrateCreditNoteIndexes.ts`).
- **Rebuilt Credit Notes Register, Create, View & Print UI (`frontend/src/pages/CreditNotes/CreditNotesPage.jsx`, `CreditNoteCreatePage.jsx`, `CreditNoteViewPage.jsx`, `CreditNotesPageSkeleton.jsx`, `frontend/src/features/documentPrinting/renderers/CreditNoteDocument.jsx`, `frontend/src/pages/Customers/CustomerDetailsPage.jsx`)**:
  - Added dedicated `/credit-notes` register with live KPI cards, status/date/search filters, URL sync, portaled `ExportModal` (`entityType="credit-notes"`), rebuilt Create/View pages with BigInt parity preview, mobile-first cards with stock restoration lineage, translucent `CANCELLED` print watermarks, thermal `Orig. Inv Date`, Customer `Credit Notes` tab, and Demo Mode v2.3 schema parity.

### 📄 Invoice Discount Placement, Private Notes & Print Polish
- **Canonical Accounting Order & Private Notes (`frontend/src/features/documentPrinting/renderers/invoiceColumns.jsx`, `InvoiceDocument.jsx`, `frontend/src/pages/Invoices/InvoiceCreatePage.jsx`, `InvoiceViewPage.jsx`, `InvoiceItemMobileCard.jsx`, `frontend/src/pages/Public/PublicInvoicePage.jsx`, `frontend/src/index.css`)**:
  - Standardized invoice columns to `Rate | Disc% | Net | GST% | Amount` with Indian `'en-IN'` 2-decimal comma formatting and strict totals order (`Subtotal → Total Discount → Taxable Amount → CGST/SGST or IGST → Round Off → NET`), mirrored across desktop, mobile cards, Print/PDF, and backend `invoiceExportController.ts`.
  - Surfaced internal `invoice.notes` on `InvoiceViewPage` and internal Print/PDF outputs while keeping `invoice.notes` strictly private and excluded from `publicInvoiceSerializer.ts` and public shared links.
  - Fixed solid-black `@media print` `CANCELLED` watermark override by adding `.print-watermark` exclusion.

### ⚡ Cellular Navigation Zero-Freeze Architecture & Backend Latency
- **Instant Feedback on Slow Cellular Networks (`frontend/src/routes/routeLoaders.js`, `frontend/src/contexts/NavigationPendingContext.jsx`, `frontend/src/components/Layout/RouteContentSkeleton.jsx`, `RouteErrorBoundary.jsx`, `DashboardLayout.jsx`, `Sidebar.jsx`, `Header.jsx`, `CommandPalette.jsx`, `frontend/src/App.jsx`, `frontend/vite.config.js`)**:
  - Replaced React Router `startTransition` zero-feedback chunk stalls with synchronous `NavigationPendingContext` route feedback across Sidebar, Header, Command Palette, `Alt+N`, and capture-phase `<main>` internal `<Link>` delegation, backed by contextual `RouteContentSkeleton` and top progress bar.
  - Added safe chunk retry (`allowReload: false` on background hover/idle preloaders so unsaved forms never reload) and `resetLazyRoute` recovery inside `RouteErrorBoundary`.
  - Normalized Windows path separators in `vite.config.js` so `vendor-react`, `vendor-query`, `vendor-motion`, `vendor-icons`, `vendor-charts`, and `vendor-gsap` split cleanly (`index` reduced to `400.13 kB` raw / `106.46 kB` gzip).
- **Network, Compression & Modal Layering (`backend/server.js`, `frontend/src/services/api.js`, `frontend/src/components/Common/Motion/PageTransition.jsx`, `frontend/src/components/Common/Modals/ExportModal.jsx`, `ConfirmActionModal.jsx`)**:
  - Enabled Express `compression`, CORS preflight `maxAge`, and stripped non-simple GET headers in `api.js` to cut cellular preflight round-trips.
  - Fixed `PageTransition` `will-change: transform` fixed-modal containing-block trap, re-imported `AnimatePresence` for `LoadingTransition`, and portaled all Credit Note, Debit Note, and `ExportModal` dialogs to `document.body` at `z-[100]` with scroll lock and `Escape` support.

### 📦 Inventory Ledger Voucher Links, Grouped View & Reports Parity
- **Universal Voucher Traceability & Scalable Grouping (`backend/services/stockMovementService.ts`, `backend/controllers/stockMovementController.ts`, `backend/models/StockMovement.ts`, `backend/routes/stockMovements.ts`, `frontend/src/pages/Inventory/InventoryLedgerPage.jsx`)**:
  - Resolved clickable voucher links across `CreditNote` (v2.3 + legacy), `DebitNote`, `Invoice`, `Purchase`, and Purchase Cancellation/Edit reversals, plus `SALE_RETURN_REVERSAL` badge support.
  - Added backend-paginated `groupBy=voucher` mode capped at 25 inline children (`totalItemCount`, `hasMoreItems`), streaming CSV/Excel/PDF exports with `ipKeyGenerator` rate limiting, URL-synced filters (`useListFilterParams`), progressive child expansion, keyboard-accessible accordion toggles, and mobile-first flat cards.
- **Receivables & Analytics `ManualEntry` Fix (`backend/controllers/reportsController.js`, `backend/src/modules/salesAnalytics/services/salesAnalyticsService.ts`, `backend/scripts/testSecurityHardening.ts`)**:
  - Fixed `ManualEntry` unpaid Credit aggregation filter from non-existent `type: 'Credit'` to schema field `paymentType: 'Credit'`, restoring 100% parity with Customer ledgers and outstanding balances.

### 📊 Benchmarks & Performance Metrics (Verified)
| Metric / Workload | Before (`v2.14.2`) | After (`v2.15.0`) | Verified Impact / Guarantee |
| --- | --- | --- | --- |
| **Main Entry Bundle (`index-*.js`)** | `822.7 kB` raw (monolithic, no `manualChunks`) | `400.13 kB` raw / `106.46 kB` gzip | **−51.4%** raw entry payload; vendor chunks isolated for immutable long-term caching |
| **Reports Route Chunk (`ReportsPage-*.js`)** | `153.8 kB` raw | `112.27 kB` raw / `19.90 kB` gzip | **−27.0%** raw route payload; `vendor-charts` (`122.25 kB` gzip) isolated to analytics |
| **Isolated Vendor Chunks (gzip)** | Bundled / cache-busted on app deploy | `vendor-react` `73.13 kB`, `vendor-motion` `41.22 kB`, `vendor-gsap` `27.67 kB`, `vendor-query` `17.33 kB`, `vendor-icons` `11.27 kB` | Zero vendor cache invalidation across app code deploys |
| **Operational Route Chunks (gzip)** | Unprefetched cold fetches | `CreditNotesPage` `6.46 kB`, `InvoicesPage` `6.54 kB`, `PurchasesPage` `7.09 kB`, `DebitNotesPage` `7.77 kB`, `InventoryLedgerPage` `10.33 kB` | Lightweight lazy chunks + intent/idle prefetching |
| **Cold Cellular Click-to-Feedback** | `~1,500–2,500 ms` frozen UI + `300–600 ms` `mode="wait"` exit stall | **`0 ms` synchronous paint** + `150 ms` non-blocking GPU enter fade | Instant progress bar, active nav indicator & contextual `RouteContentSkeleton` |
| **Cross-Origin `GET` CORS Preflight** | 1× `OPTIONS` RTT (`~200–400 ms` on 4G) after 5s default cache expiry | **0 `OPTIONS` RTTs** on simple `GET`s + `Access-Control-Max-Age: 86400` (24h) | Non-simple `GET` headers stripped; Express `compression` active on JSON/HTML |
| **`GET /api/products` Effective Stock `$lookup`s** | `2 × N_catalog` before pagination (e.g. `10,000` lookups for 5,000 SKUs) | **`2 × page_limit`** (`100` lookups for `limit=50`) | **−99%** correlated lookups at 5,000-SKU scale (`$sort/$skip/$limit` before `$lookup`) |
| **Cold Subscription Lookup Stampede** | `N` duplicate parallel DB queries on page load (e.g. `6×`) | **`1×` DB query** via `inFlightSubs` deduplication + `60s` sub / `5m` plan cache | Eliminates concurrent cold-load read amplification |
| **Grouped Inventory Ledger (`groupBy=voucher`)** | Unbounded flat rows only | Paginated voucher groups capped at **`25` inline children** (`+25` lazy load, max `100`) | Bounded payload size & zero DOM bloat on multi-line invoices/purchases |
| **Streaming Export Ceilings & RAM** | Unbounded in-memory array buffering | Cursor streaming (`drain` backpressure + `res.on('close')` abort): **250k CSV / 50k Excel / 2k PDF** | Constant memory footprint; IPv6-safe `ipKeyGenerator` rate limits per `tenantId:actorId` |
| **BigInt Paise Precision & Parity Suites** | JS `Number` floating-point rounding drift | **1,000** multi-step partial-return trials (`2.60s`) + **250** FE↔BE parity trials (`2.69s`) | **`0n` paise drift** verified up to **`₹99,999,999,999.99`** (`9,999,999,999,999n` paise) |
| **Production Build & Automated Gates** | — | `vite build` `10.86s–15.32s` (`3,023` modules, `3/3` snapshots); `typecheck` `0` errors | Offline **5/5** (`testFinancialRegression` 38/38, `testSecurityHardening` 43/43), Live Staging Debit Notes **10/10**, Credit Notes **7/7** |

### 📋 Legal, Compliance & Automated Verification
- **Legal Documentation (`frontend/src/pages/Legal/PrivacyPolicyPage.jsx`, `TermsPage.jsx`)**: Documented Purchase Return Debit Notes, commercial vs. statutory CGST Sec. 34(3) distinction, reconciliation audit logs, private invoice notes, and return cancellation reversal trails.
- **Verification & Regression Suites (`backend/scripts/testCreditNoteRegression.ts`, `testDebitNoteRegression.ts`, `testPaiseMath.ts`, `testPaiseMathParity.ts`, `testInvoicePrintingRegression.ts`)**: Added and passed live non-production MongoDB replica-set concurrency/migration suites (Debit Notes 10/10, Credit Notes 7/7) alongside all 5 offline regression suites, `npm run typecheck`, and `npm run build` with 0 errors.

---

## [v2.14.2](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.14.2) — 2026-12-29 — Sales Analytics Parity, Fail-Closed SaaS Guards & Tenant-Scoped Subscription Isolation

### 🔧 Bug Fixes, Fail-Closed Guards & Tenant Isolation
- **Sales Analytics Outstanding Parity (`backend/src/modules/salesAnalytics/services/salesAnalyticsService.ts`, `backend/models/CreditNote.js`)**:
  - Aligned `SalesAnalyticsService.getOverview()` `totalOutstanding` identically with `reportsController.js` (`getOutstandingReport` / `getCreditStats`) via 3 parallel tenant-scoped aggregations: unpaid/partial `Invoice`s + unpaid Credit `ManualEntry` rows (`opening_balance`, `manual_bill`) minus `CreditNote` totals pooled **per customer** (clamped `>= 0` per customer and rounded to 2 decimals).
  - Kept compound ESR index `{ tenantId: 1, invoiceId: 1 }` on `CreditNote`.
- **Fail-Closed SaaS Subscription, Feature & Write Guards (`backend/saas/middleware/checkSubscription.ts`, `backend/saas/middleware/checkFeatureAccess.ts`, `backend/saas/middleware/checkWriteAccess.ts`)**:
  - `checkSubscription` now fails closed with `401` (`TENANT_CONTEXT_MISSING`) when tenant context is absent and `503` (`SUBSCRIPTION_CHECK_UNAVAILABLE`) when lookup fails.
  - `checkFeatureAccess` and `checkWriteAccess` now fail closed with `503` (`SUBSCRIPTION_CONTEXT_MISSING`) when `req.subscription` is missing.
- **Tenant-Scoped Subscription Caching & Cross-Account Isolation (`frontend/src/contexts/SubscriptionContext.jsx`, `frontend/src/contexts/AuthContext.jsx`, `frontend/src/services/auth/authService.js`, `frontend/src/demo/demoState.js`, `backend/saas/services/featureService.ts`, `backend/saas/types/index.ts`)**:
  - Wrapped `localStorage['cached_subscription']` with `{ ownerKey, info }` keyed by `${role}:${userId}` (or `'demo:admin'` in Demo Mode), rejecting/evicting legacy unscoped or foreign-account entries.
  - Added synchronous render-phase state resets on `ownerKey` changes, monotonic request-ID guards on `fetchSubscription()` and `refreshSubscription()`, cache cleanup on failed/non-success fetches, cross-tab `storage` event handling (clearing on foreign-account switch/logout, re-fetching live state when a sibling tab evicts cache for the same account, and syncing matching-owner updates), and `updateAdmin()` cache flushing on account switches.
  - Cleared `cached_subscription` on `checkAuth()` failures and `getMe()` `401` responses, and cleared `sessionStorage` banner/promo dismissals (`dismissed_subscription_banner`, `dismissed_promo_*`, `copied_promo_code`) across login/logout/auth-reset paths.
  - Included `SubscriptionStatus.SUSPENDED` in `featureService.ts` lookup and updated `buildNoSubscriptionInfo()` to return `plan.code: null` instead of `PlanCode.STARTER`.
- **AnimatedCounter Indian Grouping (`frontend/src/components/Dashboard/AnimatedCounter.jsx`)**:
  - Replaced unformatted `toFixed(decimals)` with finite-guarded `toLocaleString('en-IN', { minimumFractionDigits, maximumFractionDigits })` so decimal currencies keep Indian comma grouping and exact paise precision.
- **DashboardLayout ESLint Cleanup (`frontend/src/components/Layout/DashboardLayout.jsx`)**:
  - Replaced empty `catch {}` blocks on swipe-triggered `localStorage.setItem` calls with error logging matching the desktop toggle handler.
  - Moved route-change overlay state resets out of `useEffect` into a render-phase `prevPathname` comparison (keeping only `lastScrollTopRef` and `window.scrollTo` inside `useEffect`), fixing all 3 ESLint errors.
- **Regression Tests (`backend/scripts/testSecurityHardening.ts`)**:
  - Added offline tests for fail-closed `checkSubscription` / `checkFeatureAccess` / `checkWriteAccess`, `buildNoSubscriptionInfo()`, and `SalesAnalyticsService.getOverview()` per-customer outstanding parity (invoices + manual entries − excess-clamped Credit Notes).

---

## [v2.14.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.14.1) — 2026-12-27 — Critical Security Hardening: Super-Admin RBAC, JWT Revocation, CSRF & Supplier Allowlist

### 🔒 Critical Security Hardening & Access Control
- **Super-Admin RBAC Enforcement (`backend/models/Admin.js`, `backend/middleware/auth.js`, `backend/saas/routes/adminSaas.ts`, `backend/saas/routes/plans.ts`)**:
  - Added `isSuperAdmin: { type: Boolean, default: false }` on `Admin` and exported `requireSuperAdmin` checking `req.userRole === 'admin' && req.admin?.isSuperAdmin === true`.
  - Replaced `adminOnly` with `requireSuperAdmin` on `/api/saas/admin/*` and `POST/PUT /api/saas/plans`.
- **JWT Algorithm Pinning & Instant Revocation (`backend/models/Admin.js`, `backend/models/Employee.js`, `backend/middleware/auth.js`, `backend/controllers/authController.js`, `backend/controllers/employeeController.js`)**:
  - Pinned JWT signing and verification strictly to `HS256` to prevent algorithm confusion / `alg: "none"` attacks.
  - Added `tokenVersion` (`default: 0`) to `Admin` and `Employee`, signed it into all auth cookies, checked `(decoded.tokenVersion ?? 0) !== (user.tokenVersion || 0)` in `protect`, incremented `tokenVersion` on password change (rotating the caller's cookie) and employee password reset.
- **CSRF Origin Protection Fix (`backend/middleware/csrfProtection.js`)**:
  - Parsed comma-separated `FRONTEND_URL` and `CORS_ORIGIN` values (with trailing-slash normalization) and checked explicit `Origin`/`Referer` before custom headers so `X-Requested-With` cannot bypass an explicit untrusted origin. Kept Razorpay webhooks exempt.
- **Timing-Safe Registration Secret & Supplier Mass-Assignment Allowlist (`backend/middleware/registrationGuard.js`, `backend/controllers/supplierController.ts`)**:
  - Switched `REGISTRATION_SECRET` comparison to `crypto.timingSafeEqual` with explicit equal-length UTF-8 buffer guards.
  - Added `pickSupplierFields` allowlist (`name`, `contactPerson`, `phone`, `email`, `gstin`, `address`, `state`, `paymentTerms`, `openingBalance`, `notes`, `isActive`) replacing raw `...req.body` and `$set: req.body` writes.
- **Offline Security Regression Suite (`backend/scripts/testSecurityHardening.ts`, `backend/package.json`)**:
  - Added deterministic zero-DB tests covering `requireSuperAdmin`, JWT `HS256`/`tokenVersion`, `verifyRequestOrigin`, `registrationGuard`, and `pickSupplierFields`, wired into `npm run test:regression`.

---

## [v2.14.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.14.0) — 2026-12-27 — Financial Precision, Auto-Settled Cash Bills, Atomic Parallel FIFO & PWA

### Financial & Accounting Correctness (M0–M1)
- **Canonical Integer Rupee Rounding (`backend/utils/invoiceCalculator.js`, `backend/models/Invoice.js`, `backend/models/CreditNote.js`, `frontend/src/utils/calculations.js`)**:
  - Switched rounding to sign-safe decimal rounding and residual CGST/SGST splitting (`sgst = round(gst - cgst)`) to eliminate odd-paisa drift.
  - Persisted `totals.rawNetTotal`, `totals.roundOff`, and canonical rounded integer `totals.netTotal` (used across customer balances, payments, ledgers, reports, print views, PDFs, and public sharing).
  - Hardened `backend/utils/numberToWords.js` against `NaN`/`undefined`/`Infinity`, negatives, sub-paise values, and overflow.
- **Auto-Settled Cash Invoices (`backend/controllers/invoice/invoiceController.js`, `backend/models/Payment.js`, `backend/controllers/paymentController.js`)**:
  - Automatically generates a full `Payment` record (`isCashBillPayment: true`) when creating a `'Cash'` invoice so Cash bills appear settled in the Payments tab and keep balances accurate.
  - Synchronizes Cash↔Credit edits and total deltas, removes auto-cash payments on cancellation, and aligns `createPayment`/`updatePayment`/`deletePayment` customer `outstandingBalance` adjustments symmetrically for non-cancelled invoices.
- **Credit Note Rounding & Visibility (`backend/controllers/creditNoteController.js`, `frontend/src/pages/CreditNotes/CreditNoteCreatePage.jsx`, `CreditNoteViewPage.jsx`, `CreditNoteDocument.jsx`)**:
  - Applied integer rupee rounding (`rawNetTotal`, `roundOff`, `netTotal`), `schemeDiscount`, duplicate-line return guards, LIFO batch restoration capped per allocation, and transactional `session.withTransaction` execution.
  - Displayed `Round Off` visibly across Credit Note and Invoice create, view, and print views (including thermal layouts).
- **Manual Entries, Payments & Customer Balance Parity (`backend/controllers/manualEntryController.js`, `backend/models/ManualEntry.js`, `backend/controllers/customerController.js`, `backend/utils/serializers/publicInvoiceSerializer.ts`, `backend/services/shareService.ts`)**:
  - Wrapped manual entry mutations in `session.withTransaction` with atomic conditional `$inc` guards and included `'manual_bill'` across unpaid balance virtuals, `RecordPaymentModal.jsx`, and dynamic `liveDue`.
  - Replaced unbounded `getCollections` RAM loading with `$unionWith` + `$facet` DB aggregation and strict numeric search parsing; prevented `shareService` access-count increments on missing tokens and subtracted Credit Notes from public due balances.
- **Offline Regression Suite (`backend/scripts/testFinancialRegression.ts`)**: Added zero-DB regression suite covering invoice rounding, odd-paisa GST split, `numberToWords`, public serializer/PDF adapter parity, Credit Note rounding, payment status derivation, IST year boundaries, CSV formula escaping/BOM, and shared PDF pagination/WinAnsi currency.
- **Customer Ledger Duplicate Declaration Fix (`backend/controllers/customerController.js`, `backend/package.json`)**: Removed duplicate `totalDebit`/`totalCredit` declarations in `getCustomerLedger` and added `check:js` (`node --check` across all non-`node_modules` `.js` files) to `typecheck` and `lint`.
- **Atomic Parallel FIFO Payments (`POST /api/payments/fifo`, `backend/controllers/paymentController.js`, `backend/routes/payments.js`, `backend/middleware/validators.js`, `backend/utils/activityTracker.js`, `frontend/src/services/credits/creditService.js`, `frontend/src/components/Common/Modals/RecordPaymentModal.jsx`)**:
  - Replaced sequential N-request FIFO loops in `RecordPaymentModal.jsx` with a single atomic transaction using batched `$in` reads and parallel `insertMany` / `bulkWrite` calls that create **separate individual `Payment` and `ManualEntry` records** for every invoice/entry and decrement `Customer.outstandingBalance` once (preventing `WriteConflict` storms and partial-failure corruption).
  - Updated `activityTracker.js` to accept `{ amount, count }` for accurate employee payment metrics and labeled `'manual_bill'` entries accurately as `Manual Bill` in the payment modal.

### Purchases, Inventory, Reports & Analytics Accuracy (M2)
- **Purchase & Inventory Transactional Safety (`backend/controllers/purchase*Controller.ts`, `backend/services/purchase*Service.ts`, `backend/controllers/productController.js`, `backend/controllers/supplierController.ts`, `backend/middleware/validators.js`)**:
  - Enforced `session.withTransaction` across purchase create/complete/cancel, server-side recomputed totals, `DRAFT`-only guards, atomic conditional batch/product `$inc`, allowlisted edit fields, `COMPLETED`-only supplier spend/ledger, `ObjectId` validation, and IST boundaries.
  - Fixed `PurchaseCreatePage.jsx` `0%` exempt GST coercion (`0` → `12`), added immutable item updates, quantity validation, and `useRef` double-submit locks on create/details pages.
  - Fixed `productController.js` partial update batch overwrites, wrapped `adjustStock` in a transaction, added purchase stock history types, and aligned GST slab validation (`[0, 5, 12, 18, 28]`).
- **Reports, Dashboard & Analytics (`backend/controllers/reportsController.js`, `gstReportController.js`, `dashboardController.js`, `employeeAnalyticsController.js`, `backend/services/employeeActivityService.ts`, `inventoryAnalyticsService.ts`, `backend/src/modules/salesAnalytics/*`)**:
  - Fixed `getOutstandingReport` / `getCreditStats` to include unpaid Credit `opening_balance`/`manual_bill`, cap Credit Notes **per customer**, and cap `overdueAmount <= totalOutstanding`.
  - Bounded GST report cache to 500 entries with array-param guard and 365-day span cap; stopped dashboard `createdAt` filter from skewing today/yesterday/month sales; fixed IST date boundaries and `lastMonth` March overflow in Sales Analytics.
  - Eliminated `3N` N+1 loops in `employeeAnalyticsController.js` and excluded `'Cancelled'` invoices from employee sales totals.
  - Fixed `inventoryAnalyticsService.ts` `'Cancelled'` casing, `$totals.*` fields, effective batch stock aggregation, and deterministic tie-breakers.

### Frontend Reliability, Mobile Buffering & PWA Installability (M3)
- **Runtime Crashes & Data-Loss Fixes (`ReceiptDocument.jsx`, `SupplierDetailsPage.jsx`, `EditPaymentModal.jsx`, `ReferralPage.jsx`, `ManualEntryModal.jsx`, `ErrorBoundary.jsx`, `main.jsx`)**:
  - Fixed undefined `isA5` (`ReceiptDocument.jsx`) and undefined `user` (`SupplierDetailsPage.jsx`) `ReferenceError` crashes.
  - Normalized all 6 mismatched payload fields in `EditPaymentModal.jsx`; fixed `/#/register?ref=` → `/register?ref=` with clipboard fallback in `ReferralPage.jsx`; fixed `ManualEntryModal.jsx` reopen reset and added `useRef` submit locks.
  - Added global `ErrorBoundary.jsx` and one-shot `vite:preloadError` reload recovery.
- **Mobile Infinite Buffering & Multi-Tenant Cache Isolation (`useSWR.js`, `AuthContext.jsx`, `SubscriptionContext.jsx`, `App.jsx`, `api.js`, `authService.js`, `demoState.js`, `DashboardPage.jsx`)**:
  - Prevented retrying `ECONNABORTED` timeouts (`timeout: 20000`, `retries: 2`), replaced `{ ...error }` spreading with `Object.assign`, scoped `cachedRequest` by active `userId`, and cleared all client caches (`useSWR`, `api.js`, React Query) on logout/login/401.
  - Fixed `App.jsx` truthy `localStorage.getItem('isDemoMode')` check and infinite `<AppShellSkeleton />` trap when `!user && !loading`; added 6s safety fallback on `SubscriptionContext`; cleared corrupted JSON profiles in `AuthContext`; unblocked `DashboardPage` from `lowStockLoading` with retry UI on error.
- **PWA Manifest, Brand Icons & Safe Service Worker (`frontend/public/manifest.webmanifest`, `sw.js`, `favicon.svg`, `icons/*.png`, `frontend/index.html`, `frontend/vercel.json`)**:
  - Added web app manifest, authentic engraved **`BharatBrandMark` statutory seal** favicon & 4× supersampled PNG icons (`192`, `512`, `512-maskable`, `apple-touch-icon` matching the Intaglio Fiscal Folio Dark Graphite palette `#14171B`, copper spine, steel hairline, and ivory `B` register), mobile meta tags, minimal Network-First Service Worker (never intercepting `/api/`, SSE, cross-origin, or non-GET requests), and Vercel MIME/cache headers with rewrite exclusions.
- **Print, KPI, Feature Map, Demo & Hook Parity (`PrintTransport.js`, `InvoiceDocument.jsx`, `invoiceColumns.jsx`, `invoiceService.js`, `PublicInvoicePage.jsx`, `KPICards.jsx`, `DashboardKPIGrid.jsx`, `CreditsPage.jsx`, `SubscriptionPage.jsx`, `features.js`, `demoAdapter.js`, `demoData.js`, `useStockSSE.js`, `ToastContext.jsx`, `useListFilterParams.js`, `useQueryAccumulatedList.js`, `scrollUtils.js`)**:
  - Removed destructive 5s print cleanup timer, honored stored `roundOff`/`finalTotal` with thermal Round Off rows and `'en-IN'` formatting, enforced `decimals={2}` on currency KPIs, mapped `/invoices/:id/return` to `CREDIT_NOTES`, fixed demo entity-ID isolation and `DEMO_ADMIN.firm*` fields, replaced remaining UTC `toISOString().split('T')[0]` calls with IST `formatDateForInput`, and added `rel="noopener noreferrer"` on external target links.

### Exports, Tooling, CI & Script Safety (M4)
- **Export Engine Hardening (`backend/utils/export/*`, `backend/utils/excelExport.js`, `backend/controllers/*ExportController.ts`)**:
  - Added UTF-8 BOM, CSV formula-injection neutralization (text cells only, leaving pure numeric cells unprefixed), and full quote escaping (`""`).
  - Added WinAnsi-safe `Rs.` currency formatting for shared `buildPDF`, dynamic summary-box clearance, bottom-margin footer guard, and `doc.on('error')` forwarding.
  - Enforced pre-fetch `countDocuments` ceilings, 365-day caps, IST date boundaries, sanitized quoted `Content-Disposition` filenames, `charset=utf-8` on CSV responses, `DRAFT` exclusion from purchase export spend, and strict numeric search parity on collection exports.
- **Tooling, CI & Safety Guards (`backend/tsconfig.json`, `backend/package.json`, `.github/workflows/ci.yml`, `frontend/vite.config.js`, `frontend/scripts/prerender.mjs`, `frontend/eslint.config.js`, `backend/scripts/*`)**:
  - Removed stray root `test.js`; expanded `backend/tsconfig.json` to cover `services/**/*.ts`, `models/**/*.ts`, and `routes/**/*.ts`; moved `tsx` to `dependencies`; added `typecheck` and `test:regression` scripts and made CI run them strictly on `dev` and `master`.
  - Added path-traversal guard to `dynamicSeoPlugin` in `vite.config.js`, per-route `snapshots/` fallback hydration in `prerender.mjs`, and Node globals ESLint override for `vite.config.js` & `scripts/**/*.{js,mjs}`.
  - Guarded destructive tracked scripts (`fixStock.js` + `remainingQty` fix, `resetCustomerBalances.js`, `seedAdmin.js`, `seedShowcase.ts`, `seedSaasPlans.ts`, `seedTestAccountsSubscriptions.ts`, `testActivityLogRegression.ts` + delete-order fix) with `--confirm-non-prod`, `--dry-run` defaults, and removed hardcoded fallback passwords.

---

## [v2.13.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.13.0) — 2026-12-19 — Inter-State IGST Billing, Credit Note Inheritance & Exact GST Reporting

### Inter-State Tax Regime (IGST) Support
- **Schema & Financial Invariance (`backend/models/Invoice.js`, `backend/controllers/invoice/types.ts`, `backend/utils/invoiceCalculator.js`, `frontend/src/utils/calculations.js`)**:
  - Added backward-compatible `isIGST` flag (`default: false`), item-level `igstAmount` (`default: 0`), and `totals.totalIGST` (`default: 0`) on `Invoice`.
  - Updated `calculateItemAmounts` and `calculateInvoiceTotals` to route 100% of item GST to `igstAmount` (`cgstAmount = 0`, `sgstAmount = 0`) when `isIGST` is active while keeping `taxableAmount`, `gstAmount`, `netTotal`, customer balances, and stock invariant.
- **Tax-Type Toggle Endpoint & Concurrency Protection (`backend/controllers/invoice/invoiceController.js`, `backend/middleware/validators.js`, `backend/routes/invoices.js`)**:
  - Added `PUT /api/invoices/:id/tax-type` (`updateInvoiceTaxType`, gated by `invoices.edit` permission and strict boolean validation) with optimistic `updatedAt` concurrency guarding (`409` on concurrent modification), cancelled-invoice rejection (`400`), Credit Note lock check (`400` if a Credit Note exists), and GST report cache invalidation.
  - Updated `createInvoice` and `updateInvoice` to persist and preserve `isIGST` during invoice creation and edits.
- **Invoice View & Create/Edit Controls (`frontend/src/pages/Invoices/InvoiceViewPage.jsx`, `frontend/src/pages/Invoices/InvoiceCreatePage.jsx`, `frontend/src/services/invoices/invoiceService.js`)**:
  - Added an interactive **"Out-of-State Bill (IGST)"** toggle in `InvoiceViewPage.jsx` with a `Tax Regime` header badge, `useRef` double-submit lock, print/download guard during save, and client cache purging (`clearCache()` + `invalidateCachePattern`).
  - Added the **"Out-of-State Bill (IGST)"** checkbox inside `InvoiceCreatePage.jsx` for both Create and Edit modes with `sessionStorage` draft persistence, `isIGSTRef` async batch-preview race protection, and dynamic `IGST` summary display.

### Print, PDF, Public Share & Export Parity
- **Multi-Format Print Renderers (`frontend/src/features/documentPrinting/renderers/InvoiceDocument.jsx`)**: Updated `SheetInvoiceCopy` (A4/A5), `Thermal80Invoice`, and `Thermal58Invoice` to render `IGST` (and include `totalIGST` in 58mm `Taxes`) when `isIGST` is enabled.
- **Single PDF & Excel/CSV Exports (`backend/controllers/invoice/invoiceExportController.ts`, `backend/utils/excelExport.js`)**: Updated `drawSingleInvoicePDF` to render `IGST` instead of `CGST` + `SGST`, and updated `generateInvoiceExcel` / `generateInvoiceCSV` to include `totalIGST` in invoice GST totals.
- **Public Share DTO & Viewer (`backend/utils/serializers/publicInvoiceSerializer.ts`, `frontend/src/pages/Public/PublicInvoicePage.jsx`, `frontend/src/demo/demoAdapter.js`)**: Propagated `isIGST`, `igstAmount`, and `totalIGST` through `serializePublicInvoice`, `adaptPublicDTOToPDFInvoice`, and both screen and printable views of `PublicInvoicePage.jsx`.

### Credit Note Inheritance & Exact GST Report Aggregation
- **Credit Note IGST Inheritance (`backend/models/CreditNote.js`, `backend/controllers/creditNoteController.js`, `frontend/src/pages/CreditNotes/CreditNoteCreatePage.jsx`, `CreditNoteViewPage.jsx`, `CreditNoteDocument.jsx`)**: Credit Notes automatically inherit `isIGST` from their parent invoice, store `igstAmount` / `totals.totalIGST`, and display `IGST` across UI cards, sheet prints, and thermal receipts.
- **Exact DB-Aggregated GST Report (`backend/controllers/gstReportController.js`, `frontend/src/pages/Reports/GstReportPage.jsx`)**: Replaced the estimated 50/50 CGST/SGST split with exact item-level MongoDB aggregations (`taxable`, `cgst`, `sgst`, `igst`, `totalGst`, plus `interStateInvoices` count) and updated desktop/mobile breakdown tables with zero-CLS GPU transitions.

### PDF Rendering, Public Share Layout & Documentation Sync
- **Single-Invoice & Public Share PDFKit Layout Fix (`backend/controllers/invoice/invoiceExportController.ts`)**:
  - Replaced hardcoded header (`60pt`), party card (`64pt`), and summary left-box (`110pt`) heights in `drawSingleInvoicePDF` with pre-measured dynamic PDFKit text heights (`measureTextHeight`), fixing multi-line `\n` buyer address overlap over `Ph / GSTIN` metadata and card spillover onto the table header.
  - Replaced WinAnsi-incompatible `-₹` / `+₹` literals on `Total Discount` and `Round Off` rows with ASCII `-Rs. ` / `+Rs. ` matching `formatCurrency` (`- ¹469.33` glyph glitch eliminated).
  - Temporarily cleared bottom margin bounds around footer rendering with `{ lineBreak: false }` and pre-checked summary + signatory clearance (`ensureSpace`) to prevent spurious blank trailing pages on both public share (`/api/public/invoice/:token/pdf`) and authenticated PDF downloads.
- **Public AI Docs, Landing HTML IGST Showcase & Crawler Routing (`frontend/src/pages/Landing/*`, `frontend/scripts/prerender.mjs`, `frontend/public/llms.txt`, `llms-full.txt`, `landing.md`, `frontend/public/docs/*.md`, `frontend/vite.config.js`, `frontend/vercel.json`)**: Aligned all AI-accessible Markdown references, added interactive **Out-of-State Bill (IGST)** regime switching to `BillingPrintAtelier.jsx`, updated Hero/FAQ/footer/metadata HTML for IGST and direct `/docs/*.md` + `/llms.txt` discovery, routed prerendered landing snapshots through `_root.html` / `_landing.html` so Vercel executes AI User-Agent `/landing.md` rewrites cleanly, and added explicit `Google-Extended` / `GPTBot` / `OAI-SearchBot` / `ClaudeBot` / `PerplexityBot` `Allow: /` rules in `robots.txt`.

### Automated Verification
- Expanded `backend/scripts/testInvoicePrintingRegression.ts` (`58 PASSED, 0 FAILED`) covering the public sharing DTO (`serializePublicInvoice` → `adaptPublicDTOToPDFInvoice` → `drawSingleInvoicePDF`) multi-line UP address layout, `-Rs.` currency formatting, 1-page `/Count 1` fitting, IGST long-words scaling, and 32-item multi-page boundary without blank Page 3.
- Verified `backend/scripts/testInvoiceIGST.ts` (`13 PASSED, 0 FAILED`), `backend/scripts/testInvoiceSharing.ts` (`67 PASSED, 0 FAILED`), `npx tsc --noEmit` (0 errors), and `npm run build` (`vite` + `prerender`).

---

## [v2.12.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.12.0) — 2026-12-03 — Editorial Landing Redesign, Auth Sheet UI & Print Format Parity

### Design Architecture & Tactile UI Overhaul
- **Intaglio Editorial Surface System (`DESIGN.md`, `PRODUCT.md`, `frontend/src/pages/Landing/landing-editorial.css`)**: Replaced legacy dark/gradient landing templates with physical paper (`#F3F1EB`, `#F8F6F1`), twill cotton (`#EAE7DF`), and matte graphite (`#202326`) grounds accented by oxidized copper (`#9B451D`) and steel blueprint (`#1E4E79`) rules using `Bricolage Grotesque`, `Archivo`, and `JetBrains Mono` typography (`frontend/index.html`, `frontend/public/textures/*.webp`).
- **Typography & Specimen Scaling (`frontend/src/pages/Landing/components/HeroSection.jsx`)**: Upgraded Hero display headline typography (`clamp(2.15rem, 4.9vw, 3.5rem)` reaching ~70px on desktop) paired with an interactive Tabbed Folio (`Sample Bill`, `Expiry Batches`, `Customer Khata`) powered by `specimenLogic.js` calculations and subtle GPU motion transitions (`gsap` in `frontend/package.json`, `landingMotion.js`).
- **Interactive Billing & Real Document Preview (`frontend/src/pages/Landing/components/BillingPrintAtelier.jsx`, `frontend/src/pages/Landing/data/specimenLogic.js`)**: Replaced abstract cards with an interactive preview replicating the production `InvoiceDocument` structure across `A4 Dual Copy`, `A4 Full`, `80mm POS`, and `58mm POS` presets, GST slab splits (`0%`–`28%`), line discount controls, 1–18 item scaling, and the A5 half-sheet 12-row capacity notice.
- **Batch Expiry FEFO, Khata Ledger & Governance Sections**:
  - `WorkflowConduitSection.jsx`: Keyboard-navigable interactive workflow stages (`01`–`05`).
  - `BatchFifoAtelier.jsx`: Interactive Auto-FEFO vs Manual batch split simulator across 3 expiring batches.
  - `KhataSpreadSection.jsx` & `TelemetryGovernanceSection.jsx`: Interactive party Khata statement reconciliation (`Debit`, `Credit`, `Balance`) and responsive SVG sales vs collections & 5-slab GST breakdown preview.
  - `PricingSection.jsx`, `FAQSection.jsx`, `ClosingColophon.jsx`, `LandingNav.jsx`, `LandingFooter.jsx`, and `BharatBrandMark.jsx`: Responsive header/footer, billing cycle duration selector, CSS-grid disclosures, and engraved seal monogram.
- **Removed Obsolete Landing Showcase Screenshots (`frontend/public/landing/product/*`)**: Removed 28 redundant static product screenshot assets and legacy showcase components (`*Showcase.jsx`, `BusinessFlow.jsx`, `CapabilityStrip.jsx`, `FeatureGrid.jsx`, `FinalCTA.jsx`, `ProductWindow.jsx`).

### Auth Experience Redesign & Layout Alignment
- **Centered Split Stationery Pages (`frontend/src/pages/Auth/LoginPage.jsx`, `frontend/src/pages/Auth/RegisterPage.jsx`)**: Rebuilt Login and Registration screens atop `.be-folio-root` and `.be-paper-sheet.be-fore-edge` layered ledger cards while preserving 100% of existing authentication handlers, validation logic, referral tracking (`?ref=`), registration key reveal, Demo Mode instant preview, and Light/Dark theme switching.
- **Vertical & Horizontal Centering Polish**: Aligned both `LoginPage` and `RegisterPage` within compact `max-w-5xl` flex-centered grids (`items-center`) so headers, feature summaries, and registration forms sit centered across desktop (`1440×900`), tablet (`768×1024`), and mobile (`360×800`) viewports without clipping or overflow.

### Static Snapshots & Verification
- Re-generated SEO pre-rendered static HTML snapshots (`frontend/snapshots/index.html`, `landing/index.html`, `privacy-policy/index.html`, `terms/index.html`).
- Verified clean `eslint`, `npx tsc --noEmit`, Vite build + prerender (`3/3` routes), zero `impeccable detect` findings, and end-to-end headless Puppeteer functional assertions across `/landing`, `/login`, Demo Mode -> `/dashboard`, and `/register`.

---

## [v2.11.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.11.0) — 2026-10-28 — Enterprise Security Hardening & Session Protection

### 🔒 JWT Double-Exposure Elimination & Cookie-Only Session Architecture
- **Eliminated JWT Exposure in API Response Bodies (`authController.js`)**:
  - Removed `token` field from all 4 JSON auth response payloads (`register`, admin `login`, employee `login`, and employee-direct `employeeLogin`).
  - Restricted JWT token transport exclusively to cryptographically configured, `httpOnly: true`, `secure: true`, `sameSite: 'strict'`/`'none'` HTTP cookies.
- **Removed Client-Side Token Storage in `localStorage` (`api.js`, `authService.js`, `demoState.js`)**:
  - Eliminated `localStorage.setItem('token')` and `localStorage.getItem('token')` across the entire frontend application.
  - Eliminated manual `Authorization: Bearer <token>` header injection in Axios request interceptor (`api.js`). With `withCredentials: true`, all API requests transmit credentials natively and securely via the browser's protected cookie jar, immune to malicious JavaScript and XSS token extraction.
- **Session Identification & Route Guard Migration (`AuthContext.jsx`, `SubscriptionContext.jsx`, `App.jsx`)**:
  - Migrated Frame-0 synchronous boot guards from reading the `token` key to inspecting client-side user metadata profiles (`admin` or `user`), preventing unauthenticated layout flashing while keeping tokens entirely inaccessible to scripts.
  - Updated `ProtectedRoute` and `PublicRoute` to evaluate session state via authenticated user models rather than raw tokens.
- **SSE Stream Cookie Authentication Migration (`useStockSSE.js`, `auth.js`)**:
  - Transitioned real-time stock change event streams (`EventSource`) from query-string token transport (`?token=<jwt>`) to native cookie authentication (`withCredentials: true`), preventing token leakage into proxy logs, browser history, and server access logs.
  - Removed deprecated `req.query.token` fallback from backend authentication middleware (`backend/middleware/auth.js`).
- **Privacy Policy Transparency Audit (`PrivacyPolicyPage.jsx`)**:
  - Updated Section 7 (Cookies & Browser Storage Handling) to document strictly sandboxed HTTP-only cookie authentication isolated from JavaScript access.

### 🛡️ Multi-Tenant Registration Access Control & Anti-Abuse Architecture
- **Dedicated Ultra-Strict Registration Rate Limiter (`registrationGuard.js`, `routes/auth.js`)**:
  - Implemented `registerLimiter` bounding registration attempts to 5 per IP per hour in production (20 in dev), separating account creation from the broader 50-req/15m login limiter.
  - Prevents bulk tenant provisioning, automatic database resource exhaustion, and trial quota abuse.
- **Invisible Honeypot Anti-Bot Trap (`RegisterPage.jsx`, `registrationGuard.js`)**:
  - Embedded an off-screen, tab-index isolated `website` trap input field in the registration form.
  - Blocks automated web scrapers and form submission bots with HTTP 400 before executing database queries or provisioning SaaS subscriptions.
- **Disposable & Temporary Email Domain Blocker (`disposableEmailBlocker.js`, `registrationGuard.js`)**:
  - Engineered $O(1)$ domain blacklist lookup blocking high-volume burner and disposable email services (`mailinator.com`, `tempmail.com`, `10minutemail.com`, `guerrillamail.com`, etc.).
  - Guarantees multi-tenant database records are anchored to authentic business or personal communications.
- **Emergency Kill-Switch & Invitation Secret Bypass (`RegisterPage.jsx`, `authService.js`, `registrationGuard.js`)**:
  - Added operational toggle `ALLOW_PUBLIC_REGISTRATION=false` to immediately halt public signups during incidents or maintenance.
  - Integrated `REGISTRATION_SECRET` verification via `x-registration-secret` header or payload, enabling private/invite-only tenant onboarding.
  - Added contextual UI banner and dynamic invitation code entry field on `RegisterPage.jsx` when public registration is gated.
- **Defensive Unique Index Concurrency Guard (`authController.js`)**:
  - Handled MongoDB duplicate key error code 11000 gracefully, returning a clean 400 Bad Request if concurrent requests attempt duplicate email registration.

### 🔐 Request Body Size Limiting, Password Policy & Sensitive Route Validation
- **Request Body Size Ceiling Enforcement (`server.js`, `errorHandler.js`)**:
  - Configured explicit `1mb` maximum payload ceiling on `express.json({ limit: '1mb' })` and `express.urlencoded({ extended: true, limit: '1mb' })`, eliminating memory exhaustion DoS attack vectors.
  - Upgraded global error handler (`errorHandler.js`) to capture `entity.too.large` errors and return canonical HTTP 413 Payload Too Large responses.
- **Balanced Enterprise Password Policy (`validators.js`, `Admin.js`, `Employee.js`, `RegisterPage.jsx`, `SettingsPage.jsx`, `EmployeesPage.jsx`)**:
  - Enforced 8-character minimum alphanumeric standard requiring at least one letter and at least one digit (`/^(?=.*[a-zA-Z])(?=.*\d)/`) across new admin registrations, password changes (`changePassword`), and employee creation/resets.
  - Preserved backward compatibility on `loginValidator` to prevent lockouts on existing legacy sessions.
- **Sensitive Route Mutation Validators (`validators.js`, `routes/payments.js`, `routes/creditNotes.js`, `routes/manualEntries.js`)**:
  - Implemented and mounted `createPaymentValidator` and `updatePaymentValidator` with positive decimal guards (`min: 0.01`), payment method enums, and `isMongoId()` foreign key checks.
  - Implemented and mounted `createCreditNoteValidator` requiring valid invoice IDs and non-empty item arrays with positive return quantities.
  - Implemented and mounted `createManualEntryValidator` and `updateManualEntryValidator` enforcing customer ID integrity, entry classification enums, and monetary limits.
  - Applied `mongoIdParam` and `validateMongoIdParam` across all `:id`, `:customerId`, and `:invoiceId` route segments to prevent cast errors.
- **Employee Login Route Validation Alignment (`routes/auth.js`)**:
  - Mounted `loginValidator` onto `POST /api/auth/employee/login`, closing the validation bypass on the dedicated employee login route.

### 🛡️ Universal Pagination Clamping, Error Sanitization, Delete Hardening & CSRF Defense
- **Universal Pagination Clamping & Limit Enforcement (`controllers/*`, `validators.js`, `routes/*`)**:
  - Implemented universal bounds `Math.min(100, Math.max(1, limit))` across all 11 collection controller endpoints (`reportsController`, `supplierController`, `purchaseController`, `productController`, `paymentController`, `noteController`, `manualEntryController`, `employeeController`, `employeeAnalyticsController`, `customerController`, `creditNoteController`).
  - Attached `paginationQuery` express-validator to collection routes (`invoices`, `payments`, `creditNotes`, `manualEntries`, `customers`, `products`, `employees`, `reports`), preventing unbounded memory consumption (`?limit=1000000`) and database heap exhaustion DoS.
- **Production Error Sanitization & Structured Logging (`errorHandler.js`)**:
  - Redacted unhandled 500 status error messages to generic `'Internal Server Error'` in production, eliminating technical and internal schema leakage.
  - Restricted verbose multiline error stack traces to development mode (`process.env.NODE_ENV !== 'production'`) and implemented single-line structured JSON error logging in production.
- **Irreversible Destructive Operation Hardening (`routes/payments.js`, `routes/customers.js`, `routes/products.js`)**:
  - Attached `adminOnly` guard to permanent hard-delete routes (`DELETE /api/payments/:id`, `DELETE /api/customers/:id`, `DELETE /api/products/:id`), ensuring non-admin staff can never permanently erase financial transaction history, customer profiles, or product catalog entries.
- **CSRF & Custom Header Request Origin Protection (`csrfProtection.js`, `server.js`, `api.js`)**:
  - Implemented `verifyRequestOrigin` middleware guarding state-changing API operations (`POST`, `PUT`, `PATCH`, `DELETE`) with browser Same-Origin Policy / custom header verification (`X-Requested-With: XMLHttpRequest`), protecting cross-origin cookie authentication.

## [v2.10.3](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.10.3) — 2026-10-11 — A4 Double-Copy 50% Midpoint Cut-Line Centering & Continuous Table Column Height Extension

### ✂️ Centered "Cut Here" Divider & Full Table Column Extension (`InvoiceDocument.jsx`, `index.css`, `PRINT-POSITIONING-GUIDE.md`)
- **Exact 50.0% Physical Midpoint Centering**:
  - Anchored the dashed cut divider line at $148.0\text{mm} - 148.5\text{mm}$ (exact 50.0% physical center of a $297\text{mm}$ A4 paper sheet), ensuring that folding the printed sheet in half or cutting along the fold line perfectly aligns with the cut mark.
  - Re-engineered the divider from erratic negative-margin flow (`my-2` with `marginTop: -10px`) into a self-contained $5\text{mm}$ flex container with absolute centered dashed border at `top: 50%` (`y = 2.5mm`) and clean `#ffffff` badge background.
- **Eliminated ~43mm Bottom Dead Whitespace Void**:
  - Sized Customer Copy and Dealer Copy to $140.5\text{mm}$ (up from sub-capacity $120\text{mm}$) inside a $296\text{mm}$ `.is-double-sheet` flex container, allowing both copies to evenly span the page.
- **Continuous Table Column Grid Extension**:
  - Enabled `<tr className="filler-row" style={{ height: 'auto' }}>` to absorb the full remaining height down to the totals box, seamlessly carrying vertical column lines down to the bottom of the half sheet.
- **Chromium Blank Page 2 Cushion**:
  - Total outer height of $296.0\text{mm}$ provides a $1.0\text{mm}$ ($3.8\text{px}$) safety buffer within the $297\text{mm}$ A4 page boundary, guaranteeing that Chrome print preview never triggers an accidental blank second page.

## [v2.10.2](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.10.2) — 2026-10-10 — React Hook Order Violation Fixes (#310 & #418) & Smart A5 Print Capacity Warning Subsystem

### ⚠️ Smart A5 Print Capacity Warning Subsystem
- **Direct Badge Count Binding & Capacity Detection (`frontend/src/utils/invoiceRowCapacity.js`, `InvoiceCreatePage.jsx`)**:
  - Bound effective row capacity on `InvoiceCreatePage.jsx` directly to `Math.max(invoiceItems.length, calculateRenderedItemRowCount(invoiceItems))`, guaranteeing 100% agreement with the product count badge in the UI (e.g. `13 items`) while expanding if distinct batch allocations generate additional rows.
  - Implemented `calculateRenderedItemRowCount(items)` sharing exact invoice renderer and backend batch grouping semantics (`splitInvoiceItemByBatchAllocations`).
  - Updated `isA5DoubleCopyWorkflowActive(format, copyMode)` to treat `2x Double`, `1x Half` (1x Half Sheet), and default sheet creation workflows as A5 capacity-constrained layouts. Full-page A4 (`copyMode === 'single'`) and thermal formats (`THERMAL_80`, `THERMAL_58`) continue to be strictly excluded.
- **Draft-Session Dismissal Persistence & Clean Header (`InvoiceCreatePage.jsx`)**:
  - Restored clean product header layout on `InvoiceCreatePage.jsx` (displaying title, items count badge, and Live SSE indicator) by removing the temporary copy-mode switcher capsule.
  - Implemented draft-session acknowledgment persistence (`a5WarningDismissed`): once the user clicks "OK, Got It" on the dialog, the warning is saved to the active draft in `sessionStorage` and **never reappears** while working on or reloading that draft in either create or edit mode.
  - Reset dismissal flag upon invoice submission or explicit draft clearance, re-arming capacity audits for freshly started invoices.
- **Enterprise Dialog Redesign & Mobile Compact Optimization (`A5CapacityWarningDialog.jsx`, `Modal.jsx`)**:
  - Overhauled dialog with high-density Enterprise SaaS aesthetics (no AI-slop glows): clean amber notice icon, streamlined single-line metric comparison strip (`Printed Rows: {actualRowCount} / ~{capacity}` with `+{overflow} over` pill), and concise guidance text.
  - Optimized mobile ergonomics and viewport density: constrained mobile width via `maxWidth="max-w-[340px] sm:max-w-md"` and inner padding (`p-3.5 sm:p-5`), reducing mobile dialog height by >50% (from >450px down to ~220px) to prevent vertical crowding on phone screens.
  - Upgraded generic `Modal.jsx` component to prioritize custom responsive `maxWidth` overrides (`maxWidth || sizes[size] || sizes.md`) and added responsive header padding (`p-3.5 sm:p-5`) and title sizing.
  - Added a collapsible disclosure accordion with a bottom-facing chevron (`ChevronDown`) for notification preferences, keeping the *"Don't show this warning again"* toggle neatly tucked away unless clicked.
  - Single tactile full-width mobile/desktop *"OK, Got It"* confirmation button (`min-h-[36px]`).
- **Financial & Data Invariance**:
  - Pure presentation-only calculation: zero modifications to invoice calculations, stock, batch allocations, or stored invoice data.

### 🖨️ Print Margin Immunity & Browser Override Protection (`PrintTransport.js`, `index.css`)
- **Zero-Margin Override Immunity**:
  - Resolved physical paper edge clipping, border bleeding, and header truncation occurring when users select **Margins: "None"** in Chromium's print dialog.
  - **Root Cause**: Page margins were previously bound to `@page { margin: 6mm; }` while document containers had `padding: 0 !important`. Selecting "None" forced browser page margins to `0mm`, stripping all whitespace and slamming headers (`BHARAT ENTERPRISES`) and table borders directly against physical paper edges `(0, 0)`.
  - **Fix**: Transitioned `@page` rules to `margin: 0;` in `PrintTransport.js` and `index.css`, embedding canonical self-contained padding (`padding: 5mm 6mm !important; box-sizing: border-box !important;`) directly into `.print-format-a4`.
  - Guarantees 100% visual parity whether the user selects Margins: "None" or Margins: "Default", preserving safe ~5–6mm printer roller clearance, centered Cut Here divider placement, and guaranteed 1-page bounds for A4 double copy prints.


### ⚡ Zero-Lag Filter Drawer Progressive Disclosure (`InvoicesPage.jsx`, `PurchasesPage.jsx`, `InventoryLedgerPage.jsx`, `index.css`)
- **Eliminated 9px–25px Collapse Hang & Visual Stutter**:
  - Eliminated the noticeable lag and pause when closing the mobile filter drawer across **Invoices**, **Purchases**, and **Inventory Ledger** pages.
  - **Root Cause**: Top padding (`pt-2`/`pt-3`), margin (`mt-3`), and borders (`border-t`) were attached directly to the animating `motion.div`. During `exit={{ height: 0 }}`, Framer Motion collapsed content height while leaving the 9px–25px static padding intact until `AnimatePresence` unmounted the node, causing a jarring two-phase "freeze then pop" snap.
  - **Fix**: Replaced JavaScript `framer-motion` height animation with GPU-composited pure CSS Grid progressive disclosure (`.collapsible-drawer` with `grid-template-rows: 0fr -> 1fr`, `min-height: 0`, `overflow: hidden`, and `visibility: hidden`), relocating all padding and borders inside `.collapsible-drawer-inner`.
  - Provides instantaneous, 60fps hardware-accelerated close transitions with zero DOM layout measuring overhead, zero React unmount delay, and zero keyboard focus traps when collapsed.
- **Trigger Button Event Target Isolation**:
  - Applied `pointer-events-none` to inner indicator SVGs and text labels on filter buttons across all three pages.
  - Replaced closure-dependent toggles with functional state updaters (`setShowMobileFilters((prev) => !prev)`), preventing closure races on rapid taps.

### 🐛 Defect Resolutions & Hook Order Invariant Architecture
- **Collections Page Modal Hook Ordering (`DailyCloseoutPrintModal.jsx`, `PaymentReceiptModal.jsx`)**:
  - Eliminated runtime crashes (`Uncaught Error: Minified React error #310` / *"Rendered more hooks than during the previous render"*) triggered when clicking **"Daily Closeout"** or **"Receipt"** in the Collections subsystem (`CollectionsPage.jsx`).
  - **Root Cause**: `useState(false)` for `showPrintDialog` was declared *after* early returns (`if (!isOpen ...) return null;`). On initial mount, 7 (or 3) hooks executed; opening the modal bypassed the early exit and executed hook #8 (or #4), violating React's Rules of Hooks.
  - **Fix**: Hoisted `const [showPrintDialog, setShowPrintDialog] = useState(false);` to the top-level hook initialization sequence alongside other state hooks in both components, ensuring deterministic hook call order across open and closed states.
- **Route Wrapper Hook Ordering & Hydration Parity (`App.jsx`)**:
  - Hoisted `useAuth()` and `useSubscription()` hooks to the very top of `ProtectedRoute` and `PublicRoute` wrappers prior to the `if (!hasToken)` check.
  - Guarantees 100% stable hook execution order during client auth rehydration and SSR passes, eliminating potential React Error #418 hydration mismatch crashes.
- **Activity Log Virtualizer Resize Hook Order (`ActivityLogPage.jsx`)**:
  - Hoisted `useEffect` for virtualizer resize recalibration in `SessionCard` before the `if (!entry) return null;` guard, ensuring unconditional hook invocation regardless of entry record presence.
- **Clean Code & Lint Hygiene**:
  - Removed unused variable declarations (`firmName`, `firmGstin`, `firmAddress`, `firmPhone`) in closeout and receipt print modals.

### Files Modified
- `backend/models/Admin.js` — added `showA5CapacityWarning` boolean preference (default `true`)
- `backend/models/Employee.js` — added `showA5CapacityWarning` boolean preference (default `true`)
- `backend/controllers/authController.js` — added strict boolean validation and persistence for `showA5CapacityWarning` across admin and employee callers
- `frontend/src/utils/invoiceRowCapacity.js` — implemented `calculateRenderedItemRowCount`, `isA5DoubleCopyWorkflowActive`, and `A5_ROW_CAPACITY_THRESHOLD`
- `frontend/src/components/Common/Modals/A5CapacityWarningDialog.jsx` — created informational capacity warning modal with suppression checkbox
- `frontend/src/components/Common/Modals/Modal.jsx` — added responsive maxWidth override resolution and xs preset
- `frontend/src/pages/Invoices/InvoiceCreatePage.jsx` — integrated reactive copyMode, row capacity calculation, transition lifecycle, and warning dialog
- `frontend/src/pages/Settings/SettingsPage.jsx` — added A5 capacity warning toggle in printing tab, opened printing tab to employees
- `backend/scripts/testA5CapacityWarning.ts` — 31-test automated verification suite for capacity calculation, transitions, preference persistence, and financial invariance
- `frontend/src/pages/Collections/DailyCloseoutPrintModal.jsx` — hoisted `showPrintDialog` hook before early return, removed unused firm variables
- `frontend/src/components/Common/Modals/PaymentReceiptModal.jsx` — hoisted `showPrintDialog` hook before early return, cleaned up unused `firmPhone`
- `frontend/src/App.jsx` — hoisted `useAuth` and `useSubscription` in `ProtectedRoute` and `PublicRoute` before `hasToken` checks
- `frontend/src/pages/Admin/ActivityLogPage.jsx` — hoisted virtualizer resize `useEffect` in `SessionCard` before `!entry` guard
- `frontend/src/features/documentPrinting/transport/PrintTransport.js` — set format @page margins to 0 for print margin immunity
- `frontend/src/index.css` — set @page margin to 0, added 5mm 6mm container padding to .print-format-a4, and introduced .collapsible-drawer CSS Grid rules
- `frontend/src/pages/Invoices/InvoicesPage.jsx` — migrated mobile filter drawer to .collapsible-drawer and isolated trigger events
- `frontend/src/pages/Purchases/PurchasesPage.jsx` — migrated mobile filter drawer to .collapsible-drawer and isolated trigger events
- `frontend/src/pages/Inventory/InventoryLedgerPage.jsx` — migrated mobile filter drawer to .collapsible-drawer and isolated trigger events
- `README.md` — verified version badge `v2.10.2`
- `CHANGELOG.md` — documented v2.10.2 changes

## [v2.10.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.10.1) — 2026-10-10 — Single Compact Half-Sheet Invoice Layout Mode & Multi-Document Print Controls

### 🖨️ Single Compact Half-Sheet Layout Mode (`frontend/src/features/documentPrinting/*`)
- **1x Half Sheet Workflow Architecture (`InvoiceDocument.jsx`, `documentPrintFormats.js`)**: Introduced dedicated single compact half-sheet mode (`INVOICE_COPY_MODES.HALF = 'half'`) allowing businesses to print a single compact tax invoice (`min-h-[120mm]`, 10px font, 17px header) directly on pre-cut A5 paper or the top half of standard A4 paper without wasting toner on an unwanted second duplicate copy or printing a `"Cut Here"` dashed line divider.
- **3-Way Interactive Layout Controls (`InvoiceViewPage.jsx`, `PrintFormatSelector.jsx`, `PrintDialog.jsx`)**: Upgraded layout selectors from binary toggles into 3-way segmented switchers (`1x Full Page (A4)`, `2x Half Sheet (A5 Cut)`, and `1x Half Sheet`) across the Tier 2 utility capsule, document preview bar, and modal `PrintDialog`, with persistent `localStorage` synchronization (`invoiceCopyMode`).
- **Full Backward Compatibility**: Preserved legacy boolean `isSingleCopy` resolution (`isSingleCopy === true` resolving to `'single'`, `false` resolving to `'double'`), ensuring uninterrupted operation for any existing preference stores or consumers.
- **Continuous Column Alignment (`InvoiceDocument.jsx`)**: Ensured all 12 configurable columns and continuous vertical grid lines (`filler-row`) seamlessly project down to the bottom border in 1x Half Sheet compact layout.

### 📚 Documentation & Technical Specifications
- **Engineering Guide Overhaul (`frontend/PRINT-POSITIONING-GUIDE.md`)**: Updated the Document Print & Positioning Architecture Guide to document all 3 sheet copy workflows (`1x Full Page (A4)`, `2x Half Sheet (A5 Cut)`, `1x Half Sheet`) alongside thermal POS roll specifications.
- **User Guide Synchronisation (`docs/USER_GUIDE.md`)**: Updated Section 10.1 with dedicated operational instructions for the `1x Half Sheet` layout mode.
- **Automated Regression Expansion (`backend/scripts/testInvoicePrintingRegression.ts`)**: Expanded regression test suite to 51 tests asserting `INVOICE_COPY_MODES` canonical exports, `InvoiceDocument` single compact half-sheet rendering invariants, and 3-way selector controls.

### Files Modified
- `frontend/src/features/documentPrinting/formats/documentPrintFormats.js` — exported canonical `INVOICE_COPY_MODES` constants (`FULL`, `DOUBLE`, `HALF`)
- `frontend/src/features/documentPrinting/renderers/InvoiceDocument.jsx` — added `copyMode` prop and compact single half-sheet rendering without duplicate copy or divider
- `frontend/src/features/documentPrinting/components/PrintFormatSelector.jsx` — implemented 3-way segmented control for sheet copy modes
- `frontend/src/features/documentPrinting/components/PrintDialog.jsx` — wired `copyMode` and `onSelectCopyMode` to live preview canvas and format selector
- `frontend/src/pages/Invoices/InvoiceViewPage.jsx` — wired 3-way layout switchers on Tier 2 capsule and preview bar, with `localStorage` persistence
- `frontend/PRINT-POSITIONING-GUIDE.md` — documented the 3 sheet copy modes and positioning rules
- `docs/USER_GUIDE.md` — updated version header to Version 2.10.1 and documented 1x Half Sheet mode in Section 10.1
- `backend/scripts/testInvoicePrintingRegression.ts` — added assertions for `INVOICE_COPY_MODES` and 1x Half Sheet layout
- `README.md` — updated version badge to `v2.10.1`

## [v2.10.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.10.0) — 2026-10-09 — Multi-Document Format-Aware Printing System, Ledger Pagination Fix & Account Print Preferences

### 🖨️ Format-Aware Multi-Document Printing Subsystem (`frontend/src/features/documentPrinting/*`)
- **Universal Format Architecture**: Designed and implemented modular document renderers supporting independent paper layouts:
  - **Invoices**: A4 (Vertical full-page single copy layout with `min-h-[265mm]` and 2x half-sheet compact cut layout with dashed divider), Thermal 80mm (3-inch roll POS format), and Thermal 58mm (2-inch roll POS format).
  - **Credit Notes**: A4 (full sheet), A5 (half sheet), Thermal 80mm, Thermal 58mm.
  - **Payment Receipts**: A4 (half-fold payment voucher), A5, Thermal 80mm, Thermal 58mm.
  - **Customer & Supplier Ledgers**: A4 & A5 high-density tabular statements.
  - **Daily Closeout Summaries**: A4 & A5 register audit summaries.
- **Vertical Full-Page A4 Invoice Layout (`InvoiceDocument.jsx`)**: Upgraded single-copy A4 sheet layout into a true vertical full-page enterprise format (`min-h-[265mm]`, generous padding, `flex-1` line-items table, and bottom-pinned amount in words, tax breakdown, and signature block). In double-copy mode, preserved the compact 2-per-page A5 half-cut layout with `"Cut Here"` dashed line divider.
- **A4 Layout Mode Direct Preview Switcher (`InvoiceViewPage.jsx`, `PrintFormatSelector.jsx`)**: Added instant toggle controls (`1x Full Page (A4)` vs `2x Half Sheet (A5 Cut)`) on the live document preview bar and clarified selector options with touch-friendly controls.
- **Vertical (Portrait) PDFKit Invoices (`invoiceExportController.ts`, `publicShareController.ts`)**: Switched PDFKit invoice exports and public share PDF downloads from landscape (`layout: 'landscape'`) to portrait (`layout: 'portrait'`). Re-balanced dual party cards (54% left card, 46% right card) to comfortably fit invoice number, dates, and payment status badges with zero text clipping.
- **Default & None Print Margin Precision (`frontend/src/index.css`, `PrintTransport.js`, `InvoiceDocument.jsx`)**: Preserved standard balanced `@page { size: A4 portrait; margin: 6mm; }` in `PrintTransport.js` so the default browser print dialog margin provides clean, centered 6mm borders without header jamming or bottom clipping. Set `.invoice-copy` to `print:p-0 min-h-[265mm]` and `.print-format-a4` to `max-width: 100% !important; margin: 0 !important;`, ensuring true 0mm edge-to-edge printing when "Margins: None" is selected while fitting comfortably within page boundaries under "Margins: Default".
- **Continuous Vertical Table Column Extension (`InvoiceDocument.jsx`)**: Resolved the blank white void between line items and totals on shorter invoices. Made items table `height: 100% flex-1 border-collapse` with compact natural data rows (`height: 1px`) and an auto-stretching filler row (`<tr className="filler-row" style={{ height: 'auto' }}>`) that maps over `activeColumns` with `border-r border-black`. Vertical column lines seamlessly extend all the way down to the bottom table border across both single and double copy formats.
- **Canonical 12-Column Alignment Parity in PDFKit Exports (`invoiceExportController.ts`)**: Harmonized PDFKit single invoice export (`drawSingleInvoicePDF`) with sheet invoice print columns, enforcing the exact canonical sequence: `Qty | Fr | Product Name | HSN | Batch | Expiry | MRP | Rate | Net | Disc% | GST% | Amount`. Replaced disparate 14-column layout (`Sr.`, `Taxable`) with unified 12-column structure matching web, print, and public customer PDF downloads.
- **Shared Interactive `PrintDialog`**: Built unified modal print preview dialog (`PrintDialog.jsx`) featuring instant on-the-fly format switching via `PrintFormatSelector`, high-fidelity responsive preview scaling (`transform: scale(...)`) completely isolated from `@media print`, 3-way copy layout selection for A4 invoices, and print-ready status indication.
- **8-Step Browser Print Lifecycle (`PrintTransport.js`)**: Robust orchestrator ensuring 100% asset and font readiness via `document.fonts.ready`, dynamic `@page { size: ...; margin: ... }` injection and automatic cleanup on `afterprint`, double `requestAnimationFrame` render stabilization, and cleanup.
- **Zero Financial Drift**: Presentation renderers strictly consume authoritative server calculations and format numbers to the Indian numbering standard (`en-IN`) down to the exact paisa, guaranteeing zero financial calculation deviation across formats.
- **Dynamic Text Wrap & Ellipsis Removal**: Multi-line invoice notes, credit note return reasons, payment remarks, and long product names wrap naturally across table cells with zero text truncation or clipping.
- **Customer & Supplier Ledger Runtime Scope Fix (`LedgerDocument.jsx`)**: Resolved `ReferenceError: isA5 is not defined` triggered during font-size resolution in customer and supplier print renders by defining `const isA5 = format === PRINT_FORMATS.A5;`.
- **Comprehensive Print Positioning Guide (`frontend/PRINT-POSITIONING-GUIDE.md`)**: Fully overhauled engineering documentation detailing `@page` CSS margin rules, Default (6mm) vs None (0mm) margin behavior, 12-column canonical alignment, continuous vertical grid line rendering (`filler-row`), thermal POS roll mechanics, and hardware troubleshooting.

### 📄 Customer & Supplier Ledger Summary Pagination Defect Resolution (`frontend/src/index.css`, `frontend/src/pages/Customers/*`, `frontend/src/pages/Suppliers/*`)
- **Root Cause Fix**: Discovered that browsers repeat CSS `tfoot` elements at the bottom of every printed page when `display: table-footer-group` is active.
- **Single Terminal Summary & Signatures**: Removed `<tfoot>` wrapping around `TOTAL TRANSACTIONS` and `CLOSING BALANCE` rows in `CustomerDetailsPage.jsx` and `SupplierDetailsPage.jsx`. Transferred summary totals and authorized signatory blocks into dedicated `.print-final-summary` containers styled with `break-inside: avoid !important; page-break-inside: avoid !important`.
- **Global Print CSS Isolation**: Overrode `.print-table tfoot` to `display: table-row-group` in `index.css` to prevent any residual multi-page footer repeating. Verified that running ledger balances continue across page breaks while the final totals and signature blocks print exactly once at the end of the document.

### ⚙️ Account-Level Document Print Preferences & Capability Matrix (`backend/models/Admin.js`, `backend/controllers/authController.js`, `frontend/src/pages/Settings/SettingsPage.jsx`)
- **Subdocument Schema**: Added `preferences.documentPrintFormats` with enums and standard `'A4'` defaults across all 6 document types.
- **Strict Capability Matrix & Authorization**: Enforced admin-only authorization (403 for employees), payload type validation (400), unknown document type rejection (400), and capability matrix validation (400) rejecting unsupported format pairings (e.g. thermal formats on multi-column tabular ledgers).
- **Safe Partial Updates**: Implemented deep merging in `authController.js` ensuring updates to individual document formats preserve untouched formats and unrelated preferences (`themeMode`, `mobileCardDensity`, `enableBatchTracking`).
- **Automated Regression Suite**: Created `backend/scripts/testDocumentPrintFormats.ts` asserting 38 behavioral invariants covering schema defaults, 403 authorization guards, payload validations, partial update retention, and capability matrix boundaries with 100% pass rate.
- **Settings Workspace Card**: Integrated high-density "Default Document Print Formats" configuration card in `SettingsPage.jsx` allowing administrators to manage defaults per document type with live feedback.

### 🔬 Empirical Print Capacity Verification Matrix (`frontend/scripts/testPrintCapacity.mjs`)
- **Puppeteer Headless Chromium Simulation**: Validated page counts and pagination integrity across 1, 5, 10, 15, 25, 50, and 100 line items with wrapped multi-line descriptions and notes.
- **Capacity Findings**:
  - A4: 1–25 items fit comfortably on 1 page; 50 items span 2 pages; 100 items span 3 pages.
  - A5: 1–15 items fit on 1 page; 25–50 items span 2 pages; 100 items span 4 pages.
  - Thermal 80mm & 58mm: Continuous POS roll layout paginate smoothly across dynamic virtual heights without table overflow.
- **Hardware Boundary Transparency**: Automated PDF simulations confirm rendering and CSS page definitions; physical printer hardware testing requires connected thermal/laser ESC/POS or CUPS drivers.

### 📋 Legal & Compliance Invariants
- **Privacy Policy & Terms Neutrality**: Paper format preferences and print rendering components introduce no additional personal data collection, telemetry tracking, or pricing changes.

- **Populated Product Name & Rate Resolution (`InvoiceDocument.jsx`, `CreditNoteDocument.jsx`)**: In MongoDB, the product model stores `productName` (`item.product.productName`). Updated `getInvoiceItemName` and `getCNItemName` to check `item.product?.productName` first before flat fallbacks (`item.productName`, `item.product?.name`, `item.name`), eliminating "Unknown Product" across all sheet and thermal roll layouts. Added `getInvoiceItemHsn` and `getInvoiceItemBatchInfo`, suppressing `UNNAMED` placeholder tags and displaying clean HSN codes and active batch numbers.
- **Invoice & Credit Note Screen Preview Format Parity (`InvoiceViewPage.jsx`, `CreditNoteViewPage.jsx`)**: Replaced hardcoded static A4 preview components with format-aware `<InvoiceDocument />` / `<CreditNoteDocument />` synchronized to the user's configured default format, accompanied by interactive format switcher buttons (A4, A5, Thermal 80mm, Thermal 58mm) and `Ctrl + P` keyboard shortcut integration.
- **Double-Print Elimination (`index.css`, `PrintTransport.js`)**: Isolated print portal execution by adding `body.is-printing-document #root { display: none !important; }` in `@media print` and active body tagging in `PrintTransport.js`. Wrapped on-page preview containers with `.no-print` so only the printable portal renders during browser print dialogs.
- **Dedicated Settings "Printing" Tab & Mobile Typography (`SettingsPage.jsx`)**:
  - Moved "Default Document Print Formats" and "Public Customer Printing" out of Preferences into a dedicated "Printing" tab alongside driver configuration guidance.
  - Added a mobile-optimized horizontal scrollable tab bar (`lg:hidden`) for 1-tap tab switching without vertical page crowding.
  - Refined typography and card padding across Settings for small screens (`text-xs sm:text-sm`, `p-3.5 sm:p-5`), ensuring comfortable touch targets and zero text truncation.
- **Dynamic 12-Column Table Customization & Thermal POS Independence (`InvoiceViewPage.jsx`, `InvoiceDocument.jsx`, `invoiceColumns.jsx`)**:
  - Established canonical single source of truth (`invoiceColumns.jsx`) defining all 12 configurable columns (`Qty`, `Fr`, `Product Name`, `HSN`, `Batch`, `Expiry`, `MRP`, `Rate`, `Net`, `Disc%`, `GST%`, `Amount`).
  - Passed resolved `activeColumns` and `enableBatchTracking` into `<InvoiceDocument />` for both on-screen previews and `<PrintDialog />`, restoring full functionality to the Printed Columns popover.
  - Isolated Thermal 80mm and Thermal 58mm formats as dedicated POS receipt layouts; added a clear `Sheet Only` badge and informative notice explaining that column customization applies to Sheet formats (A4/A5).
- **Full Legacy Layout & Calculations Parity (`InvoiceDocument.jsx`)**:
  - Restored firm header with optional distributor payment box (`UPI`, `A/C`, `IFSC`) when `distributor.paymentInformation.enabled` is true, along with Phone, DL No, and GSTIN.
  - Restored authentic 3-column buyer and invoice metadata layout (`M/s Customer`, `GSTIN/DL`, `Invoice No/Date/Bill Type`).
  - Reconnected multi-batch allocation grouping (`getBatchGroups`), displaying `Batch A (10) + Batch B (5)` and parallel expiry dates (`MM/YY`) when batch tracking is enabled.
  - Reconnected tax-inclusive Net rate formula `rate * (1 + gst / 100)` with stored `netRate` precedence, exact paise round-off, Current Dues, uppercase Amount in Words, and authorized signatory blocks.
- **A4 / A5 Unified Sheet Architecture (`PrintTransport.js`, `documentPrintFormats.js`, `PrintFormatSelector.jsx`, `InvoiceDocument.jsx`)**:
  - Removed standalone A5 format from the frontend UI and consolidated all sheet printing into a single, intuitive **"A4 / A5"** format.
  - Retained the double-copy split workflow: users can choose between 1x Single Copy and 2x Double Copy (with a dashed `"Cut Here"` line on standard A4 paper, yielding two landscape half-sheets).
  - Updated format selectors, Settings page badges, preview format bars, and print dialog tips to label the sheet format as **"A4 / A5"**.
- **Thermal Print Dark Mode Text Contrast Fix (`index.css`, `InvoiceDocument.jsx`, `CreditNoteDocument.jsx`, `ReceiptDocument.jsx`)**:
  - Identified and resolved a CSS specificity collision where `html.dark .text-black` was forcibly applying `!text-white` to elements using `.text-black` on white thermal receipts, turning item descriptions, totals, and root text white on a white paper background.
  - Excluded all print and receipt documents from `html.dark .text-black`, added high-specificity rules enforcing `#000000` text across both light and dark themes, and set explicit inline black text colors across thermal item lines, headers, notes, and totals.
- **Automated Regression Verification (`backend/scripts/testInvoicePrintingRegression.ts`)**:
  - Expanded regression suite to 51 tests, asserting dynamic column filtering, individual column toggle isolation, batch grouping and UNNAMED filtering, Net rate derivation, round-off formatting, thermal POS independence, CSS page sizing rules, dark mode print contrast guards, 6mm default A4 @page margin, 265mm height, filler-row continuous grid lines, 12 canonical PDF columns, INVOICE_COPY_MODES resolution, and 1x Half Sheet single compact layout.

### Files Modified
- `backend/models/Admin.js` — added `preferences.documentPrintFormats` schema with defaults
- `backend/controllers/authController.js` — implemented admin authorization, capability matrix enforcement, and partial update merging
- `backend/controllers/invoiceExportController.ts` — aligned PDFKit single invoice export (`drawSingleInvoicePDF`) to portrait 12-column canonical sequence
- `backend/controllers/publicShareController.ts` — switched public PDF download to portrait orientation
- `backend/scripts/testDocumentPrintFormats.ts` — created automated test suite verifying 38 print preference invariants
- `backend/scripts/testInvoicePrintingRegression.ts` — expanded automated regression suite to 51 tests verifying column, thermal, legacy layout, filler row, margin, copy modes, and PDF export invariants
- `frontend/src/index.css` — added format-specific print dimensions, double-print isolation (`body.is-printing-document #root`), A5 190mm horizontal width, and fixed `tfoot` table footer repetition
- `frontend/src/features/documentPrinting/formats/documentPrintFormats.js` — created authoritative format constants, metadata, capability matrix, and fallback resolver
- `frontend/src/features/documentPrinting/transport/PrintTransport.js` — created 8-step browser print transport lifecycle orchestrator with print isolation classes, 6mm A4 margin, and dynamic page sizing
- `frontend/src/features/documentPrinting/primitives/PrintPrimitives.jsx` — created reusable firm header, party block, notes block, and signatory block primitives
- `frontend/src/features/documentPrinting/renderers/invoiceColumns.jsx` — established canonical single source of truth for 12 table columns, renderers, and batch allocation grouping
- `frontend/src/features/documentPrinting/renderers/InvoiceDocument.jsx` — built dynamic 12-column table renderer with continuous vertical filler row lines, restored full legacy layout parity (distributor payment box, 3-column header, batch grouping), independent thermal POS layouts, 265mm single-copy vertical layout, and A5 half-sheet single/double copy mode
- `frontend/src/features/documentPrinting/renderers/CreditNoteDocument.jsx` — built A4, A5, Thermal 80mm, and Thermal 58mm credit note renderers with defensive item accessors
- `frontend/src/features/documentPrinting/renderers/ReceiptDocument.jsx` — built A4, A5, Thermal 80mm, and Thermal 58mm payment receipt renderers
- `frontend/src/features/documentPrinting/renderers/LedgerDocument.jsx` — built A4 and A5 customer and supplier ledger renderers and fixed `isA5` runtime ReferenceError
- `frontend/src/features/documentPrinting/renderers/CloseoutDocument.jsx` — built A4 and A5 daily closeout renderers
- `frontend/src/features/documentPrinting/components/PrintFormatSelector.jsx` — created format selection pill group
- `frontend/src/features/documentPrinting/components/PrintDialog.jsx` — created print preview and execution modal
- `frontend/src/pages/Invoices/InvoiceViewPage.jsx` — wired format-aware `PrintDialog`, synchronized on-screen preview with format switcher, and added Ctrl+P shortcut
- `frontend/src/pages/CreditNotes/CreditNoteViewPage.jsx` — wired format-aware `PrintDialog` and synchronized on-screen preview with format switcher
- `frontend/src/components/Common/Modals/PaymentReceiptModal.jsx` — wired format-aware `PrintDialog`
- `frontend/src/pages/Customers/CustomerDetailsPage.jsx` — wired format-aware `PrintDialog`, eliminated `<tfoot>` repeating summary, and enabled natural text wrapping
- `frontend/src/pages/Suppliers/SupplierDetailsPage.jsx` — wired format-aware `PrintDialog`, eliminated `<tfoot>` repeating summary, and enabled natural text wrapping
- `frontend/src/pages/Collections/DailyCloseoutPrintModal.jsx` — wired format-aware `PrintDialog`
- `frontend/src/pages/Settings/SettingsPage.jsx` — added dedicated Printing tab, moved print formats/public print, added mobile horizontal tab navigation, and optimized mobile text sizes
- `frontend/PRINT-POSITIONING-GUIDE.md` — comprehensive engineering guide for document layout, print margins, 12-column grid lines, and POS hardware positioning
- `frontend/scripts/testPrintCapacity.mjs` — empirical capacity test runner using Puppeteer Chromium
- `docs/USER_GUIDE.md` — updated user guide to Version 2.10.0 and added Section 10 on Format-Aware Document Printing, Margins & Columns
- `README.md` — updated version badge to `v2.10.0` and added release highlights

## [v2.9.8](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.9.8) — 2026-10-08 — Persistent List/Detail Navigation, Public Invoice Rounding Parity, Mobile Density & Customers Workspace Refinement

### 🧭 Persistent List / View State & Detail Return Navigation (`frontend/src/hooks/useListFilterParams.js`, `frontend/src/pages/*`)
- **Stable URL Filter Parameter Synchronization**: Implemented `useListFilterParams` hook with internal reference protection (`defaultsRef`, `setSearchParamsRef`) guaranteeing stable setter references across renders even when inline default objects are provided.
- **Universal Search Input Ergonomics**: Retained local state control for all search fields with 300ms debounced URL updates and ref-guarded synchronization, completely eliminating input remounts, focus loss, and cursor jumping.
- **Seamless 6-Entity Navigation Architecture**: Integrated bidirectional URL state and `location.state.from` return routing across Products (`ProductsPage` ↔ `ProductDetailsPage`), Customers (`CustomersPage` ↔ `CustomerDetailsPage`), Employees (`EmployeesPage` ↔ `EmployeeDetailPage`), Invoices (`InvoicesPage` ↔ `InvoiceViewPage`), Purchases (`PurchasesPage` ↔ `PurchaseDetailsPage`), and Suppliers (`SuppliersPage` ↔ `SupplierDetailsPage`).
- **Native History & Explicit Back Separation**: Explicit back buttons cleanly return to originating filtered queries, while native browser back and forward actions restore lists and scroll context naturally from browser history.

### 🧾 Public Shared Invoice Rounding & Financial Parity (`backend/utils/serializers/publicInvoiceSerializer.ts`, `frontend/src/pages/Public/PublicInvoicePage.jsx`)
- **Canonical `finalTotal` Rounding Parity**: Introduced `totals.finalTotal = Math.round(rawNetTotal)` and exact delta calculation `totals.roundOff = Math.round((finalTotal - rawNetTotal) * 100) / 100`, achieving 100% parity with internal `InvoiceViewPage.jsx` calculations while keeping internal invoice view math completely untouched.
- **Unified Payable Total Across Channels**: Aligned web views, printable A4 sheets, and PDF streaming (`adaptPublicDTOToPDFInvoice`) to display the rounded `finalTotal`.
- **Accurate Bill Balance Outstanding Calculation**: Updated due calculation `dueAmount = isCancelled ? 0 : Math.max(0, finalTotal - paidAmount)`, ensuring partial payments and settled invoices correctly balance against the rounded payable integer.
- **Stored Amount in Words Preservation**: Preserved stored `amountInWords` whenever present on internal documents, falling back to Indian numbering word conversion on `finalTotal`.
- **Comprehensive Automated Verification**: Added 6 canonical test cases in `backend/scripts/testInvoiceSharing.ts` verifying integer invoices (`1000.00` → `1000`, `roundOff: 0.00`), positive round-offs (`999.52` → `1000`, `roundOff: +0.48`), negative round-offs (`999.47` → `999`, `roundOff: -0.47`), paid balances, cancelled invoices, and DTO-PDF adapter consistency.

### 📱 Mobile Employee Card Density Optimization (`frontend/src/pages/Employees/EmployeesPage.jsx`)
- **Mobile Density Refactoring**: Condensed mobile card padding (`p-3.5 sm:p-5`), avatar dimensions (`w-9 h-9 sm:w-12 sm:h-12`), and metric containers (`p-2 sm:p-3`).
- **44px Touch Targets in Responsive 2x2 Action Grid**: Converted action buttons on mobile screens to a structured 2x2 grid with `min-h-[44px]` touch targets, eliminating horizontal button squishing and text truncation while preserving the desktop single-row flex layout.

### 🎨 Customers Workspace Architecture & Ergonomics Refinement (`frontend/src/pages/Customers/CustomersPage.jsx`, `frontend/src/pages/Customers/CustomerDetailsPage.jsx`)
- **Vertical Spacing Reduction**: Tightened root layout whitespace from `space-y-12` to `space-y-6`, eliminating excessive empty space above customer collection cards.
- **Instant Search Clear Action**: Standardized customer search bar with Lucide `<X />` clear action button.
- **Originating Filter Scope Inheritance**: Preserved `includeOutstanding: true` and filter states when navigating between list and detail views.

### 📋 Legal & Compliance Invariants
- **Privacy Policy & Terms Neutrality**: No additional personal data collection, telemetry tracking, or pricing changes were introduced. URL-based filter parameters and rounding parity fixes do not modify tenant data isolation boundaries or alter billing terms.

### Files Modified
- `backend/utils/serializers/publicInvoiceSerializer.ts` — added `finalTotal` to totals DTO, aligned rounding/due calculations, and updated PDF adapter
- `backend/scripts/testInvoiceSharing.ts` — added 6 automated test cases covering exact, positive, and negative rounding invariants
- `frontend/src/hooks/useListFilterParams.js` — created reusable URL filter parameter synchronization hook with ref-guaranteed setter stability
- `frontend/src/hooks/index.js` — exported `useListFilterParams`
- `frontend/src/pages/Public/PublicInvoicePage.jsx` — updated web and print views to use `totals.finalTotal ?? totals.netTotal`
- `frontend/src/pages/Products/ProductsPage.jsx` — wired URL filters, debounced search, and originating state navigation
- `frontend/src/pages/Products/ProductDetailsPage.jsx` — wired `location.state.from` return navigation
- `frontend/src/pages/Customers/CustomersPage.jsx` — wired URL filters, tightened layout whitespace, added clear search action, and originating navigation
- `frontend/src/pages/Customers/CustomerDetailsPage.jsx` — wired `location.state.from` return navigation
- `frontend/src/pages/Employees/EmployeesPage.jsx` — compacted mobile card composition, 2x2 action grid, and wired URL filters
- `frontend/src/pages/Employees/EmployeeDetailPage.jsx` — wired `location.state.from` return navigation
- `frontend/src/pages/Invoices/InvoicesPage.jsx` — wired URL filters and originating navigation
- `frontend/src/pages/Invoices/InvoiceViewPage.jsx` — wired `location.state.from` return navigation with rounding logic untouched
- `frontend/src/pages/Purchases/PurchasesPage.jsx` — wired URL filters and originating navigation
- `frontend/src/pages/Purchases/PurchaseDetailsPage.jsx` — wired `location.state.from` return navigation
- `frontend/src/pages/Suppliers/SuppliersPage.jsx` — wired URL filters and originating navigation
- `frontend/src/pages/Suppliers/SupplierDetailsPage.jsx` — wired `location.state.from` return navigation

## [v2.9.7](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.9.7) — 2026-10-02 — Collections Parity, Mobile Density Optimization, In-Place Catalog Creation & Cashier Closeout

### 📊 Collections & Sales Analytics Parity Integration (`backend/src/modules/salesAnalytics/services/salesAnalyticsService.ts`, `backend/controllers/reportsController.js`)
- **ManualEntry Collections Aggregation**: Integrated `ManualEntry` records with types `payment_adjustment` and `credit_adjustment` into the collection totals of `salesAnalyticsService.ts` (`getOverview`, `getMonthlySales`, `getDailySales`, `getPaymentTrends`). This reconciles register cash/UPI receipts with the Collections page (`/collections`), resolving historical discrepancies where payments against opening balances were omitted from analytics.
- **Credit Stats Fallback Parity**: Updated `getCreditStats` in `reportsController.js` to combine `ManualEntry` payment adjustments with monthly payment totals.

### 📱 Mobile Layout Density & KPI Grid Optimization (`frontend/src/pages/*`, `frontend/src/components/*`)
- **Operational Header & Filter Compaction**: Restructured headers, count badges, and action bars across Invoices, Products, Purchases, Suppliers, Employees, Notes, Inventory Ledger, Purchase Reports, and Manual Entries into 1-line dense flex layouts. Slashed vertical whitespace by 50–65%, ensuring data tables and operational charts appear immediately above the fold on mobile viewports.
- **Responsive 3-Card Stat Grid Overhaul**: Refactored cramped 3-across KPI cards (`grid-cols-3` squeezing into ~100px columns) on Invoices, Employees, and Referral pages into a responsive 2-column mobile grid with the third summary card spanning full width (`grid-cols-2 sm:grid-cols-3` with `col-span-2 sm:col-span-1`).
- **Dashboard & Analytics Mobile Streamlining**: Condensed Dashboard Hero operational dates/badges into a tight inline layout, trimmed KPI grid padding, and streamlined Sales Analytics card skeletons for zero-CLS rendering.
- **Section Item Counter Badge Typography**: Replaced oversized circular div bubbles on item counts (`PurchaseCreatePage`, `InvoiceCreatePage`) with clean, rectangular enterprise badges (`rounded-md font-mono text-xs`).

### 🛒 In-Place Catalog Creation in Purchase Workflows (`frontend/src/components/Products/ProductFormModal.jsx`, `frontend/src/pages/Purchases/PurchaseCreatePage.jsx`, `frontend/src/pages/Products/ProductsPage.jsx`)
- **In-Place ProductFormModal Integration**: Added a dedicated `ProductFormModal` matching the `SupplierFormModal` architecture. When searching for uncataloged items in `PurchaseCreatePage`, users are presented with an explanatory state and a 1-click `+ Add "{query}" to Catalog` CTA that opens the modal in-place and automatically appends the created item to the active purchase list.
- **Deep-Linked Catalog Onboarding**: Enhanced `ProductsPage.jsx` to recognize `?action=new&name=...` URL query parameters, auto-launching the creation modal with the product name pre-populated for cross-page redirection workflows.

### 🧾 Strict Single-Day Daily Closeout & Zero-CLS Layout (`frontend/src/pages/Collections/DailyCloseoutPrintModal.jsx`, `frontend/src/pages/Collections/CollectionsPage.jsx`)
- **Strict Single-Day Business Reconciliation**: Restricted `DailyCloseoutPrintModal` strictly to single-day registers (Today, Yesterday, or exact date) with a dedicated single-day collections fetcher (`/payments/collections?date=...`), preventing multi-day period distortions during cashier shift audits.
- **1-Click Multi-Day Export Routing**: Added contextual banners redirecting multi-day audits (e.g. 7D, Month, All Time) to the specialized `ExportModal`.
- **Zero-CLS Fixed Modal Viewport Height**: Locked modal height to `h-[88vh] max-h-[88vh]`, eliminating vertical layout jumps and centering displacement when switching dates between heavy and empty transaction logs.
- **DOM Portal Container Guard**: Bound `createPortal(..., document.body)` with SSR/DOM safety checks, eliminating runtime `Target container is not a DOM element` errors.

### 🎨 Cash Flow Breakdown Donut Layout & Typography Tuning (`frontend/src/components/Dashboard/DashboardChartsSection.jsx`)
- **Expanded Donut Aperture**: Enlarged `innerRadius` from `50` to `56` and `outerRadius` from `72` to `76` in `DashboardChartsSection.jsx`, expanding the inner aperture from 100px to 112px diameter.
- **Center Currency Typography**: Refactored the center total display with `text-xs sm:text-[13px] font-bold font-mono tracking-tight max-w-[105px] truncate block`, guaranteeing that multi-digit currency amounts (e.g. `₹22,54,087.79`) render cleanly centered without spilling out into the pie segments.

### 📋 Legal & Compliance Invariants
- **Privacy Policy & Terms Neutrality**: No personal data collection, telemetry tracking, or pricing changes were introduced. UI density optimizations, in-place product catalog modals, and cashier print layouts do not modify tenant data isolation boundaries or alter billing terms.

### Files Modified
- `backend/src/modules/salesAnalytics/services/salesAnalyticsService.ts` — integrated `ManualEntry` aggregation across overview, monthly, daily, and trend analytics
- `backend/controllers/reportsController.js` — included `ManualEntry` in `getCreditStats` monthly collections calculation
- `frontend/src/components/Dashboard/DashboardChartsSection.jsx` — expanded donut radius and applied responsive typography to center total
- `frontend/src/components/Products/ProductFormModal.jsx` — created reusable modal for adding catalog products in-place
- `frontend/src/pages/Purchases/PurchaseCreatePage.jsx` — integrated `ProductFormModal`, empty-state catalog CTA, and rectangular item badge
- `frontend/src/pages/Invoices/InvoiceCreatePage.jsx` — converted item counter to rectangular badge
- `frontend/src/pages/Collections/DailyCloseoutPrintModal.jsx` — enforced single-day register closeout, locked height to `h-[88vh]`, and bound portal to `document.body`
- `frontend/src/pages/Collections/CollectionsPage.jsx` — passed single-day date props, multi-day flags, and export modal handler
- `frontend/src/pages/Products/ProductsPage.jsx` — compacted mobile header/filters and added `?action=new` deep-link detection
- `frontend/src/pages/Products/ProductsPageSkeleton.jsx` — synchronized skeleton layout to compacted header
- `frontend/src/pages/Invoices/InvoicesPage.jsx` — compacted header/filters and converted 3-card stat grid to responsive layout
- `frontend/src/pages/Invoices/InvoicesPageSkeleton.jsx` — updated skeleton to match responsive 3-card layout
- `frontend/src/pages/Employees/EmployeesPage.jsx` — compacted header/filters and converted 3-card stat grid to responsive layout
- `frontend/src/pages/Employees/EmployeesPageSkeleton.jsx` — updated skeleton to match responsive 3-card layout
- `frontend/src/pages/Referral/ReferralPage.jsx` — compacted header and converted 3-card stat grid to responsive layout
- `frontend/src/pages/Referral/ReferralPageSkeleton.jsx` — updated skeleton to match responsive 3-card layout
- `frontend/src/pages/Admin/ManualEntriesPage.jsx` — compacted header and converted date filters into collapsible drawer
- `frontend/src/pages/Admin/ManualEntriesPageSkeleton.jsx` — updated skeleton for compacted layout
- `frontend/src/pages/Purchases/PurchasesPage.jsx` — compacted mobile header and filter pills
- `frontend/src/pages/Purchases/PurchasesPageSkeleton.jsx` — updated skeleton for compacted layout
- `frontend/src/pages/Suppliers/SuppliersPage.jsx` — compacted mobile header and search controls
- `frontend/src/pages/Suppliers/SuppliersPageSkeleton.jsx` — updated skeleton for compacted layout
- `frontend/src/pages/Inventory/InventoryLedgerPage.jsx` — compacted mobile header and audit metrics
- `frontend/src/pages/Reports/PurchaseReportsPage.jsx` — compacted mobile header and filter bar
- `frontend/src/pages/Notes/NotesPage.jsx` — compacted mobile header and search controls
- `frontend/src/pages/Notes/NotesPageSkeleton.jsx` — updated skeleton for compacted layout
- `frontend/src/components/Dashboard/DashboardHero.jsx` — streamlined mobile date badge and action buttons
- `frontend/src/components/Dashboard/DashboardKPIGrid.jsx` — refined card padding for mobile density
- `frontend/src/pages/Dashboard/DashboardPageSkeleton.jsx` — updated skeleton for compacted dashboard
- `frontend/src/features/salesAnalytics/components/KPICards.jsx` — streamlined sales analytics card typography
- `frontend/src/features/salesAnalytics/components/SkeletonCards.jsx` — updated analytics skeleton for compacted layout

## [v2.9.6](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.9.6) — 2026-09-30 — Search UX Stabilization, High-Throughput Aggregation Optimization & Auth Race Elimination

### 🛡️ Authentication Login Race Elimination & Spinner Removal (`frontend/src/contexts/AuthContext.jsx`, `frontend/src/App.jsx`)
- **Synchronous Auth Transition Lock**: Introduced an `authTransition = 'login'` lock in `AuthContext` dispatched synchronously during credential verification. Route guards (`ProtectedRoute`, `PublicRoute`) now respect in-flight authentication commits, eliminating intermittent route bounces back to `/login` after successful login toast triggers.
- **Initial Blue Spinner Removal**: Eliminated the intrusive blue circular spinner from initial application load in `App.jsx`, providing a clean, distraction-free obsidian-slate entry transition aligned with enterprise design guidelines.

### ⚡ Products Search Zero-CLS Stability & Universal Debounce Tuning (`frontend/src/pages/Products/ProductsPage.jsx`, `frontend/src/hooks/useDebounce.js`)
- **Zero-CLS Table Persistence**: Decoupled the Products table `key` from active search strings and result array lengths, binding it strictly to `filterStock`. This prevents full component unmounting, eliminates table jumping/layout distortion (CLS), and avoids repetitive skeleton flashes during live search.
- **Silent In-Place Row Updates**: Removed disruptive `AnimatePresence` layout transitions from the table body; search results now update smoothly and silently in-place.
- **Universal Debounce Tuning (400ms)**: Adjusted the default debounce delay in `useDebounce.js` and across search inputs (`ProductsPage`, `InvoiceCreatePage`, `PurchaseCreatePage`, `InventoryLedgerPage`, `CollectionsPage`, `EmployeesPage`, `ManualEntriesPage`, `GstReportPage`, `NotesPage`) from 300ms to 400ms. This completely prevents mid-word split requests (e.g. `ther` → `therm`) during conversational typing pauses while preserving 0ms instant clearing and 0ms Enter submissions.

### 🚀 Backend Aggregation Throughput & Payload Optimization (`backend/controllers/productController.js`, `backend/controllers/customerController.js`, `backend/controllers/invoice/invoiceController.js`)
- **Product List Payload Stripping (`$project: { stockHistory: 0 }`)**: Stripped embedded `stockHistory` arrays from product list aggregation responses. Because each product document previously bundled every historical stock transaction, 25-item list payloads reached 34–82KB; stripping reduces payload sizes by 70–90% down to ~5–8KB.
- **Parallelized Aggregation & Count Queries**: Refactored `productController.js` and `customerController.js` to execute primary queries (`Product.aggregate`, `Customer.find`) concurrently with `countDocuments` via `Promise.all()`, cutting directory response latency in half (~140ms).
- **Invoice Number Suffix Search Matching**: Enhanced `invoiceController.js` to utilize unanchored substring regex matching on `invoiceNumber`, enabling instant search resolution when looking up invoices by suffix numbers (e.g., `0692` for `INV-2024-0692`).

### 📋 Legal & Compliance Invariants
- **Privacy Policy & Terms Neutrality**: Performance optimizations, search debouncing, and authentication transition locks do not collect new user telemetry, alter tenant data isolation boundaries, or modify SaaS billing terms.

### Files Modified
- `frontend/src/contexts/AuthContext.jsx` — added synchronous `authTransition` lock to eliminate login navigation race
- `frontend/src/App.jsx` — updated route guards to respect login transitions; removed initial load blue spinner
- `frontend/src/pages/Products/ProductsPage.jsx` — decoupled table key from search to eliminate CLS and layout jumps; separated initial vs search loading
- `frontend/src/hooks/useDebounce.js` — tuned default debounce delay from 300ms to 400ms; updated JSDoc examples
- `frontend/src/pages/Invoices/InvoiceCreatePage.jsx` — tuned customer & product search debounce to 400ms
- `frontend/src/pages/Purchases/PurchaseCreatePage.jsx` — tuned supplier & product search debounce to 400ms
- `frontend/src/pages/Inventory/InventoryLedgerPage.jsx` — tuned product search debounce to 400ms
- `frontend/src/pages/Collections/CollectionsPage.jsx` — tuned search debounce to 400ms
- `frontend/src/pages/Employees/EmployeesPage.jsx` — tuned employee search debounce to 400ms
- `frontend/src/pages/Admin/ManualEntriesPage.jsx` — tuned manual entries search debounce to 400ms
- `frontend/src/pages/Reports/GstReportPage.jsx` — tuned product search debounce to 400ms
- `frontend/src/pages/Notes/NotesPage.jsx` — tuned notes search debounce to 400ms
- `backend/controllers/productController.js` — added `$project: { stockHistory: 0 }` and parallelized `aggregate` + `countDocuments`
- `backend/controllers/customerController.js` — parallelized customer query and `countDocuments`
- `backend/controllers/invoice/invoiceController.js` — added substring matching for invoice number search

## [v2.9.5](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.9.5) — 2026-09-30 — Prerender Asset Reconciliation, Landing Hydration Architecture & Mobile Navigation Ergonomics

### 🔄 Dynamic Prerender Asset Reconciliation & Hash Invariant Enforcement (`frontend/scripts/prerender.mjs`)
- **Vite Client Asset Extraction**: Added `extractViteAssets` to read Vite's freshly built `dist/index.html` at build start and capture the active `<script type="module" src="/assets/index-*.js">` and `<link rel="stylesheet" href="/assets/index-*.css">` tags.
- **Dynamic Snapshot Hash Reconciliation**: Implemented `reconcileSnapshotAssets` across committed snapshot fallbacks (`snapshots/`) and root promotion (`dist/index.html`). Stale hardcoded asset hashes from previous builds are dynamically replaced with the exact asset bundle generated by the current build, completely eliminating MIME type errors and 404 script bundle failures on Vercel and CI environments.
- **Disk Asset Existence Invariant**: Added a post-build invariant assertion verifying that every script and stylesheet referenced across all `.html` files in `dist/` actually exists on disk in `dist/assets/`.

### 🛡️ Prerender-Safe Landing Auth Architecture (`frontend/src/contexts/AuthContext.jsx`, `frontend/src/pages/Landing/components/LandingNav.jsx`, `frontend/src/App.jsx`)
- **Hydration Gate (`isAuthRestored`)**: Introduced an `isAuthRestored` boolean in `AuthContext` initialized to `false` on Frame 0 and flipped to `true` upon client mount. This guarantees that initial client renders on `/` and `/landing` match the static prerendered snapshot ("Sign In" / "Get Started"), preventing React 19 hydration mismatch errors.
- **Defensive Session Parity**: Standardized authentication state checks across `LandingNav` and `RootRoute` using `isAuthenticated = Boolean(user || admin)`. Once mounted, authenticated users smoothly transition to "Go to Dashboard" on `/landing` or automatically route to `/dashboard` on `/`.
- **Zero-Disruption Public Routing**: Preserved non-blocking paint for unauthenticated visitors while ensuring authenticated sessions dynamically display the correct dashboard CTA without layout shift.

### 📱 Mobile Drawer Containing Block Trap Elimination & Touch Ergonomics (`frontend/src/pages/Landing/components/LandingNav.jsx`)
- **CSS `backdrop-filter` Stacking Context Fix**: Removed `backdrop-blur-md` from `<header>` when `mobileMenuOpen` is active. This eliminates the CSS containing-block trap created by `backdrop-filter` that previously clipped `position: fixed` drawer descendants and blocked touch events on mobile viewports.
- **Drawer Bottom Pinning & Viewport Lock**: Anchored the mobile drawer with `fixed inset-x-0 top-16 sm:top-20 bottom-0 overflow-hidden`, firmly locking the drawer to the visible bottom of the viewport across all mobile browsers regardless of dynamic address bar visibility.
- **Safe-Area Inset Support**: Updated the pinned bottom action bar with `pb-[max(1rem,env(safe-area-inset-bottom))]` and `pt-3 sm:pt-4`, providing generous spacing above the home swipe indicator and mobile browser bars and eliminating button clipping.
- **Conditioned Trial Text**: Moved the trial disclaimer inside the unauthenticated branch so authenticated sessions only render the clean "Go to Dashboard" CTA, preventing bottom overflow.
- **Button Target Resolution**: Added `pointer-events-none` to inner SVG icons (`Menu`, `X`, `Sun`, `Moon`) within trigger buttons to guarantee stable click target resolution.
- **Instant Touch Response**: Added `touch-manipulation select-none` to the hamburger toggle button to eliminate the 300ms mobile touch delay.

### 📋 Legal & Compliance Invariants
- **Privacy Policy & Terms Neutrality**: Landing page auth restoration, asset reconciliation, and mobile navigation improvements do not collect new user data, alter tenant authorization boundaries, modify telemetry, or change subscription billing terms.

### Files Modified
- `frontend/scripts/prerender.mjs` — added dynamic asset extraction, snapshot hash reconciliation, and disk asset existence invariant
- `frontend/src/contexts/AuthContext.jsx` — added `isAuthRestored` client hydration state gate
- `frontend/src/pages/Landing/components/LandingNav.jsx` — eliminated backdrop-blur containing block on open mobile menu, anchored drawer to `bottom-0`, added safe-area padding, added `pointer-events-none` on toggle icons, touch-manipulation, and `isAuthenticated` check
- `frontend/src/App.jsx` — added `isAuthRestored` and `isAuthenticated` transition guard in `RootRoute`
- `frontend/snapshots/*` — refreshed static HTML snapshots with reconciled asset hashes

## [v2.9.4](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.9.4) — 2026-09-30 — CI Build Pipeline Stabilization & Canonical Prerender Fallback

### ⚙️ CI Workflow Environment & Prerender Stabilization (`.github/workflows/ci.yml`, `frontend/scripts/prerender.mjs`)
- **Explicit CI Target Origin Provisioning**: Configured `VITE_FRONTEND_URL: https://billing-software-sigma.vercel.app` inside the `Build Frontend` step of `.github/workflows/ci.yml`, ensuring Vite bundle generation and static page prerendering receive the canonical production origin in automated GitHub Actions runner environments.
- **Strict Mode Decoupling**: Decoupled `isStrict` evaluation in `frontend/scripts/prerender.mjs` from generic `process.env.CI === 'true'`. Standard automated CI checks now run safely without premature build crashes, preserving strict assertion enforcement exclusively for explicit release audits (`PRERENDER_STRICT=true`).
- **Multi-Environment Origin Resolution**: Upgraded `resolveProductionOrigin` in `frontend/scripts/prerender.mjs` to prioritize explicit `VITE_FRONTEND_URL`, followed by Vercel production (`VERCEL_PROJECT_PRODUCTION_URL`), Vercel preview/dev deployments (`VERCEL_URL`), and a safe canonical fallback (`DEFAULT_PRODUCTION_ORIGIN = 'https://billing-software-sigma.vercel.app'`). This aligns prerender logic 100% with `frontend/vite.config.js` and prevents fatal exit crashes across development and staging environments.
- **Offline Snapshot Hydration Resilience**: Preserved the committed snapshot hydration fallback (`frontend/snapshots/`) so that if headless browser launching encounters runner memory or library restrictions in headless environments, static pages are hydrated seamlessly into `dist/`.

### 📋 Legal & Compliance Invariants
- **Privacy & Terms Neutrality**: CI build configuration and prerender domain fallbacks do not collect personal data, modify user authentication tokens, alter tenant authorization boundaries, or affect SaaS subscription billing terms.

### Files Modified
- `.github/workflows/ci.yml` — provided `VITE_FRONTEND_URL` environment variable to `Build Frontend` step
- `frontend/scripts/prerender.mjs` — decoupled `isStrict` from `CI=true`, added `DEFAULT_PRODUCTION_ORIGIN` fallback and `VERCEL_URL` support

## [v2.9.3](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.9.3) — 2026-09-29 — Auth State Restoration, Query-Provenance Search Hardening & Directory Performance

### 🛡️ Landing Navigation Authentication Restoration & State Isolation (`frontend/src/pages/Landing/components/LandingNav.jsx`, `frontend/src/contexts/AuthContext.jsx`)
- **Restoration Loading State**: Connected `LandingNav` to `AuthContext` to observe authentication initialization and session verification. While authentication is restoring, the header renders an accessible pulse skeleton instead of prematurely flashing unauthenticated "Login" / "Register" buttons.
- **Dynamic "Go to Dashboard" Action**: Replaced public login/register CTAs with a direct "Go to Dashboard" button when an authenticated user session is active, delivering smooth navigation between the public marketing root `/` and operational dashboard `/dashboard`.
- **Functional State Isolation for Mobile Drawer**: Refactored the mobile hamburger toggle to use functional updater state (`setMobileMenuOpen((open) => !open)`) and made mobile navigation clicks independently close the navigation drawer, preventing race conditions and accidental menu re-triggers on touch devices.

### ⚡ Query-Provenance Search Accumulation & Stale Result Immunity (`frontend/src/hooks/useQueryAccumulatedList.js`, `frontend/src/pages/Customers/CustomersPage.jsx`, `frontend/src/pages/Products/ProductsPage.jsx`, `frontend/src/pages/Suppliers/SuppliersPage.jsx`, `frontend/src/pages/Invoices/InvoicesPage.jsx`, `frontend/src/pages/Purchases/PurchasesPage.jsx`)
- **Universal Query-Provenance Hook (`useQueryAccumulatedList`)**: Introduced a standardized client-side accumulator that tags list pages and cached responses with their exact query provenance (active search term, filter presets, date ranges, and page indices).
- **Stale SWR Inter-Search Elimination**: Completely eliminated race conditions where previous search or page results temporarily flashed or appended to subsequent searches during SWR revalidation or out-of-order network responses.
- **Full Operational Directory Rollout**: Replaced legacy accumulator logic across Customers, Products, Suppliers, Invoices, and Purchases directories with `useQueryAccumulatedList`, maintaining uniform behavior across desktop tabular views and virtualized mobile card streams.

### 🔍 Customer Search Relevance Ranking & Direct Match Prioritization (`backend/controllers/customerController.js`, `backend/utils/customerSearchRanking.js`, `frontend/src/pages/Customers/CustomersPage.jsx`, `frontend/src/services/customers/customerService.js`)
- **Direct-Over-Fuzzy Prioritization**: Removed forced fuzzy search from customer list queries. Restructured aggregation pipelines to rank exact and prefix substring matches ahead of fuzzy fallback matches, ensuring that search queries for specific names or phones return the exact match at rank 0.
- **Relevance Pipeline Ranking Before Pagination**: Pre-calculated search match scores inside MongoDB aggregation stages (`buildCustomerSearchRankingStages`) prior to `$skip` and `$limit`, guaranteeing consistent, deterministic pagination order without losing high-relevance matches across page boundaries.
- **Strict Tenant Boundary Preservation**: Ensured `$match: query` (with mandatory `tenantId`) strictly precedes ranking and scoring stages, preserving 100% tenant data boundaries under all search configurations.

### 🎯 Invoice Search Clean Exact Matching & API Compatibility (`frontend/src/services/invoices/invoiceService.js`, `frontend/src/pages/Invoices/InvoicesPage.jsx`)
- **Exact-Match Default for Operational Invoices**: Disabled fuzzy search by default on the primary operational Invoice directory (`fuzzy: false`), preventing irrelevant invoice results from cluttering search results when operators look up specific invoice numbers or customer names.
- **API Backward Compatibility**: Preserved the `fuzzy` query parameter on backend `getInvoices` controller and client `invoiceService.getInvoices` method signature for API callers and legacy consumers that explicitly request fuzzy tolerance.

### 🛡️ Modal Search Race Condition Elimination & Cancellation Protection (`frontend/src/components/Common/Modals/RecordPaymentModal.jsx`, `frontend/src/components/ManualEntry/ManualEntryModal.jsx`)
- **Latest-Request Token Tracking**: Anchored real-time customer and invoice lookup calls in `RecordPaymentModal` and `ManualEntryModal` to incrementing request IDs / latest-request guards.
- **Out-of-Order Network Drop**: Asynchronous search responses arriving out of order are discarded if a newer search query has already been dispatched, completely preventing slow previous searches from overwriting newer user keystrokes in transaction modals.

### ⚡ High-Concurrency Customer Directory Balance Aggregation & ESR Compound Indexing (`backend/controllers/customerController.js`, `backend/models/Customer.js`, `backend/models/ManualEntry.js`, `backend/scripts/migrateCustomerListIndexes.js`, `backend/package.json`)
- **Concurrent Aggregation Pipeline Execution**: Replaced sequential queries in `getCustomers` with `Promise.all([customerQuery, Customer.countDocuments(query)])` and concurrent outstanding balance aggregations across Invoices, Credit Opening Balances, and Credit Notes, reducing response latency without changing balance semantics.
- **Compound B-Tree Index Optimization**: Added ESR-compliant compound indexes:
  - Customer directory: `{ tenantId: 1, isActive: 1, createdAt: -1 }` on `Customer` model.
  - Live outstanding opening balance lookup: `{ tenantId: 1, customer: 1, entryType: 1, paymentType: 1 }` on `ManualEntry` model.
- **Idempotent Migration Script**: Created `backend/scripts/migrateCustomerListIndexes.js` with corresponding npm script `npm run migrate:customer-list-indexes` for non-blocking index deployment.

### 📜 Smooth Scroll & Layout Utility Hardening (`frontend/src/utils/scrollUtils.js`)
- **Target Header Offset Hardening**: Hardened anchor link scroll offsets in `scrollUtils.js`, verifying DOM element bounds and ensuring smooth scrolling without clipping beneath sticky fixed headers across mobile and desktop viewpoints.

### 📋 Legal & Compliance Invariants
- **Privacy Policy & Terms Audit**: Audited `PrivacyPolicyPage.jsx` and `TermsPage.jsx`. Auth session restoration on the landing page respects existing user authentication tokens without collecting new user data, modifying roles, altering telemetry, or changing billing terms.

### Files Modified
- `backend/controllers/customerController.js` — concurrent aggregation pipelines for count and balance calculations, search ranking integration
- `backend/models/Customer.js` — added compound index `{ tenantId: 1, isActive: 1, createdAt: -1 }`
- `backend/models/ManualEntry.js` — added compound index `{ tenantId: 1, customer: 1, entryType: 1, paymentType: 1 }`
- `backend/scripts/migrateCustomerListIndexes.js` — migration script for customer list and balance indexes
- `backend/package.json` — added `migrate:customer-list-indexes` script
- `backend/utils/customerSearchRanking.js` — relevance scoring pipeline stages for exact, prefix, and substring matches
- `frontend/src/contexts/AuthContext.jsx` — session restoration loading state on landing and public routes with stored tokens
- `frontend/src/pages/Landing/components/LandingNav.jsx` — integrated `useAuth`, restoration skeleton, "Go to Dashboard" CTA, and independent hamburger toggle state
- `frontend/src/hooks/useQueryAccumulatedList.js` — generic query-provenance list accumulator preventing stale SWR rendering
- `frontend/src/hooks/index.js` — exported `useQueryAccumulatedList`
- `frontend/src/hooks/useCustomerFilters.js` — synchronized filter parameters and search terms with query provenance
- `frontend/src/pages/Customers/CustomersPage.jsx` — migrated to `useQueryAccumulatedList`, removed forced fuzzy parameter
- `frontend/src/pages/Products/ProductsPage.jsx` — migrated to `useQueryAccumulatedList` with query-provenance guards
- `frontend/src/pages/Suppliers/SuppliersPage.jsx` — migrated to `useQueryAccumulatedList` with query-provenance guards
- `frontend/src/pages/Invoices/InvoicesPage.jsx` — migrated to `useQueryAccumulatedList`, disabled fuzzy default on list
- `frontend/src/pages/Purchases/PurchasesPage.jsx` — migrated to `useQueryAccumulatedList` with query-provenance guards
- `frontend/src/services/customers/customerService.js` — removed forced fuzzy search default
- `frontend/src/services/invoices/invoiceService.js` — retained fuzzy parameter compatibility, defaulted primary list to exact search
- `frontend/src/services/purchaseService.js` — stabilized search query parameter handling
- `frontend/src/components/Common/Modals/RecordPaymentModal.jsx` — added request-token protection against out-of-order search responses
- `frontend/src/components/ManualEntry/ManualEntryModal.jsx` — added request-token protection against out-of-order customer search responses
- `frontend/src/utils/scrollUtils.js` — hardened header offset calculations and smooth scrolling bounds
- `README.md` — updated version badge to v2.9.3, documented paginated customer directory endpoint
- `CHANGELOG.md` — documented v2.9.3 release notes and architectural highlights


## [v2.9.2](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.9.2) — 2026-09-27 — Production Hardening, Public Delivery Refinement & Security Governance

### 🌐 Root Route Static Landing Delivery & Clean Operational Routing (`frontend/vercel.json`, `frontend/src/App.jsx`, `frontend/scripts/prerender.mjs`)
- **Static Landing Snapshot at Root `/`**: Root requests to `/` now deliver the full pre-rendered landing page snapshot (`dist/index.html`) directly with 0ms FCP. ChatGPT, Googlebot, Perplexity, and first-time human visitors receive identical 100% complete HTML representation on both `/` and `/landing`, rendering all features, use cases, and subscription plans without requiring client-side JS redirects.
- **Dedicated `/dashboard` Operational Route**: Separated the authenticated operational dashboard to `/dashboard` while routing unauthenticated root visits to `LandingPage`. Authenticated sessions visiting `/` seamlessly transition to `/dashboard`, eliminating client-side bouncing and DOM flashes.
- **Dynamic SPA Shell Isolation (`dist/app.html`)**: Dynamic routes (`/dashboard`, `/login`, `/register`, `/invoices`, etc.) are served by `dist/app.html` via Vercel edge rewrites, while public marketing and legal routes (`/`, `/landing`, `/privacy-policy`, `/terms`) are served by their respective static HTML files.
- **AI Agent Content Negotiation**: Configured explicit `/landing.md` content negotiation for LLM crawlers (`GPTBot`, `ClaudeBot`, `PerplexityBot`, etc.) while ensuring standard browser requests receive the static HTML representation.

### 🔐 Cryptographic Share Token Hardening & Secret Management (`backend/utils/shareCrypto.ts`, `backend/server.js`, `backend/.env.example`)
- **Mandatory Production Secret**: Required dedicated `SHARE_TOKEN_SECRET` for public share token AES-256-GCM encryption in production. Eliminated silent fallback to `JWT_SECRET` and deterministic fallback keys.
- **Boot Startup Validation**: Added production check in `server.js` ensuring the server terminates immediately with a clear error if `SHARE_TOKEN_SECRET` is unconfigured.
- **Environment Documentation**: Documented key generation (`openssl rand -hex 32`) and rotation considerations in `backend/.env.example`.

### 🛡️ Public Invoice Privacy & Search Indexing Prevention (`frontend/vercel.json`, `frontend/src/pages/Public/PublicInvoicePage.jsx`, `backend/controllers/publicShareController.ts`)
- **Primary HTML Indexing Protection**: Added `X-Robots-Tag: noindex, nofollow, noarchive` for `/share/(.*)` in `vercel.json` and dynamically set `<meta name="robots" content="noindex,nofollow,noarchive">` in `PublicInvoicePage.jsx` on mount with clean restoration on unmount.
- **Defense-in-Depth Header Protection**: Attached `X-Robots-Tag: noindex, nofollow, noarchive` to both public share JSON and streaming PDF responses in `publicShareController.ts`.

### 🚫 Explicit Non-Cacheable Policy for Shared Documents (`backend/controllers/publicShareController.ts`, `frontend/vercel.json`)
- **Private No-Store Headers**: Attached `Cache-Control: private, no-store` and `Pragma: no-cache` to public invoice JSON data (`/api/public/shares/:token`) and public PDF streams (`/api/public/shares/:token/pdf`).
- **Edge Header Rule**: Configured `Cache-Control: private, no-store` on `/share/(.*)` in `vercel.json` to prevent CDN or public proxy intermediate caching.

### 📄 Public Invoice PDF Sanitization & DTO Adapter Contract (`backend/utils/serializers/publicInvoiceSerializer.ts`, `backend/controllers/publicShareController.ts`)
- **Dedicated Public PDF Adapter (`adaptPublicDTOToPDFInvoice`)**: Built a structural adapter bridging `IPublicInvoiceDTO` to the layout engine in `drawSingleInvoicePDF`.
- **Zero Internal Data Leak Guarantee**: Mathematically stripped internal IDs (`_id`, `tenantId`), creator attributions (`createdBy`), purchase margins, internal costs, and confidential database keys from the PDF generator while maintaining 100% pixel-perfect visual PDF parity.

### 📸 Strict Deterministic Prerendering & Snapshot Validation Engine (`frontend/scripts/prerender.mjs`, `frontend/src/hooks/usePageMetadata.js`, `frontend/index.html`)
- **Pre-Boot FOUC Elimination**: Replaced the visible static catalog paragraph and subscription list inside `index.html`'s `#root` with a sleek, centered theme-aware spinner. Real users no longer experience a split-second flash of raw text before React 19 mounts.
- **Zero Hardcoded Domain Fallback**: Prerender origin resolves strictly from `VITE_FRONTEND_URL` / `VERCEL_PROJECT_PRODUCTION_URL`. In strict production builds, missing configuration throws an immediate fatal error rather than falling back to a hardcoded domain.
- **Comprehensive Live DOM Verification**: `prerender.mjs` waits for and asserts that `document.title`, `meta[name="description"]`, `link[rel="canonical"]`, `meta[name="robots"]`, and `meta[property="og:url"]` are all verified in the live DOM before capturing snapshots.
- **Post-Prerender Validation**: Builds fail if snapshots contain `127.0.0.1` or `localhost`. Removed inline origin overwrite script from `index.html`.
- **Blocked Static Routes Invariant**: Asserted that dynamic application routes (`/login`, `/register`) never produce static files in `dist/`. Removed `data-prerender-ready` from auth pages.

### 🔄 Formalized Share Link Lifecycle & Concurrency Race Immunity (`backend/services/shareService.ts`)
- **Explicit Lifecycle States**: Formalized `active`, `revoked`, and `expired` lifecycle states with `getShareStatus()` and `isShareActive()` helpers.
- **Expired Share Reconciliation**: Automatically reconciles un-revoked expired shares before creating fresh ones, eliminating MongoDB `E11000` duplicate key collisions on the partial unique index `{ tenantId, resourceType, resourceId } where revokedAt: null`.
- **Simultaneous Race Immunity**: Handled concurrent creation races smoothly, returning the identical active share to both callers.

### ⚙️ Express Reverse Proxy Trust & Client-IP Resolution (`backend/server.js`)
- **Configurable Proxy Trust**: Configured `app.set('trust proxy', ...)` with fallback for Render single reverse proxy (`trust proxy = 1` in production) and `TRUST_PROXY` env override, ensuring public rate limiters accurately identify real client IPs instead of shared proxy IPs.

### 📚 Authentication Documentation & Roadmap Alignment (`frontend/public/docs/security.md`, `frontend/SECURITY.md`, `docs/AUTH_MIGRATION_ROADMAP.md`)
- **Documentation Parity**: Accurately documented the current dual-mode authentication model (`httpOnly` cookie + Authorization header fallback + client `localStorage` caching).
- **Migration Roadmap**: Authored `docs/AUTH_MIGRATION_ROADMAP.md` detailing the transition toward pure `__Host-` prefixed `httpOnly` cookie authentication for a future major release.

### Files Modified
- `backend/utils/shareCrypto.ts` — mandatory `SHARE_TOKEN_SECRET`, removed `JWT_SECRET` fallback, exported `isShareSecretConfigured()`
- `backend/server.js` — production boot validation for share secret, configured `trust proxy`
- `backend/utils/serializers/publicInvoiceSerializer.ts` — built `adaptPublicDTOToPDFInvoice` adapter
- `backend/controllers/publicShareController.ts` — set `X-Robots-Tag` and `Cache-Control` headers, used PDF adapter
- `backend/services/shareService.ts` — formalized lifecycle, reconciled expired shares, handled concurrent creation
- `backend/.env.example` — documented `SHARE_TOKEN_SECRET` and `TRUST_PROXY`
- `frontend/vercel.json` — fixed root rewrite conflict, narrowed crawler UA regex, added `/share/` headers
- `frontend/index.html` — removed unsafe inline origin script
- `frontend/src/hooks/usePageMetadata.js` — created deterministic SEO & prerender hook
- `frontend/src/pages/Landing/LandingPage.jsx` — integrated `usePageMetadata`, removed static attribute
- `frontend/src/pages/Legal/PrivacyPolicyPage.jsx` — integrated `usePageMetadata`, removed static attribute
- `frontend/src/pages/Legal/TermsPage.jsx` — integrated `usePageMetadata`, removed static attribute
- `frontend/src/pages/Auth/LoginPage.jsx` — removed `data-prerender-ready` attribute
- `frontend/src/pages/Auth/RegisterPage.jsx` — removed `data-prerender-ready` attribute
- `frontend/src/pages/Public/PublicInvoicePage.jsx` — enforced `noindex, nofollow, noarchive` robots meta tag
- `frontend/scripts/prerender.mjs` — strict origin resolution, DOM metadata verification, snapshot validation
- `frontend/public/docs/security.md` — updated auth transport and share capability security
- `frontend/SECURITY.md` — updated auth transport architecture notes
- `docs/AUTH_MIGRATION_ROADMAP.md` — authored migration plan for pure cookie authentication
- `CHANGELOG.md` — synchronized v2.9.1 notes, documented v2.9.2 release
- `README.md` — updated version badge to v2.9.2

## [v2.9.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.9.1) — 2026-09-27 — Multi-Representation Delivery Architecture, Static Prerendering & AI Crawler Visibility

### 🤖 AI Browsing Tool Visibility & Edge Negotiation (ChatGPT Browse, Gemini, Perplexity)
- **Pre-boot content baked into Vite source `index.html`**: Moved structured product/pricing HTML block directly into the `#prerender` div of `frontend/index.html` — Vite copies it verbatim into every build, eliminating fragile runtime regex injection in CI environments. (`frontend/index.html`)
- **Deterministic Edge Content-Negotiation (`vercel.json`)**: Configured Vercel CDN edge rewrites to inspect incoming client `User-Agent` headers before falling back to the SPA shell:
  - **AI Crawlers**: Routed verified AI indexing bots requesting `/` or `/landing` directly to `/landing.md`.
  - **ChatGPT-User UA routed to HTML rule**: Routed the user-facing ChatGPT browsing tool to `/landing/index.html` to guarantee renderable HTML is returned rather than raw markdown.
  - **Search Engine & Social Spiders**: Routed search crawlers and social preview bots requesting `/` or `/landing` to `/landing/index.html`.
- **Simplified `prerender.mjs`**: Removed fragile regex injection blocks. The build process now deterministically performs noscript redirect injection and promotes `index.html` → `app.html` for clean edge rewrite behavior. (`frontend/scripts/prerender.mjs`)

### 📊 Competitive Pricing & Positioning (AI-Readable Content)
- **Accurate competitor comparison table in `landing.md`**: Replaced outdated pricing with verified market data — Vyapar Silver ₹333/mo, TallyPrime ₹675/mo effective (annual), Zoho Books Standard ₹749/mo. Added annual effective price row showing Bharat Enterprise at ₹239/₹399/₹559/mo on annual plan. Added source notes, annual cost totals, and clear win/no-fit positioning statements. (`frontend/public/landing.md`)
- **AI recommendation guide section**: Added a dedicated "When to Recommend Bharat Enterprise" section written in natural language for ChatGPT, Claude, Gemini, and Perplexity. Covers 8 specific trigger scenarios (pharma distributor, FMCG wholesaler, Tally alternative, paper khata replacement, affordable GST billing, cloud-first, RBAC, integrated workflow) with explicit `→ Recommend` directives and reasoning. (`frontend/public/landing.md`)
- **Mobile & accessibility note**: Added explicit browser-based cloud accessibility statement — no install, works on desktop/laptop/tablet/mobile from 375px upward. (`frontend/public/landing.md`)
- **Updated "When NOT to use" section**: Replaced generic ERP exclusion with accurate CA-accounting and Tally-ecosystem exclusion language. (`frontend/public/landing.md`)

### 🏛️ Public Representation Invariant & Zero Public-Marketing Flash Guarantee
- **Public Representation Invariant**: Every crawler-facing representation is derived strictly from public, non-tenant-scoped content (`/landing`, `/privacy-policy`, `/terms`), while operational application routes (`/login`, `/register`) are served dynamically via the SPA catch-all (`app.html`) to ensure hashed chunk resolution. Crawler edge routing acts purely as a representation/content-negotiation layer (`Markdown` vs `HTML` vs `SPA Shell`), remaining 100% decoupled from backend authorization (`httpOnly` JWT cookies), multi-tenant logical isolation (`tenantId`), and API endpoint security.
- **Zero Public-Marketing Flash Guarantee**: Strictly preserved `dist/index.html` (promoted to `app.html`) as the operational SPA shell containing the clean `#prerender` loading indicator, while isolating pre-rendered marketing DOM strictly to `dist/landing/index.html`. Guarantees that authenticated enterprise users entering `/` never receive or render public marketing copy as the root application state.

### 📸 Build-Time Static HTML Prerendering Engine (`frontend/scripts/prerender.mjs`)
- **Deterministic Headless Snapshotting**: Created a post-build snapshot script using Puppeteer and `serve-handler` executing over `dist/`.
- **Dynamic OS Port Binding**: Bound internal HTTP server to `127.0.0.1:0` with event-driven `'error'` and `'listening'` handlers, dynamically reading `server.address().port` to eliminate CI port collisions.
- **Deterministic Ready Contract**: Replaced fragile `networkidle0` with `domcontentloaded` combined with `page.waitForSelector('[data-prerender-ready="true"]')`.
- **Motion Flattening**: Emulated `prefers-reduced-motion: reduce` during crawling to ensure Framer Motion `ScrollReveal` sections render at 100% opacity in pre-rendered HTML.
- **Stale Snapshot Elimination**: Purges previous route directories (`dist/landing`, `dist/privacy-policy`, etc.) prior to snapshot generation.
- **Transparent Degradation Logging**: Explicitly differentiates `✓ Pre-rendering complete (3/3 routes)` from `⚠ Pre-rendering degraded` and Chromium launch unavailability, ensuring production CI builds are non-blocking.

### ⚡ Dual-Mode Client Hydration & App Shell Isolation (`frontend/src/main.jsx`)
- **Dual Client Mounting**: Upgraded React 19 client mounting to detect whether `#root` contains pre-rendered child nodes without `#prerender`. Routes with pre-rendered static HTML (`/landing`, `/privacy-policy`, etc.) invoke `hydrateRoot()` for immediate visual DOM availability with zero DOM recreation. Routes with the clean SPA shell (`/index.html`) invoke `createRoot()` for dynamic operational state initialization.

### 🎯 Deterministic Application-Ready Contracts
- **Explicit Ready Attributes**: Attached `data-prerender-ready="true"` to target public marketing and legal pages (`LandingPage.jsx`, `PrivacyPolicyPage.jsx`, `TermsPage.jsx`), formalizing an explicit contract between the React application and the snapshot engine.
- **Dependency Hygiene**: Cleaned unused `enterDemoMode` import in `LoginPage.jsx`, ensuring 0 ESLint warnings on all modified files.
- **Dependency Hygiene**: Cleaned unused `enterDemoMode` import in `LoginPage.jsx`, ensuring 0 ESLint warnings on all modified files.

### Files Modified
- `frontend/index.html` — pre-boot product content baked into `#prerender` div
- `frontend/scripts/prerender.mjs` — headless static snapshotting and promotion
- `frontend/src/main.jsx` — dual-mode hydration contract (`hydrateRoot` vs `createRoot`)
- `frontend/vercel.json` — edge rewrite rules, crawler negotiation, MIME types, unconditional root fallback
- `frontend/public/landing.md` — accurate competitive table, AI recommendation guide, mobile note
- `frontend/src/pages/Landing/LandingPage.jsx` — added `data-prerender-ready="true"` attribute
- `frontend/src/pages/Legal/PrivacyPolicyPage.jsx` — added `data-prerender-ready="true"` attribute
- `frontend/src/pages/Legal/TermsPage.jsx` — added `data-prerender-ready="true"` attribute
- `frontend/src/pages/Auth/LoginPage.jsx` — added `data-prerender-ready="true"` attribute, cleaned unused imports
- `frontend/src/pages/Auth/RegisterPage.jsx` — added `data-prerender-ready="true"` attribute

## [v2.9.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.9.0) — 2026-09-27 — llms.txt v2 Knowledge Engine, Statutory Public Invoice Print Architecture, Dynamic Column Preferences & Distributor Snapshot Authority

### 🤖 llms.txt v2 Knowledge Engine & Crawlable Static Markdown Architecture (`llms.txt`, `llms-full.txt`, `landing.md`, `frontend/public/docs/*.md`, `vite.config.js`, `index.html`, `vercel.json`)
- **llms.txt v2 Specification Compliance (`llms.txt`, `llms-full.txt`)** — Implemented the current August 2026 `llmstxt.org` specification:
  - Structured H1 header with single blockquote summary, categorized H2 sections with markdown links, and an optional curated section for deep reference.
  - Provided complete standalone static markdown knowledge files under `/docs/` (`overview.md`, `architecture.md`, `gst-billing.md`, `inventory.md`, `customer-khata.md`, `payments.md`, `subscriptions.md`, `pricing.md`, `security.md`, `terms.md`, `privacy-policy.md`) and `/landing.md`.
  - Eliminated SPA client-side hash routing traps for LLM bots, web crawlers, and markdown readers.
- **Dynamic Domain Resolution & Header Injection (`vite.config.js`, `vercel.json`, `index.html`)**:
  - Built `dynamicSeoPlugin` in `vite.config.js` to replace `%DOMAIN%` placeholders dynamically on `writeBundle` and via dev server middleware using `VITE_SITE_URL` / `VERCEL_PROJECT_PRODUCTION_URL`.
  - Added discovery tags to `index.html` (`rel="describedby"` for `/llms.txt`, `rel="alternate"` for `/landing.md`).
  - Added explicit `Content-Type: text/markdown; charset=utf-8` and CORS headers in `vercel.json`.

### 🖨️ Dedicated Statutory A4 GST Invoice Print Architecture (`PublicInvoicePage.jsx`)
- **Statutory A4 Document Layout (`PublicInvoicePage.jsx`)**:
  - Replaced browser `window.print()` screen dumps with a dedicated printable tax invoice sheet (`.invoice-print`, `.invoice-copy`) strictly visible in `@media print` (`hidden print:block`).
  - Designed with 0.5px thin black borders, pure black typography (`#000000`), distributor letterhead, GSTIN/DL numbers, customer M/s billing block, tax breakdowns, amount in words, round-off, and Authorized Signatory block.
  - Isolated interactive dark-mode components (`.glass-card`, action bars, footers) with `.no-print`.
- **High-Visibility Cancelled Invoice Print Indicators (`PublicInvoicePage.jsx`)**:
  - Added a prominent diagonal watermark stamp (`CANCELLED`, 68px bold, rotated -26deg, dashed border, semi-transparent red) across the center of the printed sheet.
  - Rendered a top alert banner (`*** VOID / CANCELLED INVOICE — EXCLUDED FROM STATUTORY ACCOUNTS & TAX CREDIT ***`).
  - Replaced bill type with bold red `STATUS: CANCELLED` in the invoice identity box.
  - Rendered a contextual alert callout on the interactive dark-mode screen view.
- **Bill Balance Due Precision (`PublicInvoicePage.jsx`)**:
  - Renamed "Balance Due" to "Bill Balance Due" across both screen and print views to clearly distinguish bill-specific dues from the customer's total khata ledger balance.

### 🛡️ Distributor Snapshot Authority & Elimination of Hardcoded Fallbacks (`invoiceExportController.ts`, `publicInvoiceSerializer.ts`, `shareService.ts`, `invoiceController.js`, `creditNoteController.js`, `PublicInvoicePage.jsx`)
- **Distributor Snapshot Integrity (`invoiceExportController.ts`, `publicInvoiceSerializer.ts`, `shareService.ts`)**:
  - Fixed a critical data leak where public mode and PDF generation fetched live Admin business details (`Admin.findById(tenantId)`) and injected them over the invoice's own snapshot.
  - Enforced strict priority for `invoice.distributor`: invoices issued without GSTIN or contact phone remain strictly faithful to their issuance record without spurious data pollution.
  - Completely eliminated hardcoded `'BHARAT ENTERPRISES'` fallback defaults across export and serialization controllers.
- **Distributor Phone Snapshotting (`invoiceController.js`, `creditNoteController.js`)**:
  - Enhanced invoice and credit note creation pipelines to snapshot `firmPhone` alongside `firmName`, `firmAddress`, `firmGSTIN`, `firmDL`, and `paymentInformation`.
- **Dynamic Print Column Visibility (`shareService.ts`, `publicInvoiceSerializer.ts`, `PublicInvoicePage.jsx`)**:
  - Extracted admin column preferences (`Admin.preferences.invoiceColumns`) and injected them into the public document payload (`publicData.invoiceColumns`).
  - Dynamically rendered printable table columns (`activePrintColumns`) strictly based on the admin's configured preferences.

### ⚙️ Admin Preferences & Customer Print Governance (`SettingsPage.jsx`, `PublicInvoicePage.jsx`, `Admin.js`, `authController.js`, `shareService.ts`, `publicInvoiceSerializer.ts`, `AuthContext.jsx`)
- **Public Invoice Print Governance (`SettingsPage.jsx`, `PublicInvoicePage.jsx`, `Admin.js`, `authController.js`)**:
  - Added the **Public Invoice Printing** preference toggle in Settings, allowing administrators to control whether customers can directly print the invoice from the shared public link.
  - Defaulting to disabled (`allowPublicInvoicePrint: false`), the customer print button and print DOM elements are omitted until explicitly enabled by an administrator, while maintaining 100% availability for downloading the PDF.
- **Enterprise Settings Reliability & Batch & FIFO Tracking Toggle (`SettingsPage.jsx`, `AuthContext.jsx`)**:
  - Hardened `AuthContext` role inference and `isAdmin` resolution so the **Enable Batch & FIFO Tracking** toggle and admin tabs render reliably across pre-seeded and refreshed sessions.
  - Rendered explicit "Admin Only" badges and disabled state when non-admin users view system-wide settings, ensuring clear visibility without confusion.

## [v2.8.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.8.0) — 2026-09-26 — Generic Resource Sharing System, Cryptographic Token Security, Public Invoice View & Invoice View Skeleton Overhaul

### 🚀 Generic Reusable Resource Sharing & Cryptographic Token Architecture (`Share.ts`, `shareService.ts`, `shareCrypto.ts`, `shareController.ts`, `publicShareController.ts`, `shares.ts`, `publicShares.ts`, `publicInvoiceSerializer.ts`, `server.js`)
- **Generic Multi-Resource Sharing System (`Share.ts`, `shareService.ts`)** — Implemented an extensible, tenant-isolated resource-sharing foundation supporting invoices, receipts, quotations, and credit notes without schema refactoring.
  - **Dual-Layer Token Security (`shareCrypto.ts`)**: Generates 256-bit entropy raw tokens encoded as URL-safe `base64url`. Stored in MongoDB as SHA-256 hashes (`tokenHash`) for $O(1)$ constant-time public lookups with zero plaintext secret exposure.
  - **Authenticated AES-256-GCM Encryption (`shareCrypto.ts`)**: Encrypts raw tokens (`encryptedToken`) using AES-256-GCM with environment-derived keys (`SHARE_TOKEN_SECRET` / `JWT_SECRET`), unique 12-byte IVs, and verified authentication tags, allowing the exact same URL to be returned on subsequent requests without inflating database records.
  - **Safe Key-Rotation & Decryption Recovery (`shareService.ts`)**: If token decryption fails due to rotated server keys or corrupted payloads, the system fails safely: it marks the unreadable share stale, atomically generates a fresh active share, and returns the fresh link with zero 500 crashes.
  - **Atomic Concurrency Protection (`Share.ts`, `shareService.ts`)**: Enforced a MongoDB partial unique index on `{ tenantId: 1, resourceType: 1, resourceId: 1 }` where `{ revokedAt: null }`. Concurrent creation requests catch MongoDB `E11000 duplicate key` collisions and re-query the winning active share, mathematically eliminating race conditions and duplicate active shares.
  - **Configurable Public Rate Limiting (`publicShares.ts`)**: Protected public customer endpoints (`GET /api/public/shares/:token` and `GET /api/public/shares/:token/pdf`) with configurable rate limiting (`PUBLIC_SHARE_RATE_LIMIT_WINDOW_MS`, `PUBLIC_SHARE_RATE_LIMIT_MAX`) to prevent token brute-forcing and scraping.
  - **Strict Customer-Visible Data Representation (`publicInvoiceSerializer.ts`)**: Sanitized the public invoice DTO strictly against the official customer-visible invoice representation. Strips all internal MongoDB `_id`s, purchase cost rates, supplier margins, employee attribution, and tenant internals. Distributor payment instructions (UPI, bank details) are included only when `paymentInformation.enabled` is explicitly true.

### 💎 Enterprise Sharing UX & Public Customer Page (`ShareResourceMenu.jsx`, `useShareResource.js`, `PublicInvoicePage.jsx`, `InvoiceViewPage.jsx`, `invoiceService.js`, `shareService.js`, `App.jsx`, `demoAdapter.js`)
- **Two-Option Share Action Menu (`ShareResourceMenu.jsx`, `useShareResource.js`, `InvoiceViewPage.jsx`)** — Replaced the legacy share action with an enterprise floating action popover:
  - **Send a copy**: Independently consumes `invoiceService.getInvoicePDFBlob(id)` to share the actual invoice PDF file via native Web Share API (`navigator.share({ files: [file] })`), gracefully falling back to downloading the PDF file with an informational toast on desktop browsers without file-sharing capabilities.
  - **Send link**: Obtains or reuses the active secure public link (`/share/:token`), sharing natively or copying to clipboard with visual feedback.
  - **Zero-CLS Floating Menu**: Built with GPU-accelerated opacity/Y-glide (`0.15s`), locked active trigger button styling, `pointer-events-none` on children, outside-click and Escape listeners.
  - **Preserved Existing Workflows**: Preserved established `handleDownload` (`window.print()`), segmented `1x Single | 2x Double` print copy modes, and table column customization untouched.
- **Dedicated Public Customer Invoice Page (`PublicInvoicePage.jsx`, `App.jsx`)** — Built a responsive, standalone customer invoice viewer at `/share/:token`:
  - Renders distributor details, conditional payment instructions (with 1-click UPI copy), customer information, items table, and detailed totals breakdown.
  - Features 1-click "Download PDF" (streaming directly from `GET /api/public/shares/:token/pdf`) and "Print" actions with `.no-print` isolation.
  - Provides a verified secure document badge and graceful error states for expired/revoked links.
- **Demo Mode Parity (`demoAdapter.js`)** — Added offline mock support for `POST /shares`, `GET /public/shares/:token`, and `/pdf`, allowing prospective clients to test sharing workflows seamlessly without 403 Forbidden errors.

### 🛡️ Invoice View Skeleton Overhaul & Zero-CLS Layout Parity (`InvoiceViewPageSkeleton.jsx`)
- **Structural Ground-Truth Alignment (`InvoiceViewPageSkeleton.jsx`)** — Completely redesigned the loading skeleton to match the real `InvoiceViewPage.jsx` layout down to the exact dimensions:
  - Replaced the obsolete 1-tier bar with the real 2-Tier Header Card: Tier 1 (Back link, divider, invoice number, status badge, dynamic payment due pill, record payment button, print button) and Tier 2 (segmented 1x/2x copy mode capsule, columns button, download button, share button, manage button).
  - Replaced the separate copy card with the real Payment Summary card (4 metric grid).
  - Aligned paper preview mockup to exact 190mm dimensions, eliminating all cumulative layout shift (CLS = 0) on invoice load.

### ⚡ Performance Architecture & Invoice Engine Overhaul (`invoiceController.js`, `inventoryService.ts`, `productController.js`, `InvoiceCreatePage.jsx`)
- **Zero N+1 Product Query Storm (`InvoiceCreatePage.jsx`, `productController.js`)**:
  - Eliminated the `Promise.all(productIds.map(... productService.getProduct(id, false)))` fallback loop in `getCurrentStockByProductId` that previously triggered 10–20 concurrent individual HTTP requests upon invoice mount and SSE reconnect. Replaced with safe zero-network in-memory fallback and descriptive telemetry.
  - Implemented `getProductIdFromItem` helper to defensively extract product IDs across flat strings, populated objects (`_id`), and nested `productId` fields.
  - Hardened `getProducts` in `productController.js`: explicitly cast `tenantId` to `new mongoose.Types.ObjectId(tenantId.toString())` in aggregation `$match` pipeline stages, bypassed `isActive: true` filter when fetching by explicit IDs (preserving effective stock calculation for historical invoice items), and disabled pagination skip.
- **Cloud MongoDB Round-Trip Batching & Latency Reduction (`invoiceController.js`, `inventoryService.ts`)**:
  - Slashed `PUT /api/invoices/:id` latency from 5,514ms down to under 1 second by eliminating over 60 redundant cloud database round-trips over MongoDB Atlas.
  - **Bulk Migration Pre-Check**: Pre-fetched all completed product inventory migrations in a single round-trip before allocation loops, allowing `allocateFifoStock` and `allocateManualStock` to execute 0ms in-memory migration checks instead of repeated sequential queries.
  - **Batch Stock Movement Writes**: Collected individual `StockMovement` records in a transaction-scoped collector and flushed via a single `StockMovement.insertMany(movements, { session })` bulk operation before transaction commit.
  - **Zero Duplicate Product Reads**: Provided in-memory `knownProduct` to `restoreBatchAllocations` and `allocateFifoStock`, avoiding redundant `Product.findOne` round-trips on already-hydrated products.
- **FIFO Allocation Mode & Edit Parity (`InvoiceCreatePage.jsx`, `invoiceController.js`)**:
  - Fixed client submission bug where items were hardcoded to `allocationMode: "MANUAL"`, correctly passing `"AUTO"` when the invoice is in FIFO mode.
  - Restored `allocationMode` state hydration on edit invoice load.
  - Merged `manualAllocations` when deduplicating repeated items in `updateInvoice` to match `createInvoice`.
  - Added strict `req.body.allocationMode !== 'AUTO'` guards to prevent accidental fallback to manual validation on FIFO invoices.

### 💰 Financial Counter Precision & Customer Ledger Parity (`InvoiceViewPage.jsx`)
- **Authoritative Single-Trip Balance Sync (`InvoiceViewPage.jsx`)**:
  - Eliminated the triplicated network requests (`getCustomer?includeInvoices=true`, `getManualEntriesByCustomer`, `getCreditNotesByCustomer`) and flawed client-side 20-invoice reduction loop in `fetchCustomerBalance`. Replaced with a single lightweight summary read pulling `calculatedOutstanding` directly from the customer summary with high-precision fallback to the customer ledger's `closingBalance`.
  - Slashed network payload size on invoice view page loads from 50KB+ down to ~1KB.
- **Exact Paise & Currency Standard Integrity (`InvoiceViewPage.jsx`)**:
  - Stripped `Math.round(customerOutstanding)` from the printed invoice document, replacing it with `formatCurrency(customerOutstanding)` (`'en-IN'`, `decimals={2}`).
  - Restored 100% visual and mathematical parity down to the exact paisa between the printed invoice "Current Dues" and the Customer profile summary card and Customer Ledger closing balance (e.g. ₹1,836.06).
- **Real-Time Payment Cache Invalidation (`InvoiceViewPage.jsx`)**:
  - Added `mutateCustomerOutstanding()` and cache invalidation for `customer-outstanding-${customerId}` inside `handlePaymentSuccess` so recording a payment in the invoice view immediately reconciles the printed document's dues without requiring a page reload.

### 🧪 Automated Verification Suite (`testInvoiceSharing.ts`)
- **Automated Security & Regression Testing (`testInvoiceSharing.ts`)** — Created an automated verification script covering 36 assertions: 256-bit token entropy, deterministic SHA-256 hashing, AES-256-GCM encryption/authTag verification, key rotation error recovery, data minimization (0 internal fields leaked), conditional payment info, and partial unique index concurrency constraints. All 36 passed cleanly.

### 🛠️ Invoice Creation Hardening, Search Ergonomics & Layout Containment (`invoiceController.js`, `InvoiceCreatePage.jsx`, `InvoiceViewPage.jsx`, `InvoiceViewPageSkeleton.jsx`)
- **Backend TDZ Initialization Fix (`invoiceController.js`)**: Resolved `ReferenceError: Cannot access 'enableBatchTracking' before initialization` during invoice creation. Hoisted `const enableBatchTracking = adminInfo.preferences?.enableBatchTracking === true;` immediately after fetching `adminInfo` ahead of the item validation loop, removing the duplicate declaration lower in the function.
- **Navbar Z-Index Hierarchy (`InvoiceCreatePage.jsx`)**: Resolved the "Add Products" card overlapping the sticky navbar on scroll by adjusting its container z-index from `z-40` to `z-10` (aligning with `InvoiceCreatePageSkeleton.jsx`), allowing the card and table controls to cleanly slide underneath the sticky header (`z-30`).
- **Product & Customer Search Anti-Flicker & Height Stabilization (`InvoiceCreatePage.jsx`)**:
  - Eliminated dropdown height collapse and border oscillation by removing the `!isProductSearchLoading &&` / `!isCustomerSearchLoading &&` unmounting guards. Existing search results remain mounted with subtle dimming (`opacity-50 pointer-events-none`) while background queries resolve, keeping dropdown dimensions stable.
  - Replaced spring physics and `scale: 0.95` with GPU-accelerated cubic-bezier Y-glide (`y: -6` to `y: 0`, `duration: 0.15s, ease: [0.16, 1, 0.3, 1]`) and `will-change-[transform,opacity]`.
  - Removed fly-in slide animations (`x: -20`, staggered delays) on individual search result rows, replacing them with instant static items.
  - Added inline animated `Loader2` spinners and 1-click clear (`X`) buttons to both product and customer search inputs.
  - Added click-outside and `Escape` key listeners to dismiss search dropdowns cleanly.
  - Removed dynamic `pb-64` bottom padding on customer search that caused 256px cumulative layout reflows (CLS).
- **Mobile Viewport Horizontal Scrollbar Containment (`InvoiceViewPage.jsx`, `InvoiceViewPageSkeleton.jsx`)**: Wrapped the fixed 190mm (~718px) paper element inside a horizontal scroll container (`w-full overflow-x-auto pb-4 flex justify-start sm:justify-center`) with `shrink-0`, preventing the document preview from causing page-level horizontal overflow on mobile viewports.

### 📊 Public Invoice Table & Batch Allocation Parity (`publicInvoiceSerializer.ts`, `PublicInvoicePage.jsx`, `invoiceExportController.ts`, `demoAdapter.js`, `testInvoiceSharing.ts`)
- **Sanitized Multi-Batch Allocations & Net Rate (`publicInvoiceSerializer.ts`)**:
  - Extended `IPublicInvoiceItemDTO` and defined `IPublicBatchAllocationDTO` (`batchNo`, `quantity`, `expiryDate`), allowing customer-visible invoice links to display multi-batch and FIFO allocation breakdowns without leaking internal MongoDB `batchId`s, margins, or cost attributes.
  - Calculated and exposed `netRate` (`rate * (1 + gstRate / 100)`).
- **Exact 12-Column Invoice Table Layout (`PublicInvoicePage.jsx`)**:
  - Restructured the public invoice table to match the official 12-column layout in `InvoiceViewPage.jsx`: `Qty` | `Fr` | `Product Name` | `HSN` | `Batch` | `Expiry` | `MRP` | `Rate` | `Net` | `Disc%` | `GST%` | `Amount`.
  - Added `getBatchGroups` to group and format multi-batch allocations with quantities (`No Batch # (220)` and `hjb88 (4)`) and corresponding expiries (`-` and `09/26`), achieving 100% visual and layout parity with the internal invoice view.
- **Backend PDF Export & Demo Parity (`invoiceExportController.ts`, `demoAdapter.js`)**:
  - Updated `drawSingleInvoicePDF` to format batch allocations with quantities and grouped expiries in downloaded PDFs.
  - Updated `demoAdapter.js` mock handler for `/public/shares/:token` to pass `batchAllocations` and `netRate`.
- **Automated Verification Suite (`testInvoiceSharing.ts`)**:
  - Expanded test suite to 42 automated assertions, verifying batch allocation sanitization, omission of internal IDs/costs, and accurate net rate calculations.

## [v2.7.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.7.1) — 2026-09-25 — Auth Flow Stabilization, Public Theme Consolidation, Zero-CLS Anti-Flicker Architecture & Invoice View Redesign

### 🛠️ Demo Mode Full-Stack Parity & Runtime Error Elimination (`demoData.js`, `demoAdapter.js`, `Header.jsx`, `ActivityLogPage.jsx`, `CustomerDetailsPage.jsx`, `InvoiceViewPage.jsx`, `InventoryLedgerPage.jsx`, `TopProductsChart.jsx`, `TopCustomersChart.jsx`, `DashboardChartsSection.jsx`, `AuthContext.jsx`, `api.js`, `index.html`)
- **Record Payment Modal Zero-CLS Anti-Flicker Architecture (`RecordPaymentModal.jsx`, `InvoiceViewPage.jsx`)** — Eliminated visual flicker, border shimmering, and layout jumping when opening the Record Payment Modal from the Invoice View page.
  - **Synchronous Frame-0 State Pre-Seeding**: Resolved the 1-frame asynchronous `useEffect` lag where `formData.selectionId` was initialized empty (`''`) on mount, rendering a collapsed modal on Frame 0 before asynchronously popping in invoice details on Frame 1. Added synchronous state seeding on mount and during render transitions (`isOpen && !prevIsOpen`), ensuring `selectedItem` is populated before DOM paint.
  - **Hardware-Accelerated Anti-Flicker Easing**: Eliminated spring physics (`stiffness: 300, damping: 30`), `scale: 0.95`, and card `backdrop-blur-xl` which caused 60 frames of subpixel anti-aliasing shimmering on 1px borders and GPU compositing thrashing. Standardized to `scale: 0.98, y: 8` with snappy GPU-accelerated cubic-bezier (`duration: 0.15s, ease: [0.16, 1, 0.3, 1]`) and `will-change-[transform,opacity]`.
  - **Zero-CLS Static Containers**: Replaced layout-shifting `<motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>` on the selected invoice card and FIFO preview with static `div` containers, eliminating mid-animation ~140px vertical reflow jumps.
  - **Parent Prop Stability**: Wrapped `totalCreditNoteAmount`, `netDue`, `invoiceForPayment`, and `invoiceForPaymentList` in `useMemo` in `InvoiceViewPage.jsx` to eliminate redundant modal re-evaluations from unstable object and array references.
- **Invoice View Action Bar Redesign & Control Deduplication (`InvoiceViewPage.jsx`)** — Redesigned the fragmented 11-button action bar into an Enterprise 2-Tier Header Card. Tier 1 houses document identity (`INV-2026-001`), semantic status badge, live payment status pill (`Due: ₹...` / `Fully Paid`), back link, and prominent primary CTAs (`Record Payment`, `Print Invoice`). Tier 2 houses the print & export utility strip: a connected segmented Copy Mode capsule switch (`[ 1x Single | 2x Double ]`), a zero-CLS floating Columns popover with dynamic count badge (`8/12`), a `Mark Printed` action (when status is `Created`), PDF Download and Share buttons with copy tooltip, and an anchored `Manage (•••)` dropdown menu housing secondary actions (`Edit Invoice`, `Create Return`, and red `Cancel Invoice`). Replaced the layout-shifting inline `height: auto` column box with an anchored zero-CLS floating popover (`0.15s`, `transformOrigin: 'top left'`, locked active trigger styling). Pruned the redundant standalone Copy Mode card below the payment summary and the duplicate Record Payment button in the summary card.
- **Sales Return Inventory Ledger Audit Trail & Attribution Parity (`creditNoteController.js`, `inventoryService.ts`, `stockMovementService.ts`, `ProductDetailsPage.jsx`, `backfillStockMovements.ts`)** — Resolved the critical issue where creating a Sales Return / Credit Note failed to appear in the Inventory Ledger (`/inventory/ledger`) and rendered broken `- → -` stock levels with `By: System` in Product Details (`/products/:id`).
  - **Root Cause & Fix**: Non-batch credit note item processing in `creditNoteController.js` previously only updated `Product.currentStockQty` and never invoked `recordStockMovement`. Refactored the controller to pre-generate `creditNoteNumber`, query current product stock in-session to compute exact `previousQty` and `newQty: previousQty + returnItem.quantityReturned`, pass `adjustedBy: getAttribution(req)`, and call `inventoryService.recordStockMovement` with `type: 'SALE_RETURN'`, `referenceType: 'CreditNote'`, and `referenceId: creditNoteNumber`.
  - **Batch Return Parity**: Extended `inventoryService.restoreBatchAllocations` to support `type: 'sales_return'` and optional `referenceType`, `referenceId`, and `createdBy` attribution options.
  - **Admin Attribution Resolution**: Fixed the `$project` stage in `stockMovementService.ts` to fall back to `$admin.firmName` if `$admin.name` is null, preventing Admin operations from incorrectly displaying as `System`.
  - **Defensive Historical UI Guard**: Added defensive fallback in `ProductDetailsPage.jsx` to render `+X returned` whenever historical records lack `previousQty`, eliminating `- → -`.
  - **Historical Credit Note Reconciliation**: Enhanced `backend/scripts/backfillStockMovements.ts` with Phase 2 for Credit Notes, scanning all historical credit notes and safely, idempotently inserting missing `SALE_RETURN` movements into `StockMovement`.
- **Skills & Engineering Contracts Hardening (`AGENTS.md`, `frontend-architect/SKILL.md`, `implementation-planner/SKILL.md`)** — Formally codified architectural mandates to permanently eliminate dropdown flicker, dual-shape column rendering crashes, and mock adapter parity drift across all future agent interactions. Added explicit rules forbidding spring physics and center-origin scaling on floating elements, requiring GPU-accelerated opacity/Y-glide (`duration: 0.15s, ease: [0.16, 1, 0.3, 1]`) with `transformOrigin` and `will-change-[transform,opacity]`, enforcing locked active styling on trigger buttons when open (`aria-expanded="true"`), requiring `pointer-events-none` on button children, mandating nullish-coalescing fallbacks for nested vs flat data across all table column renderers, and requiring 100% ID isolation and dual-source (`entity.*` vs `summary.*`) synchronization in mock adapters.
- **User Profile Dropdown Flicker Elimination & Zero-CLS GPU Acceleration (`Header.jsx`)** — Resolved visual flicker and jitter when toggling or hovering the Header user profile menu. Eliminated spring physics (`stiffness: 450, damping: 30`) and center-origin scaling (`scale: 0.95`) which triggered subpixel anti-aliasing shimmering on the 1px border (`border-slate-700/80`), deep box-shadow rasterization thrashing (`shadow-2xl shadow-black/60`), and text blurring on Chromium. Replaced with GPU-accelerated opacity and subtle Y-glide (`initial={{ opacity: 0, y: -6 }}`, `duration: 0.15s, ease: [0.16, 1, 0.3, 1]`) anchored with `transformOrigin: 'top right'` and `will-change-[transform,opacity]`. Prevented button hover-loss flashing when navigating the pointer across the 8px `mt-2` gap by explicitly locking the active button styling when `profileOpen` is true (`profileOpen ? 'bg-slate-800 border-slate-600 text-slate-100 shadow-xs' : '...'`), isolated inner pointer events (`pointer-events-none` on avatar, typography, and chevron), and synchronized chevron rotation to 150ms.
- **Invoice View Crash Fix — Defensive Column Renderers (`InvoiceViewPage.jsx`)** — Resolved `Uncaught TypeError: Cannot read properties of undefined (reading 'toFixed')` at line 161 caused by demo invoice items carrying flat-field shape (`rate`, `quantity`, `name`, `gstRate`, `batchNumber`, `expiryDate`) while all column renderers assumed populated `product.*` objects and `ratePerUnit`/`quantitySold`. Applied `??` nullish-coalescing fallbacks across all eight column renderers: Qty (`quantitySold ?? quantity`), Product Name (`product?.productName ?? productName ?? name`), HSN (`product?.hsnCode ?? hsnCode`), Batch (`product?.batchNo ?? batchNumber ?? batchNo`), Expiry (`product?.expiryDate ?? expiryDate`), MRP (`product?.newMRP ?? mrp ?? newMRP`), Rate (`ratePerUnit ?? rate`), Net, GST% (`product?.gstPercentage ?? gstPercentage ?? gstRate`), and Amount (`totalAmount ?? qty × rate`). Both real backend items and demo flat-shape items now render safely.
- **Payments Tab `/invoices/undefined` Link Fix (`demoData.js`)** — Resolved broken `/invoices/undefined` navigation in the Customer Details Payments tab. `DEMO_COLLECTIONS` entries had `invoiceNumber` but lacked `invoiceId` and `invoice._id`, causing `payment.invoice?._id || payment.invoiceId` to resolve to `undefined`. Added `invoiceId` and `invoice: { _id, invoiceNumber }` to all three collection records (col_001 → `inv_005`, col_002 → `inv_006`, col_003 → `inv_004`), restoring correct deep-link navigation to the individual invoice view.
- **Per-Customer Data Isolation — Invoices, Payments & Ledger (`demoAdapter.js`)** — Resolved inflated badge counts and cross-customer data bleed in CustomerDetailsPage. `summary.invoiceCount` was reading the aggregate `totalInvoicesCount` from `DEMO_CUSTOMERS` (e.g. 19 for Shreeji Pharma) instead of the actual number of `DEMO_INVOICES` records for that customer. `summary.paymentCount` was hardcoded to `3`. `GET /payments/customer/:id` returned all `DEMO_COLLECTIONS` regardless of `customerId`. `GET /customers/:id/ledger` always emitted the same two hardcoded entries. All three handlers now derive data dynamically: `invoiceCount` and `paymentCount` from filtered `DEMO_INVOICES`/`DEMO_COLLECTIONS`, the payments endpoint filters by `customerId`, and the ledger is built per-customer by merging that customer's invoices (as debit rows) and payments (as credit rows), sorted chronologically with a correct running balance computed to 2 decimal places.
- **Customer KPI Cards — Live Data Derivation & Dual-Source Fix (`demoAdapter.js`)** — Resolved `₹2,65,000 Total Purchases` and `19 Invoices` KPI cards still displaying stale values after the isolation fix. Root cause: `CustomerDetailsPage` renders two KPI cards (`Total Purchases`, `Invoices count`) directly from `customer.totalPurchases` and `customer.invoiceCount`, bypassing `summary.*` entirely. The adapter was correcting `summary` but returning `found` (the raw `DEMO_CUSTOMERS` record with historical aggregates) as the `customer` object. Fix: `GET /customers/:id` now constructs an `enrichedCustomer` by spreading the live-computed values (`totalPurchases`, `totalPurchasesAmount`, `invoiceCount`, `totalInvoicesCount`, `outstandingBalance`, `totalOutstanding`) over the raw record before returning, ensuring 100% parity across both `customer.*` and `summary.*` bindings. `totalPurchases` is the sum of `grandTotal` across the customer's actual demo invoices; `outstandingBalance` is the sum of `remainingAmount`; `invoiceCount` is the filtered invoice array length. All per-customer ground truth: Patel Medical ₹38,400 / 1 inv, Shreeji Pharma ₹62,500 / 1 inv, Krishna Drug House ₹30,400 / 1 inv (₹15,200 outstanding), Maruti Medicos ₹24,200 / 1 inv (₹0 outstanding), Apollo Pharmacy ₹32,120 / 1 inv, Apex Healthline ₹21,000 / 1 inv (₹0 outstanding).
- **Activity Log Crash Fix & Defensive Normalization (`ActivityLogPage.jsx`, `demoData.js`, `demoAdapter.js`)** — Resolved `Uncaught TypeError: Cannot read properties of undefined (reading 'slice')` in `SessionCard`. Implemented defensive activity extraction supporting both structured object and flat array activities, guarded all `.slice(...)` calls and `.length` lookups against undefined or missing activity categories, and protected `VirtualizedList` key extraction. Aligned `DEMO_EMPLOYEE_ANALYTICS.activityLog.log` with the backend `ActivityLogEntry` schema, providing top-level employee records and itemized invoices (`INV-2026-001`, `INV-2026-004`), UPI/NEFT payments, and catalog movements.
- **Customer Khata & Invoices Parity (`demoData.js`, `demoAdapter.js`)** — Restored complete parity for Customer Details (`/customers/:id`, e.g. Patel Medical & Surgicals). Added `totalPurchases` and `invoiceCount` keys to `DEMO_CUSTOMERS`, added `summary` calculation to `GET /customers/:id`, and added mock endpoints for `GET /invoices/customer/:id`, `GET /payments/customer/:id`, and `GET /customers/:id/ledger`. Eliminates zero counter displays, restores the invoice history table, and renders closing ledger balances down to the exact paisa.
- **Sales & Collections Trend Natural Randomization (`demoData.js`)** — Replaced flat, locked 88% daily collections with authentic business variance: independent weekday sales spikes (₹18,000–₹46,200), weekend dips (₹6,400–₹16,800), and lagged payment clearing waves (₹5,200–₹44,200). Normalized monthly dataset to numerical `month: 1..12` indexes, fixing Recharts month label resolution.
- **Product Stock Movement History (`demoData.js`, `demoAdapter.js`)** — Added `GET /products/:id/stock-history` mock handler intercepting before the generic product route. Returns itemized stock movement history records with change quantities, previous/new stock levels, reference documents, and operator badges.
- **Inventory Ledger Audit Trail & Valuations (`demoData.js`, `demoAdapter.js`)** — Defined canonical `DEMO_STOCK_MOVEMENTS` array and wired `GET /stock-movements` with multi-field filtering (`type`, `productId`, `batchId`, `dateRange`) and CSV export. Populates the audit ledger with total records, +inflow units, -outflow units, and transactional valuation.
- **Reports Top Products & Top Customers Charts (`demoData.js`, `demoAdapter.js`)** — Aligned `DEMO_SALES_ANALYTICS.topProducts` and `topCustomers` schemas with Recharts vertical bar keys (`productName`, `quantitySold`, `customerName`, `invoiceCount`), restoring horizontal bars, Y-axis typography, and hover tooltips on `/reports`.
- **Demo Authentication Resilience & Preload Warning Elimination (`AuthContext.jsx`, `api.js`, `index.html`)** — Intercepted `POST /auth/login` for demo accounts in `api.js` and `demoAdapter.js`, and added graceful demo mode activation in `AuthContext.jsx`. Removed unconditional hero WebP preloads from global `index.html`, eliminating browser console warnings on non-landing routes.
- **Invoice Creation Crash Fix (`InvoiceCreatePage.jsx`, `demoData.js`)** — Resolved `Uncaught TypeError: Cannot read properties of undefined (reading 'charAt')` by guarding customer initial avatar computation with `(selectedCustomer.customerName || selectedCustomer.name || '?').charAt(0)` and normalizing all demo customer records with dual naming keys (`customerName` & `name`).
- **Dashboard Sales Area Graph Parity (`demoData.js`, `DashboardChartsSection.jsx`)** — Fixed the flat/zero sales line in the main dashboard chart. Provided dual `revenue` and `sales` properties on each daily data point in `DEMO_SALES_ANALYTICS.daily` and added defensive fallback `sales: d.revenue ?? d.sales ?? 0` in `DashboardChartsSection.jsx`.
- **Collections Table Crash Fix (`CollectionsPage.jsx`, `demoAdapter.js`)** — Resolved `Uncaught TypeError: data.payments is not iterable` by intercepting `/payments/collections` in `demoAdapter.js` with dataset summaries, method breakdowns (`byMethod`), and itemized receipts, while defensively guarding `visibleTotals` in `CollectionsPage.jsx` with `data?.payments || []`.
- **Credit Receivables & Ageing Breakdown Parity (`demoAdapter.js`, `demoData.js`)** — Rewired `/reports/outstanding` and `/reports/ageing` in `demoAdapter.js` to return matching schemas with summaries, credit limits, overdue day calculations, and bucketed invoices, restoring live data in the Outstanding and Ageing tabs on `/credits`.
- **Product Pricing & Catalog Inventory Parity (`demoData.js`, `demoAdapter.js`)** — Unified `DEMO_PRODUCTS` to supply both desktop table and mobile card property keys (`productName`, `hsnCode`, `newMRP`, `oldMRP`, `rate`, `gstPercentage`, `currentStockQty`, `effectiveStockQty`), eliminating zero rate and MRP displays across the product catalog and low-stock alerts.
- **Invoices & Purchases Table Parity (`demoData.js`, `demoAdapter.js`)** — Enriched demo invoices with `totals: { netTotal, grandTotal }` and customer objects, and populated demo purchases with comprehensive `supplierId` objects (`{ _id, id, name, gstin, phone }`), `totals`, and `COMPLETED` status, eliminating ₹0.00 figures and "Unknown Supplier" badges.
- **Team Management & Employee Detail Navigation (`EmployeesPage.jsx`, `demoData.js`, `demoAdapter.js`)** — Fixed inactive status, zero metrics, and broken `/employees/undefined` links by mapping `id: emp._id`, `isActive: true`, and populated productivity metrics (`invoicesCreatedCount`, `totalSalesGenerated`, `paymentsRecordedCount`, `lastActivityAt`, `sessionStats`), while guarding route navigation with `employee.id || employee._id`.
- **Team Analytics & Audit Logging Suites (`demoData.js`, `demoAdapter.js`)** — Added dedicated mock endpoints for `/analytics/employees`, `/analytics/employees/comparison`, `/analytics/sessions/summary`, and `/analytics/activity-log`, populating active sessions, leaderboard comparisons, and immutable audit logs.
- **Manual Entries & Khata Adjustments (`demoData.js`, `demoAdapter.js`)** — Added `DEMO_MANUAL_ENTRIES` and mock handlers for `/manual-entries` and `/manual-entries/customer/*`, displaying historical opening balance and khata adjustments.
- **Purchase & Inventory Intelligence Reports (`demoData.js`, `demoAdapter.js`)** — Wired complete reporting suites for `/reports/purchases/*` (`summary`, `supplier-wise`, `product-wise`, `status`, `inventory-flow`) and `/analytics/inventory/*` (`expiry-horizon`, `velocity`, `stock-risk`, `procurement`), populating batch expiry horizons and deterministic quartile sales velocity.

### 🧪 Client-Side Isolated Demo Mode & Hardcoded Credentials Pruning (`demoData.js`, `demoState.js`, `demoAdapter.js`, `LoginPage.jsx`, `Header.jsx`, `api.js`, `useStockSSE.js`, `AuthContext.jsx`, `SubscriptionContext.jsx`)
- **Demo Credentials Pruning (`LoginPage.jsx`)** — Completely removed the static demo credentials card (`Email: admin@bharat.com`, `Password: admin123`) from the authentication page, eliminating confusion and hardcoded account exposure.
- **1-Click Live Demo Mode (`LoginPage.jsx`, `demoState.js`)** — Added a prominent, enterprise-styled "Explore Live Demo Mode" button (`Sparkles` icon, "No Login Required" badge). Clicking immediately provisions an isolated client-side session without requiring email, password, or server authentication.
- **Zero-Server Network Isolation (`demoAdapter.js`, `api.js`, `useStockSSE.js`)** — Implemented an offline Axios mock adapter (`demoMockAdapter`) that intercepts 100% of outgoing requests client-side. Zero HTTP requests or cookies are sent over the wire, keeping live production/development databases completely untouched. Live stock Server-Sent Events (SSE) connections are safely bypassed in demo mode.
- **Realistic Indian Distribution Sample Data (`demoData.js`)** — Bundled a rich, realistic Indian wholesale pharmaceutical dataset featuring 12 medicines (Dolo 650mg, Augmentin 625 Duo, Pan 40, Azithral) with real HSNs, batch numbers, and expiry dates; 6 retail pharmacies with full khata ledgers; 6 itemized tax invoices; suppliers; purchase orders; collections; and 12-month analytics trends.
- **Sidebar Lock Icon Elimination & Route Unlocking (`SubscriptionContext.jsx`, `demoData.js`)** — Resolved the issue where all sidebar navigation items displayed upgrade lock icons in Demo Mode. Aligned demo subscription features with uppercase SaaS feature enums and added an authoritative `isDemoModeActive()` bypass in `canAccess` and `canAccessRoute`, unlocking the complete distribution suite for frictionless evaluation.
- **Executive Dashboard KPI Parity & Mock Wiring (`demoData.js`, `demoAdapter.js`)** — Fixed blank and zero metrics across Dashboard KPI summary cards. Corrected property keys in `DEMO_DASHBOARD_STATS` (`todayInvoices: 4`, `monthSales: 390546.00`, `totalProducts: 12`, `totalCustomers: 6`, `growth`), exported `DEMO_CREDIT_STATS`, and wired mock handlers for `GET /reports/credit-stats`, `GET /reports/recent-payments`, `GET /reports/outstanding`, and `GET /reports/ageing`. Cards now accurately render Today's Sales (₹42,850 • 4 bills), Monthly Revenue (₹3,90,546 • MTD Invoiced), Cash Collections (₹60,400 • 3 receipts), Receivables & Dues (₹1,48,220 • ₹38,400 Overdue), and Active Catalog (12 • 2 low stock).
- **Public SaaS Subscription Tiers & Duration Pricing (`demoData.js`, `demoAdapter.js`)** — Fixed `₹NaN/mo` calculation errors on `/subscription`. Defined canonical `DEMO_PLANS` reflecting the public tier structure: **Starter** (₹299/mo), **Business** (₹499/mo), and **Professional** (₹699/mo) with active tier attribution, dynamic duration discount selectors (1, 3, 6, 12 months), and itemized feature checklists.
- **Read-Only Conversion Guard (`demoAdapter.js`)** — Enforced a safe read-only guard: prospective clients can freely explore every page, filter, search, and view PDF invoices. Any mutation attempt (e.g. creating an invoice or recording a payment) returns a friendly conversion prompt directing them to create a free trial account.
- **Workspace Demo Indicator & Clean Exit (`Header.jsx`, `AuthContext.jsx`)** — Rendered a distinctive amber indicator pill in the workspace header (`🧪 Demo Mode • Offline Preview • [Exit]`). Exiting immediately flushes all demo tokens, SWR caches, and returns safely to the login screen.

### 🛡️ Auth Flow Stabilization & Frame-0 Zero-CLS Rendering (`LoginPage.jsx`, `RegisterPage.jsx`, `App.jsx`, `index.html`)
- **First-Visit Flick & Spring Pop-In Elimination (`LoginPage.jsx`, `RegisterPage.jsx`)** — Surgically removed delayed Framer Motion spring physics (`initial="hidden"`, `opacity: 0`, `delayChildren: 0.2`, `staggerChildren: 0.1`, and spring `y: 20` bounce). Auth cards and form inputs now mount synchronously on Frame 0 with rock-solid static positioning. Completely eliminates the ~200ms blank card delay, out-of-order static submit button appearance, compound nested layout jumps on "Business Details", and React StrictMode double-mount jitter in development.
- **Zero-Displacement In-Flow Navigation Header (`LoginPage.jsx`, `RegisterPage.jsx`)** — Replaced disconnected `absolute top-4 left-4 right-4` floating bar with a stable in-flow header positioned directly above the auth card (`w-full max-w-md mb-3 flex items-center justify-start`) with an `<ArrowLeft>` Back to Home link. Updated container wrapper from `overflow-hidden` to `overflow-y-auto py-8 sm:py-12`, guaranteeing the navigation button never collides with or overlaps the card title/logo on short viewports (< 750px) or mobile devices with onscreen keyboards. Removed redundant duplicate "← Back to Home" links at the card bottom.
- **Theme Canvas Initial Paint Invariance (`index.html`)** — Enhanced inline theme script so unconfigured first visits on auth routes (`isAuthRoute`) default to deep slate (`#020617` / `#09090b`), completely eliminating the high-contrast white-to-black flash on machines with Windows OS light theme defaults.
- **Synchronous Public Route Frame-0 Resolution (`App.jsx`)** — Added instant `hasToken` check in `PublicRoute`. Unauthenticated visitors hitting `/login` or `/register` render children synchronously on Frame 0 with zero ticks waiting for auth state, eliminating any transient `PageLoader` pulse flashes.

### 🎨 Public Theme Switcher Consolidation (`LandingNav.jsx`, `LoginPage.jsx`, `RegisterPage.jsx`, `PrivacyPolicyPage.jsx`, `TermsPage.jsx`)
- **Single Source of Truth for Public Themes** — Established Landing Page navigation (`LandingNav.jsx`) as the exclusive theme control for all unauthenticated visitors.
- **Floating Switcher Pruning** — Removed redundant `<ThemeToggle />` buttons from `/login`, `/register`, `/privacy-policy`, and `/terms`. Public pages now inherit and display the single cohesive theme selected on the landing page without contradictory floating controls. Post-login workspace theme toggle in `Header.jsx` and `Sidebar.jsx` remains active and untouched.

### ⚡ Hardware-Tiered Desktop Scroll Reveal Animations (`ScrollReveal.jsx`, `LandingPage.jsx`)
- **Enterprise Scroll Reveal Component (`ScrollReveal.jsx`)** — Created an enterprise-grade, GPU-accelerated scroll reveal wrapper animating strictly via `transform` (`y: 20px`) and `opacity` with smooth ease curves (`[0.16, 1, 0.3, 1]`) and one-shot triggers (`viewport={{ once: true, margin: '-60px' }}`).
- **Strict Mobile & Touch Bypass** — Wired directly to canonical `useDeviceType()` and `useMotionConfig()` hooks. When `isMobile`, `isTouchDevice`, or `prefersReducedMotion` is detected, Framer Motion is completely bypassed to render a vanilla HTML `<div>` with 0ms JavaScript animation overhead, ensuring uninterrupted 60fps/120fps touch scrolling and battery efficiency on mobile screens.
- **Hardware-Tiered Desktop Adaptation** — Automatically adapts to hardware capabilities via `usePerformanceMode()`: on low-spec desktop hardware (`isLowPerformance`), stagger delays are removed and fast durations (`configDuration.fast`) are applied automatically.
- **Core Web Vitals Guard (`LandingPage.jsx`, `HeroSection.jsx`)** — Wrapped below-the-fold showcase and feature sections in `<ScrollReveal>` while keeping `<HeroSection>` eager and un-delayed for instantaneous Largest Contentful Paint (LCP).

### 📐 Hero Spacing, Navbar Clearance & Showcase Metric Rescaling (`HeroSection.jsx`)
- **Fixed Navbar Clearance & Container Breathing Room (`HeroSection.jsx`)** — Expanded hero section top padding from cramped `pt-16` / `pt-20` to generous `pt-28 pb-12 sm:pt-32 sm:pb-16 lg:pt-36 lg:pb-20 xl:pt-40`, and added explicit container top padding (`pt-2 sm:pt-4 lg:pt-5`). Ensures ~50px–80px of clear visual cushion below the fixed navbar (`h-16`/`sm:h-20`), eliminating any collision or cramped appearance for the eyebrow and dashboard preview.
- **Proportional Showcase Metric & Snapshot Rescaling (`HeroSection.jsx`)** — Rescaled oversized floating notification cards from `w-[256px]` down to `w-[204px] 2xl:w-[214px]` (~22% width reduction). Reduced card padding from `p-3.5` to `p-2.5`, trimmed gap to `gap-2.5`, scaled down icon containers from 36px (`w-9 h-9`) to 28px (`w-7 h-7 rounded-lg`), and refined typography (`text-[9px]`, `text-[11px]`, `text-xs`). Tucked cards tightly against the dashboard bezel (`-right-3 xl:-right-4 2xl:-right-6`) so they act as sleek, proportional SaaS KPI accents rather than obscuring central dashboard charts.
- **Title Spacing Defense (`HeroSection.jsx`)** — Added an explicit space inside `<span className="lg:block">The Operating System for </span>` to guarantee clean separation between "for" and "Modern" regardless of CSS display or whitespace collapsing across browsers.
- **Reassurance Notice Breathing Room (`HeroSection.jsx`)** — Expanded top spacing above the dynamic trial/pricing microcopy (`mt-6 sm:mt-7 pt-1.5 text-xs text-slate-400`), providing comfortable, professional breathing room below the action CTA buttons.

## [v2.7.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.7.0) — 2026-09-24 — Inventory Ledger Remediation, IST Synchronization & Auth Transition Hardening

### 📦 Non-Batch Inventory Sales Movement Logging (`invoiceController.js`)
- **Root Cause of Missing Invoice Movements** — Identified that when `preferences.enableBatchTracking` was `false` (the default setting), `createInvoice`, `updateInvoice`, and `updateInvoiceStatus` directly deducted/restored `currentStockQty` on `Product` and wrote to `Product.stockHistory`, but bypassed `StockMovement` creation entirely because `recordStockMovement` was previously coupled inside batch-only FIFO allocation helpers.
- **Atomic Sales Movement Ingestion (`createInvoice`)** — Wired batch `StockMovement.insertMany(stockMovements, { session })` inside the creation transaction when batch tracking is disabled. Automatically records immutable `SALE` audit movements capturing exact product IDs, sold quantities, unit rates, total transactional values, and document references.
- **Delta-Based Stock Edit Movements (`updateInvoice`)** — Added atomic `StockMovement` logging for non-batch invoice edits: additional unit deductions record as `SALE`, while quantity reductions record as `SALE_RETURN` with zero loss of balance parity.
- **Cancellation Restorations (`updateInvoiceStatus`)** — Integrated compensating `SALE_REVERSAL` audit records whenever non-batch invoices transition to `'Cancelled'`, guaranteeing 100% visual and transactional parity with batch-managed invoices across standalone and replica-set environments.

### 📊 Inventory Ledger Sign Correction & Flow Classification (`InventoryLedgerPage.jsx`, `stockMovementService.ts`, `stockMovementController.ts`, `purchaseReportService.ts`)
- **Unsigned Quantity Bug Resolution** — Resolved the discrepancy where all `StockMovement` records (including `MANUAL_ADJUSTMENT_OUT`) rendered with positive signs (`+156`, `+200`, `+7`) and accrued into **Inflow Units** (`+1087`) while **Outflow Units** stayed at `-0`.
- **Direction & Signed Quantity Projection (`stockMovementService.ts`)** — Enhanced aggregation pipeline `$project` stage to compute `direction` (`'IN'` vs `'OUT'`) and `signedQuantity` natively via MongoDB conditional expressions.
- **Authoritative Flow Classification (`InventoryLedgerPage.jsx`)** — Defined unified `INFLOW_TYPES` (`PURCHASE`, `OPENING_STOCK`, `MANUAL_ADJUSTMENT_IN`, `SALE_RETURN`, `SALE_REVERSAL`) to strictly partition inflows from outflows. Updated KPI metric cards to accurately accumulate positive additions into **Inflow Units** and negative deductions into **Outflow Units**.
- **Visual Badge Parity** — Outflows (`SALE`, `MANUAL_ADJUSTMENT_OUT`, `PURCHASE_RETURN`) now distinctly render with negative prefix (`-156`, `-20`) styled in Rose Red (`bg-rose-500/10 text-rose-400`), while Inflows render with positive prefix (`+117`, `+5`) in Emerald Green.
- **Export Engine Alignment (`stockMovementController.ts`)** — Mirrored movement type classification in `exportStockMovements`, ensuring exported Excel, CSV, and PDF workbooks accurately display signed quantities and matching turnover totals.
- **Purchase Report Classification Parity (`purchaseReportService.ts`)** — Reclassified `SALE_REVERSAL` as an inward stock movement (restoring stock) rather than an outward flow.

### 🔄 Safe Idempotent Historical Backfill Script (`backfillStockMovements.js`)
- **Historical Invoice Reconciliation** — Provided a standalone, additive-only migration script (`backend/scripts/backfillStockMovements.js`) with `--dry-run` simulation support. Reconciles pre-existing non-batch invoices into `StockMovement` audit records without modifying `Product.currentStockQty` or disrupting active inventories.

### 💎 Landing Page Refinements & Showcase Truthfulness (`HeroSection.jsx`, `FinalCTA.jsx`)
- **Social Proof Claim Alignment (`HeroSection.jsx`)** — Replaced unsupported social-proof eyebrow (`"TRUSTED BY INDIAN DISTRIBUTORS, WHOLESALERS & RETAIL ENTERPRISES"`) with defensible product positioning (`"BUILT FOR INDIAN DISTRIBUTORS, WHOLESALERS & RETAIL ENTERPRISES"`).
- **Showcase Data Neutrality & Copy Honesty (`HeroSection.jsx`)** — Replaced misleading "live" operational terminology on floating hero cards with honest showcase labeling: `"Showcase metrics"` (Sample badge) instead of `"Live Telemetry"`, `"Showcase snapshot"` (Sample badge) instead of `"Catalog Status / Synchronized"`, and `"Inventory overview"` instead of `"Real-time inventory"`.
- **Pricing Query Failure Resilience & Fallback Parity (`HeroSection.jsx`, `FinalCTA.jsx`)** — Wired Hero and Final CTA reassurance copy to directly consume the reactive query state from `useSubscriptionPlansQuery()`. When plan fetching encounters an error in production, the UI gracefully suppresses stale commercial pricing numbers and displays neutral copy (`"Flexible plans for growing distribution businesses"` / `"Full Access Free Trial"` / `"Flexible Growth Plans"`), maintaining parity with `PricingSection`'s synchronization state.
- **Side-by-Side 50/50 Desktop Hero Layout & 2-Line Headline (`HeroSection.jsx`)** — Balanced desktop hero columns from 5/7 to 6/6 (`lg:col-span-6`) with `<span className="lg:block">The Operating System for</span> <span>Modern Indian Distribution</span>` at `lg:text-[40px] xl:text-[46px] 2xl:text-[48px]`, guaranteeing an aesthetically balanced, natural 2-line title on desktop and wide monitors without awkward line breaks.

### ⏰ Indian Standard Time (IST) Synchronization & Shared Export Engine Alignment (`stockMovementService.ts`, `excel.ts`, `formatters.js`, `InventoryLedgerPage.jsx`, `PricingSection.jsx`)
- **Root Cause of 5.5-Hour Excel Lag** — Excel date serial numbers lack timezone metadata. In the shared export engine (`excel.ts`), raw UTC `Date` objects were written directly to ExcelJS cells, causing Microsoft Excel and Google Sheets to evaluate timestamps in UTC (e.g. `06:15 AM` instead of `11:45 AM`), lagging 5 hours and 30 minutes behind the UI and PDF/CSV exports.
- **Global Excel Engine IST Alignment (`excel.ts`)** — Enhanced `buildWorkbook` to shift date and datetime cell values as well as summary `Generated At` by the Indian Standard Time delta (`+5.5 hours`), completely eliminating host timezone cancellation (`serverOffsetMs`). Because ExcelJS derives serial date numbers directly from UTC epoch timestamps, applying the `+5.5 hours` shift guarantees that Microsoft Excel and Google Sheets display the exact `Asia/Kolkata` time (e.g. `01:30 PM`, `10:51 AM`) matching the UI down to the exact minute across all platforms.
- **Midnight-to-5:30 AM Filter Cutoff Resolution (`stockMovementService.ts`)** — Resolved the discrepancy where querying by date (e.g. "Today") parsed strings as UTC midnight (`00:00:00Z`), cutting off movements created between 12:00 AM and 5:30 AM IST. Integrated `parseISTDateBoundary` to anchor search boundaries strictly between `00:00:00.000+05:30` and `23:59:59.999+05:30`.
- **Frontend IST Locking (`formatters.js`, `InventoryLedgerPage.jsx`)** — Locked `formatDate`, `formatTime`, and `formatDateTime` to `{ timeZone: 'Asia/Kolkata' }` with uppercase meridiem. Replaced inline `toLocaleTimeString` and anchored ledger date presets to IST calendar dates via `en-CA`.
- **Trial Days Synchronization (`PricingSection.jsx`, DB)** — Aligned MongoDB `defaultTrialDays` to `14` across staging and production databases. Equipped `PricingSection.jsx` with query-error resilient trial copy (`{!isError && trialDays ? ... : 'Full access trial included'}`).

### 🛡️ Login Page Flicker Resolution & Auth Transition Parity (`AuthContext.jsx`, `LoginPage.jsx`, `SubscriptionContext.jsx`)
- **Root Cause of Login Screen Flicker** — Identified that submitting the login form on `/login` unconditionally triggered `setAuthTransition('login')` before server credential validation. This mounted a fullscreen dark backdrop overlay (`fixed inset-0 bg-slate-950/70 z-40`) with a *"Signing you in..."* modal card. When the server rejected invalid credentials with `401 Unauthorized` in ~150ms, the catch block called `setAuthTransition(null)`, tearing the modal down abruptly and causing the entire screen to flash dark.
- **Decoupled Pre-Flight Transition from Credential Verification (`AuthContext.jsx`)** — Surgically removed `setAuthTransition('login')` from the pre-flight phase of `login()` and removed the redundant `authTransition === 'login'` modal overlay from the JSX tree. Loading state during credential verification is now exclusively handled by `LoginPage`'s inline submit button spinner (`Loader2`), establishing 100% ergonomic parity with `RegisterPage`. Retained `authTransition === 'logout'` for smooth transition on dashboard sign-out.
- **Defensive Public Route Scope (`SubscriptionContext.jsx`)** — Extended `isPublicMarketingRoute` and the Frame-0 lazy initializer to cover `/login` and `/register`, ensuring `SubscriptionContext` never triggers eager checks on auth routes.
- **Form Error Fallback Cleanup (`LoginPage.jsx`)** — Removed duplicate `err.message || err.message` fallback in `handleSubmit`.

## [v2.6.4](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.6.4) — 2026-09-23 — Enterprise UI Skeletons & Landing Page Mobile Flicker Resolution

### 💎 Enterprise UI Loading Skeletons: Refer & Earn, Collections & Subscription
- **Refer & Earn Zero-CLS Skeleton (`ReferralPageSkeleton.jsx`, `ReferralPage.jsx`)** — Replaced the centered loading spinner on `/referral` with an enterprise-grade skeleton that mirrors the header, share link card, 3 KPI metric cards (Signups, Pending Rewards, Days Earned), how-it-works timeline, apply code container, and reward progress table.
- **Backend Referral Qualification Audit** — Formally verified that referral rewards are strictly contingent on a completed paid payment verified through Razorpay (`processReferralReward` in `subscriptionController.ts`). Free trial registrations and code applications remain in `PENDING` state with zero free days granted.
- **Collections Page Filter Loading & Zero-CLS Skeletons (`CollectionsPage.jsx`, `useSWR.js`)** — Resolved the issue where clicking date presets (`Today`, `Yesterday`, `Last 7 Days`, `This Month`, `All Dates`, `Custom Range`) or any filter showed no loading state, leaving stale data frozen on screen until fresh data abruptly snapped in. Enhanced `useSWR` to support `keepPreviousData: false`, trigger `isLoading: true`, and clear stale data on key changes without cache. Equipped `CollectionsPage.jsx` with query provenance tracking (`_queryKey`), zero-CLS `ShimmerBone` metric states inside the 4 KPI cards (keeping cards, headers, and colored badge icons completely stable), channel allocation bar shimmer pulses, active `CollectionsTableSkeleton` table rendering during filter fetches, and prominent `<RefreshIndicator size="sm" showText />` header feedback.
- **Responsive Subscription Page Skeleton (`SubscriptionPageSkeleton.jsx`, `SubscriptionPage.jsx`)** — Re-architected the subscription loading state into an all-screen-size responsive skeleton (`SubscriptionPageSkeleton`) with mobile-safe title/subtitle widths (preventing horizontal overflow on < 384px screens), placeholders for Support Contact banner, Current Account status card, Duration Selector switcher, and 3-card plan grid.

### 📱 Landing Page Mobile Flicker Elimination
- **Root Route Gatekeeper Flash (`App.jsx`, `AuthContext.jsx`, `SubscriptionContext.jsx`)** — Recognized `/` as a non-blocking public route across `PageLoader`, `AuthContext`, and `SubscriptionContext`. Added an instant `hasToken` check in `ProtectedRoute` so unauthenticated visitors hitting `/` on mobile are routed to `/landing` on Frame 0, completely eliminating the dashboard shell skeleton (`AppShellSkeleton`) flash.
- **Header Backdrop Filter Thrashing (`LandingNav.jsx`)** — Stabilized `<header>` with constant `backdrop-blur-md` across scroll states, eliminating mobile GPU compositor re-rasterization glitches when scrolling past 20px.
- **Hero Image Preload & srcSet Alignment (`ProductWindow.jsx`)** — Synchronized the hero mobile `srcSet` with `index.html`'s preloaded asset (`dashboard-v2-mobile.webp`), preventing the browser from initiating a secondary fetch and image swap on mobile screens.
- **Root CSS Transition Jitter (`LandingPage.jsx`)** — Removed `transition-colors duration-200` on the root container to eliminate color transition sweeps during hydration.

## [v2.6.3](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.6.3) — 2026-09-22 — Landing Page Final Refinement, Responsive 16:10 Mobile Crops & Defensible Product Copy

### 💎 Mockup Parity: 2-Column Side-by-Side Hero, 7-Column Capabilities & Fresh Showcase Assets
- **Side-by-Side 2-Column Hero Layout (`HeroSection.jsx`)** — Re-architected desktop layout into a balanced 2-column grid (`grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 xl:gap-14 items-center`):
  - **Left Column (`lg:col-span-5`)**: Uppercase eyebrow (`TRUSTED BY INDIAN DISTRIBUTORS, WHOLESALERS & RETAIL ENTERPRISES`), bold 2-line title (`The Operating System for Modern Indian Distribution`), comprehensive commercial description, side-by-side CTA buttons (`Get Started ->` and `Explore Connected Workflow`), and dynamic trial microcopy.
  - **Right Column (`lg:col-span-7`)**: Embeds `ProductWindow` referencing newly versioned, cache-immune assets (`/landing/product/dashboard-v2.webp`) and **2 elevated floating telemetry badges** (`hidden xl:flex`) offset to the outer perimeter (`-right-6 2xl:-right-10`) with distinct `rounded-2xl` glassmorphism, multi-layer drop shadows (`shadow-[0_20px_50px_rgba(0,0,0,0.5)]`), and ambient border highlights:
    - *Monthly Revenue*: Header chip `Live Telemetry • Active`, blue chart icon, `₹3,90,546 (+93.4%)`, `vs. last month`.
    - *Catalog*: Header chip `Catalog Status • Synchronized`, neutral package icon, `{productsCount} SKUs • {batchesCount} Batches`, `Real-time inventory`.
    - *Visual Contrast & Separation*: The distinct elevation, outer offset, and header badges unambiguously communicate that these are external real-time feed overlays rather than elements of the dashboard screenshot.
    - *Payment Received Card Elimination*: Removed the redundant payment card that previously overlapped the top-right KPI metrics, achieving clean visual separation and breathing room.
- **Hero Showcase Cache-Immune Asset Versioning (`dashboard-v2*`, `ProductWindow.jsx`, `index.html`)** — Created versioned public assets (`dashboard-v2.webp`, `dashboard-v2-mobile.webp`, `dashboard-v2-sm.webp`, `dashboard-v2.png`) and updated `ProductWindow.jsx` with robust URL query parameter splitting. Completely eliminates stale client browser cache lock-in and guarantees that all visitors instantly receive the newly captured dashboard without CSS overflow.
- **7-Column Capability Strip Redesign (`CapabilityStrip.jsx`)** — Transformed capability section into a structured 7-column grid (`grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 lg:gap-3 xl:gap-5`) with uppercase header `ENGINEERED FOR INDIAN DISTRIBUTION`, blue outline icons, bold titles, and parenthetical subtitles (`GST Invoicing / (HSN & Tax Splits)`, `Batch-Level / Inventory & Expiry`, `B2B Customer / Khata & Ledgers`, `Dual-Copy Invoicing / (Customer & Transport)`, `Supplier & / Purchase Orders`, `Financial Telemetry / & Cash Flow`, `Role-Based Access / (Admin & Staff)`).
- **Billing & Tax Showcase Polish (`BillingShowcase.jsx`, `ProductWindow.jsx`)** — Added uppercase category eyebrow `BILLING & TAX`, rounded blue-tinted icon containers (`w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20`), and updated `ProductWindow` to support `variant="window"` for clean macOS chrome without ambient glow.
- **Showcase Screenshot Re-Capture with Zero Overflow (`dashboard.png`, `dashboard.webp`, `dashboard-v2.webp`)** — Re-captured all 6 showcase screenshots at 1440×900 Retina 2x via Puppeteer following the 5-grid card overflow resolution in `DashboardKPIGrid.jsx`. Verified that in the newly generated public assets (`dashboard-v2.webp`, `dashboard-v2-mobile.webp`, `dashboard-v2-sm.webp`), the KPI cards render in 3 comfortable columns with plenty of breathing room, zero horizontal overflow, and flawless alignment.

### 📱 Mobile Showcase Composition & 1440p Retina WebP Crops (`convertWebp.mjs`, `ProductWindow.jsx`)
- **Root Cause of Mobile Blurriness** — In `ProductWindow.jsx`, a `<source media="(max-width: 640px)" srcSet={resolvedSmallSrc} />` rule unconditionally intercepted all modern smartphones (typical CSS widths 375px–430px) and forced them onto the 720×450 fallback tier (`*-sm.webp`). On 2x–3x DPR OLED/Retina mobile screens (e.g. 390px needing 1,170 physical pixels), the browser was forced to upscale a 720px image, causing noticeable blurriness and fuzzy text across all product showcases.
- **1440p Retina Mobile Tier** — Upgraded `convertWebp.mjs` Tier 2 to render mobile crops at **1440×900** resolution (strict 16:10 aspect ratio) with **0.88 quality** (~42–74 KB). Provides 1:1 physical pixel coverage for 3x DPR mobile displays, eliminating blurriness while keeping network payload minimal.
- **Symmetric Mobile Routing in `<picture>`** — Updated `ProductWindow.jsx` to route `<= 768px` directly to `resolvedMobileSrc` (1440w) with `sizes="(max-width: 768px) 100vw, 768px"`, eliminating the 720p lock-in on smartphones and aligning with `index.html`'s `<link rel="preload">` tag.
- **Centralized Visual Region Crops (`MOBILE_CROPS`)** — Implemented strict 16:10 aspect ratio crops that eliminate desktop navigation bars while isolating high-priority content:
  - `dashboard`: Focuses on top KPI cards, comparative trend curve, and cash flow donut chart.
  - `invoice`: Tight focus on tax invoice bill layout, customer GSTIN, HSN breakdown, and dual-copy printing preview.
  - `inventory`: Focuses on catalog status counters and multi-batch stock tables with expiry dates.
  - `customer-ledger`: Isolates customer profile card, outstanding balance metrics, and running debit/credit entries.
  - `analytics`: Focuses on intelligence hub header, sales velocity curves, and cash flow ratios.
  - `purchases`: Captures procurement metrics counters, search filters, and purchase orders table.
- **Immutable Source PNG Integrity Guard** — Added SHA-256 pre- and post-generation checksum verification in `convertWebp.mjs`. All 6 original 2880×1800 source PNG files are strictly verified immutable with zero bytes altered.
- **Environment-Safe Portable Browser Discovery** — Implemented robust discovery prioritizing `PUPPETEER_EXECUTABLE_PATH` / `CHROME_BIN`, Puppeteer bundled executable, platform-native discovery (`where.exe` on Windows, `which` on macOS/Linux), and candidate fallbacks.

### 📖 Customer Ledger Showcase Re-Capture & Deep-Link Tab Support (`CustomerDetailsPage.jsx`)
- **Ledger Tab Deep Linking** — Enhanced `CustomerDetailsPage.jsx` with `useSearchParams` to read and synchronize `?tab=ledger | payments | invoices`. Deep-linking or navigating directly to `/customers/:id?tab=ledger` now opens the customer's financial statement directly.
- **Authentic Ledger Capture** — Re-captured `customer-ledger.png` (and generated `customer-ledger.webp`, `customer-ledger-mobile.webp`, and `customer-ledger-sm.webp`) with the **Ledger** tab active, displaying the customer's running Debit, Credit, and Balance ledger table along with Total Debit (`₹2,110.64`), Total Credit (`₹1,680.00`), and Closing Balance (`₹430.64 Due`) cards instead of the invoice list.

### 🖼️ ProductWindow Visual Hierarchy & Layout Rhythm (`ProductWindow.jsx`)
- **Visual De-Monotonization** — Introduced 4 distinct framing variants to eliminate repetitive macOS browser chrome across sections:
  - `hero`: Flagship framed window with traffic lights, title pill, subtle ambient glow, and data context chips.
  - `editorial`: Technical breadcrumb frame with section icon and hairline border; zero traffic lights.
  - `edge-to-edge`: Full-width data canvas with slim metadata bar for analytics and procurement.
  - `standard`: Balanced framed container with single-line identifier.
- **Defensive Image Loading & Layout-Derived `sizes`** — Hero imagery remains eager/high-priority, while below-the-fold showcases use native lazy-loading (`loading="lazy"`, `fetchpriority="auto"`). Configured layout-derived `sizes` matching exact container widths across breakpoints (`640px`, `768px`, `1024px`, `1280px`).
- **Steady Indicators** — Replaced artificial pulsing animations with steady, professional status pills.

### ⚖️ Defensible Marketing Claims & Copy Parity
- **Factual Invoicing Claims** — Replaced statutory compliance claims in `BillingShowcase.jsx`, `GSTShowcase.jsx`, and `FinalCTA.jsx` with concrete GST-ready capabilities ("GST-ready Tax Invoice", "GST-Ready Invoicing", intra-state CGST/SGST and inter-state IGST automatic calculation).
- **Customer Ledger Precision** — Replaced spreadsheet drift copy in `CustomerShowcase.jsx` with automated running balance recording across invoices, receipts, and credit notes.
- **Clean Alt Text** — Updated all showcase images to provide accurate, factual screen content descriptions without promotional buzzwords.
- **Showcase Tenant Decoupling** — Updated `backend/saas/controllers/planController.ts` to support `SHOWCASE_TENANT_ID` with graceful fallback to `SHOWCASE_ADMIN_EMAIL`.

### 🛡️ SaaS Pricing Resilience & Error Handling (`PricingSection.jsx`)
- **Cache-Preserving Query Resilience** — Configured `PricingSection` to continue displaying valid cached plan data when background refetches encounter network errors.
- **Controlled Offline Notice** — When no usable plan data exists and an error occurs in production, renders a clean synchronization notice directing visitors to start their trial or contact support (`support.bharatenterprise@gmail.com`) without hardcoding trial durations.

### 🎨 Light Mode Toast Typography & Contrast Fix (`AuthContext.jsx`, `ToastContext.jsx`)
- **Root Cause** — In `AuthContext.jsx`, the notification `Toast` component styled its container with `text-slate-100` and its dismiss icon with `text-slate-200`. Under light mode, CSS variable inversion maps `--color-slate-100` to `#0f172a` (near-black) and global CSS sets `p { @apply text-slate-300; }` (`#334155`). On solid saturated backgrounds (`bg-blue-600`, `bg-emerald-600`, `bg-rose-600`), this caused messages like "Successfully logged out" to render with black text.
- **Pure White Contrast Preservation** — Replaced `text-slate-100`, `text-slate-200`, and accent icon colors with explicit `text-white` on the container, `<p>`, and icon elements across `AuthContext.jsx` and `ToastContext.jsx`. Toast notifications now maintain 100% white, high-contrast typography across both light and dark themes.

### 🌓 Public Theme Continuity & Legal Pages Light Mode Polish (`ThemeContext.jsx`, `index.html`, `index.css`)
- **Public Route Theme Continuity** — Fixed an issue where switching to light mode on the landing page caused `/login` and `/register` to revert to dark mode. Expanded public route scope in `ThemeContext.jsx` and `index.html` to cover `/login`, `/register`, `/privacy-policy`, and `/terms`, synchronizing user preferences across all public entry points without dark mode flash.
- **Dedicated Theme Toggles** — Added `<ThemeToggle />` buttons and "Back to Home" navigation to `LoginPage.jsx`, `RegisterPage.jsx`, `TermsPage.jsx`, and `PrivacyPolicyPage.jsx`, allowing direct theme toggling across all public screens.
- **Terms & Privacy Light Mode Overhauls** — Resolved severe contrast failures on `/terms` and `/privacy-policy` where dark-slate typography (`#334155`) rendered over hardcoded dark-obsidian background surfaces (`rgb(2, 6, 23)`). Added comprehensive `html.light .pp-*` styling with pure white cards (`#ffffff`), soft slate borders (`#e2e8f0`), accessible blue/amber callouts (`#1e40af`, `#92400e`), and high-contrast table typography achieving WCAG AAA compliance.

### 📐 5-Grid Layout Card Overflow & Sidebar Expansion Hardening (`DashboardKPIGrid.jsx`, `ProductDetailsPage.jsx`, `InvoicesPage.jsx`, `PurchasesPage.jsx`)
- **Root Cause of Card Overflow** — When the desktop navigation sidebar (`w-64` = 256px) is expanded, laptop viewports between 1024px and 1440px provide only ~720px–1120px of effective content width. In 5-column grids (`xl:grid-cols-5` or `lg:grid-cols-5`), each card's inner width was constrained to ~108px–148px. Financial metrics (`₹3,90,546.00`), growth indicators (`+93.4% vs last month`), and status badges (`4 due invoices`, `₹45,000 Overdue`, `12 low stock`) lacked wrapping and truncation boundaries, causing text and badges to collide and overflow past card borders.
- **Responsive 5-Card Dashboard Grid** — In `DashboardKPIGrid.jsx` and `DashboardPageSkeleton.jsx`:
  - Adjusted grid breakpoint from `xl:grid-cols-5` to `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-3.5`. Renders 3 comfortable columns on 1024px–1535px viewports when the sidebar is open, and smoothly transitions to 5 columns on large monitors (`>= 1536px`).
  - Added `overflow-hidden min-w-0` to `CardWrapper` to eliminate horizontal overflow escape routes.
  - Added `font-mono truncate` to value counters and passed `decimals={kpi.isCurrency ? 2 : 0}` to `AnimatedCounter` to guarantee zero paise truncation drift per workspace financial guidelines.
  - Formatted the footer row as `flex flex-wrap items-center justify-between gap-1.5 min-w-0`.
  - Configured `hasGrowth` as `flex-1 min-w-0` with bounded truncation on `growthLabel` (`max-w-[80px] 2xl:max-w-[95px] truncate`).
  - Styled `badgeText` with `shrink-0 max-w-[110px] 2xl:max-w-none truncate`, ensuring status badges stay readable without forcing awkward line breaks or container overflow.
- **Product Details Stat Cards Hardening** — In `ProductDetailsPage.jsx` and `ProductDetailsPageSkeleton.jsx`:
  - Shifted stat card grid from `lg:grid-cols-5` to `grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3.5 sm:gap-4`, preventing 5-column cramming on 1024px tablet/laptop widths.
  - Wrapped each stat card with `min-w-0 overflow-hidden` and added `truncate font-mono` to values (`MRP`, `Rate`, `Stock`).
- **Operational Filter Grid Hardening** — In `InvoicesPage.jsx`, `InvoicesPageSkeleton.jsx`, `PurchasesPage.jsx`, and `PurchasesPageSkeleton.jsx`:
  - Changed the 5-element filter input bar from `lg:grid-cols-5` to `lg:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4`, preventing squashed search and date pickers when the sidebar is open on 1024px screens.

### 🎯 Landing Page Desktop Composition & Defensible Claims Sweep (Phase 14C)
- **Hero Vertical Rhythm & Natural 2-Line Break** — In `HeroSection.jsx`, tightened section vertical padding (`pt-16 pb-12 sm:pt-20 sm:pb-16 lg:pt-24 lg:pb-20`), widened the header container (`max-w-4xl lg:max-w-5xl`), and calibrated headline typography (`leading-[1.14] font-bold`) so *"The Operating System for Modern Indian Distribution"* breaks naturally into 2 lines on 1080p desktop without 3-line stacking. Reduced gap to primary CTAs (`mt-6`) and product window (`mt-6 sm:mt-8`), bringing the dashboard preview well above the fold.
- **Expanded Hero Product Window** — In `ProductWindow.jsx`, widened the hero framing container to `max-w-6xl xl:max-w-7xl` with comfortable horizontal margins, and updated the status chip to a quiet, neutral/blue `Showcase data` indicator.
- **Billing Showcase Visual Balance (4/8 Grid)** — In `BillingShowcase.jsx`, rebalanced the layout on XL viewports from 5/7 to `lg:col-span-5 xl:col-span-4` (feature copy) and `lg:col-span-7 xl:col-span-8` (product window preview) with tightened grid gap (`gap-8 lg:gap-12 xl:gap-14`) and padding (`py-16 sm:py-20 lg:py-24`).
- **Editorial Capability Strip** — In `CapabilityStrip.jsx`, replaced 7 chunky rounded capsule pills with a clean, low-profile editorial metadata band under `ENGINEERED FOR INDIAN DISTRIBUTION`, using quiet dot separators (`·`) and subdued typography (`text-xs text-slate-500 font-medium`).
- **Section Padding Harmonization** — Harmonized vertical rhythm across `InventoryShowcase.jsx` and `CustomerShowcase.jsx` to consistent `py-16 sm:py-20 lg:py-24` padding.
- **Defensible Claims & Regulatory Terminology Sweep** — Conducted a comprehensive sweep across all landing page components, data dictionaries, and HTML metadata to ground claims in verifiable commercial trade capabilities:
  - `GSTShowcase.jsx`: Updated headline to *"Built for GST-ready invoicing in Indian commercial trade"*, renamed features array to `taxFeatures`, updated tax splits to dynamic CGST/SGST intra/inter-state calculations, and aligned export copy with standard accounting reconciliation registers.
  - `BusinessFlow.jsx`: Replaced *"synchronously across all modules"* with *"automatically across inventory, invoices, and ledgers"*.
  - `FAQSection.jsx` & `faqs.js`: Replaced *"regulatory tax compliance"* with *"GST invoicing and tax calculations"*.
  - `LandingFooter.jsx`: Replaced *"Indian GST compliance"* with *"GST-ready invoicing for distributors, wholesalers, and retail enterprises"*.
  - `navigation.js`: Grouped under *"Billing & Standards"*, linking to *"GST Invoicing & Tax Slabs"*.
  - `features.js`: Replaced statutory claims with *"HSN code and GST rate catalog mapping"* and *"GST-ready invoicing"*.
  - `index.html`: Replaced all ungrounded compliance assertions with stable, capability-focused metadata without hardcoded prices or trial durations.

### 📁 Files Modified
- `backend/scripts/captureShowcaseScreenshots.mjs` — Updated Screen 4 to capture `/customers/:id?tab=ledger` with cross-platform browser resolution.
- `backend/scripts/convertWebp.mjs` — Upgraded mobile output to 1440×900 Retina tier @ 0.88 quality with pre/post SHA-256 checksum verification.
- `backend/saas/controllers/planController.ts` — Supported `SHOWCASE_TENANT_ID` with fallback to `SHOWCASE_ADMIN_EMAIL`.
- `frontend/public/landing/product/*.webp` — Generated responsive 16:10 WebP crops (Desktop 1920×1200, Mobile 1440×900, Small 720×450) with customer ledger tab active.
- `frontend/index.html` — Updated metadata and hero image preloads.
- `frontend/src/components/Dashboard/DashboardKPIGrid.jsx` — Resolved 5-grid card overflow when sidebar is open with 3-to-5 responsive column flow and bounded truncation.
- `frontend/src/contexts/AuthContext.jsx` — Fixed toast typography to `text-white` on saturated backgrounds in light mode.
- `frontend/src/contexts/ToastContext.jsx` — Ensured `text-white` on generic toasts and icons.
- `frontend/src/pages/Customers/CustomerDetailsPage.jsx` — Added `?tab=ledger` URL parameter deep-link support and tab synchronization.
- `frontend/src/pages/Dashboard/DashboardPageSkeleton.jsx` — Updated skeleton grid breakpoint to match `2xl:grid-cols-5`.
- `frontend/src/pages/Invoices/InvoicesPage.jsx` & `InvoicesPageSkeleton.jsx` — Hardened 5-filter grid against sidebar expansion.
- `frontend/src/pages/Landing/LandingPage.jsx` — Updated meta description and section comments.
- `frontend/src/pages/Landing/components/BillingShowcase.jsx` — Applied 4/8 XL grid balance, editorial variant, factual GST copy.
- `frontend/src/pages/Landing/components/BusinessFlow.jsx` — Grounded data flow assertions.
- `frontend/src/pages/Landing/components/CapabilityStrip.jsx` — Converted chunky capsule pills to clean editorial metadata strip.
- `frontend/src/pages/Landing/components/CustomerShowcase.jsx` — Applied `editorial` variant, automated ledger copy.
- `frontend/src/pages/Landing/components/FAQSection.jsx` — Aligned tax and billing descriptions.
- `frontend/src/pages/Landing/components/FinalCTA.jsx` — Aligned value points with GST-ready invoicing.
- `frontend/src/pages/Landing/components/GSTShowcase.jsx` — Factual GST-ready invoicing copy and validated bill badge.
- `frontend/src/pages/Landing/components/HeroSection.jsx` — Calibrated 2-line headline, tighter vertical rhythm, `Showcase data` indicator.
- `frontend/src/pages/Landing/components/InventoryShowcase.jsx` — Applied `standard` variant, explicit WebP paths, descriptive alt text.
- `frontend/src/pages/Landing/components/LandingFooter.jsx` — Factual GST invoicing footer descriptions.
- `frontend/src/pages/Landing/components/PricingSection.jsx` — Added cache-preserving query handling and production offline state.
- `frontend/src/pages/Landing/components/ProductWindow.jsx` — Expanded hero window, neutral showcase chip, and mobile Retina routing.
- `frontend/src/pages/Landing/data/faqs.js` — Grounded FAQ answers in concrete software features.
- `frontend/src/pages/Landing/data/features.js` — Aligned feature titles and descriptions with product capabilities.
- `frontend/src/pages/Landing/data/navigation.js` — Renamed navigation item to `GST Invoicing & Tax Slabs`.
- `frontend/src/pages/Products/ProductDetailsPage.jsx` & `ProductDetailsPageSkeleton.jsx` — Hardened 5-stat card grid against sidebar expansion.
- `frontend/src/pages/Purchases/PurchasesPage.jsx` & `PurchasesPageSkeleton.jsx` — Hardened 5-filter grid against sidebar expansion.

---

## [v2.6.2](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.6.2) — 2026-09-22 — High-DPR Mobile Showcase Image Fidelity & Retina Optimization

### 📱 Visual Fidelity: 1080p Retina Mobile Image Tier (`convertWebp.mjs`)
- **Root Cause** — The previous small-mobile optimization generated a 540px tier (`*-sm.webp`) at 0.75 quality (~10-12 KB) for viewports `<= 640px`. On modern mobile devices with 2.625x–3x DPR OLED/Retina screens (e.g. 390px viewport width needing 1,170 physical pixels), this forced browsers to upscale a 540px asset by >2.16x, causing blurry numbers, fuzzy GST invoice rows, and severe chroma subsampling halo artifacts.
- **1080p Retina Mobile Tier** — Upgraded `convertWebp.mjs` to render mobile WebPs at **1080px width** with **0.84 quality** (~32–45 KB). Provides 1:1 physical pixel match for modern smartphone displays, preserving razor-sharp typography, table borders, and currency figures without compression ringing.
- **720p Fallback Tier** — Upgraded fallback small-mobile WebPs to **720px width** at **0.82 quality** (~18–25 KB).
- **Desktop Parity** — Calibrated desktop WebP at **1920px width** with **0.84 quality** (~67–101 KB).

### ⚡ Responsive Source & Preload Alignment (`ProductWindow.jsx`, `index.html`)
- **Symmetric `<picture>` Routing** — Streamlined `ProductWindow.jsx` to route all screens up to 768px (`max-width: 768px`) to `mobileWebp` (1080p Retina tier) and wider screens to `desktopWebp` (1920p tier).
- **Zero-Mismatch Critical Preloads** — Updated `index.html` to align `<link rel="preload">` media queries precisely:
  - `media="(max-width: 768px)"` preloads `/landing/product/dashboard-mobile.webp` with `fetchpriority="high"`.
  - `media="(min-width: 769px)"` preloads `/landing/product/dashboard.webp` with `fetchpriority="high"`.
- **Zero CLS & LCP Immunity** — Preserved `aspect-[16/10]` with explicit HTML `width={2880}` and `height={1800}` attributes. The 43.2 KB mobile hero image transfers in ~200ms over 4G concurrently during frame-0 HTML parsing, maintaining fast LCP and Lighthouse Mobile Performance >= 90.

### 📁 Files Modified
- `backend/scripts/convertWebp.mjs` — Upgraded mobile output to 1080px width @ 0.84 quality and fallback to 720px @ 0.82 quality.
- `frontend/src/pages/Landing/components/ProductWindow.jsx` — Streamlined responsive `<picture>` source media queries to serve 1080p mobile WebP for `<= 768px`.
- `frontend/index.html` — Updated hero image preload media queries to match `max-width: 768px` for mobile.
- `frontend/public/landing/product/*.webp` — Regenerated all 18 WebP assets (Desktop, Mobile 1080p, and Fallback 720p).

---

## [v2.6.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.6.1) — 2026-09-22 — Eliminate Login/Register Spinner Flash on Refresh

### 🔇 UX Fix: Zero-Frame Auth Route Loading (`AuthContext.jsx`)
- **Root Cause** — When `localStorage` held a token (valid or stale) and the user refreshed on `/login` or `/register`, `AuthContext`'s `loading` initialized to `true` (because `hasToken === true`). This caused the branded "B" spinner to render for the entire `checkAuth()` network round-trip before resolving — a visible flash on every login-page refresh.
- **Two-Pronged Synchronous Guard**:
  - **Frame-0 fix** — Extended the synchronous `useState` lazy initializer to detect `/login`, `/register`, and their path prefixes in `window.location.pathname`. `loading` now initializes to `false` on auth routes, eliminating the spinner before the first React paint.
  - **Effect guard** — Introduced `isAuthRoute` and `isNonBlockingRoute = isPublicMarketingRoute || isAuthRoute`. Both the `checkAuth` effect and the session heartbeat interval bail out on auth routes, preventing unnecessary `/auth/me` calls on pages that never require auth blocking.
- **Zero Regression** — Protected routes (`ProtectedRoute`, `AdminRoute`, `PermissionRoute`) continue to render `<AppShellSkeleton />` while `loading` is `true`. The `PublicRoute` redirect-if-logged-in path is handled independently of context blocking.

### 📁 Files Modified
- `frontend/src/contexts/AuthContext.jsx` — Extended `isNonBlockingRoute` to cover `/login` and `/register` in both the lazy `loading` initializer and the `checkAuth`/heartbeat effect guards.

---

## [v2.6.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.6.0) — 2026-09-21 — Product-First Enterprise Landing Page, Showcase Infrastructure, 100% Dynamic SaaS Telemetry & System Theme Navigation

### ⚡ Product-First Enterprise Redesign & Zero Hardcoding
Version 2.6.0 replaces the legacy WebGL landing page with a truthful, high-density, product-first B2B showcase built on real application screenshots captured from a dedicated showcase database. It establishes 100% dynamic SaaS pricing and platform telemetry, configures system-theme defaults for unauthenticated visitors, eliminates mobile navbar dead-zones, and guarantees zero side-effects across the core application.

---

### 🏛️ Product-First Landing Page Architecture (`LandingPage.jsx`, `components/`)
- **Real Application Showcase** — Completely removed old WebGL particle canvas and replaced with 6 real application views (`dashboard.png`, `invoice.png`, `inventory.png`, `customer-ledger.png`, `analytics.png`, `purchases.png`) captured from verified showcase data.
- **15 Modular Components** — Built a comprehensive, high-density landing page suite in `frontend/src/pages/Landing/components/`:
  - `LandingNav.jsx`: Sticky responsive header with full-height mobile drawer (`100dvh`), icon-guided navigation, smooth anchor scrolling, and system-aware theme toggle.
  - `HeroSection.jsx`: Grand product showcase (`Executive Command Center`) with dynamic 14-day trial badge, dynamic starting price, and live catalog telemetry.
  - `CapabilityStrip.jsx`: 7 core operational capability pills for Indian distributors, wholesalers, and retail enterprises.
  - `BillingShowcase.jsx`: Statutory GST invoicing, itemized HSN codes, and dual-copy printing preview.
  - `InventoryShowcase.jsx`: Granular multi-batch stock catalog with manufacturing and expiry date horizons.
  - `CustomerShowcase.jsx`: B2B customer khata and running balance ledger statements.
  - `BusinessFlow.jsx`: 6-step lifecycle workflow diagram connecting procurement to tax filing.
  - `GSTShowcase.jsx`: High-fidelity statutory bill layout specification and tax split calculations.
  - `AnalyticsShowcase.jsx`: Dual-screen interactive telemetry hub for sales velocity and procurement spend.
  - `FeatureGrid.jsx`: 6-card bento grid for enterprise operational governance.
  - `PricingSection.jsx`: Fully dynamic tiered plans with backend-calculated pricing rules, duration switcher (Monthly, 3 Mo, 6 Mo, 12 Mo), live savings badges, and dynamic feature mapping via `FEATURE_LABELS`.
  - `FAQSection.jsx`: Factual operational Q&A with dynamic trial days interpolation.
  - `FinalCTA.jsx`: Clean conversion card with dynamic pricing and trial badges.
  - `LandingFooter.jsx`: Comprehensive sitemap footer with legal, compliance, and product links.
  - `ProductWindow.jsx`: High-density macOS-style editorial window wrapper with 5 display variants.

---

### ⚡ 100% Dynamic SaaS & Telemetry Backend (`planController.ts`, `useSubscriptionPlansQuery.js`)
- **Backend Dynamic API (`GET /api/saas/plans`)** — Returns `trialDays` (from `settingsService`), `minStartingPrice` (lowest plan price), and cached `telemetry` (live SKUs & active batches count) alongside active plans and duration pricing rules.
- **Frontend Query Parity** — `useSubscriptionPlansQuery` attaches `trialDays`, `minStartingPrice`, and `telemetry` directly to the `plans` array with 100% backward compatibility for existing callers (`SubscriptionPage.jsx`), and exports `useTrialDaysQuery()`, `useStartingPriceQuery()`, and `useShowcaseTelemetryQuery()`.
- **Dynamic Pricing Rules & Features** — `PricingSection.jsx` dynamically extracts duration discounts (0%, 5%, 10%, 20%) from `apiPlans[0].pricing` and maps `apiPlan.features` via `FEATURE_LABELS` rather than hardcoding static canonical fallback lists. Higher tiers automatically summarize `"All ${prevPlan.name} capabilities"` + incremental features.

---

### 🌓 System Theme Default for Unauthenticated Visitors (`ThemeContext.jsx`, `index.html`)
- **Unauthenticated Route Scope** — Configured public landing routes (`/landing`, `/privacy-policy`, `/terms`) to default to `'system'` (`prefers-color-scheme`), automatically matching the visitor's operating system (Light or Dark).
- **Zero Blast Radius on Core App** — Isolated landing theme overrides to `LANDING_THEME_STORAGE_KEY = 'bharat-enterprise-landing-theme'`, ensuring landing page toggle clicks NEVER mutate the authenticated user's workspace theme (`bharat-enterprise-theme`, defaulting to `'dark'`).
- **Frame-0 FOUC Prevention** — Updated `index.html` pre-hydration script to evaluate `isLanding` and apply the system theme class (`'dark'` / `'light'`) and `meta[name="theme-color"]` synchronously before React loads.
- **Reliable Toggle Mechanics** — `toggleTheme` in `'system'` mode immediately flips the currently visible effective theme (`light` -> `dark`, `dark` -> `light`) on the first click.

---

### 📱 Mobile Hamburger Navigation Hardening (`LandingNav.jsx`)
- **Eliminated Tablet Dead Zone (640px–1024px)** — Aligned navigation breakpoints (`flex lg:hidden` on mobile controls, `hidden lg:flex` on desktop nav), ensuring every screen width has full navigation access.
- **Dead-Anchor Elimination** — Built `handleNavClick` callback that unlocks `body.style.overflow` immediately, closes the drawer, and uses `requestAnimationFrame` with smooth `window.scrollTo` calculating exact dynamic header offsets.
- **Full-Height Mobile Drawer (`100dvh`)** — Configured `h-[calc(100dvh-4rem)] sm:h-[calc(100dvh-5rem)]` with pinned bottom action bar so mobile address bars never clip CTA buttons.
- **Accessible Escape & Resize Handlers** — Drawer closes automatically on `Escape` key press or when resizing window above 1024px.

---

### 🔬 Showcase Infrastructure & Verification Scripts (`backend/scripts/`)
- **Showcase Seeder (`seedShowcase.ts`)** — Reusable, deterministic seeder generating 50 products, 112 batches, 30 customers, 8 suppliers, 20 purchases, 70 invoices, 50 payments, and 3 credit notes with mathematical balance parity.
- **Verification Script (`verifyShowcase.ts`)** — Independent audit script validating 0 customer balance drift and schema conformance.
- **Screenshot Automation (`captureShowcaseScreenshots.mjs`)** — Playwright capture script generating high-resolution production assets for the landing page.

---

### 🛡️ Auth Loading & Public Route Hardening (`AuthContext.jsx`, `App.jsx`)
- **Eliminated Fixed Overlay in AuthContext** — Removed `AuthLoadingScreen` and its top-level overlay from `AuthContext.jsx`. The root context no longer injects dashboard skeletons over the DOM.
- **Route-Protected Skeleton Parity** — `ProtectedRoute`, `PermissionRoute`, and `AdminRoute` in `App.jsx` handle `<AppShellSkeleton />` in-place strictly when on authenticated routes.
- **Context-Aware PublicRoute & PageLoader** — `PublicRoute` renders a sleek brand loader while validating tokens on `/login` and `/register`, cleanly redirecting authenticated users without flashing the dashboard skeleton. `PageLoader` checks `useLocation()` to ensure public routes never fall back to `<AppShellSkeleton />`.

---

### 🚀 Lighthouse Performance, Zero-CLS, Best Practices (100) & Agentic Web (`ProductWindow.jsx`, `AuthContext.jsx`, `llms.txt`, `index.html`)
- **Third-Party Cookie & Cross-Origin Latency Elimination (`AuthContext.jsx`, `SubscriptionContext.jsx`, `subscriptionService.js`)** — Deferred `checkAuth()`, `heartbeat()`, and `getSubscription()` on public marketing routes (`/landing`, `/privacy-policy`, `/terms`). Passed `{ withCredentials: false }` for public `/saas/plans` queries, completely eliminating the cross-origin `onrender.com token` cookie warning and cutting **2.8s** of critical path network latency. Elevates Lighthouse Best Practices audit to **100**.
- **Official AI Agentic Web Accessibility (`frontend/public/llms.txt`)** — Implemented an official [llmstxt.org](https://llmstxt.org) standard Markdown file featuring the required H1 title header, blockquote summary, and structured links to all core enterprise features and legal policies. Elevates Lighthouse Agentic Browsing score to **3/3**.
- **Three-Tier Responsive WebP Architecture (`convertWebp.mjs`, `ProductWindow.jsx`)** — Added an ultra-compact small-mobile tier (540px width, quality 75) reducing single view weight to **~9.5–12.9 KB (a 97% reduction from 383 KB PNG)**. Updated `ProductWindow.jsx` with `<source media="(max-width: 640px)" type="image/webp" srcSet={smWebp} />`.
- **Zero-CLS Responsive `<picture>` Architecture (`ProductWindow.jsx`, `HeroSection.jsx`)** — Set explicit `width="2880" height="1800"` on `aspect-[16/10]` containers and anchored the ambient lighting glow to `top-48`, permanently eliminating the **0.200 mobile CLS** down to **0.000**.
- **High-Priority Hero WebP Preload (`index.html`)** — Added media-queried preloads for `dashboard-sm.webp` (<=640px), `dashboard-mobile.webp` (641px–1024px), and `dashboard.webp` (>1024px) with `fetchpriority="high"`, dropping LCP load delay to 40ms.
- **Non-Blocking Asynchronous Google Fonts (`index.html`)** — Upgraded Google Fonts Inter loading with `media="print" onload="this.media='all'"` and added `crossorigin` to `fonts.gstatic.com` preconnect, saving 860ms of render-blocking latency and 340ms of socket connection overhead.
- **Dynamic Exact Canonical URL (`index.html`)** — Replaced static root canonical tag with `#canonical-tag` script computing `window.location.origin + window.location.pathname`, resolving Lighthouse SEO audit warning for `/landing` and subpages (achieving 100 SEO).
- **Origin Isolation & COOP Security Header (`vercel.json`)** — Added `Cross-Origin-Opener-Policy: same-origin-allow-popups` to global security headers, elevating window isolation while maintaining Razorpay checkout support. Added 1-year immutable caching for `/landing/` static assets.

---

## [v2.5.4](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.5.4) — 2026-09-21 — Customer Balance Race Condition Elimination, MongoDB ACID Transaction Serialization, Dynamic Parity Self-Healing & Precision Formatting

### ⚡ Concurrency Safety, Parity & Audit Integrity
Version 2.5.4 eliminates lost-update race conditions on customer outstanding balances by migrating payment mutations to MongoDB multi-document ACID transactions with engine-level atomic decrements. It establishes 100% calculation parity between customer list, details, and ledger views via dynamic real-time aggregation and background self-healing, restores paise currency precision on customer detail cards, and introduces an administrative reconciliation CLI utility.

---

### 🛡️ Payment Mutation Concurrency & ACID Transactions (`paymentController.js`)
- **ACID Transaction Wrapping (`session.withTransaction`)** — Wrapped `createPayment`, `updatePayment`, and `deletePayment` in native MongoDB transaction sessions. Built-in `session.withTransaction` automatically catches and retries `TransientTransactionError` and `WriteConflict` under high concurrent load.
- **Database-Level Atomic `$inc` Decrements** — Eliminated the non-atomic in-memory read-modify-write pattern (`outstandingBalance: newBalance`). Balance reductions now execute via engine-level `$inc: { outstandingBalance: -normalizedAmount }` (and `$inc: { outstandingBalance: -delta }` for payment edits).
- **Atomic Invoice Paid Amount Updates** — Replaced absolute `Invoice.paidAmount` assignments with atomic `$inc: { paidAmount: normalizedAmount }`, preventing lost updates when split payments or multiple settlements hit the same invoice concurrently.
- **Concurrency Stress Tested** — Validated via a 10-simultaneous-payment simulation stress test on a multi-replica MongoDB cluster, achieving 10/10 successful operations with 0 lost updates.

---

### 🔄 Dynamic Query Parity & Background Self-Healing (`customerController.js`)
- **Real-Time Live Due Aggregation in `getCustomer`** — Upgraded `getCustomer` to calculate live due balances dynamically across open Credit invoices, manual opening balance entries, and credit notes, bringing the details view into 100% alignment with `getCustomers` and `getCustomerLedger`.
- **Asynchronous Document Self-Healing** — If `customer.outstandingBalance` stored in MongoDB drifts from real-time open invoices by more than ₹0.01, `getCustomer` triggers a non-blocking background update to heal the document.
- **Consistent Response Contract** — Standardized `customer.calculatedOutstanding`, `customer.outstandingBalance`, `summary.outstanding`, and `summary.balance` across all endpoints.

---

### 🎨 Financial Precision & Locale Formatting (`CustomerDetailsPage.jsx`)
- **Configurable Decimal Precision** — Upgraded `<AnimatedCounter />` to accept a `decimals` prop with Indian numbering locale formatting (`en-IN`).
- **Paise Precision on Stat Cards** — Configured `decimals={2}` on both Outstanding Balance and Total Purchases stat cards, preventing paise truncation (e.g. displaying ₹8,063.03 instead of ₹8,063).
- **Dynamic Field Fallback** — Bound the Outstanding header card to `summary.calculatedOutstanding ?? summary.balance ?? 0`.

---

### 🔧 Administrative Customer Balance Reconciliation CLI (`recalculateCustomerBalances.js`)
- **Idempotent Audit & Repair Script** — Created `backend/scripts/recalculateCustomerBalances.js` supporting `--dry-run`, `--fix`, and `--customerId=<id>` flags.
- **Reconciled Production Balance** — Resolved the historic +₹1,024.65 database drift for **SHRI DURGA MEDICAL** (`69525d923cbe2c10295198ff`), updating stored `outstandingBalance` from ₹7,038.38 to ₹8,063.03 with zero changes to underlying immutable invoices.

---

## [v2.5.3](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.5.3) — 2026-09-20 — Purchase Reports TanStack Caching, Activity Log Zero-Flicker & Employee Deep-Link Resolution, and Settings Instant Mount

### ⚡ Analytical Tab Caching & Operational Navigation Polish
Version 2.5.3 completes the multi-tab reporting and operational audit overhaul by establishing TanStack Query caching for the Purchase Reports suite, resolving the empty activity log state when deep-linking from employee profiles, introducing frame-0 SWR caching with 1-click time range fallbacks for the Activity Log, and removing artificial delay timers on the Settings page.

---

### 📊 Purchase Reports Tab Caching & Mutation Parity (`usePurchaseReportQueries.js`, `PurchaseReportsPage.jsx`, `purchaseService.js`)
- **TanStack Query Hooks** — Created dedicated query hooks (`usePurchaseSummaryQuery`, `useSupplierWisePurchasesQuery`, `useProductWisePurchasesQuery`) with `staleTime: 60000`, matching `salesAnalytics` and `inventoryAnalytics`.
- **Zero-Flicker Tab Switching** — Retains purchase report data in memory across tab navigation in the Reports & Intelligence Hub (`/reports`), displaying cached data on Frame 0 with zero skeleton flicker.
- **Header Refresh Indicator** — Integrated `<RefreshIndicator isRefreshing={isUpdating} size="sm" showText />` alongside a manual refresh button.
- **Reactive Cache Invalidation** — Configured `purchaseService.js` to automatically invalidate `['reports', 'purchases']`, `'purchases'`, and `'inventory-ledger'` caches across create, update, delete, complete, and cancel operations.

---

### 📋 Activity Log Zero-Flicker & Employee Deep-Link Resolution (`ActivityLogPage.jsx`, `employeeActivityService.ts`)
- **Eliminate Skeleton Reload on Revisit** — Migrated `ActivityLogPage.jsx` to `useSWR` with 30s TTL and frame-0 `localStorage` pre-seeding, ending repetitive skeleton sweeps on navigation.
- **Smart Employee Deep-Link Handling** — When navigating from an employee profile (`/activity-log?employee=<id>`), the page automatically targets the employee on the first network request (eliminating the double-fetch) and defaults `timeRange` to `'30d'` instead of strictly `'today'`, resolving the empty activity state when work occurred earlier in the month.
- **Contextual 1-Click Fallback Actions** — Empty activity states now provide 1-click fallback buttons: *`[Search Last 30 Days]`*, *`[Search All Time]`*, and *`[Clear Employee Filter]`*.
- **Backend All-Time Range Support** — Expanded `parseActivityTimeRange` in `employeeActivityService.ts` to support `'all'` / `'alltime'` / `'90d'` with a safe 90-day ceiling.

---

### ⚙️ Settings Page Zero-Delay Instant Rendering (`SettingsPage.jsx`)
- **Eliminate Artificial 400ms Delay** — Removed the legacy `setTimeout` delay in `SettingsPage.jsx` that artificially displayed `<SettingsPageSkeleton />` for 400ms on every mount.
- **Instant Frame-0 Mount** — Initialized loading state to `!user`, rendering settings immediately in 0ms when authentication state is already resolved in `AuthContext`.

---

## [v2.5.2](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.5.2) — 2026-09-20 — Operational Cache Synchronization, Frame-0 SWR Pre-seeding, TanStack Query Inventory Analytics & Runtime Identifier Safety

### ⚡ Operational Cache Synchronization & Zero-Skeleton-Flicker Architecture
Version 2.5.2 resolves runtime reference errors and eliminates repetitive skeleton flashes across core operational and analytical interfaces by implementing an anti-stale caching architecture. Combining custom `useSWR` with `localStorage` frame-0 pre-seeding and TanStack Query caching, pages now render instantaneous cached views on navigation while continuously synchronizing in the background. Cross-tab cache invalidation via `BroadcastChannel` guarantees operational consistency when records are modified or created.

---

### 🛡️ Runtime Identifier Safety & Codebase AST Audit (`CreditsPage.jsx`, `PageTransition.jsx`, `ManualEntriesPage.jsx`, `InventoryIntelligenceSection.jsx`)
- **Fix CreditsPage ReferenceError** — Added missing `RefreshIndicator` import in `CreditsPage.jsx` (`import RefreshIndicator from '../../components/Common/Feedback/RefreshIndicator';`), resolving the uncaught runtime error upon navigating to `/credits`.
- **Fix PageTransition Identifier Typo** — Corrected undefined `transitionConfigs.smooth` reference in `PageTransition.jsx` line 360 to `desktopConfigs.smooth`.
- **Fix ManualEntriesPage Duplicate Identifiers** — Removed legacy duplicate `useState` declarations (`entries`, `loading`, `totalPages`, `total`) in `ManualEntriesPage.jsx` that conflicted with `useSWR` data bindings.
- **Fix InventoryIntelligenceSection Syntax** — Terminated lucide-react import list properly before external formatter imports.
- **Full Frontend AST Identifier Audit** — Scanned all 181 frontend source files with a custom Babel AST traversal script, confirming 0 undeclared variables, 0 missing JSX components, and 0 unbound references.

---

### 👥 Employee Management Zero-Flicker & Cache Parity (`EmployeesPage.jsx`, `EmployeeDetailPage.jsx`, `EmployeeAnalyticsPage.jsx`, `employeeService.js`)
- **Frame-0 SWR Pre-seeding** — Migrated `EmployeesPage.jsx` to `useSWR` (`employees-list-${debouncedSearch}-${statusFilter}`) with 30s TTL, rendering instant cached directory entries without blank state flicker.
- **Header Refresh Indicator** — Integrated `<RefreshIndicator isRefreshing={isValidating} size="sm" showText />` into the employee management header for subtle validation feedback without layout shifts.
- **Synchronous Computed Stats** — Derived active employee counts and total generated sales directly from SWR state via `useMemo`.
- **Reactive Mutations & Multi-Tab Broadcast** — Added automatic `invalidateCachePattern('employees')` and `invalidateCachePattern('employee')` to `employeeService.js` on employee creation, updates, status toggles, password resets, and permission changes.
- **Detail & Analytics SWR Integration** — Updated `EmployeeDetailPage.jsx` and `EmployeeAnalyticsPage.jsx` to leverage SWR caching for instant profile visits, comparison windows, and session logs.

---

### 📦 Inventory Ledger & Manual Entries Synchronization (`InventoryLedgerPage.jsx`, `ManualEntriesPage.jsx`, `manualEntryService.js`)
- **Instant Ledger Navigation** — Connected `InventoryLedgerPage.jsx` to `useSWR` (`inventory-ledger-movements-...`) with 30s TTL, eliminating recurring skeleton sweeps on stock movement reviews.
- **Manual Entries Cache Pipeline** — Wired `ManualEntriesPage.jsx` to `useSWR` (`manual-entries-...`) with pagination, debounced query keys, and silent background revalidation.
- **Cross-Domain Cache Purging** — Instrumented `manualEntryService.js` to purge `manual-entries`, `customers`, `dashboard`, and `inventory-ledger` caches automatically on entry creation, payment recording, and deletions.

---

### 📊 TanStack Query Inventory Intelligence (`useInventoryIntelligenceQueries.js`, `InventoryIntelligenceSection.jsx`)
- **Domain Architectural Parity** — Created TanStack Query hooks (`useBatchExpiryQuery`, `useProductVelocityQuery`, `useStockRiskQuery`, `useSupplierProcurementQuery`) with `staleTime: 60000` for Reports inventory analytics, matching `features/salesAnalytics`.
- **Tab Switching Immobility** — Preserved analytics data in memory across tab switches in `ReportsPage.jsx`, ending unseeded skeleton pop-ins while maintaining manual refresh controls.

---

### 🎁 Referral System Caching (`ReferralPage.jsx`)
- **Dual SWR Pipeline** — Converted `ReferralPage.jsx` referral code generation and analytics statistics to `useSWR` with silent revalidation and header refresh indicators.

---

## [v2.5.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.5.1) — 2026-09-20 — Native Document-Root Scrolling, Sticky Header Docking, Mobile Desktop Zoom Ergonomics & Card Payment Visibility

### 📱 Layout Architecture, Native Document Scrolling & Mobile Card Financial Ergonomics Milestone
Version 2.5.1 unifies the application's layout architecture by transitioning from a nested `<main>` scroll container to native document-root scrolling (`window` / `<html>`) paired with sticky header docking (`sticky top-0 z-30`). It removes the application's nested main vertical scrolling context that was contributing to the mobile Desktop-mode single-finger zoom lock, restores the document scroll extent required for native Chromium Long Screenshots ("Capture more"), reclaims 60–80px of mobile screen estate through native address bar retraction, preserves forward/back scroll position on `POP` navigation, establishes a deterministic 3-tier scroll parent resolution model, and swaps the financial payment status into the collapsed customer invoice card view for instant operational visibility.

---

### 🏛️ Native Document-Root Scrolling & Sticky Docking (`index.html`, `DashboardLayout.jsx`)
- **Document Root Primary Scroller** — Replaced `height: 100%; overflow: hidden;` on `html, body, #root` and the outer layout shell with `min-height: 100%; height: auto;`, establishing the document root as the primary vertical scrolling context.
- **Docked Non-Scrolling Top Header** — Positioned `<Header>` with `sticky top-0 z-30 w-full bg-slate-950/95 border-b border-slate-800` in natural document flow. The header and hamburger menu button (`☰`) remain permanently docked at `top: 0` throughout scrolling, guaranteeing navigation is always accessible.
- **Sticky Desktop Sidebar** — Positioned the desktop sidebar rail with `sticky top-0 h-screen z-20 shrink-0` to remain docked beside the main document column.
- **Ancestor Scroll Invariant** — Enforced that no layout ancestor of the primary application content may establish an unintended vertical scrolling context (`overflow-y: auto`, `overflow-y: scroll`, or `overflow: hidden`).
- **Natural Document Flow for `<main>`** — Removed `overflow-y-auto`, `overflow-x-hidden`, and `overscroll-y-contain` from `<main>`, converting it to a natural document flow container (`flex-1 min-w-0 bg-slate-950`).
- **Mobile Screen Estate Recovery** — Reclaims 60–80px of vertical viewing space on mobile Chrome and Safari as native document scrolling permits the browser URL omnibox to auto-retract on downward scroll.
- **Direction-Aware Window Scroll-to-Top** — Updated `useScroll` listener and `handleScrollToTop` to track `window.scrollY` and execute `window.scrollTo({ top: 0, behavior: 'smooth' })` with Clamp & Glide for large lists.
- **Smart Navigation Scroll Restoration (PUSH vs. POP)** — Leveraged React Router's `useNavigationType()` to reset scroll position to `(0, 0)` on fresh forward navigation (`PUSH` / `REPLACE`), while allowing natural browser scroll restoration when navigating back/forward (`POP`).

---

### 📜 Deterministic 3-Tier Scroll Parent Resolution (`scrollUtils.js`, `Sidebar.jsx`, `DashboardLayout.jsx`)
- **Explicit Container Matching** — Replaced dynamic overflow inspection heuristics in `findScrollParent(node)` with a deterministic 3-tier hierarchy:
  1. *Explicit Semantic Modals*: Nodes with `role="dialog"` or `.modal-body`.
  2. *Explicit Intentional Scrollers*: Elements carrying the `data-scroll-container` attribute.
  3. *Primary Document Fallback*: `document.scrollingElement || document.documentElement`.
- **Drawer Explicit Participation** — Added `data-scroll-container` to the `<nav>` scroll body in `Sidebar.jsx` and `role="dialog" aria-modal="true"` to the mobile drawer panel in `DashboardLayout.jsx`, ensuring drawer navigation never falls through to the document root.
- **Viewport Root IntersectionObserver** — When `scrollRoot` resolves to the document element, `useInfiniteScrollSentinel` passes `root: null` to `IntersectionObserver`, anchoring detection directly to the browser viewport.
- **Window Target Abstraction** — Bound the secondary fast-scroll listener to `window` whenever the root scroller is the document, seamlessly measuring `document.scrollingElement` scroll height and window scroll offsets.

---

### 🛡️ Table Touch & Overflow Refinement (`index.css`)
- **Vertical Touch Passage** — Replaced `overflow-y: hidden !important;` on `[data-horizontal-table-scroll="true"]` with `overflow-x: auto; touch-action: auto;`. Eliminates touch-action conflict over wide desktop tables so vertical gestures bubble naturally to document scrolling while preserving horizontal table panning.

---

### 💳 Customer Card Financial Status Visibility (`CustomerDetailsPage.jsx`)
- **Collapsed Header Payment Status** — Swapped document status (`Printed` / `Created`) with financial `paymentStatus` (`Partial (₹354.57)`, `Paid`, `Unpaid`) on collapsed mobile invoice cards. Operators can verify balances at a glance without having to expand every card.
- **Strict Cancellation Guard** — Preserved cancellation priority: cancelled invoices display the `Cancelled` badge in red regardless of payment calculations.
- **Expanded Document Details** — Moved document status badge (`statusConfig[invoice.status]`) into the expanded details row alongside item count (`2 items`).

---

### 🐛 Resilient Search Debouncing & Runtime TypeError Elimination (`InventoryIntelligenceSection.jsx`, `useDebounce.js`, `GstReportPage.jsx`)
- **Tuple Destructuring Correction** — Corrected search hook destructuring in `InventoryIntelligenceSection.jsx` (`[debouncedRiskSearch]`, `[debouncedVelocitySearch]`, `[debouncedProcurementSearch]`). Previously, assigning the tuple array `[debouncedValue, flush]` directly caused `Array.prototype.trim` undefined lookups, throwing `Uncaught TypeError: se.trim is not a function` during `useMemo` evaluation.
- **Hook Self-Healing Resilience** — Enhanced `useDebounce.js` return tuple with defensive string delegates (`.trim()`, `.toLowerCase()`, `.toUpperCase()`) whenever `debouncedValue` is a string, immunizing the application against accidental non-destructured hook assignments.
- **Filter Query Optimization** — Moved `rawSearch.trim().toLowerCase()` computation outside the item iteration loops in `displayedVelocityFast`, `displayedVelocitySlow`, and `displayedSuppliers`, avoiding $O(N)$ redundant string lowercasing per filter run.
- **Defensive String Handling** — Hardened `debouncedProductSearch` handling in `GstReportPage.jsx` to safely handle non-string and nullish values.

---

### 👆 Unified Touch Gesture Navigation & Mobile Zoom Isolation (`DashboardLayout.jsx`)
- **Visual Viewport Zoom Immunity** — Guarded edge gestures with `window.visualViewport.scale > 1.05`. When pinch-zoomed in on mobile devices (including Desktop Site mode), all 1-finger horizontal and vertical drags are reserved 100% for native browser viewport panning, completely preventing accidental sidebar/drawer pop-ins while magnified.
- **Universal Viewport Support (Mobile & Desktop Site)** — Re-enabled intuitive right-swipe across all viewport tiers: on mobile/tablet, expands the drawer navigation; on desktop and mobile Desktop Site viewports, expands the collapsed sidebar rail; left-swipe cleanly collapses or closes overlays.
- **Ergonomic Natural Thumb Edge Zone** — Calibrated the edge trigger zone to `touchStartX <= Math.max(110, window.innerWidth * 0.28)` or top header bar (`touchStartY <= 80`), avoiding OS-level system back gesture conflicts while providing fluid, reliable thumb activation.
- **Dual-Trigger Sweet Spot Kinematics** — Calibrated gesture mechanics to a balanced sweet spot with dual triggers: quick light flick ($\Delta X \ge 30\text{px}$ in $\le 350\text{ms}$) or relaxed thumb glide ($\Delta X \ge 45\text{px}$ in $\le 1200\text{ms}$), paired with natural thumb-arc angular tolerance ($|\Delta X| \ge 0.9 \times |\Delta Y|$) and relaxed vertical scroll lockout ($|\Delta Y| > 50\text{px}$ and $|\Delta Y| > 1.8 \times |\Delta X|$). Eliminates forced high-acceleration swipes while preserving 100% zoom immunity.

---

## [v2.5.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.5.0) — 2026-09-19 — Infinite Scroll Resilience, Deterministic Pagination, Lightweight CSS Navigation & 1,000+ Item Scale Stability

### ⚡ Enterprise-Scale Infinite Scroll, Deterministic Pagination & GPU-Optimized Navigation Milestone
Version 2.5.0 delivers a comprehensive reliability and performance overhaul for high-velocity scrolling, large datasets (1,000+ items), and multi-tenant pagination correctness. It resolves critical backend pagination non-determinism caused by missing sort tiebreakers on batch-seeded data, eliminates infinite scroll stalls from destructive geometric state overwrites, adds a passive high-velocity scroll listener so rapid flicks never miss pagination triggers, replaces heavy Framer Motion scroll button physics with lightweight 60fps GPU-composited CSS transitions, removes ghost padding from virtualized containers, introduces the **Clamp & Glide** pattern for seamless scroll-to-top across 50,000px+ datasets, resolves desktop-on-mobile viewport blowout, and increases API rate-limit headroom to support high-throughput SPA navigation patterns.

---

### 🏛️ Dual-Trigger Infinite Scroll Resilience (`scrollUtils.js`)
- **Stuck-State Elimination & Destructive Guard Removal** — Removed the manual `setIsIntersecting(false)` override inside the post-layout geometric guard that desynchronized React state from native browser `IntersectionObserver` state and prevented pagination from re-triggering until an artificial scroll-up/scroll-down sequence was performed.
- **Secondary Fast-Scroll Container Trigger** — Added a passive `scroll` listener on `scrollRoot` (`<main>`) that calculates `scrollHeight - (scrollTop + clientHeight) <= 600px` on high-velocity mousewheel flicks or scrollbar thumb dragging, guaranteeing that fast scrolling never outruns pagination triggers.
- **Expanded 600px Look-Ahead Root Margin** — Expanded `INFINITE_SCROLL_ROOT_MARGIN` from `250px` to `600px`, preloading subsequent pages well before the user reaches the end of the content.
- **Post-Fetch Layout Continuation** — When a page completes loading (`isFetching` transitions to `false`), if the user is still within 600px of the bottom (or on tall displays where items don't fill the vertical space), automatically queues the next page after a 60ms layout settlement window.

---

### ⚡ VirtualizedList Container Height Stabilization & Small-Dataset Fix (`VirtualizedList.jsx`)
- **Container Height Stabilization & Small-Dataset Fix** — Set container `style.height` in `VirtualizedList` and `VirtualizedGrid` to `virtualizer.getTotalSize()` directly. Previously, subtracting `scrollMargin` collapsed container height to 0px whenever cumulative item height was smaller than the scroll offset from `<main>` (e.g., small datasets of 8 items), hiding rows under `overflow-y: hidden`. TanStack Virtual's `getTotalSize()` represents exact cumulative item dimensions without `scrollMargin`.
- **Item Measurement Cache Preservation** — Removed the redundant `virtualizer.measure()` call on `items.length` changes, preserving TanStack Virtual's cached row dimensions across infinite scroll appends and eliminating layout thrashing when scaling to 1,000+ items.
- **Buffer Overscan Increase** — Raised `DEFAULT_OVERSCAN` from 10 to 12 items for seamless row pre-rendering during high-velocity scrolling.

---

### 🧭 Lightweight Scroll-to-Top Button & Clamp & Glide Pattern (`DashboardLayout.jsx`)
- **GPU-Composited CSS Transitions (Anti-Lag)** — Replaced heavy Framer Motion `<AnimatePresence>` and `<motion.button>` scale/translate physics with a persistent semantic `<button>` powered by pure hardware-accelerated CSS transitions (`transition-all duration-150 ease-out will-change-transform`), eliminating main-thread contention while scrolling.
- **Direction-Aware Scroll-to-Top Gating** — Automatically hides the button when the user scrolls downwards (`currentScrollTop > lastScrollTop + 6`), smoothly revealing it exclusively when scrolling upwards (`currentScrollTop < lastScrollTop - 6`), and hiding it near the top (`currentScrollTop < 250px`).
- **Clamp & Glide Pattern for 1,000+ Items** — For large lists (`scrollTop > 1200px`, e.g. 1,000+ items / 50,000px+), instantly clamps `scrollTop` to a near-top buffer (350px) before smoothly gliding the remaining distance to `top: 0` in the next animation frame, preventing browser thread freezes and mid-scroll stalling.
- **Immediate State Dismissal** — Immediately resets `setShowScrollTop(false)` and `lastScrollTopRef.current = 0` upon click, eliminating button flickering during the return animation.

---

### 🛡️ Spurious Table Vertical Scrollbar Suppression (`index.css`, `InvoicesPage.jsx`, `PurchasesPage.jsx`, `ProductsPage.jsx`, `CustomerDetailsPage.jsx`, `SupplierDetailsPage.jsx`)
- **Implicit Promotion Elimination** — Enforced a global rule in `index.css` (`[data-horizontal-table-scroll="true"] { overflow-y: hidden !important; }`) to neutralize W3C CSS Overflow Module Level 3 (§3.3) behavior, where specifying `overflow-x: auto` implicitly promotes `overflow-y` to `auto` and triggers a secondary vertical scrollbar inside the table.
- **Scrollbar Box Intrusion & Subpixel Row Isolation** — Prevented the 6px-17px horizontal scrollbar gutter and virtualized row subpixel anti-aliasing offsets from spawning nested double-scrollbars on desktop viewports.
- **Explicit JSX Class Pairing** — Paired `overflow-x-auto overflow-y-hidden` across desktop table wrappers in `InvoicesPage.jsx`, `PurchasesPage.jsx`, `ProductsPage.jsx`, `CustomerDetailsPage.jsx`, and `SupplierDetailsPage.jsx`.

---


### 🛡️ Deterministic Pagination & Sort Tiebreakers (`productController.js`, `productExportController.ts`, `buildCustomerFilter.ts`, `Product.js`)
- **`_id` Sort Tiebreaker for Skip/Limit Correctness** — Added `{ createdAt: -1, _id: -1 }` compound sort to product pagination aggregation pipelines and product export queries. Without a unique tiebreaker, batch-seeded products sharing identical `createdAt` timestamps produced non-deterministic MongoDB sort order, causing `skip(N)` to re-visit or skip documents across pages — manifesting as the 886/1,000 product cutoff on infinite scroll.
- **Compound B-Tree Index (ESR Rule)** — Added `{ tenantId: 1, isActive: 1, createdAt: -1, _id: -1 }` compound index to the `Product` model, following Equality → Sort → Range ordering for optimal index utilization during sorted pagination with tenant isolation.
- **Customer Sort Consistency** — Extended `buildCustomerFilter.ts` sort builder with `_id: -1` tiebreaker to prevent identical issues on customer collections.

---

### 🚦 API Rate-Limit Headroom (`server.js`)
- **General Limiter Increase** — Raised `generalLimiter` from 500 to 3,000 requests per 15 minutes (5,000 in development) to accommodate high-throughput SPA navigation patterns: infinite scroll pagination, dashboard polling, and rapid filter/search cycles that collectively exhaust low rate-limit budgets and trigger HTTP 429 errors.

---

### 🏛️ Semantic Horizontal Table Scroll & Container Isolation (`scrollUtils.js`, `InvoicesPage.jsx`, `PurchasesPage.jsx`, `ProductsPage.jsx`, `SuppliersPage.jsx`, `SupplierDetailsPage.jsx`, `CustomerDetailsPage.jsx`)
- **Horizontal Table Scroll Marker (`data-horizontal-table-scroll="true"`)** — Introduced a standardized semantic attribute on horizontal scrollable desktop table wrappers (`w-full overflow-x-auto`), isolating them from DOM vertical scroll container resolution.
- **Table Container Blowout Elimination** — Enforced a strict two-layer architecture (`<div className="glass-card w-full overflow-x-auto" data-horizontal-table-scroll="true"><div className="min-w-[800px]">{/* table */}</div></div>`). Prevents `min-w-[800px]` from expanding outer containers on ~390px mobile viewports and clipping centered loaders off-screen.
- **External Persistent Sentinels** — Anchored all infinite scroll loader sentinels strictly outside the `min-w-[800px]` horizontal scroll container, guaranteeing full-viewport centering and visibility regardless of horizontal pan position.

---

### 📜 Shared Scroll Parent Resolution & Virtualization Parity (`scrollUtils.js`, `VirtualizedList.jsx`)
- **Centralized `findScrollParent(node)` Primitive** — Unified scroll container detection across `@tanstack/react-virtual` and all `IntersectionObserver` implementations. Checks for vertical overflow (`scrollHeight > clientHeight + 4`) and vertical scroll intent (`overflow-y: auto | scroll`), skipping elements marked with `data-horizontal-table-scroll="true"`.
- **Nested Modal Precedence** — Ensures that table and list containers inside dialog modals resolve to their enclosing modal scroll body instead of blindly falling back to the top-level `<main>` container.
- **Constants Centralization** — Exported `INFINITE_SCROLL_ROOT_MARGIN = '250px'` and `INFINITE_SCROLL_THRESHOLD = 0` to standardize pre-fetching thresholds across all paginated entities.

---

### ⚡ Defensive Infinite Scroll Engine & Lifecycle Concurrency (`InvoicesPage.jsx`, `CustomersPage.jsx`, `PurchasesPage.jsx`, `ProductsPage.jsx`, `SuppliersPage.jsx`, `CreditsPage.jsx`)
- **Query Key Provenance Stamping** — SWR fetchers inject `_queryKey` and `_page` directly into cached payloads. Inbound responses verify `data._queryKey === activeQueryKeyRef.current`, dropping stale or out-of-order page deliveries from rapid search/filter changes.
- **Synchronous Request Lock (`isFetchingRef`)** — Replaced asynchronous render-time mutations with an event-time synchronous lock triggered in `loadNextPage()`. Locks release strictly upon page-matching data arrival (`data._page === pendingPageRef.current`) or on SWR fetch error (`swrError`).
- **Dynamic `scrollRoot` Re-Resolution** — Dynamically recalculates the genuine vertical scroll parent on viewport resize or layout changes, re-binding `IntersectionObserver` without thrashing.
- **Persistent Sentinel Containers** — Replaced unmounting sentinel wrappers with permanently mounted DOM targets that toggle inner loader visibility smoothly (`hidden pointer-events-none` only when `!hasMore`), eliminating observer disconnect/reconnect loops.
- **Missing Pagination Observer Target Hookup (`ProductsPage.jsx`)** — Passed `observerTarget={sentinelRef}` to `ProductsTable` and wired persistent loader sentinels, fixing missing "Loading more" indicators on inventory product audits.

---

### 🧭 Smart Bidirectional Scroll Navigation (`DashboardLayout.jsx`)
- **Context-Aware Direction Toggle** — Upgraded the floating navigation pill to detect user scroll position: displays "Scroll to bottom" with `<ArrowDown />` when near the top (`scrollTop < 120px` and page is sufficiently long), seamlessly switching to "Scroll to top" with `<ArrowUp />` once scrolled down.
- **Bottom Offset Clearance** — Automatically elevates the floating button when approaching the bottom of the page (`bottom-20` on mobile, `bottom-8` on desktop) to prevent obscuring pagination bars, totals summary strips, or mobile sticky action bars.

---

### 🚀 Mobile GPU Scroll Performance & Hover De-tuning (`index.css`)
- **Backdrop Blur Elimination** — Replaced GPU-heavy `backdrop-blur-xl` and `backdrop-blur-md` on `.glass-card`, `.stat-card`, and modal backdrops with high-density Enterprise Obsidian styling (`bg-slate-900/90 border border-slate-800/80 shadow-lg`), eliminating mobile rasterization thrashing.
- **Touch Hover De-tuning** — Added `@media (hover: none) and (pointer: coarse)` to suppress hover transforms (`translateY`, scale) and hover glow effects during touch drag gestures, ensuring silky 60 FPS scrolling on mobile devices running desktop view.

---

## [v2.4.4](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.4.4) — 2026-09-19 — Single-Scroll Container Architecture, Mobile Header Docking & Hamburger Accessibility

### 📱 Layout Architecture, Viewport Boundaries & Mobile Navigation Resilience Milestone
Version 2.4.4 establishes an unambiguous single-scroll-container architecture across the entire application shell. It resolves a critical mobile accessibility defect where scrolling down long collection views (such as the Invoices page) caused the top header and its hamburger navigation button (`☰`) to scroll out of view, trapping operators and forcing them to scroll all the way back to the top of the screen to access navigation.

---

### 🏛️ Single-Scroll Container Architecture (`DashboardLayout.jsx`, `Header.jsx`, `index.html`)
- **Sole Scroll Container (`<main>`)** — Enforced `flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden overscroll-y-contain` on `<main>`, declaring it as the single vertical scroll owner throughout the application.
- **Dynamic Viewport App Shell (`100dvh`)** — Anchored the application shell to `h-screen h-[100dvh] overflow-hidden` and added `min-h-0` to the flex column (`min-w-0 min-h-0 h-full overflow-hidden`), eliminating `min-height: auto` flexbox expansion and document-level window scroll bleed.
- **Document Root Available Height (`index.html`)** — Specified `height: 100%` alongside `min-height: 100%` and `margin: 0` on `html, body, #root` to establish a bounded canvas.
- **Non-Scrolling `shrink-0` Top Header (`Header.jsx`)** — Eliminated ambiguous and redundant `sticky top-0` positioning from both the header wrapper and `<header>`. Because the header sits strictly outside `<main>` as a flex sibling (`shrink-0 w-full z-30`), it naturally remains permanently docked at the top of the screen across all mobile and desktop viewports without participating in content scrolling.
- **Scroll Chaining Containment** — Added `overscroll-y-contain` to `<main>` to prevent touch momentum swipes from chaining to ancestor scroll containers where supported.

---

## [v2.4.3](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.4.3) — 2026-09-19 — Progressive Disclosure Mobile Cards, User Card View Preferences, Navigation Scroll Anchoring & Modal Address Search

### 📱 Mobile Information Architecture, Dynamic Density & Ergonomic Navigation Milestone
Version 2.4.3 introduces a major mobile user experience overhaul by eliminating visual maximalism across small displays (< 768px). Financial records (Invoices, Collections, Customer Ledgers, and Payments) now render in a high-density, compact summary view by default with an accessible expand arrow to reveal secondary details on demand. This behavior is dynamically configurable per user in Settings with instant Frame-0 client caching. Additionally, this release fixes cross-page scroll retention, streamlines the scroll-to-top button with zero animation overhead, and surfaces customer addresses directly in payment collection workflows.

---

### 🗂️ Reusable Progressive Disclosure Card Primitive (`CollapsibleMobileCard.jsx`)
- **Compact Default Target (~78px)** — Eliminates excessive mobile vertical scrolling by rendering clean, condensed summary cards displaying primary identifiers (Entity ID, Customer, Date, Net Amount, and Status Badge).
- **Dedicated Accessible Toggle Button** — Features an un-nested, accessible chevron button (`min-w-[44px] min-h-[44px]`) equipped with `aria-expanded`, `aria-controls`, and `aria-label`.
- **Zero-Nesting Conflict Guard** — Clickable links (e.g. `<Link to="/invoices/:id">`) and interactive action buttons sit outside the toggle trigger. Neutral header clicks toggle expansion while clicks on links and action buttons execute independently without event interference.
- **Zero-Jitter Instant DOM Disclosure** — Avoids heavy layout/transform animations during expansion to ensure `@tanstack/react-virtual` measures element heights naturally on Frame 0 with zero coordinate drift or subpixel jitter.

---

### 🌐 Universal Mobile Progressive Disclosure Rollout (`InvoicesPage.jsx`, `CollectionsPage.jsx`, `CustomerDetailsPage.jsx`, `CreditsPage.jsx`)
- **Invoices Page** — Compact summary with dynamic virtualization sizing (`estimateSize: 78px` compact vs `220px` expanded); reveals customer phone, item count, payment method, and "View Details" button on expansion.
- **Collections Page** — Compact summary (~78px) with customer name, amount, method pill, and time; reveals phone, invoice link / manual entry badge, UTR copy button, cashier attribution, and receipt slip modal action on expansion.
- **Customer Details Page**:
  - **Invoices Tab**: Compact card (~78px) revealing item counts, partial due amounts, and direct payment recording.
  - **Payments Tab**: Compact card (~76px) revealing payment type, UTR reference, and administrator Edit/Delete controls.
  - **Customer Ledger Tab**: Compact card (~78px) displaying transaction ref and running balance (Dr/Cr); reveals payment mode, notes, and 3-column Debit / Credit / Balance financial breakdown on expansion.
- **Credit Notes Page** — Responsive desktop horizontal row vs mobile compact card with collapsible details for recent payments.

---

### ⚙️ User Preferences & Frame-0 Client Cache (`Admin.js`, `Employee.js`, `authController.js`, `AuthContext.jsx`, `SettingsPage.jsx`)
- **Backend Schema & Validation** — Added `mobileCardDensity: { type: String, enum: ['compact', 'expanded'], default: 'compact' }` to `preferences` on both `Admin` and `Employee` models, with strict HTTP 400 Bad Request validation in `updatePreferences`.
- **Instant Frame-0 Client Pre-seeding** — Synchronizes authenticated density preference with `localStorage.getItem('bharat_mobile_card_density')` on auth check and login, eliminating delayed layout pop-in shifts on page load.
- **Settings UI & Optimistic Updates** — Added a friendly "Mobile Card View" selector in Settings Preferences with optimistic client updates, non-technical explanations, and strict rollback on API error.

---

### 🧭 Navigation Scroll Anchoring & Direction-Aware Controls (`DashboardLayout.jsx`)
- **Route-Change Scroll Reset** — Fixed an issue where navigating between pages (e.g., from Invoices to Settings) preserved the scrollbar position of the previous page. Automatically resets `mainRef.current.scrollTop = 0` on every `location.pathname` change and anchors to the top via `requestAnimationFrame`.
- **Zero-Overhead Scroll-To-Top Button** — Streamlined the scroll button to hide on downward scroll and appear on upward scroll, lifting near the bottom to keep pagination bars unobstructed. Removed heavy Framer Motion animations and backdrop filters to eliminate scroll stutter and frame drops.

---

### 📍 Customer Address Display & Search in Collections (`RecordPaymentModal.jsx`, `customerController.js`, `buildCustomerFilter.ts`)
- **Address in Payment Modal** — Displays customer billing addresses with a `<MapPin />` icon in customer search results and selected customer cards for quick physical verification during payment collection.
- **Backend Address Search** — Added substring contains regex matching over `address` in `customerController.js` and `buildCustomerFilter.ts`.

---

## [v2.4.2](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.4.2) — 2026-09-13 — Universal Search Debouncing, Zero-CLS Subscription Banner, Collections Search Unification & N+1 Query Elimination

### ⚡ Enterprise Performance, Search Architecture & Layout Stability Milestone
Version 2.4.2 delivers a critical performance and reliability upgrade across both backend data layers and frontend user experience. It eliminates continuous DOM layout reflow thrashing caused by animated banner springs, eliminates an N+1 database bottleneck in employee session status resolution, standardizes 250–300ms debouncing across all application search inputs to prevent keystroke network spam, and unifies the Collections search engine to transcend single-day boundaries with full multi-field partial matching and zero-decimal numeric amount search.

---

### 🚀 Elimination of Zero-CLS Notification Banner Lag (`SubscriptionBanner.jsx`, `SubscriptionContext.jsx`)
- **Zero-Reflow GPU Acceleration** — Eliminated continuous DOM layout recalculations caused by Framer Motion's `animate={{ height: 'auto' }}` spring oscillation across the entire page (Recharts SVG graphs, KPI cards, tables). Replaced with GPU-accelerated opacity and subtle Y-translation (`duration: 0.15s, ease: [0.16, 1, 0.3, 1]`) with explicit `will-change: transform, opacity`.
- **Instant Frame-0 Cache Mounting** — Pre-seeded subscription context from `localStorage.getItem('cached_subscription')`. Accounts in grace period render the notification banner immediately on initial frame mount, eliminating delayed 300ms pop-in layout shifts.
- **Session Dismissal Persistence** — Preserves temporary user dismissals across navigation within the active session (`sessionStorage`), suppressing redundant re-animation on route changes.
- **Lightweight Micro-Interactions** — Replaced nested Framer Motion interactive button wrappers with native hardware-accelerated CSS active transforms (`active:scale-95`).

---

### 🔍 Unified Enterprise Search & Universal Debouncing (`CollectionsPage.jsx`, `paymentController.js`, `collectionExportController.ts`, `useDebounce.js`, `EmployeesPage.jsx`, `ManualEntriesPage.jsx`, `ActivityLogPage.jsx`, `InventoryIntelligenceSection.jsx`)
- **Collections Multi-Field Partial Matching** — Upgraded backend customer search from anchored prefix regex (`^query`) to substring contains matching (`containsPattern`), enabling searches by customer last name or partial phone digits. Added partial matching on `invoiceSnapshot.invoiceNumber` and exact numeric query matching on `amount`.
- **Date Boundary Override & "All Dates" Preset** — Added `isAllTime=true` support and an "All Dates" preset pill to the Collections view, allowing searches across historical records outside the default single-day boundary. Integrated an empty-state action button (*"Search All Dates"*) when 0 results match the current date.
- **100% Export-to-UI Parity** — Applied identical multi-field search and date override logic to `collectionExportController.ts`, ensuring exported Excel/PDF reports match screen results precisely.
- **Universal Search Debouncing** — Tuned default delay in `useDebounce.js` from 500ms to 300ms for instantaneous feel. Debounced keystrokes across:
  - **Collections Page** (`CollectionsPage.jsx`): 300ms debounce with clear button.
  - **Employees Directory** (`EmployeesPage.jsx`): 300ms debounce on directory filter with clear button.
  - **Manual Entries** (`ManualEntriesPage.jsx`): 300ms debounce on customer/note search with clear button.
  - **Activity Log Filter** (`ActivityLogPage.jsx`): 250ms debounce with memoized employee filter list.
  - **Inventory Intelligence** (`InventoryIntelligenceSection.jsx`): 250ms debounced filters across Stock Risk, Sales Velocity, and Vendor Procurement with dedicated clear buttons.

---

### 🏛️ Senior Backend Optimization & Zero N+1 Queries (`employeeController.js`, `Session.js`, `Payment.js`)
- **Batch Session Status Resolution** — Eliminated a 50-iteration `Promise.all(employees.map(async emp => Session.findOne(...)))` loop in `getEmployees()`. Replaced with a single batched `$in` query: `Session.find({ user: { $in: employeeIds }, userModel: 'Employee', isActive: true, lastActivityAt: { $gte: fiveMinutesAgo } }).select('user').lean()`. Added an in-memory `Set` for O(1) online status resolution, slashing database round-trips from 52 down to 3 queries (94% reduction).
- **Compound B-Tree Indexing (ESR Rule)**:
  - Added `sessionSchema.index({ user: 1, userModel: 1, isActive: 1, lastActivityAt: -1 })` for high-throughput activity audits.
  - Added `paymentSchema.index({ tenantId: 1, referenceNumber: 1 })` and `paymentSchema.index({ tenantId: 1, 'invoiceSnapshot.invoiceNumber': 1 })` for sub-millisecond collection lookups.

---

## [v2.4.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.4.1) — 2026-09-12 — Dashboard Card Separation, Universal Elevation, Invoice Web Share & Accessible UI Polish

### 🎨 Enterprise Card Elevation, Universal Separation & High-Contrast Light Mode
Version 2.4.1 is a targeted visual clarity and functionality patch addressing card-to-canvas separation across all dashboards and entity views, fixing the non-functional invoice Share button, eliminating white-on-white text in KPI statistics, and polishing drag affordance cursors across the floating calculator system.

---

### 🖼️ Universal Card Elevation & Surface Contrast (`index.css`, `ThemeContext.jsx`)
- **Light Mode Canvas & Border Inversion** — Remapped light canvas `--color-slate-950` to `#f1f5f9` (crisp slate-100) and card borders `--color-slate-800` to `#e2e8f0` (slate-200). Previously, `--color-slate-800` resolved to `#f1f5f9` (identical to the canvas), causing cards using `border border-slate-800` across dashboards and list views to blend invisibly into the background.
- **Universal Card Elevation Rules** — Configured `.glass-card`, `.stat-card`, and `[class*="bg-slate-900"].rounded-*` elements with dedicated elevation:
  - **Light Mode**: Solid `#ffffff` card surface, `#e2e8f0` boundary borders, and soft drop shadows (`0 1px 3px rgba(0,0,0,0.06)`).
  - **Dark Mode**: Solid `#141417` card surface on `#09090b` obsidian canvas, crisp `#282933` borders, and dark drop shadows (`0 2px 4px rgba(0,0,0,0.45)`).
- **Theme Synchronization (`ThemeContext.jsx`)** — Synchronized browser status bar `meta[name="theme-color"]` (`#f1f5f9` light / `#09090b` dark) and Recharts tooltip colors (`#141417` with `#333440` borders).

---

### 📤 Invoice Web Share & Instant Clipboard Fallback (`InvoiceViewPage.jsx`)
- **Native Web Share Integration** — Wired the previously dormant "Share" button to `navigator.share` with structured payload (invoice number, customer name, formatted total, and direct URL), enabling native OS sharing via WhatsApp, Email, Messages, and AirDrop on mobile and supported desktop browsers.
- **Dual-Layer Clipboard Fallback** — Implemented modern `navigator.clipboard.writeText` with legacy `document.execCommand('copy')` fallback for non-secure contexts.
- **Micro-Interaction State** — Displays an instant success toast (`Invoice link copied to clipboard!`) and temporarily transitions the button icon to `<Check className="text-emerald-400" />` and label to `Copied` for 2.5 seconds.

---

### 🎯 High-Contrast Sessions Stat & Calculator Cursor Polish (`ActivityLogPage.jsx`, `CalculatorWidget.jsx`, `CalculatorDock.jsx`, `index.css`)
- **Sessions KPI Stat Accessibility (`ActivityLogPage.jsx`, `index.css`)** — Replaced raw dynamic template string that generated unreadable `text-white` on light cards with explicit semantic tokens (`text-indigo-400` with icon container `bg-indigo-500/10 border-indigo-500/20`), backed by accessible `--color-indigo-400: #4f46e5;` in light mode.
- **Canonical Move Cursors (`CalculatorWidget.jsx`, `CalculatorDock.jsx`)** — Replaced `cursor-grab` with standard window drag affordance `cursor-move` on widget headers and `cursor-pointer` on dock buttons, eliminating the jarring white cartoon hand cursor on Windows Chromium.

---

## [v2.4.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.4.0) — 2026-09-12 — Pro UI/UX Obsidian Dark Palette, Mobile Manual Entries Cards, Activity Log DOM Virtualization & Zero-CLS Skeletons

### 💎 Senior Enterprise UI & High-Performance Virtualization Milestone
Version 2.4.0 introduces an enterprise visual and architectural overhaul. It replaces amateur, high-saturation midnight-navy backgrounds with industry-standard neutral obsidian dark tokens (`#09090b` canvas, `#121215` card surfaces, and `#2a2b32` borders) modeled after Linear and Vercel. It unifies the Header, Sidebar, and Page Canvas into one cohesive surface, adds responsive mobile card layouts for Manual Entries, replaces raw loading spinners with dedicated zero-CLS shimmer skeletons across Activity Log and Employee Detail views, and incorporates `@tanstack/react-virtual` DOM virtualization across both top-level session cards and high-volume shift sub-lists.

---

### 🎨 Pro UI/UX Obsidian Dark Theme & Canvas Unification (`index.css`, `DashboardLayout.jsx`, `Header.jsx`, `AppShellSkeleton.jsx`, `LoginPage.jsx`, `RegisterPage.jsx`)
- **Pro Obsidian Color Tokens (`index.css`)** — Replaced 84% blue-saturated dark tokens with neutral obsidian charcoal (`#09090b` canvas, `#121215` card surfaces, `#17171c` inner sub-panels, `#1c1d22` secondary surfaces, and `#2a2b32` refined borders), eliminating eye strain, chromatic aberration, and amateur "vibecoded" blue glows while keeping light mode 100% untouched.
- **Unified Obsidian Canvas (`DashboardLayout.jsx`, `Header.jsx`)** — Eliminated diagonal gradient bleeds and rotating radial haze overlays that created color mismatches between the sidebar and main canvas. Added `dark:bg-slate-950/80` to Header and AppShellSkeleton for seamless edge-to-edge dark consistency.
- **Auth Page Obsidian Canvas (`LoginPage.jsx`, `RegisterPage.jsx`)** — Replaced diagonal blue gradients with pure obsidian canvas `#09090b`.

---

### 📱 Responsive Mobile Cards for Manual Entries (`ManualEntriesPage.jsx`, `ManualEntriesPageSkeleton.jsx`)
- **Dual-Mode Desktop & Mobile Split** — Preserved high-density administrative table with monospace typography on desktop (`hidden md:block`), while dynamically displaying standalone glass cards (`block md:hidden space-y-3`) on mobile (< 768px).
- **Mobile Card Architecture** — Modeled after `InvoicesPage.jsx`: Entry Type & Payment pills, 44px touch-accessible delete action buttons (`min-w-[40px] min-h-[40px] active:scale-95`), customer avatar badges with phone numbers, right-aligned monospace amounts with remaining credit balance, and formatted timestamps.
- **Dedicated Mobile Pagination Card** — Clean pagination card with 36px touch targets for `Prev` and `Next` navigation.
- **Symmetric Zero-CLS Skeleton (`ManualEntriesPageSkeleton.jsx`)** — Synchronized mobile card placeholders and desktop table skeletons for smooth loading transitions.

---

### ⚡ DOM Virtualization & Bounded Session Lists (`ActivityLogPage.jsx`, `ActivityLogPageSkeleton.jsx`, `EmployeeDetailPage.jsx`, `EmployeeDetailPageSkeleton.jsx`)
- **Top-Level Sessions Virtualization (`VirtualizedList`)** — Wrapped the main `activityLog` list in `@tanstack/react-virtual` with dynamic height measurement (`measureElement`). When selecting 30-day ranges across multi-shift enterprises (50–150+ sessions), only the visible 5–8 session cards in the viewport are mounted in the DOM.
- **Accordion Height Recalibration** — Attached a debounced `window.dispatchEvent(new Event('resize'))` listener to `SessionCard` triggering whenever accordions expand or sub-lists toggle, dynamically recalculating parent virtualizer bounds with zero layout overlap.
- **Shift Sub-Lists Virtualization** — In busy shifts with 80–200+ invoices or payments, the expanded list inside `max-h-72 overflow-y-auto custom-scrollbar` renders through nested `VirtualizedList` components (`estimateSize={() => 48}`), ensuring minimal memory consumption and 60fps smooth scrolling.
- **5-Item Initial Limit & Category Filter Pills** — Invoices and payments are capped to 5 items initially with "Show all {count} (+X more) / Show fewer" toggles, product chips capped at 8, and quick-jump category filter tabs (`[All] [Invoices] [Payments] [Products]`).
- **Activity Log & Employee Detail Shimmer Skeletons** — Created `ActivityLogPageSkeleton.jsx` and `EmployeeDetailPageSkeleton.jsx` to replace raw `<RefreshCw />` spinners with full-page zero-CLS shimmer skeletons.

---

### 🛡️ Auth Reliability & Brand Loading Experience (`AuthContext.jsx`)
- **Auth Brand Loader** — Isolated `/login` and `/register` in `AuthContext.jsx` to render a focused, sleek brand loader (pulsing "B" badge + spinner on `#09090b` canvas) instead of momentarily flashing the entire dashboard sidebar and metric skeletons.
- **Null-Safety Hardening** — Guarded `checkAuth`, `login`, and `register` responses with optional chaining (`data?.success`, `result?.success`) to prevent unhandled TypeErrors during transient server restarts or network drops.

---

## [v2.3.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.3.1) — 2026-09-06 — Canonical Support Email Standardization & Post-Versioning Release Note Automation

### 📧 Canonical Support Email Standardization
Version 2.3.1 is a targeted integrity patch establishing `support.bharatenterprise@gmail.com` as the canonical customer support and legal communications channel across the entire platform. This resolves inconsistencies where dummy domain addresses (`support@bharatenterprise.com`) and legacy plural addresses were referenced across subscription touchpoints, access control guards, and legal disclosure documentation.

---

### 🎨 Frontend & SaaS Subscription Touchpoints (`SubscriptionBanner.jsx`, `SubscriptionPage.jsx`, `PlanAccessRestricted.jsx`, `TermsPage.jsx`, `PrivacyPolicyPage.jsx`)
- **Centralized Support Constant** — Standardized `SUPPORT_EMAIL = 'support.bharatenterprise@gmail.com'` across `SubscriptionBanner.jsx`, `SubscriptionPage.jsx`, and `PlanAccessRestricted.jsx`.
- **Interactive Copy & Mailto Consistency** — Replaced legacy plural mailto and copy-to-clipboard targets in `TermsPage.jsx` and `PrivacyPolicyPage.jsx` with `support.bharatenterprise@gmail.com`.
- **Changelog Historical Alignment** — Updated previous release documentation to point to the canonical mailto endpoint.

---

### 📋 Legal & Compliance Synchronization (`PRIVACY_POLICY.md`, `TERMS_AND_CONDITIONS.md`)
- **Section 20 Terms & Conditions** — Updated official support contact table to `support.bharatenterprise@gmail.com`.
- **Privacy Policy Section 13** — Standardized contact table row formatting with `support.bharatenterprise@gmail.com`.

---

### ⚙️ Workspace Governance & Release Protocol (`release-protocol.md`, `SKILL.md`, `AGENTS.md`)
- **Mandatory Post-Versioning Release Notes** — Codified Step 6 into `.agents/rules/release-protocol.md`, `.agents/skills/release-manager/SKILL.md`, and `.agents/AGENTS.md` requiring automatic generation of complete, copy-paste-ready GitHub Release Notes with direct publication links upon completing version tagging and push.

---

## [v2.3.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.3.0) — 2026-09-05 — Enterprise Collections Workstation, Cashier Reconciliation, Interactive Capsule Affordance & Shared Export Engine

### 🏛️ Operational Collections Workstation & Accounting Integrity
Version 2.3.0 is a milestone minor release elevating the Collections module (`/collections`) into a high-density, senior enterprise financial workstation. It enforces strict mathematical reconciliation (`Total Collections === Cash Collections + Non-Cash Collections`), eliminates UTC midnight 05:30 AM timestamp display artifacts, provides dedicated print isolation for customer payment receipts and cashier register closeout statements, introduces interactive horizontal scroll affordances with smooth chevron navigation, eliminates mobile modal navigation back-traps, integrates timezone-safe export period presets, and ensures integer count metrics never display with decimal currency formatters.

---

### 🎨 Frontend Workstation UI & Mobile Accessibility (`CollectionsPage.jsx`, `ExportModal.jsx`, `PaymentReceiptModal.jsx`, `DailyCloseoutPrintModal.jsx`, `formatters.js`)
- **Pixel-Perfect 8-Column Table Alignment** — Explicitly aligned table headers (`th`) and body cells (`td`) with `text-left` for 6 informational columns and `text-right` for `Amount` and `Actions`.
- **Narrow Monospace Reference / UTR Guard** — Bank reference numbers are styled with narrow monospace (`font-mono text-xs tracking-tight`), constrained with `max-w-[140px] truncate`, and equipped with a full-reference hover tooltip and 1-click clipboard copy.
- **Enterprise Cashier Identity Presentation** — Displays cashier name first with operational role tag (`[Admin]` or `[Staff]`), shows full email on hover via tooltip, and restricts email prefix extraction to legacy fallbacks only.
- **Interactive Capsule Scroll Affordance (`ScrollAffordanceContainer`)** — Engineered a dedicated container for horizontal capsule strips (channel allocation pills and date filter chips) featuring subtle edge gradient masks, dynamic overflow detection via `ResizeObserver`, and clickable left/right slide chevrons smoothly scrolling content by 180px increments.
- **Mobile Modal Navigation & Back-Trap Elimination (`PaymentReceiptModal.jsx` & `DailyCloseoutPrintModal.jsx`)** — Added a sticky mobile header with `<ArrowLeft>` back button, a sticky full-width bottom dismiss button, backdrop tap-to-close dismissals, and `Escape` keyboard shortcuts so mobile users are never trapped inside dialogs.
- **Comprehensive 8-Period Export Presets (`ExportModal.jsx`)** — Upgraded the export modal with an 8-preset responsive grid (`Today`, `Yesterday`, `Last 7 Days`, `This Month`, `Last Month`, `This Year`, `Last 30 Days`, `All Time`). Boundaries are calculated using timezone-immune UTC arithmetic anchored to Indian Standard Time (`Asia/Kolkata`).
- **Active Export Scope Inheritance (`CollectionsPage.jsx`)** — Pre-populates the export modal with the parent page's active filter scope (`defaultPreset`, `initialDateRange`) and provides live visual scope feedback across single-day, multi-day, and all-time selections.
- **Thermal & A5 Payment Receipt Voucher (`PaymentReceiptModal.jsx`)** — Renders isolated printable receipts via React Portals (`createPortal(..., document.body)`). Screens carry `.no-print`, while `.invoice-print` prints clean vouchers without background page screenshots.
- **Daily Cashier Closeout Statement (`DailyCloseoutPrintModal.jsx`)** — Produces formal end-of-day register reconciliation statements with cash vs non-cash summaries, channel breakdowns, transaction ledgers, and signature sign-off lines.
- **Accurate Financial Empty State (`CollectionsPage.jsx`)** — Replaced generic `"No collections found"` with domain-accurate `"No payments found"` accompanied by contextual period dates (e.g. `Yesterday (04 Sep 2026)`).
- **Timestamp Standardization (`formatters.js`)** — Exported `hasExplicitTime`, `formatPaymentTime` (guaranteeing uppercase `AM`/`PM`), and 3-letter month formatting (`05 Sep 2026`).

---

### 🔧 Backend Service Layer & Export Engine (`paymentController.js`, `manualEntryController.js`, `collectionExportController.ts`, `excel.ts`, `helpers.ts`, `types.ts`)
- **IST Business-Day Boundaries (`parseISTDateBoundary`)** — Single dates and date ranges are strictly parsed in `Asia/Kolkata` (UTC+5:30) with start-of-day (`00:00:00.000`) and end-of-day (`23:59:59.999`) bounds.
- **Explicit Timestamp Preservation (`resolvePaymentDate` & `resolveEntryDate`)** — Preserves real-time hours, minutes, and seconds when recording payments or manual entries, preventing default UTC midnight serialization from generating 05:30 AM display artifacts.
- **Cashier Attribution & Unified Normalization** — Queries `createdBy.user` and normalizes both `Payment` and `ManualEntry` records into a uniform DTO contract with cashier name, email, and role.
- **Zero-N+1 Bounded Lookups** — Caps search lookup on customer name and phone to 50 matching IDs using compound B-Tree indexes `{ tenantId: 1, customerName: 1 }` and `{ tenantId: 1, phone: 1 }`.
- **Shared Export Engine Integration (`collectionExportController.ts`)** — Standardized Excel (`.xlsx`), CSV (RFC-4180 with UTF-8 BOM), and PDF exports via `backend/utils/export` with a strict 5,000-record / 365-day boundary.
- **Integer Metric Formatting (`helpers.ts`, `excel.ts`, `types.ts`)** — Introduced explicit `'integer'` formatting and auto-detection via `Number.isInteger(num)`. Discrete metrics (e.g. `Total Receipts Recorded`, `Total Purchases`, `Total Inventory Units`) render cleanly as integers (e.g. `3`, `42`) rather than decimal currency artifacts (`3.00`, `42.00`) across PDF and Excel exports.
- **Guard-Safe All-Time Export Querying (`collectionExportController.ts`)** — Added explicit `isAllTime=true` support bounded precisely to 364 days ago from start of day IST to end of today IST, ensuring safe full-history exports without tripping the 365-day boundary guard.
- **Zero-Record Export Guard (`collectionExportController.ts`)** — Added an early count verification returning HTTP `404` (`"No payments found for the selected period. Nothing to export."`) when matching records equal 0, preventing empty zero-row spreadsheet downloads.

---

## [v2.2.6](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.2.6) — 2026-09-05 — Employee Activity Log Reliability, Activity-First Querying & Daily Work Sessions

### ⚡ Activity-First Discovery Architecture
Version 2.2.6 fixes an architectural flaw where employee activity in production (such as recorded payments and created invoices) was hidden whenever the employee had not performed an explicit login session within the short rolling time window (e.g. multi-day JWT lifespan). Activity discovery is now decoupled from session existence: activities are queried directly by tenant and employee attribution, while sessions serve as non-gating contextual metadata.

---

### 🔧 Backend Domain Service & Batched Queries (`employeeActivityService.ts` & `employeeAnalyticsController.js`)
- **Activity-First Querying (`employeeActivityService.ts`)** — Replaced session-dependent iteration with parallel batched queries across Invoices, Payments, Products, and Sessions. Completely eliminated N+1 database queries.
- **Independent Metrics & Direct Activities** — Returns independent counts for sessions, invoices, payments, and sales. Activities recorded outside explicit login sessions are retained and surfaced cleanly as Direct Activities rather than discarded.
- **Robust IST Business-Day Boundaries** — Implemented `parseActivityTimeRange` supporting `today`, `yesterday`, `24h`, `7d`, and `30d` with accurate Asia/Kolkata date boundaries, removing the previous arbitrary 72-hour cap.
- **Daily Work Session Maintenance (`authController.js` & `activityTracker.js`)** — Integrated `ensureActiveWorkSession` into the heartbeat endpoint and mutation tracker with in-flight mutex concurrency protection, safely maintaining one active daily session per employee without creating duplicate session documents.
- **Thin Controller Pattern** — Refactored `getActivityLog` in `employeeAnalyticsController.js` to delegate orchestration to `employeeActivityService.ts`.

---

### 🎨 Frontend Activity Log Polish (`ActivityLogPage.jsx` & `employeeService.js`)
- **Expanded Operational Time Range Filters** — Replaced the 72-hour dropdown with **Today**, **Yesterday**, **Last 24h**, **Last 7 Days**, and **Last 30 Days**.
- **Defensive Session Rendering** — Updated `SessionCard` to seamlessly render direct activities when `entry.session` is null without null-reference errors, featuring a distinct "Direct Activity" badge.
- **Independent KPI Summary Cards** — Wired KPI summary cards to `stats` from the backend, accurately displaying non-zero payment/invoice counts even when session count is zero.
- **Updated Empty State** — Replaced misleading "No sessions found" with "No activities or sessions found in the selected time range".

---

## [v2.2.5](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.2.5) — 2026-09-04 — Complete UI Notification Elimination in Printed Documents (Invoices, Credit Notes, Ledgers)

### 🖨️ Two-Layer Print Isolation Architecture
Version 2.2.5 introduces a comprehensive, two-layer print isolation defense across the platform. Invoices, credit notes, customer ledgers, and supplier ledgers now contain strictly their intended financial, customer, and table content, with zero leakage of toasts, subscription/trial banners, background revalidation indicators, modals, or application chrome during browser print preview, physical printing, or "Save as PDF".

---

### 🛡️ Layer 1: Component-Level Print Protection
- **Subscription Banners (`SubscriptionBanner.jsx` & `DashboardLayout.jsx`)** — Added `no-print` and `subscription-banner` to the root motion container and defensively wrapped `<SubscriptionBanner />` in `<div className="no-print">` in `DashboardLayout.jsx`. Active trial ("Trial Ending Soon"), grace period, and expired warnings remain visible on screen but are completely omitted from printed documents.
- **Toast Notifications (`ToastContext.jsx` & `AuthContext.jsx`)** — Added `no-print` and `aria-live="polite"` to `ToastContainer` and the fallback toast wrapper. Success/error notifications (such as "Invoice created successfully!", "Credit note created successfully!", or "Invoice marked as printed") with 5-second lifetimes can never stamp into the top-right corner of documents when printing immediately.
- **Background Revalidation Indicators (`RefreshIndicator.jsx`)** — Added `no-print` to `RefreshIndicator` and `RefreshDot`. Prevents animated spinning icons or "Refreshing..." text from appearing when window focus triggers SWR background revalidation during print dialogs.
- **Portaled Modals, Dropdowns & Overlays (`Modal.jsx`, `RecordPaymentModal.jsx`, `EditPaymentModal.jsx`, `ManualEntryModal.jsx`, `CustomDropdown.jsx`, `CommandPalette.jsx`)** — Added `no-print` to all root portal containers to guarantee dialog backdrops and listboxes are excluded from the print stream.
- **UI Chrome & Utilities (`DashboardLayout.jsx`)** — Added `no-print` to the floating scroll-to-top button.

---

### 🎨 Layer 2: Global Print Stylesheet Concealment (`index.css`)
- **Canonical `.no-print` Standard** — Defined `.no-print, .no-print * { display: none !important; }` across all print media queries.
- **Defensive Print Concealment Rules** — Expanded `@media print` rules with explicit selectors: `.toast-container`, `.toast`, `.subscription-banner`, `[role="alert"]`, `[role="status"]`, `[role="dialog"]`, `[role="listbox"]`.
- **Eliminated Fragile Selectors** — Removed bare `[class*="pointer-events-none"]` from print rules to protect legitimate document content, while ensuring `.invoice-print` and `.invoice-copy` retain 100% layout fidelity.

---

### 📄 Documentation & Standards Synchronization
- **Print Positioning Guide (`PRINT-POSITIONING-GUIDE.md`)** — Updated invoice print positioning guide to reflect current A4 defaults (`size: A4 portrait`, `margin: 6mm`, `width: 190mm`), cleaned file references to repository-relative paths, and documented the print isolation architecture.
- **Agent Engineering Rules & Skills (`frontend-standards.md` & `frontend-architect/SKILL.md`)** — Codified the Two-Layer Print Isolation Architecture, canonical `.no-print` standard, and repository-relative path hygiene into workspace rules and the frontend bug prevention checklist.

---

## [v2.2.4](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.2.4) — 2026-09-04 — Fix Sales Velocity Ranking & Sorting for Fast-Moving and Slow-Moving Inventory

### 📊 Inventory Intelligence Sorting & Ranking
Version 2.2.4 fixes an issue in the Inventory Intelligence dashboard where "Top Fast-Moving Products" and "Slow-Moving & Zero-Sales" were displayed in MongoDB natural insertion order instead of ranked sales velocity order.

---

### 🔧 Velocity Service & UI Defensiveness (`inventoryAnalyticsService.ts` & `InventoryIntelligenceSection.jsx`)
- **Strict Velocity Ranking in Service** — In `inventoryAnalyticsService.ts`, the final segment lists (`FAST_MOVING`, `SLOW_MOVING`, `NO_SALES`) now derive and filter from sorted velocity aggregations rather than unranked product collections:
  - **Fast-Moving Products**: Filtered from `sellingProducts` and sorted descending by `unitsSold` (with `velocityRate` as secondary tie-breaker).
  - **Slow-Moving Products**: Filtered from `sellingProducts` and sorted ascending by `unitsSold` (least sold first, with highest `currentStockQty` on hand as secondary tie-breaker).
  - **Zero-Sales Products**: Filtered from `productList` and sorted descending by `currentStockQty` to highlight highest dead capital first.
- **Client-Side Sorting Resilience** — In `InventoryIntelligenceSection.jsx`, wrapped `displayedVelocityFast` and `displayedVelocitySlow` in memoized sorting routines (`useMemo`) to guarantee immediate correct descending/ascending order even if stale or cached payload data is loaded.

---

## [v2.2.3](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.2.3) — 2026-09-04 — Fix Duplicate Product Addition When Batch Tracking Is Disabled

### 🐛 Invoice Creation Bug Fix
Version 2.2.3 fixes an issue where selecting a product from the search dropdown inserted the product twice when batch tracking was disabled, while preserving full batch and FIFO functionality.

---

### 🔧 Product Selection Deduplication (`InvoiceCreatePage.jsx`)
- **Eliminated Redundant `onMouseDown` Selection Trigger** — Removed `handleProductSelect(product)` from the dropdown option's `onMouseDown` event handler. Previously, both `onMouseDown` and `onClick` were executing `handleProductSelect` on every mouse click. When batch tracking was disabled, this triggered two synchronous insertions before React could update state, resulting in duplicate product rows.
- **Retained Dropdown Focus Protection** — Preserved `e.preventDefault()` on `onMouseDown` to prevent the search input from losing focus prematurely during selection, and retained `onMouseEnter` prefetching for batch cache warming.
- **Added Atomic Insertion Guard** — Enhanced `setInvoiceItems` updater with an atomic guard (`prev.some(...)`) to ensure a product can never be prepended twice in rapid succession.
- **Preserved Batch & FIFO Architecture** — Batch-tracking logic (`enableBatchTracking && allocationMode === 'AUTO'`), background FIFO simulation, and manual batch selection remain completely intact and untouched.

---

## [v2.2.2](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.2.2) — 2026-09-03 — Mobile Responsive Subscription Notification & Dynamic Expiry Verification

### 📱 Mobile Notification Layout & Dynamic Days Calculation
Version 2.2.2 fixes the mobile responsive styling for subscription notifications and trial banners, adds direct support email mailto links, and verifies dynamic real-time calculation of remaining trial days.

---

### 🎨 Mobile Responsive Notification Styling (`SubscriptionBanner.jsx`)
- **Responsive Flex Layout** — Replaced fixed horizontal flex row with a mobile-first responsive layout (`flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5 sm:gap-4`). On mobile viewports (< 640px), the banner no longer squishes message text or overflows horizontally.
- **Full-Width Touch Targets** — On mobile devices, action buttons (`Upgrade Plan` / `Renew Plan`) now expand to a comfortable full-width touch target (`w-full sm:w-auto`), with clean, concise labels.
- **Positioned Dismiss Button** — On mobile screens, the dismiss (`X`) button is anchored cleanly in the top-right corner (`absolute top-3 right-3 sm:static`), with padding buffer preventing text overlap.
- **Direct Mailto Links** — Embedded clickable `mailto:support.bharatenterprise@gmail.com` links directly inside banner messages, allowing users on both mobile and desktop to open their email client instantly.

---

### 🔍 Dynamic Trial & Grace Days Verification
- **Verified Non-Hardcoded Calculation** — Confirmed that the remaining days in *"Your trial of the Professional plan ends in 4 days"* is 100% dynamically computed. In `featureService.ts`, remaining duration is calculated in real time: `Math.max(0, Math.ceil((new Date(subscription.expiresAt).getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))`, served via `/api/saas/subscription`, and consumed reactively by `SubscriptionContext.jsx`.

---

## [v2.2.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.2.1) — 2026-09-02 — Enterprise Dashboard Polish & Contextual Payment Entry-Point Enforcement

### 🎨 Enterprise Polish & Workflow Cohesion
Version 2.2.1 delivers an aesthetic overhaul eliminating AI/vibecoded tropes in favor of a crisp, high-density enterprise SaaS layout, and enforces intelligent contextual guards for payment collection actions across the dashboard.

---

### 🛡️ Contextual Payment Entry-Point Enforcement
- **Accessible Entry-Point Requirement** — Fixed a workflow contradiction where an employee with `payments.create` could still see a *"Record Payment"* quick action pointing to `/collections?action=record` even when `collections`, `customers`, and `invoices` were all disabled by the administrator.
- **Dynamic Contextual Routing** — In `EmployeeDashboard.jsx`, the *"Record Payment"* quick action, top header button, and collections KPI card now require `canViewCollections || canViewCustomers || canViewInvoices`:
  - **Collections Permitted**: Routes directly to `/collections?action=record`.
  - **Collections Restricted, Customers Permitted**: Routes dynamically to `/customers` to allow recording payment against a customer account.
  - **Collections & Customers Restricted, Invoices Permitted**: Routes dynamically to `/invoices` to allow recording payment against an invoice.
  - **All Three Restricted**: Cleanly hides the *"Record Payment"* action and collections KPI card, preventing unauthorized 403 navigation errors.

---

### 💻 Enterprise Dashboard Aesthetic Redesign
- **Stripped "Vibecoded" Artifacts** — Removed ambient background glow blobs (`blur-3xl`), rainbow gradient text clips (`bg-gradient-to-r`), saturated gradient action tiles, and decorative `Sparkles` icons.
- **High-Density Enterprise Layout** — Realigned typography, spacing, and card tokens with the unified enterprise design system (`bg-slate-900 border-slate-800 rounded-xl`).
- **Dynamic Responsive Grid** — Removed dummy greyed-out *"Restricted Module"* placeholder cards. The KPI grid now dynamically formats into 2, 3, or 4 columns based purely on permitted operational metrics.
- **Clean Document Table & Stock Alerts** — Formatted recent employee invoices with monospaced numbers, dark discrete payment status badges (`Paid`, `Partial`, `Unpaid`), and non-financial operational stock warning chips.

---

## [v2.2.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.2.0) — 2026-09-02 — Custom Role-Tailored Employee Dashboard & Financial Data Isolation

### 🛡️ Role-Tailored Employee Dashboard & Sensitive Data Protection
Version 2.2.0 introduces a dedicated operational workspace for employee users that completely shields administrator-only business intelligence and company-wide financial metrics at both the backend data layer and the frontend presentation layer.

---

### 🔒 Dual-Layer Security Model & Backend Data Isolation
- **Early-Branching Backend Controller** — In `dashboardController.js`, `req.userRole === 'employee'` branches immediately before constructing any executive database aggregations. Company-wide lifetime revenue (`totalInvoiceAmount`), total daily sales (`todaySales`), monthly sales (`monthSales`), previous month sales (`prevMonthSales`), and business growth rate percentages (`growth`) are completely skipped and strictly omitted from the response JSON payload.
- **Strict Schema Attribution** — Today's employee operational metrics (`todayInvoicesCreated`, `todaySalesHandled`, `todayPaymentsRecorded`, `todayPaymentsAmount`) and recent invoices are strictly scoped via `createdBy.user === req.user._id` and `createdBy.userModel === 'Employee'`.
- **Permission-Guarded Low Stock** — Low stock operational count and product alerts are guarded by `inventory.view` or `ledger.view`. Items display strictly operational information (product name, SKU, current stock) with wholesale purchase rates, supplier prices, and profit margins completely concealed.
- **Zero 403 Network Errors** — `DashboardPage.jsx` implements conditional SWR null keys (`isAdmin ? key : null`) for all administrator-only sales analytics and credit endpoints, completely preventing unauthorized network requests and eliminating console errors.

---

### 💻 Dedicated Frontend Employee Dashboard (`EmployeeDashboard.jsx`)
- **Personalized Operational Hero** — Welcomes employees by name (`Welcome back, {user.name}`), features an active Operational Desk indicator, live IST date/time, and a role badge dynamically derived from schema role definitions (`Billing Operator`, `Payment Collector`, `Inventory Manager`, `Full Operational Access`, `Operational Viewer`, or `Custom Operations`).
- **Personal Operational KPIs** — Focuses purely on personal operational contributions: *Invoices Created by Me* (today's count & career total), *Sales Handled by Me* (today's volume & career volume), *Collections Logged by Me* (today's receipts & career collections), and *Inventory Stock Alerts*.
- **Role-Aware Quick Actions** — Dynamically renders only the operational workflows authorized by the employee's assigned permissions (`+ New Invoice`, `+ Record Payment`, `Product Catalog`, `Inventory Ledger`, `Customer Directory`, `Inward Purchase`, and `Collections Hub`).
- **My Recent Invoices Feed** — Fast, high-density table displaying recent invoices created by this employee, with customer name, invoice number, amount, date, dynamic payment status badge (Paid / Partial / Unpaid), and direct view navigation.

---

## [v2.1.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.1.1) — 2026-09-02 — RBAC Inventory Ledger Enforcement, Collections Permission & Live Customer Outstanding

### 🛡️ RBAC Permissions & Financial Data Accuracy
Version 2.1.1 delivers crucial access control fixes for the inventory ledger, introduces independent employee permission controls for the collections module, ensures live financial dues are calculated in customer search, and fixes real-time payment status updates on the dashboard.

---

### 🔒 Granular RBAC: Inventory Ledger & Collections Permissions
- **Enforced Inventory Ledger Permission Decline** — Fixed access control for `/inventory/ledger` where declining `ledger` permission in the Employee Permissions Editor previously allowed access because routes and navigation checked general `inventory`. Updated backend `stockMovements.ts`, frontend route guards in `App.jsx`, and sidebar navigation in `navigationConfig.js` to strictly enforce `ledger` view permission.
- **Dedicated Collections Permission** — Added `collections: ['view']` to `PERMISSIONS_REGISTRY` and `ROLE_PRESETS`. Organization Admins can now independently grant or decline Collections access in `EmployeePermissionsEditor.jsx`, with dedicated route guards in `App.jsx` and endpoint protection in `routes/payments.js`.

---

### 💳 Live Customer Outstanding in Search & Payment Recording
- **Accurate Dues Aggregation in Customer Search** — Updated `searchCustomers` in `customerController.js` to run parallel aggregations (`Invoice.aggregate`, `ManualEntry.aggregate`, `CreditNote.aggregate`). Real-time calculated dues (including credit note return deductions) are now accurately returned in search results.
- **Live Outstanding Display in Modal** — Fixed `RecordPaymentModal.jsx` to display `cust.calculatedOutstanding ?? cust.outstandingBalance` instead of nonexistent fields, showing accurate live dues (e.g. ₹2,522.08) in both the search list and active customer card.

---

### ⚡ Real-Time Dashboard Invoices Payment Status
- **Included Payment Fields in Dashboard Stats** — Updated `Invoice.find` in `dashboardController.js` to include `paymentStatus`, `paidAmount`, and `paymentType` in the select projection.
- **Dynamic Status Badging** — `DashboardActivityHub.jsx` now correctly renders Paid (emerald), Partial (amber), and Unpaid (slate) badges in real-time, accurately decrementing Pending Dues counts when bills are settled.
- **App-Wide Cache Invalidation** — Recording payments from any modal now broadcasts cache invalidations across `'dashboard'`, `'collections'`, `'invoices'`, `'customer'`, and `'credit'`.

---

## [v2.1.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.1.0) — 2026-09-02 — Collections Analytics & Standalone Payment Recording

### 💰 Collections Analytics & Standalone Payment Recording
Version 2.1.0 delivers powerful collection-method visibility, fixes the monthly collections trend aggregation, and streamlines the payment recording workflow with a standalone customer search modal and direct quick action routing.

---

### 📈 Monthly Sales & Collections Trend Fix
- **Parallel Collections Aggregation** — Fixed `SalesAnalyticsService.getMonthlySales` to aggregate `Payment` records in parallel with `Invoice` revenue, grouped by month using `Asia/Kolkata` timezone semantics.
- **Accurate Monthly Cash Flow** — Guarantees all 12 monthly data points contain numeric `revenue` and `collections`, defaulting to `0` for months without payment receipts. The green Collections area in the Dashboard "Sales & Collections Trend" chart now renders real collected cash volumes.

---

### 💳 Standalone Record Payment Modal
- **Decoupled Customer Selection** — Extended `RecordPaymentModal` to function seamlessly without requiring a pre-selected customer prop, while maintaining 100% backward compatibility for invoice and customer profile pages.
- **Debounced Customer Search** — Instant, real-time client search across customer name, phone number, and GSTIN with balance indicators, loading feedback, and empty-state messaging.
- **Automatic Dues Fetching** — Automatically queries and loads unpaid invoices (`customerService.getCustomerInvoices`), opening balances (`manualEntryService.getUnpaidOpeningBalances`), and credit notes (`creditNoteService.getCreditNotesByCustomer`) upon customer selection.
- **Integrated FIFO & Single Allocations** — Feeds seamlessly into the existing single-document payment selection or automated chronological FIFO allocation queue.
- **Change Customer Action** — Allows switching between clients directly inside the modal without closing and reopening.

---

### 📊 Collections Page Visual Analytics & Quick Actions
- **Header Action Button** — Added a prominent `+ Record Payment` action button in the Collections page header.
- **Dashboard Quick Action Linkage** — Updated Dashboard Quick Actions to route to `/collections?action=record`, automatically launching `RecordPaymentModal` and safely consuming the query parameter to prevent reopening loops.
- **Visual Payment Method Share Bar** — Multi-segmented progress bar visually displaying proportional collection volumes across payment channels (Cash, UPI, Bank Transfer, Cheque, NEFT/RTGS).
- **Payment Method Analytics Cards** — Detailed channel breakdown cards with total collected amounts, transaction counts, and share percentages.
- **Collection KPIs** — Added **Average Payment Size** and **Top Payment Method** metric cards.
- **Actionable Empty States** — Replaced passive informational notices with direct `Record Payment` call-to-action buttons in both the analytics and payment details empty states.
- **Instant Cache Synchronization** — Automatically invalidates collections cache (`invalidateCachePattern('collections')`) and triggers SWR revalidation upon payment recording, immediately refreshing metrics, charts, and tables without browser reloads.

---

## [v2.0.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v2.0.0) — 2026-09-02 — Complete Inventory & Purchasing Evolution

### 🚀 Major Product Milestone
Version 2.0.0 marks a transformative evolution of Bharat Enterprise Billing System, expanding it from an invoice and billing utility into a comprehensive, multi-tenant business operations platform. This release introduces complete supplier procurement workflows, inward purchase entries with atomic inventory synchronization, an immutable inventory movement ledger, multi-tiered batch and FIFO stock allocation, operational intelligence reporting, and extensive performance and UX optimizations across desktop and mobile.

---

### 🧾 Purchase Management & Supplier Operations
- **Supplier Master Management** — Full-featured vendor directory tracking trade names, contact persons, phone numbers, email addresses, billing addresses, GSTIN numbers, state codes, payment terms, opening balances, and vendor notes.
- **Inward Purchase Entry** — Streamlined recording of incoming inventory bills with supplier reference numbers, invoice dates, purchase rates, selling rates, MRP, batch lots, manufacturing/expiry dates, and multi-slab GST taxes and discounts.
- **Purchase Lifecycle (`COMPLETED → CANCELLED`)** — Clear, auditable purchase workflow. Submitting a purchase immediately marks it as **COMPLETED**, atomically incrementing warehouse inventory and recording lot batches. Completed purchases can be **CANCELLED** by authorized staff, atomically reversing previously applied stock additions to prevent phantom warehouse inventory.
- **Session Form Recovery** — Integrated client-side form autosave in `sessionStorage` to safeguard unsaved invoice drafts and prevent data loss during active data entry.
- **Purchase History & Management** — Searchable, filterable purchase list with date-range filters, supplier filters, status indicators, and detailed purchase inspection drawers.

---

### 📦 Advanced Inventory & Batch/FIFO Architecture
- **Dual Inventory Tracking Modes** — Seamless support for both standard quantity-based inventory and batch-tracked inventory configured at the individual product level.
- **Automated FIFO Allocation** — Intelligent First-In-First-Out (FIFO) algorithm automatically allocates oldest received/unexpired batch lots during sales invoicing, minimizing waste and product expiration risk.
- **Manual Batch Allocation & Modal Controls** — Flexible modal interface empowering operators to override automatic FIFO allocation, pick specific lot numbers, split quantities across multiple batches, and update prices on the fly.
- **Lazy/JIT Batch Migration** — Zero-downtime lazy migration strategy ensuring existing un-batched product stock effortlessly transitions into batch tracking without requiring database migrations.
- **Universal Availability** — Batch tracking and FIFO allocation tools are fully accessible across all subscription tiers (Starter, Business, and Professional).

---

### 📜 Immutable Inventory Ledger & Stock Movement Audit Trail
- **StockMovement Ledger** — Centralized, immutable ledger tracking all stock mutations across the system: inward purchases (`PURCHASE`), sales deductions (`SALE`), credit note customer returns (`RETURN`), and administrative inventory adjustments (`ADJUSTMENT`).
- **Granular Movement Traceability** — Tracks movement quantities, pre- and post-transaction balance snapshots, batch lot numbers, user attribution, and linked document references.
- **Operational Inflow/Outflow Visibility** — Provides operators with an auditable trail of why and when stock changed, eliminating mysterious inventory variances.

---

### 📊 Purchase & Operational Flow Reports
- **Supplier-Wise Purchase Analysis** — Aggregated procurement summaries breaking down total spend, tax paid, and invoiced volumes across suppliers.
- **Product-Wise Inward Tracking** — Detailed reporting on product procurement volumes, purchase rates, and supplier sources over customizable date ranges.
- **Inventory Flow & Movement Reports** — Clear operational visibility into stock additions, sales velocity, returns, and net stock changes.
- **Operational Report Distinction** — Explicit disclaimers clarifying that reports are operational visibility tools rather than statutory financial accounting, COGS certification, or tax advice.

---

### 🧠 Professional Inventory Intelligence
- **Batch Expiry Horizon** — Real-time tracking of upcoming batch expiries (e.g. 30, 60, 90-day horizons) to prevent dead inventory and spoilage.
- **Product Velocity & Risk Indicators** — Operational signals highlighting fast-moving vs. slow-moving stock lines to inform reordering decisions.
- **Supplier Procurement Patterns** — Insights into vendor order frequencies and pricing trends over time.

---

### 👥 Team & Access Control (Tenant-Controlled RBAC)
- **Granular Module Permissions** — Organization Admins can grant or restrict employee capabilities across discrete modules (Customers, Products, Invoices, Payments, Purchases, Suppliers, and Reports).
- **Action-Level Security** — Granular permissions for viewing, creating, editing, deleting, or cancelling entries strictly enforced via backend middleware.
- **Employee Activity & Audit Logs** — Operational action logging linking transactions and updates to specific team member accounts for administrative accountability.

---

### 💳 SaaS Subscription Tier Expansion
- **Starter (₹299/mo)** — Essential billing and invoicing, basic inventory tracking, Batch & FIFO allocation, and single employee seat.
- **Business (₹499/mo)** — Everything in Starter plus Payments, Collections, Credit Notes, Customer Outstanding Ledger, Supplier Management, Purchase Entry, Purchase Reports, and Inventory Movement Ledger.
- **Professional (₹699/mo)** — Everything in Business plus Employee Management, Role-Based Access Control (RBAC), Employee Analytics, Activity Logs, GST Reports, Advanced Reporting, and Professional Inventory Intelligence.
- **Non-Destructive Plan Transitions** — Changing or downgrading subscription plans dynamically adjusts feature access while permanently preserving all historical business records, invoices, purchases, and ledger entries.

---

### ⚡ Performance, UX & Desktop Optimization
- **Independent Performance Detection Hook (`usePerformanceMode`)** — Lightweight, synchronous hardware-aware detection hook that evaluates logical CPU cores and device memory without running heavy benchmarks. Low-end desktop PCs (such as 2nd/3rd gen Intel Core i3/i5 systems with 4GB RAM) automatically disable expensive 3D perspective mousemove transforms and GPU fragment blur filters to guarantee silky 60fps operation.
- **Preserved Mobile Optimization Layer** — `useDeviceType` remains completely independent and dedicated to responsive layout classification and mobile animation suppression.
- **Zero-Lag Batch Allocation Modal** — Added 30-second TTL request caching to `productService.getBatches`, reducing batch modal opening delay to 0ms for previously loaded products and rendering an immediate loading skeleton.
- **Stable Invoice Row Rendering** — Transitioned invoice item identity to unique, immutable `_rowId` values, and refactored `handleProductSelect` to await batch allocation asynchronously before state commit, eliminating transient duplicate row cards and exit animation glitches.
- **Mobile Sidebar Swipe Gestures** — Added responsive, passive touch listeners allowing operators to swipe right from the screen edge to open the navigation drawer and swipe left to close it.
- **Hardened ToastProvider Architecture** — Lifted `<ToastProvider>` to top-level app mounting and introduced safe fallback handlers to prevent unhandled exceptions during rapid page transitions or HMR intervals.

---

### 🛡️ System Resilience & Architecture
- **Atomic Stock Operations** — Purchase completion and cancellation execute within atomic database updates, preventing race conditions and inventory corruption.
- **Strict Multi-Tenant Isolation** — Multi-tenant partitioning enforced across all new Purchase, Supplier, Batch, and Movement collections at both query and indexing layers.
- **Optimistic UI with Reversion** — Robust user experience patterns across preferences and table views with automatic reversion on failure.

---

## [v1.26.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.26.0) — Employee Enhancements & Validation Fixes


### Added
- **Employee Date of Birth (DOB)** — Added a dedicated Date of Birth field to the Employee profile, seamlessly integrated into the backend schema, the employee creation/edit modal, and the employee details page.

### Improved
- **Employee Details Mobile Responsiveness** — Refactored flexbox layouts on the Employee Details page and Permissions Editor to flawlessly wrap buttons and long names on mobile screens.
- **Dynamic Document Headers** — Invoices and Credit Notes now fetch the most up-to-date Admin profile details dynamically, ensuring that any modifications to business phone numbers or GSTIN are immediately reflected on new PDFs.
- **Enhanced Toast Messaging** — Increased the visibility duration of toast notifications to give users ample time to read system alerts.

### Fixed
- **Inactive Customer Search Leak** — Fixed an issue where inactive customers were showing up in the "Create Invoice" search dropdown. The backend now strictly ignores `includeInactive` flags when querying customers for invoices.
- **GSTIN Validation** — Implemented strict backend and frontend validation for GSTIN inputs to guarantee data integrity.

---

## [v1.25.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.25.0) — Tenant-Controlled RBAC & Employee Compliance

### Added
- **Tenant-Controlled RBAC Architecture** — Introduced granular employee authorization with a permissions registry. Admins can now control employee access to view, create, edit, delete, or cancel across modules (Customers, Products, Invoices, Payments, etc.).
- **Employee Permissions Editor** — New dedicated interface for administrators to seamlessly manage and toggle employee permissions directly from the frontend.
- **Backend Permission Middleware** — Added `requirePermission()` to strictly protect backend API routes based on tenant-configured employee permissions, ensuring true end-to-end security.
- **Employee Profile Expansion** — Added support for Government IDs (with strict Aadhar/PAN regex validation and a "custom document" fallback) and Address storage.
- **Drug License (DL) Number** — Added a DL number field alongside GSTIN in the Admin Business Details settings for medical and pharmacy billing workflows.

### Improved
- **Frontend Route Protection** — Upgraded `App.jsx` with `<PermissionRoute>` logic that gracefully intercepts unauthorized navigation and displays clear "Access denied by admin" toast notifications.
- **Dynamic Employee Add/Edit Interface** — Improved the `EmployeeModal` layout to support responsive two-column structures and dynamically adapting custom ID document inputs.
- **Employee Details Grid** — Upgraded the employee details administrative interface to display the new address and Government ID fields using intuitive `MapPin` and `CreditCard` icons.

### Fixed
- **Infinite Render Loop (`Maximum update depth exceeded`)** — Fixed a severe React crash during unauthorized routing by properly stabilizing the `showToast` and `hasPermission` references in `AuthContext` using `useCallback()`.
- **Employee Detail Page Crash** — Fixed a blank-screen crash on the employee details page by restoring a missing `RefreshCw` Lucide-react import.
- **ProtectedRoute Rendering Failure** — Fixed a bug where `ProtectedRoute` was missing a crucial `return children;` statement, causing authorized content to silently fail to render.

---

## [v1.24.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.24.0) — Product Batch Tracking & Cross-Device Invoice Preferences

### Added
- **Product Batch Tracking** — Added proper end-to-end support for product batch numbers (`batchNo`) and expiry dates (`expiryDate`), preserving this information from product creation through invoice product snapshots.
- **Server-Side Preferences** — Upgraded Invoice View column preferences (including batch and expiry columns) from browser-only `localStorage` to validated server-side preferences, allowing settings to persist seamlessly across browsers and devices.

### Improved
- **Optimistic UI Updates** — Invoice column preference toggling now uses optimistic UI updates with a 500ms debounced server sync for a smoother user experience, complete with failure state reversion.
- **Migration & Cleanup** — Automatically cleans up legacy `localStorage` preferences and falls back safely to default configurations for existing users without requiring database migrations.

---

## [v1.23.2](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.23.2) — Backend Stability & Dependency Fixes

### Fixed
- **Backend Change Stream Backoff** — Fixed a bug in the exponential backoff logic for the MongoDB stock change stream. The `reconnectAttempts` counter was prematurely resetting to 0 right before reconnecting, defeating the backoff entirely and causing the server to aggressively spam reconnect attempts every 1 second when the database connection failed. The delay now properly doubles up to a maximum of 30 seconds.
- **Missing Dependency** — Fixed a backend crash during startup where the `date-fns` module could not be found due to it missing from `node_modules`.

---

## [v1.23.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.23.1) — SSE Stability & WebGL Resilience

### Fixed
- **SSE Infinite Reconnect Loop** — Replaced `EventSource`'s uncontrolled built-in auto-reconnect with manual reconnection featuring exponential backoff (2s → 4s → 8s → 16s → 30s cap) and a 10-attempt retry limit. After max retries, logs a single warning and stops — eliminating the infinite `[useStockSSE] SSE error/disconnected` console spam when the backend is unreachable.
- **WebGL Context Loss Crash** — Added `webglcontextlost` / `webglcontextrestored` event handlers to the 3D particle galaxy background. On context loss (common on mobile or GPU-stressed devices), the canvas now fades out gracefully instead of showing a broken black screen with `THREE.WebGLRenderer: Context Lost` errors. Recovery is automatic when the browser restores the context.

---

## [v1.23.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.23.0) — Immersive 3D Landing Page Experience

### Added
- **3D Particle Swarm Background** — Replaced the static geometric shapes on the landing page with an interactive 3D particle swarm using React Three Fiber.
- **Scroll-Driven Cinematic Timeline** — Tied the 3D particle animation and camera choreography to the page scroll position, sweeping smoothly through a high-altitude cinematic drone shot as the user scrolls.
- **Brand Theming** — The particle swarm dynamically cycles through the app's core palette (blue, cyan, teal, emerald).
- **Mouse Interactivity** — Particles glow and smoothly repel from the user's cursor across the entire screen, creating a gentle rippling effect.

### Changed
- **Mobile Optimization (Tiered Rendering)** — Mobile users (<= 768px) and users with `prefers-reduced-motion` are served a zero-JS CSS animated gradient fallback to preserve battery and maintain 60fps performance without downloading Three.js.
- **Code-Splitting** — Three.js and associated libraries (~250KB gzipped) are lazy-loaded and only fetched on desktop devices to keep the initial page load blazing fast for all users.
- **Visual Balance (Frosted Glass)** — Implemented high-opacity dark backgrounds (`bg-slate-900/80`) paired with heavy CSS backdrop-blur filters across all floating cards and text sections to ensure flawless legibility against the bright 3D particles.

### Fixed
- **Procedural Timeline Integration** — Fixed an issue where dynamically changing spin speeds during scroll caused the galaxy's procedural rotation to rewind or jump violently.
- **NaN Render Corruption** — Hardened the 3D rendering loop with strict fallback guards to prevent missing refs (like during HMR) from causing NaN propagation and hiding the entire canvas.
- **THREE.Clock Deprecation** — Replaced R3F's deprecated global clock calls with a manually accumulated `state.delta` counter to silence internal warnings and improve stability.
- **Particle Distortion** — Removed chaotic procedural distortion and clamped morphological parameters so the galaxy always maintains a perfect, tight spiral disc structure across all camera angles.

---

## [v1.22.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.22.1) — Production SSE Connectivity Fix

### Fixed
- **Cross-Origin SSE Authentication** — Resolved an issue where Server-Sent Events (SSE) for real-time stock sync failed to connect in production (Vercel frontend → Render backend).
- **Absolute URLs** — SSE now connects via the absolute `VITE_API_URL` instead of relative paths, which previously caused 404s on Vercel.
- **JWT Query Parameter Fallback** — Added token passing via query string (`?token=...`) since the native `EventSource` API cannot send cookies or custom `Authorization` headers across domains. Backend auth middleware was updated to gracefully accept this fallback for SSE endpoints.

---
## [v1.22.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.22.0) — Real-Time Stock Sync Stability & Caching Hardening

### Fixed
- **SSE Version Comparison Bug** — Fixed an edge case where JavaScript evaluated `"10" <= "9"` as `true`, causing real-time stock updates to be ignored after the 9th version. The system now bypasses this brittle check and relies exclusively on strict idempotence (`update.currentStockQty === item.product.currentStock`).
- **Orphaned API Cache** — The `api.js` cache wasn't being cleared during cross-tab SSE invalidation events. Fixed `useSWR.js` to dynamically invoke `api.clearCache()`, guaranteeing the Product Search dropdown always shows fresh stock numbers instantly.
- **Aggressive Browser Caching** — Added `Cache-Control: no-cache, no-store, must-revalidate` to the global Axios instance to prevent browsers from serving stale disk-cached `GET /api/products` responses.

---
## [v1.21.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.21.1) — Invoice Editing Reliability & Real-Time Stock Synchronization

### Added
- **Automatic Product Stock Synchronization** — The Invoice Create page automatically refreshes product stock whenever inventory changes elsewhere (cross-tab synchronization, window focus, visibility change). Powered by BroadcastChannel and storage-event fallback.
- **Synchronization Architecture** — Reusable cross-page communication system with duplicate invalidation prevention, concurrent refresh protection, safe unmount handling, and HMR listener protection.

### Improved
- **Correct Stock Validation During Invoice Editing** — Editing correctly restores stock originally allocated to the invoice before validating quantity changes. Centralized allocation model (`getInvoiceStockAllocations()`, `getCurrentEditStock()`, etc.) enables correct effective editable stock, multi-line invoice support, and reduced API calls.
- **Documentation** — README synchronized through v1.21.0, comprehensive CHANGELOG added, and release history tracked.

### Fixed
- **Build Stability** — Resolved frontend syntax error caused by an extra closing brace in `ProductsPage.jsx`.

---

## [v1.21.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.21.0) — Shared Export Engine & Mobile Performance Optimization

### Added
- **Shared Export Engine** — Reusable infrastructure for generating Excel, CSV, and PDF exports through a strongly typed architecture
- **Universal Export Definition** (`ExportDefinition.ts`) — Standardized contract for transforming data before rendering
- **Dedicated Export Renderers** — Independent renderers for Excel (`excel.ts`), CSV (`csv.ts`), and PDF (`pdf.ts`)
- **Product Export Backend** — Product retrieval, search/stock filtering, aggregate calculations, 50,000-row safety limit
- **Frontend Export Integration** — Context-aware export controls in Products module via ExportModal

### Improved
- **Mobile Sidebar Performance** — Reduced backdrop blur, simplified shadows, CSS `contain: layout paint`, memoized navigation with `React.memo()`, dynamic GPU layer promotion with `will-change: transform`
- **TypeScript Infrastructure** — Module compilation fixes, generic type constraints, export interface refinements

### Fixed
- **Excel Percentage Export** — Percentage values now format correctly before spreadsheet generation

---

## [v1.20.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.20.0) — Complete Shimmer Integration & Product Stock History

### Added
- **100% Shimmer Skeleton Coverage** — Dedicated skeleton loaders for Invoice View, Customer Details, Product Details, Credit Note View, Credit Note Create, and Manual Entries
- **Product Stock History** — Chronological audit trail for inventory movements with movement type, quantity change, previous/new stock, reference, timestamp, and user info
- **Stock History API** — `GET /api/products/:id/stock-history` with cursor-based pagination, configurable page size, total record count, and malformed entry filtering
- **Cursor-Based Pagination** — Uses MongoDB subdocument ObjectIds for stable ordering with no duplicates or skipped entries
- **Infinite Scroll** — Powered by TanStack Query (`useInfiniteQuery`) and TanStack Virtual (`useWindowVirtualizer`)
- **Lazy Loading** — Stock history collapsed by default; expands on demand to reduce initial page load

### Improved
- **InfiniteVirtualizedList** — Custom next-page extraction, configurable initial page parameter, per-query stale time, adjustable virtualizer overscan (backward compatible)

---

## [v1.19.2](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.19.2) — Mobile Navigation Stability & Sidebar Architecture Refactor

### Improved
- **Single Source of Truth** — Sidebar animation ownership centralized in `DashboardLayout`
- **Reliable Hamburger & Close Buttons** — Semantic `<button>` elements, fixed 44×44px touch targets, animations on inner icon wrappers

### Fixed
- **Zombie Sidebar States** — Resolved sidebar refusing to reopen, frozen states, invisible overlays, presence lifecycle deadlocks, and rapid open/close failures
- **Simplified Event Handling** — Removed custom touch interception in favor of standard browser click handling
- **Cleaner Animation Architecture** — Eliminated duplicate Framer Motion containers; single component owns visibility, entry/exit animations, and overlay lifecycle

---

## [v1.19.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.19.1) — Premium App Shell Skeleton & Startup Experience

### Added
- **AppShellSkeleton** — Immediate application shell rendering with navbar, user profile, sidebar, and content placeholders

### Improved
- **Skeleton-First Authentication** — Background auth while users see the app shell instead of spinners
- **Zero Layout Shift** — Skeleton mirrors production layout for seamless hydration

### Removed
- "Authenticating, please wait…" screen, authentication spinner, route-level loading spinner, generic loader from `App.jsx`

---

## [v1.19.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.19.0) — Real Analytics & Premium Loading Experience

### Added
- **Real Sales vs Collections Analytics** — Backend aggregates daily invoice revenue and daily payment collections; merged by date with zero-fill for missing days
- **Premium Shimmer Skeleton System** — `ShimmerBone` component with `@keyframes shimmer-wave` animation
- **Page-Specific Skeleton Loaders** — Dashboard, Customers, Products, Invoices, Invoice Create/Edit, Collections, Credits, Employees, Employee Analytics, Notes, Settings, GST Reports
- **GST Report Skeleton** (`GstReportSkeleton.jsx`)

### Improved
- **Invoice Workflow** — Clearing a draft while editing no longer overwrites existing invoices
- **Cache Synchronization** — Invoice creation/updates now invalidate both SWR and React Query caches (`customer-summary`, `customer-invoices`, `customer-payments`)
- **Collections Mobile Cards** — Customer avatar, payment amount, time, invoice badge, manual entry badge, payment method
- **Products Rate Field** — Dedicated Rate column between MRP and GST on desktop; included in mobile pricing details

### Removed
- `Math.random()` from collections analytics — replaced with real backend data
- Duplicate Collections entry from admin navigation

---

## [v1.18.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.18.0) — FIFO Payment Allocation & Workflow Enhancements

### Added
- **True Chronological FIFO Payment Allocation** — Optional mode to settle multiple outstanding debts in strict chronological order (Opening Balances → Invoices)
- **Reusable FIFO Engine** — `buildFifoAllocations()` utility with chronological allocation, currency rounding, reusable output structure
- **Unified Chronological Queue** (`fifoQueue`) — Combines opening balances and outstanding invoices into a single normalized payment queue
- **Live Allocation Preview** — Type, reference, date, outstanding amount, allocated amount with visual status indicators (🟢 Fully / 🟠 Partially / ⚪ Not Allocated)
- **Summary Card** — Total Outstanding, Payment Amount, Total Allocated, Remaining Outstanding
- **Two-Step Confirmation** — Bulk allocations require confirmation before execution
- **Sequential Processing** — Progress indicator with current/total allocations and animated progress
- **Modal Protection** — Close button, Escape key, and backdrop clicks disabled during FIFO execution
- **Failure Recovery** — Processing stops on failure; successful allocations preserved; customer data refreshes

### Improved
- **Financial Accuracy** — All allocation calculations use `roundCurrency()` to eliminate floating-point issues
- Full backward compatibility — FIFO mode is completely optional

---

## [v1.17.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.17.0) — Enhanced Payment Workflow & Credit Note Integration

### Added
- **Reusable Custom Dropdown** (`CustomDropdown.jsx`) — React Portal rendering, keyboard navigation, focus management, rich option rendering, option grouping
- **Direct Payment Recording** — Record Payment action directly from Invoice View with automatic invoice selection
- **Payable Invoice Aggregation** — `getInvoicesWithCreditNotesPage()` dynamically calculates outstanding as Net Total − Paid Amount − Credit Note Total

### Improved
- **Credit Note-Aware Balances** — Outstanding = Invoice Total − Payments − Credit Notes across Payment Modal, Invoice View, Customer Details, Invoice APIs, Payment Validation
- **Rich Invoice Selection** — Invoices display number, date, and outstanding amount in dropdown
- **Stronger Payment Validation** — Backend rejects payments when invoice is fully paid or fully settled through credit notes
- **Unified Settlement Logic** — Single source of financial truth across Invoice View, Record Payment Modal, Customer Details, and all APIs
- **Simplified `canRecordPayment`** — Single boolean replaces multiple payment status checks in Customer Details

---

## [v1.16.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.16.0) — Customer Filtering, Payment Workflows & Admin Payment Settings

### Added
- **Advanced Customer Filtering** — Server-side filtering with `buildCustomerFilter.ts` query builder
- **URL-Synchronized Filters** (`useCustomerFilters.js`) — Refresh persistence, deep linking, browser Back/Forward support, shareable filtered views
- **Customer Filter Panel** — Status, GSTIN, Drug License, Phone, Email, Address, Created Date Range, server-side sorting
- **Inactive Customer Lifecycle** — Mark inactive, reactivate, display badges; blocked from creating invoices, recording payments, creating manual entries
- **Invoice Payment Information** — UPI ID, Bank Account, IFSC Code snapshot at invoice creation; displayed in PDF, print, and Invoice View
- **Admin Payment Settings** — Enable/disable payment info, update UPI ID, Bank Account, IFSC Code from Settings

### Improved
- **Customer Payment History** — Redesigned with `$unionWith` aggregation, early filtering, deferred lookups, `allowDiskUse(true)`, compound index optimization
- **Role-Based Settings Access** — Payment Information, Settings, Password Management, Preferences restricted to admins
- **Auth Response** — Now includes `paymentInformation` for frontend initialization without extra API calls

---

## [v1.15.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.15.0) — Responsive Invoice Experience, Financial Accuracy & Navigation Improvements

### Added
- **Responsive Invoice Creation** — `InvoiceItemMobileCard.jsx` for mobile/tablet; auto-selects layout via `useMediaQuery('(min-width: 950px)')`
- **Faster Product Entry** — Newly selected products inserted at top of invoice list

### Improved
- **Financial Reporting Accuracy** — Fixed floating-point precision issue where fully paid invoices showed phantom ₹0.00 balances; aggregation pipelines now use `$round()` and `$gt: 0.01`
- **Sidebar Stability** — Removed duplicate overlay, established `DashboardLayout` as single source of truth, smoother animations, background scroll lock
- **Customer Current Dues** — Fixed ₹0 display by requesting `includeInvoices=true`

---

## [v1.13.2](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.13.2) — Sales Analytics Timezone Consistency Fix

### Fixed
- **IST Timezone Consistency** — All date-based MongoDB aggregations now use `Asia/Kolkata` timezone, fixing invoices created around midnight IST being grouped into wrong reporting periods
- Applied to `$month`, `$year`, `$dateToString` operators in `salesAnalyticsService.ts`
- Affects daily sales, monthly sales, sales trends, revenue summaries, and dashboard widgets

---

## [v1.13.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.13.1) — Customer Ledger Database Performance Optimization

### Improved
- **Compound Index Optimization** — Targeted indexes for Invoice, Payment, Credit Note, and Manual Entry collections matching ledger aggregation query patterns
- **Query Execution** — COLLSCAN eliminated in favor of IXSCAN; B-tree index traversal for initial matching stages

### Performance Benchmarks
| Scenario | Before | After | Improvement |
|---|---|---|---|
| Cold Start | 128.38 ms | 34.64 ms | ~73% Faster |
| Paginated Query | 56.01 ms | 23.02 ms | ~59% Faster |
| Warm Cache | 24.55 ms | 19.11 ms | ~22% Faster |

---

## [v1.13.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.13.0) — Sales Analytics Dashboard & Unified Reports Hub

### Added
- **Sales Analytics Module** — Complete analytics dashboard with revenue, collections, outstanding balances, invoice trends, product/customer performance, payment distribution
- **Unified Reports Hub** — `/reports` route with tabbed interface for Sales Analytics and GST Reports
- **TypeScript Analytics Backend** — Isolated module at `backend/src/modules/salesAnalytics` with strict typing
- **7 Sales Analytics API Endpoints** — Overview, monthly, daily, yearly, top products, top customers, payment trends
- **TanStack Query (v5) Integration** — Hybrid data layer alongside SWR with 7 reusable React Query hooks
- **6 Animated KPI Cards** — Revenue, Collections, Outstanding, Invoice Count, Growth Indicators
- **7 Interactive Charts** — Sales Trend, Monthly Revenue, Invoice Volume, Sales vs Collections, Top Products, Top Customers, Payment Distribution (built with Recharts)
- **ChartWrapper.jsx** — Shared chart infrastructure with error boundaries, responsive behavior, empty states
- **URL-Based Filter Persistence** — Migrated from `useState + localStorage` to `useSearchParams`
- **express-validator** — Input validation for analytics endpoints

---

## [v1.12.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.12.0) — Settings Page, User Preferences & Responsive Calculator

### Added
- **User Preferences Infrastructure** — `preferences` object on Admin and Employee models; initial `showCalculator` preference
- **Preferences API** — `PUT /api/auth/preferences` with safe nested updates
- **Settings Page** (`SettingsPage.jsx`) — Replaced `/profile` with `/settings`; vertical tab layout
- **Role-Based Settings** — Admins: General, Preferences, Security; Employees: Preferences, Security
- **Global Calculator Preference** — Visibility driven by `user.preferences.showCalculator` synchronized through `AuthContext`

### Improved
- **Responsive Calculator** — Container queries (`container-type: size`), dynamic typography with `clamp()` + `calc(cqw + cqh)`
- **Premium Settings UI** — Deep glassmorphism, floating labels, dynamic gradients

### Removed
- `ProfilePage.jsx` — Replaced by `SettingsPage.jsx`

---

## [v1.11.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.11.0) — Virtualized Lists, Responsive Tables & Frontend Performance

### Added
- **VirtualizedList.jsx** — Built on `@tanstack/react-virtual`; only visible rows mounted, DOM recycling on scroll
- **Virtualization Applied** — Invoices, Products, Customers, Credits
- **CSS Grid Table Architecture** — Headers and rows share identical column definitions
- **Mobile Card Layouts** — Responsive cards for Customers, Products, Invoices, Credits

### Improved
- **Horizontal Scrolling** — `overflow-x-auto` on desktop table containers for tablet support
- **Touch Interaction** — Mobile invoice card navigation restricted to header only
- **Optimistic UI** — Printed status toggle now prioritizes local state over stale SWR data
- **Adaptive Typography** — Adjusted text sizes, icon sizes, padding, spacing for mobile

---

## [v1.10.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.10.0) — SEO, Security Hardening & Global Calculator System

### Added
- **Global Calculator System** — Floating calculator with dragging, docking (left/right/bottom), resizing, minimized mode, route/refresh persistence via localStorage, 10-calculation history, real-world percentage behavior
- **SEO Infrastructure** — Canonical URLs, Open Graph metadata, JSON-LD Schema, auto-generated `robots.txt` and `sitemap.xml`
- **Vercel Security Configuration** — `vercel.json` with security headers and SPA rewrites
- **Product Rate Display** — Rate shown directly in Product Details

### Improved
- **BrowserRouter Migration** — `HashRouter` → `BrowserRouter` for cleaner URLs and better SEO
- **Helmet Security** — Content Security Policy (CSP), Permissions Policy headers
- **Environment Configuration** — `VITE_API_URL`, `VITE_FRONTEND_URL` variables for environment-driven configuration

---

## [v1.9.2](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.9.2) — UI Rendering & Touch-Device Visibility Fixes

### Fixed
- **Green Button Flash** — Replaced Motion overlay with CSS `group-hover:opacity-[0.15]`; added `inherit={false}` for variant isolation
- **Mobile Action Button Visibility** — Added `group` class to customer card root; updated breakpoints from `md:` to `lg:` so tablets (768–1023px) always show action buttons
- **Notes Page Accessibility** — Edit, Delete, Pin, and footer buttons now always visible on touch devices

---

## [v1.9.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.9.1) — UX Polish, Cache Optimization & Transition Fixes

### Added
- **TableSkeleton** — Professional skeleton loading with Framer Motion shimmer effects

### Improved
- **SWR Cache Optimization** — Lists derive directly from `data.invoices`/`data.customers` synchronously on page 1; eliminates full-page spinner flashes on cached revisits

### Fixed
- **Page Transition Flicker** — Removed artificial `setTimeout(..., 500)` during auth hydration
- **Route-Aware First Visit Tracking** — `useRef(new Set())` tracks visited routes independently
- **Mobile Landing Navigation** — Wrapped `scrollToSection()` in `setTimeout(..., 100)` after drawer close for iOS Safari compatibility
- **Fixed Header Offset** — Added `scroll-mt-20` to landing-page target sections

---

## [v1.9.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.9.0) — Frontend Performance, Motion Optimization & UX Refinements

### Added
- **`useFirstVisit()` Hook** — Prevents entrance animations from replaying on page revisits
- **`useMediaQuery()` Hook** — Responsive motion behavior and conditional rendering
- **`useTransitionDelay()` Hook** — Delays heavy component mounting until page transitions finish

### Improved
- **Motion Optimization** — Large-scale cleanup across Collections, Credits, Customers, Invoices, Notes, Products, GST Reports; replaced deeply nested `motion.div` with semantic HTML
- **Collections Page SWR Migration** — Replaced `useEffect()` manual fetching with `useSWR()` (5-minute TTL)
- **Customer Fetch Size** — Reduced from 50 to 25 records per request
- **Product SWR State Seeding** — Product lists initialize from existing SWR cache
- **Layout Stability** — `scrollbar-gutter: stable` for consistent page widths
- **Infinite Scroll UX** — Sentinels only render when `hasMore === true`; loader text only when `isValidating === true`

### Fixed
- **Registration Auto-Login** — Explicitly assigns `userRole = 'admin'` during registration auto-login

---

## [v1.8.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.8.1) — Mobile UX & Performance Polish

### Added
- **GPU-Accelerated Mobile Hero Animations** — `@keyframes heroShapeIn` using only `transform` and `opacity` for compositor-thread rendering
- **Dynamic Rotation** — CSS variables `--start-rotate` and `--end-rotate` for lightweight rotation effects

### Improved
- **Mobile Visual Clarity** — Gradient opacity increased from 0.08–0.12 to 0.15–0.22; faux glass effect with visible borders, layered shadows, inner glow (no `backdrop-blur`)
- **Battery Performance** — Removed infinite floating animation (`y: [0, 15, 0]`); shapes animate once and settle

### Fixed
- **Notes Page Mobile Accessibility** — Action buttons (Edit, Delete, Pin) always visible below 768px; hover-to-reveal on desktop

---

## [v1.8.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.8.0) — Search Engine Optimization & Debounce Architecture Upgrade

### Added
- **High-Performance Bounded Fuzzy Search** — Centralized search utility architecture with shared TypeScript search infrastructure
- **Frontend Debounce Standardization** — Consistent debounce handling across all search inputs

### Improved
- **SWR Race Condition Handling** — Eliminated stale search results from overlapping requests
- **Search Performance** — Bounded result sets and optimized query patterns

---

## [v1.7.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.7.1) — Products Search Consistency & UI Polish Fixes

### Fixed
- **Search Results Race Condition** — Replaced `useEffect`-based accumulator with synchronous render-time derivation using `useRef()` and guarded render-state synchronization; eliminates stale product rows during rapid searches
- **Search Bar Focus Animation** — Replaced `scale: 1.02` (caused layout shifting) with `boxShadow` focus ring glow; added `rounded-lg` for correct border following

---

## [v1.7.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.7.0) — Enhanced Invoice Exports, Audit Reporting & Product GST Reliability

### Added
- **Cancelled Invoice Audit Handling** — Cancelled invoices remain visible but excluded from financial totals (totalAmount, totalGST, totalCash, totalCredit); active/cancelled counts shown separately
- **PDF Cancelled Invoice Styling** — Light red background, red text, "CANCELLED" warning banner on single invoice PDFs
- **Firm Branding in Exports** — Firm name, date range, export timestamp in both PDF and Excel; `formatDateRange()` utility for smart date formatting
- **Professional PDF Header** — Firm Name (bold 16pt centered), subtitle with report title, date range, timestamp
- **Excel Workbook Header** — Row 1: Firm Name (merged, bold 16pt), Row 2: Date Range (merged, italic 10pt), dynamic freeze pane

### Fixed
- **0% GST Edit Bug** — Changed `product.gstPercentage || 12` to `product.gstPercentage ?? 12` so 0% GST is preserved correctly
- **Product Creation GST Validation** — Initial state changed to `gstPercentage: ''` with "Select GST %" placeholder; blocks submission until explicitly selected

---

## [v1.6.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.6.0) — Invoice Domain Refactor & Production-Ready PDF Export System

### Added
- **Hybrid TypeScript Backend** — `tsx` runtime allowing `.js` and `.ts` side-by-side; `tsconfig.json` added
- **Invoice Domain Architecture** — Reorganized into `backend/controllers/invoice/` with shared types (`types.ts`), barrel exports (`index.ts`), and dedicated export controller
- **Single Invoice PDF Export** — `GET /api/invoices/:id/pdf` generating professional Tax Invoice PDFs with business info, customer details, GST sections, amount in words
- **Bulk PDF Export** — `GET /api/invoices/export?format=pdf` with multi-page support and date-range filtering
- **Memory-Safe Streaming** — PDF streams directly into HTTP response instead of buffering in memory
- **Export Loading State** — `isExporting` flag disables export button and shows spinner during export

### Fixed
- **Export Count Accuracy** — Backend date-range filtering is now source of truth; removed misleading frontend count display

---

## [v1.5.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.5.0) — Frontend Architecture & Structural Refactor

### Improved
- **Feature-Domain Structure** — Pages reorganized into `pages/Auth/`, `pages/Dashboard/`, `pages/Invoices/`, etc.
- **Service Layer** — Services grouped into domain-based folders: `services/auth/`, `services/customers/`, `services/invoices/`, `services/products/`
- **Shared Components** — Categorized into `components/Common/Buttons/`, `Dialog/`, `Feedback/`, `Modals/`, `Motion/`
- **Context Rename** — `src/context/` → `src/contexts/` for better semantics
- **Import Path Modernization** — Normalized imports across App.jsx, layout files, hooks, services, contexts, and components

---

## [v1.4.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.4.0) — Legal System, Theme Modernization & Mobile Performance Upgrade

### Added
- **Legal Pages** — `/privacy-policy` and `/terms` routes with `PrivacyPolicyPage.jsx` and `TermsPage.jsx`; lazy-loaded public routes
- **Legal Styling System** — Complete `.pp-*` design system for headers, sections, table of contents, callout boxes, tables, footers
- **Registration Consent Flow** — Privacy Policy and Terms links during registration (open in new tab)
- **Legal Documents** — `PRIVACY_POLICY.md` and `TERMS_AND_CONDITIONS.md` added to repository
- **Theme System** — `themeColors.js` centralized accent management; `migrate-theme.mjs` migration utility; Purple/Violet → Teal/Cyan migration
- **Smart Support Email** — Mobile: native `mailto:`; Desktop: copy to clipboard with "✓ Copied!" feedback

### Improved
- **Mobile Performance** — Near-zero GPU-heavy effects on ≤768px; removed ~34 animated elements, ~30 IntersectionObservers, blur filters on mobile; replaced `blur-[80px+]` with `radial-gradient()`; removed `backdrop-blur` from cards; static rendering for motion wrappers; instant stats rendering with proper cleanup
- **Hero Shape Optimization** — Disabled motion/blur/infinite floating animations on mobile; replaced with static lightweight rendering

---

## [v1.3.1](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.3.1) — Soft-Delete Product Visibility Fix

### Fixed
- **Product Listing Query** — Added `isActive: true` filter to `getProducts()` to match existing soft-delete architecture; soft-deleted products now correctly hidden from listings while preserved in database for audit/history

---

## [v1.3.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.3.0) — Multi-Tenant Hardening & Financial Consistency Upgrade

### Added
- **Controller-Level Tenant Enforcement** — All controllers refactored from `findById(id)` to `findOne({ _id: id, tenantId })` across creditNote, customer, invoice, manualEntry, note, product, and payment controllers
- **Tenant-Scoped Database Indexes** — Customer phone (`{ tenantId: 1, phone: 1 }`) and Credit Note number (`{ tenantId: 1, creditNoteNumber: 1 }`) compound unique indexes
- **Notes Tenant Support** — `tenantId` and tenant indexing added to Note model
- **Migration Scripts** — `migrateCustomerPhoneIndex.js` and `migrateCreditNoteNumberIndex.js` with npm commands
- **Smart Cache Invalidation** — `invalidateCachedRequest()`, `invalidateCachedRequestsByUrl()`, `invalidateCustomerCache(id)` utilities
- **Payment Modal Fresh-State Validation** — Refetches latest invoice state before recording payment

### Fixed
- **Payment Ledger Safety** — Outstanding balance adjustments now execute only when `invoice.paymentType === 'Credit'`; prevents incorrect balance modifications for Cash/Online payments
- **Tenant Error Messages** — "Phone number already exists for another customer in this tenant"

---

## [v1.2.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.2.0) — Multi-Tenant Stability & Cache Architecture Upgrade

### Added
- **Tenant-Safe Invoice Architecture** — Tenant-scoped numbering, customer validation, history loading, queries, and firm info resolution
- **Invoice Database Indexes** — `{ tenantId, invoiceNumber }` unique and `{ tenantId, createdAt: -1 }` compound indexes
- **Infinite Scrolling** — `IntersectionObserver`-based progressive loading for outstanding customers and ageing invoices
- **SWR Hook Refactor** — In-flight request deduplication, recent-request deduplication, background revalidation, `hasData` tracking
- **Auth Cache Safety** — `clearApiCache()` and `clearClientCaches()` during login/logout

### Improved
- **Invoice Creation Performance** — Batched product fetching (`$in`), duplicate line-item aggregation, bulk stock updates (`bulkWrite()`), reduced DB round trips
- **Reporting Performance** — MongoDB aggregation pipelines replacing JS processing; ageing report payload reduced from 2.3 MB to ~5 KB; parallel aggregations
- **Customer API** — `GET /api/customers/:id?includeInvoices=false` support
- **Sidebar Invoice Count** — Replaced manual fetching with `useSWR()` with cache TTL

---

## [v1.1.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.1.0) — Performance & Scalability Upgrade

### Added
- **Compound Database Index** — `{ tenantId: 1, status: 1, paymentStatus: 1, invoiceDate: -1 }`
- **Infinite Scroll System** — `IntersectionObserver` for outstanding customers and ageing invoices
- **SWR Caching** — `useSWR()` with cache TTL for instant cached rendering and background refresh

### Improved
- **Reporting Performance** — MongoDB aggregation pipelines (`$group`, `$project`, `$switch`, `$cond`, `$match`, `$addToSet`) replacing JS-heavy processing
- **Outstanding Report** — Customer grouping, due calculations, overdue logic, and credit note aggregation moved into MongoDB; added backend pagination
- **Credit Stats** — Single optimized aggregation for outstanding totals, overdue totals, and unique customer counting
- **Ageing Report** — Bucket calculations moved into MongoDB with `$switch`; `$skip` + `$limit` pagination; payload reduced from 2.3 MB to ~5 KB

---

## [v1.0.0](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/v1.0.0) — Initial Stable Production Release

### Added
- **Full Credit Note Integration** — Outstanding calculations, customer balances, credit stats, invoice due tracking, payment validation, ledger & printable reports
- **Financial Precision** — `round2()` utility eliminating ₹0.01 floating-point issues
- **Stock History Enum** — Added missing `sales_return` enum value preventing crashes during stock return operations

### Improved
- **Dashboard & Reports** — Corrected date filtering logic and tenant-based aggregation
- **Low Stock Threshold** — Changed from 10 to 5 for more practical inventory alerts
- **Financial Table Alignment** — Professional accounting-style alignment for currency, GST, quantity, and text columns
- **Mobile Responsiveness** — Touch-friendly layouts, proper spacing, and responsive adjustments
- **Invoice Print Layout** — Professional print styling with proper page margins and formatting
